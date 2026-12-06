import type { ShipmentFinance } from "./shipment-finance";
import type { ContainerCounts } from "./inspection-plan";
import type { VehicleModel } from "./vehicle-models";

export const shipmentStates = {
  transit: "In Transit",
  port: "Discharged at Port",
  delivered: "Delivered",
  closed: "Closed",
} as const;

export const clearanceStates = {
  pending: "Pending Clearance",
  active: "In Clearance",
  cleared: "Cleared",
} as const;

export type IntermediatePort = { port: string; eta: string; arrivedOn?: string };

export type ArrivalPlan = {
  eta: string;
  intermediatePorts?: IntermediatePort[];
  connection?: IntermediatePort | null;
};

export function shipmentIntermediatePorts(plan: ArrivalPlan): IntermediatePort[] {
  return plan.intermediatePorts ?? (plan.connection ? [plan.connection] : []);
}

export function shipmentRoute(shipment: Shipment) {
  return [shipment.origin, ...shipmentIntermediatePorts(shipment).map(({ port }) => port), shipment.destination || "Qatar"].filter(Boolean).join(" → ");
}

export function shipmentImportMissing(shipment: ShipmentSnapshot) {
  const missing: string[] = [];
  if (!shipment.brand?.trim()) missing.push("Brand");
  if (!shipment.cargo.trim()) missing.push("Product Type");
  if (shipment.cargoQuantity == null) missing.push("Quantity");
  if (shipment.cargo === "Vehicles" && !shipment.model?.trim() && !shipment.vehicleModels?.length) missing.push("Model");
  if (isDischarged(shipment.state) && !shipment.dischargedOn) missing.push("Discharge date (ATD)");
  shipmentIntermediatePorts(shipment).forEach(({ port, eta }, index) => {
    if (port && !eta) missing.push(`ETA for intermediate port ${index + 1} (${port})`);
  });
  return missing;
}

export type ArrivalStop = "destination" | "intermediate";

export const shipmentModes = ["Container", "RORO", "LCL", "Air", "Land"] as const;

export type Shipment = ArrivalPlan & {
  reference: string;
  masterId?: string;
  finance?: ShipmentFinance;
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
  landViaOman?: boolean;
  containerNumbers?: string[];
  vinNumbers?: string[];
  invoiceItems?: { number: string; amountUsd: number | null }[];
  notes?: string;
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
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

export function normalizeShipment(snapshot: ShipmentSnapshot, reference: string): Shipment {
  const { draftReference: _oldReference, entryStatus: _oldEntry, ...record } = snapshot as ShipmentSnapshot & {
    draftReference?: string; entryStatus?: string;
  };
  const state = Object.hasOwn(shipmentStates, record.state) ? record.state : record.dischargedOn ? "port" : "transit";
  return { ...record, reference, state };
}

export function modelSuggestions(value?: string) {
  if (!value) return [];
  const prefix = /^(?:\s*\d+\s*(?:UNITS?|PCS?|VEHICLES?)\s+(?:OF\s+)?)+/i;
  const candidates = prefix.test(value) ? value.split(/\s*(?:\+|\bAND\b|&)\s*(?=\d+\s+\S)/i) : [value];
  return candidates.map((part, index) => (index ? part.replace(/^\s*\d+\s+(?=\S)/, "") : part)
    .replace(prefix, "").replace(/^(?:UNITS?|PCS?|VEHICLES?)\s+(?:OF\s+)?/i, "").trim())
    .filter((name) => name && !/^(?:mix(?:ed)?(?: units?)?|units?)$/i.test(name));
}

export function supplierCountry(brand: string, shipments: Shipment[]) {
  const name = brand.trim().toUpperCase();
  const known = shipments.find((shipment) => shipment.brand?.trim().toUpperCase() === name
    && shipment.origin.trim() && (shipment.finance || ["CHINA", "INDIA", "GERMANY", "UAE", "BELGIUM"].includes(shipment.origin.trim().toUpperCase())));
  return known?.origin.trim().toUpperCase() ?? ({ JAC: "CHINA", TATA: "INDIA", XCMG: "CHINA" } as Record<string, string>)[name] ?? "";
}

export function shipmentChoices(shipments: Shipment[], brand?: string) {
  const matchingBrand = brand?.trim().toLowerCase();
  const modelShipments = matchingBrand ? shipments.filter((shipment) => shipment.brand?.trim().toLowerCase() === matchingBrand) : shipments;
  function unique(values: (string | undefined)[]) {
    const names = new Map<string, string>();
    for (const value of values) {
      const name = value?.trim();
      if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b));
  }
  return {
    brand: unique(shipments.map((shipment) => shipment.brand)),
    model: unique(modelShipments.flatMap((shipment) => [shipment.model, ...(shipment.vehicleModels ?? []).map(({ model }) => model)].flatMap(modelSuggestions))),
    carrier: unique(shipments.map((shipment) => shipment.carrier)),
    shippingLine: unique(shipments.map((shipment) => shipment.shippingLine)),
    invoiceNumber: unique(shipments.flatMap((shipment) => (shipment.finance?.invoices ?? shipment.invoiceItems ?? []).map((invoice) => invoice.number))),
  };
}
export type ShipmentChoices = ReturnType<typeof shipmentChoices>;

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

export function formatShortShipmentDate(value: string) {
  const day = value.slice(0, 10);
  const date = new Date(day);
  return Number.isFinite(date.getTime()) ? day.split("-").reverse().join("/") : "—";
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
