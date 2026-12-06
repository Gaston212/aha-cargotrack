import { calculateRegisterFinance, shipmentFinance } from "./shipment-finance";
import type { Shipment } from "./shipments";

export type EstimatedFundInputs = Pick<Shipment,
  "cargo" | "shipmentMode" | "cargoQuantity" | "freightUnits" | "containerCounts" | "invoiceAmountUsd" | "invoiceItems" | "finance"
>;

export function calculateEstimatedFund(input: EstimatedFundInputs) {
  const f = shipmentFinance(input);
  const result = calculateRegisterFinance(input);
  if (result.cif == null || result.duty == null || result.total == null) return null;
  const entries: [string, number | null | undefined][] = [
    ["COO Legalization", result.coo],
    ...result.legalization.map((fee, index): [string, number | null] => [`Invoice ${index + 1} Legalization`, fee]),
    ["Bayan Fee", result.bayan], ["Additional Container Fee", result.additionalContainers],
    ["Traffic Certificates", result.certificates], ["QTerminals Charges", result.qTerminals], ["DO Charges", f.doCharges],
    ["QT CCIA Charges", f.cciaCharges], ["Additional Charges", f.additionalCharges],
  ];
  return { cif: result.cif, duty: result.duty, total: result.total,
    fees: entries.flatMap(([label, amount]) => amount == null ? [] : [{ label, amount }]) };
}
