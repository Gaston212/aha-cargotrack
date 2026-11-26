import type { ContainerCounts } from "./inspection-plan";
import type { VehicleModel } from "./vehicle-models";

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
  draftReference?: string;
  cargo: string;
  brand?: string;
  model?: string;
  vehicleModels?: VehicleModel[];
  origin: string;
  destination: string;
  carrier: string;
  shippingLine?: string;
  vesselImo?: string;
  billOfLading?: string;
  bookingReference?: string;
  entryStatus?: "draft" | "confirmed";
  landViaOman?: boolean;
  containerNumbers?: string[];
  vinNumbers?: string[];
  invoiceItems?: { number: string; amountUsd: number | null }[];
  notes?: string;
  destinationCountry: string;
  arrivedOn?: string;
  etaReminders?: Partial<Record<ArrivalStop, { eta: string; port: string; remindOn: string }>>;
  dischargedOn?: string;
  clearedOn?: string;
  deliveredOn?: string;
  closedOn?: string;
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

export type ShipmentSnapshot = Omit<Shipment, "reference">;

export function shipmentIsDraft(shipment: Shipment) {
  return shipment.entryStatus === "draft" || (!shipment.entryStatus && Boolean(shipment.draftReference));
}

export const demoShipments: Shipment[] = [
  { reference: "AHA-1042", cargo: "Vehicles", brand: "JAC", model: "T8", cargoQuantity: 12, freightUnits: 2, origin: "Shanghai", destination: "Hamad Port", destinationCountry: "QA", carrier: "COSCO", eta: "2026-12-08", state: "transit" },
  { reference: "AHA-1041", cargo: "Vehicles", brand: "JAC", model: "T9", cargoQuantity: 60, origin: "Jebel Ali", destination: "Hamad Port", destinationCountry: "QA", carrier: "Asyad", eta: "2026-11-24", state: "port",
    dischargedOn: "2026-11-24", containerCounts: { twenty: 0, forty: 30 } },
  { reference: "AHA-1040", cargo: "Vehicles", brand: "TATA", model: "Safari", cargoQuantity: 12, freightUnits: 2, origin: "Mundra", destination: "Hamad Port", destinationCountry: "QA", carrier: "MSC", eta: "2026-11-18", state: "delivered",
    dischargedOn: "2026-11-18" },
  { reference: "AHA-1039", cargo: "Spare Parts", brand: "XCMG", cargoQuantity: 24, shipmentMode: "LCL", origin: "Ningbo", destination: "Hamad Port", destinationCountry: "QA", carrier: "OOCL", eta: "", state: "transit",
    connection: { port: "Khalifa Port", eta: "2026-12-10" } },
];

export function shipmentContainerCount(shipment: Pick<Shipment, "freightUnits" | "containerCounts">) {
  return shipment.freightUnits ?? ((shipment.containerCounts?.twenty ?? 0) + (shipment.containerCounts?.forty ?? 0));
}

export function shipmentTitle(shipment: Shipment) {
  if (shipmentIsDraft(shipment) && !shipment.brand && !shipment.model && !shipment.cargoQuantity) {
    const hint = shipment.billOfLading || shipment.bookingReference || shipment.draftReference || shipment.carrier;
    if (hint) return hint;
  }
  const brand = shipment.brand?.trim();
  const model = shipment.vehicleModels?.length
    ? shipment.vehicleModels.map((entry) => entry.model).join(" + ") : shipment.model?.trim();
  const quantity = shipment.cargoQuantity;
  const mode = shipment.shipmentMode ?? "Container";
  const containers = shipmentContainerCount(shipment);
  const containerLabel = `${containers} ${containers === 1 ? "Container" : "Containers"}`;
  const cargo = shipment.cargo;
  let description = model && cargo === "Spare Parts" ? `${cargo} of ${model}` : model || cargo;

  if (mode === "Container" && containers > 0 && cargo === "Spare Parts") {
    description = `${containerLabel} of ${[brand, cargo].filter(Boolean).join(" ")}`;
  } else if (mode === "Container" && quantity && containers > 0) {
    description = `${quantity} ${quantity === 1 ? "unit" : "units"} of ${description} in ${containerLabel}`;
  } else if (mode === "LCL") {
    description = [quantity, "LCL", cargo, model && `of ${model}`].filter(Boolean).join(" ");
  } else {
    description = [quantity, description, mode === "RORO" && "RORO"].filter(Boolean).join(" ");
  }

  return brand ? `${brand} — ${description}` : description;
}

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
