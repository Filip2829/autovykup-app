import { useEffect, useRef, useState } from "react";
import { Download, ExternalLink, FileText } from "lucide-react";
import { supabase } from "../../supabase.js";
import "./auto1RadarReports.css";

const decisions = {
  undecided: "Nerozhodnuto",
  suitable: "Vhodné k výkupu",
  watchlist: "Sledovat",
  rejected: "Nevhodné",
};
const columnList = "listing_id,title,vin,verified_on,total_cost_czk,pdf_name,decision";
const money = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK", maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "long", timeZone: "UTC" });

function downloadPdf(contents, filename) {
  const url = URL.createObjectURL(new Blob([contents], { type: "application/pdf" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function Auto1ReportCard({ report, onDecision }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function downloadReport() {
    setBusy(true);
    setError("");
    try {
      const { data, error: requestError } = await supabase.from("auto1_radar_reports")
        .select("pdf_base64,pdf_name").eq("listing_id", report.listing_id).single();
      if (requestError || !data?.pdf_base64) throw new Error("PDF se nepodařilo načíst.");
      const bytes = Uint8Array.from(atob(data.pdf_base64), character => character.charCodeAt(0));
      downloadPdf(bytes, data.pdf_name);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function changeDecision(value) {
    setBusy(true);
    setError("");
    try {
      const { data, error: requestError } = await supabase.from("auto1_radar_reports")
        .update({ decision: value }).eq("listing_id", report.listing_id).select(columnList).single();
      if (requestError) throw requestError;
      onDecision(data);
    } catch {
      setError("Rozhodnutí se nepodařilo uložit.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="auto1ReportCard" id={`auto1-report-${report.listing_id}`} tabIndex={-1}>
      <div className="auto1ReportDetails">
        <h4>{report.title}</h4>
        <p>AUTO1 {report.listing_id} · VIN {report.vin}</p>
        <p>Ověřeno {date.format(new Date(report.verified_on))}</p>
        <a href={`https://www.auto1.com/cs/app/merchant/car/${report.listing_id}`} target="_blank" rel="noreferrer">Otevřít nabídku <ExternalLink size={14} /></a>
      </div>
      <dl className="auto1ReportCosts">
        <div><dt>Náklady včetně rezervy</dt><dd>{money.format(report.total_cost_czk)}</dd></div>
        <div><dt>Náklady + 40 000 Kč</dt><dd>{money.format(Number(report.total_cost_czk) + 40000)}</dd></div>
      </dl>
      <label className="auto1ReportDecision">
        Rozhodnutí
        <select aria-label="Rozhodnutí" value={report.decision} disabled={busy} onChange={(event) => changeDecision(event.target.value)}>
          {Object.entries(decisions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <div className="auto1ReportActions">
        <button className="back" type="button" disabled={busy} onClick={downloadReport}><Download size={16} /> Stáhnout PDF</button>
      </div>
      {error && <p className="auto1ReportFeedback" role="alert">{error}</p>}
    </article>
  );
}

export default function Auto1RadarReports({ reportFocus = null }) {
  const [reports, setReports] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const lastFocus = useRef(null);

  useEffect(() => {
    let active = true;
    supabase.from("auto1_radar_reports").select(columnList).order("verified_on", { ascending: false }).order("listing_id")
      .then(({ data, error: requestError }) => {
        if (!active) return;
        if (requestError) setError("Reporty AUTO1 se nepodařilo načíst.");
        else { setReports(data ?? []); setError(""); }
        setLoading(false);
      });
    return () => { active = false; };
  }, [reportFocus]);

  useEffect(() => {
    if (!reportFocus || lastFocus.current === reportFocus) return;
    const card = document.getElementById(`auto1-report-${reportFocus.listingId}`);
    if (!card) return;
    lastFocus.current = reportFocus;
    card.scrollIntoView({ block: "start" });
    card.focus({ preventScroll: true });
  }, [reportFocus, reports]);
  return (
    <section className="auto1RadarReports" aria-label="Reporty AUTO1">
      <h3><FileText size={20} /> Reporty AUTO1</h3>
      {error && <p role="alert">{error}</p>}
      {!reports.length && !error && <p className="auctionRadarEmpty">{loading ? "Načítám reporty AUTO1…" : "Zatím žádné ověřené reporty AUTO1. Nové nabídky se objeví po uložení reportu."}</p>}
      {reports.map(report => <Auto1ReportCard key={report.listing_id} report={report}
        onDecision={updated => setReports(current => current.map(item => item.listing_id === updated.listing_id ? updated : item))} />)}
    </section>
  );
}
