"use client";

import { useState } from "react";
import { clearanceStates, isDischarged, shipmentModes, shipmentStates, type Shipment, type ShipmentSnapshot } from "./shipments";

const columns = [
  "Shipment Status", "Clearance", "Brand", "Model", "Product Type", "Quantity", "Shipment Mode", "Units Count",
  "BL Number", "Booking Ref", "Shipping Line", "Carrier", "IMO Number", "POL", "POD", "ETA (YYYY-MM-DD)",
  "Discharge Date ATD (YYYY-MM-DD)", "Invoice No", "Foreign Amount USD", "Original Docs (Yes/No)", "CAN Received (Yes/No)", "Notes", "Invoices (Numbers)", "Invoices (USD Amounts)",
];

const keyFor = (bill?: string, quantity?: number | null) =>
  bill && quantity ? `${bill.replace(/\s/g, "").toUpperCase()}:${quantity}` : "";

function xlsxDate(value: unknown) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number" && value > 20_000 && value < 100_000) return new Date(Math.round((value - 25569) * 86_400_000)).toISOString().slice(0, 10);
  const text = String(value ?? "").trim();
  const local = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const iso = local ? `${local[3]}-${local[2]}-${local[1]}` : text;
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso ? iso : "";
}

export function shipmentSpreadsheetRows(rows: unknown[][], existing: Shipment[]) {
  const headers = (rows[0] ?? []).map((cell) => String(cell ?? "").trim().toLowerCase());
  if (!headers.includes("brand") || !headers.includes("product type") || !headers.includes("quantity")) {
    throw new Error("Use the exported shipment workbook or the AHA ShipTrack template with Brand, Product Type and Quantity headers.");
  }
  if (rows.length > 1001) throw new Error("Import up to 1,000 shipments per workbook.");
  const seen = new Set(existing.map((shipment) => keyFor(shipment.billOfLading, shipment.cargoQuantity)).filter(Boolean));
  const shipments: ShipmentSnapshot[] = [];
  const rejected: string[] = [];
  for (const [index, row] of rows.slice(1).entries()) {
    if (!row.some((cell) => cell != null && cell !== "")) continue;
    const read = (...keys: string[]) => {
      const key = keys.map((item) => headers.indexOf(item.toLowerCase())).find((column) => column >= 0);
      return key === undefined ? null : row[key];
    };
    const text = (...keys: string[]) => String(read(...keys) ?? "").trim();
    const brand = text("Brand"), cargo = text("Product Type"), model = text("Model");
    const cargoQuantity = Number(text("Quantity"));
    const billOfLading = text("BL Number");
    const stateText = text("Shipment Status", "Status").toLowerCase();
    const discharge = read("Discharge Date ATD (YYYY-MM-DD)", "ATD");
    const dischargedOn = xlsxDate(discharge);
    const knownState = Object.entries(shipmentStates).find(([key, label]) => key === stateText || label.toLowerCase() === stateText)?.[0] as Shipment["state"] | undefined;
    const legacyState = /^(?:arrived(?: at port)?|berthed(?: at port)?|at port)$/.test(stateText);
    const state = knownState ?? (legacyState || !stateText ? (dischargedOn ? "port" : "transit") : "");
    const etaValue = read("ETA (YYYY-MM-DD)", "ETA");
    const eta = xlsxDate(etaValue);
    if (!brand || !["Vehicles", "Spare Parts"].includes(cargo) || (cargo === "Vehicles" && !model)
      || !Number.isSafeInteger(cargoQuantity) || cargoQuantity < 1 || !state || (isDischarged(state) && !dischargedOn)
      || (etaValue && !eta) || (discharge && !dischargedOn)) {
      rejected.push(`Row ${index + 2}: check cargo, quantity, status and dates.`);
      continue;
    }
    const key = keyFor(billOfLading, cargoQuantity);
    if (key && seen.has(key)) { rejected.push(`Row ${index + 2}: matching B/L and quantity already exists.`); continue; }
    if (key) seen.add(key);

    const parseInvoiceAmount = (value: string) => {
      const amount = Number(value.replace(/[, ]/g, ""));
      return Number.isFinite(amount) && amount > 0 ? amount : null;
    };
    const invoiceNumber = text("Invoice No");
    const legacyInvoiceAmount = parseInvoiceAmount(text("Foreign Amount USD", "Foreign Amount (USD)"));
    const invoiceNumbers = String(read("Invoices (Numbers)") ?? "").split(/\r?\n/);
    const invoiceAmounts = String(read("Invoices (USD Amounts)") ?? "").split(/\r?\n/);
    const invoiceItems = Array.from({ length: Math.max(invoiceNumbers.length, invoiceAmounts.length) }, (_, position) => ({
      number: invoiceNumbers[position]?.trim() ?? "", amountUsd: parseInvoiceAmount(invoiceAmounts[position] ?? ""),
    })).filter(({ number, amountUsd }) => number || amountUsd != null);
    if (!invoiceItems.length && invoiceNumber) invoiceItems.push({ number: invoiceNumber, amountUsd: legacyInvoiceAmount });
    const invoiceAmountUsd = invoiceItems.length
      ? (Number(invoiceItems.reduce((sum, item) => sum + (item.amountUsd ?? 0), 0).toFixed(2)) || null)
      : legacyInvoiceAmount;
    const units = Number(text("Units Count"));
    const pod = text("POD");
    const vesselImo = text("IMO Number", "IMO");
    const clearanceText = text("Clearance");
    const clearance = Object.entries(clearanceStates).find(([, label]) => label === clearanceText)?.[0] as Shipment["clearance"];
    shipments.push({
      brand, model, cargo, cargoQuantity, billOfLading, state, eta, dischargedOn: isDischarged(state) ? dischargedOn : "",
      clearance: state === "port" ? clearance : undefined,
      shipmentMode: shipmentModes.find((mode) => mode === text("Shipment Mode")) ?? "Container",
      freightUnits: Number.isSafeInteger(units) && units > 0 ? units : null,
      origin: text("POL"), destination: !pod || /hamad/i.test(pod) ? "Hamad Port" : pod, destinationCountry: "QA",
      carrier: text("Carrier", "Carrier / Agent"), shippingLine: text("Shipping Line", "Shipping Line (Local Agent)"), bookingReference: text("Booking Ref"),
      vesselImo: /^\d{7}$/.test(vesselImo) ? vesselImo : "",
      notes: text("Notes"), invoiceAmountUsd,
      invoiceItems,
      originalDocumentsReceived: /^yes$/i.test(text("Original Docs (Yes/No)", "Docs Received")),
      canReceived: /^yes$/i.test(text("CAN Received (Yes/No)", "CAN Received")),
    });
  }
  return { shipments, rejected };
}

export async function downloadShipmentTemplate() {
  const { default: writeExcel } = await import("write-excel-file/browser");
  await writeExcel([columns]).toFile("AHA-ShipTrack-Shipment-Import-Template.xlsx");
}

export function ShipmentSpreadsheet({ filtered, all, canEdit, onImport }: {
  filtered: Shipment[]; all: Shipment[]; canEdit: boolean;
  onImport: (snapshots: ShipmentSnapshot[]) => Promise<boolean>;
}) {
  const [preview, setPreview] = useState<ReturnType<typeof shipmentSpreadsheetRows> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function read(file?: File) {
    if (!file) return;
    setPreview(null); setMessage(""); setBusy(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("Choose an Excel file of 10 MB or less.");
      const { default: readExcel } = await import("read-excel-file/browser");
      const sheets = await readExcel(file);
      setPreview(shipmentSpreadsheetRows(sheets[0]?.data ?? [], all));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not read the Excel file.");
    } finally { setBusy(false); }
  }

  async function download() {
    setMessage(""); setBusy(true);
    try {
      const { default: writeExcel } = await import("write-excel-file/browser");
      await writeExcel([columns, ...filtered.map((shipment) => [
        shipmentStates[shipment.state], shipment.clearance ? clearanceStates[shipment.clearance] : "", shipment.brand ?? "", shipment.model ?? "",
        shipment.cargo, shipment.cargoQuantity ?? null, shipment.shipmentMode ?? "Container", shipment.freightUnits ?? null, shipment.billOfLading ?? "",
        shipment.bookingReference ?? "", shipment.shippingLine ?? "", shipment.carrier, shipment.vesselImo ?? "", shipment.origin, shipment.destination,
        shipment.eta, shipment.dischargedOn ?? "", shipment.invoiceItems?.[0]?.number ?? "", shipment.invoiceAmountUsd ?? null,
        shipment.originalDocumentsReceived ? "Yes" : "No", shipment.canReceived ? "Yes" : "No", shipment.notes ?? "",
        shipment.invoiceItems?.map((item) => item.number).join("\n") ?? "",
        shipment.invoiceItems?.map((item) => item.amountUsd ?? "").join("\n") ?? "",
      ])]).toFile("AHA-CargoTrack-Shipments.xlsx");
    } catch { setMessage("Could not export the workbook."); }
    finally { setBusy(false); }
  }

  return <div className="shipment-excel">
    <div className="intake-actions">
      <button className="detail-button" type="button" disabled={busy} onClick={() => void download()}>Export Excel</button>
      {canEdit && <label className="intake-file detail-button">Preview Excel import<input type="file" accept=".xlsx" disabled={busy}
        onChange={(event) => { void read(event.target.files?.[0]); event.target.value = ""; }} /></label>}
    </div>
    {message && <p role="status">{message}</p>}
    {preview && <div className="intake-review">
      <p>{preview.shipments.length} ready to import · {preview.rejected.length} skipped</p>
      {!!preview.rejected.length && <details><summary>Review skipped rows</summary><ul>{preview.rejected.map((entry) => <li key={entry}>{entry}</li>)}</ul></details>}
      <div className="intake-actions">
        <button type="button" className="detail-button" onClick={() => setPreview(null)} disabled={busy}>Cancel</button>
        <button type="button" className="detail-button save-eta" disabled={busy || !preview.shipments.length} onClick={async () => {
          setBusy(true);
          try {
            if (await onImport(preview.shipments)) { setMessage(`Imported ${preview.shipments.length} shipments.`); setPreview(null); }
          } finally { setBusy(false); }
        }}>Import shipments</button>
      </div>
    </div>}
  </div>;
}
