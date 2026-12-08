import { formatVehicleCurrency } from "../../utils/vehicleEconomy.js";
import { buildVehicleProfile } from "../../utils/buildVehicleProfile.js";
import { getEquipmentDetails, normalizeEquipment } from "../../utils/vehicleEquipment.js";
import { getListingFinancing, normalizeCalendarDate } from "../../utils/vehicleListing.js";
import { getOnlineListingFacts } from "../../utils/buildOnlineListingText.js";
import { getStockPreparation } from "../../utils/stockPreparation.js";

const fallbackText = "Neuvedeno";
const pragueDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague" });

const priorityEquipment = [
  "Automatická klimatizace",
  "Navigace",
  "Apple CarPlay",
  "Android Auto",
  "Couvací kamera",
  "Parkovací senzory přední",
  "Parkovací senzory zadní",
  "Adaptivní tempomat",
  "LED světlomety",
  "Matrix LED",
  "Vyhřívaná sedadla",
  "Vyhřívaný volant",
  "Kožené sedačky",
  "Tažné zařízení",
  "Bluetooth",
  "Digitální kokpit",
];

function hasValue(value) {
  return value !== null && value !== undefined && String(value).trim() !== "";
}

function getValue(...values) {
  const value = values.find(hasValue);
  return hasValue(value) ? String(value).trim() : fallbackText;
}

function getOptionalValue(...values) {
  const value = values.find(hasValue);
  return hasValue(value) ? String(value).trim() : "";
}

function getMarketingSalePrice(pricing = {}) {
  const firstFilledPrice = [
    pricing.expectedSalePrice,
    pricing.saleEstimate,
  ].find(
    (value) => value !== "" && value !== null && value !== undefined
  );
  const numberValue = Number(firstFilledPrice);

  return !Number.isNaN(numberValue) && numberValue > 0
    ? formatVehicleCurrency(numberValue)
    : fallbackText;
}

function getLines(value, limit) {
  return String(value || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, limit);
}

function advertisingPhrases(value) {
  return String(value || "").split(/[\n;•,]/u).map(part =>
    part.trim().replace(/[.!]+$/u, "").toLocaleLowerCase("cs-CZ")
  );
}

function formatMileage(value) {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue) || numberValue <= 0) return fallbackText;
  return `${numberValue.toLocaleString("cs-CZ")} km`;
}

function maskVin(vin) {
  if (!hasValue(vin)) return fallbackText;
  const normalizedVin = String(vin).trim();
  if (normalizedVin.length <= 8) return normalizedVin;
  return `${normalizedVin.slice(0, 6)}....${normalizedVin.slice(-4)}`;
}

function getSelectedEquipment(equipment = {}, limit = 18) {
  const selected = Object.entries(normalizeEquipment(Object.fromEntries(
    Object.entries(equipment).map(([label, enabled]) => [label, Boolean(enabled)])
  )))
    .filter(([, enabled]) => Boolean(enabled))
    .map(([label]) => label);

  const prioritySelected = priorityEquipment.filter((item) =>
    selected.includes(item)
  );
  const remainingSelected = selected
    .filter((item) => !prioritySelected.includes(item))
    .sort((a, b) => a.localeCompare(b, "cs"));

  return [...prioritySelected, ...remainingSelected].slice(0, limit);
}

function formatDrive(value) {
  const drive = getValue(value);
  const axles = drive.toLowerCase().replace(/\s/gu, "").replace("×", "x");
  if (axles === "4x2") return "Přední";
  if (axles === "4x4") return "4x4";
  return drive;
}

function formatFuel(value) {
  const fuel = getValue(value);
  if (/^BA(?:\s*\d{2,3}(?:\s*\w+)?)?$/iu.test(fuel)) return "Benzín";
  if (/^NM$/iu.test(fuel)) return "Diesel";
  return fuel.replace(/^BA(?=\s*\+)/iu, "Benzín");
}

function getFirstRegistrationCountry(technical) {
  const recordedCountry = getOptionalValue(technical.firstRegistrationCountry);
  if (recordedCountry) {
    return /^(?:česká republika|čr|cz|česko)$/iu.test(recordedCountry)
      ? "Česko"
      : recordedCountry;
  }

  const firstRegistration = normalizeCalendarDate(technical.firstRegistration);
  const czechRegistration = normalizeCalendarDate(technical.registrationInCzechia);
  return firstRegistration && firstRegistration === czechRegistration ? "Česko" : fallbackText;
}

function getHighlights(car, serviceHistory, origin) {
  const explicitHighlights = getLines(car.advertisingData?.highlights, 5);
  if (explicitHighlights.length > 0) return explicitHighlights;

  const technicalParams = car.technicalParams || {};
  const highlights = [];

  if (Number(car.km) > 0 && Number(car.km) <= 120000) {
    highlights.push("Nízký nájezd");
  }

  if (origin === "Česko") highlights.push("České auto");

  if (serviceHistory === "Doložená") highlights.push("Doložená servisní historie");

  if (
    String(technicalParams.fuel || "").toLowerCase().includes("diesel") ||
    String(technicalParams.engine || "").toLowerCase().includes("tsi") ||
    String(technicalParams.engine || "").toLowerCase().includes("tdi")
  ) {
    highlights.push("Úsporný motor");
  }

  if (getSelectedEquipment(car.equipment, 4).length >= 4) {
    highlights.push("Bohatá výbava");
  }

  return highlights.slice(0, 5);
}

function getServiceHistory(profile, facts) {
  if (profile.history.serviceHistoryConfirmed) return "Doložená";
  if (facts.includes("Pravidelný servis") || facts.includes("Servisní historie")) return "Uvedena";
  return fallbackText;
}

function getFirstOwner(car) {
  const highlights = String(car.advertisingData?.highlights || "").toLowerCase();
  return highlights.includes("první majitel") ? "Ano" : fallbackText;
}

function buildReadiness(vehicle) {
  const checks = [
    { key: "heroImage", label: "Hlavní fotografie", done: hasValue(vehicle.heroImage) },
    { key: "price", label: "Cena", done: vehicle.price !== fallbackText },
    { key: "mileage", label: "Nájezd", done: vehicle.specs.mileage !== fallbackText },
    { key: "year", label: "Rok výroby", done: vehicle.specs.year !== fallbackText },
    {
      key: "drivetrain",
      label: "Motor / palivo / převodovka",
      done:
        vehicle.specs.fuel !== fallbackText &&
        vehicle.specs.transmission !== fallbackText &&
        vehicle.technical.engine !== fallbackText,
    },
    { key: "equipment", label: "Výbava", done: vehicle.equipment.length > 0 },
    { key: "guarantees", label: "Hlavní argumenty", done: vehicle.guarantees.length > 0 },
    { key: "condition", label: "Stav / poškození", done: vehicle.condition !== fallbackText },
    {
      key: "serviceHistory",
      label: "Servisní historie",
      done: vehicle.specs.serviceHistory !== fallbackText,
    },
    { key: "origin", label: "Původ vozu", done: vehicle.specs.origin !== fallbackText },
  ];
  const completed = checks.filter((check) => check.done).length;

  return {
    percent: Math.round((completed / checks.length) * 100),
    missing: checks.filter((check) => !check.done).map((check) => check.label),
    checks,
  };
}

export function buildMarketingVehicle(selectedCar, { documents = [], today = pragueDate.format(new Date()) } = {}) {
  const car = selectedCar || {};
  const vehicleProfile = buildVehicleProfile(selectedCar);
  const technicalParams = car.technicalParams || {};
  const advertisingData = car.advertisingData || {};
  const damageReport = car.damageReport || {};
  const cebiaHistory = car.cebiaHistory || {};
  const hasMarketingTechnicalParams = Boolean(car.technicalParams);
  const profileTechnical = hasMarketingTechnicalParams
    ? vehicleProfile.technical
    : null;
  const profileYear =
    hasMarketingTechnicalParams || hasValue(car.year)
      ? vehicleProfile.technical.year
      : "";
  const expectedSalePrice = getMarketingSalePrice(vehicleProfile.pricing);
  const { history } = vehicleProfile;
  const facts = getOnlineListingFacts(car, vehicleProfile);
  const serviceHistory = getServiceHistory(vehicleProfile, facts);
  const verifiedCebia = history.cebiaDocumentsAvailable || history.cebiaReportAvailable ||
    documents.some(document => document.category === "CEBIA" && String(document.car_id ?? document.carId) === String(car.id));
  const ownersCount = [technicalParams.ownersCount, history.ownersCount]
    .map(value => getOptionalValue(value)).find(value => /^\d+$/.test(value));
  const vatDeductible = technicalParams.vatDeductible === true ||
    (technicalParams.vatDeductible === "yes" && technicalParams.onlineValuation?.vat !== "yes");
  const origin = getFirstRegistrationCountry(technicalParams);
  const drive = formatDrive(profileTechnical?.drive);
  const stkDate = normalizeCalendarDate(hasMarketingTechnicalParams ? history.stk : "");
  const stk = stkDate ? stkDate.split("-").reverse().join(".") : fallbackText;
  const equipmentDetails = getEquipmentDetails(car);
  const storedKeys = getOptionalValue(advertisingData.keyCount);
  const hasTwoKeys = equipmentDetails.twoKeys !== "no" &&
    (storedKeys === "2" || (!storedKeys && (equipmentDetails.twoKeys === "yes" || car.checklist?.["Počet klíčů 2x"] === true)));
  const mechanicalInspection = car.checklist?.["Mechanická prohlídka + diagnostika"] === true;
  const guarantees = [
    facts.includes("Pravidelný servis") ? "Pravidelný servis" : history.serviceHistoryConfirmed && "Doložená servisní historie",
    mechanicalInspection && "Mechanická prohlídka a diagnostika",
    verifiedCebia && "Prověřeno CEBIA",
  ].filter(Boolean);
  const preparation = getStockPreparation(car);
  const repairs = advertisingPhrases(advertisingData.repairs);
  const declaredHighlights = advertisingPhrases(advertisingData.highlights);
  const equipment = getSelectedEquipment(car.equipment);
  const richEquipment = equipment.filter(item => priorityEquipment.includes(item)).length >= 5;
  const mileageCheck = getOptionalValue(cebiaHistory.mileageSuspicion).toLocaleLowerCase("cs-CZ");
  const hasMileageGuarantee = declaredHighlights.includes("garance nájezdu kilometrů") &&
    Number(vehicleProfile.technical.mileage) > 0 &&
    (!mileageCheck || /^(?:ne|bez (?:zjevného )?podezření(?: podle dostupných záznamů)?|bez nesrovnalostí)[.!]?$/iu.test(mileageCheck));
  const hasOriginGuarantee = declaredHighlights.includes("garance původu vozidla") &&
    origin !== fallbackText && !/^(?:neznám|neověř|neuved)/iu.test(origin);
  const salesReasons = [
    hasMileageGuarantee && "Garance nájezdu kilometrů",
    hasOriginGuarantee && "Garance původu vozidla",
    (preparation.cleaned || repairs.includes("profesionálně vyčištěno")) && "Profesionálně vyčištěno",
    (preparation.inspected || repairs.includes("po servisní kontrole")) && "Po servisní kontrole",
    richEquipment && "Bohatá výbava",
    history.serviceHistoryConfirmed && "Doložená servisní historie",
    stkDate && stkDate >= today && `Platná STK do ${stk}`,
    origin === "Česko" && "Český původ",
    ownersCount === "1" && "Jeden evidovaný majitel",
    equipmentDetails.secondWheelSet === "yes" && "Druhá sada kol",
    hasTwoKeys && "Dva klíče",
    drive === "4x4" && "Pohon všech kol",
  ].filter(Boolean);

  const vehicle = {
    title: getValue(vehicleProfile.identity.name),
    subtitle: getValue(
      profileTechnical?.version,
      hasMarketingTechnicalParams ? vehicleProfile.identity.version : "",
      profileTechnical?.engine
    ),
    price: expectedSalePrice,
    financing: getListingFinancing(vehicleProfile.technical, today),
    heroImage: vehicleProfile.media.heroPhoto,
    vin: maskVin(vehicleProfile.identity.vin),
    specs: {
      year: getValue(profileYear),
      mileage: formatMileage(vehicleProfile.technical.mileage),
      fuel: formatFuel(profileTechnical?.fuel),
      transmission: getValue(profileTechnical?.transmission),
      power: hasValue(profileTechnical?.powerKw)
        ? `${profileTechnical.powerKw} kW`
        : fallbackText,
      origin,
      firstOwner: getFirstOwner(car),
      serviceHistory,
      serviceHistoryConfirmed: history.serviceHistoryConfirmed,
      ownersCount: getValue(ownersCount),
      warranty: getValue(
        vehicleProfile.history.warranty,
        technicalParams.warranty,
        cebiaHistory.warranty,
        advertisingData.warranty
      ),
    },
    technical: {
      engine: getValue(profileTechnical?.engine),
      power: hasValue(profileTechnical?.powerKw)
        ? `${profileTechnical.powerKw} kW`
        : fallbackText,
      drive,
      equipmentLevel: getValue(profileTechnical?.equipmentLevel),
      consumption: getValue(profileTechnical?.consumption),
      emissions: getValue(profileTechnical?.emissions),
      color: getValue(profileTechnical?.color),
      bodyType: getValue(profileTechnical?.bodyType),
      stk,
    },
    equipment,
    highlights: getHighlights(car, serviceHistory, origin),
    guarantees,
    salesReasons,
    verifiedCebia,
    vatDeductible,
    condition: getValue(
      damageReport.overallCondition,
      advertisingData.defects,
      advertisingData.listingNote
    ),
    contact: {
      brand: "Opportunity",
      claim: "Prověřené vozy s transparentní historií",
      phone: getOptionalValue(car.companyPhone, car.contactPhone),
      email: getOptionalValue(car.companyEmail, car.contactEmail),
      website: "opportunity-auto.cz",
    },
    readiness: null,
  };

  vehicle.readiness = buildReadiness(vehicle);
  return vehicle;
}
