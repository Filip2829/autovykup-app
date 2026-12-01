import { useEffect, useState } from 'react';
import { sharingApi } from './sharingApi.js';
import ManagerValuationDetails from './ManagerValuationDetails.jsx';
import { companyProfile } from '../marketing/config/companyProfile.js';
import { managerPriceRanges, managerValuationEmail, managerValuationRecipient, readManagerPrices } from '../../supabase/functions/_shared/managerValuationReply.js';
import './sharing.css';

const labels = { vin: 'VIN', spz: 'SPZ', year: 'Rok', km: 'Nájezd km', fuel: 'Palivo', engine: 'Motorizace', transmission: 'Převodovka', drive: 'Pohon', powerKw: 'Výkon kW', color: 'Barva' };

function ManagerReplyForm({ token, vehicle, initialNote, emailAvailable }) {
  const [note, setNote] = useState(initialNote.note);
  const [prices, setPrices] = useState(initialNote.prices || {});
  const [saved, setSaved] = useState(initialNote);
  const [busy, setBusy] = useState('');
  const [emailDraft, setEmailDraft] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  async function save(event) {
    event.preventDefault();
    const sending = event.nativeEvent.submitter?.value === 'send';
    const preparingEmail = sending && !emailAvailable;
    const parsed = readManagerPrices(prices, sending);
    setStatus('');
    setEmailDraft('');
    if (parsed.error) { setError(parsed.error); return; }
    setBusy(sending ? 'send' : 'save');
    setError('');
    try {
      const result = await sharingApi(sending && emailAvailable ? 'send-manager-valuation' : 'save-manager-note', {
        token, note, prices: parsed.prices, revision: saved.revision,
      });
      setNote(result.note);
      setPrices(result.prices);
      setSaved(result);
      if (result.sendError) setError(result.sendError);
      else if (preparingEmail) {
        const { subject, text } = managerValuationEmail(vehicle, result.prices, '', token);
        const draft = `mailto:${managerValuationRecipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
        setEmailDraft(draft);
        setStatus('Nacenění bylo uloženo. Odeslání potvrďte v e-mailové aplikaci.');
        window.location.href = draft;
      }
      else setStatus(sending ? 'Nacenění bylo odesláno výkupčímu.' : 'Nacenění bylo uloženo.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }

  return <section className="offerCard">
    <h2>Nacenění od manažera</h2>
    <form className="offerNoteForm" onSubmit={save}>
      <div className="offerManagerPrices">
        {managerPriceRanges.map(({ label, min, max }) => (
          <fieldset key={min} disabled={Boolean(busy)}>
            <legend>{label}</legend>
            <div className="offerPriceRange">
              <label>Od (Kč)<input type="text" inputMode="numeric" name={min} value={prices[min] ?? ''}
                onChange={event => { setPrices({ ...prices, [min]: event.target.value }); setStatus(''); setEmailDraft(''); }} /></label>
              <label>Do (Kč)<input type="text" inputMode="numeric" name={max} value={prices[max] ?? ''}
                onChange={event => { setPrices({ ...prices, [max]: event.target.value }); setStatus(''); setEmailDraft(''); }} /></label>
            </div>
          </fieldset>
        ))}
      </div>
      <label htmlFor="manager-note">Poznámka k nacenění</label>
      <textarea id="manager-note" value={note} maxLength={2000} rows={5} disabled={Boolean(busy)}
        onChange={event => { setNote(event.target.value); setStatus(''); setEmailDraft(''); }} />
      <div className="shareActions">
        <button type="submit" value="save" disabled={Boolean(busy)}>{busy === 'save' ? 'Ukládám…' : 'Uložit nacenění'}</button>
        <button type="submit" value="send" disabled={Boolean(busy)}>
          {busy === 'send' ? 'Zpracovávám…' : emailAvailable ? 'Odeslat výkupčímu' : 'Otevřít e-mail výkupčímu'}
        </button>
      </div>
      <p className="offerMailRecipient">{emailAvailable
        ? `Příjemce: ${managerValuationRecipient}`
        : `Zpráva pro ${managerValuationRecipient} se otevře v e-mailové aplikaci. Tam ji odešlete.`}</p>
      {status && <p role="status">{status}</p>}
      {emailDraft && <a href={emailDraft}>Znovu otevřít předvyplněný e-mail</a>}
      {error && <p role="alert" className="shareError">{error}</p>}
    </form>
  </section>;
}

export default function PublicVehicleOffer() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    const token = window.location.hash.slice(1);
    sharingApi('view', { token }).then(result => { if (active) { setData({ ...result, token }); setError(''); } }).catch(e => { if (active) { setError(e.message); setData(null); } }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [refresh]);
  function reload() { setBusy(true); setRefresh(n => n + 1); }
  return <main className="publicVehicleOffer">
    <header><a href="https://www.opportunity.cz" rel="noreferrer">OPPORTUNITY</a><span>{data?.audience === 'manager' ? 'Nacenění vozidla' : 'Nabídka vozidla'}</span></header>
    {busy && <p role="status">Načítám nabídku…</p>}{error && <div role="alert" className="offerCard"><h1>Nabídka není dostupná</h1><p>{error}</p><p>Požádejte prodejce o nový odkaz.</p></div>}
    {data && <>
      <section className="offerIntro"><p className="offerEyebrow">{{ aaa: 'Podklady k nacenění', buyer: 'Prohlédněte si vůz', manager: 'Podklady pro manažera' }[data.audience]}</p><h1>{data.vehicle.name}</h1><p>{[data.vehicle.year, data.vehicle.km && `${Number(data.vehicle.km).toLocaleString('cs-CZ')} km`, data.vehicle.fuel, data.vehicle.transmission].filter(Boolean).join(' · ')}</p></section>
      <section className="offerCard"><h2>Informace o vozidle</h2><dl className="offerFacts">{Object.entries(labels).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{data.vehicle[key] || 'Neuvedeno'}</dd></div>)}<div><dt>Platnost STK do</dt><dd>{data.vehicle.stkValidUntil ? new Date(`${data.vehicle.stkValidUntil}T12:00:00`).toLocaleDateString('cs-CZ') : data.vehicle.stkDeclared === 'yes' ? 'Platná dle zákazníka, datum neuvedeno' : data.vehicle.stkDeclared === 'no' ? 'Dle zákazníka bez platné STK' : 'Neuvedeno'}</dd></div><div><dt>Odpočet DPH</dt><dd>{{ yes: 'Ano', no: 'Ne', unknown: 'Neuvedeno / neověřeno' }[data.vehicle.vat]}</dd></div></dl></section>
      {data.audience === 'manager' && <ManagerValuationDetails valuation={data.managerValuation} />}
      {data.message && <section className="offerCard"><h2>{data.audience === 'manager' ? 'Poznámky pro manažera' : 'Informace od prodejce'}</h2><p className="offerMessage">{data.message}</p></section>}
      {data.audience === 'manager' && data.managerNote && <ManagerReplyForm
        key={`${data.token}:${data.managerNote.revision}`}
        token={data.token}
        vehicle={data.vehicle}
        initialNote={data.managerNote}
        emailAvailable={data.emailAvailable}
      />}
      {data.missing.length > 0 && <p className="shareWarning">Dosud nedodané podklady: {data.missing.join(', ')}.</p>}
      <section className="offerCard"><h2>Fotografie vozu ({data.files.filter(f => f.kind === 'photo').length})</h2><div className="offerPhotos">{data.files.filter(f => f.kind === 'photo' && f.url).map(f => <a href={f.url} key={f.id} target="_blank" rel="noreferrer"><img src={f.url} alt={f.title} loading="lazy" /><span>{f.title} ↗</span></a>)}</div></section>
      {['tp', 'cebia'].map(kind => <section className="offerCard" key={kind}><h2>{kind === 'tp' ? 'Technický průkaz' : 'Výpis CEBIA'} ({data.files.filter(f => f.kind === kind).length})</h2>{!data.files.some(f => f.kind === kind) && <p>Podklad není součástí této nabídky.</p>}<div className="offerDocuments">{data.files.filter(f => f.kind === kind && f.url).map(f => <a key={f.id} href={f.url} target="_blank" rel="noreferrer">{f.title} · otevřít / stáhnout ↗</a>)}</div></section>)}
      <section className="offerCard"><h2>Kontakt na prodejce</h2><p>{companyProfile.company} · {companyProfile.salesperson.name}</p><p><a href={`tel:${companyProfile.salesperson.phone.replace(/\s/g, '')}`}>{companyProfile.salesperson.phone}</a> · <a href={`mailto:${companyProfile.salesperson.email}`}>{companyProfile.salesperson.email}</a></p><p>Platnost nabídky do {new Date(data.expiresAt).toLocaleString('cs-CZ')}.</p><button type="button" disabled={busy} onClick={reload}>Obnovit podklady</button></section>
    </>}
  </main>;
}
