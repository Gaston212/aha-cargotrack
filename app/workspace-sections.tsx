"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Pencil, Plus, RotateCcw, Search, X } from "lucide-react";
import { PageHeading } from "./shiptrack-ui";
import { calendarDaysUntil } from "./inspection-plan";
import { readShipmentDocument } from "./shipment-document-reader";
import { formatShipmentDate } from "./shipments";
import type { ChequeDetails, ChequeRecord, InputKind, ManagedInput, RecordName, WorkspaceRecord, WorkspaceRecords } from "./workspace-records";

function useRecords<T extends ManagedInput[] | ChequeRecord[]>(name: RecordName, source?: WorkspaceRecords) {
  const [record, setRecord] = useState<WorkspaceRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const localKey = `aha-cargotrack-demo-${name}`;

  async function load() {
    setError("");
    setBusy(true);
    try {
      const stored = source ? await source.loadRecord(name) : JSON.parse(localStorage.getItem(localKey) ?? "null");
      setRecord(stored ?? { name, revision: 1, snapshot: [] });
    } catch {
      setError("Could not load this section. If this is a new deployment, apply the workspace records SQL migration.");
    } finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, [name]);

  async function save(snapshot: T) {
    if (!record || busy) return false;
    setError("");
    setBusy(true);
    try {
      const result = source ? await source.saveRecord({ ...record, snapshot }) : { ...record, snapshot };
      if (!source) localStorage.setItem(localKey, JSON.stringify(result));
      setRecord(result);
      return true;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save the changes.");
      return false;
    } finally { setBusy(false); }
  }
  return { rows: (record?.snapshot ?? []) as T, ready: Boolean(record), busy, error, load, save };
}

const kinds: InputKind[] = ["Brand", "Carrier", "Shipping Line"];

export function ManageInputs({ source, canEdit }: { source?: WorkspaceRecords; canEdit: boolean }) {
  const records = useRecords<ManagedInput[]>("inputs", source);
  const [values, setValues] = useState<Partial<Record<InputKind, string>>>({});
  const [editing, setEditing] = useState<ManagedInput | null>(null);
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>, category: InputKind) {
    event.preventDefault();
    const name = values[category]?.trim();
    if (!name || !canEdit) return;
    const isEditing = (item: ManagedInput) => item.kind === category && editing?.kind === category && item.value === editing.value;
    if (records.rows.some((item) => !isEditing(item) && item.kind === category && item.value.toLowerCase() === name.toLowerCase())) {
      setMessage("This name already exists.");
      return;
    }
    if (await records.save([...records.rows.filter((item) => !isEditing(item)), { kind: category, value: name }])) {
      setMessage("Saved.");
      setValues((current) => ({ ...current, [category]: "" }));
      if (editing?.kind === category) setEditing(null);
    }
  }

  const titles: Record<InputKind, string> = { Brand: "Brands", Carrier: "Carriers / Agents", "Shipping Line": "Shipping Lines (Local Agent)" };
  return <>
    <PageHeading title="Manage Inputs" />
    {records.error && <div role="alert" className="arrival-error">{records.error} <button type="button" className="detail-button" onClick={() => void records.load()}>Retry</button></div>}
    {message && <p role="status">{message}</p>}
    <div className="manage-input-grid">
      {kinds.map((category) => <section className="operations-panel manage-input-panel" key={category}>
        <h2>{titles[category]}</h2>
        {canEdit && records.ready && <form className="manage-input-form" onSubmit={(event) => void save(event, category)}>
          <input aria-label={`Add ${category}`} value={values[category] ?? ""} placeholder={`Add new ${category.toLowerCase()}…`}
            required maxLength={100} onChange={(event) => setValues({ ...values, [category]: event.target.value })} />
          <button type="submit" className="detail-button save-eta" disabled={records.busy}>{editing?.kind === category ? "Save" : "Add"}</button>
          {editing?.kind === category && <button type="button" className="icon-button" aria-label="Cancel edit" onClick={() => {
            setEditing(null); setValues({ ...values, [category]: "" });
          }}><X size={16} aria-hidden="true" /></button>}
        </form>}
        {!records.rows.some((item) => item.kind === category) && <p>No saved names.</p>}
        <ul>{records.rows.filter((item) => item.kind === category).sort((a, b) => a.value.localeCompare(b.value)).map((item) => <li className="manage-input-row" key={item.value}>
          <span>{item.value}</span>
          {canEdit && <div className="intake-actions">
            <button className="icon-button" type="button" aria-label={`Edit ${item.value}`} disabled={records.busy} onClick={() => {
              setEditing(item); setValues({ ...values, [item.kind]: item.value }); setMessage("");
            }}><Pencil size={14} aria-hidden="true" /></button>
            <button className="icon-button" type="button" aria-label={`Remove ${item.value}`} disabled={records.busy} onClick={() => {
              if (window.confirm(`Remove ${item.value} from this input list?`)) void records.save(records.rows.filter((row) => row !== item));
            }}><X size={16} aria-hidden="true" /></button>
          </div>}
        </li>)}</ul>
      </section>)}
    </div>
  </>;
}

function SectionModal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="shiptrack-modal shiptrack-wide-modal" aria-label={title} onClose={onClose}>
    <header className="detail-head"><h2>{title}</h2><button className="icon-button" type="button" aria-label="Close dialog"
      onClick={onClose}><X size={22} aria-hidden="true" /></button></header>
    <div className="section-modal-content">{children}</div>
  </dialog>;
}

export function chequeExpiry(date: string) {
  if (!date) return "";
  const value = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(value.getTime())) return "";
  value.setUTCMonth(value.getUTCMonth() + 6);
  return value.toISOString().slice(0, 10);
}

export function chequeStatus(date: string, today: string) {
  const interval = calendarDaysUntil(today, chequeExpiry(date));
  if (interval < 0) return "Expired";
  if (interval < 30) return "Expiry Soon";
  return "Active";
}

const newCheque: ChequeDetails = { number: "", shippingLine: "", date: "", amount: null, submittedBy: "", recorded: false, notes: "" };
const qar = new Intl.NumberFormat("en-QA", { style: "currency", currency: "QAR" });

export function ChequeTracking({ source, canEdit, today }: { source?: WorkspaceRecords; canEdit: boolean; today: string }) {
  const records = useRecords<ChequeRecord[]>("cheques", source);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const [editor, setEditor] = useState<{ mode: "new" | "edit" | "replace"; record?: ChequeRecord } | null>(null);
  const [details, setDetails] = useState<ChequeDetails>(newCheque);
  const [view, setView] = useState<ChequeRecord | null>(null);
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState("");
  const [extracted, setExtracted] = useState<Partial<ChequeDetails> | null>(null);

  function start(mode: "new" | "edit" | "replace", record?: ChequeRecord) {
    setEditor({ mode, record });
    setDetails(mode === "edit" && record ? record : { ...newCheque, shippingLine: record?.shippingLine ?? "" });
    setMessage("");
    setExtracted(null);
  }

  async function scan(file?: File) {
    if (!file) return;
    setReading(true);
    setMessage("Reading cheque…");
    try {
      const fields = await readShipmentDocument(file, "cheque", setMessage);
      const values = {
        ...(fields.chequeNumber ? { number: fields.chequeNumber } : {}),
        ...(fields.chequeDate ? { date: fields.chequeDate } : {}),
        ...(fields.chequeAmount ? { amount: Number(fields.chequeAmount) } : {}),
      };
      setExtracted(Object.keys(values).length ? values : null);
      setMessage(Object.keys(values).length ? "Review the scanned values before applying them." : "No labelled cheque values were found.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not read the cheque.");
    } finally { setReading(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || !canEdit) return;
    const number = details.number.trim();
    const shippingLine = details.shippingLine.trim();
    if (!number || !shippingLine || !details.date) { setMessage("Enter the cheque number, shipping line and cheque date."); return; }
    if (records.rows.some((row) => row.id !== editor.record?.id && row.number.toLowerCase() === number.toLowerCase()
      && row.shippingLine.toLowerCase() === shippingLine.toLowerCase())) {
      setMessage("This cheque already exists for the shipping line."); return;
    }
    if (editor.mode === "replace" && editor.record?.number.toLowerCase() === number.toLowerCase()) {
      setMessage("Enter the replacement cheque number."); return;
    }
    const previous = editor.record;
    const history = previous?.history ?? [];
    const previousDetails = previous && {
      number: previous.number, shippingLine: previous.shippingLine, date: previous.date, amount: previous.amount,
      submittedBy: previous.submittedBy, recorded: previous.recorded, notes: previous.notes,
    };
    const updated: ChequeRecord = {
      ...details, number, shippingLine, id: previous?.id ?? crypto.randomUUID(),
      history: editor.mode === "replace" && previousDetails ? [...history, previousDetails] : history,
    };
    if (await records.save([...records.rows.filter((row) => row.id !== updated.id), updated])) {
      setEditor(null); setMessage(""); setView(updated);
    }
  }

  const results = records.rows.filter((record) => (status === "All statuses" || chequeStatus(record.date, today) === status)
    && [record.number, record.shippingLine, record.submittedBy].join(" ").toLowerCase().includes(query.trim().toLowerCase()));

  return <>
    <PageHeading title="Guarantee Cheque Status" actions={<>
      <label className="search"><Search size={17} aria-hidden="true" />
        <input aria-label="Search cheques" placeholder="Search cheque, line, submitted by…" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {canEdit && records.ready && <button type="button" className="detail-button save-eta intake-inline-button" onClick={() => start("new")}>
        <Plus size={17} aria-hidden="true" /> New Cheque
      </button>}
    </>} />
    {records.error && <div role="alert" className="arrival-error">{records.error} <button type="button" className="detail-button" onClick={() => void records.load()}>Retry</button></div>}
    <div className="cheque-summary status-tabs">
      {["All statuses", "Active", "Expiry Soon", "Expired"].map((option) => <button key={option} type="button" aria-pressed={status === option} onClick={() => setStatus(option)}>
        {option === "All statuses" ? "All" : option} <strong>{option === "All statuses" ? records.rows.length : records.rows.filter((item) => chequeStatus(item.date, today) === option).length}</strong>
      </button>)}
    </div>
    {editor && <SectionModal title={editor.mode === "new" ? "New Cheque" : editor.mode === "replace" ? "Replace Cheque" : "Edit Cheque"} onClose={() => setEditor(null)}>
      <form className="arrival-form" onSubmit={save}>
      <div className="intake-grid">
        <label>Shipping line<input value={details.shippingLine} required onChange={(event) => setDetails({ ...details, shippingLine: event.target.value })} /></label>
        <label>Cheque number<input value={details.number} required onChange={(event) => setDetails({ ...details, number: event.target.value })} /></label>
        <label>Cheque date<input type="date" value={details.date} required onChange={(event) => setDetails({ ...details, date: event.target.value })} /></label>
        <label>Amount (QAR)<input type="number" min="0" step=".01" value={details.amount ?? ""} onChange={(event) => setDetails({ ...details, amount: event.target.value ? Number(event.target.value) : null })} /></label>
        <label>Submitted by<input value={details.submittedBy} onChange={(event) => setDetails({ ...details, submittedBy: event.target.value })} /></label>
        <label className="intake-check"><input type="checkbox" checked={details.recorded} onChange={(event) => setDetails({ ...details, recorded: event.target.checked })} /> Recorded</label>
      </div>
      <label>Notes<textarea rows={2} value={details.notes} onChange={(event) => setDetails({ ...details, notes: event.target.value })} /></label>
      <label>Scan cheque<input type="file" accept="image/*,.pdf" disabled={reading} onChange={(event) => { void scan(event.target.files?.[0]); event.target.value = ""; }} /></label>
      {message && <p role="status">{message}</p>}
      {extracted && <div className="intake-review">
        <p>{[extracted.number, extracted.date, extracted.amount != null && qar.format(extracted.amount)].filter(Boolean).join(" · ")}</p>
        <button type="button" className="detail-button" onClick={() => {
          setDetails({ ...details, ...extracted }); setExtracted(null); setMessage("Scan values applied. Check them before saving.");
        }}>Apply scan values</button>
      </div>}
      {details.date && <p>Expiry · {formatShipmentDate(chequeExpiry(details.date))}</p>}
      <div className="intake-actions">
        <button type="button" className="detail-button" onClick={() => setEditor(null)}>Cancel</button>
        <button type="submit" className="detail-button save-eta" disabled={records.busy || reading}>Save Cheque</button>
      </div>
      </form>
    </SectionModal>}
    <div className="cheque-results">
      {results.map((record) => <section key={record.id} className="operations-panel cheque-row">
        <div><h2>{record.shippingLine}</h2><p>{record.number} · {formatShipmentDate(record.date)}</p>
          <p>Expiry · {formatShipmentDate(chequeExpiry(record.date))}</p></div>
        <span className={`status ${chequeStatus(record.date, today) === "Expired" ? "documents-urgent" : chequeStatus(record.date, today) === "Expiry Soon" ? "clearance-pending" : "delivered"}`}>{chequeStatus(record.date, today)}</span>
        <div className="intake-actions">
          <button type="button" className="detail-button" onClick={() => setView(record)}>View details</button>
          {canEdit && <><button type="button" className="detail-button" onClick={() => start("edit", record)}><Pencil size={16} aria-hidden="true" /> Edit</button>
            <button type="button" className="detail-button" onClick={() => start("replace", record)}><RotateCcw size={16} aria-hidden="true" /> Replace</button></>}
        </div>
      </section>)}
    </div>
    {!results.length && records.ready && <p>No cheques match the current filters.</p>}
    {view && !editor && <SectionModal title={`${view.shippingLine} · ${view.number}`} onClose={() => setView(null)}>
      <p>{formatShipmentDate(view.date)} · {view.amount == null ? "Amount pending" : qar.format(view.amount)} · {view.recorded ? "Recorded" : "Not recorded"}</p>
      {view.submittedBy && <p>Submitted by {view.submittedBy}</p>}{view.notes && <p>{view.notes}</p>}
      <h3>Replacement history</h3>
      {view.history.length ? <ul>{view.history.map((previous, index) => <li key={index}>{previous.number} · {formatShipmentDate(previous.date)}
        {previous.amount != null && ` · ${qar.format(previous.amount)}`}</li>)}</ul> : <p>No replacements recorded.</p>}
      {canEdit && <button type="button" className="detail-button" disabled={records.busy} onClick={async () => {
        if (window.confirm(`Delete cheque ${view.number} and its replacement history?`)
          && await records.save(records.rows.filter((row) => row.id !== view.id))) setView(null);
      }}>Delete cheque</button>}
    </SectionModal>}
  </>;
}

export type Theme = "light" | "dark" | "system";

export function AccountProfile({ username, canEdit, theme, onTheme, source, onLogout }: {
  username?: string; canEdit: boolean; theme: Theme; onTheme: (theme: Theme) => void; source?: WorkspaceRecords; onLogout?: () => Promise<void>;
}) {
  const [section, setSection] = useState<"profile" | "security">("profile");
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!source) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const current = String(values.get("current") ?? "");
    const replacement = String(values.get("replacement") ?? "");
    if (replacement !== values.get("confirmation")) { setMessage("The new passwords do not match."); return; }
    setBusy(true);
    setMessage("");
    try { await source.changePassword(current, replacement); form.reset(); setMessage("Password updated."); }
    catch (problem) { setMessage(problem instanceof Error ? problem.message : "Could not change password."); }
    finally { setBusy(false); }
  }

  return <>
    <PageHeading title="Account & Profile" actions={<div className="account-identity">
      <label>Theme <select value={theme} onChange={(event) => onTheme(event.target.value as Theme)}>
        <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
      </select></label>
      <span className="account-avatar" aria-hidden="true">{(username || "D").charAt(0).toUpperCase()}</span>
      <div><strong>{username || "Demo workspace"}</strong><small>{canEdit ? "Administrator" : "Team Member"}</small></div>
      {onLogout && <button type="button" className="detail-button danger-button" onClick={() => void onLogout()}>Logout</button>}
    </div>}>Manage workspace access and preferences.</PageHeading>
    <div className="account-shell">
      <nav aria-label="Account settings">
        <button type="button" aria-current={section === "profile" ? "page" : undefined} onClick={() => setSection("profile")}><span aria-hidden="true">👤</span><span><strong>Profile</strong><small>Identity and access</small></span></button>
        {source && <button type="button" aria-current={section === "security" ? "page" : undefined} onClick={() => setSection("security")}><span aria-hidden="true">🔒</span><span><strong>Security</strong><small>Password access</small></span></button>}
      </nav>
      <section className="operations-panel account-details">
        {section === "profile" ? <>
          <h2>👤 Profile</h2>
          <dl><div><dt>Username</dt><dd>{username || "Demo workspace"}</dd></div><div><dt>Role</dt><dd>{canEdit ? "Administrator" : "Team Member"}</dd></div></dl>
        </> : <>
          <h2>🔒 Security</h2>
          <div className="account-password-card"><div><strong>Password</strong><p>Change after current password confirmation.</p></div>
            <button type="button" className="detail-button save-eta" onClick={() => { setMessage(""); setPasswordOpen(true); }}>Change Password</button>
          </div>
        </>}
      </section>
    </div>
    {source && passwordOpen && <SectionModal title="Change Password" onClose={() => setPasswordOpen(false)}>
      <form className="arrival-form" onSubmit={change}>
        <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
        <label>New password<input name="replacement" type="password" autoComplete="new-password" minLength={6} required /></label>
        <label>Confirm new password<input name="confirmation" type="password" autoComplete="new-password" minLength={6} required /></label>
        {message && <p role="status">{message}</p>}
        <button type="submit" className="detail-button save-eta" disabled={busy}>Change password</button>
      </form>
    </SectionModal>}
  </>;
}
