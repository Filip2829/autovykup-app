import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { buildMarketingVehicle } from "./buildMarketingVehicle.js";
import { equipmentItems } from "../../utils/vehicleEquipment.js";

const fallbackText = "Neuvedeno";

function completeVehicle(overrides = {}) {
  return {
    name: "Škoda Octavia",
    year: 2021,
    km: 85000,
    vin: "TMBJK7NE7J0123456",
    expectedSalePrice: 450000,
    saleEstimate: 430000,
    photos: ["https://example.test/photo-1.jpg", "https://example.test/photo-2.jpg"],
    technicalParams: {
      version: "Style",
      equipmentLevel: "Ambition",
      engine: "1.5 TSI",
      powerKw: 110,
      fuel: "Benzín",
      transmission: "Automatická",
      drive: "Přední",
      consumption: "5,6 l/100 km",
      emissions: "Euro 6",
      color: "Modrá",
      bodyType: "Kombi",
      stkValidUntil: "2027-05-01",
      firstRegistrationCountry: "Česko",
      warranty: "12 měsíců",
    },
    equipment: {
      Navigace: true,
      Bluetooth: true,
      "Adaptivní tempomat": true,
      "Vyhřívaná sedadla": true,
      "Dělená zadní sedadla": true,
    },
    checklist: {
      "Servisní historie": true,
      "Kontrola CEBIA / CarVertical": true,
      "Mechanická prohlídka + diagnostika": true,
    },
    advertisingData: {
      highlights: "první majitel\nservisní historie",
      defects: "Kosmetická vada na dveřích",
      listingNote: "Poznámka pro inzerát",
    },
    damageReport: {
      overallCondition: "Dobrý stav",
    },
    cebiaHistory: {
      countryOfOrigin: "ČR",
      warranty: "6 měsíců",
    },
    ...overrides,
  };
}

function readinessCheck(vehicle, key) {
  return vehicle.readiness.checks.find((check) => check.key === key);
}

describe("buildMarketingVehicle – základní marketingový model", () => {
  test("mapuje kompletně vyplněné vozidlo", () => {
    const vehicle = buildMarketingVehicle(completeVehicle());

    assert.equal(vehicle.title, "Škoda Octavia");
    assert.equal(vehicle.subtitle, "Style");
    assert.equal(vehicle.specs.year, "2021");
    assert.equal(vehicle.specs.mileage, "85 000 km");
    assert.equal(vehicle.technical.engine, "1.5 TSI");
    assert.equal(vehicle.specs.power, "110 kW");
    assert.equal(vehicle.specs.fuel, "Benzín");
    assert.equal(vehicle.specs.transmission, "Automatická");
    assert.equal(vehicle.price, "450 000 Kč");
    assert.equal(vehicle.heroImage, "https://example.test/photo-1.jpg");
    assert.equal(vehicle.vin, "TMBJK7....3456");
    assert.deepEqual(vehicle.equipment, [
      "Navigace",
      "Adaptivní tempomat",
      "Vyhřívaná sedadla",
      "Bluetooth",
      "Dělená zadní sedadla",
    ]);
    assert.equal(vehicle.condition, "Dobrý stav");
    assert.deepEqual(vehicle.guarantees, [
      "Doložená servisní historie",
      "Mechanická prohlídka a diagnostika",
    ]);
    assert.equal(vehicle.readiness.percent, 100);
    assert.deepEqual(vehicle.readiness.missing, []);
  });

  test("bezpečně mapuje prázdný záznam a zachovává fallbacky", () => {
    const vehicle = buildMarketingVehicle({});

    assert.equal(vehicle.title, fallbackText);
    assert.equal(vehicle.subtitle, fallbackText);
    assert.equal(vehicle.price, fallbackText);
    assert.equal(vehicle.heroImage, "");
    assert.equal(vehicle.vin, fallbackText);
    assert.equal(vehicle.specs.year, fallbackText);
    assert.equal(vehicle.specs.mileage, fallbackText);
    assert.equal(vehicle.specs.fuel, fallbackText);
    assert.equal(vehicle.technical.engine, fallbackText);
    assert.deepEqual(vehicle.equipment, []);
    assert.equal(vehicle.condition, fallbackText);
    assert.deepEqual(vehicle.guarantees, []);
    assert.equal(vehicle.readiness.percent, 0);
    assert.equal(vehicle.readiness.missing.length, 10);
  });

  test("zachovává současné chování pro ne-normalizovaný snake_case záznam", () => {
    const vehicle = buildMarketingVehicle({
      name: "Starší vůz",
      year: 2018,
      km: 140000,
      expected_sale_price: "",
      sale_estimate: 275000,
      technical_params: {
        version: "Snake verze",
        fuel: "Nafta",
      },
      damage_report: {
        overallCondition: "Snake stav",
      },
      cebia_history: {
        countryOfOrigin: "ČR",
      },
    });

    assert.equal(vehicle.title, "Starší vůz");
    assert.equal(vehicle.price, "275 000 Kč");
    assert.equal(vehicle.specs.year, "2018");
    assert.equal(vehicle.specs.mileage, "140 000 km");
    assert.equal(vehicle.subtitle, fallbackText);
    assert.equal(vehicle.specs.fuel, fallbackText);
    assert.equal(vehicle.specs.origin, fallbackText);
    assert.equal(vehicle.condition, fallbackText);
  });
});

describe("buildMarketingVehicle – title, subtitle a cena", () => {
  test("subtitle používá pořadí version, equipmentLevel, engine", () => {
    assert.equal(
      buildMarketingVehicle({
        technicalParams: {
          version: "Version",
          equipmentLevel: "Equipment",
          engine: "Engine",
        },
      }).subtitle,
      "Version"
    );
    assert.equal(
      buildMarketingVehicle({
        technicalParams: {
          equipmentLevel: "Equipment",
          engine: "Engine",
        },
      }).subtitle,
      "Equipment"
    );
    assert.equal(
      buildMarketingVehicle({
        technicalParams: { engine: "Engine" },
      }).subtitle,
      "Engine"
    );
    assert.equal(buildMarketingVehicle({}).subtitle, fallbackText);
  });

  test("title používá pouze name a bez něj vrací fallback", () => {
    assert.equal(
      buildMarketingVehicle({
        name: "Pojmenovaný vůz",
        technicalParams: { brand: "Škoda", model: "Octavia" },
      }).title,
      "Pojmenovaný vůz"
    );
    assert.equal(
      buildMarketingVehicle({
        technicalParams: { brand: "Škoda", model: "Octavia" },
      }).title,
      fallbackText
    );
  });

  test("validní expectedSalePrice má přednost před saleEstimate", () => {
    const vehicle = buildMarketingVehicle({
      expectedSalePrice: 450000,
      saleEstimate: 390000,
    });

    assert.equal(vehicle.price, "450 000 Kč");
  });

  test("nulová expectedSalePrice zastaví fallback na saleEstimate", () => {
    const vehicle = buildMarketingVehicle({
      expectedSalePrice: 0,
      saleEstimate: 390000,
    });

    assert.equal(vehicle.price, fallbackText);
  });

  test("neplatná expectedSalePrice zastaví fallback na saleEstimate", () => {
    const vehicle = buildMarketingVehicle({
      expectedSalePrice: "neplatná cena",
      saleEstimate: 390000,
    });

    assert.equal(vehicle.price, fallbackText);
  });

  test("saleEstimate se použije, pokud expectedSalePrice není vyplněná", () => {
    const vehicle = buildMarketingVehicle({
      expectedSalePrice: "",
      saleEstimate: 390000,
    });

    assert.equal(vehicle.price, "390 000 Kč");
  });

  test("null expectedSalePrice pokračuje na saleEstimate", () => {
    const vehicle = buildMarketingVehicle({
      expectedSalePrice: null,
      saleEstimate: 390000,
    });

    assert.equal(vehicle.price, "390 000 Kč");
  });

  test("undefined expectedSalePrice pokračuje na saleEstimate", () => {
    const vehicle = buildMarketingVehicle({
      expectedSalePrice: undefined,
      saleEstimate: 390000,
    });

    assert.equal(vehicle.price, "390 000 Kč");
  });

  test("řetězec nula zastaví fallback na saleEstimate", () => {
    const vehicle = buildMarketingVehicle({
      expectedSalePrice: "0",
      saleEstimate: 390000,
    });

    assert.equal(vehicle.price, fallbackText);
  });

  test("záporná expectedSalePrice zastaví fallback na saleEstimate", () => {
    const vehicle = buildMarketingVehicle({
      expectedSalePrice: -1,
      saleEstimate: 390000,
    });

    assert.equal(vehicle.price, fallbackText);
  });

  test("camelCase cena má přednost před snake_case cenou", () => {
    const vehicle = buildMarketingVehicle({
      expectedSalePrice: 450000,
      expected_sale_price: 440000,
      saleEstimate: 390000,
      sale_estimate: 380000,
    });

    assert.equal(vehicle.price, "450 000 Kč");
  });

  test("neplatná camelCase cena zastaví validní snake_case fallback", () => {
    const vehicle = buildMarketingVehicle({
      expectedSalePrice: "neplatná cena",
      expected_sale_price: 440000,
      saleEstimate: 390000,
    });

    assert.equal(vehicle.price, fallbackText);
  });

  test("cenová readiness zachovává současné výsledky hraničních cen", () => {
    const scenarios = [
      { expectedSalePrice: null, saleEstimate: 390000, done: true },
      { expectedSalePrice: undefined, saleEstimate: 390000, done: true },
      { expectedSalePrice: "0", saleEstimate: 390000, done: false },
      { expectedSalePrice: -1, saleEstimate: 390000, done: false },
      {
        expectedSalePrice: "neplatná cena",
        saleEstimate: 390000,
        done: false,
      },
      {
        expectedSalePrice: 450000,
        expected_sale_price: 440000,
        done: true,
      },
      {
        expectedSalePrice: "neplatná cena",
        expected_sale_price: 440000,
        done: false,
      },
    ];

    scenarios.forEach(({ done, ...car }) => {
      const readiness = buildMarketingVehicle(car).readiness;
      const priceCheck = readiness.checks.find((check) => check.key === "price");

      assert.equal(priceCheck.done, done);
      assert.equal(readiness.missing.includes("Cena"), !done);
    });
  });
});

describe("buildMarketingVehicle – výbava a fotografie", () => {
  test("zachovává marketingové priority a doplní další dostupnou výbavu", () => {
    const vehicle = buildMarketingVehicle({
      equipment: {
        "Zadní extra": true,
        Navigace: true,
        "Automatická klimatizace": true,
        "Apple CarPlay": "ano",
        "Android Auto": 1,
        "Couvací kamera": {},
        "Parkovací senzory přední": [],
        "Parkovací senzory zadní": "false",
        "Adaptivní tempomat": true,
        "LED světlomety": true,
        "Matrix LED": true,
        Bluetooth: true,
        Vypnuto: false,
        Nula: 0,
      },
    });

    assert.deepEqual(vehicle.equipment, [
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
      "Bluetooth",
    ]);
  });

  test("u delšího seznamu omezí hlavní výbavu na osmnáct položek", () => {
    const equipment = Object.fromEntries(equipmentItems.slice(0, 20).map(label => [label, true]));
    const vehicle = buildMarketingVehicle({ equipment: { ...equipment, Navigace: true } });
    assert.equal(vehicle.equipment.length, 18);
    assert.equal(vehicle.equipment[0], "Navigace");
  });

  test("case varianty názvu výbavy se deduplikují", () => {
    const vehicle = buildMarketingVehicle({
      equipment: {
        Navigace: true,
        navigace: true,
      },
    });

    assert.deepEqual(vehicle.equipment, ["Navigace"]);
  });

  test("používá první fotografii a fotografie ovlivňuje readiness", () => {
    const withoutPhoto = buildMarketingVehicle({});
    const withPhoto = buildMarketingVehicle({
      photos: ["first.jpg", "second.jpg"],
    });

    assert.equal(withPhoto.heroImage, "first.jpg");
    assert.equal(readinessCheck(withPhoto, "heroImage").done, true);
    assert.equal(withPhoto.readiness.percent, 10);
    assert.equal(withoutPhoto.heroImage, "");
    assert.equal(readinessCheck(withoutPhoto, "heroImage").done, false);
    assert.equal(withoutPhoto.readiness.percent, 0);
  });
});

describe("buildMarketingVehicle – stav, CEBIA a servis", () => {
  test("condition používá overallCondition, defects a listingNote v tomto pořadí", () => {
    assert.equal(
      buildMarketingVehicle({
        damageReport: { overallCondition: "Celkový stav" },
        advertisingData: {
          defects: "Známé vady",
          listingNote: "Poznámka",
        },
      }).condition,
      "Celkový stav"
    );
    assert.equal(
      buildMarketingVehicle({
        damageReport: {},
        advertisingData: {
          defects: "Známé vady",
          listingNote: "Poznámka",
        },
      }).condition,
      "Známé vady"
    );
    assert.equal(
      buildMarketingVehicle({
        advertisingData: { listingNote: "Poznámka" },
      }).condition,
      "Poznámka"
    );
    assert.equal(buildMarketingVehicle({}).condition, fallbackText);
  });

  test("společný checklist CEBIA a CarVertical sám nepotvrzuje CEBIA", () => {
    const vehicle = buildMarketingVehicle({
      checklist: { "Kontrola CEBIA / CarVertical": true },
    });

    assert.deepEqual(vehicle.guarantees, []);
    assert.equal(vehicle.verifiedCebia, false);
  });

  test("AI CEBIA report přidává CEBIA garanci", () => {
    const vehicle = buildMarketingVehicle({
      aiCebiaReport: "Report je dostupný",
    });

    assert.deepEqual(vehicle.guarantees, ["Prověřeno CEBIA"]);
  });

  test("nahraný protokol CEBIA potvrzuje CEBIA i bez checklistu", () => {
    const vehicle = buildMarketingVehicle({
      cebiaFiles: ["cebia.pdf"],
      cebiaHistory: { countryOfOrigin: "ČR" },
    });

    assert.deepEqual(vehicle.guarantees, ["Prověřeno CEBIA"]);
    assert.equal(buildMarketingVehicle({ id: 7 }, { documents: [{ car_id: 7, category: "CEBIA" }] }).verifiedCebia, true);
    assert.equal(buildMarketingVehicle({ id: 8 }, { documents: [{ car_id: 7, category: "CEBIA" }] }).verifiedCebia, false);
  });

  test("servisní checklist má přednost a vytváří doloženou historii", () => {
    const vehicle = buildMarketingVehicle({
      checklist: { "Servisní historie": true },
    });

    assert.equal(vehicle.specs.serviceHistory, "Doložená");
    assert.deepEqual(vehicle.guarantees, ["Doložená servisní historie"]);
    assert.ok(vehicle.highlights.includes("Doložená servisní historie"));
  });

  test("text o servisu v highlights vytváří hodnotu Uvedena", () => {
    const vehicle = buildMarketingVehicle({
      advertisingData: { highlights: "servisní historie" },
    });

    assert.equal(vehicle.specs.serviceHistory, "Uvedena");
    assert.deepEqual(vehicle.guarantees, []);
    assert.ok(buildMarketingVehicle({
      advertisingData: { highlights: "Pravidelný servis" },
    }).guarantees.includes("Pravidelný servis"));
    assert.doesNotMatch(buildMarketingVehicle({
      notes: ["Pravidelný servis nelze ověřit"],
    }).guarantees.join(" "), /Pravidelný servis/i);
  });

  test("bez servisních zdrojů vrací servisní fallback", () => {
    const vehicle = buildMarketingVehicle({});

    assert.equal(vehicle.specs.serviceHistory, fallbackText);
    assert.ok(!vehicle.guarantees.includes("Pravidelný servis"));
  });

  test("první majitel se detekuje pouze textově v highlights", () => {
    assert.equal(
      buildMarketingVehicle({
        advertisingData: { highlights: "PRVNÍ MAJITEL" },
      }).specs.firstOwner,
      "Ano"
    );
    assert.equal(
      buildMarketingVehicle({}).specs.firstOwner,
      fallbackText
    );
  });

  test("současné garance rozlišují servis, stav, CEBIA a prázdná data", () => {
    assert.deepEqual(buildMarketingVehicle({}).guarantees, []);
    assert.deepEqual(
      buildMarketingVehicle({
        checklist: { "Servisní historie": true },
      }).guarantees,
      ["Doložená servisní historie"]
    );
    assert.deepEqual(
      buildMarketingVehicle({
        damageReport: { overallCondition: "Známý stav" },
      }).guarantees,
      []
    );
    assert.deepEqual(
      buildMarketingVehicle({
        advertisingData: { highlights: "první majitel" },
      }).guarantees,
      []
    );
  });
});

describe("buildMarketingVehicle – readiness", () => {
  test("kompletní vůz má readiness 100 %", () => {
    const vehicle = buildMarketingVehicle(completeVehicle());

    assert.equal(vehicle.readiness.percent, 100);
    assert.equal(vehicle.readiness.checks.length, 10);
    assert.deepEqual(vehicle.readiness.missing, []);
  });

  test("bez ceny chybí pouze Cena", () => {
    const vehicle = buildMarketingVehicle(
      completeVehicle({
        expectedSalePrice: "",
        saleEstimate: "",
      })
    );

    assert.equal(vehicle.readiness.percent, 90);
    assert.deepEqual(vehicle.readiness.missing, ["Cena"]);
  });

  test("bez fotografie chybí pouze Hlavní fotografie", () => {
    const vehicle = buildMarketingVehicle(
      completeVehicle({ photos: [] })
    );

    assert.equal(vehicle.readiness.percent, 90);
    assert.deepEqual(vehicle.readiness.missing, ["Hlavní fotografie"]);
  });

  test("bez výbavy chybí pouze Výbava", () => {
    const vehicle = buildMarketingVehicle(
      completeVehicle({ equipment: {} })
    );

    assert.equal(vehicle.readiness.percent, 90);
    assert.deepEqual(vehicle.readiness.missing, ["Výbava"]);
  });

  test("bez stavu chybí pouze Stav / poškození", () => {
    const base = completeVehicle();
    const vehicle = buildMarketingVehicle({
      ...base,
      damageReport: {},
      advertisingData: {
        highlights: base.advertisingData.highlights,
      },
    });

    assert.equal(vehicle.readiness.percent, 90);
    assert.deepEqual(vehicle.readiness.missing, ["Stav / poškození"]);
  });

  test("prázdný záznam nemá splněná kritéria", () => {
    const vehicle = buildMarketingVehicle({});

    assert.equal(vehicle.readiness.percent, 0);
    assert.equal(readinessCheck(vehicle, "guarantees").done, false);
    assert.deepEqual(vehicle.readiness.missing, [
      "Hlavní fotografie",
      "Cena",
      "Nájezd",
      "Rok výroby",
      "Motor / palivo / převodovka",
      "Výbava",
      "Hlavní argumenty",
      "Stav / poškození",
      "Servisní historie",
      "Původ vozu",
    ]);
  });
});

test("cedule formátuje STK a pohon a uvádí evidovaný stupeň výbavy a počet majitelů", () => {
  const vehicle = buildMarketingVehicle({
    technicalParams: { stkValidUntil: "2027-02-01", drive: "4 × 2", equipmentLevel: "Intens", ownersCount: 2 },
    cebiaHistory: { owners: "4" },
  });
  assert.equal(vehicle.technical.stk, "01.02.2027");
  assert.equal(vehicle.technical.drive, "Přední");
  assert.equal(vehicle.technical.equipmentLevel, "Intens");
  assert.equal(vehicle.specs.ownersCount, "2");
  const legacy = buildMarketingVehicle({
    technicalParams: { stkValidUntil: "1. 2. 2027", drive: "4×4", ownersCount: "Neznámý" },
    cebiaHistory: { owners: "1" },
  });
  assert.equal(legacy.technical.stk, "01.02.2027");
  assert.equal(legacy.technical.drive, "4x4");
  assert.equal(legacy.specs.ownersCount, "1");
  assert.equal(buildMarketingVehicle({ technicalParams: { stkValidUntil: "2027-02-31" } }).technical.stk, fallbackText);
});

test("odpočet DPH na ceduli používá potvrzenou možnost, nikoli neověřené údaje zákazníka", () => {
  const vat = technicalParams => buildMarketingVehicle({ technicalParams }).vatDeductible;
  assert.equal(vat({ vatDeductible: true }), true);
  assert.equal(vat({ vatDeductible: "yes" }), true);
  assert.equal(vat({ vatDeductible: "no" }), false);
  assert.equal(vat({ vatDeductible: "yes", onlineValuation: { vat: "yes" } }), false);
  assert.equal(vat({ vatDeductible: true, onlineValuation: { vat: "yes" } }), true);
  assert.equal(vat({}), false);
});

test("cedule nabízí další argumenty jen z doložených údajů", () => {
  const car = {
    technicalParams: {
      stkValidUntil: "2027-02-01", ownersCount: 1, firstRegistrationCountry: "Česká republika", drive: "4x4",
      equipmentDetails: { secondWheelSet: "yes", twoKeys: "yes" },
    },
    checklist: { "Servisní historie": true, "Mechanická prohlídka + diagnostika": true },
    cebiaFiles: ["report.pdf"],
  };
  const vehicle = buildMarketingVehicle(car, { today: "2026-12-04" });
  assert.equal(vehicle.specs.serviceHistoryConfirmed, true);
  assert.deepEqual(vehicle.salesReasons, [
    "Po servisní kontrole", "Doložená servisní historie", "Platná STK do 01.02.2027",
    "Český původ", "Jeden evidovaný majitel", "Druhá sada kol", "Dva klíče", "Pohon všech kol",
  ]);
  const unconfirmed = buildMarketingVehicle({
    ...car,
    checklist: {},
    advertisingData: { highlights: "Pravidelný servis", keyCount: 1 },
  }, { today: "2027-02-02" });
  assert.equal(unconfirmed.specs.serviceHistoryConfirmed, false);
  assert.doesNotMatch(unconfirmed.salesReasons.join("\n"), /servis|STK|klíč|CEBIA/i);
});

test("cedule upřednostní zaznamenanou přípravu, výbavu a výslovně uvedené garance", () => {
  const car = {
    km: 85000,
    technicalParams: { firstRegistrationCountry: "Česká republika" },
    cebiaHistory: { mileageSuspicion: "Bez zjevného podezření podle dostupných záznamů" },
    advertisingData: { highlights: "Garance nájezdu kilometrů\nGarance původu vozidla",
      repairs: "Po servisní kontrole\nProfesionálně vyčištěno" },
    equipment: { "Couvací kamera": true, "Navigace": true, "LED světlomety": true,
      "Automatická klimatizace": true, "Vyhřívaná sedadla": true },
  };
  assert.deepEqual(buildMarketingVehicle(car).salesReasons.slice(0, 5), [
    "Garance nájezdu kilometrů", "Garance původu vozidla", "Profesionálně vyčištěno",
    "Po servisní kontrole", "Bohatá výbava",
  ]);
  const disputed = buildMarketingVehicle({ ...car, technicalParams: {},
    cebiaHistory: { mileageSuspicion: "V protokolu je pokles nájezdu." } });
  assert.doesNotMatch(disputed.salesReasons.join("\n"), /Garance/);
  const sparse = buildMarketingVehicle({ ...car, advertisingData: { highlights: "Bohatá výbava" }, equipment: { Navigace: true } });
  assert.doesNotMatch(sparse.salesReasons.join("\n"), /Garance|Bohatá výbava/);
});

test("původ na ceduli určuje první registrace", () => {
  const car = { cebiaHistory: { countryOfOrigin: "Rumunsko" } };
  const origin = technicalParams => buildMarketingVehicle({ ...car, technicalParams }).specs.origin;

  assert.equal(origin({ firstRegistration: "2018-04-16", registrationInCzechia: "16. 4. 2018" }), "Česko");
  assert.equal(origin({ firstRegistrationCountry: "Německo", firstRegistration: "2018-04-16" }), "Německo");
  assert.equal(origin({ firstRegistration: "2018-04-16", registrationInCzechia: "2020-04-16" }), fallbackText);
  assert.equal(origin({ firstRegistration: "2018", registrationInCzechia: "2018" }), fallbackText);
  assert.equal(origin({}), fallbackText);
});

test("cedule překládá evidenční zkratky paliva", () => {
  const fuel = value => buildMarketingVehicle({ technicalParams: { fuel: value } }).specs.fuel;
  assert.equal(fuel("BA"), "Benzín");
  assert.equal(fuel("BA 95 B"), "Benzín");
  assert.equal(fuel("NM"), "Diesel");
  assert.equal(fuel("BA + LPG"), "Benzín + LPG");
});
