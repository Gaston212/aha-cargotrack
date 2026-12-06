import { excelDate, excelHeaders, excelNumber, type WorkbookCell } from "./excel-cells";
import { calculateRegisterFinance, currencies, incoterms, shipmentFinance, type InvoiceEntry } from "./shipment-finance";
import { shipmentModes, shipmentStates, type Shipment, type ShipmentSnapshot } from "./shipments";

export const masterColumns = [
  "Shipment ID", "Brand / Supplier", "Product Type", "Model", "Model Quantity", "QTY", "Shipment Mode", "CNTRS", "Container Size",
  "BL Number", "Shipping Line", "Freight Forwarder", "POL", "POD", "IMO", "ETA", "ATA", "Shipment Status", "No. of Invoices",
  "Invoice 1 No.", "Invoice 2 No.", "Incoterm", "Invoice 1 Amount", "Invoice 2 Amount", "Currency", "Total Invoice Amount",
  "Exchange Rate", "Total Invoice Amount (QAR)", "Freight Amount", "Foreign CIF Amount", "Total CIF (QAR)", "Customs Duty (5%)",
  "COO Legalization", "Invoice 1 Legalization", "Invoice 2 Legalization", "Bayan Fee", "Additional Container Fee", "Traffic Certificates",
  "QTerminals Charges", "DO Charges", "QT CCIA Charges", "Additional Charges", "Total Estimated Fund (QAR)", "Actual Local Expenses (QAR)", "Notes",
];

export const isMasterRegister = (rows: unknown[][]) => excelHeaders(rows[0]).includes("brandsupplier");

export function readMasterRegister(rows: unknown[][], extra: unknown[][], previous: Shipment[]) {
  const shipments: ShipmentSnapshot[] = [];
  const rejected: string[] = [];
  const headers = excelHeaders(rows[0]);
  if (["brandsupplier", "producttype", "qty", "shipmentmode"].some((header) => !headers.includes(header))) {
    throw new Error("Use the master register template with Brand / Supplier, Product Type, QTY and Shipment Mode.");
  }
  if (rows.length > 1001) throw new Error("Import up to 1,000 shipments per workbook.");
  const extras = new Map<string, { position: number; item: InvoiceEntry }[]>();
  const extraHeader = excelHeaders(extra[0]);
  for (const [index, row] of extra.slice(1).entries()) {
    if (!row.some((value) => value != null && value !== "")) continue;
    const id = String(row[extraHeader.indexOf("shipmentid")] ?? "").trim().toUpperCase();
    const position = excelNumber(row[extraHeader.indexOf("invoiceposition")]);
    const number = String(row[extraHeader.indexOf("invoicenumber")] ?? "").trim();
    const amount = excelNumber(row[extraHeader.indexOf("invoiceamount")]);
    const entries = extras.get(id) ?? [];
    if (!id || position == null || !Number.isSafeInteger(position) || position < 3 || entries.some((entry) => entry.position === position)) {
      rejected.push(`Additional Invoices row ${index + 2}: invalid shipment or invoice position.`);
      continue;
    }
    entries.push({ position, item: { number, amount } });
    extras.set(id, entries);
  }
  const seen = new Set(previous.map((shipment) => (shipment.masterId || shipment.reference).trim().toUpperCase()));
  const workbookIds = new Set<string>();
  for (const [index, row] of rows.slice(1).entries()) {
    if (!row.some((value) => value != null && value !== "")) continue;
    const read = (key: string) => row[headers.indexOf(key)];
    const text = (key: string) => String(read(key) ?? "").trim();
    const number = (key: string) => excelNumber(read(key));
    const masterId = text("shipmentid");
    const normalizedId = masterId.toUpperCase();
    if (normalizedId === "EXAMPLE") continue;
    workbookIds.add(normalizedId);
    const brand = text("brandsupplier");
    const cargo = ["Vehicles", "Spare Parts"].find((value) => value.toLowerCase() === text("producttype").toLowerCase());
    const shipmentMode = shipmentModes.find((mode) => mode.toLowerCase() === text("shipmentmode").toLowerCase());
    const stateText = text("shipmentstatus").toLowerCase();
    const state = (Object.keys(shipmentStates) as Shipment["state"][]).find((key) => shipmentStates[key].toLowerCase() === stateText) ?? (!stateText ? "transit" : undefined);
    const model = text("model");
    const modelNames = model.split(/\s+\/\s+/);
    const qty = number("qty");
    const modelQuantities = text("modelquantity").split("/").map(excelNumber);
    const hasModelQuantities = Boolean(text("modelquantity"));
    const models = cargo === "Vehicles" && hasModelQuantities && modelNames.length === modelQuantities.length
      && modelNames.every(Boolean) && modelQuantities.every((value) => value != null && Number.isSafeInteger(value) && value > 0)
      ? modelNames.map((name, position) => ({ model: name, quantity: modelQuantities[position]! })) : undefined;
    const vesselImo = text("imo") || text("imonumber") || text("vesselimo");
    const eta = excelDate(read("eta"));
    const ata = excelDate(read("ata"));
    const size = text("containersize").toUpperCase();
    const cntrs = number("cntrs");
    const currency = text("currency").toUpperCase() || "USD";
    const incoterm = text("incoterm").toUpperCase();
    const exchangeRate = number("exchangerate") ?? (currency === "USD" ? 3.64 : currency === "QAR" ? 1 : null);
    const errors = [
      !brand && "missing Brand / Supplier", !cargo && "unknown Product Type", !shipmentMode && "unknown Shipment Mode", !state && "unknown Shipment Status",
      Boolean(masterId && seen.has(normalizedId)) && "Shipment ID already exists",
      (Boolean(text("qty")) && (qty == null || !Number.isSafeInteger(qty) || qty <= 0)) && "invalid QTY",
      (cargo === "Vehicles" && (!qty || !model || ((hasModelQuantities || modelNames.length > 1) && (!models || models.reduce((sum, item) => sum + item.quantity, 0) !== qty)))) && "model quantities must match QTY",
      Boolean(vesselImo && !/^\d{7}$/.test(vesselImo)) && "IMO must contain seven digits",
      Boolean(text("eta") && !eta) && "invalid ETA", Boolean(text("ata") && !ata) && "invalid ATA",
      Boolean(size && !["20 FT", "40 FT"].includes(size)) && "invalid Container Size",
      Boolean(text("cntrs") && (cntrs == null || !Number.isSafeInteger(cntrs) || cntrs < 1)) && "invalid CNTRS",
      !currencies.some((value) => value === currency) && "unknown currency",
      Boolean(incoterm && !incoterms.some((value) => value === incoterm)) && "invalid Incoterm",
      Boolean(text("exchangerate") && (number("exchangerate") == null || (exchangeRate ?? 0) <= 0)) && "invalid exchange rate",
    ].filter(Boolean);
    if (errors.length || !cargo || !shipmentMode || !state) {
      rejected.push(`Row ${index + 2}: ${errors.join(", ")}.`); continue;
    }
    const invoices = [1, 2].map((position): InvoiceEntry => ({ number: text(`invoice${position}no`), amount: number(`invoice${position}amount`) }));
    const additional = (extras.get(normalizedId) ?? []).sort((a, b) => a.position - b.position);
    if (additional.length) invoices.push(...additional.map(({ item }) => item));
    else while (invoices.length && !invoices.at(-1)!.number && invoices.at(-1)!.amount == null) invoices.pop();
    const freightUnits = shipmentMode === "Container" ? cntrs : null;
    const qTerminals = number("qterminalscharges");
    if (masterId) seen.add(normalizedId);
    shipments.push({
      masterId: masterId || undefined, brand, cargo, model, vehicleModels: models, cargoQuantity: qty, shipmentMode,
      freightUnits, containerCounts: freightUnits != null && size ? { twenty: size === "20 FT" ? freightUnits : 0, forty: size === "40 FT" ? freightUnits : 0 } : null,
      billOfLading: text("blnumber"), vesselImo, shippingLine: text("shippingline"), carrier: text("freightforwarder"),
      origin: text("pol"), destination: shipmentMode === "Air" || shipmentMode === "Land" ? "Qatar" : "Hamad Port", destinationCountry: "QA",
      eta, arrivedOn: ata, dischargedOn: ata, state, notes: text("notes"),
      finance: {
        invoices, invoiceCount: number("noofinvoices"), historicalInvoiceTotal: number("totalinvoiceamount"), historicalForeignCif: number("foreigncifamount"),
        currency, exchangeRate, incoterm, freight: number("freightamount"), doCharges: number("docharges"), cciaCharges: number("qtcciacharges"),
        additionalCharges: number("additionalcharges"), actualExpenses: number("actuallocalexpensesqar"),
        ...(normalizedId === "AHA-SHP-000069" ? { qTerminalsOverride: qTerminals } : {}),
      },
    });
  }
  for (const id of extras.keys()) if (!workbookIds.has(id)) rejected.push(`Additional Invoices: Shipment ID ${id} is missing from the register.`);
  return { shipments, rejected, incomplete: [] as string[] };
}

export function masterWorkbook(shipments: Shipment[]) {
  const rows: WorkbookCell[][] = [masterColumns];
  const extra: WorkbookCell[][] = [["Shipment ID", "Invoice Position", "Invoice Number", "Invoice Amount"]];
  for (const shipment of shipments) {
    const id = shipment.masterId || shipment.reference;
    const f = shipmentFinance(shipment);
    const totals = calculateRegisterFinance(shipment);
    const models = shipment.vehicleModels;
    const counts = shipment.containerCounts;
    rows.push([
      id, shipment.brand ?? "", shipment.cargo, models?.length ? models.map(({ model }) => model).join(" / ") : shipment.model ?? "",
      models?.length ? models.map(({ quantity }) => quantity).join(" / ") : shipment.cargo === "Vehicles" ? shipment.cargoQuantity ?? null : null,
      shipment.cargoQuantity ?? null, shipment.shipmentMode ?? "Container",
      shipment.shipmentMode === "Container" ? shipment.freightUnits ?? (counts ? counts.twenty + counts.forty : null) : null,
      shipment.shipmentMode === "Container" && counts ? counts.twenty ? "20 FT" : counts.forty ? "40 FT" : "" : "",
      shipment.billOfLading ?? "", shipment.shippingLine ?? "", shipment.carrier, shipment.origin, "QATAR", shipment.vesselImo ?? "",
      shipment.eta, shipment.arrivedOn || shipment.dischargedOn || "", shipmentStates[shipment.state], totals.invoiceCount,
      f.invoices[0]?.number ?? "", f.invoices[1]?.number ?? "", f.incoterm, f.invoices[0]?.amount ?? null, f.invoices[1]?.amount ?? null,
      f.currency, totals.invoiceTotal, f.exchangeRate, totals.invoiceQar, f.freight, totals.foreignCif, totals.cif, totals.duty,
      totals.coo, totals.legalization[0] ?? null, totals.legalization[1] ?? null, totals.bayan, totals.additionalContainers,
      totals.certificates, totals.qTerminals, f.doCharges ?? null, f.cciaCharges ?? null, f.additionalCharges ?? null, totals.total,
      f.actualExpenses ?? null, shipment.notes ?? "",
    ]);
    for (const [index, invoice] of f.invoices.slice(2).entries()) extra.push([id, index + 3, invoice.number, invoice.amount]);
  }
  return [{ sheet: "AHA Cargo Shipments", data: rows }, ...(extra.length > 1 ? [{ sheet: "Additional Invoices", data: extra }] : [])];
}
