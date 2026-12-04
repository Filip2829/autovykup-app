import { useEffect, useRef, useState } from 'react';
import { CarFront, Camera, CheckCircle2, ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import {
  customerDocumentShots, customerPhotoShots, customerQuestions, missingCustomerPhotoMessage,
  missingCustomerPhotoShots, requiredCustomerPhotoShots, requiredRegistrationShot,
  shots, supplementFields, validateContact, validateCustomerPrice,
} from '../../supabase/functions/_shared/onlineValuation.js';
import { optimizePhoto, valuationApi } from './api.js';
import './valuation.css';

const steps = ['Kontakt', 'Fotografie vozu', 'Stav a historie'];
const answerLabels = { yes: 'Ano', no: 'Ne', unknown: 'Nevím' };
const descriptionLabels = { accident: 'Popis havárie', damage: 'Popis současného poškození', faults: 'Popis technických závad' };

function Field({ label, children }) {
  return <label className="ov-field"><span>{label}</span>{children}</label>;
}

function Captcha({ onToken }) {
  const ref = useRef(null);
  useEffect(() => {
    const key = import.meta.env.VITE_VALUATION_TURNSTILE_SITE_KEY;
    if (!key) return;
    let widget;
    let cancelled = false;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload = () => {
      if (!cancelled && window.turnstile) {
        widget = window.turnstile.render(ref.current, { sitekey: key, callback: onToken, 'expired-callback': () => onToken('') });
      }
    };
    document.head.appendChild(script);
    return () => { cancelled = true; if (widget != null) window.turnstile?.remove(widget); script.remove(); };
  }, [onToken]);
  return <div ref={ref} />;
}

export function PhotoPicker({ photos, setPhotos, requiredShots = [], onWorkingChange }) {
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);

  function setPhotoWork(value) {
    setWorking(value);
    onWorkingChange?.(value);
  }

  async function add(files, shot) {
    if (!files.length) return;
    setPhotoWork(true);
    setError('');
    try {
      if (photos.length + files.length > 24) throw new Error('Nejvýše 24 fotografií.');
      const next = [];
      for (const file of files) {
        const photo = await optimizePhoto(file, { document: shot.startsWith('registration_') });
        next.push({ ...photo, shot, id: crypto.randomUUID() });
      }
      setPhotos(current => [...current, ...next]);
    } catch (e) {
      setError(e.message);
    } finally {
      setPhotoWork(false);
    }
  }

  async function remove(photo) {
    setError('');
    setPhotoWork(true);
    try {
      if (photo.uploaded) await valuationApi('remove_photo', { ...photo.session, photo_id: photo.uploadId });
      setPhotos(current => current.filter(item => item.id !== photo.id));
    } catch (e) {
      setError(e.message);
    } finally {
      setPhotoWork(false);
    }
  }

  function renderShot(shot) {
    const required = requiredShots.includes(shot);
    const isDocument = customerDocumentShots.includes(shot);
    const added = photos.filter(photo => photo.shot === shot);
    const disabled = working || (isDocument && added.length > 0);
    const onChange = event => {
      const files = Array.from(event.target.files || []);
      event.target.value = '';
      add(files, shot);
    };
    return <div className={required ? 'ov-shot ov-shot-required' : 'ov-shot'} key={shot}>
      <Camera size={24} aria-hidden="true" />
      <strong>{shots[shot]}</strong>
      <small>{required ? 'Povinná fotografie' : 'Nepovinné'} · {added.length} ks</small>
      {shot === requiredRegistrationShot && <p className="ov-hint">Vyfoťte celou zadní stranu ostře, bez odlesků a se čitelným VIN v poli E.</p>}
      <div className="ov-shot-actions">
        <label className="ov-upload">Vybrat soubor<input disabled={disabled} aria-label={'Vybrat: ' + shots[shot]} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" multiple={!isDocument} onChange={onChange} /></label>
        <label className="ov-upload">Vyfotit<input disabled={disabled} aria-label={'Vyfotit: ' + shots[shot]} type="file" accept="image/*" capture="environment" onChange={onChange} /></label>
      </div>
      {added.length > 0 && <div className="ov-previews ov-shot-previews">
        {added.map(photo => <PhotoPreview key={photo.id} photo={photo} onRemove={() => remove(photo)} disabled={working} />)}
      </div>}
    </div>;
  }

  const missingCount = requiredShots.filter(shot => !photos.some(photo => photo.shot === shot)).length;
  return <>
    <p>Vyfoťte vůz za denního světla. Na technickém průkazu ponechte čitelné VIN a technické údaje. Jméno a adresu majitele zakryjte.</p>
    {requiredShots.length > 0 && <p aria-live="polite">Povinné fotografie: {requiredShots.length - missingCount} z {requiredShots.length}</p>}
    <div className="ov-shots ov-document-shots" role="group" aria-label="Technický průkaz">
      {customerDocumentShots.map(renderShot)}
    </div>
    <div className="ov-shots">
      {customerPhotoShots.filter(shot => !customerDocumentShots.includes(shot)).map(renderShot)}
    </div>
    {working && <p role="status">Připravuji fotografie…</p>}
    {error && <p role="alert" className="ov-error">{error}</p>}
    <p className="ov-hint">JPEG, PNG nebo WebP do 20 MB. HEIC podporují prohlížeče, které jej umí otevřít. Fotografie zmenšíme a odstraníme z nich původní metadata.</p>
  </>;
}

function PhotoPreview({ photo, onRemove, disabled }) {
  const ref = useRef(null);
  useEffect(() => {
    const url = URL.createObjectURL(photo.blob);
    ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo.blob]);
  return <div>
    <img ref={ref} alt={shots[photo.shot]} />
    <span>{shots[photo.shot]}</span>
    <button type="button" disabled={disabled} onClick={onRemove}>Odstranit</button>
  </div>;
}

async function uploadPhotos(session, photos, onProgress) {
  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i];
    if (!photo.uploaded) {
      const result = await valuationApi('upload', { ...session, shot: photo.shot, base64: photo.base64 });
      Object.assign(photo, { uploaded: true, uploadId: result.id, session });
    }
    onProgress(Math.round((i + 1) / photos.length * 100));
  }
}

export default function PublicValuation() {
  const [data, setData] = useState({ preferred_contact: 'phone' });
  const [step, setStep] = useState(0);
  const [photos, setPhotos] = useState([]);
  const [photoWorking, setPhotoWorking] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [reading, setReading] = useState(false);
  const [success, setSuccess] = useState('');
  const [captcha, setCaptcha] = useState('');
  const session = useRef(null);
  const lock = useRef(false);
  const missingPhotos = missingCustomerPhotoShots(photos.map(photo => photo.shot));
  const photoError = missingCustomerPhotoMessage(missingPhotos);
  const update = (key, value) => setData(current => ({ ...current, [key]: value }));

  function goTo(nextStep) {
    setStep(nextStep);
    setError('');
    window.scrollTo(0, 0);
  }

  function next() {
    if (step === 1 && photoWorking) return;
    const errors = step === 0 ? validateContact(data) : photoError ? [photoError] : [];
    if (errors.length) setError(errors.join(' '));
    else goTo(step + 1);
  }

  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;
    if (step < steps.length - 1) { next(); return; }
    const contactErrors = validateContact(data);
    if (contactErrors.length || photoError) {
      goTo(contactErrors.length ? 0 : 1);
      setError(contactErrors.length ? contactErrors.join(' ') : photoError);
      return;
    }
    const priceError = validateCustomerPrice(data.customer_expected_price);
    if (priceError) { setError(priceError); return; }

    lock.current = true;
    setBusy(true);
    setError('');
    setReading(false);
    try {
      if (!session.current) session.current = await valuationApi('begin', { honeypot: data.website || '', captcha });
      await uploadPhotos(session.current, photos, setProgress);
      setReading(true);
      const result = await valuationApi('submit', { ...session.current, data });
      setSuccess(result.number);
      setPhotos([]);
      window.scrollTo(0, 0);
    } catch (e) {
      if (['photos_required', 'registration_required', 'registration_unreadable'].includes(e.code)) goTo(1);
      setError(e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const input = (key, label, type, attributes = {}) => (
    <Field label={label}><input type={type} value={data[key] ?? ''} onChange={event => update(key, event.target.value)} {...attributes} /></Field>
  );
  const description = (key, label, placeholder) => (
    <Field label={label}><textarea maxLength={2000} value={data[key] || ''} placeholder={placeholder} onChange={event => update(key, event.target.value)} /></Field>
  );
  return <main className="ov-public ov">
    <header className="ov-brand"><CarFront /><div><strong>Opportunity</strong><span>Online nacenění vozidla</span></div><ShieldCheck /></header>
    {success ? <section className="ov-panel ov-success">
      <CheckCircle2 size={48} /><h1>Děkujeme za odeslání žádosti</h1>
      <p>Vaše vozidlo posoudíme a budeme Vás kontaktovat s orientační nabídkou.</p>
      <strong>Číslo poptávky: {success}</strong>
    </section> : <>
      <div className="ov-intro"><h1>Kolik může stát Vaše auto?</h1><p>Připravte si fotografie vozu a technický průkaz. Údaje o vozidle načteme z dokladu.</p></div>
      <ol className="ov-steps" aria-label="Průběh formuláře">{steps.map((label, index) =>
        <li key={label} aria-current={index === step ? 'step' : undefined} className={index <= step ? 'active' : ''}><b>{index + 1}</b><span>{label}</span></li>
      )}</ol>
      <form className="ov-panel" onSubmit={submit} noValidate>
        <fieldset disabled={busy}>
          <h2>{steps[step]}</h2>
          {step === 0 && <div className="ov-grid">
            {input('full_name', 'Jméno a příjmení *', 'text', { autoComplete: 'name', maxLength: 150, required: true })}
            {input('phone', 'Telefon *', 'tel', { autoComplete: 'tel', maxLength: 25, required: true })}
            {input('email', 'E-mail *', 'email', { autoComplete: 'email', maxLength: 254, required: true })}
            <Field label="Preferovaný kontakt"><select value={data.preferred_contact} onChange={event => update('preferred_contact', event.target.value)}><option value="phone">Telefon</option><option value="email">E-mail</option></select></Field>
          </div>}
          {step === 1 && <PhotoPicker photos={photos} setPhotos={setPhotos} requiredShots={requiredCustomerPhotoShots} onWorkingChange={setPhotoWorking} />}
          {step === 2 && <>
            <div className="ov-questions">{Object.entries(customerQuestions).map(([key, label]) => <div key={key}>
              <div className="ov-question"><span id={'ov-question-' + key}>{label}</span><div className="ov-answers" role="group" aria-labelledby={'ov-question-' + key}>
                {Object.entries(answerLabels).map(([value, answer]) => <button key={value} type="button" aria-pressed={(data[key] || 'unknown') === value} onClick={() => update(key, value)}>{answer}</button>)}
              </div></div>
              {data[key] === 'yes' && descriptionLabels[key] && description(key + '_description', descriptionLabels[key] + ' (nepovinné)')}
            </div>)}</div>
            {input('customer_expected_price', 'Vaše cenová představa (Kč)', 'number', { min: 0 })}
            {description('equipment_description', 'Popis výbavy (nepovinné)', 'Např. navigace, parkovací kamera nebo tažné zařízení')}
            {description('additional', 'Další informace (nepovinné)')}
            <PrivacyInfo />
            <label className="ov-trap" aria-hidden="true">Web<input tabIndex={-1} autoComplete="off" value={data.website || ''} onChange={event => update('website', event.target.value)} /></label>
            <Captcha onToken={setCaptcha} />
          </>}
          {error && <p className="ov-error" role="alert">{error}</p>}
          {busy && <div role="status">
            <p>{reading ? 'Čteme technický průkaz a načítáme údaje vozidla…' : 'Odesíláme fotografie… ' + progress + ' %'}</p>
            {reading ? <progress /> : <progress max={100} value={progress} />}
          </div>}
          <div className="ov-actions">
            {step > 0 && <button type="button" disabled={photoWorking} onClick={() => goTo(step - 1)}><ChevronLeft size={18} />Zpět</button>}
            {step < 2 ? <button key="continue" type="button" className="primary" disabled={photoWorking} onClick={next}>Pokračovat<ChevronRight size={18} /></button>
              : <button key="submit" type="submit" className="primary">Odeslat žádost o nacenění</button>}
          </div>
        </fieldset>
      </form>
      <p className="ov-footer">Orientační nabídku potvrdíme po osobní prohlídce. Odeslání žádosti Vás k prodeji nezavazuje.</p>
    </>}
  </main>;
}
function PrivacyInfo(){return <details className="ov-privacy"><summary>Jak zpracováváme Vaše osobní údaje</summary><p>Správcem je Opportunity s.r.o. Údaje a fotografie zpracováváme pro vyřízení Vaší žádosti a přípravu nabídky, tedy pro kroky před uzavřením smlouvy na Vaši žádost (čl. 6 odst. 1 písm. b GDPR). Odesláním neudělujete marketingový souhlas.</p><p>Údaje zpřístupníme oprávněným pracovníkům a poskytovatelům hostingu, databáze, čtení technických dokladů a doručování e-mailů. Neprovádíme automatizované rozhodování o výkupní ceně. Máte právo na přístup, opravu, výmaz, omezení zpracování a v příslušných případech přenositelnost i podání stížnosti u ÚOOÚ.</p><p>V případě dotazů nebo uplatnění svých práv využijte <a href="https://opportunity.renault.cz/o-nas/kontakty-brno-lisen/" target="_blank" rel="noreferrer">kontakty provozovatele</a>.</p></details>;}
export function CustomerValuationLink(){
 const [session]=useState(()=>{const [id,token]=window.location.hash.slice(1).split('/');return {id,token};});const [result,setResult]=useState(null);const [data,setData]=useState({});const [photos,setPhotos]=useState([]);const [error,setError]=useState('');const [done,setDone]=useState(false);const [busy,setBusy]=useState(false);const [progress,setProgress]=useState(0);const lock=useRef(false);
 useEffect(()=>{document.querySelector('meta[name="referrer"]')?.setAttribute('content','no-referrer');let active=true;valuationApi('public_read',session).then(r=>{if(active)setResult(r);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[session]);
 async function send(response){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{if(result.purpose==='offer')await valuationApi('respond',{...session,response});else {await uploadPhotos(session,photos,setProgress);await valuationApi('supplement_submit',{...session,...data});}setDone(true);window.history.replaceState(null,'',window.location.pathname);}catch(e){setError(e.message);}finally{lock.current=false;setBusy(false);}}
 return <main className="ov ov-public"><section className="ov-panel"><h1>Online nacenění</h1>{done?<p role="status">Děkujeme. Vaši odpověď jsme uložili.</p>:result?<><p>Poptávka {result.number}</p>{result.purpose==='offer'?<><h2>{result.vehicle}</h2><p className="ov-offer">{Number(result.offer.min).toLocaleString('cs-CZ')}{result.offer.max!=null&&result.offer.max!==result.offer.min?`–${Number(result.offer.max).toLocaleString('cs-CZ')}`:''} Kč</p><p className="ov-prewrap">{result.offer.body}</p><p>Zájem o orientační nabídku není kupní smlouvou. Konečnou cenu potvrdíme po osobní prohlídce.</p><div className="ov-actions">{[['accepted','Mám zájem o nabídku'],['declined','Nemám zájem'],['contact','Chci být kontaktován']].map(([value,label])=><button disabled={busy} key={value} onClick={()=>send(value)}>{label}</button>)}</div></>:<><h2>Doplnění informací</h2><p className="ov-prewrap">{result.message}</p>{result.fields.map(key=>key==='photos'?<PhotoPicker key={key} photos={photos} setPhotos={setPhotos}/>:<Field key={key} label={supplementFields[key]}><textarea maxLength={key==='vin'?17:2000} value={data[key]||''} onChange={e=>setData({...data,[key]:e.target.value})}/></Field>)}<button className="primary" disabled={busy} onClick={()=>send()}>Odeslat doplnění</button>{busy&&<progress value={progress} max={100}/>}</>}</>:!error&&<p>Načítání…</p>}{error&&<p className="ov-error" role="alert">{error}</p>}</section></main>;
}
