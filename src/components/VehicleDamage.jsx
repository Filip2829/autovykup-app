import { useState } from "react";
import DamagePhotoGallery from "./DamagePhotoGallery.jsx";
import TechnicalProblemResults from "./TechnicalProblemResults.jsx";
import { damageNoteFields, readDamageNotes, TECHNICAL_PROBLEM_LIMIT } from "../mobileInspection/inspectionModel.js";

const photoFormats = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

export default function VehicleDamage({ selectedCar, saveDamageNotes, addDamagePhotos }) {
  const report = selectedCar.damageReport || {};
  const technicalProblem = selectedCar.technicalParams?.mobileInspection?.technicalProblem;
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const currentNotes = readDamageNotes(report, selectedCar.technicalParams);
  const notes = [...new Set(Object.values(currentNotes)
    .flatMap(value => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)))];
  const description = notes.map((line, index) =>
    index < notes.length - 1 && !/[.!?;:]$/.test(line) ? line + "." : line
  ).join(" ");
  const noteChanged = draft && damageNoteFields.some(([key]) => draft.values[key].trim() !== draft.original[key]);

  function editNotes() {
    setSaveError("");
    setDraft({ values: currentNotes, original: currentNotes });
  }

  function setNoteValue(key, value) {
    setDraft(current => ({ ...current, values: { ...current.values, [key]: value } }));
  }

  async function saveNote(event) {
    event.preventDefault();
    if (!noteChanged || saving || uploading) return;
    setSaving(true);
    setSaveError("");
    try {
      await saveDamageNotes(draft.values, draft.original);
      setDraft(null);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Poznámky se nepodařilo uložit.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadPhotos(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length || uploading || saving) return;
    setUploading(true);
    setUploadError("");
    try {
      await addDamagePhotos(files);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Fotografie poškození se nepodařilo nahrát.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="card decision">
      <h2>Poškození</h2>
      <p className="vehicleDamageDescription">{description || "Popis poškození zatím chybí."}</p>
      {draft === null ? (
        <button type="button" className="primary outline" onClick={editNotes}>
          {notes.length ? "Upravit poznámky k poškození" : "Přidat poznámku k poškození"}
        </button>
      ) : (
        <form className="vehicleDamageEditor" onSubmit={saveNote}>
          <div className="formGrid">
            {damageNoteFields.filter(([key]) => key === "note" || draft.original[key]).map(([key, label]) => (
              <div key={key} className="vehicleDamageNoteField">
                <label htmlFor={`vehicle-damage-${key}`}>{label}</label>
                <textarea id={`vehicle-damage-${key}`} rows={3} value={draft.values[key]} disabled={saving}
                  maxLength={key === "technicalProblem" ? TECHNICAL_PROBLEM_LIMIT : undefined}
                  onChange={event => setNoteValue(key, event.target.value)} />
                <button type="button" className="back" aria-label={`Vymazat poznámku – ${label}`}
                  disabled={saving || !draft.values[key]} onClick={() => setNoteValue(key, "")}>Vymazat text</button>
              </div>
            ))}
          </div>
          {saveError && <p className="badText" role="alert">{saveError}</p>}
          <div className="vehicleDamageActions">
            <button type="submit" className="primary" disabled={saving || uploading || !noteChanged}>
              {saving ? "Ukládám…" : "Uložit změny"}
            </button>
            <button type="button" className="back" disabled={saving} onClick={() => setDraft(null)}>Zrušit</button>
          </div>
        </form>
      )}
      <DamagePhotoGallery photos={report.inspectionPhotos} gallery={selectedCar.photos} vehicleId={selectedCar.id} />
      {addDamagePhotos && (
        <div className="vehicleDamageActions">
          <label className="uploadBox">
            Nahrát fotografie poškození
            <input type="file" aria-label="Nahrát fotografie poškození" accept={photoFormats} multiple
              disabled={uploading || saving} onChange={uploadPhotos} />
          </label>
          <label className="uploadBox">
            Vyfotit poškození
            <input type="file" aria-label="Vyfotit poškození" accept="image/*" capture="environment"
              disabled={uploading || saving} onChange={uploadPhotos} />
          </label>
        </div>
      )}
      {uploading && <p role="status">Nahrávám fotografie poškození…</p>}
      {uploadError && <p className="badText" role="alert">{uploadError}</p>}
      {technicalProblem?.analysis && <>
        <h3>AI analýza technické závady</h3>
        <TechnicalProblemResults analysis={technicalProblem.analysis} />
      </>}
    </div>
  );
}
