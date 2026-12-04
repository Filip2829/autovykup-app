export function buildAuctionReportEml({ listingId, recipient, pdfBase64, filename }) {
  const address = recipient.trim();
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(address)) {
    throw new Error("Zadejte platný e-mail manažera.");
  }
  if (!/^[A-Z]{2}\d{5}$/.test(listingId) || !/^[a-z0-9][a-z0-9_.-]*\.pdf$/i.test(filename)
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(pdfBase64) || pdfBase64.length % 4 !== 0) {
    throw new Error("Přílohu PDF se nepodařilo připravit.");
  }

  const boundary = "autovykup-auction-report";
  return [
    "X-Unsent: 1",
    `To: ${address}`,
    `Subject: AUTO1 report ${listingId}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    `Dobrý den, v příloze posílám podklady k nabídce AUTO1 ${listingId} k posouzení.`,
    "",
    `--${boundary}`,
    `Content-Type: application/pdf; name="${filename}"`,
    "Content-Transfer-Encoding: base64",
    `Content-Disposition: attachment; filename="${filename}"`,
    "",
    ...pdfBase64.match(/.{1,76}/g),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}
