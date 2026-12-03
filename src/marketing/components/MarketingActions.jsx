import { useEffect, useRef } from "react";
import cardStyles from "../templates/opportunity-classic/OpportunityClassic.css?inline";
import { buildMarketingCardDocument } from "./marketingCardDocument.js";

function getSafeFileName(value) {
  return String(value || "a4-karta-vozu")
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

export default function MarketingActions({ cardRef, fileName }) {
  const activePrint = useRef(null);
  useEffect(() => () => activePrint.current?.remove(), []);

  function printCard() {
    if (!cardRef.current) return;

    activePrint.current?.remove();
    const frame = document.createElement("iframe");
    frame.title = "Tisk karty vozu";
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;left:-10000px;top:0;width:920px;height:1280px;border:0";
    frame.addEventListener("load", async () => {
      const printWindow = frame.contentWindow;
      if (!printWindow) return;
      await frame.contentDocument?.fonts?.ready;
      if (activePrint.current !== frame) return;
      printWindow.addEventListener("afterprint", () => {
        frame.remove();
        if (activePrint.current === frame) activePrint.current = null;
      }, { once: true });
      printWindow.focus();
      printWindow.print();
    }, { once: true });
    frame.srcdoc = buildMarketingCardDocument(cardRef.current.outerHTML, cardStyles);
    activePrint.current = frame;
    document.body.append(frame);
  }

  function downloadCard() {
    if (!cardRef.current) return;

    const html = buildMarketingCardDocument(cardRef.current.outerHTML, cardStyles);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${getSafeFileName(fileName)}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="marketingActions">
      <button className="primary" type="button" onClick={printCard}>
        Tisk karty
      </button>
      <button className="primary outline" type="button" onClick={downloadCard}>
        Stáhnout kartu
      </button>
    </div>
  );
}
