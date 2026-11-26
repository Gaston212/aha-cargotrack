"use client";

import { useState, type FormEvent } from "react";
import { readArrivalPlan, ShipmentArrivalFields } from "./shipment-arrival";
import { clearanceStates, isDelivered, isDischarged, shipmentClearance, shipmentStates, type Shipment } from "./shipments";

type EditProps = {
  shipment: Shipment;
  onSave: (shipment: Shipment) => void;
  onCancel: () => void;
};

export function ShipmentEdit({ shipment, onSave, onCancel }: EditProps) {
  const [state, setState] = useState(shipment.state);
  const [dischargedOn, setDischargedOn] = useState(shipment.dischargedOn ?? "");
  const [destinationCountry, setDestinationCountry] = useState(shipment.destinationCountry);
  const [clearance, setClearance] = useState(shipmentClearance(shipment) ?? "pending");
  const [error, setError] = useState("");
  const showClearance = Boolean(dischargedOn) && isDischarged(state);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "").trim();
    const arrival = readArrivalPlan(form);
    if (!arrival) {
      setError("Enter the intermediate port name.");
      return;
    }

    const origin = read("origin");
    const destination = read("destination");
    const carrier = read("carrier");
    if (!origin || !destination || !carrier) {
      setError("Enter the ports and carrier.");
      return;
    }

    const twenty = read("twenty");
    const forty = read("forty");
    onSave({
      ...shipment, ...arrival,
      cargo: read("cargo"), origin, destination, carrier, destinationCountry, state, dischargedOn,
      clearance: showClearance ? (isDelivered(state) ? "cleared" : clearance) : undefined,
      containerCounts: twenty || forty ? { twenty: Number(twenty), forty: Number(forty) } : null,
    });
  }

  return (
    <form className="arrival-form" onSubmit={save}>
      <ShipmentArrivalFields shipment={{ ...shipment, destinationCountry }} autoFocus />
      <label>Shipment status
        <select value={state} onChange={(event) => {
          const next = event.target.value as Shipment["state"];
          setState(next);
          if (!isDischarged(next)) {
            setDischargedOn("");
            setClearance("pending");
          }
        }}>
          {Object.entries(shipmentStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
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
      <label>Cargo type
        <select name="cargo" defaultValue={shipment.cargo}>
          <option>Vehicles</option>
          <option>Spare Parts</option>
        </select>
      </label>
      <label>Origin port<input name="origin" defaultValue={shipment.origin} required /></label>
      <label>Destination port<input name="destination" defaultValue={shipment.destination} required /></label>
      <label>Destination country code
        <input value={destinationCountry} required pattern="[A-Z]{2}" maxLength={2} placeholder="QA"
          onChange={(event) => setDestinationCountry(event.target.value.toUpperCase())} />
      </label>
      <label>Carrier<input name="carrier" defaultValue={shipment.carrier} required /></label>
      <div className="planner-inputs">
        <label>20 ft containers<input name="twenty" type="number" min="0" step="1" defaultValue={shipment.containerCounts?.twenty} /></label>
        <label>40 ft containers<input name="forty" type="number" min="0" step="1" defaultValue={shipment.containerCounts?.forty} /></label>
      </div>
      {error && <p className="arrival-error" role="alert">{error}</p>}
      <div className="arrival-actions">
        <button className="detail-button" type="button" onClick={onCancel}>Cancel</button>
        <button className="detail-button save-eta" type="submit">Save Changes</button>
      </div>
    </form>
  );
}
