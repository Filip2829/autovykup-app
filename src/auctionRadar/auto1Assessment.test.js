import test from "node:test";
import assert from "node:assert/strict";
import { assessAuto1Purchase, getAuto1TariffAmounts } from "./auto1Assessment.js";
import { buildAuto1DecisionReport } from "./auto1DecisionReport.js";

test("the published tariff distinguishes document routes", () => {
  assert.deepEqual(getAuto1TariffAmounts({ country: "DE", documentRoute: "cross-border", secondTireSet: true }),
    { handlingEur: 299, documentsEur: 159, secondTireSetEur: 29 });
  assert.equal(getAuto1TariffAmounts({ country: "DE" }).documentsEur, null);
});

test("adds the target directly to the purchase price", () => {
  const result = assessAuto1Purchase({
    offer: { amountCzk: 317275 },
    costs: { transportCzk: 14896 },
    comparables: [{ adjustedSaleCzk: 325000 }],
  });
  assert.deepEqual(result, {
    purchasePriceCzk: 317275, marginTargetCzk: 40000, purchasePricePlusMarginCzk: 357275,
    totalAcquisitionCostCzk: null, acquisitionCostPlusMarginCzk: null,
  });
});

test("totals the marked fees and reserve without counting conditional fees", () => {
  const offer = { amountCzk: 317275, feeRows: [
    { costCzk: 14896 }, { costCzk: 7325.5 }, { costCzk: 3895.5 },
    { costCzk: 8000 }, { costCzk: 3000 }, { costCzk: 5000 }, { amount: "222,18 €" },
  ] };
  const result = assessAuto1Purchase({ offer });
  assert.equal(result.totalAcquisitionCostCzk, 359392);
  assert.equal(result.acquisitionCostPlusMarginCzk, 399392);
  const fractionalPrice = assessAuto1Purchase({ offer: { amountCzk: 238605.5, feeRows: [{ costCzk: 46769.5 }] } });
  assert.equal(fractionalPrice.purchasePricePlusMarginCzk, 278605.5);
  assert.equal(fractionalPrice.acquisitionCostPlusMarginCzk, 325375);
  offer.feeRows.push({ costCzk: null });
  assert.equal(assessAuto1Purchase({ offer }).totalAcquisitionCostCzk, null);
});

test("missing and invalid prices leave the total unconfirmed", () => {
  for (const amountCzk of [undefined, 0, -1, "317275", Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(assessAuto1Purchase({ offer: { amountCzk } }).purchasePricePlusMarginCzk, null);
  }
  assert.equal(assessAuto1Purchase({ offer: { amountCzk: Number.MAX_SAFE_INTEGER } }).purchasePricePlusMarginCzk, null);
});

test("the report shows the facts and separate fees with safe source links", () => {
  const report = buildAuto1DecisionReport({
    vehicle: { title: "<img src=example>", sourceUrl: "https://www.auto1.com/cs/app/merchant/car/FV81069" },
    offer: { amountCzk: 317275, feeNotes: ["Doprava 608 €"] },
    evidence: { documentNotes: ["<script>test</script>"] },
  });
  assert.match(report, /&lt;img src=example&gt;/);
  assert.match(report, /357\s275 Kč/);
  assert.match(report, /Doprava 608 €/);
  assert.match(report, /href="https:\/\/www.auto1.com\/cs\/app\/merchant\/car\/FV81069"/);
  assert.doesNotMatch(report, /<script>|Český trh|Strop nabídky/);
});

test("the comparison table shows up to five source offers without making a decision", () => {
  const comparables = Array.from({ length: 6 }, (_, index) => ({
    model: `Zoe-${index}`, priceCzk: 330000, registration: "11/2020", mileageKm: 42000,
    url: `https://example.com/offer-${index}`,
  }));
  const report = buildAuto1DecisionReport({ comparables });
  assert.match(report, /České srovnání/);
  assert.match(report, /Zoe-4/);
  assert.match(report, /42\s000 km/);
  assert.doesNotMatch(report, /Zoe-5|nepřihazovat/i);
});

