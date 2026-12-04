import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFormPatch, buildMarketPayload, buildNewInspection, changedEquipmentFields, changedFormFields, readDamageNotes, readInspectionForm, validateInspectionForm } from './inspectionModel.js';
import { buildEquipmentDetailsUpdate } from '../utils/vehicleEquipment.js';
import { createInspectionService, DuplicateInspectionError } from './inspectionService.js';
import { readInspectionDraft, reconcileSavedForm, writeInspectionDraft } from './inspectionDraft.js';

const fixture = () => ({ ...readInspectionForm(), brand: 'Renault', model: 'Clio', spz: '1AB 2345', vin: 'VF1FL000272669224', year: '2020', km: '50000', fuel: 'Benzín', customerName: 'Testovací zákazník' });
const uuid = '11111111-1111-4111-8111-111111111111';
const instant = '2026-11-09T14:00:00.000Z';

function fakeClient() {
  const tables = { cars: [], vehicle_documents: [] }, objects = new Map(), calls = [];
  const state = { loseInsertResponse: false, loseUpdateResponse: false, rejectUpdate: false, rejectDocument: false };
  let sequence = 0;
  const client = { tables, objects, calls, state,
    functions: { async invoke(name, { body }) {
      calls.push({ name, body });
      const result = state.functionResults?.[name];
      if (typeof result === 'function') return result(body);
      return result || { data: { technicalParams: { fuel: 'Benzín', powerKw: '66' }, report: 'Výpis registru' }, error: null };
    } },
    storage: { from(bucket) { return {
      async upload(path, file) { const key = `${bucket}/${path}`; if (objects.has(key)) return { error: new Error('exists') }; objects.set(key, file); return { error: null }; },
      async download(path) { const data = objects.get(`${bucket}/${path}`); return { data, error: data ? null : new Error('not found') }; },
      async remove(paths) { calls.push({ removed: paths }); paths.forEach(path => objects.delete(`${bucket}/${path}`)); return { error: null }; },
      getPublicUrl(path) { return { data: { publicUrl: `https://test.supabase.co/storage/v1/object/public/${bucket}/${path}` } }; },
      async createSignedUrl(path) { return { data: { signedUrl: `https://test.supabase.co/signed/${bucket}/${path}` }, error: null }; },
    }; } },
    from(table) {
      let mode = 'read', payload, single = false; const filters = [];
      const q = {
        select() { return q; }, order() { return q; }, limit() { return q; },
        eq(k,v) { filters.push(row => String(row[k]) === String(v)); return q; },
        is(k,v) { filters.push(row => row[k] === v); return q; },
        contains(k,v) { filters.push(row => row[k]?.mobileInspection?.version === v.mobileInspection.version); return q; },
        single() { single = true; return q; }, maybeSingle() { single = true; return q; },
        insert(p) { mode = 'insert'; payload = p; return q; }, update(p) { mode = 'update'; payload = p; return q; },
        then(resolve,reject) { return Promise.resolve().then(() => {
          if (mode === 'insert' && table === 'vehicle_documents' && state.rejectDocument) return { data: null, error: new Error('document offline') };
          if (mode === 'update' && state.rejectUpdate) return { data: null, error: new Error('update offline') };
          let rows = tables[table].filter(row => filters.every(fn => fn(row)));
          if (mode === 'insert') { const row = { id: ++sequence, ...structuredClone(payload) }; tables[table].push(row); rows = [row]; }
          if (mode === 'update') rows.forEach(row => Object.assign(row, structuredClone(payload)));
          if (mode === 'insert' && table === 'cars' && state.loseInsertResponse) { state.loseInsertResponse = false; return { data: null, error: new Error('response lost') }; }
          if (mode === 'update' && state.loseUpdateResponse) { state.loseUpdateResponse = false; return { data: null, error: new Error('response lost') }; }
          return { data: structuredClone(single ? rows[0] || null : rows), error: null };
        }).then(resolve,reject); },
      }; return q;
    },
  }; return client;
}
const makeService = client => createInspectionService({ client, username: 'test', now: () => instant, uuid: () => uuid, snapshots: { async findFresh() { return null; }, async save(_id,_payload,output) { return { output }; } } });
const photo = () => new File([new Uint8Array([255,216,255,1,2,3])], 'test.jpg', { type: 'image/jpeg' });

test('new inspection creates the ordinary vehicle immediately and retains contact and prices', () => {
  const form = { ...fixture(), buyEstimate: '100000', buyEstimateMax: '110000' };
  const car = buildNewInspection(form, { username: 'test', creationKey: uuid, now: instant });
  assert.equal(car.status, 'valuation'); assert.equal(car.name, 'Renault Clio'); assert.equal(car.buy_estimate_max, 110000);
  assert.equal(car.customer_info.firstName, 'Testovací zákazník'); assert.equal(car.technical_params.mobileInspection.creationKey, uuid);
});

test('creation requires identity; invalid VIN, price ranges and numeric values are rejected', () => {
  for (const patch of [{ vin: '', spz: '' }, { vin: 'III' }, { km: '-1' }, { year: '1800' }, { buyEstimate: '20', buyEstimateMax: '10' }, { approvedPriceMax: '10' }, { customerEmail: 'invalid' }]) assert.ok(validateInspectionForm({ ...fixture(), ...patch }, { creating: true }));
});

test('patch saves only changed fields, preserving other technical data, customer data and notes', () => {
  const car = { ...buildNewInspection(fixture(), { username: 'test', creationKey: uuid }), technical_params: { brand: 'Renault', model: 'Clio', fuel: 'Benzín', custom: 'keep' }, customer_info: { firstName: 'Jan', lastName: 'Novák', company: 'keep' }, notes: ['keep'] };
  const baseline = readInspectionForm(car), form = { ...baseline, powerKw: '66', customerPhone: '777123456' };
  const patch = buildFormPatch(car, changedFormFields(form, baseline), baseline);
  assert.equal(patch.technical_params.custom, 'keep'); assert.equal(patch.customer_info.company, 'keep'); assert.equal(patch.customer_info.lastName, 'Novák'); assert.equal(patch.notes, undefined);
});

test('conflicting colleague edits fail instead of being overwritten; identical retries are accepted', () => {
  const car = buildNewInspection(fixture(), { username: 'test', creationKey: uuid });
  const baseline = readInspectionForm(car); car.km = 70000;
  assert.throws(() => buildFormPatch(car, { km: '60000' }, baseline), /kolega/);
  assert.equal(buildFormPatch(car, { km: '70000' }, baseline).km, 70000);
});

test('vehicle card can edit or remove existing damage notes without losing photos or other fields', async () => {
  const client = fakeClient(), service = makeService(client);
  const car = await service.create(fixture(), uuid);
  const row = client.tables.cars[0];
  row.damage_report = { exterior: 'Původní oděrka', interior: 'Původní interiér',
    inspectionPhotos: [{ id: 'existing', url: 'https://test.supabase.co/existing.jpg' }], repairCostEstimate: 1200 };
  row.photos = [row.damage_report.inspectionPhotos[0].url];
  const original = readDamageNotes(row.damage_report, row.technical_params);
  row.damage_report.interior = 'Doplněno kolegou';
  const saved = await service.saveDamageNotes(car.id, { exterior: '', note: 'Nová poznámka' }, original);
  assert.equal(saved.damage_report.exterior, '');
  assert.equal(saved.damage_report.note, 'Nová poznámka');
  assert.equal(saved.damage_report.interior, 'Doplněno kolegou');
  assert.deepEqual(saved.damage_report.inspectionPhotos, row.damage_report.inspectionPhotos);
  assert.deepEqual(saved.photos, row.photos);
  assert.equal(saved.damage_report.repairCostEstimate, 1200);
  await assert.rejects(service.saveDamageNotes(car.id, { interior: 'Moje změna' }, original), /mezitím někdo upravil/);
});

test('damage notes save without a new photo and stay on the finished vehicle with its photos and analysis', async () => {
  const client = fakeClient(), service = makeService(client);
  const analysis = { summary: 'Prověřit ventil EGR.', cost: { min: null, max: null }, checks: [], sources: [] };
  client.state.functionResults = { 'analyze-mobile-technical-problem': { data: analysis } };
  const car = await service.create({ ...fixture(), technicalProblem: 'P0401 při zahřátém motoru' }, uuid);
  const baseline = readInspectionForm(car);
  const form = { ...baseline, damageNote: 'Oděrka na nárazníku.', preparationCosts: '1200' };
  const withNotes = await service.saveForm(car.id, form, baseline);
  assert.equal(withNotes.damage_report.note, form.damageNote);
  assert.equal(withNotes.damage_report.repairCostEstimate, 1200);
  assert.deepEqual(withNotes.photos, []);

  const result = await service.analyzeTechnicalProblem(form);
  await service.saveTechnicalProblemAnalysis(car.id, form.technicalProblem, result, baseline.technicalProblem);
  const withPhoto = await service.upload(car.id, photo(), { kind: 'damage', description: form.damageNote });
  assert.equal(withPhoto.damage_report.otherDamage, undefined);
  const finished = await service.complete(car.id);
  assert.equal(readInspectionForm(finished).damageNote, form.damageNote);
  assert.equal(finished.damage_report.inspectionPhotos[0].url, finished.photos[0]);
  assert.equal(finished.technical_params.mobileInspection.technicalProblem.analysis.problems[0].analysis.summary, analysis.summary);
});

test('equipment from the stock form saves on the same card alongside technical changes', async () => {
  const client = fakeClient(), service = makeService(client);
  const created = await service.create(fixture(), uuid);
  const stored = client.tables.cars[0];
  stored.equipment = { ABS: true, 'Starší položka': true };
  stored.technical_params.equipmentDetails = { secondWheelSet: 'yes' };
  const car = await service.get(created.id);
  const edited = buildEquipmentDetailsUpdate({ ...car, equipment: { ...car.equipment, ABS: false } }, 'twoKeys', 'yes');
  const changes = changedEquipmentFields(car, edited);
  stored.checklist['Jiná položka'] = true;
  stored.technical_params.equipmentDetails.notes = 'Doplnil kolega';
  const baseline = readInspectionForm(car);
  const saved = await service.saveForm(car.id, { ...baseline, powerKw: '66' }, baseline, changes);
  assert.deepEqual(saved.equipment, { ABS: false, 'Starší položka': true });
  assert.deepEqual(saved.technical_params.equipmentDetails, { secondWheelSet: 'yes', twoKeys: 'yes', notes: 'Doplnil kolega' });
  assert.equal(saved.technical_params.powerKw, '66');
  assert.deepEqual(saved.checklist, { 'Počet klíčů 2x': true, 'Jiná položka': true });
});

test('technical problem analysis is saved to the vehicle and cleared when symptoms change', async () => {
  const client = fakeClient(), service = makeService(client);
  const analysis = { summary: 'Prověřit ventil EGR.', cost: { min: null, max: null }, checks: [], sources: [] };
  client.state.functionResults = { 'analyze-mobile-technical-problem': { data: analysis } };
  const car = await service.create({ ...fixture(), technicalProblem: 'P0401 při zahřátém motoru' }, uuid);
  const form = readInspectionForm(car);
  const result = await service.analyzeTechnicalProblem(form);
  const saved = await service.saveTechnicalProblemAnalysis(car.id, form.technicalProblem, result, form.technicalProblem);
  assert.deepEqual(saved.technical_params.mobileInspection.technicalProblem, {
    note: 'P0401 při zahřátém motoru', analysis: { problems: [{ problem: 'P0401 při zahřátém motoru', analysis }] },
  });
  assert.deepEqual(client.calls[0].body, {
    problem: 'P0401 při zahřátém motoru',
    vehicle: { brand: 'Renault', model: 'Clio', year: '2020', km: '50000', fuel: 'Benzín' },
  });
  const baseline = readInspectionForm(saved);
  const updated = await service.saveForm(saved.id, { ...baseline, technicalProblem: 'Ztráta výkonu za studena' }, baseline);
  assert.deepEqual(updated.technical_params.mobileInspection.technicalProblem, { note: 'Ztráta výkonu za studena' });
});

test('technical problem analysis can run before creation and ignores unrelated draft validation', async () => {
  const client = fakeClient(), service = makeService(client);
  const analysis = { summary: 'Prověřit ventil EGR.', cost: { min: null, max: null }, checks: [], sources: [] };
  client.state.functionResults = { 'analyze-mobile-technical-problem': { data: analysis } };
  const draft = { ...fixture(), vin: '', spz: '', customerEmail: 'incomplete', technicalProblem: 'P0401 při zahřátém motoru' };
  const result = await service.analyzeTechnicalProblem(draft);
  assert.deepEqual(result, { problems: [{ problem: draft.technicalProblem, analysis }] });
  assert.equal(client.tables.cars.length, 0);
  const saved = await service.create({ ...draft, spz: fixture().spz, customerEmail: '' }, uuid, { note: draft.technicalProblem, analysis: result });
  assert.deepEqual(saved.technical_params.mobileInspection.technicalProblem.analysis, result);
});

test('comma-separated faults run one by one without losing context or stopping after a failed fault', async () => {
  const client = fakeClient(), service = makeService(client);
  const commaList = 'Píská z levého kola, hlavně při brzdění, nefunguje klimatizace';
  const problems = ['Píská z levého kola, hlavně při brzdění', 'nefunguje klimatizace', 'Únik asi 2,5 l oleje'];
  let releaseFirst;
  const firstInFlight = new Promise(resolve => { releaseFirst = resolve; });
  let signalFirst;
  const firstStarted = new Promise(resolve => { signalFirst = resolve; });
  client.state.functionResults = {
    'analyze-mobile-technical-problem': async body => {
      if (body.mode === 'split') return { data: { problems: problems.slice(0, 2) } };
      if (body.problem === problems[0]) { signalFirst(); await firstInFlight; }
      if (body.problem === problems[1]) return { error: new Error('Závadu se nepodařilo vyhodnotit.') };
      return { data: { summary: body.problem } };
    },
  };
  const progress = [];
  const pending = service.analyzeTechnicalProblem({ ...fixture(), technicalProblem: `${commaList}\n${problems[2]}` }, (...args) => progress.push(args));
  await firstStarted;
  assert.deepEqual(client.calls.map(call => call.body.problem), [commaList, problems[0]]);
  releaseFirst();
  const result = await pending;
  assert.deepEqual(client.calls.map(call => call.body.problem), [commaList, ...problems]);
  assert.deepEqual(progress, [[1, 3], [2, 3], [3, 3]]);
  assert.deepEqual(result.problems, [
    { problem: problems[0], analysis: { summary: problems[0] } },
    { problem: problems[1], error: 'Závadu se nepodařilo vyhodnotit.' },
    { problem: problems[2], analysis: { summary: problems[2] } },
  ]);
});

test('a lost creation response can be retried with the same key without a duplicate car', async () => {
  const client = fakeClient(), service = makeService(client); client.state.loseInsertResponse = true;
  await assert.rejects(service.create(fixture(), uuid), /response lost/);
  const recovered = await service.create(fixture(), uuid);
  assert.equal(client.tables.cars.length, 1); assert.equal(recovered.id, client.tables.cars[0].id);
});

test('duplicate VIN or formatted SPZ resolves to the existing card', async () => {
  const client = fakeClient(), service = makeService(client); await service.create(fixture(), uuid);
  await assert.rejects(service.create({ ...fixture(), spz: '1ab2345' }, 'another-key'), DuplicateInspectionError);
  assert.equal(client.tables.cars.length, 1);
});

test('notes are idempotent after a lost response and retain existing notes', async () => {
  const client = fakeClient(), service = makeService(client), car = await service.create(fixture(), uuid);
  client.tables.cars[0].notes.push('Původní poznámka'); client.state.loseUpdateResponse = true;
  await assert.rejects(service.addNote(car.id, 'Nová poznámka', 'stable-note-key'), /response lost/);
  const saved = await service.addNote(car.id, 'Nová poznámka', 'stable-note-key');
  assert.equal(saved.notes.length, 2); assert.equal(saved.notes[0], 'Původní poznámka');
});

test('TP uploads privately into documents; a retry never duplicates it', async () => {
  const client = fakeClient(), service = makeService(client), car = await service.create(fixture(), uuid);
  await service.upload(car.id, photo(), { kind: 'tp', attachmentId: uuid });
  await service.upload(car.id, photo(), { kind: 'tp', attachmentId: uuid });
  assert.equal(client.tables.vehicle_documents.length, 1); assert.equal(client.tables.vehicle_documents[0].category, 'Technický průkaz');
  assert.equal(client.objects.size, 1); assert.ok([...client.objects.keys()][0].startsWith('vehicle-documents/'));
  assert.equal(client.tables.cars[0].photos.length, 0);
});

test('damage upload preserves descriptions and connects the same photo to the regular gallery', async () => {
  const client = fakeClient(), service = makeService(client), car = await service.create(fixture(), uuid);
  client.tables.cars[0].damage_report = { exterior: 'Původní oděrka', technical: 'keep' };
  const options = { kind: 'damage', area: 'exterior', description: 'Levé dveře', attachmentId: uuid };
  await service.upload(car.id, photo(), options); const saved = await service.upload(car.id, photo(), options);
  assert.equal(saved.photos.length, 1); assert.equal(saved.damage_report.inspectionPhotos.length, 1); assert.equal(saved.damage_report.technical, 'keep');
  assert.ok(saved.damage_report.exterior.includes('Původní oděrka')); assert.ok(saved.damage_report.exterior.includes('Levé dveře'));
});

test('a lost attachment response never deletes a successfully attached file', async () => {
  const client = fakeClient(), service = makeService(client), car = await service.create(fixture(), uuid); client.state.loseUpdateResponse = true;
  const saved = await service.upload(car.id, photo(), { kind: 'vehicle', attachmentId: uuid });
  assert.equal(saved.photos.length, 1); assert.equal(client.objects.size, 1); assert.ok(!client.calls.some(c => c.removed));
});

test('failed TP attachment keeps its stable object for retry; successful retry attaches exactly once', async () => {
  const client = fakeClient(), service = makeService(client), car = await service.create(fixture(), uuid); client.state.rejectDocument = true;
  await assert.rejects(service.upload(car.id, photo(), { kind: 'tp', attachmentId: uuid }), /offline/);
  assert.equal(client.objects.size, 1); client.state.rejectDocument = false;
  await service.upload(car.id, photo(), { kind: 'tp', attachmentId: uuid });
  assert.equal(client.objects.size, 1); assert.equal(client.tables.vehicle_documents.length, 1);
});

test('unsupported files and invalid legacy damage categories never start an upload', async () => {
  const client = fakeClient(), service = makeService(client), car = await service.create(fixture(), uuid);
  await assert.rejects(service.upload(car.id, new File(['bad'], 'bad.svg', { type: 'image/svg+xml' }), { kind: 'vehicle' }));
  await assert.rejects(service.upload(car.id, photo(), { kind: 'damage', area: 'invalid' }));
  assert.equal(client.objects.size, 0);
});

test('damage photos can be uploaded without a location or description', async () => {
  const client = fakeClient(), service = makeService(client), car = await service.create(fixture(), uuid);
  client.tables.cars[0].damage_report.exterior = 'Původní oděrka';
  const saved = await service.upload(car.id, photo(), { kind: 'damage' });
  assert.equal(saved.photos.length, 1);
  assert.equal(saved.damage_report.exterior, 'Původní oděrka');
  assert.equal(saved.damage_report.inspectionPhotos[0].area, undefined);
  assert.equal(saved.damage_report.inspectionPhotos[0].description, '');
});

test('saving loaded registry data fills blanks without overwriting manual data', async () => {
  const client = fakeClient(), service = makeService(client), car = await service.create(fixture(), uuid);
  const result = await service.extract(car.id); assert.equal(client.tables.cars[0].technical_params.powerKw, '');
  const saved = await service.applyExtraction(car.id, { ...result, technicalParams: { ...result.technicalParams, fuel: 'Nafta' } });
  assert.equal(saved.technical_params.fuel, 'Benzín'); assert.equal(saved.technical_params.powerKw, '66');
});

test('loaded technical data is rejected when another edit changes the saved VIN', async () => {
  const client = fakeClient(), service = makeService(client), car = await service.create(fixture(), uuid);
  const result = await service.extract(car.id);
  client.tables.cars[0].vin = 'VF1FL000272669225';
  await assert.rejects(service.applyExtraction(car.id, result), /VIN v kartě se během načítání změnil/);
  assert.equal(client.tables.cars[0].technical_params.powerKw, '');
});

test('technical lookup reads VIN from the TP when missing and combines both sources', async () => {
  const client = fakeClient(), service = makeService(client);
  const car = await service.create({ ...fixture(), vin: '' }, uuid);
  await service.upload(car.id, photo(), { kind: 'tp' });
  client.state.functionResults = {
    'analyze-vehicle-technical-data': { data: { technicalParams: { vin: fixture().vin, transmission: 'Manuální', powerKw: '65' }, report: 'TP' } },
  };
  const result = await service.extract(car.id);
  assert.deepEqual(client.calls.map(call => call.name), ['analyze-vehicle-technical-data', 'fetch-vehicle-registry-data']);
  assert.equal(client.calls[0].body.readTechnicalCardVin, true);
  assert.equal(client.calls[1].body.vin, fixture().vin);
  assert.deepEqual(result.technicalParams, { vin: fixture().vin, transmission: 'Manuální', powerKw: '66', fuel: 'Benzín' });
  assert.equal(client.tables.cars[0].vin, '');
});

test('technical lookup retains TP data when the registry fails and skips a mismatched TP', async () => {
  const client = fakeClient(), service = makeService(client), car = await service.create(fixture(), uuid);
  await service.upload(car.id, photo(), { kind: 'tp' });
  client.state.functionResults = {
    'analyze-vehicle-technical-data': { data: { technicalParams: { vin: car.vin, transmission: 'Manuální' } } },
    'fetch-vehicle-registry-data': { error: new Error('Služba je nedostupná.') },
  };
  const result = await service.extract(car.id);
  assert.equal(result.technicalParams.transmission, 'Manuální');
  assert.match(result.warnings[0], /Datová kostka/);

  delete client.state.functionResults['fetch-vehicle-registry-data'];
  client.state.functionResults['analyze-vehicle-technical-data'].data.technicalParams.vin = 'VF1FL000272669225';
  const mismatched = await service.extract(car.id);
  assert.equal(mismatched.technicalParams.transmission, undefined);
  assert.equal(mismatched.technicalParams.powerKw, '66');
  assert.match(mismatched.warnings[0], /liší/);
});

test('market requests use saved technical data and costs, while cached results do not modify saved prices', async () => {
  const client = fakeClient(), cached = { output: { purchasePriceLow: 100000 } };
  const service = createInspectionService({ client, username: 'test', snapshots: { async findFresh() { return cached; } } });
  const car = await service.create({ ...fixture(), preparationCosts: '7000' }, uuid);
  const payload = buildMarketPayload(car); assert.equal(payload.vehicle.mileage, 50000); assert.equal(payload.preparationCosts, 7000);
  const result = await service.estimate(car.id); assert.equal(result.cached, true); assert.equal(client.tables.cars[0].buy_estimate, null); assert.equal(client.calls.length, 0);
});

test('draft storage recovers text and baseline; quota and malformed data fail safely', () => {
  const values = new Map(), storage = { getItem: key => values.get(key), setItem: (key,v) => values.set(key,v) };
  const draft = { creationKey: uuid, carId: 1, form: fixture(), baseline: readInspectionForm(), note: 'Rozepsaná poznámka' };
  assert.equal(writeInspectionDraft(storage, 'user', draft), true); assert.equal(readInspectionDraft(storage, 'user').note, draft.note);
  values.set('bad','{'); assert.equal(readInspectionDraft(storage,'bad'), null);
  assert.equal(writeInspectionDraft({ setItem() { throw Error('quota'); } }, 'user', draft), false);
});

test('typing while a save is in flight survives reconciliation with the server response', () => {
  const submitted = fixture(), current = { ...submitted, engine: 'Nově dopsaná motorizace' }, saved = { ...submitted, powerKw: '66' };
  const form = reconcileSavedForm(current, submitted, saved);
  assert.equal(form.engine, current.engine); assert.equal(form.powerKw, '66');
});

test('completing an inspection keeps the ordinary vehicle workflow and all unrelated fields', async () => {
  const client = fakeClient(), service = makeService(client), car = await service.create(fixture(), uuid);
  const saved = await service.complete(car.id);
  assert.equal(saved.status, 'valuation'); assert.ok(saved.technical_params.mobileInspection.completedAt); assert.equal(saved.customer_info.firstName, fixture().customerName);
});

test('pricing a legacy card also saves the displayed valuation date when it was missing', async () => {
  const client = fakeClient(), service = makeService(client), car = await service.create(fixture(), uuid);
  client.tables.cars[0].valuation_date = null;
  const baseline = readInspectionForm({ ...car, valuation_date: null });
  const saved = await service.saveForm(car.id, { ...baseline, buyEstimate: '150000' }, baseline);
  assert.equal(saved.valuation_date, baseline.valuationDate); assert.equal(saved.buy_estimate, 150000);
});
