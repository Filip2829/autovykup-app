import { useState } from "react";
import DamagePhotoGallery from "./DamagePhotoGallery.jsx";
import TechnicalProblemResults from "./TechnicalProblemResults.jsx";

export default function VehicleDamage({ selectedCar, updateCar }) {
  const report = selectedCar.damageReport || {};
  const technicalProblem = selectedCar.technicalParams?.mobileInspection?.technicalProblem;
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const notes = [...new Set([
    report.note,
    report.overallCondition,
    report.exterior,
    report.interior,
    report.technical,
    report.tiresBrakes,
    report.glassLights,
    report.otherDamage,
    technicalProblem?.note,
  ].flatMap(value => typeof value === "string" ? value.split(/\r?\n/).map(line => line.trim()).filter(Boolean) : []))];
  const description = notes.map((line, index) =>
    index < notes.length - 1 && !/[.!?;:]$/.test(line) ? line + "." : line
  ).join(" ");

  async function saveNote(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const saved = await updateCar({
        ...selectedCar,
        damageReport: { ...report, note: draft.trim() },
      });
      if (saved) setDraft(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card decision">
      <h2>Poškození</h2>
      {draft === null ? (
        <>
          <p className="vehicleDamageDescription">{description || "Popis poškození zatím chybí."}</p>
          <button type="button" className="primary outline" onClick={() => setDraft(report.note || "")}>
            {report.note ? "Upravit poznámku k poškození" : "Doplnit poznámku k poškození"}
          </button>
        </>
      ) : (
        <form onSubmit={saveNote}>
          <label htmlFor="vehicle-damage-note">Poznámka k poškození</label>
          <textarea id="vehicle-damage-note" value={draft} disabled={saving}
            onChange={event => setDraft(event.target.value)} />
          <button type="submit" className="primary" disabled={saving}>Uložit</button>
          <button type="button" className="back" disabled={saving} onClick={() => setDraft(null)}>Zrušit</button>
        </form>
      )}
      <DamagePhotoGallery photos={report.inspectionPhotos} gallery={selectedCar.photos} vehicleId={selectedCar.id} />
      {technicalProblem?.analysis && <>
        <h3>AI analýza technické závady</h3>
        <TechnicalProblemResults analysis={technicalProblem.analysis} />
      </>}
    </div>
  );
}
