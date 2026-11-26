export const shipmentStates = {
  transit: "In Transit",
  port: "At Port",
  delivered: "Delivered",
} as const;

export type Shipment = {
  reference: string;
  cargo: string;
  origin: string;
  destination: string;
  carrier: string;
  eta: string;
  state: keyof typeof shipmentStates;
};

export const demoShipments: Shipment[] = [
  { reference: "AHA-1042", cargo: "Vehicles", origin: "Shanghai", destination: "Hamad Port", carrier: "COSCO", eta: "2026-12-08", state: "transit" },
  { reference: "AHA-1041", cargo: "Spare Parts", origin: "Jebel Ali", destination: "Hamad Port", carrier: "Asyad", eta: "2026-11-24", state: "port" },
  { reference: "AHA-1040", cargo: "Vehicles", origin: "Mundra", destination: "Hamad Port", carrier: "MSC", eta: "2026-11-18", state: "delivered" },
  { reference: "AHA-1039", cargo: "Spare Parts", origin: "Ningbo", destination: "Hamad Port", carrier: "OOCL", eta: "2026-12-14", state: "transit" },
];

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export function formatShipmentDate(value: string) {
  return dateFormatter.format(new Date(value));
}
