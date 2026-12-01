"use client";

import { useState, type FormEvent } from "react";
import { Camera, FileUp, Plus, Trash2 } from "lucide-react";
import { EstimatedFundSummary } from "./estimated-fund-summary";
import { readShipmentDocument, type DocumentFields, type ShipmentDocumentType } from "./shipment-document-reader";
import { isDischarged, shipmentChoices, shipmentModes, shipmentStates, shipmentTitle, type Shipment, type ShipmentSnapshot } from "./shipments";
import { AdditionalVehicleModels, readVehicleModels, type ModelInput } from "./vehicle-models";

const emptyFields = {
  cargo: "", brand: "", model: "", cargoQuantity: "", shipmentMode: "Container",
  billOfLading: "", bookingReference: "", carrier: "", shippingLine: "", vesselImo: "", origin: "", destination: "Hamad Port",
  route: "sea", eta: "", via: "", viaEta: "", twenty: "", forty: "", freightUnits: "",
  containerNumbers: "", vinNumbers: "", notes: "", dischargedOn: "",
};

type Fields = typeof emptyFields;
type Invoice = { invoiceNumber: string; totalUsd: string };
type SavedForm = { fields: Fields; invoices: Invoice[]; models: ModelInput[] };
const defaultInvoices: Invoice[] = [{ invoiceNumber: "", totalUsd: "" }];

const documentLabels: Record<ShipmentDocumentType, string> = {
  billOfLading: "Bill of lading", invoice: "Commercial invoice", vinList: "VIN list",
};

type Suggestion = { key: keyof Fields | "invoiceNumber" | "invoiceTotal"; label: string; value: string; selected: boolean };

const normalizeRef = (value: string) => value.toUpperCase().replace(/\s/g, "");
const parseList = (value: string) => [...new Set(value.toUpperCase().split(/[\s,;]+/).filter(Boolean))];

export function NewShipment({ shipments, onSave, onCancel, onOpenExisting }: {
  shipments: Shipment[];
  onSave: (shipment: ShipmentSnapshot) => Promise<boolean>;
  onCancel: () => void;
  onOpenExisting: (shipment: Shipment) => void;
}) {
  const [form, setForm] = useState<SavedForm>({ fields: emptyFields, invoices: defaultInvoices, models: [] });
  const [state, setState] = useState<Shipment["state"]>("transit");
  const [docType, setDocType] = useState<ShipmentDocumentType>("billOfLading");
  const [review, setReview] = useState<{ items: Suggestion[]; source: string }>({ items: [], source: "" });
  const choices = shipmentChoices(shipments);
  const { items: suggestions, source: sourceName } = review;
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState<Shipment | null>(null);
  const [similar, setSimilar] = useState<Shipment | null>(null);
  const [reviewedQuantity, setReviewedQuantity] = useState(false);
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
  function setSuggestions(items: Suggestion[], source = "") {
    setReview({ items, source });
  }

  function update(next: SavedForm) {
    setForm(next);
    setDuplicate(null);
    setSimilar(null);
    setReviewedQuantity(false);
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

  function managedInput(key: "brand" | "model" | "carrier" | "shippingLine", label: string) {
    return <div className="intake-managed">
      <label>{label}<input value={fields[key]} list={`intake-${key}`} onChange={(event) => setField(key, event.target.value)} /></label>
      <datalist id={`intake-${key}`}>{choices[key].map((value) => <option value={value} key={value} />)}</datalist>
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
      const isQatarPort = !data.dischargePort || /\bhamad\b|\bqaham\b/i.test(data.dischargePort);
      const mapping: [keyof DocumentFields, Suggestion["key"], string][] = [
        ["billOfLading", "billOfLading", "Bill of lading number"],
        ["bookingReference", "bookingReference", "Booking reference"],
        ["origin", "origin", "Port of loading"],
        ["dischargePort", fields.route === "oman" || !isQatarPort ? "via" : "destination", "Port of discharge"],
        ["carrier", "carrier", "Carrier"],
        ["shippingLine", "shippingLine", "Shipping line"], ["vesselImo", "vesselImo", "Vessel IMO"],
        ["brand", "brand", "Brand"], ["model", "model", "Model"], ["cargoQuantity", "cargoQuantity", "Quantity"],
        ["cargo", "cargo", "Product type"], ["shipmentMode", "shipmentMode", "Shipment mode"], ["freightUnits", "freightUnits", "Freight unit count"],
        ["eta", isQatarPort ? "eta" : "viaEta", isQatarPort ? "Qatar ETA" : "Intermediate port ETA"],
        ["containerNumbers", "containerNumbers", "Container numbers"], ["twenty", "twenty", "20 ft containers"], ["forty", "forty", "40 ft containers"],
        ["invoiceNumber", "invoiceNumber", "Invoice number"], ["invoiceTotal", "invoiceTotal", "Invoice total (USD)"],
        ["vinNumbers", "vinNumbers", "VIN list"],
      ];
      const found = mapping.flatMap(([source, key, label]) => {
        const value = data[source];
        if (!value) return [];
        const displayedLabel = source === "dischargePort" && key === "via" ? "Intermediate port" : label;
        return [{ key, label: displayedLabel, value, selected: key === "invoiceNumber" || key === "invoiceTotal" ||
          !fields[key] || fields[key] === emptyFields[key] }];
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

    const matching = invoice.invoiceNumber
      ? invoices.findIndex((item) => normalizeRef(item.invoiceNumber) === normalizeRef(invoice.invoiceNumber)) : -1;
    const available = invoices.findIndex((item) => !item.invoiceNumber && !item.totalUsd);
    const incomplete = invoices.length === 1 && !invoice.invoiceNumber && !invoices[0].totalUsd ? 0 : -1;
    const index = matching >= 0 ? matching : incomplete >= 0 ? incomplete : available;
    const withInvoice = invoice.invoiceNumber || invoice.totalUsd
      ? index >= 0 ? invoices.map((item, position) => position === index ? {
        invoiceNumber: invoice.invoiceNumber || item.invoiceNumber, totalUsd: invoice.totalUsd || item.totalUsd,
      } : item) : [...invoices, invoice]
      : invoices;
    update({ ...form, fields: next, invoices: withInvoice });
    setSuggestions([]);
    setMessage("Selected values added. You can edit them before saving.");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reading || suggestions.length) return;
    const text = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.trim()])) as Fields;
    setError("");
    if (!text.cargo || !text.brand || !Number.isSafeInteger(estimate.cargoQuantity) || !estimate.cargoQuantity || (text.cargo === "Vehicles" && !text.model)) {
      setError("Enter the product type, brand and quantity, and a model for vehicles.");
      return;
    }
    if (isDischarged(state) && !text.dischargedOn) {
      setError("Enter the discharge date for this shipment status.");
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

    await onSave({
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
      state,
      dischargedOn: isDischarged(state) ? text.dischargedOn : "",
      eta: text.eta,
      connection: text.via ? { port: text.via, eta: text.viaEta } : null,
      landViaOman: text.route === "oman",
      containerNumbers, vinNumbers, notes: text.notes,
      invoiceItems: invoices.filter(({ invoiceNumber, totalUsd }) => invoiceNumber.trim() || totalUsd).map(({ invoiceNumber, totalUsd }) => ({
        number: invoiceNumber.trim(), amountUsd: totalUsd ? Number(totalUsd) : null,
      })),
    });
  }

  return <form className="arrival-form intake-form" onSubmit={save}>


    <fieldset className="intake-section">
      <legend>Cargo Information</legend>
      <div className="intake-grid">
        {managedInput("brand", "Brand")}
        <label>Product Type<select value={fields.cargo} onChange={(event) => setField("cargo", event.target.value)}>
          <option value="">Select cargo type</option><option>Vehicles</option><option>Spare Parts</option>
        </select></label>
        {fields.cargo !== "Spare Parts" && managedInput("model", "Model")}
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

    <details className="intake-import" open={suggestions.length > 0 || undefined}>
      <summary><Camera size={18} aria-hidden="true" /> Document autofill</summary>
      <p className="intake-hint">Files are read on this device and are never attached to the shipment.</p>
      <div className="intake-import-controls">
        <label>Document type
          <select value={docType} disabled={reading} onChange={(event) => {
            setDocType(event.target.value as ShipmentDocumentType); setSuggestions([]); setMessage("");
          }}>
            {Object.entries(documentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="intake-file"><FileUp size={17} aria-hidden="true" /> Upload document
          <input type="file" disabled={reading} accept="application/pdf,image/*,.xlsx,.csv,.txt,.docx"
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
    </details>

    <fieldset className="intake-section intake-status-section">
      <legend>Dates and Status</legend>
      <div className="intake-grid">
        <label>Shipment status<select value={state} onChange={(event) => setState(event.target.value as Shipment["state"])}>
          {Object.entries(shipmentStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {isDischarged(state) && <label>Discharge date<input type="date" required
          value={fields.dischargedOn} onChange={(event) => setField("dischargedOn", event.target.value)} /></label>}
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
        {managedInput("shippingLine", "Shipping Line")}
        {managedInput("carrier", "Carrier / Agent")}
      </div>
    </fieldset>

    <fieldset className="intake-section">
      <legend>Financial Documentation &amp; Estimates</legend>
      <datalist id="new-invoice-numbers">{choices.invoiceNumber.map((number) => <option key={number} value={number} />)}</datalist>
      {invoices.map((invoice, index) => <div className="intake-invoice" key={index}>
        <label>Invoice number<input list="new-invoice-numbers" value={invoice.invoiceNumber} onChange={(event) => setInvoice(index, { invoiceNumber: event.target.value })} /></label>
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
      <button type="button" className="detail-button" onClick={onCancel}>Close</button>
      <button type="submit" className="detail-button save-eta" value="confirmed" disabled={reading || !!suggestions.length}>Save Shipment</button>
    </div>
  </form>;
}
