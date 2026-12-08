import { useState } from "react";
import {
  buildVehiclePriceRangePayload,
  readPriceRange,
  validateVehiclePriceRanges,
  vehiclePriceRangeFields,
} from "../utils/vehiclePriceRange.js";

function getPricingForm(car) {
  const priceValues = Object.fromEntries(
    vehiclePriceRangeFields.flatMap((field) => {
      const range = readPriceRange(car, field);
      return [
        [field.key, range.min ?? ""],
        [field.maxKey, range.max ?? ""],
      ];
    })
  );
  return {
    valuationDate: car?.valuationDate ?? car?.valuation_date ?? "",
    valuationNotes: car?.valuation_notes ?? "",
    ...priceValues,
  };
}

export default function VehiclePricing({
  selectedCar,
  setSelectedCar,
  setCars,
  supabase,
  prepareCar,
  currentUsername,
  moduleContentRef,
  onSaved,
  validateBeforeSave,
}) {
  const [edits, setEdits] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const savedForm = getPricingForm(selectedCar);
  const form = { ...savedForm, ...edits };
  const notesChanged = form.valuationNotes !== savedForm.valuationNotes;
  const pricesChanged = Object.keys(edits).some(
    (key) => key !== "valuationNotes" && form[key] !== savedForm[key]
  );
  const hasUnsavedChanges = notesChanged || pricesChanged;

  function updatePricingField(key, value) {
    setEdits((currentForm) => ({
      ...currentForm,
      [key]: value,
    }));
    setSuccessMessage("");
    setErrorMessage("");
  }

  async function savePricing() {
    if (!selectedCar || isSaving || !hasUnsavedChanges) return;
    if (pricesChanged && validateBeforeSave && !validateBeforeSave(selectedCar)) return;

    const validationError = pricesChanged ? validateVehiclePriceRanges(form) : "";
    if (validationError) {
      setErrorMessage(validationError);
      setSuccessMessage("");
      return;
    }

    setIsSaving(true);
    setSuccessMessage("");
    setErrorMessage("");

    const pricingPayload = {
      ...(pricesChanged && {
        valuation_date: form.valuationDate || null,
        ...buildVehiclePriceRangePayload(form),
      }),
      ...(notesChanged && { valuation_notes: form.valuationNotes.trim() || null }),
      updated_by: currentUsername,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from("cars")
      .update(pricingPayload)
      .eq("id", selectedCar.id)
      .select()
      .single();

    setIsSaving(false);

    if (error) {
      console.error(error);
      setErrorMessage(`Nacenění se nepodařilo uložit: ${error.message}`);
      return;
    }

    const savedCar = prepareCar(data);
    setSelectedCar((currentCar) => currentCar?.id === savedCar.id ? savedCar : currentCar);
    setCars((currentCars) =>
      currentCars.map((car) =>
        car.id === savedCar.id ? { ...car, ...savedCar } : car
      )
    );
    setEdits({});
    setSuccessMessage("Nacenění uloženo.");

    try {
      if (pricesChanged) await onSaved?.(selectedCar, savedCar);
    } catch (syncError) {
      console.error("Automatická aktualizace shod vozidla selhala:", syncError);
    }
  }

  return (
    <div className="card decision" ref={moduleContentRef}>
      <h2>Nacenění vozu</h2>

      <div className="formGrid">
        <div>
          <p className="label">Datum nacenění</p>
          <input
            type="date"
            disabled={isSaving}
            value={form.valuationDate || ""}
            onChange={(event) =>
              updatePricingField("valuationDate", event.target.value)
            }
            style={{ width: "100%" }}
          />
        </div>

        {vehiclePriceRangeFields.map((field) => (
          <div key={field.key}>
            <p className="label">{field.label}</p>
            <div className="priceRangeInputs">
              <label>
                <span>Od</span>
                <input
                  type="text"
                  disabled={isSaving}
                  inputMode="numeric"
                  pattern="[0-9\s]*"
                  placeholder="Jedna cena nebo od"
                  value={form[field.key] ?? ""}
                  onChange={(event) =>
                    updatePricingField(field.key, event.target.value)
                  }
                />
              </label>
              <span className="priceRangeSeparator">–</span>
              <label>
                <span>Do <small>(volitelné)</small></span>
                <input
                  type="text"
                  disabled={isSaving}
                  inputMode="numeric"
                  pattern="[0-9\s]*"
                  placeholder="Horní hranice"
                  value={form[field.maxKey] ?? ""}
                  onChange={(event) =>
                    updatePricingField(field.maxKey, event.target.value)
                  }
                />
              </label>
              <span className="priceRangeCurrency">Kč</span>
            </div>
          </div>
        ))}
      </div>

      <label className="pricingNotesField">
        <span className="label">Poznámky k nacenění</span>
        <textarea
          rows={3}
          value={form.valuationNotes}
          disabled={isSaving}
          onChange={(event) => updatePricingField("valuationNotes", event.target.value)}
        />
      </label>

      {hasUnsavedChanges && (
        <p className="badText">Máte neuložené změny v nacenění.</p>
      )}
      {successMessage && <p className="okText">{successMessage}</p>}
      {errorMessage && <p className="badText">{errorMessage}</p>}

      <button type="button" className="success" onClick={savePricing} disabled={isSaving || !hasUnsavedChanges}>
        {isSaving ? "Ukládám…" : "Uložit nacenění"}
      </button>
    </div>
  );
}
