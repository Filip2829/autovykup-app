import { assessAuto1Purchase } from "./auto1Assessment.js";

const number = new Intl.NumberFormat("cs-CZ");
const money = value => value == null ? "K ověření" : `${number.format(value)} Kč`;
const scalar = (value, limit = 200) => String(value ?? "").trim().replace(/\s+/gu, " ").slice(0, limit)
  .replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

function sourceLink(url, label = "Otevřít původní nabídku AUTO1") {
  try {
    const target = new URL(url);
    if (target.protocol === "https:" && !target.username && !target.password) {
      return `<a href="${scalar(target.href, target.href.length)}">${scalar(label)}</a>`;
    }
  } catch {
    // The source is unavailable.
  }
  return "";
}

function section(title, items = []) {
  if (!items.length) return "";
  return `<section><h2>${title}</h2><ul>${items.slice(0, 4)
    .map(item => `<li>${scalar(item)}</li>`).join("")}</ul></section>`;
}

export function buildAuto1DecisionReport(input = {}) {
  const { vehicle = {}, offer = {}, evidence = {}, comparables = [], example = false } = input;
  const result = assessAuto1Purchase(input);
  const title = scalar(vehicle.title, 85) || "Nabídka AUTO1";
  const subtitle = [vehicle.reference, vehicle.specification, vehicle.auctionEnd]
    .map(value => scalar(value, 120)).filter(Boolean).join(" · ");
  const feeRows = (offer.feeRows ?? []).map(({ label, amount, note, costCzk }) =>
    `<tr><td>${scalar(label, 65)}</td><td>${scalar(amount, 35)}${Number.isFinite(costCzk) ? `${amount ? " · " : ""}${money(costCzk)}` : ""}</td><td>${scalar(note, 110)}</td></tr>`).join("");
  const comparableRows = comparables.slice(0, 5).map(({ model, priceCzk, registration, mileageKm, url, status }) =>
    `<tr><td>${scalar(model, 65)}</td><td>${money(priceCzk)}</td><td>${scalar(registration, 18)}</td><td>${Number.isSafeInteger(mileageKm) ? `${number.format(mileageKm)} km` : "—"}</td><td>${scalar(status, 28)}</td><td>${sourceLink(url, "Inzerát") || "—"}</td></tr>`).join("");

  return `<!doctype html>
<html lang="cs">
<head><meta charset="utf-8"><title>${title}</title>
<style>
@page { size: A4; margin: 12mm 14mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 10pt/1.25 Arial, sans-serif; color: #172436; }
header { border-top: 3px solid #16665b; padding: 3mm 0 2mm; }
h1 { margin: 1.5mm 0; font-size: 24pt; line-height: 1.08; overflow-wrap: anywhere; }
h2 { font-size: 11pt; margin: 0 0 1.8mm; }
p { margin: 0 0 1.5mm; }
.label { color: #435b6d; font-size: 9pt; }
.score { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2mm; }
.score div { background: #edf4f3; padding: 3mm; }
.score div:last-child { background: #dcece8; }
.score strong { display: block; font-size: 16pt; line-height: 1.25; }
.caption { margin: 2mm 0 3mm; }
section { border-top: 1px solid #ccd7e0; padding: 1.5mm 0; break-inside: avoid; overflow-wrap: anywhere; }
.facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 4mm; }
table { border-collapse: collapse; width: 100%; margin-bottom: 1.5mm; font-size: 9pt; }
th, td { padding: .65mm 1mm; text-align: left; vertical-align: top; border-bottom: 1px solid #dfe7ed; }
th { background: #edf4f3; }
td:nth-child(2) { white-space: nowrap; }
ul { padding-left: 4mm; margin: 0 0 1mm; }
li { margin-bottom: .7mm; }
footer { border-top: 1px solid #ccd7e0; padding-top: 2mm; font-size: 9pt; }
a { color: #155950; }
</style></head>
<body>
<header>
  <div class="label">${example ? "Modelová ukázka · fiktivní údaje" : "Podklad pro ruční rozhodnutí"} · AUTO1</div>
  <h1>${title}</h1>
  ${subtitle ? `<p>${subtitle}</p>` : ""}
  ${vehicle.vin ? `<p class="label"><strong>VIN</strong> ${scalar(vehicle.vin, 17)}</p>` : ""}
</header>
<div class="score">
  <div><span class="label">Celkové náklady na pořízení</span><strong>${money(result.totalAcquisitionCostCzk)}</strong></div>
  <div><span class="label">Požadovaná marže</span><strong>${money(result.marginTargetCzk)}</strong></div>
  <div><span class="label">Celkové náklady + marže</span><strong>${money(result.acquisitionCostPlusMarginCzk)}</strong></div>
</div>
<p class="caption label">${offer.priceNote ? `${scalar(offer.priceNote)}<br>` : ""}Samotná kupní cena + marže ${money(result.purchasePricePlusMarginCzk)}.</p>
${feeRows ? `<section><h2>Rozpis pořizovacích nákladů</h2><table><thead><tr><th>Položka</th><th>Částka</th><th>Podmínky</th></tr></thead><tbody><tr><td>Kupní cena vozu</td><td>${money(result.purchasePriceCzk)}</td><td></td></tr>${feeRows}<tr><th>Celkem</th><th>${money(result.totalAcquisitionCostCzk)}</th><td>${scalar(offer.totalNote)}</td></tr></tbody></table></section>` : section("Další částky uvedené v nabídce", offer.feeNotes)}
${comparableRows ? `<section><h2>České srovnání</h2><table><thead><tr><th>Model</th><th>Cena</th><th>První registrace</th><th>Nájezd</th><th>Dostupnost</th><th>Odkaz</th></tr></thead><tbody>${comparableRows}</tbody></table><p class="label">Nabídkové ceny podle inzerátů.</p></section>` : ""}
<div class="facts">
${section("Údaje z nabídky", evidence.listingNotes)}
${section("Stav podle protokolu a fotografií", evidence.photoNotes)}
${section("Servis a dokumentace", evidence.documentNotes)}
${section("Údaje k ověření", evidence.followUp)}
</div>
<footer>${sourceLink(vehicle.sourceUrl)}</footer>
</body>
</html>`;
}

