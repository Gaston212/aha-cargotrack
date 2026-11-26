import { Anchor, CircleCheck, ClipboardList, Flag, Package, Ship } from "lucide-react";
import type { ReactNode } from "react";
import { calendarDaysUntil, hamadLastFreeDay } from "./inspection-plan";
import { formatShipmentDate, isDelivered, shipmentClearance, shipmentTitle, type Shipment } from "./shipments";

export const dashboardGroups = {
  total: { label: "Total Shipments", icon: Package, matches: () => true },
  transit: { label: "In Transit", icon: Ship, matches: (s: Shipment) => s.state === "transit" },
  pending: { label: "Arrived", icon: Anchor, matches: (s: Shipment) => shipmentClearance(s) === "pending" },
  clearance: { label: "Under Clearance", icon: ClipboardList, matches: (s: Shipment) => shipmentClearance(s) === "active" },
  cleared: { label: "Cleared", icon: CircleCheck, matches: (s: Shipment) => s.state === "port" && shipmentClearance(s) === "cleared" },
  delivered: { label: "Delivered", icon: Flag, matches: (s: Shipment) => isDelivered(s.state) },
} as const;

export type DashboardGroup = keyof typeof dashboardGroups;
const groupKeys = Object.keys(dashboardGroups) as DashboardGroup[];

function lastFreeDay(shipment: Shipment) {
  return shipment.destinationCountry === "QA" && /^(hamad|hamad port)$/i.test(shipment.destination.trim())
    && shipment.dischargedOn ? hamadLastFreeDay(shipment.dischargedOn) : "";
}

export function operationsDashboardData(shipments: Shipment[], today: string) {
  const pending = shipments.filter(dashboardGroups.pending.matches);
  const clearance = shipments.filter(dashboardGroups.clearance.matches);
  const urgent = shipments.flatMap((shipment) => {
    if (isDelivered(shipment.state)) return [];
    const day = lastFreeDay(shipment);
    const remaining = calendarDaysUntil(today, day);
    return remaining >= 0 && remaining <= 3 ? [{ shipment, day, remaining }] : [];
  }).sort((a, b) => a.remaining - b.remaining);
  const upcoming = shipments.flatMap((shipment) => {
    if (!dashboardGroups.transit.matches(shipment) || shipment.dischargedOn || shipment.arrivedOn) return [];
    const remaining = calendarDaysUntil(today, shipment.eta);
    return remaining >= 0 && remaining <= 14 ? [{ shipment, remaining }] : [];
  }).sort((a, b) => a.remaining - b.remaining);

  return { pending, clearance, urgent, upcoming };
}

function daysLabel(days: number) {
  return days === 0 ? "Today" : `${days} ${days === 1 ? "day" : "days"}`;
}

function DashboardPanel({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return <section className="operations-panel">
    <h2>{title}</h2>
    {children.length ? <ul>{children}</ul> : <p>{empty}</p>}
  </section>;
}

function ShipmentRow({ shipment, detail, badge, onView }: {
  shipment: Shipment; detail: string; badge: string; onView: (s: Shipment) => void;
}) {
  return <li><button type="button" className="operations-row" onClick={() => onView(shipment)}>
    <span><strong>{shipmentTitle(shipment)}</strong><small>{detail}</small>
      {shipment.billOfLading && <small>B/L {shipment.billOfLading}</small>}
    </span>
    <span className="operations-badge">{badge}</span>
  </button></li>;
}

export function OperationsDashboard({ shipments, today, onView, onOpenRegister, children }: {
  shipments: Shipment[]; today: string; onView: (s: Shipment) => void;
  onOpenRegister: (group: DashboardGroup) => void; children: ReactNode;
}) {
  const { pending, clearance, urgent, upcoming } = operationsDashboardData(shipments, today);
  const deadline = (s: Shipment) => lastFreeDay(s) ? `Last free day · ${formatShipmentDate(lastFreeDay(s))}` : `Discharged · ${formatShipmentDate(s.dischargedOn ?? "")}`;

  return <>
    <h1 className="operations-title">Operations Dashboard</h1>
    {today && <p className="operations-date">{formatShipmentDate(today)} <span>Qatar time</span></p>}
    <div className="summary" aria-label="Shipment status summary">
      {groupKeys.map((key) => {
        const { icon: Icon, label, matches } = dashboardGroups[key];
        return <button className="summary-card" type="button" key={key} onClick={() => onOpenRegister(key)}>
          <span className={`summary-icon operations-icon-${key}`}><Icon size={22} aria-hidden="true" /></span>
          <span>{label}</span>
          <strong>{shipments.filter(matches).length}</strong>
        </button>;
      })}
    </div>
    {children}
    <div className="operations-panels">
      <DashboardPanel title="Free Days Expiring Soon" empty="No urgent free-day situations.">
        {urgent.map(({ shipment, day, remaining }) => <ShipmentRow key={shipment.reference} shipment={shipment}
          detail={`Last free day · ${formatShipmentDate(day)}`} badge={daysLabel(remaining)} onView={onView} />)}
      </DashboardPanel>
      <DashboardPanel title="Arrived — Pending Clearance" empty="No shipments pending clearance.">
        {pending.map((shipment) => <ShipmentRow key={shipment.reference} shipment={shipment}
          detail={deadline(shipment)} badge="Pending" onView={onView} />)}
      </DashboardPanel>
      <DashboardPanel title="Under Clearance" empty="No shipments under clearance.">
        {clearance.map((shipment) => <ShipmentRow key={shipment.reference} shipment={shipment}
          detail={deadline(shipment)} badge="In clearance" onView={onView} />)}
      </DashboardPanel>
      <DashboardPanel title="Upcoming ETAs (within 14 days)" empty="No upcoming arrivals in the next 14 days.">
        {upcoming.map(({ shipment, remaining }) => <ShipmentRow key={shipment.reference} shipment={shipment}
          detail={`Qatar ETA · ${formatShipmentDate(shipment.eta)}`} badge={daysLabel(remaining)} onView={onView} />)}
      </DashboardPanel>
    </div>
  </>;
}
