const printStyles = `
  @page { size: A4 portrait; margin: 6mm; }

  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: white; }

  .ocPrintSheet {
    position: relative;
    width: 198mm;
    height: 283mm;
    margin-inline: auto;
    overflow: hidden;
    break-inside: avoid;
  }

  .ocPrintSheet > .opportunityClassicCard {
    position: absolute;
    top: 0;
    left: 50%;
    width: 900px;
    min-height: 1273px;
    aspect-ratio: auto;
    grid-template-rows: 96px minmax(175px, auto) auto auto minmax(210px, 1fr) auto 91px;
    transform: translateX(-50%) scale(var(--oc-print-scale, .83));
    transform-origin: top center;
    box-shadow: none;
    overflow: visible;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }

  .ocPrintSheet .ocInfoPanel,
  .ocPrintSheet .ocPanel,
  .ocPrintSheet .ocBulletList,
  .ocPrintSheet .ocCheckList {
    overflow: visible;
  }
`;

const fitScript = `
  const sheet = document.querySelector('.ocPrintSheet');
  const card = sheet.firstElementChild;
  function fit() {
    const scale = Math.min((sheet.clientWidth - 1) / card.offsetWidth,
      (sheet.clientHeight - 2) / card.scrollHeight);
    card.style.setProperty('--oc-print-scale', scale);
  }
  fit();
  document.fonts?.ready.then(fit);
  window.addEventListener('beforeprint', fit);
`;

export function buildMarketingCardDocument(cardMarkup, cardStyles) {
  return `<!doctype html>
<html lang="cs">
<head>
  <meta charset="utf-8">
  <title>A4 karta vozu</title>
  <style>${cardStyles}\n${printStyles}</style>
</head>
<body>
  <div class="ocPrintSheet">${cardMarkup}</div>
  <script>${fitScript}</script>
</body>
</html>`;
}
