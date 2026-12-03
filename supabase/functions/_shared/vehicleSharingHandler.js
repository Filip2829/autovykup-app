import { buildSharedSnapshot, loadShareSource, shareCompleteness, signShareFiles, validateShareUpload } from './vehicleSharing.js';
import { readManagerPrices } from './managerValuationReply.js';

export function createSharingHandler({ db, projectUrl, now = () => Date.now() }) {
const origins = new Set(['https://autovykup-app.vercel.app', 'https://autovykup-app-filip-s-projects24.vercel.app', 'https://autovykup-app-git-main-filip-s-projects24.vercel.app']);
const hash = async (token) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))).map(b => b.toString(16).padStart(2, '0')).join('');
const checked = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const linkColumns = 'id,payload,audience,expires_at,revoked_at,manager_note,manager_note_revision';
const submissionPath = 'payload->managerResponse->submission';
const managerReply = (link) => ({
  note: link.manager_note,
  revision: link.manager_note_revision,
  prices: link.payload.managerResponse?.prices || {},
  submittedAt: link.payload.managerResponse?.submission?.submittedAt || null,
});

async function saveManagerReply(link, body, reply) {
  const conflict = () => reply({ error: 'Odkaz už nemusí platit nebo nacenění mezitím někdo upravil. Obnovte podklady.' }, 409);
  if (!link || link.audience !== 'manager' || link.revoked_at || Date.parse(link.expires_at) <= now()) return conflict();
  const submitting = body.action === 'submit-manager-valuation';
  if (typeof body.note !== 'string' || body.note.length > 2000 || body.note.includes('\0')
    || !Number.isInteger(body.revision) || body.revision < 0) {
    return reply({ error: 'Zkontrolujte poznámku a obnovte podklady.' }, 400);
  }
  const note = body.note.trim();
  const current = link.payload.managerResponse || {};
  const { prices, error } = readManagerPrices(body.prices === undefined ? current.prices : body.prices);
  if (error) return reply({ error }, 400);
  const samePrices = values => JSON.stringify(prices) === JSON.stringify(readManagerPrices(values).prices);
  if (submitting && current.submission?.note === note && samePrices(current.submission.prices)
    && note === link.manager_note && samePrices(current.prices)) return reply(managerReply(link));
  if (link.manager_note_revision !== body.revision || body.revision >= 2147483647) return conflict();
  const managerResponse = {
    ...current,
    prices,
    ...(submitting ? { submission: { prices, note, submittedAt: new Date(now()).toISOString() } } : {}),
  };
  const saved = await checked(db.from('vehicle_share_links').update({
    manager_note: note,
    manager_note_revision: link.manager_note_revision + 1,
    payload: { ...link.payload, managerResponse },
  }).eq('id', link.id).eq('audience', 'manager').eq('manager_note_revision', link.manager_note_revision)
    .is('revoked_at', null).gt('expires_at', new Date(now()).toISOString()).select(linkColumns).maybeSingle());
  return saved ? reply(managerReply(saved)) : conflict();
}

async function listManagerSubmissions(carIds) {
  const requests = await checked(db.from('valuation_requests')
    .select('id,converted_car_id').in('converted_car_id', carIds)
    .eq('is_test', false).neq('status', 'draft'));
  const convertedCars = new Map(requests.map(request => [request.id, request.converted_car_id]));

  async function loadLinks(column, ids) {
    const matches = [];
    const pageSize = 200;
    for (let offset = 0; ids.length; offset += pageSize) {
      const page = await checked(db.from('vehicle_share_links')
        .select(`id,${column},submission:${submissionPath}`)
        .in(column, ids).eq('audience', 'manager').not(submissionPath, 'is', null)
        .order('id').range(offset, offset + pageSize - 1));
      matches.push(...page);
      if (page.length < pageSize) break;
    }
    return matches;
  }

  const [direct, converted] = await Promise.all([
    loadLinks('car_id', carIds),
    loadLinks('request_id', [...convertedCars.keys()]),
  ]);
  return [...direct, ...converted].map(link => ({
    id: link.id,
    carId: String(link.car_id ?? convertedCars.get(link.request_id)),
    submission: link.submission,
  }));
}

async function listManagerInbox(userId) {
  const links = await checked(db.from('vehicle_share_links')
    .select(`id,car_id,request_id,vehicleName:payload->vehicle->>name,submission:${submissionPath}`)
    .eq('created_by', userId).eq('audience', 'manager').not(submissionPath, 'is', null)
    .order(`${submissionPath}->>submittedAt`, { ascending: false, nullsFirst: false })
    .order('id', { ascending: false }).limit(100));
  const requestIds = [...new Set(links.map(link => link.request_id).filter(Boolean))];
  const requests = requestIds.length ? await checked(db.from('valuation_requests')
    .select('id,number,converted_car_id').in('id', requestIds)
    .eq('is_test', false).neq('status', 'draft')) : [];
  const byRequest = new Map(requests.map(request => [request.id, request]));

  return links.flatMap(link => {
    const request = byRequest.get(link.request_id);
    if (!Number.isFinite(Date.parse(link.submission?.submittedAt)) || (link.request_id && !request)) return [];
    const carId = link.car_id ?? request?.converted_car_id;
    return [{
      id: link.id, carId: carId == null ? null : String(carId),
      requestId: request?.id ?? null, requestNumber: request?.number ?? null,
      vehicleName: link.vehicleName, submission: link.submission,
    }];
  });
}

return async (req) => {
  const origin = req.headers.get('origin') || '';
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', Vary: 'Origin',
    ...(origins.has(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' } : {}) };
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (origin && !origins.has(origin)) return reply({ error: 'Nepovolený původ požadavku.' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply({ error: 'Použijte POST.' }, 405);
  try {
    const reader = req.body?.getReader(); if (!reader) return reply({ error: 'Chybí data.' }, 400);
    const chunks = []; let size = 0;
    while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 14500000) { await reader.cancel(); return reply({ error: 'Požadavek je příliš velký.' }, 413); } chunks.push(value); }
    const bytes = new Uint8Array(size); let offset = 0; for (const part of chunks) { bytes.set(part, offset); offset += part.length; }
    const b = JSON.parse(new TextDecoder().decode(bytes));
    if (['view', 'save-manager-note', 'submit-manager-valuation'].includes(b.action)) {
      if (!/^[a-f0-9]{64}$/.test(b.token || '')) return reply({ error: 'Odkaz není dostupný nebo jeho platnost skončila.' }, 404);
      const tokenHash = await hash(b.token);
      const link = await checked(db.from('vehicle_share_links').select(linkColumns).eq('token_hash', tokenHash).maybeSingle());
      if (b.action !== 'view') return await saveManagerReply(link, b, reply);
      if (!link || link.revoked_at || Date.parse(link.expires_at) <= now()) return reply({ error: 'Odkaz není dostupný nebo jeho platnost skončila.' }, 404);
      const offer = await signShareFiles(db, { ...link.payload, audience: link.audience }, link.expires_at);
      return reply(link.audience === 'manager'
        ? { ...offer, managerNote: managerReply(link) }
        : offer);
    }
    if (!['preview', 'create', 'list', 'revoke', 'upload', 'list-manager-submissions', 'list-manager-inbox'].includes(b.action)) return reply({ error: 'Neznámá operace.' }, 400);
    const token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
    const { data: { user }, error } = await db.auth.getUser(token);
    if (error || !user) return reply({ error: 'Přihlaste se.' }, 401);
    const staff = await checked(db.from('valuation_staff').select('user_id').eq('user_id', user.id).maybeSingle());
    if (!staff) return reply({ error: 'Ke sdílení podkladů nemáte oprávnění.' }, 403);
    if (b.action === 'list-manager-inbox') return reply({ submissions: await listManagerInbox(user.id) });
    if (b.action === 'list-manager-submissions') {
      if (!Array.isArray(b.carIds) || !b.carIds.length || b.carIds.length > 100 ||
          b.carIds.some(id => typeof id !== 'string' || !/^[1-9]\d{0,18}$/.test(id))) {
        return reply({ error: 'Neplatný seznam vozidel.' }, 400);
      }
      return reply({ submissions: await listManagerSubmissions(b.carIds) });
    }
    if (b.action === 'revoke') {
      if (!/^[\da-f-]{36}$/i.test(b.linkId || '')) return reply({ error: 'Neplatný odkaz.' }, 400);
      const rows = await checked(db.from('vehicle_share_links').update({ revoked_at: new Date(now()).toISOString() }).eq('id', b.linkId).is('revoked_at', null).select('id'));
      return reply({ revoked: rows.length > 0 });
    }
    const source = await loadShareSource(db, b.sourceType, b.sourceId, projectUrl);
    if (b.action === 'upload') {
      if (typeof b.base64 !== 'string' || b.base64.length > 13981016) return reply({ error: 'Soubor může mít nejvýše 10 MB.' }, 400);
      const file = Uint8Array.from(atob(b.base64), c => c.charCodeAt(0));
      validateShareUpload(file, b.mime, b.kind);
      const id = crypto.randomUUID();
      const ext = ({ 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[b.mime];
      const path = b.sourceType === 'car' ? `${b.sourceId}/offer-${id}.${ext}` : `offer-requests/${b.sourceId}/${id}.${ext}`;
      const bucket = db.storage.from('vehicle-documents');
      await checked(bucket.upload(path, file, { contentType: b.mime, upsert: false }));
      try {
        await checked(db.from('vehicle_share_attachments').insert({ id, [b.sourceType === 'car' ? 'car_id' : 'request_id']: b.sourceId,
          created_by: user.id, kind: b.kind, title: String(b.title || (b.kind === 'tp' ? 'Technický průkaz' : 'Výpis CEBIA')).slice(0,150), object_path: path, mime_type: b.mime }));
      } catch (e) { await bucket.remove([path]); throw e; }
      return reply({ uploaded: true });
    }
    if (b.action === 'preview') {
      const preview = await signShareFiles(db, { ...source, audience: 'aaa' }, new Date(now() + 300000).toISOString());
      return reply({ ...preview, managerValuation: source.managerValuation });
    }
    const column = b.sourceType === 'car' ? 'car_id' : 'request_id';
    if (b.action === 'list') return reply({ links: await checked(db.from('vehicle_share_links')
      .select('id,audience,created_at,expires_at,revoked_at,manager_note,manager_submission:payload->managerResponse->submission')
      .eq(column, b.sourceId).order('created_at', { ascending: false }).limit(50)) });
    if (b.confirm !== true) return reply({ error: 'Potvrďte sdílení vybraných podkladů.' }, 400);
    const days = Number(b.days); if (![1, 7, 14, 30].includes(days)) return reply({ error: 'Vyberte platnost odkazu.' }, 400);
    const snapshot = buildSharedSnapshot(source, b);
    const missing = shareCompleteness(snapshot);
    if (missing.length && b.allowIncomplete !== true) return reply({ error: `Chybí podklady: ${missing.join(', ')}. Potvrďte vytvoření neúplné nabídky.` }, 400);
    // Sign once before saving to catch missing Storage objects. Persist only safe snapshot and file references.
    const expiresAt = new Date(now() + days * 86400000).toISOString();
    await signShareFiles(db, snapshot, expiresAt, true);
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(32))).map(v => v.toString(16).padStart(2, '0')).join('');
    const link = await checked(db.from('vehicle_share_links').insert({ [column]: b.sourceId, created_by: user.id, audience: b.audience, token_hash: await hash(secret), payload: snapshot, expires_at: expiresAt }).select('id,expires_at').single());
    return reply({ ...link, token: secret });
  } catch {
    return reply({ error: 'Podklady se nepodařilo zpracovat. Zkontrolujte dostupnost souborů a zkuste to znovu.' }, 400);
  }
};
}
