import { companyProfile } from "../../config/companyProfile.js";
import "./OpportunityClassic.css";
import "./OpportunityClassicResponsive.css";

const fallbackText = "Neuvedeno";

function hasValue(value) {
  return value !== null && value !== undefined && String(value).trim() !== "";
}

function isVisibleValue(value) {
  return hasValue(value) && value !== fallbackText;
}

function displayValue(value) {
  return isVisibleValue(value) ? value : fallbackText;
}

function getShortItems(items = [], limit) {
  return items
    .filter(isVisibleValue)
    .map((item) => String(item).trim())
    .filter((item) => item.length <= 58)
    .slice(0, limit);
}

function hasLetter(value) {
  return /[a-zA-ZÀ-ž]/.test(String(value || ""));
}

function formatPriceAmount(amount) {
  const normalizedAmount = String(amount || "").trim();
  const digits = normalizedAmount.replace(/\D/g, "");

  if (digits.length >= 4 && !hasLetter(normalizedAmount)) {
    return new Intl.NumberFormat("cs-CZ").format(Number(digits));
  }

  return normalizedAmount || fallbackText;
}

function getPriceParts(price) {
  const normalizedPrice = String(price || "").trim();
  if (!isVisibleValue(normalizedPrice)) return { amount: fallbackText, suffix: "" };
  const match = normalizedPrice.match(/^(.+?)\s*(Kč)?$/i);

  return {
    amount: formatPriceAmount(match?.[1] || normalizedPrice),
    suffix: match?.[2] || (normalizedPrice ? "Kč" : ""),
  };
}

function MetricItem({ label, value }) {
  return (
    <div className="ocMetric">
      <div>
        <small>{label}</small>
        <strong>{displayValue(value)}</strong>
      </div>
    </div>
  );
}

function DataTable({ rows, large = false, showEmpty = true, limit = null }) {
  const visibleRows = rows
    .filter((row) => isVisibleValue(row.value))
    .slice(0, limit || rows.length);

  if (visibleRows.length === 0) {
    return showEmpty ? <p className="ocEmpty">Neuvedeno</p> : null;
  }

  return (
    <div className={large ? "ocDataTable ocDataTableLarge" : "ocDataTable"}>
      {visibleRows.map((row) => (
        <div key={row.label} className="ocDataRow">
          <span>{row.label}</span>
          <strong>{row.value}</strong>
        </div>
      ))}
    </div>
  );
}

function BulletList({ items = [], limit = items.length, check = false }) {
  const visibleItems = getShortItems(items, limit);

  if (visibleItems.length === 0) {
    return <p className="ocEmpty">Neuvedeno</p>;
  }

  return (
    <ul className={check ? "ocCheckList" : "ocBulletList"}>
      {visibleItems.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function SectionTitle({ icon, children }) {
  return (
    <h2 className="ocSectionTitle">
      <span>{icon}</span>
      {children}
    </h2>
  );
}

export default function OpportunityClassic({ vehicle, cardRef }) {
  const { salesperson } = companyProfile;
  const price = getPriceParts(vehicle.price);
  const canFinance = vehicle.financing?.status === "eligible";
  const whyBuyItems = getShortItems(vehicle.guarantees, 5);

  const basicRows = [
    { label: "Počet dveří / míst", value: vehicle.technical.doors },
    { label: "Rok výroby", value: vehicle.specs.year },
    { label: "Najeto", value: vehicle.specs.mileage },
    { label: "Palivo", value: vehicle.specs.fuel },
    { label: "Převodovka", value: vehicle.specs.transmission },
    { label: "Výkon", value: vehicle.specs.power || vehicle.technical.power },
    { label: "Objem motoru", value: vehicle.technical.engine },
    { label: "Pohon", value: vehicle.technical.drive },
    { label: "Barva", value: vehicle.technical.color },
    { label: "Původ", value: vehicle.specs.origin },
    { label: "Počet majitelů", value: vehicle.specs.ownersCount },
    { label: "Servisní historie", value: vehicle.specs.serviceHistory },
    { label: "STK", value: vehicle.technical.stk },
    { label: "Výbava", value: vehicle.technical.equipmentLevel },
  ];

  return (
    <article className="opportunityClassicCard" ref={cardRef}>
      <header className="ocHeader">
        <div className="ocLogoBlock">
          <div className="ocLogo">
            <span>O</span>PPORTUNITY
          </div>
          <p>AUTORIZOVANÝ PRODEJ OJETÝCH VOZŮ</p>
        </div>

        <div className="ocHeaderQuality">
          <span className="ocShield">✓</span>
          <div>
            <strong>GARANCE PŮVODU A KVALITY</strong>
            <p>PROVĚŘENÉ VOZY S JISTOTOU</p>
          </div>
        </div>
      </header>

      <section className="ocHero">
        <div className="ocHeroIntro">
          <h1>{vehicle.title}</h1>
        </div>

        <div className="ocHeroPrice">
          <div className="ocPriceBox" data-price-available={Boolean(price.suffix)}>
            <span>PRODEJNÍ CENA</span>
            <strong>
              {price.amount}{price.suffix && <span className="ocCurrency"> {price.suffix}</span>}
            </strong>
            {(price.suffix || vehicle.vatDeductible) && (
              <small>
                {price.suffix && "vč. DPH"}
                {vehicle.vatDeductible && <b>{price.suffix && " · "}Možnost odpočtu DPH</b>}
              </small>
            )}
          </div>
          {canFinance && (
            <div className="ocFinanceOffer">
              <strong>Sleva {vehicle.financing.discountLabel}</strong>
              <span>při využití financování</span>
            </div>
          )}
        </div>
      </section>

      <section className="ocMetricsBar">
        <MetricItem label="Najeto" value={vehicle.specs.mileage} />
        <MetricItem label="Výkon" value={vehicle.specs.power} />
        <MetricItem label="Palivo" value={vehicle.specs.fuel} />
        <MetricItem label="Převodovka" value={vehicle.specs.transmission} />
        <MetricItem label="Pohon" value={vehicle.technical.drive} />
        <MetricItem label="STK" value={vehicle.technical.stk} />
      </section>

      <main className="ocInfoPanel">
        <h2>
          <span />
          Základní informace
          <span />
        </h2>
        <DataTable rows={basicRows} large />
      </main>

      <section className="ocThreeColumns">
        <div className="ocPanel">
          <SectionTitle icon="☆">Hlavní výbava</SectionTitle>
          <BulletList items={vehicle.equipment} />
        </div>

        {whyBuyItems.length > 0 && <div className="ocPanel ocSalesPanel">
          <SectionTitle icon="✓">Proč koupit tento vůz</SectionTitle>
          <BulletList items={whyBuyItems} check />
        </div>}
      </section>

      <section className="ocBenefitStrip">
        {vehicle.verifiedCebia && <div>
          <span>CEBIA</span>
          <strong>Prověřeno CEBIA</strong>
          <p>Historie vozu v podkladech</p>
        </div>}
        <div>
          <span>↔</span>
          <strong>Výkup vozů</strong>
          <p>Rychle a férově</p>
        </div>
        <div>
          <span>✓</span>
          <strong>Férový přístup</strong>
          <p>Jednáme na rovinu</p>
        </div>
      </section>

      <footer className="ocFooter">
        <div className="ocFooterBrand">
          <strong><span>O</span>PPORTUNITY</strong>
          <p>AUTORIZOVANÝ PRODEJ OJETÝCH VOZŮ</p>
        </div>
        <div className="ocFooterAddress">
          <strong>{companyProfile.company}</strong>
          <p>{vehicle.contact?.address || companyProfile.address}</p>
        </div>
        <div className="ocFooterContact">
          <strong>{salesperson.phone || "+420 777 123 456"}</strong>
          <p>{companyProfile.website}</p>
        </div>
      </footer>
    </article>
  );
}
