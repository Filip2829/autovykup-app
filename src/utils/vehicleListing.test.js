import test from "node:test";
import assert from "node:assert/strict";
import { buildVehicleListing, buildVehicleListingDescription, getListingFinancing } from "./vehicleListing.js";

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

test("listing uses the saved equipment and facts, with the fixed discount for eligible cars", () => {
  const car = {
    name: "Škoda Octavia",
    year: "2021",
    km: 90000,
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
  const description = buildVehicleListingDescription(car, today);
  for (const fact of [
    "Běžné opotřebení", "Oděrka blatníku", "Olej a filtry při 85 000 km", "Nové brzdy",
    "Druhá sada kol", "Střešní nosič", "Počet klíčů: 1", "Parkovací kamera",
  ]) assert.ok(description.includes(fact), fact);
  assert.ok(description.includes(`slevu ${amount} Kč`));
  assert.doesNotMatch(description, /99 000|2 klíče|neveřejná|Jen interně|Vyhřívaná sedadla/);
  const ineligible = buildVehicleListingDescription({ ...car, km: 200001 }, today);
  assert.doesNotMatch(ineligible, /financov|sleva/iu);
});

test("older cards retain confirmed equipment details, while unknown key count stays blank", () => {
  const car = { name: "Test", year: "2020", km: 100000, checklist: { "Servisní historie": true, "Počet klíčů 2x": true } };
  assert.match(buildVehicleListingDescription(car, today), /Evidovaná servisní historie[\s\S]*Počet klíčů: 2/);
  assert.doesNotMatch(buildVehicleListingDescription({ ...car, technicalParams: { equipmentDetails: { twoKeys: "no" } } }, today), /Počet klíčů|financov/);
});
