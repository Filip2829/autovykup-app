import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { approvedOffer, cleanCustomerSubmission, cleanPricing, cleanSubmission, customerDocumentShots, customerPhotoShots, customerQuestions, missingCustomerPhotoShots, offerText, requiredCustomerPhotoShots, requiredRegistrationShot, validateContact, validateVehicle } from '../../supabase/functions/_shared/onlineValuation.js';
import { extractCustomerVehicle, submitCustomerValuation } from '../../supabase/functions/_shared/customerValuationIntake.js';
import { hasRegistrationImageDetail } from '../../supabase/functions/_shared/registrationImage.js';

const valid={brand:'Morgan',model:'Plus Four',spz:'VETERAN 1',vin:'VF1FL000272669224',year:'',km:'',full_name:'Testovací zákazník',phone:'+420 777 000 000',email:'test@example.invalid',preferred_contact:'email'};
test('všechny značky, ruční model a neobvyklá SPZ; neznámé technické údaje neblokují',()=>assert.deepEqual(validateVehicle(valid,true),[]));
test('povinná identifikace a kontakty',()=>{for(const key of ['brand','model','spz','vin','full_name','phone','email'])assert.ok(validateVehicle({...valid,[key]:''},true).length,key);});
test('ověří VIN a přijme správný formát',()=>{assert.deepEqual(validateVehicle({...valid,vin:'VF1FL000272669224'}),[]);for(const vin of ['123','IIIIIIIIIIIIIIIII','OOOOOOOOOOOOOOOOO'])assert.ok(validateVehicle({...valid,vin}).length);});
test('odmítne chybný rok a nájezd',()=>{for(const year of ['abc',1800,3000,2020.5])assert.ok(validateVehicle({...valid,year}).length);for(const km of [-1,'abc',2.5,5000001])assert.ok(validateVehicle({...valid,km}).length);});
test('odmítne nesmyslnou cenovou představu',()=>{for(const price of [-1,'abc',Infinity])assert.ok(validateVehicle({...valid,customer_expected_price:price}).length);});
test('server ukládá jen povolená zákaznická data',()=>{const d=cleanSubmission({...valid,status:'accepted',pricing:{approved_price:1},converted_car_id:9,vat:'unknown',owner:'Firma'});assert.equal(d.status,undefined);assert.equal(d.pricing,undefined);assert.equal(d.converted_car_id,undefined);assert.equal(d.vat,'unknown');assert.equal(d.year,null);});
test('firemní vlastnictví nepotvrzuje odpočet DPH ani marketingový souhlas',()=>{const d=cleanSubmission({...valid,owner:'Firma',marketing_consent:'true'});assert.equal(d.vat,'unknown');assert.equal(d.marketing_consent,false);});
test('nacenění podporuje cenu i rozmezí',()=>{assert.equal(cleanPricing({approved_price:'300000'}).approved_price_max,null);assert.equal(cleanPricing({approved_price:300000,approved_price_max:310000}).approved_price_max,310000);});
test('odmítne obrácené rozmezí, neplatnou cenu i horní hranici bez dolní',()=>{for(const p of [{approved_price:2,approved_price_max:1},{buy_estimate_max:100},{approved_price:-1},{sale_estimate:'abc'}])assert.throws(()=>cleanPricing(p));});
test('veřejná nabídka neobsahuje interní kalkulace ani komentáře',()=>{const p=approvedOffer({approved_price:300000,approved_price_max:310000,sale_estimate:450000,preparation_cost:40000,comment:'tajná interní informace'},'Schválený text');assert.deepEqual(p,{min:300000,max:310000,body:'Schválený text'});assert.equal(JSON.stringify(p).includes('tajná'),false);});
test('odeslat lze jen schválenou cenu a neprázdný text',()=>{assert.throws(()=>approvedOffer({buy_estimate:300000},'Nabídka'));assert.throws(()=>approvedOffer({approved_price:300000},''));});
test('šablona e-mailu používá jen schválenou cenu a vysvětluje nezávaznost',()=>{const s=offerText(valid,{approved_price:300000,sale_estimate:999999,comment:'TAJNÉ'},'Testovací podpis');assert.ok(s.includes('300'));assert.ok(s.includes('po osobní prohlídce'));assert.ok(s.includes('nepředstavuje uzavření'));assert.ok(!s.includes('999'));assert.ok(!s.includes('TAJNÉ'));});
const sql=readFileSync(new URL('../../supabase/migrations/20261027190000_online_valuations.sql',import.meta.url),'utf8');
test('migrace omezuje RPC na service_role, soukromé fotografie a registrované pracovníky',()=>{assert.match(sql,/revoke all on function public\.valuation_action[\s\S]*from public,anon,authenticated/);assert.match(sql,/'valuation-photos','valuation-photos',false/);assert.match(sql,/enable row level security/);assert.match(sql,/for update skip locked/);});
test('spotřeba tokenů, idempotentní podání, zámek převodu a ochrana souběhu jsou transakční',()=>{assert.match(sql,/t\.used_at is not null/);assert.match(sql,/t\.purpose='draft' and r\.submitted_at is not null/);assert.match(sql,/pg_advisory_xact_lock/);assert.match(sql,/r\.revision<>/);});

test('nový formulář bere kontakt a stav, identitu od zákazníka nepřebírá', () => {
  const { full_name, phone, email, preferred_contact } = valid;
  assert.deepEqual(validateContact({ full_name, phone, email, preferred_contact }), []);
  const data = cleanCustomerSubmission({ ...valid, damage: 'no', damage_description: 'stará poznámka', faults: 'yes', faults_description: 'Vibrace', customer_expected_price: '85000' });
  assert.equal(data.vin, undefined);
  assert.equal(data.brand, undefined);
  assert.equal(data.spz, undefined);
  assert.equal(data.damage_description, undefined);
  assert.equal(data.faults_description, 'Vibrace');
  assert.equal(data.customer_expected_price, 85000);
  assert.deepEqual(Object.keys(customerQuestions), ['accident', 'damage', 'faults', 'keys', 'financed', 'vat']);
  assert.ok(customerPhotoShots.includes(requiredRegistrationShot));
  assert.ok(customerPhotoShots.includes('interior_rear'));
  assert.ok(!customerPhotoShots.includes('seats') && !customerPhotoShots.includes('wheels'));
});

test('údaje Datové kostky doplňují TP, nájezd vyžaduje snímek tachometru', () => {
  const customer = cleanCustomerSubmission({ ...valid, keys: 'yes', vat: 'no', equipment_description: 'Tažné zařízení' });
  const document = { technicalParams: { vin: valid.vin, spz: '1AB 1234', model: 'Starší údaj z dokladu', transmission: 'Manuální', mileage: '12345' } };
  const registry = { technicalParams: { brand: 'Renault', model: 'Clio', firstRegistration: '2019-04-04', fuel: 'Benzín', powerKw: '66' } };
  const filled = extractCustomerVehicle(customer, document, registry, true);
  assert.equal(filled.data.model, 'Clio');
  assert.equal(filled.data.transmission, 'Manuální');
  assert.equal(filled.data.year, 2019);
  assert.equal(filled.data.km, 12345);
  assert.equal(filled.technical.powerKw, '66');
  assert.deepEqual(filled.technical.equipmentDetails, { twoKeys: 'yes', notes: 'Tažné zařízení' });
  assert.equal(filled.technical.vatDeductible, 'no');
  const fallback = extractCustomerVehicle(customer, document, null, false);
  assert.equal(fallback.data.model, 'Starší údaj z dokladu');
  assert.equal(fallback.data.km, null);
  assert.equal(fallback.registry_available, false);
});

test('front-end a produkční transakce vyžadují stejné kategorie fotografií', () => {
  const migration = readFileSync(new URL('../../supabase/migrations/20261204073928_require_customer_valuation_photos.sql', import.meta.url), 'utf8');
  const requiredInDatabase = [...migration.match(/unnest\(array\[([\s\S]+?)\]\)/)[1].matchAll(/'([^']+)'/g)].map(([, shot]) => shot);
  assert.deepEqual(requiredCustomerPhotoShots, ['registration_back', 'front', 'rear', 'left', 'right', 'interior', 'interior_rear', 'dashboard', 'cabin_dashboard']);
  assert.deepEqual(requiredInDatabase, requiredCustomerPhotoShots);
  assert.deepEqual(customerPhotoShots.slice(0, 2), customerDocumentShots);
  assert.deepEqual(missingCustomerPhotoShots(['registration_back', 'front', 'front', 'registration_front', 'engine']), requiredCustomerPhotoShots.slice(2));
  assert.deepEqual(missingCustomerPhotoShots(requiredCustomerPhotoShots), []);
  assert.match(migration, /and not photo\.removed/);
});

test('chybějící a nečitelné TP zastaví příjem, odeslané podání dokončí přenos při opakování', async () => {
  const id = '10000000-0000-4000-8000-000000000001';
  const registration = { id: '10000000-0000-4000-8000-000000000002', path: `${id}/10000000-0000-4000-8000-000000000003.jpg` };
  let state = { submitted: false };
  let payload;
  let reads = 0;
  let transfers = 0;
  let readable = false;
  let lookup = async () => { throw new Error('Registr je nedostupný.'); };
  const db = {
    rpc(name, args) {
      if (name === 'valuation_rate_limit') return { data: true };
      assert.equal(name, 'valuation_submit_with_required_photos');
      if (args.p_payload) {
        payload = args.p_payload;
        state = { submitted: true, number: 'ON-1', car_id: 17 };
      }
      return { data: state };
    },
    storage: { from: () => ({ createSignedUrl: () => ({ data: { signedUrl: 'https://storage.example/registration.jpg' } }) }) },
  };
  const hooks = {
    async readDocument() { reads++; return { registrationBackReadable: readable, technicalParams: { vin: valid.vin, brand: 'Renault', model: 'Clio' } }; },
    lookupRegistry: () => lookup(),
    async transfer(_db, { carId }) { transfers++; assert.equal(carId, 17); },
  };
  const submit = () => submitCustomerValuation(db, { id, hash: 'verified-hash', input: { ...valid, vin: 'CUSTOMER_PROVIDED' } }, hooks);
  await assert.rejects(submit(), { code: 'registration_required' });
  assert.equal(reads, 0);
  state.missing_shots = ['left', 'cabin_dashboard'];
  await assert.rejects(submit(), { code: 'photos_required' });
  assert.equal(reads, 0);
  delete state.missing_shots;
  state.registration = registration;
  await assert.rejects(submit(), { code: 'registration_unreadable' });
  assert.equal(payload, undefined);
  readable = true;
  await assert.rejects(submit(), { code: 'registry_unavailable' });
  lookup = async () => null;
  await assert.rejects(submit(), { code: 'registration_unreadable' });
  assert.equal(payload, undefined);
  lookup = async () => ({ technicalParams: { brand: 'Renault', powerKw: '66' } });
  assert.deepEqual(await submit(), { number: 'ON-1' });
  assert.equal(payload.data.vin, valid.vin);
  assert.equal(payload.registry_available, true);
  assert.equal(payload.technical.powerKw, '66');
  assert.equal(payload.registration_id, registration.id);
  assert.deepEqual(await submit(), { number: 'ON-1' });
  assert.equal(reads, 4);
  assert.equal(transfers, 2);
});

test('kontrola snímku odmítne jednobarevnou fotografii a zachová snímek s rozlišitelnými detaily', () => {
  const width = 400;
  const height = 300;
  const data = new Uint8Array(width * height * 4);
  for (const value of [12, 127, 245]) {
    data.fill(value);
    assert.equal(hasRegistrationImageDetail({ data, width, height }), false);
  }
  for (let y = 30; y < 270; y += 14) {
    for (let row = y; row < y + 3; row++) {
      data.fill(25, (row * width + 35) * 4, (row * width + 340) * 4);
    }
  }
  assert.equal(hasRegistrationImageDetail({ data, width, height }), true);
});
