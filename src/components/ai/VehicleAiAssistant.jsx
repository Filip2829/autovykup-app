import { useMemo } from "react";
import { buildVehicleAiContext } from "../../ai/buildVehicleAiContext.js";
import { evaluateVehicleAiCapabilities } from "../../ai/vehicleAiCapabilities.js";
import useVehicleAiModule from "../../hooks/useVehicleAiModule.js";
import AiModulePanel from "./AiModulePanel.jsx";

export default function VehicleAiAssistant({
  selectedCar,
  documents,
  documentsLoading,
  priceModule,
}) {
  const context = useMemo(
    () => buildVehicleAiContext(selectedCar, { documents, documentsLoading }),
    [selectedCar, documents, documentsLoading]
  );
  const capabilities = useMemo(
    () => evaluateVehicleAiCapabilities(context, priceModule),
    [context, priceModule]
  );
  const aiState = useVehicleAiModule();

  return (
    <div className="card decision vehicleAiAssistant">
      <AiModulePanel
        moduleDefinition={priceModule}
        context={context}
        capabilities={capabilities}
        aiState={aiState}
      />
    </div>
  );
}
