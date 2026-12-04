import { useEffect, useState } from "react";
import { Download, ExternalLink, FileText, Mail } from "lucide-react";
import { buildAuctionReportEml } from "../../auctionRadar/auctionReportMail.js";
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

function download(contents, type, filename) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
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
  const [composing, setComposing] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function prepareFile(emailDraft) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { data, error: requestError } = await supabase.from("auto1_radar_reports")
        .select("pdf_base64,pdf_name").eq("listing_id", report.listing_id).single();
      if (requestError || !data?.pdf_base64) throw new Error("PDF se nepodařilo načíst.");
      if (emailDraft) {
        const contents = buildAuctionReportEml({
          listingId: report.listing_id,
          recipient,
          pdfBase64: data.pdf_base64,
          filename: data.pdf_name,
        });
        download(contents, "message/rfc822", `AUTO1-${report.listing_id}.eml`);
        setMessage("Otevřete stažený e-mail v poštovní aplikaci a odešlete jej. PDF už je přiložené.");
        setComposing(false);
      } else {
        const bytes = Uint8Array.from(atob(data.pdf_base64), character => character.charCodeAt(0));
        download(bytes, "application/pdf", data.pdf_name);
      }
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
    <article className="auto1ReportCard">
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
        <button className="back" type="button" disabled={busy} onClick={() => prepareFile(false)}><Download size={16} /> Stáhnout PDF</button>
        <button className="primary" type="button" disabled={busy} onClick={() => setComposing(value => !value)}><Mail size={16} /> Připravit e-mail manažerovi</button>
      </div>
      {composing && <form className="auto1ReportEmail" onSubmit={(event) => { event.preventDefault(); prepareFile(true); }}>
        <label>E-mail manažera<input type="email" required maxLength={254} value={recipient} onChange={(event) => setRecipient(event.target.value)} /></label>
        <button className="back" type="submit" disabled={busy}>Stáhnout e-mail s PDF</button>
      </form>}
      {message && <p className="auto1ReportFeedback" role="status">{message}</p>}
      {error && <p className="auto1ReportFeedback" role="alert">{error}</p>}
    </article>
  );
}

export default function Auto1RadarReports() {
  const [reports, setReports] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    supabase.from("auto1_radar_reports").select(columnList).order("verified_on", { ascending: false }).order("listing_id")
      .then(({ data, error: requestError }) => {
        if (!active) return;
        if (requestError) setError("Reporty AUTO1 se nepodařilo načíst.");
        else setReports(data ?? []);
      });
    return () => { active = false; };
  }, []);

  if (!reports.length && !error) return null;
  return (
    <section className="auto1RadarReports" aria-label="Reporty AUTO1">
      <h3><FileText size={20} /> Reporty AUTO1</h3>
      {error && <p role="alert">{error}</p>}
      {reports.map(report => <Auto1ReportCard key={report.listing_id} report={report}
        onDecision={updated => setReports(current => current.map(item => item.listing_id === updated.listing_id ? updated : item))} />)}
    </section>
  );
}
