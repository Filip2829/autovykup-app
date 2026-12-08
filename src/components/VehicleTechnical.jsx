import { useState } from "react";
import { validateVehicleTechnicalIdentity } from "../utils/vehicleTechnicalValidation.js";

export default function VehicleTechnical({
  selectedCar,
  updateCar,
  analyzeVehicleTechnicalData,
  technicalAiLoading,
  moduleContentRef,
}) {
  const [edits, setEdits] = useState({});
  const technicalParams = { ...selectedCar?.technicalParams, ...edits };
  const [validationError, setValidationError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  function updateTechnicalParam(key, value) {
    setEdits((current) => ({
      ...current,
      [key]: value,
      ...(key === "equipmentLevel"
        ? {
            equipmentLevelSource: "manual",
            equipmentLevelVerified: false,
            equipmentLevelConfidence: null,
            equipmentLevelReferences: [],
          }
        : {}),
    }));
    setValidationError("");
    setSuccessMessage("");
  }

  function getTechnicalParam(key) {
    return technicalParams?.[key] || "";
  }

  async function saveTechnicalParams() {
    if (!selectedCar || isSaving) return;

    const validation = validateVehicleTechnicalIdentity(technicalParams);
    if (!validation.valid) {
      setValidationError(validation.error);
      setSuccessMessage("");
      return;
    }

    setIsSaving(true);
    setValidationError("");
    setSuccessMessage("");

    try {
      const saved = await updateCar({
        ...selectedCar,
        technicalParams: validation.normalized,
      });

      if (saved === false) {
        setValidationError("Technické údaje se nepodařilo uložit.");
        return;
      }

      setEdits(current => Object.fromEntries(
        Object.entries(current).filter(([key, value]) => value !== edits[key])
      ));
      setSuccessMessage("Technické údaje byly uloženy.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="card decision" ref={moduleContentRef}>
      <h2>Technické parametry vozidla</h2>

      <button
        className="primary"
        onClick={analyzeVehicleTechnicalData}
        disabled={technicalAiLoading}
      >
        {technicalAiLoading
          ? "Doplňuji technická data..."
          : "Automaticky doplnit technická data"}
      </button>

      <h3>Identifikace</h3>
      <div className="formGrid">
        <div>
          <p className="label">Značka</p>
          <input
            required
            placeholder="Značka"
            value={getTechnicalParam("brand")}
            aria-invalid={Boolean(
              validationError && !getTechnicalParam("brand").trim()
            )}
            onChange={(event) =>
              updateTechnicalParam("brand", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Model</p>
          <input
            required
            placeholder="Model"
            value={getTechnicalParam("model")}
            aria-invalid={Boolean(
              validationError && !getTechnicalParam("model").trim()
            )}
            onChange={(event) =>
              updateTechnicalParam("model", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Verze / výbavový stupeň</p>
          <input
            placeholder="Verze / výbavový stupeň"
            value={getTechnicalParam("version")}
            onChange={(event) =>
              updateTechnicalParam("version", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Název výbavy</p>
          <input
            placeholder="Např. Ambition, Style, Intens"
            value={getTechnicalParam("equipmentLevel")}
            onChange={(event) =>
              updateTechnicalParam("equipmentLevel", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Kategorie / typ vozu</p>
          <input
            placeholder="Kategorie / typ vozu, např. SUV, kombi, hatchback"
            value={getTechnicalParam("bodyType")}
            onChange={(event) =>
              updateTechnicalParam("bodyType", event.target.value)
            }
          />
        </div>
      </div>

      <h3>Motor a pohon</h3>
      <div className="formGrid">
        <div>
          <p className="label">Palivo</p>
          <input
            placeholder="Palivo"
            value={getTechnicalParam("fuel")}
            onChange={(event) =>
              updateTechnicalParam("fuel", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Objem motoru</p>
          <input
            placeholder="Objem motoru"
            value={getTechnicalParam("engine")}
            onChange={(event) =>
              updateTechnicalParam("engine", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Výkon kW</p>
          <input
            placeholder="Výkon kW"
            value={getTechnicalParam("powerKw")}
            onChange={(event) =>
              updateTechnicalParam("powerKw", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Převodovka</p>
          <input
            placeholder="Převodovka"
            value={getTechnicalParam("transmission")}
            onChange={(event) =>
              updateTechnicalParam("transmission", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Pohon</p>
          <input
            placeholder="Pohon, např. přední, 4x4"
            value={getTechnicalParam("drive")}
            onChange={(event) =>
              updateTechnicalParam("drive", event.target.value)
            }
          />
        </div>
      </div>

      <h3>Karoserie</h3>
      <div className="formGrid">
        <div>
          <p className="label">Počet dveří</p>
          <input
            placeholder="Počet dveří"
            value={getTechnicalParam("doors")}
            onChange={(event) =>
              updateTechnicalParam("doors", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Počet sedadel</p>
          <input
            placeholder="Počet míst / sedadel"
            value={getTechnicalParam("seats")}
            onChange={(event) =>
              updateTechnicalParam("seats", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Barva</p>
          <input
            placeholder="Barva"
            value={getTechnicalParam("color")}
            onChange={(event) =>
              updateTechnicalParam("color", event.target.value)
            }
          />
        </div>
      </div>

      <h3>Registrace a nájezd</h3>
      <div className="formGrid">
        <div>
          <p className="label">První registrace</p>
          <input
            placeholder="První registrace"
            value={getTechnicalParam("firstRegistration")}
            onChange={(event) =>
              updateTechnicalParam("firstRegistration", event.target.value)
            }
          />
        </div>

        <label>
          <span className="label">Země první registrace</span>
          <input
            placeholder="Např. Česko, Německo"
            value={getTechnicalParam("firstRegistrationCountry")}
            onChange={(event) =>
              updateTechnicalParam("firstRegistrationCountry", event.target.value)
            }
          />
        </label>

        <div>
          <p className="label">První registrace v ČR</p>
          <input
            type="date"
            value={getTechnicalParam("registrationInCzechia")}
            onChange={(event) =>
              updateTechnicalParam("registrationInCzechia", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Rok výroby</p>
          <input
            placeholder="Rok výroby"
            value={getTechnicalParam("productionYear")}
            onChange={(event) =>
              updateTechnicalParam("productionYear", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Platnost STK / STK do</p>
          <input
            type="date"
            placeholder="STK do"
            value={getTechnicalParam("stkValidUntil")}
            onChange={(event) =>
              updateTechnicalParam("stkValidUntil", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Počet vlastníků</p>
          <input
            type="number"
            min="0"
            placeholder="Počet vlastníků"
            value={getTechnicalParam("ownersCount")}
            onChange={(event) =>
              updateTechnicalParam("ownersCount", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Počet provozovatelů</p>
          <input
            type="number"
            min="0"
            placeholder="Počet provozovatelů"
            value={getTechnicalParam("operatorsCount")}
            onChange={(event) =>
              updateTechnicalParam("operatorsCount", event.target.value)
            }
          />
        </div>

        <div>
          <p className="label">Status v registru</p>
          <input
            placeholder="Status v registru"
            value={getTechnicalParam("vehicleStatus")}
            onChange={(event) =>
              updateTechnicalParam("vehicleStatus", event.target.value)
            }
          />
        </div>
      </div>

      {validationError && <p className="badText">{validationError}</p>}
      {successMessage && <p className="okText">{successMessage}</p>}

      <button
        type="button"
        className="success"
        onClick={saveTechnicalParams}
        disabled={isSaving}
      >
        {isSaving ? "Ukládám…" : "Uložit technické údaje"}
      </button>
    </div>
  );
}
