"use client";

import { BellRing } from "lucide-react";
import { etaReviewsDue } from "./arrival-review";
import { formatShipmentDate, isDelivered, shipmentTitle, type ArrivalStop, type Shipment } from "./shipments";

type ReviewAction = "update" | "record" | "remind";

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
  const reviews = etaReviewsDue(shipments, today);
  const documentsDue = shipments.flatMap((shipment) => {
    if (shipment.originalDocumentsReceived || isDelivered(shipment.state)) return [];
    const days = (Date.parse(shipment.eta) - Date.parse(today)) / 86_400_000;
    if (!Number.isFinite(days) || days > 14) return [];
    return [{ shipment, urgent: days <= 7 }];
  }).sort((left, right) => left.shipment.eta.localeCompare(right.shipment.eta));

  return (
    <section className="manifest eta-review" aria-labelledby="eta-review-title">
      <div className="manifest-head">
        <div>
          <h2 id="eta-review-title"><BellRing size={18} aria-hidden="true" /> Needs Attention</h2>
          <p>{reviews.length ? `${reviews.length} arrival ${reviews.length === 1 ? "needs" : "need"} review` : "No arrival dates need review."}</p>
          {documentsDue.length > 0 && <p>{documentsDue.length} missing original document alert{documentsDue.length === 1 ? "" : "s"}</p>}
          {message && <p role="status">{message}</p>}
        </div>
      </div>
      {reviews.length > 0 && (
        <ul className="eta-review-list" aria-label="ETA reviews">
          {reviews.map(({ shipment, stop, port, eta, overdue }) => (
            <li key={`${shipment.reference}-${stop}`}>
              <div>
                <span className={`status ${overdue ? "port" : "transit"}`}>
                  {overdue ? "ETA Passed · Review Needed" : "ETA Today"}
                </span>
                <p><button type="button" className="shipment-title-button" onClick={() => onViewDetails(shipment)}>{shipmentTitle(shipment)}</button></p>
                <p>{port} ({stop === "destination" ? "destination" : "intermediate port"})</p>
                <p>{formatShipmentDate(eta)}</p>
              </div>
              <div className="shipment-actions">
                <button type="button" className="detail-button" onClick={() => onViewDetails(shipment)}>View Details</button>
                {canEdit && <>
                <button type="button" className="detail-button" onClick={() => onAction(shipment, stop, "update")}>Update ETA</button>
                <button type="button" className="detail-button" onClick={() => onAction(shipment, stop, "record")}>Record Arrival</button>
                <button type="button" className="detail-button" onClick={() => onAction(shipment, stop, "remind")}>Remind Me Tomorrow</button>
                </>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {documentsDue.length > 0 && (
        <ul className="eta-review-list" aria-label="Original document alerts">
          {documentsDue.map(({ shipment, urgent }) => (
            <li key={shipment.reference}>
              <div>
                <span className={`status ${urgent ? "documents-urgent" : "port"}`}>
                  {urgent ? "Urgent · Original Documents Missing" : "Original Documents Missing"}
                </span>
                <p><button type="button" className="shipment-title-button" onClick={() => onViewDetails(shipment)}>{shipmentTitle(shipment)}</button></p>
                <p>{shipment.destination}</p>
                <p>{shipment.destinationCountry === "QA" ? "Qatar ETA" : "Destination ETA"} · {formatShipmentDate(shipment.eta)}</p>
              </div>
              <div className="shipment-actions">
                <button type="button" className="detail-button" onClick={() => onViewDetails(shipment)}>View Details</button>
                {canEdit && <>
                <button type="button" className="detail-button" onClick={() => onEditDocuments(shipment)}>Edit Documents</button>
                <button type="button" className="detail-button" onClick={() => onReceiveDocuments(shipment)}>Mark Documents Received</button>
                </>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
