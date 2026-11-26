"use client";

import { useState, type FormEvent } from "react";
import { qatarCalendarDay } from "./arrival-review";
import { ShipmentDocumentFields } from "./shipment-documents";
import { EstimatedFundSummary } from "./estimated-fund-summary";
import { readArrivalPlan, ShipmentArrivalFields } from "./shipment-arrival";
import { clearanceImpliesCanReceived, clearanceStates, isDelivered, isDischarged, shipmentCanReceived, shipmentClearance, shipmentModes, shipmentStates, type Shipment } from "./shipments";

type EditProps = {
  shipment: Shipment;
  onSave: (shipment: Shipment) => void;
  onCancel: () => void;
};

export function ShipmentEdit({ shipment, onSave, onCancel }: EditProps) {
  const [state, setState] = useState(shipment.state);
  const [arrivedOn, setArrivedOn] = useState(shipment.arrivedOn ?? "");
  const [dischargedOn, setDischargedOn] = useState(shipment.dischargedOn ?? "");
  const [destinationCountry, setDestinationCountry] = useState(shipment.destinationCountry);
  const [clearance, setClearance] = useState(shipmentClearance(shipment) ?? "pending");
  const [canReceived, setCanReceived] = useState(shipmentCanReceived(shipment));
  const [error, setError] = useState("");
  const [estimateFields, setEstimateFields] = useState({
    cargo: shipment.cargo,
    shipmentMode: shipment.shipmentMode ?? "Container",
    invoiceAmountUsd: String(shipment.invoiceAmountUsd ?? ""),
    cargoQuantity: String(shipment.cargoQuantity ?? ""),
    freightUnits: String(shipment.freightUnits ?? ""),
    twenty: String(shipment.containerCounts?.twenty ?? ""),
    forty: String(shipment.containerCounts?.forty ?? ""),
  });
  const showClearance = Boolean(dischargedOn) && isDischarged(state);
  const savedClearance = showClearance ? (isDelivered(state) ? "cleared" : clearance) : undefined;
  const autoCanReceived = clearanceImpliesCanReceived(savedClearance);
  const { cargo, shipmentMode, invoiceAmountUsd, cargoQuantity, freightUnits, twenty, forty } = estimateFields;
  const estimate = {
    cargo, shipmentMode,
    invoiceAmountUsd: invoiceAmountUsd ? Number(invoiceAmountUsd) : null,
    cargoQuantity: cargoQuantity ? Number(cargoQuantity) : null,
    freightUnits: freightUnits ? Number(freightUnits) : null,
    containerCounts: twenty || forty ? { twenty: Number(twenty), forty: Number(forty) } : null,
  };

  function setEstimateField<Key extends keyof typeof estimateFields>(field: Key, value: (typeof estimateFields)[Key]) {
    setEstimateFields((current) => ({ ...current, [field]: value }));
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "").trim();
    const arrival = readArrivalPlan(form, shipment);
    if (!arrival) {
      setError("Enter the intermediate port name.");
      return;
    }

    const origin = read("origin");
    const destination = read("destination");
    const carrier = read("carrier");
    const draftReference = shipment.draftReference === undefined ? undefined : read("draftReference");
    if (draftReference === "") {
      setError("Enter a draft reference before saving.");
      return;
    }
    if (!draftReference && (!origin || !destination || !carrier)) {
      setError("Enter the ports and carrier.");
      return;
    }

    onSave({
      ...shipment, ...arrival, ...estimate,
      draftReference,
      origin, destination, carrier, destinationCountry, state, arrivedOn, dischargedOn,
      billOfLading: read("billOfLading"), bookingReference: read("bookingReference"),
      brand: read("brand"), model: read("model"),
      clearance: savedClearance,
      originalDocumentsReceived: form.has("originalDocumentsReceived"),
      canReceived: canReceived || autoCanReceived,
    });
  }

  return (
    <form className="arrival-form" onSubmit={save}>
      <ShipmentArrivalFields shipment={{ ...shipment, destinationCountry }} />
      {shipment.draftReference !== undefined && (
        <label>Draft reference<input name="draftReference" defaultValue={shipment.draftReference} maxLength={150} required /></label>
      )}
      <label>Shipment status
        <select value={state} onChange={(event) => {
          const next = event.target.value as Shipment["state"];
          setState(next);
          if (next === "transit") setArrivedOn("");
          if (!isDischarged(next)) {
            setDischargedOn("");
            setClearance("pending");
          }
        }}>
          {Object.entries(shipmentStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label>Actual destination arrival
        <input type="date" value={arrivedOn} max={qatarCalendarDay()} onChange={(event) => {
          const date = event.target.value;
          setArrivedOn(date);
          if (date && state === "transit") setState("arrived");
        }} />
      </label>
      <label>Actual intermediate port arrival
        <input type="date" name="portArrival" max={qatarCalendarDay()} defaultValue={shipment.connection?.arrivedOn} />
      </label>
      <label>Actual discharge date
        <input type="date" value={dischargedOn} required={isDischarged(state)} onChange={(event) => {
          const next = event.target.value;
          setDischargedOn(next);
          if (next && !isDischarged(state)) setState("port");
          if (!next) setClearance("pending");
        }} />
      </label>
      {showClearance && (
        <label>Clearance status
          <select value={isDelivered(state) ? "cleared" : clearance} disabled={isDelivered(state)}
            onChange={(event) => setClearance(event.target.value as keyof typeof clearanceStates)}>
            {Object.entries(clearanceStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      )}
      <ShipmentDocumentFields shipment={shipment} canReceived={canReceived} autoCanReceived={autoCanReceived}
        onCanChange={setCanReceived} />
      <label>Brand<input name="brand" defaultValue={shipment.brand} /></label>
      <label>Model<input name="model" defaultValue={shipment.model} /></label>
      <label>Cargo type
        <select value={cargo} onChange={(event) => setEstimateField("cargo", event.target.value)}>
          <option>Vehicles</option>
          <option>Spare Parts</option>
        </select>
      </label>
      <label>Shipment mode
        <select value={shipmentMode} onChange={(event) => setEstimateField("shipmentMode", event.target.value as typeof shipmentMode)}>
          {shipmentModes.map((mode) => <option key={mode}>{mode}</option>)}
        </select>
      </label>
      <label>{cargo === "Vehicles" ? "Vehicle quantity" : "Package count (PKG)"}
        <input type="number" min="1" step="1" value={cargoQuantity}
          onChange={(event) => setEstimateField("cargoQuantity", event.target.value)} />
      </label>
      <label>Origin port<input name="origin" defaultValue={shipment.origin} required={!shipment.draftReference} /></label>
      <label>Destination port<input name="destination" defaultValue={shipment.destination} required={!shipment.draftReference} /></label>
      <label>Destination country code
        <input value={destinationCountry} required pattern="[A-Z]{2}" maxLength={2} placeholder="QA"
          onChange={(event) => setDestinationCountry(event.target.value.toUpperCase())} />
      </label>
      <label>Carrier<input name="carrier" defaultValue={shipment.carrier} required={!shipment.draftReference} /></label>
      <label>Bill of lading number<input name="billOfLading" defaultValue={shipment.billOfLading} /></label>
      <label>Booking reference<input name="bookingReference" defaultValue={shipment.bookingReference} /></label>
      <div className="planner-inputs">
        <label>20 ft containers<input type="number" min="0" step="1" value={twenty}
          onChange={(event) => setEstimateField("twenty", event.target.value)} /></label>
        <label>40 ft containers<input type="number" min="0" step="1" value={forty}
          onChange={(event) => setEstimateField("forty", event.target.value)} /></label>
      </div>
      {shipmentMode !== "RORO" && (
        <label>{shipmentMode === "LCL" ? "Chargeable freight units" : "Container count"}
          <input type="number" min="1" step="1" value={freightUnits}
            placeholder={shipmentMode === "LCL" ? "Default: 1" : "From 20 ft and 40 ft counts"}
            onChange={(event) => setEstimateField("freightUnits", event.target.value)} />
        </label>
      )}
      <label>Invoice total (USD)
        <input type="number" min="0.01" step="0.01" value={invoiceAmountUsd}
          onChange={(event) => setEstimateField("invoiceAmountUsd", event.target.value)} />
      </label>
      <EstimatedFundSummary inputs={estimate} />
      {error && <p className="arrival-error" role="alert">{error}</p>}
      <div className="arrival-actions">
        <button className="detail-button" type="button" onClick={onCancel}>Cancel</button>
        <button className="detail-button save-eta" type="submit">Save Changes</button>
      </div>
    </form>
  );
}
