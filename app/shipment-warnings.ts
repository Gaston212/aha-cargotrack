import { etaReviewsDue } from "./arrival-review";
import { calendarDaysUntil, hamadLastFreeDay } from "./inspection-plan";
import { isDelivered, type Shipment } from "./shipments";

export function shipmentFreeDays(shipment: Shipment, today: string) {
  if (isDelivered(shipment.state) || !shipment.dischargedOn || shipment.destinationCountry !== "QA" ||
    !/^hamad(?: port)?(?: doha)?(?: (?:qa|qatar))?$/i.test(shipment.destination.trim())) return null;
  const date = hamadLastFreeDay(shipment.dischargedOn);
  const days = calendarDaysUntil(today, date);
  if (!Number.isFinite(days)) return null;
  return { date, days, tone: days <= 1 ? "critical" : days <= 3 ? "warning" : "normal" };
}

export function documentsWarning(shipment: Shipment, today: string) {
  if (shipment.originalDocumentsReceived || isDelivered(shipment.state)) return null;
  const days = calendarDaysUntil(today, shipment.eta);
  return Number.isFinite(days) ? (days <= 7 ? "critical" : days <= 14 ? "warning" : "pending") : "pending";
}

export function shipmentNotifications(shipments: Shipment[], today: string) {
  return {
    documents: shipments.filter((shipment) => documentsWarning(shipment, today)).length,
    eta: etaReviewsDue(shipments, today).length,
    port: shipments.filter((shipment) => {
      const warning = shipmentFreeDays(shipment, today);
      return warning && warning.days <= 3;
    }).length,
  };
}
