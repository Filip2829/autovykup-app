import { buildVehicleProfile } from "./buildVehicleProfile.js";
import { equipmentGroups, equipmentLabels, getEquipmentDetails } from "./vehicleEquipment.js";
import { getOnlineListingFacts } from "./buildOnlineListingText.js";
import { companyProfile } from "../marketing/config/companyProfile.js";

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

export function buildVehicleListingDescription(car, today, { documents = [] } = {}) {
  return buildVehicleListingDraft(car, today, { documents }).text;
}

const equipmentPriority = [
  "Adaptivní tempomat", "Couvací kamera", "Vyhřívaná sedadla",
  "Panoramatická střecha", "Tažné zařízení", "Systém parkování 360 stupňů",
  "Matrix LED", "LED světlomety", "Automatická klimatizace",
  "Dvouzónová automatická klimatizace", "Manuální klimatizace", "Navigace",
  "Apple CarPlay", "Android Auto", "Hlídání mrtvého úhlu", "Parkovací senzory zadní",
  "Parkovací senzory přední", "Vyhřívaný volant", "Pohon 4x4", "Isofix",
  "Bluetooth", "Litá kola", "Elektrické víko kufru", "Tempomat",
];

const fuelNames = new Map([
  ["ba", "benzín"], ["benzin", "benzín"], ["petrol", "benzín"],
  ["nm", "nafta"], ["nafta", "nafta"], ["diesel", "nafta"],
  ["lpg", "LPG"], ["cng", "CNG"], ["elektrina", "elektro"], ["elektro", "elektro"],
  ["electric", "elektro"], ["hybrid", "hybrid"], ["phev", "plug-in hybrid"],
]);
const acronyms = new Set(["BMW", "DS", "GMC", "GWM", "MG", "MINI", "SEAT", "VW"]);
const folded = value => text(value).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const lines = value => text(value).split(/[\r\n;•]+|\s·\s/u)
  .map(line => line.trim().replace(/^[-–]\s*|[.!]+$/gu, "")).filter(Boolean);
const firstUpper = value => value.charAt(0).toLocaleUpperCase("cs-CZ") + value.slice(1);
const publicVehicleName = value => text(value).replace(/(?<![\p{L}\d])\p{Lu}{3,}(?![\p{L}\d])/gu, word =>
  acronyms.has(word) ? word : firstUpper(word.toLocaleLowerCase("cs-CZ")));

function publicFuel(value) {
  const raw = folded(value);
  if (/^(?:ba|benzin)\s*\+\s*lpg$/.test(raw)) return "benzín/LPG";
  if (/^(?:ba|benzin)\s*\+\s*cng$/.test(raw)) return "benzín/CNG";
  if (/^ba\s*\d{2,3}(?:\s*\w+)?$/.test(raw)) return "benzín";
  return fuelNames.get(raw) || "";
}

function publicTransmission(value) {
  const raw = folded(value);
  const manual = /\bman(?:ual\w*)?\b|\bbvm\d|\bmt\d/.test(raw);
  const automatic = /\baut(?:omat\w*)?\b|\bdsg\b|\bcvt\b|\bedc\b|\bdct\b|\bat\d?\b/.test(raw);
  if (manual === automatic) return "";
  const gears = raw.match(/\b([4-9])\s*(?:-\s*)?(?:stup|rychlost|speed)|\b(?:bvm|mt)([4-9])\b/);
  const label = manual ? "manuální" : "automatická";
  return gears ? `${label} (${gears[1] || gears[2]} stupňů)` : label;
}

function publicEngine(value) {
  const raw = text(value);
  const volume = raw.match(/^(\d{3,5})(?:[.,]0+)?\s*(?:cm³|cm3|ccm)$/iu);
  if (volume) return `${(Number(volume[1]) / 1000).toFixed(1).replace(".", ",")} l`;
  const label = raw.match(/^(\d[.,]\d)\s*(l|TCe|dCi|TSI|TDI|MPI|HDi|BlueHDi|EcoBoost|Hybrid)?$/iu);
  return label ? `${label[1].replace(".", ",")} ${label[2] || "l"}` : "";
}

function publicCondition(condition) {
  const defects = new Set();
  const review = [];
  let noIssuesClaim = false;
  for (const line of lines(condition)) {
    const raw = folded(line);
    if (/\b(?:bez (?:zjevnych |znamych )?zavad|bez poskozeni|nehavarovany|bez nehod)\b/.test(raw)) {
      noIssuesClaim = true;
      continue;
    }
    if (/^(?:dofouknout|zkontrolovat|proverit|overit|opravit|vymenit|doplnit|zjistit|ceka na)\b/.test(raw)) {
      review.push(`Záznam ke kontrole: ${line}.`);
      continue;
    }
    if (/\b\S+@\S+\.\S+|(?:\+420\s*)?(?:\d{3}\s*){3}\b|https?:\/\//iu.test(line)) {
      review.push("Záznam o stavu obsahuje kontakt, odkaz nebo dlouhé číslo. Přepište ho pro veřejný popis.");
      continue;
    }
    if (/^(?:pneu\w* v poradku|bez vad|v poradku|ok|prodavano se zohlednenim stavu|drobne kosmeticke vady)$/.test(raw)) continue;
    if (/\b(?:udajne|pry|mozna|zrejme)\b/.test(folded(line.replace(/\([^)]*\)/g, "")))) {
      review.push(`Upřesněte záznam o stavu: ${line}.`);
      continue;
    }
    const revised = line.replace(/\s*\(([^)]*)\)/g, (original, note) =>
      /\b(?:udajne|pry|mozna|zrejme)\b/.test(folded(note)) ? "" : original)
      .replace(/\bdrobne dulky\b/giu, "drobné důlky")
      .replace(/\bl\.\s*strana\b/giu, "na levé straně")
      .replace(/\bdulek\b/giu, "důlek")
      .replace(/\b5\.\s*dvere\b/giu, "na pátých dveřích")
      .replace(/(poškození)\s+[pz]\.\s*(nárazníku|senzoru)/giu, (_, damage, part) => `${damage} ${part.toLowerCase()}`)
      .replace(/^prav[eé] p[rř]edn[ií] dve[rř]e\s*[-–:]\s*(lak se odlupuje)$/iu, "Na pravých předních dveřích se odlupuje lak")
      .trim();
    if (revised) defects.add(firstUpper(revised));
  }
  if (noIssuesClaim && defects.size) review.push("Karta současně uvádí stav bez závad a eviduje nedostatky. Ověřte skutečný stav.");
  return { defects: [...defects], review };
}

export function buildVehicleListingDraft(car, today = pragueDate.format(new Date()), { documents = [] } = {}) {
  const { profile, condition, facts, financing } = buildVehicleListing(car, today);
  const { technical, history, identity } = profile;
  const params = car.technicalParams || car.technical_params || {};
  const advertising = car.advertisingData || params.advertisingData || {};
  const details = getEquipmentDetails(car);
  const review = [];

  const brandModel = [publicVehicleName(identity.brand), publicVehicleName(identity.model)].filter(Boolean).join(" ");
  const name = identity.brand && identity.model ? brandModel : text(identity.name) || brandModel;
  const trim = text(technical.equipmentLevel);
  const title = trim && !folded(name).includes(folded(trim)) ? `${name} ${trim}`.trim() : name;
  if (brandModel && identity.name && !folded(identity.name).startsWith(folded(brandModel))) {
    review.push("Název karty se liší od značky a modelu v technických údajích. Ověřte název vozu.");
  }
  const year = /^\d{4}$/.test(text(technical.year)) && Number(technical.year) >= 1886 &&
    Number(technical.year) <= Number(today.slice(0, 4)) ? text(technical.year) : "";
  const yearConflict = year && technical.productionYear && year !== text(technical.productionYear);
  if (yearConflict) review.push("Rok v kartě se liší od evidovaného roku výroby. Ověřte správný údaj.");
  const mileage = listingMileage(technical.mileage);
  const engine = publicEngine(technical.engine);
  const fuel = publicFuel(technical.fuel);
  const transmission = publicTransmission(technical.transmission);
  const power = text(technical.powerKw).match(/^([1-9]\d{0,3})(?:\s*kW)?$/iu)?.[1];
  if (technical.engine && !engine) review.push("Ověřte označení motoru v technických údajích.");
  if (technical.fuel && !fuel) review.push("Ověřte typ paliva v technických údajích.");
  if (technical.transmission && !transmission) review.push(`Upřesněte typ převodovky. V kartě je uvedeno „${text(technical.transmission)}“.`);

  const equipment = new Set(profile.equipment.activeItems);
  if (equipment.has("Navigace") && equipment.has("Dotykový multimediální systém bez navigace")) {
    equipment.delete("Navigace");
    review.push("Výbava uvádí navigaci i multimédia bez navigace. Ověřte, zda má vůz vestavěnou navigaci.");
  }
  const automatic = equipment.has("Automatická převodovka");
  const manual = equipment.has("Manuální převodovka");
  const transmissionConflict = (automatic && manual) ||
    (automatic && transmission.startsWith("manuální")) ||
    (manual && transmission.startsWith("automatická"));
  if (transmissionConflict) review.push("Typ převodovky se v technických údajích a výbavě rozchází. Ověřte jej.");
  if (equipment.has("Adaptivní tempomat")) equipment.delete("Tempomat");
  if (equipment.has("Matrix LED")) equipment.delete("LED světlomety");
  if (equipment.has("Dvouzónová automatická klimatizace")) equipment.delete("Automatická klimatizace");
  if (equipment.has("Automatická klimatizace") || equipment.has("Dvouzónová automatická klimatizace")) {
    if (equipment.delete("Manuální klimatizace")) {
      equipment.delete("Automatická klimatizace");
      equipment.delete("Dvouzónová automatická klimatizace");
      review.push("Výbava uvádí manuální i automatickou klimatizaci. Ověřte správný typ.");
    }
  }
  const highlights = equipmentPriority.filter(item => equipment.has(item)).slice(0, 5);

  const priceRaw = text(profile.pricing.expectedSalePrice).replace(/\s/gu, "");
  const price = /^\d+(?:[.,]\d{1,2})?$/.test(priceRaw) ? Number(priceRaw.replace(",", ".")) : NaN;
  const confirmedPrice = Number.isSafeInteger(Math.round(price * 100)) && price > 1;
  if (!confirmedPrice) review.push("Doplňte platnou prodejní cenu v kartě vozu. Do návrhu se cena zatím nedoplňuje.");
  if (/^\s*(?:[•-]\s*)?(?:Prodejní cena|Cena)\s*:?\s*1\s*Kč(?=$|[\s.,;])/imu.test(profile.advertising.onlineListingText)) {
    review.push("V uloženém popisu je zástupná cena 1 Kč. Zkontrolujte ji před zveřejněním.");
  }

  const keyRaw = text(advertising.keyCount);
  const recordedKeys = /^\d+$/.test(keyRaw) && Number.isSafeInteger(Number(keyRaw)) ? Number(keyRaw) : null;
  const twoKeysConfirmed = details.twoKeys === "yes" || car.checklist?.["Počet klíčů 2x"] === true;
  const twoKeysInNotes = facts.includes("2× klíč") || facts.includes("2× karta") ||
    lines(advertising.highlights).some(line => /^(?:2\s*[x×]?\s*(?:klic(?:e|u)?|kart[ay])|dva klice|dve karty)$/.test(folded(line)));
  const keyConflict = (twoKeysConfirmed && (details.twoKeys === "no" || (recordedKeys !== null && recordedKeys !== 2))) ||
    (details.twoKeys === "no" && (recordedKeys === 2 || twoKeysInNotes)) ||
    (twoKeysInNotes && recordedKeys !== null && recordedKeys !== 2);
  const keys = keyConflict ? null : recordedKeys ?? (twoKeysConfirmed ? 2 : null);
  if (keyConflict || (keys === null && twoKeysInNotes)) review.push("Ověřte počet klíčů. Údaj v kartě a poznámkách je rozporný nebo chybí potvrzení.");
  if (facts.includes("Pravidelný servis") && !history.serviceHistoryConfirmed) {
    review.push("V poznámkách je pravidelný servis. Před uvedením ověřte servisní historii.");
  }
  const secondWheelSet = details.secondWheelSet === "yes";
  const documentCebia = documents.some(document => {
    const carId = document?.car_id ?? document?.carId;
    return (carId == null || String(carId) === String(car.id)) &&
      (/^cebia\b/iu.test(text(document?.category)) || /^(?:protokol\s+)?cebia\b/iu.test(text(document?.title)));
  });
  const hasCebia = documentCebia || history.cebiaDocumentsAvailable;
  const { defects, review: conditionReview } = publicCondition(condition);
  review.push(...new Set(conditionReview));
  const stk = normalizeCalendarDate(history.stk);
  const origin = text(history.origin);
  if (!origin && facts.includes("Český původ")) review.push("Český původ je uvedený v poznámce. Ověřte ho v dokladech.");
  const owners = text(history.ownersCount);
  const { address, salesperson } = companyProfile;
  const specs = [!yearConflict && year, engine, power && `${power} kW`, fuel,
    !transmissionConflict && transmission, mileage !== null && `najeto ${listingNumber.format(mileage)} km`].filter(Boolean);
  const publicLines = [
    [title, ...specs].filter(Boolean).join(" · "),
    confirmedPrice && `Prodejní cena: ${listingNumber.format(price)} Kč`,
    highlights.length > 0 && `Hlavní výbava: ${highlights.join(", ")}`,
    origin && `Původ: ${origin}`,
    /^[1-9]\d?$/.test(owners) && `Počet majitelů v evidenci: ${owners}`,
    stk && `STK ${stk >= today ? "do" : "skončila"} ${stk.split("-").reverse().join(".")}`,
    history.serviceHistoryConfirmed && "Doložená servisní historie",
    keys !== null && `Počet klíčů: ${keys}`,
    secondWheelSet ? "Druhá sada kol" : params.onlineValuation?.tires === "yes" && "Druhá sada pneumatik",
    hasCebia && "Protokol CEBIA k dispozici",
    defects.length > 0 && `Stav vozu: ${defects.join(". ")}.`,
    financing.status === "eligible" && !yearConflict && `Sleva ${financing.discountLabel} při využití financování`,
    `Skladem: ${companyProfile.company}, ${address}`,
    `Prodejce: ${salesperson.name} · ${salesperson.phone} · ${salesperson.email}`,
  ];

  return { text: publicLines.filter(Boolean).join("\n"), review };
}
