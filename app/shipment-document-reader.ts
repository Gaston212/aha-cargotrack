export type ShipmentDocumentType = "billOfLading" | "invoice" | "vinList";

export type DocumentFields = {
  billOfLading?: string;
  bookingReference?: string;
  origin?: string;
  dischargePort?: string;
  carrier?: string;
  shippingLine?: string;
  vesselImo?: string;
  brand?: string;
  model?: string;
  cargoQuantity?: string;
  cargo?: string;
  shipmentMode?: string;
  eta?: string;
  freightUnits?: string;
  containerNumbers?: string;
  twenty?: string;
  forty?: string;
  invoiceNumber?: string;
  invoiceTotal?: string;
  invoiceCurrency?: string;
  invoiceIncoterm?: string;
  modelRows?: string;
  detectedType?: ShipmentDocumentType;
  vinNumbers?: string;
  chequeNumber?: string;
  chequeDate?: string;
  chequeAmount?: string;
};

const formLabels = /^(?:port of|place of|payment|terms|container(?: no| size)?|vessel|voyage|consignee|shipper|notify|invoice|booking|bill of lading|b\/l|b[. ]?l[. ]|date|total|currency|(?:ocean |actual |performing |contracting |sea )?carrier|shipping line|local agent|destination agent|agent at destination|forwarder|sea waybill|waybill|quantity|description|POL|POD)\b/i;

function labelledValue(text: string, label: string, matches: (value: string) => boolean = () => true) {
  const anchored = new RegExp(`^(?:${label})(?![A-Z0-9])(?:[ \\t]*[:#=–-][ \\t]*|[ \\t]+)?(.*)$`, "i");
  const rows = text.split("\n");
  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i].trim().split(/\t+| {3,}|\s+\|\s+/);
    for (let column = 0; column < cells.length; column++) {
      const match = cells[column].match(anchored);
      if (!match) continue;
      const accept = (value?: string) => value && !formLabels.test(value) && matches(value) ? value.slice(0, 110) : undefined;
      const inline = accept(match[1].trim());
      if (inline) return inline;
      const beside = cells[column + 1]?.trim();
      const nextCell = cells[column + 2]?.trim();
      const nextCells = rows.slice(i + 1, i + 3).find((row) => row.trim())?.trim().split(/\t+| {3,}|\s+\|\s+/);
      // A row of field names shares column positions with its value row.
      const below = accept(nextCells?.[column]?.trim());
      if (cells.length > 1 && cells.every((cell) => formLabels.test(cell.trim())) && below) return below;
      if (beside && nextCell && /^[A-Z]{2,7}$/.test(beside) && /^\d/.test(nextCell)) {
        const joined = accept(`${beside} ${nextCell}`);
        if (joined) return joined;
      }
      const adjacent = accept(beside);
      if (adjacent || below) return adjacent || below;
    }
  }
}

function positiveInteger(value?: string) {
  const digits = value?.match(/^\s*(\d{1,3}(?:[, ]\d{3})+|\d+)\b/)?.[1].replace(/[^\d]/g, "");
  return digits && Number(digits) > 0 ? String(Number(digits)) : undefined;
}

function isoDate(value?: string) {
  if (!value) return;
  const iso = value.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  const local = !iso && value.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/);
  const day = iso ? [iso[1], iso[2], iso[3]] : local ? [local[3], local[2], local[1]] : undefined;
  const date = day?.map((part) => part.padStart(2, "0")).join("-");
  return date && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date ? date : undefined;
}

function invoiceTotal(text: string) {
  const currencyPattern = /\b(?:USD|EUR|QAR|AED|GBP|CNY)\b/gi;
  const declared = text.match(/\bcurrency\s*[:= -]?\s*(USD|EUR|QAR|AED|GBP|CNY)\b/i)?.[1]?.toUpperCase();
  const unique = [...new Set(text.toUpperCase().match(currencyPattern) ?? [])];
  let currency = declared ?? (unique.length === 1 ? unique[0] : undefined);
  for (const label of [
    "grand[ -]+total|invoice[ -]+total|total\\s+(?:invoice\\s+)?(?:amount|value|payable)|amount\\s+(?:due|payable)|balance\\s+due",
    "total(?!\\s*(?:quantity|qty|units|packages|tax|weight))",
  ]) {
    const value = labelledValue(text, label);
    if (!value || /%\s*$/.test(value)) continue;
    const onLine = value.match(currencyPattern)?.[0]?.toUpperCase();
    if (onLine) currency = onLine;
    const token = value.match(/\d(?:[\d.,'’ ]*\d)?/)?.[0];
    const amount = token && parseAmount(token.replace(/['’]/g, ""));
    if (amount) return { invoiceTotal: amount, invoiceCurrency: currency };
  }
  return { invoiceCurrency: currency };
}

function invoiceModelRows(source: string) {
  const rows = source.split("\n").map((line) => line.trim().split(/\t+| {3,}|\s+\|\s+/).map((cell) => cell.trim()));
  const header = rows.findIndex((row) => row.some((cell) => /^(?:vehicle )?model(?: name| no\.?)?$/i.test(cell))
    && row.some((cell) => /^(?:qty\.?|quantity|units)$/i.test(cell)));
  if (header < 0) return;
  const model = rows[header].findIndex((cell) => /^(?:vehicle )?model(?: name| no\.?)?$/i.test(cell));
  const quantity = rows[header].findIndex((cell) => /^(?:qty\.?|quantity|units)$/i.test(cell));
  const result: string[] = [];
  for (const row of rows.slice(header + 1)) {
    if (/^(?:grand\s+)?total\b/i.test(row[0])) break;
    const name = row[model];
    const qty = positiveInteger(row[quantity]);
    if (name && /[a-z]/i.test(name) && qty) result.push(`${name}\t${qty}`);
  }
  return result.length ? result.join("\n") : undefined;
}

function identifier(value?: string) {
  const candidate = value?.match(/^[A-Z0-9][A-Z0-9./-]{2,39}/i)?.[0];
  return candidate && /\d/.test(candidate) ? candidate.toUpperCase() : undefined;
}

function shippingReference(value?: string) {
  if (!value) return;
  const rest = value.replace(/^\s*(?:[#:–—=-]\s*)+/, "").trim();
  const candidate = rest.match(/^[A-Z]{2,8}\s+[A-Z]{0,4}\d{4,}[A-Z0-9./-]*(?=\s|$)/i)?.[0]?.replace(/\s/g, "")
    ?? rest.match(/^[A-Z0-9][A-Z0-9./-]{2,39}/i)?.[0];
  return candidate && !/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(candidate) && /\d/.test(candidate) ? candidate.toUpperCase() : undefined;
}

function transportCompany(value?: string) {
  const name = value?.split(/\s+(?:as (?:the )?(?:carrier|agent)|on behalf of)\b|\s{3,}/i)[0]?.trim();
  return name && /[A-Z]{2}/i.test(name) && !/^(?:agent|name|signature|signed|n\/?a|not applicable)\.?$/i.test(name) &&
    !/\b(?:subject to|terms and|liability|responsible for)\b/i.test(name) ? name : undefined;
}

const blLabel = String.raw`(?:(?:ocean|master|house|original|combined transport)\s+)?bill\s+of\s+lading|(?:sea\s+)?way\s*bill|B\s*[/.-]\s*L\.?|BL`;
const referenceLabel = String.raw`(?:n[°ºo]\.?|num(?:ber)?\.?|#|ref(?:erence)?\.?|id)`;
const bookingLabel = String.raw`(?:carrier\s+|shipment\s+|ocean\s+|export\s+)?(?:booking|bkg\.?)(?:\s+confirmation)?`;

function billHeadings(source: string) {
  const inlineLabels = new RegExp(String.raw`(?<!carrier)(?<!ocean)(?<!export)(?<!shipment)(?<!master)(?<!house)(?<!original)[ \t]+(?=(?:(?:${blLabel}|\b${bookingLabel})\s*${referenceLabel}|(?:local|destination|delivery|discharge)\s+agent|ocean\s+carrier|shipping\s+line)\s*[:#=])`, "gi");
  return source.replace(inlineLabels, "\t");
}

function parseAmount(value: string) {
  const token = value.replace(/\s/g, "");
  const decimal = token.match(/[.,](\d{1,2})$/);
  const whole = decimal ? token.slice(0, -decimal[0].length) : token;
  if (!/^\d+$|^\d{1,3}(?:[.,]\d{3})+$/.test(whole)) return;
  const amount = Number(whole.replace(/[.,]/g, "") + (decimal ? `.${decimal[1]}` : ""));
  return Number.isFinite(amount) && amount > 0 ? amount.toFixed(2) : undefined;
}

type DocumentType = ShipmentDocumentType | "cheque" | "auto";

export function extractShipmentDocumentFields(text: string, type: DocumentType): DocumentFields {
  const source = text.normalize("NFKC").replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
  if (type === "auto") {
    const detectedType: ShipmentDocumentType | undefined =
      /\b(?:commercial invoice|invoice\s*(?:no\.?|number|#))\b/i.test(source) ? "invoice"
      : /\b(?:bill of lading|sea waybill|b\/l\s*(?:no\.?|number|#))\b/i.test(source) ? "billOfLading"
      : /\b[A-HJ-NPR-Z0-9]{17}\b/.test(source.toUpperCase()) ? "vinList" : undefined;
    return detectedType ? { ...extractShipmentDocumentFields(source, detectedType), detectedType } : {};
  }
  if (type === "cheque") {
    const date = labelledValue(source, "(?:cheque\\s+)?date")?.match(/^(\d{4}-\d{2}-\d{2})\b|^(\d{2})[/. -](\d{2})[/. -](\d{4})\b/);
    const iso = date ? (date[1] || `${date[4]}-${date[3]}-${date[2]}`) : undefined;
    const amount = labelledValue(source, "(?:amount|QAR)");
    const numeric = amount?.replace(/^QAR\s*/i, "").match(/^[\d.,]+/)?.[0];
    return {
      chequeNumber: identifier(labelledValue(source, "(?:cheque|chq|check)\\s*(?:no\\.?|number|#)")),
      chequeDate: iso && Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso ? iso : undefined,
      chequeAmount: numeric ? parseAmount(numeric) : undefined,
    };
  }
  if (type === "vinList") {
    const vins = [...new Set(source.toUpperCase().match(/\b[A-HJ-NPR-Z0-9]{17}\b/g) ?? [])];
    return { vinNumbers: vins.length ? vins.join("\n") : undefined };
  }

  if (type === "invoice") {
    const modelRows = invoiceModelRows(source);
    const number = labelledValue(source, "(?:(?:commercial|tax)\\s+)?invoice\\s*(?:no\\.?|number|#|ref(?:erence)?|id)");
    return {
      invoiceNumber: identifier(number),
      ...invoiceTotal(source),
      invoiceIncoterm: source.match(/\b(?:FOB|CFR|CIF)\b/i)?.[0].toUpperCase(),
      modelRows,
      brand: labelledValue(source, "(?:vehicle\\s+)?brand|make|manufacturer"),
      model: modelRows ? undefined : labelledValue(source, "(?:vehicle\\s+)?model(?:\\s+(?:name|no\\.?))?"),
      cargoQuantity: modelRows ? String(modelRows.split("\n").reduce((sum, row) => sum + Number(row.split("\t")[1]), 0))
        : positiveInteger(labelledValue(source, "(?:total\\s+)?(?:quantity|qty|units|packages)(?:\\s+total)?")),
      cargo: /\b(?:spare parts|replacement parts)\b/i.test(source) ? "Spare Parts"
        : /\b(?:new vehicles|motor vehicles|vehicle model)\b/i.test(source) ? "Vehicles" : undefined,
    };
  }

  const containers = new Map<string, string>();
  for (const line of source.toUpperCase().split("\n")) {
    const codes = [...line.matchAll(/\b([A-Z]{3}[UJZ])\s*([0-9]{6})[ -]?([0-9])\b/g)];
    for (const code of codes) {
      const id = code[1] + code[2] + code[3];
      const after = line.slice(code.index + code[0].length).split(/\b[A-Z]{3}[UJZ] ?\d/, 1)[0];
      const size = after.match(/^\s*[:|/-]?\s*(20|40)\s*(?:FT\b|['′]|(?:GP|HC|HQ|DV)\b)/)?.[1]
        ?? after.match(/^\s*[:|/-]?\s*([24])[25][A-Z]\d\b/)?.[1]?.replace("2", "20").replace(/^4$/, "40");
      if (!containers.has(id) || size) containers.set(id, size ?? "");
    }
  }
  const sizes = [...containers.values()];
  const count = (size: string) => {
    const result = sizes.filter((item) => item === size).length;
    return result ? String(result) : undefined;
  };
  const equipment = labelledValue(source, "(?:total\\s+)?(?:no\\.?\\s+of\\s+)?containers?|equipment\\s+count");
  const quantity = labelledValue(source, "(?:total\\s+)?(?:no\\.?\\s+of\\s+)?(?:quantity|qty|vehicles|units|packages|pkgs|cartons)");
  const headings = billHeadings(source);
  const readReference = (label: string) => shippingReference(labelledValue(headings, label, (value) => Boolean(shippingReference(value))));
  const readCompany = (label: string) => transportCompany(labelledValue(headings, label, (value) => Boolean(transportCompany(value))));
  const bill = readReference(String.raw`(?:${blLabel})[\s-]*${referenceLabel}`) ?? readReference(String.raw`(?:${blLabel})`);
  const carrierCodes: Record<string, string> = {
    MEDU: "MSC", MAEU: "Maersk", CMDU: "CMA CGM", COSU: "COSCO", OOLU: "OOCL",
    HLCU: "Hapag-Lloyd", EGLV: "Evergreen", ONEY: "Ocean Network Express", ZIMU: "ZIM",
  };
  const carrierSignature = source.split("\n").map((line) =>
    line.trim().match(/^(.{2,85}?)\s+(?:as (?:the )?carrier|as ocean carrier)\b/i)?.[1]).find(Boolean);
  return {
    billOfLading: bill,
    bookingReference: readReference(String.raw`(?:${bookingLabel})[\s-]*${referenceLabel}`)
      ?? readReference(String.raw`(?:${bookingLabel})`),
    origin: labelledValue(headings, "port\\s+of\\s+(?:loading|shipment)|POL|load\\s+port"),
    dischargePort: labelledValue(headings, "port\\s+of\\s+(?:discharge|destination)|POD|discharge\\s+port"),
    shippingLine: readCompany(String.raw`(?:shipping|ocean)\s+line(?:\s+name)?`) ?? readCompany(String.raw`(?:ocean|actual|performing|contracting|sea)\s+carrier(?:\s+name)?|carrier\s*/\s*agent|carrier(?:\s*(?:name|company))?|shipping\s+company|liner`)
      ?? transportCompany(carrierSignature) ?? (bill ? carrierCodes[bill.slice(0, 4)] : undefined),
    carrier: readCompany(String.raw`(?:freight\s+forwarder|(?:local|destination|delivery|discharge)\s+agent|agent\s+(?:at|in)\s+(?:destination|qatar|doha))(?:\s+name)?`)
      ?.split(/\b(?:tel(?:ephone)?|phone|mobile|fax|address|p\.?\s*o\.?\s*box)\b|\+974/i)[0].replace(/[\s,;:-]+$/, ""),
    vesselImo: labelledValue(source, "(?:vessel\\s+)?IMO(?:\\s+(?:no\\.?|number))?")?.match(/^\d{7}\b/)?.[0],
    eta: isoDate(labelledValue(source, "Qatar\\s+ETA|destination\\s+ETA|estimated\\s+(?:date\\s+of\\s+)?arrival|ETA")),
    cargoQuantity: positiveInteger(quantity),
    cargo: /\b(?:spare parts|replacement parts)\b/i.test(source) ? "Spare Parts"
      : /\b(?:new vehicles|motor vehicles|vehicle model)\b/i.test(source) ? "Vehicles" : undefined,
    brand: labelledValue(source, "(?:vehicle\\s+)?brand|make|manufacturer"),
    model: labelledValue(source, "(?:vehicle\\s+)?model"),
    shipmentMode: /\b(?:RO[- ]?RO|ROLL[- ]ON\W*ROLL[- ]OFF)\b/i.test(source) ? "RORO" : /\bLCL\b/i.test(source) ? "LCL" : containers.size ? "Container" : undefined,
    freightUnits: positiveInteger(equipment) ?? (containers.size ? String(containers.size) : undefined),
    containerNumbers: containers.size ? [...containers.keys()].join("\n") : undefined,
    twenty: count("20"),
    forty: count("40"),
  };
}

type PdfText = { str: string; transform: number[]; width: number; height: number };
export function documentLayout(items: PdfText[]) {
  const rows: { y: number; entries: PdfText[] }[] = [];
  for (const item of items.filter((entry) => entry.str.trim()).sort((a, b) => b.transform[5] - a.transform[5])) {
    const y = item.transform[5];
    const latest = rows.at(-1);
    if (latest && Math.abs(latest.y - y) <= Math.max(2, item.height * .27)) latest.entries.push(item);
    else rows.push({ y, entries: [item] });
  }
  return rows.map((row) => {
    const entries = row.entries.sort((a, b) => a.transform[4] - b.transform[4]);
    return entries.map((item, index) => {
      const previous = entries[index - 1];
      const gap = previous ? item.transform[4] - previous.transform[4] - previous.width : 0;
      return (index ? gap > Math.max(10, item.height * 1.5) ? "\t" : " " : "") + item.str.trim();
    }).join("");
  }).join("\n");
}

export function mergeDocumentFields(primary: DocumentFields, secondary: DocumentFields): DocumentFields {
  const fields = { ...primary };
  for (const key of Object.keys(secondary) as (keyof DocumentFields)[]) {
    if (key === "detectedType") fields.detectedType ??= secondary.detectedType;
    else if (!fields[key] && secondary[key]) fields[key] = secondary[key];
  }
  return fields;
}

async function wordText(file: File) {
  const { unzipSync, strFromU8 } = await import("fflate");
  const zip = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: ({ name, originalSize }) => name === "word/document.xml" && originalSize <= 5 * 1024 * 1024,
  });
  const body = zip["word/document.xml"];
  if (!body) throw new Error("The Word file does not contain a readable document.");
  const xml = new DOMParser().parseFromString(strFromU8(body), "text/xml");
  const paragraphs = Array.from(xml.getElementsByTagNameNS("*", "p"));
  return paragraphs.map((paragraph) => Array.from(paragraph.getElementsByTagNameNS("*", "t")).map((item) => item.textContent).join("")).join("\n");
}

export async function readShipmentDocument(file: File, type: DocumentType, onProgress: (status: string) => void) {
  if (file.size > 25 * 1024 * 1024) throw new Error("The file must be 25 MB or smaller.");
  const name = file.name.toLowerCase();
  if (name.endsWith(".xlsx")) {
    const { default: readExcel } = await import("read-excel-file/browser");
    const sheets = await readExcel(file);
    return extractShipmentDocumentFields(sheets.flatMap(({ data }) => data.map((row) => row.join("\t"))).join("\n"), type);
  }
  if (name.endsWith(".docx")) return extractShipmentDocumentFields(await wordText(file), type);
  if (name.endsWith(".txt") || name.endsWith(".csv")) {
    const raw = await file.text();
    const table = name.endsWith(".csv") ? raw.replace(/(?:^|[;,])"([^"]*)"/gm, "$1").replace(/;|,(?!\d)/g, "\t") : raw;
    return mergeDocumentFields(extractShipmentDocumentFields(table, type), extractShipmentDocumentFields(raw, type));
  }

  let worker: Awaited<ReturnType<typeof import("tesseract.js").createWorker>> | undefined;
  async function scan(image: File | HTMLCanvasElement) {
    if (!worker) {
      onProgress("Starting text recognition…");
      const { createWorker } = await import("tesseract.js");
      let timeout: ReturnType<typeof setTimeout> | undefined;
      let reportFailure: (error: Error) => void = () => {};
      const failure = new Promise<never>((_, reject) => {
        reportFailure = reject;
        timeout = setTimeout(() => reject(new Error("Text recognition could not start. Try again.")), 30_000);
      });
      const initialization = createWorker("eng", 1, {
        workerPath: "/document-tools/ocr-worker.js",
        corePath: new URL("/document-tools/ocr-core.wasm.js", window.location.origin).href,
        langPath: new URL("/document-tools/", window.location.origin).href.replace(/\/$/, ""),
        workerBlobURL: false,
        errorHandler: () => reportFailure(new Error("Text recognition could not read this file.")),
      });
      try { worker = await Promise.race([initialization, failure]); }
      catch (error) {
        void initialization.then((unused) => unused.terminate()).catch(() => {});
        throw error;
      } finally { clearTimeout(timeout); }
    }
    return (await worker.recognize(image)).data.text;
  }

  try {
    if (name.endsWith(".pdf") || file.type === "application/pdf") {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/document-tools/pdf.worker.mjs";
      const task = pdfjs.getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
        cMapUrl: "/document-tools/cmaps/", cMapPacked: true,
        standardFontDataUrl: "/document-tools/standard_fonts/", wasmUrl: "/document-tools/wasm/",
      });
      try {
        const pdf = await task.promise;
        if (pdf.numPages > 25) throw new Error("Choose a PDF with up to 25 pages.");
        const pages: string[] = [];
        const alternate: string[] = [];
        for (let number = 1; number <= pdf.numPages; number++) {
          onProgress(`Reading page ${number} of ${pdf.numPages}…`);
          const page = await pdf.getPage(number);
          const content = await page.getTextContent();
          const words = content.items.filter((item) => "str" in item);
          const embedded = words.map((item) => item.str + (item.hasEOL ? "\n" : " ")).join("");
          const layout = documentLayout(words);
          pages.push(layout);
          alternate.push(embedded);
          const textFields = mergeDocumentFields(extractShipmentDocumentFields(layout, type), extractShipmentDocumentFields(embedded, type));
          const fieldCount = Object.values(textFields).filter(Boolean).length;
          const anchorMissing = type === "invoice" ? !textFields.invoiceNumber && !textFields.invoiceTotal
            : type === "billOfLading" ? (!textFields.billOfLading || !textFields.bookingReference || (!textFields.carrier && !textFields.shippingLine)) : fieldCount === 0;
          const shouldScan = embedded.trim().length < 25 || (number <= 2 && anchorMissing);
          if (shouldScan) {
            const natural = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: Math.min(3, 2900 / Math.max(natural.width, natural.height)) });
            const canvas = document.createElement("canvas");
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            const canvasContext = canvas.getContext("2d");
            if (!canvasContext) throw new Error("Image rendering is unavailable in this browser.");
            try {
              await page.render({ canvas, canvasContext, viewport }).promise;
              pages.push(await scan(canvas));
            } catch (error) {
              if (!embedded.trim()) throw error;
            } finally {
              canvas.width = 0;
              canvas.height = 0;
            }
          }
        }
        return mergeDocumentFields(extractShipmentDocumentFields(pages.join("\n"), type), extractShipmentDocumentFields(alternate.join("\n"), type));
      } finally {
        await task.destroy();
      }
    }
    if (file.type.startsWith("image/") || /\.(?:png|jpe?g|webp|bmp|gif|tiff?)$/i.test(name)) {
      return extractShipmentDocumentFields(await scan(file), type);
    }
    throw new Error("Choose a PDF, image, Word (.docx), Excel (.xlsx), CSV or text file.");
  } finally {
    await worker?.terminate();
  }
}
