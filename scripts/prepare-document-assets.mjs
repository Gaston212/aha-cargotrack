import { cp, mkdir } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const destination = new URL("public/document-tools/", root);
await mkdir(destination, { recursive: true });
const assets = {
  "pdfjs-dist/build/pdf.worker.min.mjs": "pdf.worker.mjs",
  "pdfjs-dist/cmaps": "cmaps",
  "pdfjs-dist/standard_fonts": "standard_fonts",
  "pdfjs-dist/wasm": "wasm",
  "tesseract.js/dist/worker.min.js": "ocr-worker.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js": "ocr-core.wasm.js",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz": "eng.traineddata.gz",
  "tesseract.js/dist/worker.min.js.LICENSE.txt": "ocr-worker.LICENSE.txt",
  "tesseract.js-core/LICENSE": "ocr-core.LICENSE.txt",
  "pdfjs-dist/LICENSE": "pdf.LICENSE",
};
await Promise.all(Object.entries(assets).map(([source, target]) =>
  cp(new URL(`node_modules/${source}`, root), new URL(target, destination), { recursive: true }),
));
