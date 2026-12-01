"use client";

import { BellRing } from "lucide-react";
import { etaReviewsDue } from "./arrival-review";
import { documentsWarning, shipmentFreeDays } from "./shipment-warnings";
import { formatShipmentDate, shipmentTitle, type ArrivalStop, type Shipment } from "./shipments";

type ReviewAction = "update" | "remind";

export function NeedsAttention({ shipments, today, message, canEdit, onAction, onViewDetails, onEditDocuments, onReceiveDocuments }: {
  shipments: Shipment[];
  today: string;
  message: string;
  canEdit: boolean;
  onAction: (shipment: Shipment, stop: ArrivalStop, action: ReviewAction) => void;
  onViewDetails: (shipment: Shipment) => void;
  onEditDocuments: (shipment: Shipment) => void;
  onReceiveDocuments: (shipment: Shipment) => void;
}) {
  const eta = etaReviewsDue(shipments, today);
  const documents = shipments.flatMap((shipment) => {
    const tone = documentsWarning(shipment, today);
    return tone ? [{ shipment, tone }] : [];
  });
  const ports = shipments.flatMap((shipment) => {
    const alert = shipmentFreeDays(shipment, today);
    return alert && alert.days <= 3 ? [{ shipment, ...alert }] : [];
  });
  const view = (shipment: Shipment) => <button type="button" className="shipment-title-button" onClick={() => onViewDetails(shipment)}>{shipmentTitle(shipment)}</button>;

  return <section className="manifest eta-review" aria-labelledby="eta-review-title">
    <div className="manifest-head"><div>
      <h2 id="eta-review-title"><BellRing size={18} aria-hidden="true" /> Needs Attention</h2>
      <p>{documents.length} missing originals · {eta.length} ETAs to review · {ports.length} port alerts</p>
      {message && <p role="status">{message}</p>}
    </div></div>
    {eta.length + documents.length + ports.length === 0 ? <p className="attention-empty">No shipments need attention.</p> :
      <div className="attention-scroll"><table className="attention-table">
        <thead><tr><th scope="col">Shipment</th><th scope="col">Alert</th><th scope="col">Date</th><th scope="col">Action</th></tr></thead>
        <tbody>
          {ports.map(({ shipment, days, date, tone }) => <tr key={`${shipment.reference}-port`}>
            <td>{view(shipment)}</td><td><span className={`status warning-${tone}`}>{days < 0 ? "Free days expired" : days === 0 ? "Last free day today" : `Port: ${days} ${days === 1 ? "day" : "days"} left`}</span></td>
            <td>{formatShipmentDate(date)}</td><td><button type="button" className="detail-button" onClick={() => onViewDetails(shipment)}>View</button></td>
          </tr>)}
          {eta.map(({ shipment, stop, port, eta: date, overdue }) => <tr key={`${shipment.reference}-${stop}`}>
            <td>{view(shipment)}<small>{port}</small></td><td><span className={`status warning-${overdue ? "critical" : "warning"}`}>{overdue ? "ETA passed" : "ETA today"}</span></td>
            <td>{formatShipmentDate(date)}</td><td><div className="attention-actions">
              {canEdit ? <><button type="button" className="detail-button" onClick={() => onAction(shipment, stop, "update")}>Update ETA</button>
              <button type="button" className="detail-button" onClick={() => onAction(shipment, stop, "remind")}>Remind tomorrow</button></>
                : <button type="button" className="detail-button" onClick={() => onViewDetails(shipment)}>View</button>}
            </div></td>
          </tr>)}
          {documents.map(({ shipment, tone }) => <tr key={`${shipment.reference}-docs`}>
            <td>{view(shipment)}</td><td><span className={`status docs-alert warning-${tone}`}>Original docs not received</span></td>
            <td>{shipment.eta ? formatShipmentDate(shipment.eta) : "ETA pending"}</td><td><div className="attention-actions">
              {canEdit ? <><button type="button" className="detail-button" onClick={() => onEditDocuments(shipment)}>Edit documents</button>
              <button type="button" className="detail-button" onClick={() => onReceiveDocuments(shipment)}>Mark received</button></>
                : <button type="button" className="detail-button" onClick={() => onViewDetails(shipment)}>View</button>}
            </div></td>
          </tr>)}
        </tbody>
      </table></div>}
  </section>;
}
