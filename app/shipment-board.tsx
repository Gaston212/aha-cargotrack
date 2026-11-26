"use client";

import { useEffect, useRef, useState } from "react";
import { BarChart3, CalendarClock, ChevronDown, ChevronsLeft, ChevronsRight, CreditCard, Inbox, LayoutDashboard, Package, Plus, Search, Settings, X } from "lucide-react";
import Image from "next/image";
import { InspectionPlanner } from "./inspection-planner";
import { EstimatedFundSummary } from "./estimated-fund-summary";
import { nextCalendarDay } from "./inspection-plan";
import { arrivalStopDetails, qatarCalendarDay } from "./arrival-review";
import { NeedsAttention } from "./needs-attention";
import { NewShipment } from "./new-shipment";
import { ShipmentAnalytics } from "./shipment-analytics";
import { trackingPortal, TrackingPortals } from "./tracking-portals";
import { AccountProfile, ChequeTracking, ManageInputs, type Theme } from "./workspace-sections";
import type { InputKind, ManagedInput, WorkspaceRecords } from "./workspace-records";
import { dashboardGroups, OperationsDashboard, type DashboardGroup } from "./operations-dashboard";
import { clearanceStates, demoShipments, formatShipmentDate, isDelivered, shipmentCanReceived, shipmentClearance, shipmentContainerCount, shipmentIsDraft, shipmentStates, shipmentTitle, type ArrivalStop, type Shipment, type ShipmentSnapshot } from "./shipments";
import { ShipmentArrival, ShipmentArrivalForm } from "./shipment-arrival";
import { ShipmentDocumentsForm } from "./shipment-documents";
import { ShipmentEdit } from "./shipment-edit";
import { ShipmentFiles, pendingAttachmentKey, storeDraftFiles, type ShipmentFilesAccess } from "./shipment-files";
import { ShipmentSpreadsheet } from "./shipment-spreadsheet";

const states = Object.keys(shipmentStates) as Shipment["state"][];
const shipmentStorageKey = "aha-cargotrack-demo-arrivals";
const dialogTitles = { details: "", create: "New Shipment", eta: "Edit ETA", planner: "Inspection Planner", edit: "Edit Shipment", record: "Record Arrival", documents: "Edit Documents" };
const demoCreatedKey = "aha-cargotrack-demo-shipments";
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const shipmentFilters = [
  { key: "brand", label: "Brand", value: (s: Shipment) => s.brand },
  { key: "cargo", label: "Cargo type", value: (s: Shipment) => s.cargo },
  { key: "mode", label: "Shipment mode", value: (s: Shipment) => s.shipmentMode ?? "Container" },
  { key: "clearance", label: "Clearance status", value: (s: Shipment) => {
    const clearance = shipmentClearance(s);
    return clearance && clearanceStates[clearance];
  } },
  { key: "carrier", label: "Carrier", value: (s: Shipment) => s.carrier },
] as const;

type ShipmentFilters = Partial<Record<(typeof shipmentFilters)[number]["key"], string>>;

type DatabaseWorkspace = WorkspaceRecords & ShipmentFilesAccess & {
  shipments: Shipment[];
  userId: string;
  username: string;
  canEdit: boolean;
  signOut: () => Promise<void>;
  actionError: string;
  save: (shipment: Shipment) => Promise<void>;
  create: (snapshot: ShipmentSnapshot) => Promise<Shipment>;
  createMany: (snapshots: ShipmentSnapshot[]) => Promise<void>;
};

const workspacePages = {
  dashboard: { label: "Dashboard", icon: LayoutDashboard },
  shipments: { label: "Shipments", icon: Package },
  inputs: { label: "Manage Inputs", icon: Inbox },
  tracking: { label: "Tracking Portals", icon: Search },
  cheques: { label: "Cheque Tracking", icon: CreditCard },
  analytics: { label: "Analytics", icon: BarChart3 },
} as const;

type WorkspacePage = keyof typeof workspacePages | "account";

export function ShipmentBoard({ database }: { database?: DatabaseWorkspace }) {
  const [page, setPage] = useState<WorkspacePage>("dashboard");
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setTheme] = useState<Theme>("system");
  const [inputs, setInputs] = useState<ManagedInput[]>([]);
  const [trackingMessage, setTrackingMessage] = useState("");
  const [dashboardGroup, setDashboardGroup] = useState<DashboardGroup>("total");
  const [query, setQuery] = useState("");
  const [registerFilters, setRegisterFilters] = useState<ShipmentFilters>({});
  const [selectedState, setSelectedState] = useState<Shipment["state"] | "all">("all");
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [dialogPage, setDialogPage] = useState<keyof typeof dialogTitles>("details");
  const [shipmentChanges, setShipmentChanges] = useState<Record<string, Partial<Shipment>>>({});
  const [createdDemo, setCreatedDemo] = useState<Shipment[]>([]);
  const [selectedStop, setSelectedStop] = useState<ArrivalStop>("destination");
  const [today, setToday] = useState("");
  const [reviewMessage, setReviewMessage] = useState("");
  const [writeError, setWriteError] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canEdit = database?.canEdit ?? true;
  const isDemo = !database;

  useEffect(() => {
    try {
      const saved = localStorage.getItem("aha-cargotrack-appearance");
      if (saved === "light" || saved === "dark") setTheme(saved);
      setCollapsed(localStorage.getItem("aha-cargotrack-sidebar") === "collapsed");
    } catch { /* Use the default appearance. */ }
  }, []);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => {
      document.documentElement.dataset.theme = theme === "system" ? (preference.matches ? "dark" : "light") : theme;
    };
    update();
    preference.addEventListener("change", update);
    return () => {
      preference.removeEventListener("change", update);
      delete document.documentElement.dataset.theme;
    };
  }, [theme]);
  useEffect(() => {
    let active = true;
    if (database) void database.loadRecord("inputs").then((record) => {
      if (active) setInputs(record.snapshot as ManagedInput[]);
    }).catch(() => { if (active) setInputs([]); });
    else {
      try { setInputs(JSON.parse(localStorage.getItem("aha-cargotrack-demo-inputs") ?? "null")?.snapshot ?? []); }
      catch { setInputs([]); }
    }
    return () => { active = false; };
  }, [page, database?.userId]);

  useEffect(() => {
    if (!isDemo) return;
    try {
      const saved = localStorage.getItem(shipmentStorageKey);
      const plans = saved ? JSON.parse(saved) : null;
      if (plans && typeof plans === "object" && !Array.isArray(plans)) setShipmentChanges(plans);
      const created = JSON.parse(localStorage.getItem(demoCreatedKey) ?? "[]");
      if (Array.isArray(created)) setCreatedDemo(created);
    } catch {
      // The demo still works when browser storage is unavailable.
    }
  }, [isDemo]);

  useEffect(() => {
    const refreshDate = () => setToday(qatarCalendarDay());
    refreshDate();
    const timer = window.setInterval(refreshDate, 30_000);
    window.addEventListener("focus", refreshDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshDate);
    };
  }, []);

  const shipments = database?.shipments ?? [...demoShipments, ...createdDemo].map((shipment) => ({
    ...shipment,
    ...shipmentChanges[shipment.reference],
  }));

  const needle = query.trim().toLowerCase();
  const visibleShipments = shipments.filter((shipment) => {
    const matchesState = selectedState === "all" || shipment.state === selectedState;
    const searchableValues = [
      shipment.reference, shipment.draftReference, shipmentTitle(shipment), shipment.cargo, shipment.brand, shipment.model,
      shipment.origin, shipment.destination, shipment.carrier, shipment.connection?.port, shipment.shipmentMode,
      shipment.billOfLading, shipment.bookingReference, shipment.notes, shipment.shippingLine, shipment.vesselImo, ...(shipment.containerNumbers ?? []),
      ...(shipment.vinNumbers ?? []), ...(shipment.invoiceItems ?? []).map((invoice) => invoice.number),
    ].filter(Boolean).join(" ").toLowerCase();
    return matchesState && dashboardGroups[dashboardGroup].matches(shipment)
      && shipmentFilters.every(({ key, value }) => !registerFilters[key] || registerFilters[key] === value(shipment))
      && needle.split(/\s+/).every((word) => searchableValues.includes(word));
  });

  function openRegister(group: DashboardGroup) {
    setDashboardGroup(group);
    setSelectedState("all");
    setRegisterFilters({});
    setQuery("");
    setPage("shipments");
  }

  useEffect(() => {
    if ((selectedShipment || dialogPage === "create") && !dialogRef.current?.open) {
      dialogRef.current?.showModal();
    }
  }, [selectedShipment, dialogPage]);

  function openShipment(shipment: Shipment, page: keyof typeof dialogTitles = "details") {
    if (savingRef.current) return;
    setWriteError("");
    setTrackingMessage("");
    setSelectedStop("destination");
    setDialogPage(page);
    setSelectedShipment(shipment);
  }

  async function persistShipment(shipment: Shipment, changes: Partial<Shipment>) {
    if (!canEdit || savingRef.current) return false;
    const reference = shipment.reference;
    const updatedShipment = { ...shipment, ...changes };
    const etaReminders = { ...updatedShipment.etaReminders };
    for (const stop of ["destination", "intermediate"] as const) {
      const previous = arrivalStopDetails(shipment, stop);
      const updated = arrivalStopDetails(updatedShipment, stop);
      if (updated?.eta !== previous?.eta || updated?.port !== previous?.port || updated?.arrivedOn) {
        delete etaReminders[stop];
      }
    }
    if (database) {
      return runWrite(async () => {
        await database.save({ ...updatedShipment, etaReminders });
      });
    }
    const next = { ...shipmentChanges, [reference]: { ...shipmentChanges[reference], ...changes, etaReminders } };
    setShipmentChanges(next);
    try {
      localStorage.setItem(shipmentStorageKey, JSON.stringify(next));
    } catch {
      // Keep the update for the current session.
    }
    return true;
  }

  async function runWrite(write: () => Promise<void>) {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    setWriteError("");
    try {
      await write();
      return true;
    } catch (error) {
      setWriteError(error instanceof Error ? error.message : "Could not save changes. Try again.");
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function saveShipment(changes: Partial<Shipment>) {
    if (!selectedShipment) return;
    if (await persistShipment(selectedShipment, changes)) dialogRef.current?.close();
  }

  async function createShipment(snapshot: ShipmentSnapshot, originals: File[]) {
    if (!canEdit) return false;
    return runWrite(async () => {
      const shipment = database ? await database.create(snapshot)
        : { ...snapshot, reference: `DEMO-${crypto.randomUUID()}` };
      if (!database) {
        const created = [...createdDemo, shipment];
        setCreatedDemo(created);
        try { localStorage.setItem(demoCreatedKey, JSON.stringify(created)); } catch { /* Keep the current session usable. */ }
      }
      if (database && originals.length) {
        const attempts = await Promise.allSettled(originals.map((file) => database.uploadAttachment(shipment.reference, file)));
        const failed = originals.filter((_, index) => attempts[index].status === "rejected");
        if (failed.length) {
          try {
            await storeDraftFiles(pendingAttachmentKey(database.userId, shipment.reference), failed);
            setWriteError("The shipment was saved. Retry the remaining original files from Attached documents.");
          } catch {
            setWriteError("The shipment was saved. Re-select any missing files under Attached documents.");
          }
        }
      }
      openRegister("total");
      setSelectedShipment(shipment);
      setDialogPage("details");
    });
  }

  async function saveInput(kind: InputKind, value: string) {
    const append = (entries: ManagedInput[]) => entries.some((entry) => entry.kind === kind && entry.value.toLowerCase() === value.toLowerCase())
      ? entries : [...entries, { kind, value }];
    if (database) {
      const record = await database.loadRecord("inputs");
      const next = await database.saveRecord({ ...record, snapshot: append(record.snapshot as ManagedInput[]) });
      setInputs(next.snapshot as ManagedInput[]);
    } else {
      const next = append(inputs);
      localStorage.setItem("aha-cargotrack-demo-inputs", JSON.stringify({ name: "inputs", revision: 1, snapshot: next }));
      setInputs(next);
    }
  }

  async function importShipments(snapshots: ShipmentSnapshot[]) {
    if (!canEdit) return false;
    return runWrite(async () => {
      if (database) await database.createMany(snapshots);
      else {
        const created = [...createdDemo, ...snapshots.map((snapshot) => ({ ...snapshot, reference: `DEMO-${crypto.randomUUID()}` }))];
        setCreatedDemo(created);
        try { localStorage.setItem(demoCreatedKey, JSON.stringify(created)); } catch { /* Keep the current session usable. */ }
      }
    });
  }

  async function reviewArrival(shipment: Shipment, stop: ArrivalStop, action: "update" | "record" | "remind") {
    if (!canEdit || savingRef.current) return;
    setWriteError("");
    setReviewMessage("");
    if (action === "remind") {
      const details = arrivalStopDetails(shipment, stop);
      if (!details) return;
      const remindOn = nextCalendarDay(qatarCalendarDay());
      if (!await persistShipment(shipment, { etaReminders: { ...shipment.etaReminders, [stop]: { eta: details.eta, port: details.port, remindOn } } })) return;
      setReviewMessage(`${shipmentTitle(shipment)} · ${details.port} reminder set for ${formatShipmentDate(remindOn)}.`);
      return;
    }
    setSelectedStop(stop);
    setDialogPage(action === "record" ? "record" : "eta");
    setSelectedShipment(shipment);
  }

  const selectedClearance = selectedShipment && shipmentClearance(selectedShipment);
  const selectedTracking = selectedShipment && (trackingPortal(selectedShipment.shippingLine ?? "") ?? trackingPortal(selectedShipment.carrier));
  const dialogTitle = dialogTitles[dialogPage];

  return (
    <>
      <header className="masthead">
        <div className="frame masthead-inner">
          <div className="brand">
            <Image className="workspace-logo" src="/aha.png" alt="AHA" width={40} height={40} unoptimized />
            <span>AHA CargoTrack</span>
          </div>
          {database ? <div className="workspace-account">
            <span className="demo-label">{canEdit ? "Admin" : "User"}</span>
            <button className="detail-button" type="button" onClick={() => void database.signOut()}>Sign out</button>
          </div> : <span className="demo-label">Demo data</span>}
        </div>
      </header>
      <div className={`frame operations-layout${collapsed ? " sidebar-collapsed" : ""}`}>
        <aside className="workspace-sidebar">
          <button type="button" className="sidebar-toggle" aria-expanded={!collapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => {
              const next = !collapsed; setCollapsed(next);
              try { localStorage.setItem("aha-cargotrack-sidebar", next ? "collapsed" : "expanded"); } catch { /* Session preference. */ }
            }}>{collapsed ? <ChevronsRight size={20} /> : <><span>AHA ShipTrack</span><ChevronsLeft size={20} /></>}</button>
          <nav className="operations-nav" aria-label="Workspace">
            {(Object.keys(workspacePages) as (keyof typeof workspacePages)[]).map((key) => {
              const { label, icon: Icon } = workspacePages[key];
              return <button key={key} type="button" aria-label={label} title={collapsed ? label : undefined}
                aria-current={page === key ? "page" : undefined} onClick={() => key === "shipments" ? openRegister("total") : setPage(key)}>
                <Icon size={20} aria-hidden="true" /><span>{label}</span>
              </button>;
            })}
          </nav>
          {!collapsed && <section className="sidebar-stats" aria-label="Quick Stats">
            <h2>Quick Stats</h2>
            <button type="button" onClick={() => openRegister("total")}>Total <strong>{shipments.length}</strong></button>
            <button type="button" onClick={() => openRegister("transit")}>In Transit <strong>{shipments.filter(dashboardGroups.transit.matches).length}</strong></button>
            <button type="button" onClick={() => openRegister("pending")}>Pending Clearance <strong>{shipments.filter(dashboardGroups.pending.matches).length}</strong></button>
          </section>}
          <button className="sidebar-account" type="button" aria-label="Account & Profile" aria-current={page === "account" ? "page" : undefined}
            onClick={() => setPage("account")}><Settings size={20} aria-hidden="true" /><span>Account &amp; Profile</span></button>
        </aside>
      <main className="workspace operations-main">
        {database?.actionError && <p role="alert">{database.actionError}</p>}
        {!selectedShipment && writeError && <p className="arrival-error" role="alert">{writeError}</p>}
        {page === "dashboard" ? <OperationsDashboard shipments={shipments} today={today} onOpenRegister={openRegister} onView={openShipment}>
          {today && <NeedsAttention shipments={shipments} today={today} message={reviewMessage} onAction={reviewArrival} canEdit={canEdit}
          onViewDetails={openShipment} onEditDocuments={(shipment) => openShipment(shipment, "documents")}
          onReceiveDocuments={async (shipment) => {
            if (!await persistShipment(shipment, { originalDocumentsReceived: true })) return;
            setReviewMessage(`${shipmentTitle(shipment)} · Original documents marked as received.`);
          }} />}
        </OperationsDashboard> : page === "shipments" ? <>
        <h1>Shipments</h1>
        <section className="manifest" aria-labelledby="manifest-title">
          <div className="manifest-head">
            <div>
              <h2 id="manifest-title">Shipment Register</h2>
              <p aria-live="polite">{visibleShipments.length} of {shipments.length} shipments</p>
              {dashboardGroup !== "total" && <p>
                <button type="button" className="operations-filter-chip" aria-label={`Clear ${dashboardGroups[dashboardGroup].label} filter`}
                  onClick={() => setDashboardGroup("total")}>{dashboardGroups[dashboardGroup].label}<X size={14} aria-hidden="true" /></button>
              </p>}
            </div>
            <div className="filters">
              <label className="search">
                <Search size={18} aria-hidden="true" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} type="search"
                  aria-label="Search shipments" placeholder="Search shipments" />
              </label>
              <div className="status-filter">
                <select aria-label="Shipment status" value={selectedState}
                  onChange={(event) => {
                    setDashboardGroup("total");
                    setSelectedState(event.target.value as Shipment["state"] | "all");
                  }}>
                  <option value="all">All statuses</option>
                  {states.map((state) => <option key={state} value={state}>{shipmentStates[state]}</option>)}
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </div>
            </div>
          </div>
          <details className="register-filters">
            <summary>Filters {Object.values(registerFilters).filter(Boolean).length || ""}</summary>
            <div>
              {shipmentFilters.map(({ key, label, value }) => (
                <label key={key}>{label}
                  <select value={registerFilters[key] ?? ""}
                    onChange={(event) => setRegisterFilters({ ...registerFilters, [key]: event.target.value })}>
                    <option value="">All</option>
                    {Array.from(new Set(shipments.map(value).filter(Boolean))).sort().map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </details>
          {canEdit && <div className="register-create">
            <button className="detail-button save-eta intake-inline-button" type="button" onClick={() => {
              setSelectedShipment(null); setWriteError(""); setDialogPage("create");
            }}><Plus size={17} aria-hidden="true" /> New Shipment</button>
          </div>}
          <ShipmentSpreadsheet filtered={visibleShipments} all={shipments} canEdit={canEdit} onImport={importShipments} />
          <div className="desktop-register">
            <table aria-labelledby="manifest-title">
              <thead><tr>
                <th scope="col">Shipment</th><th scope="col">Route</th><th scope="col">Carrier</th>
                <th scope="col">Estimated Arrival</th><th scope="col">Status</th><th scope="col">Details</th>
              </tr></thead>
              <tbody>
                {visibleShipments.map((shipment) => <tr key={shipment.reference}>
                  <th scope="row"><button type="button" className="shipment-title-button" onClick={() => openShipment(shipment)}>{shipmentTitle(shipment)}</button><span className="cargo">{shipment.cargo}{shipmentIsDraft(shipment) && " · Draft"}</span></th>
                  <td>{shipment.origin}<span className="route-separator"> / </span>{shipment.destination}</td>
                  <td><bdi>{shipment.carrier}</bdi></td>
                  <td><ShipmentArrival shipment={shipment} onEdit={canEdit ? () => openShipment(shipment, "eta") : undefined} /></td>
                  <td><span className={`status ${shipment.state}`}>{shipmentStates[shipment.state]}</span></td>
                  <td><button type="button" className="detail-button" aria-label={`View details for ${shipmentTitle(shipment)}`}
                    onClick={() => openShipment(shipment)}>View details</button></td>
                </tr>)}
                {visibleShipments.length === 0 && <tr><td className="empty" colSpan={6}>No shipments match your search.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mobile-register">
            {visibleShipments.length === 0 ? (
              <p className="empty">No shipments match your search.</p>
            ) : (
              <ul className="shipment-cards">
                {visibleShipments.map((shipment) => (
                  <li key={shipment.reference} className="shipment-card">
                    <div className="shipment-card-head">
                      <div>
                        <h3><button type="button" className="shipment-title-button" onClick={() => openShipment(shipment)}>{shipmentTitle(shipment)}</button></h3>
                        <span className="cargo">{shipment.cargo}{shipmentIsDraft(shipment) && " · Draft"}</span>
                      </div>
                      <span className={`status ${shipment.state}`}>{shipmentStates[shipment.state]}</span>
                    </div>
                    <dl>
                      <div><dt>Route</dt><dd>{shipment.origin} / {shipment.destination}</dd></div>
                      <div><dt>Carrier</dt><dd>{shipment.carrier}</dd></div>
                      <div><dt>Arrival</dt><dd><ShipmentArrival shipment={shipment} onEdit={canEdit ? () => openShipment(shipment, "eta") : undefined} /></dd></div>
                    </dl>
                    <button type="button" className="detail-button" aria-label={`View details for ${shipmentTitle(shipment)}`}
                      onClick={() => openShipment(shipment)}>View details</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
        </> : page === "tracking" ? <TrackingPortals />
          : page === "inputs" ? <ManageInputs source={database} canEdit={canEdit} />
            : page === "cheques" ? <ChequeTracking source={database} canEdit={canEdit} today={today} />
              : page === "analytics" ? <ShipmentAnalytics shipments={shipments} today={today} onView={openShipment} />
                : <AccountProfile username={database?.username} canEdit={canEdit} source={database} theme={theme} onTheme={(next) => {
                  setTheme(next);
                  try { localStorage.setItem("aha-cargotrack-appearance", next); } catch { /* Session preference. */ }
                }} />}
      </main>
      </div>
      <dialog ref={dialogRef} className={dialogPage === "planner" || dialogPage === "create" ? "planner-dialog" : undefined}
        aria-labelledby="detail-title" onCancel={(event) => { if (savingRef.current) event.preventDefault(); }}
        onClose={() => { setDialogPage("details"); setSelectedShipment(null); setWriteError(""); }}>
        {dialogPage === "create" && <>
          <div className="detail-head"><h2 id="detail-title">New Shipment</h2>
            <button type="button" className="icon-button" aria-label="Close new shipment" disabled={saving}
              onClick={() => dialogRef.current?.close()}><X size={22} aria-hidden="true" /></button>
          </div>
          {writeError && <p className="arrival-error" role="alert">{writeError}</p>}
          {saving && <p role="status">Saving…</p>}
          <fieldset className="workspace-dialog-content" disabled={saving}>
            <NewShipment storageKey={`aha-cargotrack-new-shipment:${database?.userId ?? "demo"}`} shipments={shipments} inputs={inputs}
              onSave={createShipment} onSaveInput={saveInput} onCancel={() => dialogRef.current?.close()} onOpenExisting={openShipment} />
          </fieldset>
        </>}
        {selectedShipment && <>
          <div className="detail-head">
            <h2 id="detail-title">{dialogTitle && `${dialogTitle} · `}{shipmentTitle(selectedShipment)}</h2>
            <button type="button" className="icon-button" aria-label="Close details" disabled={saving}
              onClick={() => dialogRef.current?.close()}><X size={22} aria-hidden="true" /></button>
          </div>
          {writeError && <p className="arrival-error" role="alert">{writeError}</p>}
          {saving && <p role="status">Saving…</p>}
          <fieldset className="workspace-dialog-content" disabled={saving}>
          {dialogPage === "eta" && (
            <ShipmentArrivalForm shipment={selectedShipment} focusStop={selectedStop} onSave={saveShipment}
              onCancel={() => dialogRef.current?.close()} />
          )}
          {dialogPage === "record" && (
            <form className="arrival-form" onSubmit={(event) => {
              event.preventDefault();
              const arrivedOn = String(new FormData(event.currentTarget).get("arrivedOn") ?? "");
              if (!arrivedOn || arrivedOn > qatarCalendarDay()) return;
              if (selectedStop === "intermediate" && selectedShipment.connection) {
                saveShipment({ connection: { ...selectedShipment.connection, arrivedOn } });
              } else if (selectedStop === "destination") {
                saveShipment({ arrivedOn, state: "arrived" });
              }
            }}>
              <label>Actual arrival at {arrivalStopDetails(selectedShipment, selectedStop)?.port}
                <input name="arrivedOn" type="date" required defaultValue={today} max={today} autoFocus />
              </label>
              <div className="arrival-actions">
                <button type="button" className="detail-button" onClick={() => dialogRef.current?.close()}>Cancel</button>
                <button type="submit" className="detail-button save-eta">Save Arrival</button>
              </div>
            </form>
          )}
          {dialogPage === "edit" && (
            <ShipmentEdit shipment={selectedShipment} onSave={saveShipment} onCancel={() => setDialogPage("details")} />
          )}
          {dialogPage === "documents" && (
            <ShipmentDocumentsForm shipment={selectedShipment} onSave={saveShipment} onCancel={() => dialogRef.current?.close()} />
          )}
          {dialogPage === "planner" && <InspectionPlanner shipment={selectedShipment} />}
          {dialogPage === "details" && (
            <>
              <dl>
                <div><dt>Arrival</dt><dd><ShipmentArrival shipment={selectedShipment} onEdit={canEdit ? () => setDialogPage("eta") : undefined} /></dd></div>
                {shipmentIsDraft(selectedShipment) && <div><dt>Record</dt><dd>Draft</dd></div>}
                <div><dt>Cargo</dt><dd>{selectedShipment.cargo}</dd></div>
                {selectedShipment.brand && <div><dt>Brand</dt><dd>{selectedShipment.brand}</dd></div>}
                {!!selectedShipment.vehicleModels?.length && <div><dt>Vehicle models</dt>
                  <dd>{selectedShipment.vehicleModels.map((entry) => `${entry.model} (${entry.quantity})`).join(", ")}</dd></div>}
                {!selectedShipment.vehicleModels?.length && selectedShipment.model && <div><dt>Model</dt><dd>{selectedShipment.model}</dd></div>}
                {selectedShipment.cargoQuantity != null && (
                  <div><dt>{selectedShipment.cargo === "Spare Parts" ? "Package count (PKG)" : "Vehicle quantity"}</dt><dd>{selectedShipment.cargoQuantity}</dd></div>
                )}
                <div><dt>Shipment mode</dt><dd>{selectedShipment.shipmentMode ?? "Container"}</dd></div>
                {(selectedShipment.shipmentMode ?? "Container") === "Container" && shipmentContainerCount(selectedShipment) > 0 && (
                  <div><dt>Container count</dt><dd>{shipmentContainerCount(selectedShipment)}</dd></div>
                )}
                {selectedShipment.shipmentMode === "LCL" && selectedShipment.freightUnits != null && (
                  <div><dt>Chargeable freight units</dt><dd>{selectedShipment.freightUnits}</dd></div>
                )}
                {selectedShipment.containerCounts && (
                  <div><dt>Container sizes</dt><dd>{selectedShipment.containerCounts.twenty} × 20 ft · {selectedShipment.containerCounts.forty} × 40 ft</dd></div>
                )}
                <div><dt>Route</dt><dd>{selectedShipment.origin} / {selectedShipment.destination}</dd></div>
                <div><dt>Destination country</dt><dd>{selectedShipment.destinationCountry}</dd></div>
                <div><dt>Carrier</dt><dd><bdi>{selectedShipment.carrier}</bdi></dd></div>
                {selectedShipment.shippingLine && <div><dt>Shipping line</dt><dd>{selectedShipment.shippingLine}</dd></div>}
                {selectedShipment.vesselImo && <div><dt>Vessel IMO</dt><dd>{selectedShipment.vesselImo}</dd></div>}
                {selectedShipment.billOfLading && <div><dt>Bill of lading</dt><dd><bdi>{selectedShipment.billOfLading}</bdi></dd></div>}
                {selectedShipment.bookingReference && <div><dt>Booking reference</dt><dd><bdi>{selectedShipment.bookingReference}</bdi></dd></div>}
                {selectedShipment.landViaOman && <div><dt>Qatar route</dt><dd>Land via Oman</dd></div>}
                {!!selectedShipment.containerNumbers?.length && <div><dt>Container numbers</dt><dd>{selectedShipment.containerNumbers.join(", ")}</dd></div>}
                {!!selectedShipment.vinNumbers?.length && <div><dt>VINs</dt><dd>{selectedShipment.vinNumbers.join(", ")}</dd></div>}
                {selectedShipment.invoiceItems?.map((invoice, index) => <div key={index}>
                  <dt>{invoice.number || `Invoice ${index + 1}`}</dt><dd>{invoice.amountUsd == null ? "—" : usd.format(invoice.amountUsd)}</dd>
                </div>)}
                {selectedShipment.notes && <div><dt>Notes</dt><dd>{selectedShipment.notes}</dd></div>}
                <div><dt>Status</dt><dd>{shipmentStates[selectedShipment.state]}</dd></div>
                <div><dt>Original Documents</dt><dd>{selectedShipment.originalDocumentsReceived ? "Received" : "Not received"}</dd></div>
                <div><dt>CAN</dt><dd>{shipmentCanReceived(selectedShipment) ? "Received" : "Not received"}</dd></div>
                {selectedShipment.invoiceAmountUsd != null && (
                  <div><dt>Invoice total</dt><dd>{usd.format(selectedShipment.invoiceAmountUsd)}</dd></div>
                )}
                {selectedShipment.arrivedOn && <div><dt>Actual arrival</dt><dd>{formatShipmentDate(selectedShipment.arrivedOn)}</dd></div>}
                {selectedShipment.connection?.arrivedOn && (
                  <div><dt>Arrival at {selectedShipment.connection.port}</dt><dd>{formatShipmentDate(selectedShipment.connection.arrivedOn)}</dd></div>
                )}
                {selectedClearance && <>
                  <div><dt>Discharged</dt><dd>{formatShipmentDate(selectedShipment.dischargedOn!)}</dd></div>
                  <div><dt>Clearance</dt><dd>{clearanceStates[selectedClearance]}</dd></div>
                </>}
              </dl>
              {(selectedShipment.billOfLading || !!selectedShipment.containerNumbers?.length || selectedShipment.vesselImo) && <div className="shipment-actions">
                {selectedTracking && selectedShipment.billOfLading && <a href={selectedTracking[1]} target="_blank" rel="noopener noreferrer" className="detail-button"
                  onClick={() => void navigator.clipboard.writeText(selectedShipment.billOfLading!).then(
                    () => setTrackingMessage("Bill of lading copied."), () => setTrackingMessage("Unable to copy automatically. Use Copy B/L."),
                  )}>Track Shipment</a>}
                {selectedShipment.billOfLading && <button type="button" className="detail-button" onClick={() => void navigator.clipboard.writeText(selectedShipment.billOfLading!).then(
                  () => setTrackingMessage("Bill of lading copied."), () => setTrackingMessage("Could not copy the bill of lading."),
                )}>Copy B/L</button>}
                {!!selectedShipment.containerNumbers?.length && <button type="button" className="detail-button" onClick={() => void navigator.clipboard.writeText(selectedShipment.containerNumbers!.join("\n")).then(
                  () => setTrackingMessage("Container numbers copied."), () => setTrackingMessage("Could not copy the container numbers."),
                )}>Copy containers</button>}
                {selectedShipment.vesselImo && /^\d{7}$/.test(selectedShipment.vesselImo) && <a
                  href={`https://www.marinetraffic.com/en/ais/details/ships/imo:${selectedShipment.vesselImo}`}
                  target="_blank" rel="noopener noreferrer" className="detail-button">Track Vessel</a>}
              </div>}
              {trackingMessage && <p role="status">{trackingMessage}</p>}
              {database && <ShipmentFiles key={selectedShipment.reference} source={database}
                reference={selectedShipment.reference} userId={database.userId} canEdit={canEdit} />}
              {selectedShipment.invoiceAmountUsd != null && <EstimatedFundSummary inputs={selectedShipment} />}
              <div className="shipment-actions">
                {canEdit && <button type="button" className="detail-button save-eta" onClick={() => setDialogPage("edit")}>Edit Shipment</button>}
                {!isDelivered(selectedShipment.state) &&
                  selectedShipment.destinationCountry === "QA" && selectedShipment.destination.trim().toLowerCase() === "hamad port" && (
                    <button type="button" className="detail-button planner-launch" onClick={() => setDialogPage("planner")}>
                      <CalendarClock size={18} aria-hidden="true" /> Inspection Planner
                    </button>
                )}
              </div>
            </>
          )}
          </fieldset>
        </>}
      </dialog>
    </>
  );
}
