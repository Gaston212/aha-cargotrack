import type { ContainerCounts } from "./inspection-plan";

export const shipmentStates = {
  transit: "In Transit",
  arrived: "Arrived at Port",
  berthed: "Berthed",
  port: "Discharged at Port",
  delivered: "Delivered",
  closed: "Closed",
} as const;

export const clearanceStates = {
  pending: "Pending Clearance",
  active: "In Clearance",
  cleared: "Cleared",
} as const;

export type ArrivalPlan = {
  eta: string;
  connection?: {
    port: string;
    eta: string;
    arrivedOn?: string;
  } | null;
};

export type ArrivalStop = "destination" | "intermediate";

export const shipmentModes = ["Container", "RORO", "LCL"] as const;

export type Shipment = ArrivalPlan & {
  reference: string;
  cargo: string;
  origin: string;
  destination: string;
  carrier: string;
  destinationCountry: string;
  arrivedOn?: string;
  etaReminders?: Partial<Record<ArrivalStop, { eta: string; port: string; remindOn: string }>>;
  dischargedOn?: string;
  clearance?: keyof typeof clearanceStates;
  originalDocumentsReceived?: boolean;
  canReceived?: boolean;
  containerCounts?: ContainerCounts | null;
  shipmentMode?: (typeof shipmentModes)[number];
  cargoQuantity?: number | null;
  freightUnits?: number | null;
  invoiceAmountUsd?: number | null;
  state: keyof typeof shipmentStates;
};

export const demoShipments: Shipment[] = [
  { reference: "AHA-1042", cargo: "Vehicles", origin: "Shanghai", destination: "Hamad Port", destinationCountry: "QA", carrier: "COSCO", eta: "2026-12-08", state: "transit" },
  { reference: "AHA-1041", cargo: "Vehicles", origin: "Jebel Ali", destination: "Hamad Port", destinationCountry: "QA", carrier: "Asyad", eta: "2026-11-24", state: "port",
    dischargedOn: "2026-11-24", containerCounts: { twenty: 0, forty: 30 } },
  { reference: "AHA-1040", cargo: "Vehicles", origin: "Mundra", destination: "Hamad Port", destinationCountry: "QA", carrier: "MSC", eta: "2026-11-18", state: "delivered",
    dischargedOn: "2026-11-18" },
  { reference: "AHA-1039", cargo: "Spare Parts", origin: "Ningbo", destination: "Hamad Port", destinationCountry: "QA", carrier: "OOCL", eta: "", state: "transit",
    connection: { port: "Khalifa Port", eta: "2026-12-10" } },
];

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

export function formatShipmentDate(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  const parts = Object.fromEntries(dateFormatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.weekday} -${parts.day}/${parts.month}/${parts.year}`;
}

export function isDelivered(state: Shipment["state"]) {
  return state === "delivered" || state === "closed";
}

export function isDischarged(state: Shipment["state"]) {
  return state === "port" || isDelivered(state);
}

export function shipmentClearance(shipment: Shipment) {
  if (!shipment.dischargedOn || !isDischarged(shipment.state)) return undefined;
  return isDelivered(shipment.state) ? "cleared" : shipment.clearance ?? "pending";
}

export function clearanceImpliesCanReceived(clearance: Shipment["clearance"]) {
  return clearance === "active" || clearance === "cleared";
}

export function shipmentCanReceived(shipment: Shipment) {
  return Boolean(shipment.canReceived) || clearanceImpliesCanReceived(shipmentClearance(shipment));
}
