"use client";

import { useState } from "react";
import { clearanceStates, isDischarged, shipmentModes, shipmentStates, shipmentImportMissing, shipmentIntermediatePorts, type Shipment, type ShipmentSnapshot } from "./shipments";

const columns = [
  "Shipment Status", "Clearance", "Brand", "Model", "Product Type", "Quantity", "Shipment Mode", "Units Count",
  "BL Number", "Booking Ref", "Shipping Line", "Carrier", "IMO Number", "POL", "POD", "ETA (YYYY-MM-DD)",
  "Discharge Date ATD (YYYY-MM-DD)", "Invoice No", "Invoice Number", "Foreign Amount USD", "Original Docs (Yes/No)", "CAN Received (Yes/No)", "Notes", "Invoices (USD Amounts)",
  "Intermediate Ports", "Intermediate Port ETAs (YYYY-MM-DD)", "Container Size", "Container Numbers", "VINs",
];

const legacyHeaders: Record<string, string> = {
  "Shipment Status": "Status",
  "IMO Number": "IMO",
  "ETA (YYYY-MM-DD)": "ETA",
  "Discharge Date ATD (YYYY-MM-DD)": "ATD",
  "Invoice Number": "Invoices (Numbers)",
  "Foreign Amount USD": "Foreign Amount (USD)",
  "Original Docs (Yes/No)": "Docs Received",
  "CAN Received (Yes/No)": "CAN Received",
};

type WorkbookCell = string | number | boolean | Date | null;

export function prepareShipmentWorkbook(rows: WorkbookCell[][]) {
  const header = rows[0].map((cell) => String(cell ?? "").trim().toLowerCase());
  const positions = columns.map((column) => {
    const index = header.indexOf(column.toLowerCase());
    return index >= 0 ? index : header.indexOf(legacyHeaders[column]?.toLowerCase() ?? "");
  });
  const primaryInvoiceIndex = header.indexOf("invoice no");
  const result = shipmentSpreadsheetRows(rows, []);
  return {
    shipments: [columns, ...rows.slice(1).map((row) => positions.map((index, column) => {
      const sourceValue = index < 0 ? null : row[index] ?? null;
      const value = columns[column] === "Invoice Number" && !sourceValue
        ? row[primaryInvoiceIndex] ?? null : sourceValue;
      return value instanceof Date ? xlsxDate(value) : value;
    }))],
    checks: [...result.incomplete, ...result.rejected],
  };
}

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

export function shipmentSpreadsheetRows(rows: unknown[][], existing: Shipment[], acceptMissing = false) {
  const headers = (rows[0] ?? []).map((cell) => String(cell ?? "").trim().toLowerCase());
  if (!headers.includes("brand") || !headers.includes("product type") || !headers.includes("quantity")) {
    throw new Error("Use the exported shipment workbook or the AHA ShipTrack template with Brand, Product Type and Quantity headers.");
  }
  if (rows.length > 1001) throw new Error("Import up to 1,000 shipments per workbook.");
  const seen = new Set(existing.map((shipment) => keyFor(shipment.billOfLading, shipment.cargoQuantity)).filter(Boolean));
  const shipments: ShipmentSnapshot[] = [];
  const rejected: string[] = [];
  const incomplete: string[] = [];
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
    const size = text("Container Size");
    const mixedSizes = size.match(/^20 ft:\s*(\d+)\s*\/\s*40 ft:\s*(\d+)$/i);
    const issues = [
      ...(cargo && !["Vehicles", "Spare Parts"].includes(cargo) ? ["Product Type must be Vehicles or Spare Parts"] : []),
      ...(text("Quantity") && (!Number.isSafeInteger(cargoQuantity) || cargoQuantity < 1) ? ["Quantity must be a positive whole number"] : []),
      ...(size && !/^(?:20|40)(?:\s*ft)?$/i.test(size) && !mixedSizes ? ["Container Size must be 20 ft or 40 ft"] : []),
      ...(!state ? [`Unknown Shipment Status “${text("Shipment Status", "Status")}”`] : []),
      ...(text("ETA (YYYY-MM-DD)", "ETA") && !eta ? ["Invalid ETA date (use YYYY-MM-DD)"] : []),
      ...(text("Discharge Date ATD (YYYY-MM-DD)", "ATD") && !dischargedOn ? ["Invalid discharge date (ATD; use YYYY-MM-DD)"] : []),
    ];
    const splitRows = (value: string) => value ? value.split(/\r?\n/).map((line) => line.trim()) : [];
    const portNames = splitRows(text("Intermediate Ports"));
    const portDates = splitRows(text("Intermediate Port ETAs (YYYY-MM-DD)"));
    const route = Array.from({ length: Math.max(portNames.length, portDates.length) }, (_, i) => ({
      port: portNames[i] || "", rawEta: portDates[i] || "", eta: xlsxDate(portDates[i]),
    }));
    if (route.some(({ port, rawEta }) => !port && rawEta)) issues.push("An intermediate port ETA has no port name");
    if (route.some(({ rawEta, eta }) => rawEta && !eta)) issues.push("Invalid intermediate port ETA date (use YYYY-MM-DD)");
    if (!state || issues.length) {
      rejected.push(`Row ${index + 2}: ${issues.join("; ")}.`);
      continue;
    }
    const missing = shipmentImportMissing({
      brand, model, cargo, cargoQuantity: cargoQuantity || null, state, dischargedOn,
      origin: "", destination: "", destinationCountry: "QA", carrier: "", eta, intermediatePorts: route.filter(({ port }) => port),
    });
    if (missing.length && !acceptMissing) {
      incomplete.push(`Row ${index + 2}: missing ${missing.join(", ")}.`);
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
    const invoiceNumbers = String(read("Invoice Number", "Invoices (Numbers)") ?? "").split(/\r?\n/);
    const invoiceAmounts = String(read("Invoices (USD Amounts)") ?? "").split(/\r?\n/);
    const invoiceItems = Array.from({ length: Math.max(invoiceNumbers.length, invoiceAmounts.length) }, (_, position) => ({
      number: invoiceNumbers[position]?.trim() ?? "", amountUsd: parseInvoiceAmount(invoiceAmounts[position] ?? ""),
    })).filter(({ number, amountUsd }) => number || amountUsd != null);
    if (!invoiceItems.length && invoiceNumber) invoiceItems.push({ number: invoiceNumber, amountUsd: legacyInvoiceAmount });
    if (invoiceItems.length === 1 && invoiceItems[0].amountUsd == null) invoiceItems[0].amountUsd = legacyInvoiceAmount;
    const invoiceAmountUsd = invoiceItems.length
      ? (Number(invoiceItems.reduce((sum, item) => sum + (item.amountUsd ?? 0), 0).toFixed(2)) || legacyInvoiceAmount)
      : legacyInvoiceAmount;
    const units = Number(text("Units Count"));
    const pod = text("POD");
    const vesselImo = text("IMO Number", "IMO");
    const clearanceText = text("Clearance");
    const clearance = Object.entries(clearanceStates).find(([, label]) => label === clearanceText)?.[0] as Shipment["clearance"];
    const mode = shipmentModes.find((mode) => mode === text("Shipment Mode")) ?? "Container";
    const hasUnits = Number.isSafeInteger(units) && units > 0;
    const twenty = /^20(?:\s*ft)?$/i.test(size);
    const counts = mixedSizes ? { twenty: Number(mixedSizes[1]), forty: Number(mixedSizes[2]) }
      : hasUnits ? { twenty: twenty ? units : 0, forty: twenty ? 0 : units } : null;
    const identifiers = (name: string) => [...new Set(text(name).toUpperCase().split(/[\s,;]+/).filter(Boolean))];
    const validContainers = identifiers("Container Numbers");
    const validVins = identifiers("VINs");
    if (validContainers.some((id) => !/^[A-Z]{3}[UJZ]\d{7}$/.test(id)) || validVins.some((id) => !/^[A-HJ-NPR-Z0-9]{17}$/.test(id))) {
      if (key) seen.delete(key);
      const fields = [validContainers.some((id) => !/^[A-Z]{3}[UJZ]\d{7}$/.test(id)) && "Container Numbers",
        validVins.some((id) => !/^[A-HJ-NPR-Z0-9]{17}$/.test(id)) && "VINs"].filter(Boolean).join(", ");
      rejected.push(`Row ${index + 2}: invalid ${fields}.`);
      continue;
    }
    shipments.push({
      brand, model, cargo, cargoQuantity: cargoQuantity || null, billOfLading, state, eta, dischargedOn: isDischarged(state) ? dischargedOn : "",
      clearance: state === "port" ? clearance : undefined,
      shipmentMode: mode,
      freightUnits: hasUnits ? units : null,
      containerCounts: mode === "Container" ? counts : null,
      intermediatePorts: route.filter(({ port }) => port).map(({ port, eta }) => ({ port, eta })),
      containerNumbers: validContainers, vinNumbers: validVins,
      origin: text("POL"), destination: !pod || /hamad/i.test(pod) ? "Hamad Port" : pod, destinationCountry: "QA",
      carrier: text("Carrier", "Carrier / Agent"), shippingLine: text("Shipping Line", "Shipping Line (Local Agent)"), bookingReference: text("Booking Ref"),
      vesselImo: /^\d{7}$/.test(vesselImo) ? vesselImo : "",
      notes: text("Notes"), invoiceAmountUsd,
      invoiceItems,
      originalDocumentsReceived: /^yes$/i.test(text("Original Docs (Yes/No)", "Docs Received")),
      canReceived: /^yes$/i.test(text("CAN Received (Yes/No)", "CAN Received")),
    });
  }
  return { shipments, rejected, incomplete };
}

function excelContainerSize(shipment: Shipment) {
  if ((shipment.shipmentMode ?? "Container") !== "Container") return "";
  const { twenty = 0, forty = 0 } = shipment.containerCounts ?? {};
  if (twenty && forty) return `20 ft: ${twenty} / 40 ft: ${forty}`;
  return twenty ? "20 ft" : "40 ft";
}

export async function downloadShipmentTemplate() {
  const template = document.createElement("a");
  template.href = "/templates/AHA-CargoTrack-Import-Template.xlsx";
  template.download = "AHA-CargoTrack-Import-Template.xlsx";
  template.click();
}

export function ShipmentSpreadsheet({ filtered, all, canEdit, onImport }: {
  filtered: Shipment[]; all: Shipment[]; canEdit: boolean;
  onImport: (snapshots: ShipmentSnapshot[]) => Promise<boolean>;
}) {
  const [rows, setRows] = useState<WorkbookCell[][] | null>(null);
  const [acceptMissing, setAcceptMissing] = useState(false);
  const normalPreview = rows && shipmentSpreadsheetRows(rows, all);
  const preview = rows && acceptMissing ? shipmentSpreadsheetRows(rows, all, true) : normalPreview;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function read(file?: File) {
    if (!file) return;
    setRows(null); setAcceptMissing(false); setMessage(""); setBusy(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("Choose an Excel file of 10 MB or less.");
      const { default: readExcel } = await import("read-excel-file/browser");
      const sheets = await readExcel(file);
      const next = sheets[0]?.data ?? [];
      shipmentSpreadsheetRows(next, all);
      setRows(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not read the Excel file.");
    } finally { setBusy(false); }
  }

  async function downloadPrepared() {
    if (!rows) return;
    setMessage(""); setBusy(true);
    try {
      const { default: writeExcel } = await import("write-excel-file/browser");
      const prepared = prepareShipmentWorkbook(rows);
      await writeExcel([
        { sheet: "Shipments", data: prepared.shipments },
        { sheet: "Needs Review", data: [["Import review"], ...prepared.checks.map((check) => [check])] },
        { sheet: "Original Register", data: rows.map((row) => row.map((value) => value instanceof Date ? xlsxDate(value) : value)) },
      ]).toFile("AHA-CargoTrack-Prepared-Shipments.xlsx");
    } catch { setMessage("Could not prepare the workbook."); }
    finally { setBusy(false); }
  }

  async function download() {
    setMessage(""); setBusy(true);
    try {
      const { default: writeExcel } = await import("write-excel-file/browser");
      await writeExcel([columns, ...filtered.map((shipment) => [
        shipmentStates[shipment.state], shipment.clearance ? clearanceStates[shipment.clearance] : "", shipment.brand ?? "", shipment.model ?? "",
        shipment.cargo, shipment.cargoQuantity ?? null, shipment.shipmentMode ?? "Container", shipment.freightUnits ?? null, shipment.billOfLading ?? "",
        shipment.bookingReference ?? "", shipment.shippingLine ?? "", shipment.carrier, shipment.vesselImo ?? "", shipment.origin, shipment.destination,
        shipment.eta, shipment.dischargedOn ?? "", shipment.invoiceItems?.[0]?.number ?? "",
        shipment.invoiceItems?.map((item) => item.number).join("\n") ?? "", shipment.invoiceAmountUsd ?? null,
        shipment.originalDocumentsReceived ? "Yes" : "No", shipment.canReceived ? "Yes" : "No", shipment.notes ?? "",
        shipment.invoiceItems?.map((item) => item.amountUsd ?? "").join("\n") ?? "",
        shipmentIntermediatePorts(shipment).map(({ port }) => port).join("\n"),
        shipmentIntermediatePorts(shipment).map(({ eta }) => eta).join("\n"),
        excelContainerSize(shipment),
        shipment.containerNumbers?.join("\n") ?? "", shipment.vinNumbers?.join("\n") ?? "",
      ])]).toFile("AHA-CargoTrack-Shipments.xlsx");
    } catch { setMessage("Could not export the workbook."); }
    finally { setBusy(false); }
  }

  return <div className="shipment-excel">
    <div className="intake-actions">
      <button className="detail-button" type="button" disabled={busy} onClick={() => void download()}>Export Excel</button>
      <button type="button" className="detail-button" onClick={downloadShipmentTemplate}>Download Excel template</button>
      {canEdit && <label className="intake-file detail-button">Preview Excel import<input type="file" accept=".xlsx" disabled={busy}
        onChange={(event) => { void read(event.target.files?.[0]); event.target.value = ""; }} /></label>}
    </div>
    {message && <p role="status">{message}</p>}
    {preview && <div className="intake-review">
      <p>{preview.shipments.length} ready to import · {preview.rejected.length + preview.incomplete.length} skipped</p>
      {!!normalPreview?.incomplete.length && <>
        <details open><summary>Missing fields by row</summary><ul>{normalPreview.incomplete.map((entry) => <li key={entry}>{entry}</li>)}</ul></details>
        <label className="intake-check"><input type="checkbox" checked={acceptMissing} disabled={busy}
          onChange={(event) => setAcceptMissing(event.target.checked)} /> Accept shipments with missing fields</label>
      </>}
      {!!preview.rejected.length && <details open><summary>Other skipped rows</summary><ul>{preview.rejected.map((entry) => <li key={entry}>{entry}</li>)}</ul></details>}
      <div className="intake-actions">
        <button type="button" className="detail-button" onClick={() => setRows(null)} disabled={busy}>Cancel</button>
        <button type="button" className="detail-button" onClick={() => void downloadPrepared()} disabled={busy}>Download prepared workbook</button>
        <button type="button" className="detail-button save-eta" disabled={busy || !preview.shipments.length} onClick={async () => {
          setBusy(true);
          try {
            if (await onImport(preview.shipments)) { setMessage(`Imported ${preview.shipments.length} shipments.`); setRows(null); }
          } finally { setBusy(false); }
        }}>Import shipments</button>
      </div>
    </div>}
  </div>;
}
