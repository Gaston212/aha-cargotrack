import type { ContainerCounts } from "./inspection-plan";

export const shipmentStates = {
  transit: "In Transit",
  port: "At Port",
  delivered: "Delivered",
} as const;

export type ArrivalPlan = {
  eta: string;
  connection?: {
    port: string;
    eta: string;
  } | null;
};

export type Shipment = ArrivalPlan & {
  reference: string;
  cargo: string;
  origin: string;
  destination: string;
  carrier: string;
  destinationCountry: string;
  dischargedOn?: string;
  containerCounts?: ContainerCounts;
  state: keyof typeof shipmentStates;
};

export const demoShipments: Shipment[] = [
  { reference: "AHA-1042", cargo: "Vehicles", origin: "Shanghai", destination: "Hamad Port", destinationCountry: "QA", carrier: "COSCO", eta: "2026-12-08", state: "transit" },
  { reference: "AHA-1041", cargo: "Vehicles", origin: "Jebel Ali", destination: "Hamad Port", destinationCountry: "QA", carrier: "Asyad", eta: "2026-11-24", state: "port",
    dischargedOn: "2026-11-24", containerCounts: { twenty: 0, forty: 30 } },
  { reference: "AHA-1040", cargo: "Vehicles", origin: "Mundra", destination: "Hamad Port", destinationCountry: "QA", carrier: "MSC", eta: "2026-11-18", state: "delivered" },
  { reference: "AHA-1039", cargo: "Spare Parts", origin: "Ningbo", destination: "Hamad Port", destinationCountry: "QA", carrier: "OOCL", eta: "", state: "transit",
    connection: { port: "Khalifa Port", eta: "2026-12-10" } },
];

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export function formatShipmentDate(value: string) {
  return dateFormatter.format(new Date(value));
}
