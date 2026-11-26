import type { Shipment } from "./shipments";

export type EstimatedFundInputs = Pick<Shipment,
  "cargo" | "shipmentMode" | "cargoQuantity" | "freightUnits" | "containerCounts" | "invoiceAmountUsd"
>;

function legalisationFee(invoiceQar: number) {
  if (invoiceQar <= 15_000) return 500;
  if (invoiceQar <= 100_000) return 1_000;
  if (invoiceQar <= 250_000) return 2_500;
  if (invoiceQar <= 1_000_000) return 5_000;
  return Math.round(invoiceQar * 0.006);
}

function isPositiveCount(value: number | null | undefined): value is number {
  return value != null && Number.isSafeInteger(value) && value > 0;
}

export function calculateEstimatedFund(input: EstimatedFundInputs) {
  const amount = input.invoiceAmountUsd;
  if (amount == null || !Number.isFinite(amount) || amount <= 0) return null;

  const mode = input.shipmentMode ?? "Container";
  const quantity = input.cargoQuantity;
  const vehicles = input.cargo === "Vehicles";
  const requiresQuantity = vehicles || mode === "RORO";
  const calculatedUnits = (input.containerCounts?.twenty ?? 0) + (input.containerCounts?.forty ?? 0);
  const units = input.freightUnits ?? (mode === "LCL" ? 1 : calculatedUnits);
  if ((requiresQuantity && !isPositiveCount(quantity)) || (mode !== "RORO" && !isPositiveCount(units))) return null;

  const invoiceQar = amount * 3.64;
  const cif = invoiceQar * 1.01;
  const duty = cif * 0.05;
  const fees = [
    { label: "Invoice Legalisation", amount: legalisationFee(invoiceQar) },
    { label: "Fixed Charges", amount: 400 },
    ...(vehicles ? [{ label: "Traffic Certificates", amount: (quantity ?? 0) * 50 }] : []),
    ...(mode === "RORO"
      ? [{ label: "RORO Entry Tickets", amount: (quantity ?? 0) * 30 }, { label: "RORO Payments", amount: (quantity ?? 0) * 250 }]
      : [{ label: "Freight Unit Charges", amount: units * 50 }]),
    { label: "Additional Allowance", amount: 2_000 },
  ];

  return { cif, duty, fees, total: duty + fees.reduce((sum, fee) => sum + fee.amount, 0) };
}
