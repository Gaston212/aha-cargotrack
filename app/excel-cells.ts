export type WorkbookCell = string | number | boolean | Date | null;

export function excelDate(value: unknown): string {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  if (typeof value === "number" && value > 20_000 && value < 100_000) {
    return new Date(Math.round((value - 25569) * 86_400_000)).toISOString().slice(0, 10);
  }
  const raw = String(value ?? "").trim();
  const local = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const iso = local ? `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}` : raw;
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso ? iso : "";
}

export function excelNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value).trim().replace(/,/g, "");
  return /^[-+]?\d+(\.\d+)?$/.test(text) && Number.isFinite(Number(text)) ? Number(text) : null;
}

export function excelHeaders(row: unknown[] = []) {
  return row.map((value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, ""));
}
