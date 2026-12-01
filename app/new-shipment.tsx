"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Camera, FileUp, Plus, Trash2 } from "lucide-react";
import { EstimatedFundSummary } from "./estimated-fund-summary";
import { readShipmentDocument, type DocumentFields, type ShipmentDocumentType } from "./shipment-document-reader";
import { shipmentModes, shipmentTitle, type Shipment, type ShipmentSnapshot } from "./shipments";
import type { InputKind, ManagedInput } from "./workspace-records";
import { restoreDraftFiles, storeDraftFiles } from "./shipment-files";
import { AdditionalVehicleModels, readVehicleModels, type ModelInput } from "./vehicle-models";

const emptyFields = {
  cargo: "", brand: "", model: "", cargoQuantity: "", shipmentMode: "Container",
  billOfLading: "", bookingReference: "", carrier: "", shippingLine: "", vesselImo: "", origin: "", destination: "Hamad Port",
  route: "sea", eta: "", via: "", viaEta: "", twenty: "", forty: "", freightUnits: "",
  containerNumbers: "", vinNumbers: "", notes: "",
};

type Fields = typeof emptyFields;
type Invoice = { invoiceNumber: string; totalUsd: string };
type SavedForm = { fields: Fields; invoices: Invoice[]; models: ModelInput[] };
const defaultInvoices: Invoice[] = [{ invoiceNumber: "", totalUsd: "" }];

const documentLabels: Record<ShipmentDocumentType, string> = {
  billOfLading: "Bill of lading", invoice: "Commercial invoice", vinList: "VIN list",
};

type Suggestion = { key: keyof Fields | "invoiceNumber" | "invoiceTotal"; label: string; value: string; selected: boolean };

function restore(key: string): SavedForm {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<SavedForm> | null;
    const fields = { ...emptyFields };
    for (const name of Object.keys(fields) as (keyof Fields)[]) {
      if (typeof saved?.fields?.[name] === "string") fields[name] = saved.fields[name];
    }
    const invoices = Array.isArray(saved?.invoices) ? saved.invoices.filter((invoice) =>
      typeof invoice?.invoiceNumber === "string" && typeof invoice?.totalUsd === "string") : [];
    const models = Array.isArray(saved?.models) ? saved.models.filter((item) =>
      typeof item?.model === "string" && typeof item?.quantity === "string") : [];
    return { fields, invoices: invoices.length ? invoices : defaultInvoices, models };
  } catch {
    return { fields: emptyFields, invoices: defaultInvoices, models: [] };
  }
}

const normalizeRef = (value: string) => value.toUpperCase().replace(/\s/g, "");
const parseList = (value: string) => [...new Set(value.toUpperCase().split(/[\s,;]+/).filter(Boolean))];

export function NewShipment({ storageKey, shipments, inputs, onSaveInput, onSave, onCancel, onOpenExisting }: {
  storageKey: string;
  shipments: Shipment[];
  inputs: ManagedInput[];
  onSaveInput: (kind: InputKind, value: string) => Promise<void>;
  onSave: (shipment: ShipmentSnapshot, originals: File[]) => Promise<boolean>;
  onCancel: () => void;
  onOpenExisting: (shipment: Shipment) => void;
}) {
  const [form, setForm] = useState(() => restore(storageKey));
  const [docType, setDocType] = useState<ShipmentDocumentType>("billOfLading");
  const [review, setReview] = useState<{ items: Suggestion[]; source: string }>(() => {
    try { return JSON.parse(localStorage.getItem(`${storageKey}:review`) ?? "null") ?? { items: [], source: "" }; }
    catch { return { items: [], source: "" }; }
  });
  const { items: suggestions, source: sourceName } = review;
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState<Shipment | null>(null);
  const [similar, setSimilar] = useState<Shipment | null>(null);
  const [reviewedQuantity, setReviewedQuantity] = useState(false);
  const [originals, setOriginals] = useState<File[]>([]);
  const { fields, invoices, models } = form;
  const vehicleModels = fields.cargo === "Vehicles" && models.length
    ? readVehicleModels({ model: fields.model, quantity: fields.cargoQuantity }, models) : null;
  const invoiceAmountUsd = invoices.some((item) => item.totalUsd)
    ? Number(invoices.reduce((total, invoice) => total + (Number(invoice.totalUsd) || 0), 0).toFixed(2))
    : null;
  const estimate = {
    cargo: fields.cargo,
    shipmentMode: shipmentModes.find((mode) => mode === fields.shipmentMode) ?? "Container",
    cargoQuantity: vehicleModels?.length ? vehicleModels.reduce((sum, entry) => sum + entry.quantity, 0)
      : fields.cargoQuantity ? Number(fields.cargoQuantity) : null,
    freightUnits: fields.freightUnits ? Number(fields.freightUnits) : null,
    containerCounts: fields.shipmentMode === "Container" && (fields.twenty || fields.forty)
      ? { twenty: Number(fields.twenty), forty: Number(fields.forty) } : null,
    invoiceAmountUsd,
  };
  useEffect(() => {
    let active = true;
    void restoreDraftFiles(storageKey).then((items) => { if (active) setOriginals(items); }).catch(() => {});
    return () => { active = false; };
  }, [storageKey]);

  async function updateOriginals(items: File[]) {
    setOriginals(items);
    try { await storeDraftFiles(storageKey, items); }
    catch { setError("This browser could not keep the original files after the form closes. Save the shipment before closing."); }
  }

  function setSuggestions(items: Suggestion[], source = sourceName) {
    const next = { items, source };
    setReview(next);
    try {
      if (items.length) localStorage.setItem(`${storageKey}:review`, JSON.stringify(next));
      else localStorage.removeItem(`${storageKey}:review`);
    } catch { /* Keep suggestions available in the open form. */ }
  }

  function update(next: SavedForm) {
    setForm(next);
    setDuplicate(null);
    setSimilar(null);
    setReviewedQuantity(false);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Keep the current form usable. */ }
  }

  function setField<K extends keyof Fields>(key: K, value: Fields[K]) {
    update({ ...form, fields: { ...fields, [key]: value } });
  }

  function setInvoice(index: number, partial: Partial<Invoice>) {
    update({ ...form, invoices: invoices.map((invoice, position) => position === index ? { ...invoice, ...partial } : invoice) });
  }

  function input(key: keyof Fields, label: string, options: { type?: string; min?: string; placeholder?: string } = {}) {
    return <label>{label}<input value={fields[key]} onChange={(event) => setField(key, event.target.value)} {...options} /></label>;
  }

  function managedInput(key: "brand" | "carrier" | "shippingLine", label: string, kinds: InputKind[]) {
    const values = [...new Set(inputs.filter((input) => kinds.includes(input.kind)).map((input) => input.value))].sort();
    return <div className="intake-managed">
      <label>{label}<input value={fields[key]} list={`intake-${key}`} onChange={(event) => setField(key, event.target.value)} /></label>
      <datalist id={`intake-${key}`}>{values.map((value) => <option value={value} key={value} />)}</datalist>
      {fields[key].trim() && !values.some((value) => value.toLowerCase() === fields[key].trim().toLowerCase()) && (
        <button type="button" className="detail-button" onClick={async () => {
          try {
            await onSaveInput(kinds[0], fields[key].trim());
            setError("");
          } catch (problem) {
            setError(problem instanceof Error ? problem.message : "Could not save this name to Manage Inputs.");
          }
        }}>Save to {kinds[0]} list</button>
      )}
    </div>;
  }

  async function readFile(file: File | undefined) {
    if (!file || reading) return;
    setError("");
    setSuggestions([]);
    setMessage("Reading the document…");
    setReading(true);
    try {
      const data = await readShipmentDocument(file, docType, setMessage);
      if (!originals.some((item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) {
        await updateOriginals([...originals, file]);
      }
      const mapping: [keyof DocumentFields, Suggestion["key"], string][] = [
        ["billOfLading", "billOfLading", "Bill of lading number"],
        ["bookingReference", "bookingReference", "Booking reference"],
        ["origin", "origin", "Port of loading"],
        ["dischargePort", fields.route === "oman" || !/^(hamad|hamad port|qaham)$/i.test(data.dischargePort ?? "") ? "via" : "destination", "Port of discharge"],
        ["carrier", "carrier", "Carrier"],
        ["shippingLine", "shippingLine", "Shipping line"], ["vesselImo", "vesselImo", "Vessel IMO"],
        ["brand", "brand", "Brand"], ["model", "model", "Model"], ["cargoQuantity", "cargoQuantity", "Quantity"],
        ["containerNumbers", "containerNumbers", "Container numbers"], ["twenty", "twenty", "20 ft containers"], ["forty", "forty", "40 ft containers"],
        ["invoiceNumber", "invoiceNumber", "Invoice number"], ["invoiceTotal", "invoiceTotal", "Invoice total (USD)"],
        ["vinNumbers", "vinNumbers", "VIN list"],
      ];
      const found = mapping.flatMap(([source, key, label]) => {
        const value = data[source];
        if (!value) return [];
        const displayedLabel = source === "dischargePort" && key === "via" ? "Intermediate port" : label;
        return [{ key, label: displayedLabel, value, selected: key === "invoiceNumber" || key === "invoiceTotal" || !fields[key] }];
      });
      setSuggestions(found, file.name);
      setMessage(found.length ? "Review the fields below before applying them." : "No matching fields were found. Try a clearer file or enter the details manually.");
    } catch (problem) {
      setMessage(problem instanceof Error ? problem.message : "Could not read the document. You can enter the details manually.");
    } finally {
      setReading(false);
    }
  }

  function applySuggestions() {
    const next = { ...fields };
    const invoice: Invoice = { invoiceNumber: "", totalUsd: "" };
    for (const suggestion of suggestions.filter(({ selected }) => selected)) {
      if (suggestion.key === "invoiceNumber") invoice.invoiceNumber = suggestion.value;
      else if (suggestion.key === "invoiceTotal") invoice.totalUsd = suggestion.value;
      else next[suggestion.key] = suggestion.value;
    }

    const index = invoice.invoiceNumber
      ? invoices.findIndex((item) => normalizeRef(item.invoiceNumber) === normalizeRef(invoice.invoiceNumber)) : -1;
    const withInvoice = invoice.invoiceNumber || invoice.totalUsd
      ? index >= 0 ? invoices.map((item, position) => position === index ? {
        invoiceNumber: item.invoiceNumber, totalUsd: invoice.totalUsd || item.totalUsd,
      } : item) : [...invoices.filter((item) => item.invoiceNumber || item.totalUsd), invoice]
      : invoices;
    update({ ...form, fields: next, invoices: withInvoice });
    setSuggestions([]);
    setMessage("Selected values added. You can edit them before saving.");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reading || suggestions.length) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const isDraft = submitter?.value !== "confirmed";
    const text = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.trim()])) as Fields;
    setError("");
    const hasDetails = Object.entries(text).some(([key, value]) => value && value !== emptyFields[key as keyof Fields])
      || invoices.some(({ invoiceNumber, totalUsd }) => Boolean(invoiceNumber.trim() || totalUsd))
      || (text.cargo === "Vehicles" && models.some(({ model, quantity }) => Boolean(model.trim() || quantity)));
    if (!hasDetails) {
      setError("Enter or import at least one shipment detail before saving.");
      return;
    }
    if (!isDraft && (!text.cargo || !text.brand || !estimate.cargoQuantity || (text.cargo === "Vehicles" && !text.model))) {
      setError("Enter the cargo type, brand and quantity, and a model for vehicles. You can save an incomplete shipment as a draft.");
      return;
    }
    if (text.cargo === "Vehicles" && models.length && !vehicleModels) {
      setError("Complete the model and quantity for each vehicle model.");
      return;
    }
    if (text.viaEta && !text.via) {
      setError("Enter an intermediate port for the intermediate ETA.");
      return;
    }
    if (text.vesselImo && !/^\d{7}$/.test(text.vesselImo)) {
      setError("Enter a seven-digit vessel IMO.");
      return;
    }

    const containerNumbers = text.shipmentMode === "Container" ? parseList(text.containerNumbers) : [];
    const vinNumbers = text.cargo === "Vehicles" ? parseList(text.vinNumbers) : [];
    if (containerNumbers.some((id) => !/^[A-Z]{3}[UJZ]\d{7}$/.test(id))) {
      setError("Check the container numbers. Enter one per line, for example ABCU1234567.");
      return;
    }
    if (vinNumbers.some((id) => !/^[A-HJ-NPR-Z0-9]{17}$/.test(id))) {
      setError("Check the VIN list. Each VIN must contain 17 characters.");
      return;
    }

    const match = text.billOfLading && estimate.cargoQuantity
      ? shipments.find((shipment) => shipment.billOfLading && normalizeRef(shipment.billOfLading) === normalizeRef(text.billOfLading)
        && shipment.cargoQuantity === estimate.cargoQuantity) : undefined;
    if (match) { setDuplicate(match); return; }
    if (!reviewedQuantity && text.billOfLading && estimate.cargoQuantity) {
      const sameBill = shipments.find((shipment) => shipment.billOfLading && normalizeRef(shipment.billOfLading) === normalizeRef(text.billOfLading));
      if (sameBill) { setSimilar(sameBill); return; }
    }

    const saved = await onSave({
      ...estimate,
      cargo: text.cargo || "Vehicles",
      brand: text.brand,
      model: text.cargo === "Spare Parts" ? "" : text.model,
      vehicleModels: vehicleModels ?? undefined,
      billOfLading: text.billOfLading,
      bookingReference: text.bookingReference,
      origin: text.origin,
      destination: text.route === "oman" ? "Our Store" : text.destination || "Hamad Port",
      destinationCountry: "QA",
      carrier: text.carrier,
      shippingLine: text.shippingLine,
      vesselImo: text.vesselImo,
      state: "transit",
      eta: text.eta,
      connection: text.via ? { port: text.via, eta: text.viaEta } : null,
      entryStatus: isDraft ? "draft" : "confirmed",
      landViaOman: text.route === "oman",
      containerNumbers, vinNumbers, notes: text.notes,
      invoiceItems: invoices.filter(({ invoiceNumber, totalUsd }) => invoiceNumber.trim() || totalUsd).map(({ invoiceNumber, totalUsd }) => ({
        number: invoiceNumber.trim(), amountUsd: totalUsd ? Number(totalUsd) : null,
      })),
    }, originals);
    if (saved) {
      try { localStorage.removeItem(storageKey); } catch { /* No stored draft to remove. */ }
      setSuggestions([]);
      await storeDraftFiles(storageKey, []).catch(() => {});
    }
  }

  return <form className="arrival-form intake-form" onSubmit={save}>
    <details className="intake-import" open={suggestions.length > 0 || undefined}>
      <summary><Camera size={18} aria-hidden="true" /> Document autofill</summary>
      <div className="intake-import-controls">
        <label>Document type
          <select value={docType} disabled={reading} onChange={(event) => {
            setDocType(event.target.value as ShipmentDocumentType); setSuggestions([]); setMessage("");
          }}>
            {Object.entries(documentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="intake-file"><FileUp size={17} aria-hidden="true" /> Upload document
          <input type="file" disabled={reading} accept={docType === "vinList" ? ".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.csv,.txt" : ".pdf,.png,.jpg,.jpeg,.webp,.txt"}
            onChange={(event) => { void readFile(event.target.files?.[0]); event.target.value = ""; }} />
        </label>
        <label className="intake-file"><Camera size={17} aria-hidden="true" /> Scan with camera
          <input type="file" accept="image/*" capture="environment" disabled={reading}
            onChange={(event) => { void readFile(event.target.files?.[0]); event.target.value = ""; }} />
        </label>
      </div>
      {message && <p className="intake-status" role="status">{message}</p>}
      {suggestions.length > 0 && <div className="intake-review">
        <p className="intake-hint">Source · {sourceName}</p>
        {suggestions.map((item, index) => <label key={item.key}>
          <input type="checkbox" checked={item.selected} onChange={(event) => {
            const selected = event.target.checked;
            setSuggestions(suggestions.map((entry, position) => position === index ? { ...entry, selected } : entry));
          }} />
          <span><strong>{item.label}</strong><small>{item.value.replace(/\n/g, ", ")}</small></span>
        </label>)}
        <div className="intake-actions">
          <button type="button" className="detail-button" onClick={() => { setSuggestions([]); setMessage(""); }}>Discard suggestions</button>
          <button type="button" className="detail-button save-eta" disabled={!suggestions.some(({ selected }) => selected)} onClick={applySuggestions}>Apply selected fields</button>
        </div>
      </div>}
      {originals.length > 0 && <ul className="intake-originals" aria-label="Original files">
        {originals.map((file, index) => <li key={`${file.name}-${index}`}><span>{file.name}</span>
          <button type="button" className="detail-button" disabled={reading}
            onClick={() => void updateOriginals(originals.filter((_, position) => position !== index))}>Remove file</button></li>)}
      </ul>}
    </details>

    <fieldset className="intake-section">
      <legend>Cargo Information</legend>
      <div className="intake-grid">
        {managedInput("brand", "Brand", ["Brand"])}
        <label>Product Type<select value={fields.cargo} onChange={(event) => setField("cargo", event.target.value)}>
          <option value="">Select cargo type</option><option>Vehicles</option><option>Spare Parts</option>
        </select></label>
        {fields.cargo !== "Spare Parts" && input("model", "Model")}
        {input("cargoQuantity", fields.cargo === "Spare Parts" ? "Package count (PKG)" : "Vehicle quantity", { type: "number", min: "1" })}
        <label>Shipment mode<select value={fields.shipmentMode} onChange={(event) => setField("shipmentMode", event.target.value)}>
          {shipmentModes.map((mode) => <option key={mode}>{mode}</option>)}
        </select></label>
        {fields.shipmentMode !== "RORO" && input("freightUnits", fields.shipmentMode === "LCL" ? "Chargeable freight units" : "Container count", { type: "number", min: "1" })}
        {fields.shipmentMode === "Container" && input("twenty", "20 ft containers", { type: "number", min: "0" })}
        {fields.shipmentMode === "Container" && input("forty", "40 ft containers", { type: "number", min: "0" })}
        {input("billOfLading", "BL Number", { placeholder: "e.g. OOLU1234567" })}
        {input("bookingReference", "Booking Ref", { placeholder: "e.g. BK123456" })}
      </div>
      {fields.cargo === "Vehicles" && <AdditionalVehicleModels entries={models} onChange={(entries) => update({ ...form, models: entries })} />}
      {fields.shipmentMode === "Container" && <label>Container numbers <span className="intake-hint">Optional · one per line</span>
        <textarea rows={3} value={fields.containerNumbers} onChange={(event) => setField("containerNumbers", event.target.value)} />
      </label>}
      {fields.cargo !== "Spare Parts" && <label>VIN list <span className="intake-hint">Optional · one per line</span>
        <textarea rows={3} value={fields.vinNumbers} onChange={(event) => setField("vinNumbers", event.target.value)} />
      </label>}
    </fieldset>

    <fieldset className="intake-section intake-status-section">
      <legend>Dates and Status</legend>
      <div className="intake-grid">
        {input("eta", "Qatar ETA (Est. Arrival)", { type: "date" })}
        {input("viaEta", "Intermediate port ETA", { type: "date" })}
      </div>
      {!fields.eta && <p className="intake-hint">Qatar ETA pending</p>}
    </fieldset>

    <fieldset className="intake-section">
      <legend>Vessel &amp; Logistics</legend>
      <div className="intake-grid">
        {input("vesselImo", "IMO Number", { placeholder: "e.g. 9309954" })}
        {input("origin", "POL (Port of Loading)", { placeholder: "e.g. Yokohama" })}
        <label>Qatar destination<select value={fields.route} onChange={(event) => setField("route", event.target.value)}>
          <option value="sea">Hamad Port / sea</option><option value="oman">Our Store / land via Oman</option>
        </select></label>
        {input("via", "Intermediate port")}
      </div>
    </fieldset>

    <fieldset className="intake-section">
      <legend>Shipping Line (Local Agent)</legend>
      <div className="intake-grid">
        {managedInput("shippingLine", "Shipping Line", ["Shipping Line"])}
        {managedInput("carrier", "Carrier / Agent", ["Carrier"])}
      </div>
    </fieldset>

    <fieldset className="intake-section">
      <legend>Financial Documentation &amp; Estimates</legend>
      {invoices.map((invoice, index) => <div className="intake-invoice" key={index}>
        <label>Invoice number<input value={invoice.invoiceNumber} onChange={(event) => setInvoice(index, { invoiceNumber: event.target.value })} /></label>
        <label>Foreign Amount (USD)<input type="number" step=".01" min=".01" value={invoice.totalUsd} onChange={(event) => setInvoice(index, { totalUsd: event.target.value })} /></label>
        {invoices.length > 1 && <button type="button" className="icon-button" aria-label={`Remove invoice ${index + 1}`}
          onClick={() => update({ ...form, invoices: invoices.filter((_, position) => position !== index) })}><Trash2 size={17} aria-hidden="true" /></button>}
      </div>)}
      <button type="button" className="detail-button intake-inline-button" onClick={() => update({ ...form, invoices: [...invoices, { invoiceNumber: "", totalUsd: "" }] })}><Plus size={16} aria-hidden="true" /> Add invoice</button>
      <EstimatedFundSummary inputs={estimate} />
    </fieldset>

    <label>Notes<textarea rows={3} value={fields.notes} onChange={(event) => setField("notes", event.target.value)} /></label>
    {error && <p className="arrival-error" role="alert">{error}</p>}
    {duplicate && <div className="arrival-error" role="alert"><p>A shipment with this bill of lading and quantity already exists.</p>
      <button type="button" className="detail-button" onClick={() => onOpenExisting(duplicate)}>Open {shipmentTitle(duplicate)}</button>
    </div>}
    {similar && !reviewedQuantity && <div className="arrival-error" role="alert">
      <p>This bill of lading already exists. Recorded quantity {similar.cargoQuantity ?? "pending"} · entered quantity {fields.cargoQuantity}.</p>
      <div className="intake-actions">
        <button type="button" className="detail-button" onClick={() => onOpenExisting(similar)}>Open {shipmentTitle(similar)}</button>
        <button type="button" className="detail-button" onClick={() => { setReviewedQuantity(true); setSimilar(null); }}>Keep entered quantity</button>
      </div>
    </div>}
    <div className="intake-actions intake-footer">
      <button type="button" className="detail-button" disabled={reading} onClick={async () => {
        if (!window.confirm("Discard this unsaved shipment form and its queued documents?")) return;
        try { localStorage.removeItem(storageKey); } catch { /* No stored form to remove. */ }
        setSuggestions([]);
        await storeDraftFiles(storageKey, []).catch(() => {});
        onCancel();
      }}>Discard Form</button>
      <button type="button" className="detail-button" onClick={onCancel}>Close</button>
      <button type="submit" className="detail-button" value="draft" disabled={reading || !!suggestions.length}>Save Draft</button>
      <button type="submit" className="detail-button save-eta" value="confirmed" disabled={reading || !!suggestions.length}>Save Shipment</button>
    </div>
  </form>;
}
