import { useState } from "react";
import PhotoStudio from "../photoStudio/PhotoStudio.jsx";
import ListingPhotos from "./ListingPhotos.jsx";
import { buildVehicleListing } from "../utils/vehicleListing.js";
import "./VehicleAdvertisingPrep.css";

const advertisingFields = [
  {
    key: "highlights",
    label: "Hlavní přednosti vozu",
    placeholder: "Hlavní přednosti vozu pro inzerát",
    quickChoices: [
      "první majitel",
      "koupeno jako nové v ČR",
      "pravidelný servis",
      "servisní historie",
      "nehavarováno",
      "nelakováno",
      "nízký nájezd",
      "pěkný stav",
      "bohatá výbava",
      "garance nájezdu kilometrů",
      "garance původu vozidla",
    ],
  },
  {
    key: "defects",
    label: "Známé vady / poškození",
    placeholder: "Známé vady nebo poškození k uvedení u prodeje",
    quickChoices: [
      "běžné opotřebení",
      "drobné kosmetické vady",
      "škrábance",
      "poškození laku",
      "opotřebené pneumatiky",
      "prodáváno se zohledněním stavu",
    ],
  },
  {
    key: "repairs",
    label: "Provedené opravy / servis před prodejem",
    placeholder: "Provedené opravy nebo servis před prodejem",
    quickChoices: [
      "po servisní kontrole",
      "výměna oleje",
      "nové brzdy",
      "nové pneumatiky",
      "doplněná klimatizace",
      "profesionálně vyčištěno",
    ],
  },
];

const noteFields = [
  {
    key: "listingNote",
    label: "Poznámka pro inzerát",
    placeholder: "Poznámka určená pro budoucí text inzerátu",
  },
  {
    key: "internalSaleNote",
    label: "Interní poznámka k prodeji",
    placeholder: "Interní poznámka k prodeji vozu",
  },
];

function appendChoice(currentValue, choice) {
  const trimmedCurrentValue = String(currentValue || "").trim();
  if (!trimmedCurrentValue) return choice;
  return `${trimmedCurrentValue}\n${choice}`;
}

const stockPriceFields = [
  { key: "purchasePrice", label: "Výkupní cena vozu" },
  { key: "expectedSalePrice", label: "Prodejní cena vozu" },
];

const stockPriceFormat = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function StockVehiclePrices({ vehicle, updateCar }) {
  const [draft, setDraft] = useState(null);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const prices = { ...vehicle, ...draft };
  const hasBothPrices = stockPriceFields.every(({ key }) => (
    String(prices[key] ?? "").trim() !== "" && Number.isFinite(Number(prices[key]))
  ));
  const margin = hasBothPrices ? Number(prices.expectedSalePrice) - Number(prices.purchasePrice) : null;

  async function savePrices(event) {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setStatus("");
    try {
      const saved = await updateCar({ ...vehicle, ...draft });
      if (saved === false) {
        setStatus("error");
        return;
      }
      setDraft(null);
      setStatus("saved");
    } catch {
      setStatus("error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="listingPrices" aria-labelledby="listing-prices-heading" onSubmit={savePrices}>
      <h3 id="listing-prices-heading">Ceny vozu</h3>
      <table>
        <tbody>
          {stockPriceFields.map(({ key, label }) => (
            <tr key={key}>
              <th scope="row"><label htmlFor={`listing-price-${key}`}>{label}</label></th>
              <td>
                <div className="listingPriceInput">
                  <input id={`listing-price-${key}`} type="number" min="0" step="1" inputMode="numeric"
                    value={prices[key] ?? ""} disabled={saving}
                    onChange={(event) => {
                      const value = event.target.value;
                      setDraft((current) => ({ ...current, [key]: value }));
                      setStatus("");
                    }} />
                  <span>Kč</span>
                </div>
              </td>
            </tr>
          ))}
          <tr>
            <th scope="row">Marže</th>
            <td><strong>{margin === null ? "—" : stockPriceFormat.format(margin)}</strong></td>
          </tr>
        </tbody>
      </table>
      <div className="listingPriceActions">
        <button type="submit" className="primary" disabled={!draft || saving}>
          {saving ? "Ukládám…" : "Uložit ceny"}
        </button>
        {status === "saved" && <span className="okText" role="status">Ceny uloženy.</span>}
        {status === "error" && <span className="badText" role="alert">Ceny se nepodařilo uložit.</span>}
      </div>
    </form>
  );
}

export default function VehicleAdvertisingPrep({
  selectedCar,
  updateCar,
}) {
  const advertisingData = selectedCar.advertisingData || {};
  const listing = buildVehicleListing(selectedCar);
  const { financing } = listing;

  function updateAdvertisingField(key, value) {
    updateCar({
      ...selectedCar,
      advertisingData: {
        ...advertisingData,
        [key]: value,
      },
    });
  }

  function addQuickChoice(key, choice) {
    updateAdvertisingField(key, appendChoice(advertisingData[key], choice));
  }

  return (
    <>
    <ListingPhotos key={selectedCar.id} carId={selectedCar.id} />
    <div className="card decision">
      <h2>Souhrn pro inzerci</h2>

      <section className="listingFinancing" aria-labelledby="listing-financing">
        <h3 id="listing-financing">Financování</h3>
        <p>Vůz do 6 let včetně a s nájezdem nejvýše 200 000 km.</p>
        {financing.status === "eligible"
          ? <p className="okText"><strong>Financování je možné. Sleva při využití financování je {financing.discountLabel}.</strong></p>
          : <p><strong>{financing.status === "ineligible" ? "Vůz nesplňuje podmínky." : "Dostupnost financování je potřeba ověřit."}</strong> {financing.reasons.join(" ")}</p>}
      </section>

      {listing.condition && <section className="listingCondition">
        <h3>Evidovaný stav vozu</h3>
        <p>{listing.condition}</p>
      </section>}

      <StockVehiclePrices key={selectedCar.id} vehicle={selectedCar} updateCar={updateCar} />

      <div className="formGrid">
        {advertisingFields.map((field) => (
          <div key={field.key}>
            <p className="label">{field.label}</p>
            <textarea
              placeholder={field.placeholder}
              value={advertisingData[field.key] || ""}
              onChange={(event) =>
                updateAdvertisingField(field.key, event.target.value)
              }
            />

            <div className="quickChoiceGrid">
              {field.quickChoices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  className="quickChoice"
                  onClick={() => addQuickChoice(field.key, choice)}
                >
                  {choice}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="formGrid listingFacts">
        <label><span className="label">Servisní prohlídky</span>
          <textarea value={advertisingData.serviceInspections || ""} placeholder="Datum, nájezd a rozsah poslední prohlídky"
            onChange={(event) => updateAdvertisingField("serviceInspections", event.target.value)} />
          {!advertisingData.serviceInspections && listing.service && <small>{listing.service}</small>}
        </label>
        <label><span className="label">Další příslušenství</span>
          <textarea value={advertisingData.accessories || ""} placeholder="Např. střešní nosič, nabíjecí kabel nebo sada koberců"
            onChange={(event) => updateAdvertisingField("accessories", event.target.value)} />
          {listing.secondWheelSet && <small>Evidována druhá sada kol.</small>}
        </label>
        <label><span className="label">Počet klíčů</span>
          <input type="number" min="0" step="1" value={advertisingData.keyCount ?? ""}
            placeholder={listing.keyCount !== null ? String(listing.keyCount) : "Neuvedeno"}
            onChange={(event) => { if (!event.target.validity.badInput && (event.target.value === "" || event.target.validity.valid)) updateAdvertisingField("keyCount", event.target.value); }} />
        </label>
      </div>

      <div className="formGrid">
        {noteFields.map((field) => (
          <div key={field.key}>
            <p className="label">{field.label}</p>
            <textarea
              placeholder={field.placeholder}
              value={advertisingData[field.key] || ""}
              onChange={(event) =>
                updateAdvertisingField(field.key, event.target.value)
              }
            />
          </div>
        ))}
      </div>
    </div>
    <details className="listingStudio">
      <summary>Fotostudio a zpracování fotografií</summary>
      <PhotoStudio key={selectedCar.id} carId={selectedCar.id} carName={selectedCar.name} />
    </details>
    </>
  );
}
