import { excelDate, excelHeaders, excelNumber, type WorkbookCell } from "./excel-cells";
import type { ChequeDetails, ChequeRecord } from "./workspace-records";

const columns = ["Shipping Line", "Cheque Number", "Cheque Date", "Amount (QAR)", "Submitted By", "Recorded", "Notes"];
const detailsRow = (record: ChequeDetails): WorkbookCell[] => [
  record.shippingLine, record.number, record.date, record.amount, record.submittedBy, record.recorded ? "Yes" : "No", record.notes,
];

export function chequeWorkbook(records: ChequeRecord[], expiry: (date: string) => string, status: (date: string) => string) {
  return [
    { sheet: "Cheques", data: [["Cheque ID", ...columns, "Expiry Date", "Status"],
      ...records.map((record) => [record.id, ...detailsRow(record), expiry(record.date), status(record.date)])] },
    { sheet: "Replacement History", data: [["Cheque ID", ...columns],
      ...records.flatMap((record) => record.history.map((previous) => [record.id, ...detailsRow(previous)]))] },
  ];
}

const knownAliases = {
  id: ["chequeid", "id"], shippingLine: ["shippingline", "line"], number: ["chequenumber", "chqnumber", "chequeno", "chqno", "number", "cheque"],
  date: ["chequedate", "chqdate", "date"], amount: ["amountqar", "amount"], submittedBy: ["submittedby"], recorded: ["recorded"], notes: ["notes", "note"],
};

function readDetails(row: unknown[], headers: string[]) {
  const read = (key: keyof typeof knownAliases) => row[headers.findIndex((header) => knownAliases[key].includes(header))];
  const text = (key: keyof typeof knownAliases) => String(read(key) ?? "").trim();
  const amount = excelNumber(read("amount"));
  return {
    id: text("id"),
    details: { shippingLine: text("shippingLine"), number: text("number"), date: excelDate(read("date")), amount,
      submittedBy: text("submittedBy"), recorded: /^(yes|true|1|recorded)$/i.test(text("recorded")), notes: text("notes") } satisfies ChequeDetails,
    invalidAmount: Boolean(text("amount") && (amount == null || amount < 0)),
  };
}

export function previewCheques(rows: unknown[][], historyRows: unknown[][], existing: ChequeRecord[]) {
  const headers = excelHeaders(rows[0]);
  if (["shippingLine", "number", "date"].some((key) => !headers.some((header) => knownAliases[key as keyof typeof knownAliases].includes(header)))) {
    throw new Error("Use columns Shipping Line, Cheque Number and Cheque Date. The exported workbook also works as a template.");
  }
  const errors: string[] = [];
  const importedHistory = new Map<string, ChequeDetails[]>();
  const historyHeaders = excelHeaders(historyRows[0]);
  for (const [index, row] of historyRows.slice(1).entries()) {
    if (!row.some((value) => value != null && value !== "")) continue;
    const { id, details, invalidAmount } = readDetails(row, historyHeaders);
    if (!id || !details.number || invalidAmount) { errors.push(`Replacement history row ${index + 2}: invalid entry.`); continue; }
    importedHistory.set(id, [...(importedHistory.get(id) ?? []), details]);
  }
  const key = (record: ChequeDetails) => JSON.stringify([record.shippingLine.toLowerCase(), record.number.toLowerCase()]);
  const seen = new Set<string>();
  const seenIds = new Set<string>();
  const batch: ChequeRecord[] = [];
  for (const [index, row] of rows.slice(1).entries()) {
    if (!row.some((value) => value != null && value !== "")) continue;
    const { id, details, invalidAmount } = readDetails(row, headers);
    if (!details.number || !details.date || !details.shippingLine || invalidAmount) {
      errors.push(`Cheque row ${index + 2}: enter a number, valid cheque date, shipping line and a valid amount when applicable.`);
      continue;
    }
    const matchById = id ? existing.find((record) => record.id === id) : undefined;
    const matchByKey = existing.find((record) => key(record) === key(details));
    const match = matchById ?? matchByKey;
    if (seen.has(key(details)) || (id && seenIds.has(id)) || (matchById && matchByKey && matchById.id !== matchByKey.id)
      || (match && batch.some((record) => record.id === match.id))) {
      errors.push(`Cheque row ${index + 2}: duplicate cheque or conflicting identifier.`);
      continue;
    }
    seen.add(key(details));
    if (id) seenIds.add(id);
    const history = [...match?.history ?? []];
    for (const entry of importedHistory.get(id) ?? []) {
      if (!history.some((previous) => key(previous) === key(entry) && previous.date === entry.date)) history.push(entry);
    }
    batch.push({ ...details, id: match?.id ?? crypto.randomUUID(), history });
  }
  const updated = new Set(batch.map((record) => record.id));
  return { batch, errors, snapshot: [...existing.filter((record) => !updated.has(record.id)), ...batch] };
}
