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

function labelledValue(text: string, label: string) {
  const pattern = new RegExp(`^\\s*(?:${label})\\s*(?:[:#.-]+\\s*|[ \\t]+)([^\\n]{1,110})`, "im");
  return text.match(pattern)?.[1].trim().split(/\t| {3,}/)[0]?.trim() || undefined;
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
  const source = text.replace(/\r\n?/g, "\n");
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
    const number = labelledValue(source, "(?:commercial\\s+)?invoice\\s*(?:no\\.?|number|#)");
    const hasUsd = /(?:currency\s*[:=-]?\s*(?:USD|US\s*Dollars?)\b|\bUSD\b)/i.test(source);
    const total = source.match(/^\s*(?:grand total|invoice total|total invoice (?:amount|value)|amount due|total\s*\(USD\))\s*[:=]?\s*(?:USD\s*|US\$\s*)?([\d.,]+(?:[ \t]+\d{3}(?=[.,\s]|$))*)(?:[ \t]*(USD|[A-Z]{3}))?/im);
    const totalCurrency = total?.[2]?.toUpperCase();
    return {
      invoiceNumber: identifier(number),
      invoiceTotal: total && (totalCurrency ? totalCurrency === "USD" : hasUsd) ? parseAmount(total[1]) : undefined,
      brand: labelledValue(source, "brand|make"),
      model: labelledValue(source, "model"),
      cargoQuantity: labelledValue(source, "total\\s+(?:quantity|qty|units|packages)")?.match(/^\d+(?=\s|$)/)?.[0],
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
  return {
    billOfLading: identifier(labelledValue(source, "(?:bill\\s+of\\s+lading|b\\s*/?\\s*l)\\s*(?:no\\.?|number|#)?")),
    bookingReference: identifier(labelledValue(source, "booking\\s*(?:no\\.?|number|reference|ref\\.?)")),
    origin: labelledValue(source, "port\\s+of\\s+loading|POL"),
    dischargePort: labelledValue(source, "port\\s+of\\s+discharge|POD"),
    carrier: labelledValue(source, "carrier(?:\\s+name)?"),
    shippingLine: labelledValue(source, "shipping\\s+line"),
    vesselImo: labelledValue(source, "IMO(?:\\s+(?:no\\.?|number))?")?.match(/^\d{7}\b/)?.[0],
    cargoQuantity: labelledValue(source, "total\\s+(?:quantity|qty|packages)|no\\.?\\s+of\\s+packages")?.match(/^\d+(?=\s|$)/)?.[0],
    containerNumbers: containers.size ? [...containers.keys()].join("\n") : undefined,
    twenty: count("20"),
    forty: count("40"),
  };
}

export async function readShipmentDocument(file: File, type: DocumentType, onProgress: (status: string) => void) {
  if (file.size > 25 * 1024 * 1024) throw new Error("The file must be 25 MB or smaller.");
  const name = file.name.toLowerCase();
  if (type === "vinList" && name.endsWith(".xlsx")) {
    const { default: readExcel } = await import("read-excel-file/browser");
    const sheets = await readExcel(file);
    return extractShipmentDocumentFields(sheets.flatMap(({ data }) => data.map((row) => row.join(" "))).join("\n"), type);
  }
  if (name.endsWith(".txt") || (type === "vinList" && name.endsWith(".csv"))) {
    return extractShipmentDocumentFields(await file.text(), type);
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
        for (let number = 1; number <= pdf.numPages; number++) {
          onProgress(`Reading page ${number} of ${pdf.numPages}…`);
          const page = await pdf.getPage(number);
          const content = await page.getTextContent();
          const embedded = content.items.map((item) => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("");
          if (embedded.trim().length >= 30) {
            pages.push(embedded);
          } else {
            const natural = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: Math.min(2.4, 2300 / Math.max(natural.width, natural.height)) });
            const canvas = document.createElement("canvas");
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            const canvasContext = canvas.getContext("2d");
            if (!canvasContext) throw new Error("Image rendering is unavailable in this browser.");
            await page.render({ canvas, canvasContext, viewport }).promise;
            pages.push(await scan(canvas));
            canvas.width = 0;
            canvas.height = 0;
          }
        }
        return extractShipmentDocumentFields(pages.join("\n"), type);
      } finally {
        await task.destroy();
      }
    }
    if (file.type.startsWith("image/") || /\.(?:png|jpe?g|webp)$/i.test(name)) {
      return extractShipmentDocumentFields(await scan(file), type);
    }
    throw new Error("Choose a PDF or a supported image. VIN lists also support XLSX and CSV.");
  } finally {
    await worker?.terminate();
  }
}
