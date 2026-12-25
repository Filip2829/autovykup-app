// The PDF filename is the publisher's stable revision identifier. Keep it unchanged
// when retrying the same report; change it for a genuinely revised PDF.
export function auctionNoticeKey(entry) {
  return JSON.stringify(["auction", entry.id, entry.submittedAt, entry.pdfName, entry.totalCostCzk]);
}

export function auctionNoticeFromReport(row) {
  return {
    kind: "auction",
    id: row.listing_id,
    vehicleName: row.title,
    submittedAt: row.verified_on,
    pdfName: row.pdf_name,
    totalCostCzk: String(Number(row.total_cost_czk)),
  };
}

export function reconcileAuctionNotices(entries, previous = {}) {
  const keys = new Set(entries.map(auctionNoticeKey));
  const known = new Set(Array.isArray(previous.auctionKnown) ? previous.auctionKnown : []);
  const received = previous.auctionInitialized
    ? entries.filter(entry => !known.has(auctionNoticeKey(entry)))
    : [];
  return {
    received,
    state: {
      auctionKnown: [...keys],
      // A report first seen while the app was closed remains unread. Unlike
      // valuation bootstrapping, the first load never marks reports read.
      auctionRead: (Array.isArray(previous.auctionRead) ? previous.auctionRead : []).filter(key => keys.has(key)),
      auctionInitialized: true,
    },
  };
}

export function markAuctionNoticesRead(previous, entries) {
  return {
    ...previous,
    auctionRead: [...new Set([...entries.map(auctionNoticeKey), ...(Array.isArray(previous.auctionRead) ? previous.auctionRead : [])])],
  };
}
