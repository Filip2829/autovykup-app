import { cleanCustomerSubmission, missingCustomerPhotoMessage, textValue, validateContact, validateCustomerPrice } from './onlineValuation.js';
import { transferValuation } from './valuationConversion.js';

const username = 'Online nacenění';
const technicalFields = [
  'brand', 'model', 'version', 'bodyType', 'fuel', 'engine', 'powerKw', 'transmission',
  'drive', 'doors', 'seats', 'color', 'firstRegistration', 'registrationInCzechia',
  'productionYear', 'stkValidUntil', 'ownersCount', 'operatorsCount', 'vehicleStatus',
];
const photoPath = /^[\da-f-]{36}\.jpg$/i;

export class CustomerValuationError extends Error {
  constructor(message, code, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function technicalValues(source) {
  return Object.fromEntries(technicalFields.flatMap(key => {
    const raw = source?.[key];
    const value = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : textValue(raw, 180);
    return value ? [[key, value]] : [];
  }));
}

// Only evidence supplied by the document and registry may populate identity and technical fields.
export function extractCustomerVehicle(submission, document, registry, hasOdometerPhoto) {
  const tp = document.technicalParams || {};
  const vin = textValue(tp.vin).toUpperCase();
  const registration = textValue(tp.spz, 24).toUpperCase();
  const spz = /^[A-Z0-9 -]{3,24}$/.test(registration) && /[A-Z0-9]/.test(registration) ? registration : '';
  const registryTechnical = technicalValues(registry?.technicalParams);
  const registryAvailable = Object.keys(registryTechnical).length > 0;
  const technical = { ...technicalValues(tp), ...registryTechnical, vin };
  if (spz) technical.spz = spz;
  if (submission.equipment_description || submission.keys === 'yes' || submission.keys === 'no') {
    technical.equipmentDetails = {
      ...(submission.keys === 'yes' || submission.keys === 'no' ? { twoKeys: submission.keys } : {}),
      ...(submission.equipment_description ? { notes: submission.equipment_description } : {}),
    };
  }
  if (submission.vat === 'yes' || submission.vat === 'no') technical.vatDeductible = submission.vat;

  const yearText = technical.firstRegistration?.match(/^\d{4}/)?.[0] || technical.productionYear;
  const year = /^\d{4}$/.test(yearText || '') && Number(yearText) >= 1886 && Number(yearText) <= new Date().getFullYear() + 1
    ? Number(yearText) : null;
  const mileage = typeof tp.mileage === 'number' ? String(tp.mileage) : textValue(tp.mileage);
  const km = hasOdometerPhoto && /^\d{1,7}$/.test(mileage) && Number(mileage) <= 5000000 ? Number(mileage) : null;
  const data = {
    ...submission,
    ...Object.fromEntries(['brand', 'model', 'fuel', 'engine', 'transmission', 'drive'].map(key => [key, technical[key] || ''])),
    vin, spz, year, km,
  };
  const report = registryAvailable
    ? 'VIN načten ze zadní strany technického průkazu. Údaje z Datové kostky mají přednost před údaji z dokladu.'
    : 'VIN načten ze zadní strany technického průkazu. Datová kostka nevrátila dostupné údaje.';
  return { data, technical, report, registry_available: registryAvailable };
}

async function checked(result) {
  const { data, error } = await result;
  if (error) throw new Error(error.message || 'Poptávku se nepodařilo zpracovat.');
  return data;
}

async function signPhoto(db, id, photo) {
  const [folder, file, ...rest] = (photo?.path || '').split('/');
  if (folder !== id || !photoPath.test(file || '') || rest.length) throw new Error('Neplatná vazba fotografie.');
  const result = await checked(db.storage.from('valuation-photos').createSignedUrl(photo.path, 180));
  if (!result?.signedUrl) throw new Error('Nepodařilo se zpřístupnit fotografii.');
  return result.signedUrl;
}

export async function submitCustomerValuation(db, { id, hash, input }, { readDocument, lookupRegistry, transfer = transferValuation }) {
  async function rpc(payload) {
    const state = await checked(db.rpc('valuation_submit_with_required_photos', { p_id: id, p_hash: hash, p_payload: payload }));
    if (state.missing_shots?.length) {
      const code = state.missing_shots.length === 1 && state.missing_shots[0] === 'registration_back'
        ? 'registration_required' : 'photos_required';
      throw new CustomerValuationError(missingCustomerPhotoMessage(state.missing_shots), code, 422);
    }
    return state;
  }
  let state = await rpc(null);
  if (!state.submitted) {
    const errors = [...validateContact(input), validateCustomerPrice(input.customer_expected_price)].filter(Boolean);
    if (errors.length) throw new CustomerValuationError(errors.join(' '), 'invalid_submission');
    if (!state.registration) {
      throw new CustomerValuationError('Přidejte čitelnou fotografii zadní strany technického průkazu.', 'registration_required', 422);
    }

    const allowed = await checked(db.rpc('valuation_rate_limit', { p_key: 'read-registration:' + id, p_max: 8 }));
    if (!allowed) throw new CustomerValuationError('Čitelnost dokladu jste ověřovali příliš často. Zkuste to později.', 'reading_limit', 429);

    let document;
    let odometerUrl = '';
    try {
      const registrationUrl = await signPhoto(db, id, state.registration);
      if (state.odometer) odometerUrl = await signPhoto(db, id, state.odometer).catch(() => '');
      document = await readDocument(registrationUrl, odometerUrl);
    } catch {
      throw new CustomerValuationError('Technický průkaz se teď nepodařilo ověřit. Zkuste žádost odeslat znovu.', 'document_unavailable', 503);
    }
    const vin = textValue(document?.technicalParams?.vin).toUpperCase();
    if (document?.registrationBackReadable !== true || !/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) {
      throw new CustomerValuationError('Ze zadní strany technického průkazu jsme nepřečetli celý VIN. Nahraďte ji ostrým snímkem bez odlesků.', 'registration_unreadable', 422);
    }
    let registry;
    try {
      registry = await lookupRegistry(vin);
    } catch {
      throw new CustomerValuationError('Datová kostka je dočasně nedostupná. Vaše údaje i fotografie zůstaly ve formuláři. Zkuste odeslání zopakovat.', 'registry_unavailable', 503);
    }
    const enriched = extractCustomerVehicle(cleanCustomerSubmission(input), document, registry?.technicalParams ? registry : null, Boolean(odometerUrl));
    if (!enriched.registry_available) {
      throw new CustomerValuationError('Datová kostka VIN nepotvrdila. Zkontrolujte čitelnost celého VIN na zadní straně dokladu.', 'registration_unreadable', 422);
    }
    state = await rpc({ ...enriched, registration_id: state.registration.id, odometer_id: enriched.data.km == null ? null : state.odometer.id });
  }

  if (state.car_id) {
    try {
      await transfer(db, { id, carId: state.car_id, username });
    } catch {
      // The submitted request and its linked car already exist. Repeating submit,
      // or completing the transfer from the staff inbox, safely resumes the copy.
      console.error('Online valuation attachment transfer incomplete', id);
      throw new CustomerValuationError('Žádost jsme uložili. Přenos fotografií se nedokončil. Zkuste odeslání zopakovat.', 'transfer_incomplete', 503);
    }
  }
  return { number: state.number };
}
