"use client";

import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { IntermediatePortsFields, readIntermediatePorts } from "./intermediate-ports";
import { ShipmentScanButtons } from "./shipment-scan-buttons";
import { defaultFinance, ShipmentFinanceFields } from "./shipment-finance-fields";
import { ShipmentAmountInput } from "./shipment-amount-input";
import { EstimatedFundSummary } from "./estimated-fund-summary";
import { readShipmentDocument, type DocumentFields, type ShipmentDocumentType } from "./shipment-document-reader";
import { isDischarged, modelSuggestions, shipmentChoices, shipmentModes, shipmentStates, shipmentTitle, supplierCountry, type Shipment, type ShipmentSnapshot } from "./shipments";
import { AdditionalVehicleModels, readVehicleModels, type ModelInput } from "./vehicle-models";

const emptyFields = {
  cargo: "", brand: "", model: "", cargoQuantity: "", shipmentMode: "Container",
  billOfLading: "", bookingReference: "", carrier: "", shippingLine: "", vesselImo: "", origin: "", destination: "Hamad Port",
  eta: "", via: "", viaEta: "", twenty: "", forty: "", freightUnits: "",
  containerNumbers: "", vinNumbers: "", notes: "", dischargedOn: "",
};

type Fields = typeof emptyFields;
type Invoice = { invoiceNumber: string; totalUsd: string };
type SavedForm = { fields: Fields; invoices: Invoice[]; models: ModelInput[] };
const defaultInvoices: Invoice[] = [{ invoiceNumber: "", totalUsd: "" }];

type Suggestion = { key: keyof Fields | "invoiceNumber" | "invoiceTotal" | "invoiceCurrency" | "invoiceIncoterm" | "modelRows"; label: string; value: string; selected: boolean };

const normalizeRef = (value: string) => value.toUpperCase().replace(/\s/g, "");
const parseList = (value: string) => [...new Set(value.toUpperCase().split(/[\s,;]+/).filter(Boolean))];

export function NewShipment({ shipments, onSave, onCancel, onOpenExisting }: {
  shipments: Shipment[];
  onSave: (shipment: ShipmentSnapshot) => Promise<boolean>;
  onCancel: () => void;
  onOpenExisting: (shipment: Shipment) => void;
}) {
  const [form, setForm] = useState<SavedForm>({ fields: emptyFields, invoices: defaultInvoices, models: [] });
  const [financeFields, setFinance] = useState(defaultFinance);
  const [primaryQuantity, setPrimaryQuantity] = useState("");
  const [state, setState] = useState<Shipment["state"]>("transit");
  const [activeScan, setActiveScan] = useState<ShipmentDocumentType | "auto">("billOfLading");
  const [containerSize, setContainerSize] = useState("");
  const [review, setReview] = useState<{ items: Suggestion[]; source: string }>({ items: [], source: "" });
  const choices = shipmentChoices(shipments, form.fields.brand);
  const { items: suggestions, source: sourceName } = review;
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState<Shipment | null>(null);
  const [similar, setSimilar] = useState<Shipment | null>(null);
  const [reviewedQuantity, setReviewedQuantity] = useState(false);
  const { fields, invoices, models } = form;
  const vehicleModels = fields.cargo === "Vehicles" && fields.model
    ? readVehicleModels({ model: fields.model, quantity: primaryQuantity || (models.length ? "" : fields.cargoQuantity) }, models) : null;
  const finance = { ...financeFields, invoices: invoices.filter((item) => item.invoiceNumber.trim() || item.totalUsd).map((item) => ({
    number: item.invoiceNumber.trim(), amount: item.totalUsd ? Number(item.totalUsd) : null,
  })) };
  const estimate = {
    cargo: fields.cargo,
    shipmentMode: shipmentModes.find((mode) => mode === fields.shipmentMode) ?? "Container",
    cargoQuantity: fields.cargoQuantity ? Number(fields.cargoQuantity) : null,
    freightUnits: fields.shipmentMode === "Container" && fields.freightUnits ? Number(fields.freightUnits) : null,
    containerCounts: fields.shipmentMode === "Container" && fields.freightUnits && containerSize
      ? { twenty: containerSize === "20" ? Number(fields.freightUnits) : 0,
        forty: containerSize === "40" ? Number(fields.freightUnits) : 0 } : null,
    finance,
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
    update({ ...form, fields: { ...fields, [key]: value, ...(key === "brand" ? { origin: supplierCountry(value, shipments) } : {}) } });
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

  async function readFile(file: File | undefined, docType: ShipmentDocumentType | "auto") {
    if (!file || reading) return;
    setActiveScan(docType);
    setError("");
    setSuggestions([]);
    setMessage("Reading the document…");
    setReading(true);
    try {
      const data = await readShipmentDocument(file, docType, setMessage);
      const isQatarPort = !data.dischargePort || /\b(?:hamad|qaham|qatar|doha|mesa[iy]eed|ras laffan)\b/i.test(data.dischargePort);
      const mapping: (readonly [keyof DocumentFields, Suggestion["key"], string])[] = [
        ["billOfLading", "billOfLading", "Bill of lading number"],
        ["bookingReference", "bookingReference", "Booking reference"],
        ...(!isQatarPort ? [["dischargePort", "via", "Intermediate port"] as const] : []),
        ["carrier", "carrier", "Freight Forwarder"],
        ["shippingLine", "shippingLine", "Shipping line"], ["vesselImo", "vesselImo", "Vessel IMO"],
        ["brand", "brand", "Brand"], ["model", "model", "Model"], ["cargoQuantity", "cargoQuantity", "Quantity"],
        ["cargo", "cargo", "Product type"], ["shipmentMode", "shipmentMode", "Shipment mode"], ["freightUnits", "freightUnits", "Freight unit count"],
        ["eta", isQatarPort ? "eta" : "viaEta", isQatarPort ? "Qatar ETA" : "Intermediate port ETA"],
        ["containerNumbers", "containerNumbers", "Container numbers"], ["twenty", "twenty", "20 ft containers"], ["forty", "forty", "40 ft containers"],
        ["invoiceNumber", "invoiceNumber", "Invoice number"], ["invoiceTotal", "invoiceTotal", "Invoice amount"],
        ["invoiceCurrency", "invoiceCurrency", "Invoice currency"], ["invoiceIncoterm", "invoiceIncoterm", "Incoterm"],
        ["modelRows", "modelRows", "Vehicle models and quantities"],
        ["vinNumbers", "vinNumbers", "VIN list"],
      ];
      const found = mapping.flatMap(([source, key, label]) => {
        const value = source === "model" ? modelSuggestions(data.model)[0] : data[source];
        if (!value) return [];
        const displayedLabel = source === "dischargePort" && key === "via" ? "Intermediate port" : label;
        const current = key === "invoiceCurrency" ? financeFields.currency : key === "invoiceIncoterm" ? financeFields.incoterm
          : key === "modelRows" ? fields.model : key in fields ? fields[key as keyof Fields] : "";
        const selected = key === "invoiceCurrency" && !invoices.some((item) => item.totalUsd)
          || !current || (key in fields && current === emptyFields[key as keyof Fields]);
        return [{ key, label: displayedLabel, value, selected }];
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
    let updatedFinance = financeFields;
    let updatedModels = models;
    for (const suggestion of suggestions.filter(({ selected }) => selected)) {
      if (suggestion.key === "invoiceNumber") invoice.invoiceNumber = suggestion.value;
      else if (suggestion.key === "invoiceTotal") invoice.totalUsd = suggestion.value;
      else if (suggestion.key === "invoiceCurrency") {
        const currency = suggestion.value;
        if (currency !== updatedFinance.currency && invoices.some((item) => item.totalUsd)) {
          setError("All invoices on a shipment use the same currency. Review the invoice before applying.");
          return;
        }
        if (currency !== updatedFinance.currency) updatedFinance = { ...updatedFinance, currency, exchangeRate: currency === "USD" ? 3.64 : currency === "QAR" ? 1 : null };
      } else if (suggestion.key === "invoiceIncoterm") {
        if (updatedFinance.incoterm && updatedFinance.incoterm !== suggestion.value && invoices.some((item) => item.totalUsd)) {
          setError("All invoices on a shipment use the same Incoterm. Review the invoice before applying.");
          return;
        }
        updatedFinance = { ...updatedFinance, incoterm: suggestion.value };
      } else if (suggestion.key === "modelRows") {
        const [[model, quantity], ...more] = suggestion.value.split("\n").map((row) => row.split("\t"));
        next.model = model;
        next.cargo = "Vehicles";
        setPrimaryQuantity(quantity);
        updatedModels = more.map(([model, quantity]) => ({ model, quantity }));
      }
      else {
        next[suggestion.key] = suggestion.value;
        if (suggestion.key === "brand") next.origin = supplierCountry(suggestion.value, shipments) || next.origin;
      }
    }

    if (suggestions.some(({ key, selected }) => selected && (key === "twenty" || key === "forty"))) {
      const onlyTwenty = Number(next.twenty) > 0 && !Number(next.forty);
      const onlyForty = Number(next.forty) > 0 && !Number(next.twenty);
      if (onlyTwenty || onlyForty) setContainerSize(onlyTwenty ? "20" : "40");
      if (!next.freightUnits && (onlyTwenty || onlyForty)) next.freightUnits = onlyTwenty ? next.twenty : next.forty;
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
    setFinance(updatedFinance);
    update({ ...form, fields: next, invoices: withInvoice, models: updatedModels });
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
      setError("Enter ATA for this shipment status.");
      return;
    }
    if (text.cargo === "Vehicles" && (!vehicleModels || vehicleModels.reduce((sum, entry) => sum + entry.quantity, 0) !== estimate.cargoQuantity)) {
      setError("Enter each model quantity. Their total must match QTY.");
      return;
    }
    const formData = new FormData(event.currentTarget);
    const dates = formData.getAll("portEta");
    const intermediatePorts = readIntermediatePorts(formData.getAll("port").map((port, index) => ({ port: String(port), eta: String(dates[index] ?? "") })));
    if (!intermediatePorts) {
      setError("Enter a port name and ETA for each intermediate stop.");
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
      destination: text.destination || "Hamad Port",
      destinationCountry: "QA",
      carrier: text.carrier,
      shippingLine: text.shippingLine,
      vesselImo: text.vesselImo,
      state,
      arrivedOn: text.dischargedOn,
      dischargedOn: text.dischargedOn,
      eta: text.eta,
      intermediatePorts: isDischarged(state) ? readIntermediatePorts([{ port: text.via, eta: text.viaEta }]) ?? [] : intermediatePorts,
      containerNumbers, vinNumbers, notes: text.notes,

    });
  }

  function scanControls(type: ShipmentDocumentType | "auto", label: string) {
    return <>
      <ShipmentScanButtons document={label} reading={reading} onFile={(file) => void readFile(file, type)} />
      {activeScan === type && <>
        {message && <p className="intake-status" role="status">{message}</p>}
        {suggestions.length > 0 && <div className="intake-review">
          <p className="intake-hint">Source · {sourceName}</p>
          {suggestions.map((item, index) => <label key={item.key}>
            <input type="checkbox" checked={item.selected} onChange={(event) => {
              const selected = event.target.checked;
              setSuggestions(suggestions.map((entry, position) => position === index ? { ...entry, selected } : entry), sourceName);
            }} />
            <span><strong>{item.label}</strong><small>{item.value.replace(/\n/g, ", ")}</small></span>
          </label>)}
          <div className="intake-actions">
            <button type="button" className="detail-button" onClick={() => { setSuggestions([]); setMessage(""); }}>Discard suggestions</button>
            <button type="button" className="detail-button save-eta" disabled={!suggestions.some(({ selected }) => selected)} onClick={applySuggestions}>Apply selected fields</button>
          </div>
        </div>}
      </>}
    </>;
  }

  return <form className="arrival-form intake-form shipment-editor" onSubmit={save}>
    <div className="shipment-scan-strip">{scanControls("auto", "shipment document")}</div>
    <fieldset className="intake-section" data-section="shipment">
      <legend>Shipment Details</legend>
      <div className="intake-grid">
        {managedInput("brand", "Brand")}
        <label>Product Type<select value={fields.cargo} onChange={(event) => setField("cargo", event.target.value)}>
          <option value="">Select cargo type</option><option>Vehicles</option><option>Spare Parts</option>
        </select></label>
        {fields.cargo === "Vehicles" && managedInput("model", "Model 1")}
        {fields.cargo === "Vehicles" && <label>Model 1 quantity<input type="number" min="1" step="1"
          value={primaryQuantity} onChange={(event) => setPrimaryQuantity(event.target.value)} /></label>}
        {input("cargoQuantity", fields.cargo === "Spare Parts" ? "Package count (PKG)" : "QTY (total vehicles)", { type: "number", min: "1" })}
      </div>
      {fields.cargo === "Vehicles" && <AdditionalVehicleModels list="intake-model" entries={models} onChange={(entries) => update({ ...form, models: entries })} />}
    </fieldset>


    <fieldset className="intake-section intake-status-section" data-section="arrival">
      <legend>Arrival &amp; Status</legend>
      <div className="intake-grid">
        <label>Shipment status<select value={state} onChange={(event) => setState(event.target.value as Shipment["state"])}>
          {Object.entries(shipmentStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <div className="shipment-date-with-action"><label>ATA<input type="date" required={isDischarged(state)}
          value={fields.dischargedOn} onChange={(event) => setField("dischargedOn", event.target.value)} /></label>
          <button type="button" className="detail-button" disabled={!fields.eta} onClick={() => setField("dischargedOn", fields.eta)}>Use ETA</button></div>
        {input("eta", "Qatar ETA (Est. Arrival)", { type: "date" })}
        {!isDischarged(state) && <IntermediatePortsFields first={{ port: fields.via, eta: fields.viaEta }} onChangeFirst={({ port, eta }) =>
          update({ ...form, fields: { ...fields, via: port, viaEta: eta } })} />}
      </div>
      {!fields.eta && <p className="intake-hint">Qatar ETA pending</p>}
    </fieldset>

    <fieldset className="intake-section" data-section="shipping">
      <legend>Shipping</legend>
      {scanControls("billOfLading", "B/L")}
      <div className="intake-grid shipment-shipping-grid">
        {input("billOfLading", "BL Number", { placeholder: "e.g. OOLU1234567" })}
        {input("bookingReference", "Booking Ref", { placeholder: "e.g. BK123456" })}
        {managedInput("shippingLine", "Shipping Line")}
        {managedInput("carrier", "Freight Forwarder")}
        {input("vesselImo", "IMO Number", { placeholder: "e.g. 9309954" })}
        {input("origin", "POL (Supplier Country)", { placeholder: "e.g. CHINA" })}
        {input("destination", "Final destination in Qatar", { placeholder: "e.g. Hamad Port" })}
        <label>Shipment mode<select value={fields.shipmentMode} onChange={(event) => setField("shipmentMode", event.target.value)}>
          {shipmentModes.map((mode) => <option key={mode}>{mode}</option>)}
        </select></label>
        {fields.shipmentMode === "Container" && input("freightUnits", "Container count", { type: "number", min: "1" })}
        {fields.shipmentMode === "Container" && <label>Container Size<select value={containerSize} onChange={(event) => setContainerSize(event.target.value)}>
          <option value="">Select size</option><option value="20">20 FT</option><option value="40">40 FT</option>
        </select></label>}
      </div>
      {fields.shipmentMode === "Container" && <details className="shipment-disclosure">
        <summary className="detail-button">Container numbers</summary>
        <label>One container number per line<textarea rows={3} value={fields.containerNumbers} onChange={(event) => setField("containerNumbers", event.target.value)} /></label>
      </details>}
    </fieldset>

    <fieldset className="intake-section" data-section="invoicing">
      <legend>Invoicing</legend>
      {scanControls("invoice", "invoice")}
      <datalist id="new-invoice-numbers">{choices.invoiceNumber.map((number) => <option key={number} value={number} />)}</datalist>
      {invoices.map((invoice, index) => <div className="intake-invoice" key={index}>
        <label>Invoice number<input list="new-invoice-numbers" value={invoice.invoiceNumber} onChange={(event) => setInvoice(index, { invoiceNumber: event.target.value })} /></label>
        <label>Invoice amount ({finance.currency})<ShipmentAmountInput minimum={0.01} value={invoice.totalUsd} onValueChange={(amount) => setInvoice(index, { totalUsd: amount })} /></label>
        {invoices.length > 1 && <button type="button" className="icon-button" aria-label={`Remove invoice ${index + 1}`}
          onClick={() => update({ ...form, invoices: invoices.filter((_, position) => position !== index) })}><Trash2 size={17} aria-hidden="true" /></button>}
      </div>)}
      <button type="button" className="detail-button intake-inline-button" onClick={() => update({ ...form, invoices: [...invoices, { invoiceNumber: "", totalUsd: "" }] })}><Plus size={16} aria-hidden="true" /> Add invoice</button>
      <ShipmentFinanceFields section="invoice" value={financeFields} onChange={setFinance} />
    </fieldset>
    <fieldset className="intake-section" data-section="costs">
      <legend>Costs</legend>
      <ShipmentFinanceFields section="costs" value={financeFields} onChange={setFinance} />
      <EstimatedFundSummary inputs={estimate} />
    </fieldset>

    {fields.cargo !== "Spare Parts" && <fieldset className="intake-section" data-section="vin">
      <legend>VIN List</legend>
      {scanControls("vinList", "VIN list")}
      <details className="shipment-disclosure">
        <summary className="detail-button">VIN list</summary>
        <label>One VIN per line<textarea rows={3} value={fields.vinNumbers} onChange={(event) => setField("vinNumbers", event.target.value)} /></label>
      </details>
    </fieldset>}
    <fieldset className="intake-section" data-section="notes">
      <legend>Notes</legend>
      <label>Shipment notes<textarea rows={3} value={fields.notes} onChange={(event) => setField("notes", event.target.value)} /></label>
    </fieldset>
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
