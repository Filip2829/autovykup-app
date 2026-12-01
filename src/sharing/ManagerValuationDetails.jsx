import { formatVehiclePriceRange } from '../utils/vehiclePriceRange.js';

export default function ManagerValuationDetails({ valuation }) {
  if (!valuation) return null;

  return <>
    <section className="offerCard">
      <h2>Parametry nacenění vozu</h2>
      <dl className="offerFacts">
        <div>
          <dt>Datum nacenění</dt>
          <dd>{valuation.date ? new Date(`${valuation.date}T12:00:00`).toLocaleDateString('cs-CZ') : 'Neuvedeno'}</dd>
        </div>
        {valuation.prices.map(({ label, min, max }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{formatVehiclePriceRange(min, max, 'Neuvedeno')}</dd>
          </div>
        ))}
      </dl>
    </section>
    <section className="offerCard">
      <h2>Poznámky k poškození</h2>
      {valuation.damage.length ? (
        <dl className="offerFacts">
          {valuation.damage.map(({ label, text }) => (
            <div key={label}><dt>{label}</dt><dd className="offerMessage">{text}</dd></div>
          ))}
        </dl>
      ) : <p>Bez zaznamenaných poznámek k poškození.</p>}
    </section>
  </>;
}
