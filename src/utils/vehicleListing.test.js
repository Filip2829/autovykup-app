import test from "node:test";
import assert from "node:assert/strict";
import { buildVehicleListing, buildVehicleListingDescription, buildVehicleListingDraft, getListingFinancing } from "./vehicleListing.js";

const today = "2026-12-01";
const financing = (technical) => getListingFinancing(technical, today).status;
const amount = new Intl.NumberFormat("cs-CZ").format(20000);

test("financing requires both limits and includes their exact boundaries", () => {
  assert.equal(financing({ firstRegistration: "1. 12. 2020", mileage: "200 000" }), "eligible");
  assert.equal(financing({ firstRegistration: "2020-11-30", mileage: 100000 }), "ineligible");
  assert.equal(financing({ firstRegistration: "2020-12-01", mileage: 200001 }), "ineligible");
  assert.equal(financing({ firstRegistration: "2026-12-02", mileage: 100 }), "unknown");
  assert.equal(financing({ firstRegistration: "2024-02-31", mileage: 200000 }), "unknown");
  assert.equal(financing({ year: "2020", mileage: 200000 }), "unknown");
  assert.equal(financing({ year: "2019", mileage: 200000 }), "ineligible");
  assert.equal(financing({ year: "2021", mileage: 200000 }), "eligible");
  assert.equal(financing({ year: "2022", mileage: 0 }), "unknown");
  assert.equal(financing({ mileage: 200001 }), "ineligible");
});

test("listing uses recorded facts, concise equipment and the configured seller", () => {
  const car = {
    name: "Škoda Octavia",
    year: "2021",
    km: 90000,
    expectedSalePrice: "390000",
    saleEstimate: 420000,
    technicalParams: { firstRegistration: "2021-06-05", engine: "1.5 TSI", equipmentDetails: { secondWheelSet: "yes", twoKeys: "yes" } },
    equipment: { "Couvací kamera": true, Navigace: true, "Vyhřívaná sedadla": false },
    damageReport: { overallCondition: "Běžné opotřebení", exterior: "Oděrka blatníku", note: "Jen interně" },
    advertisingData: {
      serviceInspections: "Olej a filtry při 85 000 km",
      accessories: "Střešní nosič",
      keyCount: "1",
      repairs: "Nové brzdy",
      highlights: "2 klíče",
      listingNote: "Bonus při financování 99 000 Kč",
      internalSaleNote: "Interní ceny a neveřejná poznámka",
    },
  };
  const { groups } = buildVehicleListing(car, today);
  assert.deepEqual(groups.flatMap((group) => group.items), ["Parkovací kamera", "Navigační systém"]);
  const { text: description, review } = buildVehicleListingDraft(car, today, { documents: [{ category: "CEBIA" }] });
  for (const fact of [
    "Stav vozu: Běžné opotřebení. Oděrka blatníku.",
    "Druhá sada kol", "Skladem: Opportunity", "Sedláčkova 10",
    "Protokol CEBIA k dispozici", "Prodejce: Filip Králík",
    "Hlavní výbava: Couvací kamera, Navigace",
    `Prodejní cena: ${new Intl.NumberFormat("cs-CZ").format(390000)} Kč`,
  ]) assert.ok(description.includes(fact), fact);
  assert.ok(description.includes(`Sleva ${amount} Kč`));
  assert.ok(review.some(message => /počet klíčů/iu.test(message)));
  assert.doesNotMatch(description, /420\s*000|99\s*000|Počet klíčů|neveřejná|Jen interně|Olej a filtry|Nové brzdy|Střešní nosič/);
  const ineligible = buildVehicleListingDescription({ ...car, km: 200001 }, today);
  assert.doesNotMatch(ineligible, /financov|sleva/iu);
});

test("stock draft exposes conflicts to staff and removes ambiguous claims from public text", () => {
  const car = {
    name: "Renualt Arkana",
    year: "2021",
    km: 124844,
    expectedSalePrice: 1,
    technicalParams: { brand: "RENAULT", model: "ARKANA", fuel: "BA", engine: "1332 cm³",
      powerKw: "103", transmission: "Automatická" },
    equipment: { Navigace: true, "Dotykový multimediální systém bez navigace": true,
      "Adaptivní tempomat": true, "Couvací kamera": true, "Vyhřívaná sedadla": true,
      "Panoramatická střecha": true, "Tažné zařízení": true, "LED světlomety": true,
      "Manuální převodovka": true },
    damageReport: { technical: "Poškození z. Senzoru\nbez zjevných závad", tiresBrakes: "dofouknout pravé přední kolo" },
    advertisingData: { highlights: "pravidelný servis\n2 klíče", onlineListingText: "Cena:\n1 Kč" },
  };
  const draft = buildVehicleListingDraft(car, today);
  assert.match(draft.text, /Renault Arkana · 2021 · 1,3 l · 103 kW · benzín/);
  assert.match(draft.text, /Poškození senzoru/);
  assert.doesNotMatch(draft.text, /1 Kč|prodejní cena|navigac|LED|převodov|automatická|závad|dofouknout|pravidelný servis|Počet klíčů/iu);
  const equipment = draft.text.split("\n").find(line => line.startsWith("Hlavní výbava"));
  assert.equal(equipment.split(",").length, 5);
  for (const term of [/název karty/i, /navigaci/i, /převodovky/i, /zástupná cena/i, /servisní historii/i, /stav bez závad/i, /dofouknout/i]) {
    assert.ok(draft.review.some(message => term.test(message)), term.source);
  }
});

test("older cards retain confirmed equipment details, while unknown key count stays blank", () => {
  const car = { name: "Test", year: "2020", km: 100000, checklist: { "Servisní historie": true, "Počet klíčů 2x": true } };
  assert.match(buildVehicleListingDescription(car, today), /Počet klíčů: 2/);
  assert.doesNotMatch(buildVehicleListingDescription({ ...car, technicalParams: { equipmentDetails: { twoKeys: "no" } } }, today), /Počet klíčů|financov/);
});

test("listing distinguishes a second set of tires from wheels and omits unconfirmed facts", () => {
  const known = buildVehicleListingDescription({ technicalParams: { onlineValuation: { tires: "yes" } } }, today);
  assert.match(known, /Druhá sada pneumatik/);
  const unknown = buildVehicleListingDescription({ notes: ["Druhá sada pneumatik chybí", "Protokol CEBIA není dostupný"] }, today);
  assert.doesNotMatch(unknown, /CEBIA|pneumatik|nedostatky|klíč|financov/iu);
});
