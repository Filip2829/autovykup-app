import PhotoStudio from "../photoStudio/PhotoStudio.jsx";
import ListingPhotos from "./ListingPhotos.jsx";
import EquipmentColumns from "./EquipmentColumns.jsx";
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

export default function VehicleAdvertisingPrep({
  selectedCar,
  updateCar,
  compactEquipment = false,
}) {
  const advertisingData = selectedCar.advertisingData || {};
  const listing = buildVehicleListing(selectedCar);
  const { financing } = listing;
  const EquipmentList = compactEquipment ? EquipmentColumns : "dl";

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

      {listing.condition && <section className="listingEquipment">
        <h3>Evidovaný stav vozu</h3>
        <p>{listing.condition}</p>
      </section>}

      <section className="listingEquipment" aria-labelledby="listing-equipment">
        <h3 id="listing-equipment">Výbava z karty vozu</h3>
        {listing.groups.length ? (
          <EquipmentList {...(compactEquipment ? { as: "dl" } : {})}>
            {listing.groups.map(({ title, items }) => <div key={title}>
              <dt>{title}</dt><dd>{items.join(", ")}</dd>
            </div>)}
          </EquipmentList>
        ) : <p>V kartě zatím není vybraná výbava.</p>}
      </section>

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
