export const statuses = { new: 'Nová', in_progress: 'V řešení', awaiting_info: 'Čeká na doplnění', offer_sent: 'Nabídka odeslána', accepted: 'Nabídka přijata', declined: 'Nabídka odmítnuta', closed: 'Uzavřeno' };
export const shots = { front: 'Pohled zepředu', rear: 'Pohled zezadu', left: 'Levý bok', right: 'Pravý bok', interior: 'Interiér – přední sedačky', interior_rear: 'Interiér – zadní sedačky', dashboard: 'Tachometr', cabin_dashboard: 'Celá palubní deska', engine: 'Motorový prostor', boot: 'Zavazadlový prostor', seats: 'Sedadla', wheels: 'Kola a pneumatiky', damage: 'Poškození', registration_front: 'Technický průkaz – přední strana', registration_back: 'Technický průkaz – zadní strana', other: 'Další snímky' };
export const questions = { driveable: 'Je vozidlo pojízdné?', stk: 'Má platnou STK?', accident: 'Bylo havarované?', damage: 'Má viditelná poškození?', faults: 'Má známé technické závady?', serviced: 'Bylo pravidelně servisováno?', history: 'Má servisní knihu / elektronickou historii?', first_owner: 'Je po prvním majiteli?', tires: 'Má druhou sadu pneumatik?', keys: 'Má dva klíče?', financed: 'Je zatíženo úvěrem nebo leasingem?', vat: 'Je doložená možnost odpočtu DPH?' };
export const requiredRegistrationShot = 'registration_back';
export const basicValuationShots = ['front', 'rear', 'left', 'right', 'interior', 'interior_rear', 'dashboard', 'cabin_dashboard'];
export const customerDocumentShots = [requiredRegistrationShot, 'registration_front'];
export const requiredCustomerPhotoShots = [requiredRegistrationShot, ...basicValuationShots];
export const customerPhotoShots = [
  ...customerDocumentShots, ...basicValuationShots, 'engine', 'boot', 'damage', 'other',
];
export function missingCustomerPhotoShots(photoShots) {
  const provided = new Set(photoShots);
  return requiredCustomerPhotoShots.filter(shot => !provided.has(shot));
}
export function missingCustomerPhotoMessage(missing) {
  if (!missing.length) return '';
  if (missing.length === 1 && missing[0] === requiredRegistrationShot) {
    return 'Přidejte čitelnou fotografii zadní strany technického průkazu.';
  }
  return `Doplňte povinné fotografie: ${missing.map(shot => shots[shot]).join(', ')}.`;
}
export const customerQuestions = {
  accident: 'Bylo vozidlo havarované?',
  damage: 'Je vozidlo nyní poškozené?',
  faults: questions.faults,
  keys: questions.keys,
  financed: questions.financed,
  vat: 'Je možný odpočet DPH?',
};
export const supplementFields = { photos: 'Fotografie', vin: 'VIN', service_history: 'Servisní historie', damage_description: 'Informace o poškození', additional: 'Jiný údaj' };
export const priceFields = { buy_estimate: 'Návrh výkupní ceny od', buy_estimate_max: 'Návrh výkupní ceny do', approved_price: 'Schválená nabídka od / konkrétní cena', approved_price_max: 'Schválená nabídka do (nepovinné)', sale_estimate: 'Předpokládaná prodejní cena', preparation_cost: 'Náklady na přípravu' };
export function textValue(value, max = 2000) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
export function validateContact(data) {
  const errors = [];
  const phone = textValue(data.phone, 26);
  const email = textValue(data.email, 255);
  if (!textValue(data.full_name, 150)) errors.push('Vyplňte jméno a příjmení.');
  if (!/^\+?[\d\s()-]{7,25}$/.test(phone) || (phone.match(/\d/g) || []).length < 7) errors.push('Zkontrolujte telefon.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) errors.push('Zkontrolujte e-mail.');
  if (!['phone', 'email'].includes(data.preferred_contact)) errors.push('Vyberte preferovaný kontakt.');
  return errors;
}
export function validateCustomerPrice(value) {
  if (value !== '' && value != null && (!['number', 'string'].includes(typeof value) || !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 100000000)) {
    return 'Zkontrolujte cenovou představu.';
  }
  return '';
}
export function validateVehicle(data, contact = false) {
  const errors = [];
  for (const key of ['brand', 'model']) if (!textValue(data[key], 80)) errors.push('Vyplňte značku a model.');
  if (!textValue(data.spz, 24) || /[<>]/.test(data.spz) || [...String(data.spz||'')].some(c=>c.charCodeAt(0)<32)) errors.push('Vyplňte registrační značku (nejvýše 24 znaků).');
  if (String(data.spz || '').length > 24) errors.push('SPZ je příliš dlouhá.');
  if (!/^[A-HJ-NPR-Z0-9]{17}$/i.test(String(data.vin || '').trim())) errors.push('VIN musí mít 17 znaků bez I, O a Q; případně jej nechte prázdný.');
  if (data.year !== '' && data.year != null && (!Number.isInteger(Number(data.year)) || Number(data.year) < 1886 || Number(data.year) > new Date().getFullYear() + 1)) errors.push('Zkontrolujte rok první registrace.');
  if (data.km !== '' && data.km != null && (!Number.isInteger(Number(data.km)) || Number(data.km) < 0 || Number(data.km) > 5000000)) errors.push('Zkontrolujte nájezd kilometrů.');
  errors.push(validateCustomerPrice(data.customer_expected_price));
  if (contact) errors.push(...validateContact(data));
  return [...new Set(errors.filter(Boolean))];
}
export function cleanCustomerSubmission(input) {
  const data = Object.fromEntries(
    Object.keys(customerQuestions).map(key => [key, ['yes', 'no'].includes(input[key]) ? input[key] : 'unknown'])
  );
  for (const [key, length] of Object.entries({
    full_name: 150, phone: 25, email: 254, preferred_contact: 5, equipment_description: 2000, additional: 2000,
  })) data[key] = textValue(input[key], length);
  for (const key of ['accident', 'damage', 'faults']) {
    if (data[key] === 'yes') data[key + '_description'] = textValue(input[key + '_description']);
  }
  data.customer_expected_price = input.customer_expected_price == null || input.customer_expected_price === '' ? null : Number(input.customer_expected_price);
  data.privacy_version = '2026-10-27';
  return data;
}
export function cleanSubmission(input) {
  const result = {};
  const strings = ['spz','vin','brand','model','fuel','engine','transmission','drive','owner','last_service','full_name','phone','email','preferred_contact','equipment_description','additional','accident_description','damage_description','faults_description'];
  for (const key of strings) result[key] = textValue(input[key], ['equipment_description','additional','accident_description','damage_description','faults_description'].includes(key) ? 2000 : 254);
  result.vin = result.vin.toUpperCase();
  for (const key of ['year','km','customer_expected_price']) result[key] = input[key] === '' || input[key] == null ? null : Number(input[key]);
  for (const key of Object.keys(questions)) result[key] = ['yes','no','unknown'].includes(input[key]) ? input[key] : 'unknown';
  result.marketing_consent = input.marketing_consent === true;
  result.privacy_version = '2026-10-27';
  return result;
}
export function cleanPricing(input) {
  const result = { comment: textValue(input.comment, 4000) };
  for (const key of Object.keys(priceFields)) {
    const value = input[key];
    result[key] = value === '' || value == null ? null : Number(value);
    if (result[key] !== null && (!Number.isFinite(result[key]) || result[key] < 0 || result[key] > 100000000)) throw new Error('Neplatná cena.');
  }
  for (const key of ['buy_estimate', 'approved_price']) if (result[key + '_max'] !== null && (result[key] === null || result[key + '_max'] < result[key])) throw new Error('Horní hranice musí být vyšší nebo stejná jako dolní.');
  return result;
}
export function approvedOffer(pricing, body) {
  const p = cleanPricing(pricing);
  if (p.approved_price === null) throw new Error('Nejprve uložte schválenou nabídku.');
  if (!textValue(body, 10000)) throw new Error('Vyplňte text nabídky.');
  // Deliberate allowlist: no internal calculations can enter the public DTO.
  return { min: p.approved_price, max: p.approved_price_max, body: textValue(body, 10000) };
}
export function priceLabel(min, max) { return min == null ? 'Neuvedeno' : `${Number(min).toLocaleString('cs-CZ')}${max != null && Number(max) !== Number(min) ? '–' + Number(max).toLocaleString('cs-CZ') : ''} Kč`; }
export function offerText(data, pricing, signature) { return `Dobrý den,\n\nděkujeme Vám za zaslání informací a fotografií Vašeho vozidla ${data.brand} ${data.model}.\n\nNa základě dodaných podkladů stanovujeme orientační výkupní cenu na ${priceLabel(pricing.approved_price, pricing.approved_price_max)}.\n\nJedná se o předběžnou nabídku. Konečná výkupní cena bude potvrzena po osobní prohlídce vozidla a případné technické kontrole.\n\nV případě zájmu se s Vámi rádi domluvíme na termínu prohlídky. Reakce na tuto nabídku nepředstavuje uzavření kupní smlouvy.\n\nDěkujeme a přejeme pěkný den.\n${signature}`; }
