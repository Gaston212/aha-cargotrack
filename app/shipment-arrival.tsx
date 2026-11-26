"use client";

import { useState, type FormEvent } from "react";
import { CalendarDays } from "lucide-react";
import { formatShipmentDate, type ArrivalPlan, type Shipment } from "./shipments";

function arrivalLabel(shipment: Shipment) {
  return shipment.destinationCountry === "QA" ? "Qatar ETA" : "Destination ETA";
}

export function ShipmentArrival({ shipment, onEdit }: { shipment: Shipment; onEdit?: () => void }) {
  const label = arrivalLabel(shipment);
  const arrival = shipment.eta ? formatShipmentDate(shipment.eta) : `${label} pending`;

  return (
    <div className="arrival">
      {onEdit ? (
        <button className="arrival-button" type="button" onClick={onEdit}
          aria-label={`Edit ETA for ${shipment.reference}: ${arrival}`}>
          <CalendarDays size={15} aria-hidden="true" />
          {arrival}
        </button>
      ) : <strong>{arrival}</strong>}
      {shipment.eta && <span className="arrival-caption">{label}</span>}
      {shipment.connection?.port && (
        <span className="arrival-caption">
          Via {shipment.connection.port}{shipment.connection.eta ? ` · ${formatShipmentDate(shipment.connection.eta)}` : ""}
        </span>
      )}
    </div>
  );
}

export function ShipmentArrivalForm({
  shipment, onSave, onCancel,
}: {
  shipment: Shipment;
  onSave: (plan: ArrivalPlan) => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState("");
  const connection = shipment.connection;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "").trim();
    const eta = read("eta");
    const port = read("port");
    const portEta = read("portEta");
    if (portEta && !port) {
      setError("Enter the intermediate port name.");
      return;
    }

    onSave({ eta, connection: port ? { port, eta: portEta } : null });
  }

  return (
    <form className="arrival-form" onSubmit={save}>
      <label>{arrivalLabel(shipment)}
        <input type="date" name="eta" defaultValue={shipment.eta} autoFocus />
      </label>
      <label>Intermediate port
        <input name="port" type="text" defaultValue={connection?.port} placeholder="e.g. Khalifa Port" maxLength={100} />
      </label>
      <label>Intermediate port ETA
        <input name="portEta" type="date" defaultValue={connection?.eta} />
      </label>
      {error && <p className="arrival-error" role="alert">{error}</p>}
      <div className="arrival-actions">
        <button className="detail-button" type="button" onClick={onCancel}>Cancel</button>
        <button className="detail-button save-eta" type="submit">Save ETA</button>
      </div>
    </form>
  );
}
