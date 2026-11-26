"use client";

import { useState, type FormEvent } from "react";
import { CalendarDays } from "lucide-react";
import { formatShipmentDate, shipmentTitle, type ArrivalPlan, type ArrivalStop, type Shipment } from "./shipments";

function arrivalLabel(shipment: Shipment) {
  return shipment.destinationCountry === "QA" ? "Qatar ETA" : "Destination ETA";
}

export function readArrivalPlan(form: FormData, shipment: Shipment): ArrivalPlan | null {
  const port = String(form.get("port") ?? "").trim();
  const portEta = String(form.get("portEta") ?? "");
  const arrivedOn = form.has("portArrival")
    ? String(form.get("portArrival") ?? "")
    : port === shipment.connection?.port ? shipment.connection.arrivedOn : undefined;
  if ((portEta || arrivedOn) && !port) return null;
  return {
    eta: String(form.get("eta") ?? ""),
    connection: port ? { port, eta: portEta, arrivedOn } : null,
  };
}

export function ShipmentArrivalFields({ shipment, focusStop = "destination" }: { shipment: Shipment; focusStop?: ArrivalStop }) {
  return (
    <>
      <label>{arrivalLabel(shipment)}
        <input type="date" name="eta" defaultValue={shipment.eta} autoFocus={focusStop === "destination"} />
      </label>
      <label>Intermediate port
        <input name="port" type="text" defaultValue={shipment.connection?.port} placeholder="e.g. Khalifa Port" maxLength={100} />
      </label>
      <label>Intermediate port ETA
        <input name="portEta" type="date" defaultValue={shipment.connection?.eta} autoFocus={focusStop === "intermediate"} />
      </label>
    </>
  );
}

export function ShipmentArrival({ shipment, onEdit }: { shipment: Shipment; onEdit?: () => void }) {
  const label = arrivalLabel(shipment);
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
      {shipment.connection?.port && (
        <span className="arrival-caption">
          Via {shipment.connection.port}{shipment.connection.eta ? ` · ${formatShipmentDate(shipment.connection.eta)}` : ""}
        </span>
      )}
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
      setError("Enter the intermediate port name.");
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
