export const AUTO1_MINIMUM_MARGIN_CZK = 40_000;
export const auto1CzechTariff = {
  effectiveFrom: "2026-04-08",
  source: "https://content.auto1.com/static/car_images/price_list_cz_2026-04-08.pdf",
  secondTireSetEur: 29,
  storagePerDayEur: 15,
};

// Handling, domestic documents, cross-border documents (EUR before VAT).
const countryTariffs = new Map([
  ["AT", [309, 159, 169]], ["BE", [299, 119, 159]], ["DE", [299, 119, 159]],
  ["DK", [279, 129, 139]], ["ES", [279, 199, 265]], ["FI", [249, 119, 129]],
  ["FR", [319, 99, 109]], ["IT", [239, 339, 399]], ["NL", [279, 109, 205]],
  ["PL", [179, 79, 109]], ["PT", [209, 209, 209]], ["SE", [302, 89, 169]],
]);

export function getAuto1TariffAmounts({ country, documentRoute, secondTireSet }) {
  const amounts = countryTariffs.get(String(country).trim().toUpperCase());
  return {
    handlingEur: amounts?.[0] ?? null,
    documentsEur: amounts?.[documentRoute === "domestic" ? 1 : documentRoute === "cross-border" ? 2 : -1] ?? null,
    secondTireSetEur: secondTireSet === true ? auto1CzechTariff.secondTireSetEur : secondTireSet === false ? 0 : null,
  };
}

export function assessAuto1Purchase({ offer = {} } = {}) {
  const validPrice = Number.isFinite(offer.amountCzk) && offer.amountCzk > 0
    && Number.isSafeInteger(Math.round(offer.amountCzk * 100));
  const purchasePriceCzk = validPrice ? offer.amountCzk : null;
  const purchaseHellers = purchasePriceCzk === null ? null : Math.round(purchasePriceCzk * 100);
  const purchasePlusMarginHellers = purchaseHellers === null ? null : purchaseHellers + AUTO1_MINIMUM_MARGIN_CZK * 100;
  const costRows = (offer.feeRows ?? []).filter(row => Object.hasOwn(row, "costCzk"));
  const validCosts = costRows.length > 0 && costRows.every(({ costCzk }) =>
    Number.isFinite(costCzk) && costCzk >= 0 && Number.isSafeInteger(Math.round(costCzk * 100)));
  const costTotalHellers = validPrice && validCosts
    ? costRows.reduce((sum, { costCzk }) => sum + Math.round(costCzk * 100), purchaseHellers)
    : null;
  const costPlusMarginHellers = costTotalHellers === null ? null : costTotalHellers + AUTO1_MINIMUM_MARGIN_CZK * 100;

  return {
    purchasePriceCzk,
    marginTargetCzk: AUTO1_MINIMUM_MARGIN_CZK,
    purchasePricePlusMarginCzk: Number.isSafeInteger(purchasePlusMarginHellers) ? purchasePlusMarginHellers / 100 : null,
    totalAcquisitionCostCzk: Number.isSafeInteger(costTotalHellers) ? costTotalHellers / 100 : null,
    acquisitionCostPlusMarginCzk: Number.isSafeInteger(costPlusMarginHellers) ? costPlusMarginHellers / 100 : null,
  };
}

