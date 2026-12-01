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
  vinNumbers?: string;
  chequeNumber?: string;
  chequeDate?: string;
  chequeAmount?: string;
};

const formLabels = /^(?:port of|place of|payment|terms|container(?: no| size)?|vessel|voyage|consignee|shipper|notify|invoice|booking|bill of lading|b\/l|b[. ]?l[. ]|date|total|currency|carrier|shipping line|quantity|description|POL|POD)\b/i;

function labelledValue(text: string, label: string) {
  const anchored = new RegExp(`^(?:${label})(?![A-Z0-9])(?:[ \\t]*[:#=–-][ \\t]*|[ \\t]+)?(.*)$`, "i");
  const rows = text.split("\n");
  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i].trim().split(/\t+| {3,}|\s+\|\s+/);
    for (let column = 0; column < cells.length; column++) {
      const match = cells[column].match(anchored);
      if (!match) continue;
      const inline = match[1].trim();
      if (inline && !formLabels.test(inline)) return inline.slice(0, 110);
      const beside = cells[column + 1]?.trim();
      if (beside && !formLabels.test(beside)) {
        const nextCell = cells[column + 2]?.trim();
        if (/^[A-Z]{3}$/.test(beside) && nextCell && /^\d/.test(nextCell)) return `${beside} ${nextCell}`.slice(0, 110);
        return beside.slice(0, 110);
      }
      const nextCells = rows.slice(i + 1, i + 3).find((row) => row.trim())?.trim().split(/\t+| {3,}|\s+\|\s+/);
      const below = nextCells?.[column]?.trim();
      if (below && !formLabels.test(below)) return below.slice(0, 110);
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
  const declared = text.match(/\bcurrency\s*[:= -]?\s*([A-Z]{3})\b/i)?.[1]?.toUpperCase();
  const amounts = /(?:^|\s)((?:\d{1,3}(?:[ ,'’]\d{3})+|\d+)(?:[.,]\d+)*)/g;
  for (const label of [
    "grand[ -]+total|invoice[ -]+total|total\\s+(?:invoice\\s+)?(?:amount|value|payable)|amount\\s+(?:due|payable)|balance\\s+due",
    "total\\s*(?:\\(\\s*USD\\s*\\)|USD)\\b|total(?!\\s*(?:quantity|qty|units|packages|tax|weight))",
  ]) {
    const value = labelledValue(text, label);
    if (!value || /%\s*$/.test(value)) continue;
    const codes: readonly string[] = value.toUpperCase().match(/\b(?:USD|EUR|QAR|SAR|AED|GBP|JPY|CNY|INR|AUD|CAD|OMR|BHD|KWD|CHF|HKD)\b/g) ?? [];
    if (codes.some((code) => code !== "USD")) continue;
    const usd = codes.includes("USD") || /US\$|US DOLLARS/i.test(value) || declared === "USD" ||
      (!declared && /\bUSD\b|US\$/i.test(text) && !/\b(?:EUR|QAR|GBP|AED|SAR|CNY|JPY|INR|AUD|CAD)\b/i.test(text));
    if (!usd) continue;
    const token = [...value.replace(/^.*?(?:USD|US\$)[ :]*\s*(?=\d)/i, "").replace(/^\$\s*/, "").matchAll(amounts)].at(-1)?.[1];
    if (token) {
      const result = parseAmount(token.replace(/['’]/g, ""));
      if (result) return result;
    }
  }
}

function identifier(value?: string) {
  const candidate = value?.match(/^[A-Z0-9][A-Z0-9./-]{2,39}/i)?.[0];
  return candidate && /\d/.test(candidate) ? candidate.toUpperCase() : undefined;
}

function parseAmount(value: string) {
  const token = value.replace(/\s/g, "");
  const decimal = token.match(/[.,](\d{1,2})$/);
  const whole = decimal ? token.slice(0, -decimal[0].length) : token;
  if (!/^\d+$|^\d{1,3}(?:[.,]\d{3})+$/.test(whole)) return;
  const amount = Number(whole.replace(/[.,]/g, "") + (decimal ? `.${decimal[1]}` : ""));
  return Number.isFinite(amount) && amount > 0 ? amount.toFixed(2) : undefined;
}

type DocumentType = ShipmentDocumentType | "cheque";

export function extractShipmentDocumentFields(text: string, type: DocumentType): DocumentFields {
  const source = text.normalize("NFKC").replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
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
    const number = labelledValue(source, "(?:(?:commercial|tax)\\s+)?invoice\\s*(?:no\\.?|number|#|ref(?:erence)?|id)");
    return {
      invoiceNumber: identifier(number),
      invoiceTotal: invoiceTotal(source),
      brand: labelledValue(source, "(?:vehicle\\s+)?brand|make|manufacturer"),
      model: labelledValue(source, "(?:vehicle\\s+)?model(?:\\s+(?:name|no\\.?))?"),
      cargoQuantity: positiveInteger(labelledValue(source, "(?:total\\s+)?(?:quantity|qty|units|packages)(?:\\s+total)?")),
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
  return {
    billOfLading: identifier(labelledValue(source, "(?:bill\\s+of\\s+lading|b\\s*[/.-]?\\s*l\\.?|waybill)\\s*(?:no\\.?|number|#|ref(?:erence)?)?")),
    bookingReference: identifier(labelledValue(source, "booking\\s*(?:no\\.?|number|reference|ref\\.?|#)|booking")),
    origin: labelledValue(source, "port\\s+of\\s+(?:loading|shipment)|POL|load\\s+port"),
    dischargePort: labelledValue(source, "port\\s+of\\s+(?:discharge|destination)|POD|discharge\\s+port"),
    carrier: labelledValue(source, "(?:ocean\\s+)?carrier(?:\\s+name)?"),
    shippingLine: labelledValue(source, "shipping\\s+line|ocean\\s+line|local\\s+agent|destination\\s+agent"),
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
    if (!fields[key] && secondary[key]) fields[key] = secondary[key];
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
            : type === "billOfLading" ? !textFields.billOfLading && !textFields.containerNumbers : fieldCount === 0;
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
