import { priceLabel } from './onlineValuation.js';

export const managerValuationRecipient = 'filip.kralik@opportunity.cz';
export const managerPriceRanges = [
  { label: 'Výkupní cena', min: 'buyMin', max: 'buyMax' },
  { label: 'Prodejní cena', min: 'saleMin', max: 'saleMax' },
];

export function readManagerPrices(input, required = false) {
  const prices = {};
  for (const { min, max, label } of managerPriceRanges) {
    for (const key of [min, max]) {
      const raw = input?.[key];
      const digits = typeof raw === 'string' || typeof raw === 'number' ? String(raw).replace(/\s+/gu, '') : '';
      if ((raw != null && typeof raw !== 'string' && typeof raw !== 'number')
        || (digits && (!/^\d+$/.test(digits) || !Number.isSafeInteger(Number(digits))))) {
        return { error: `${label}: zadejte celou nezápornou částku v Kč.` };
      }
      prices[key] = digits ? Number(digits) : null;
    }
    if (required && (prices[min] === null || prices[max] === null)) {
      return { error: `${label}: vyplňte cenu od i do.` };
    }
    if (prices[min] !== null && prices[max] !== null && prices[max] < prices[min]) {
      return { error: `${label}: cena do musí být stejná nebo vyšší než cena od.` };
    }
  }
  return { prices };
}

export function managerValuationEmail(vehicle, prices, note, token) {
  const name = String(vehicle.name || 'Vozidlo').replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
  return {
    to: [managerValuationRecipient],
    subject: `Nacenění manažera – ${name}`,
    text: [
      `Vozidlo: ${name}`,
      vehicle.vin && `VIN: ${vehicle.vin}`,
      vehicle.spz && `SPZ: ${vehicle.spz}`,
      ...managerPriceRanges.map(({ label, min, max }) => `${label}: ${priceLabel(prices[min], prices[max])}`),
      `\nVyplněný formulář:\nhttps://autovykup-app.vercel.app/nabidka-vozu#${token}`,
      note && `\nPoznámka manažera:\n${note}`,
    ].filter(Boolean).join('\n'),
  };
}
