import { managerPriceRanges } from '../../supabase/functions/_shared/managerValuationReply.js';
import { formatVehiclePriceRange } from '../utils/vehiclePriceRange.js';

export default function ManagerValuationResult({ submission }) {
  const { prices = {}, note, submittedAt } = submission;
  return <>
    <time dateTime={submittedAt}>{new Date(submittedAt).toLocaleString('cs-CZ', { timeZone: 'Europe/Prague' })}</time>
    <dl className="shareManagerResult">
      {managerPriceRanges.map(({ label, min, max }) => {
        const from = prices[min];
        const to = prices[max];
        const amount = from == null && to != null
          ? `do ${formatVehiclePriceRange(to)}`
          : formatVehiclePriceRange(from, to, 'Neuvedeno');
        return <div key={min}><dt>{label}</dt><dd>{amount}</dd></div>;
      })}
    </dl>
    {note && <p className="offerMessage">{note}</p>}
  </>;
}
