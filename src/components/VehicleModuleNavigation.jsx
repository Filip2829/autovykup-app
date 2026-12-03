import "./VehicleDetail.css";

const sections = [
  ["customer", "Zákazník"],
  ["notes", "Poznámky"],
  ["checklist", "Dokumenty a CEBIA"],
  ["photos", "Fotografie"],
  ["technical", "Technické parametry"],
  ["equipment", "Výbava"],
  ["damage", "Poškození a závady"],
  ["valuation", "Nacenění"],
  ["valuationSummary", "Souhrn"],
  ["aiAssistant", "AI asistent"],
];

const stockSections = [
  ["interestedCustomers", "Možní zájemci"],
  ["postPurchaseCosts", "Náklady po výkupu"],
  ["advertising", "Inzerce"],
];

export default function VehicleModuleNavigation({ isStockDetail }) {
  const links = isStockDetail ? [...sections, ...stockSections] : sections;

  return (
    <nav className="vehicleDetailNavigation" aria-label="Sekce karty vozu">
      {links.map(([key, title]) => (
        <a key={key} href={`#vehicle-${key}`} onClick={event => {
          const section = document.getElementById(`vehicle-${key}`);
          if (!section) return;
          event.preventDefault();
          section.focus({ preventScroll: true });
          section.scrollIntoView({
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
          });
        }}>{title}</a>
      ))}
    </nav>
  );
}
