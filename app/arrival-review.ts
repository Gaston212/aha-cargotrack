import { shipmentIntermediatePorts, type ArrivalStop, type Shipment } from "./shipments";

const qatarCalendar = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Qatar", dateStyle: "short" });

export function qatarCalendarDay(now = new Date()) {
  return qatarCalendar.format(now);
}

export function arrivalStopDetails(shipment: Shipment, stop: ArrivalStop) {
  return stop === "intermediate"
    ? shipmentIntermediatePorts(shipment)[0]
    : { port: shipment.destination, eta: shipment.eta, arrivedOn: shipment.arrivedOn };
}

export function etaReviewsDue(shipments: Shipment[], today: string) {
  return shipments.flatMap((shipment) => {
    if (shipment.state !== "transit" || shipment.arrivedOn || !today) return [];
    const stops: ArrivalStop[] = ["destination", "intermediate"];
    return stops.flatMap((stop) => {
      const details = arrivalStopDetails(shipment, stop);
      if (!details?.port || !details.eta || (stop === "intermediate" && details.arrivedOn) || details.eta > today) return [];
      const reminder = shipment.etaReminders?.[stop];
      if (reminder?.eta === details.eta && reminder.port === details.port && reminder.remindOn > today) return [];

      return [{ shipment, stop, port: details.port, eta: details.eta, overdue: details.eta < today }];
    });
  }).sort((left, right) => left.eta.localeCompare(right.eta));
}
