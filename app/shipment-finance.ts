import type { Shipment } from "./shipments";

export const currencies = ["USD", "EUR", "GBP", "CNY", "AED", "QAR"] as const;
export const incoterms = ["FOB", "CFR", "CIF"] as const;
export type InvoiceEntry = { number: string; amount: number | null };
export type ShipmentFinance = {
  invoices: InvoiceEntry[];
  invoiceCount?: number | null;
  historicalInvoiceTotal?: number | null;
  historicalForeignCif?: number | null;
  currency: string;
  exchangeRate: number | null;
  incoterm: string;
  freight: number | null;
  qTerminalsOverride?: number | null;
  doCharges?: number | null;
  cciaCharges?: number | null;
  additionalCharges?: number | null;
  actualExpenses?: number | null;
};

export function shipmentFinance(shipment: Pick<Shipment, "finance" | "invoiceItems" | "invoiceAmountUsd">): ShipmentFinance {
  return shipment.finance ?? {
    invoices: (shipment.invoiceItems ?? []).map((item) => ({ number: item.number, amount: item.amountUsd })),
    historicalInvoiceTotal: shipment.invoiceAmountUsd,
    currency: "USD", exchangeRate: 3.64, incoterm: "CFR", freight: null,
  };
}

const rounded = (amount: number) => Math.round((amount + Number.EPSILON * amount * 4) * 100) / 100;
const sum = (values: (number | null | undefined)[]) => values.reduce<number>((total, value) => total + (value ?? 0), 0);

function invoiceLegalization(value: number) {
  if (value <= 0) return 0;
  if (value <= 15_000) return 500;
  if (value <= 100_000) return 1_000;
  if (value <= 250_000) return 2_500;
  if (value <= 1_000_000) return 5_000;
  return rounded(value * 0.006);
}

export function calculateRegisterFinance(input: Pick<Shipment,
  "finance" | "invoiceItems" | "invoiceAmountUsd" | "cargo" | "shipmentMode" | "freightUnits" | "containerCounts" | "cargoQuantity"
>) {
  const f = shipmentFinance(input);
  const amounts = f.invoices.map(({ amount }) => amount);
  const invoiceTotal = amounts.some((amount) => amount != null) ? rounded(sum(amounts)) : f.historicalInvoiceTotal ?? null;
  const invoiceCount = f.invoiceCount ?? (f.invoices.length || null);
  const fx = f.exchangeRate && f.exchangeRate > 0 ? f.exchangeRate : null;
  const invoiceQar = invoiceTotal != null && fx != null ? rounded(invoiceTotal * fx) : null;
  const foreignCif = invoiceTotal == null ? null : f.incoterm === "CIF" ? invoiceTotal
    : f.incoterm === "CFR" ? invoiceTotal * 1.01
    : f.incoterm === "FOB" ? f.freight == null ? null : (invoiceTotal + f.freight) * 1.01
    : f.historicalForeignCif ?? null;
  const cif = foreignCif != null && fx != null ? rounded(foreignCif * fx) : null;
  const duty = cif == null ? null : rounded(cif * .05);
  const legalization = amounts.map((amount) => {
    if (amount == null || cif == null || !invoiceTotal || fx == null) return null;
    if (f.incoterm === "CIF") return invoiceLegalization(amount * fx);
    if (f.incoterm === "CFR") return invoiceLegalization(amount * 1.01 * fx);
    if (f.incoterm === "FOB") return invoiceLegalization((amount + (f.freight ?? 0) * amount / invoiceTotal) * 1.01 * fx);
    return invoiceLegalization(cif * amount / invoiceTotal);
  });
  const coo = invoiceCount == null ? null : invoiceCount * 150;
  const mode = input.shipmentMode;
  const containers = input.freightUnits ?? (input.containerCounts ? input.containerCounts.twenty + input.containerCounts.forty : null);
  const bayan = mode ? 250 : null;
  const additionalContainers = !mode ? null : mode !== "Container" ? 0
    : containers == null ? null : Math.min(Math.max(containers - 1, 0) * 50, 250);
  const certificates = input.cargo === "Spare Parts" ? 0
    : input.cargo === "Vehicles" && input.cargoQuantity != null ? input.cargoQuantity * 50 : null;
  const qTerminals = f.qTerminalsOverride !== undefined ? f.qTerminalsOverride
    : mode === "Container" && containers != null ? containers * 50
    : mode === "RORO" && input.cargoQuantity != null ? input.cargoQuantity * 250
    : mode === "Air" || mode === "Land" ? 0 : null;
  const total = duty == null ? null : rounded(sum([duty, coo, ...legalization, bayan, additionalContainers, certificates,
    qTerminals, f.doCharges, f.cciaCharges, f.additionalCharges]));
  return { invoiceTotal, invoiceCount, invoiceQar, foreignCif, cif, duty, legalization, coo, bayan, additionalContainers, certificates, qTerminals, total };
}
