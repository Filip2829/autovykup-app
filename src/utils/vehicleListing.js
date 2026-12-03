import { buildVehicleProfile } from "./buildVehicleProfile.js";
import { equipmentGroups, equipmentLabels } from "./vehicleEquipment.js";
import { getOnlineListingFacts } from "./buildOnlineListingText.js";

const financingDiscount = 20_000;
const financingAgeLimit = 6;
const financingMileageLimit = 200_000;
const listingNumber = new Intl.NumberFormat("cs-CZ");
const pragueDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague" });
const text = (value) => String(value ?? "").trim();

export function normalizeCalendarDate(value) {
  const raw = text(value);
  const czech = raw.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/);
  const date = czech ? `${czech[3]}-${czech[2].padStart(2, "0")}-${czech[1].padStart(2, "0")}` : raw;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))) return "";
  return new Date(date).toISOString().slice(0, 10) === date ? date : "";
}

function listingMileage(value) {
  const raw = text(value).replace(/\s/gu, "");
  const count = /^\d+$/.test(raw) ? Number(raw) : NaN;
  // The vehicle card uses zero as the default before mileage is entered.
  return Number.isSafeInteger(count) && count > 0 ? count : null;
}

export function getListingFinancing(technical, today = pragueDate.format(new Date())) {
  const [year, month, day] = today.split("-").map(Number);
  const cutoffYear = year - financingAgeLimit;
  const cutoffDay = Math.min(day, new Date(Date.UTC(cutoffYear, month, 0)).getUTCDate());
  const cutoff = `${cutoffYear}-${String(month).padStart(2, "0")}-${String(cutoffDay).padStart(2, "0")}`;
  const date = normalizeCalendarDate(technical.firstRegistration);
  const recordedYear = [technical.firstRegistration, technical.productionYear, technical.year]
    .map(text).filter((value) => /^\d{4}$/.test(value)).map(Number).find((value) => value >= 1886);
  const mileage = listingMileage(technical.mileage);
  const ineligible = [];
  const missing = [];

  if ((date && date <= today && date < cutoff) || (!date && recordedYear < cutoffYear)) ineligible.push("Stáří vozu přesahuje 6 let.");
  else if (date ? date > today : !recordedYear || recordedYear > year || (recordedYear === cutoffYear && cutoff.slice(5) !== "01-01")) {
    missing.push("Ověřte datum první registrace.");
  }
  if (mileage > financingMileageLimit) ineligible.push("Nájezd přesahuje 200 000 km.");
  else if (mileage === null) missing.push("Doplňte nájezd vozu.");

  const status = ineligible.length ? "ineligible" : missing.length ? "unknown" : "eligible";
  return {
    status,
    reasons: [...ineligible, ...missing],
    discountLabel: `${listingNumber.format(financingDiscount)} Kč`,
  };
}

export function buildVehicleListing(car, today) {
  const profile = buildVehicleProfile(car);
  const advertising = car.advertisingData || car.technicalParams?.advertisingData || car.technical_params?.advertisingData || {};
  const facts = getOnlineListingFacts(car, profile);
  const activeItems = new Set(profile.equipment.activeItems);
  const groups = equipmentGroups.map(({ title, items }) => ({
    title,
    items: items.filter((item) => activeItems.has(item)).map((item) => equipmentLabels[item] || item),
  })).filter((group) => group.items.length);
  const { publicDamage, publicDefects, completedRepairs } = profile.condition;
  const damage = [publicDamage.overallCondition, publicDefects, publicDamage.exterior, publicDamage.interior,
    publicDamage.technical, publicDamage.tiresBrakes, publicDamage.glassLights, publicDamage.otherDamage];
  const condition = [...new Set(damage.map(text).filter(Boolean))].join(" · ");
  const service = text(advertising.serviceInspections) ||
    (facts.includes("Pravidelný servis") ? "Pravidelný servis" : facts.includes("Servisní historie") ? "Evidovaná servisní historie" : "");
  const secondWheelSet = facts.includes("2 sady kol");
  const accessories = [...new Set([secondWheelSet ? "Druhá sada kol" : "", text(advertising.accessories)].filter(Boolean))]
    .join(" · ");
  const storedCount = text(advertising.keyCount);
  const keyCount = /^\d+$/.test(storedCount) && Number.isSafeInteger(Number(storedCount)) ? Number(storedCount)
    : facts.includes("2× klíč") || facts.includes("2× karta") ? 2 : null;

  return {
    profile, groups, condition, service, accessories, secondWheelSet, keyCount, facts,
    repairs: text(completedRepairs),
    financing: getListingFinancing(profile.technical, today),
  };
}

export function buildVehicleListingDescription(car, today) {
  const { profile, groups, condition, service, accessories, keyCount, repairs, financing, facts } = buildVehicleListing(car, today);
  const { technical, history, identity, advertising } = profile;
  const name = text(identity.name) || [identity.brand, identity.model].filter(Boolean).join(" ");
  const mileage = listingMileage(technical.mileage);
  const specs = [technical.year, technical.engine, technical.fuel, technical.transmission,
    mileage !== null && `najeto ${listingNumber.format(mileage)} km`].filter(Boolean);
  const publicLines = (value) => text(value).split(/\r?\n/).map((line) => line.trim())
    .filter((line) => line && !/financov|sleva při úvěru/iu.test(line))
    .filter((line) => keyCount === null || !/^\d+\s*(?:[x×]\s*)?klíč(?:e|ů)?[.!]?$/iu.test(line))
    .join(" ");
  const addLine = (label, value) => value && `${label}: ${value}`;

  return [
    [name, ...specs].filter(Boolean).join(" · "),
    addLine("Přednosti", publicLines(advertising.preparationData.highlights)),
    addLine("Stav vozu", publicLines(condition)),
    addLine("Servisní prohlídky", publicLines(service)),
    addLine("Provedené opravy a servis", publicLines(repairs)),
    addLine("Příslušenství", publicLines(accessories)),
    keyCount !== null && `Počet klíčů: ${keyCount}`,
    addLine("Výbava", groups.flatMap((group) => group.items).join(", ")),
    addLine("Původ", history.origin),
    facts.includes("Protokol CEBIA") && "K dispozici je protokol CEBIA.",
    addLine("Záruka", history.warranty) || facts.find((fact) => fact.startsWith("Záruka:")),
    facts.includes("Možnost vozu na protiúčet") && "Možnost vozu na protiúčet.",
    publicLines(advertising.listingNote),
    financing.status === "eligible" && `Při využití financování získáte slevu ${financing.discountLabel}.`,
  ].filter(Boolean).join("\n");
}
