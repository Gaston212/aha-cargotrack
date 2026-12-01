"use client";

import { useState, type FormEvent } from "react";
import { CalendarDays } from "lucide-react";
import { formatShipmentDate, shipmentIntermediatePorts, shipmentTitle, type ArrivalPlan, type ArrivalStop, type Shipment } from "./shipments";
import { IntermediatePortsFields, readIntermediatePorts } from "./intermediate-ports";

export function readArrivalPlan(form: FormData, shipment: Shipment): ArrivalPlan | null {
  const oldPorts = shipmentIntermediatePorts(shipment);
  const dates = form.getAll("portEta");
  const ports = readIntermediatePorts(form.getAll("port").map((value, index) => {
    const port = String(value).trim();
    return { port, eta: String(dates[index] ?? ""), arrivedOn: oldPorts.find((entry) => entry.port === port)?.arrivedOn };
  }));
  return ports && { eta: String(form.get("eta") ?? ""), intermediatePorts: ports, connection: null };
}

export function ShipmentArrivalFields({ shipment, focusStop = "destination" }: { shipment: Shipment; focusStop?: ArrivalStop }) {
  return <>
    <label>Qatar ETA<input type="date" name="eta" defaultValue={shipment.eta} autoFocus={focusStop === "destination"} /></label>
    <IntermediatePortsFields initial={shipmentIntermediatePorts(shipment)} focus={focusStop === "intermediate"} />
  </>;
}

export function ShipmentArrival({ shipment, onEdit }: { shipment: Shipment; onEdit?: () => void }) {
  const label = "Qatar ETA";
  const arrival = shipment.eta ? formatShipmentDate(shipment.eta) : `${label} pending`;

  return (
    <div className="arrival">
      {onEdit ? (
        <button className="arrival-button" type="button" onClick={onEdit}
          aria-label={`Edit ETA for ${shipmentTitle(shipment)}: ${arrival}`}>
          <CalendarDays size={15} aria-hidden="true" />
          {arrival}
        </button>
      ) : <strong>{arrival}</strong>}
      {shipment.eta && <span className="arrival-caption">{label}</span>}

    </div>
  );
}

export function ShipmentArrivalForm({
  shipment, focusStop, onSave, onCancel,
}: {
  shipment: Shipment;
  focusStop?: ArrivalStop;
  onSave: (plan: ArrivalPlan) => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState("");

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const arrival = readArrivalPlan(new FormData(event.currentTarget), shipment);
    if (!arrival) {
      setError("Enter a port name and ETA for each intermediate stop.");
      return;
    }

    onSave(arrival);
  }

  return (
    <form className="arrival-form" onSubmit={save}>
      <ShipmentArrivalFields shipment={shipment} focusStop={focusStop} />
      {error && <p className="arrival-error" role="alert">{error}</p>}
      <div className="arrival-actions">
        <button className="detail-button" type="button" onClick={onCancel}>Cancel</button>
        <button className="detail-button save-eta" type="submit">Save ETA</button>
      </div>
    </form>
  );
}
