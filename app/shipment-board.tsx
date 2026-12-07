"use client";

import { useEffect, useRef, useState } from "react";
import { ListFilter, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { EstimatedFundSummary } from "./estimated-fund-summary";
import { nextCalendarDay } from "./inspection-plan";
import { arrivalStopDetails, qatarCalendarDay } from "./arrival-review";
import { NeedsAttention } from "./needs-attention";
import { NewShipment } from "./new-shipment";
import { calculateRegisterFinance, shipmentFinance } from "./shipment-finance";
import { ShipmentSectionsNav } from "./shipment-sections-nav";
import { ReceivedVehicles } from "./received-vehicles";
import { ShipmentAnalytics } from "./shipment-analytics";
import { trackingPortal, TrackingPortals } from "./tracking-portals";
import { AccountProfile, ChequeTracking, type Theme } from "./workspace-sections";
import type { WorkspaceRecords } from "./workspace-records";
import { dashboardGroups, OperationsDashboard, type DashboardGroup } from "./operations-dashboard";
import { clearanceStates, demoShipments, formatShortShipmentDate, formatShipmentDate, normalizeShipment, shipmentCanReceived, shipmentClearance, shipmentContainerCount, shipmentImportMissing, shipmentIntermediatePorts, shipmentRoute, isDischarged, shipmentStates, shipmentTitle, type ArrivalStop, type Shipment, type ShipmentSnapshot } from "./shipments";
import { ShipmentArrival, ShipmentArrivalForm } from "./shipment-arrival";
import { ShipmentDocumentsForm } from "./shipment-documents";
import { ShipmentEdit } from "./shipment-edit";
import { downloadShipmentTemplate, ShipmentSpreadsheet } from "./shipment-spreadsheet";
import { documentsWarning, shipmentFreeDays, shipmentNotifications } from "./shipment-warnings";
import { ShipTrackShell, type WorkspacePage } from "./shiptrack-shell";
import { PageHeading, ShipmentBrand } from "./shiptrack-ui";

const states: Shipment["state"][] = ["port", "transit", "delivered", "closed"];
const shipmentStorageKey = "aha-cargotrack-demo-arrivals";
const dialogTitles = { details: "", create: "New Shipment", eta: "Edit ETA", edit: "Edit Shipment", documents: "Edit Documents" };
const demoDeletedKey = "aha-cargotrack-demo-deleted";
const demoCreatedKey = "aha-cargotrack-demo-shipments";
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

type DatabaseWorkspace = WorkspaceRecords & {
  shipments: Shipment[];
  username: string;
  canEdit: boolean;
  signOut: () => Promise<void>;
  actionError: string;
  save: (shipment: Shipment) => Promise<void>;
  create: (snapshot: ShipmentSnapshot) => Promise<Shipment>;
  createMany: (snapshots: ShipmentSnapshot[]) => Promise<void>;
  remove: (reference: string) => Promise<void>;
  removeAll: () => Promise<void>;
};

export function ShipmentBoard({ database }: { database?: DatabaseWorkspace }) {
  const [page, setPage] = useState<WorkspacePage>("dashboard");
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setTheme] = useState<Theme>("dark");
  const [trackingMessage, setTrackingMessage] = useState("");
  const [dashboardGroup, setDashboardGroup] = useState<DashboardGroup>("total");
  const [query, setQuery] = useState("");
  const [registerFilters, setRegisterFilters] = useState<ShipmentFilters>({});
  const [selectedState, setSelectedState] = useState<Shipment["state"] | "all">("all");
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [dialogPage, setDialogPage] = useState<keyof typeof dialogTitles>("details");
  const [shipmentChanges, setShipmentChanges] = useState<Record<string, Partial<Shipment>>>({});
  const [createdDemo, setCreatedDemo] = useState<Shipment[]>([]);
  const [deletedDemo, setDeletedDemo] = useState<string[]>([]);
  const [pendingDelete, setPendingDelete] = useState<Shipment | "all" | null>(null);
  const [deleteText, setDeleteText] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const backdropPressed = useRef(false);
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
      if (saved === "light" || saved === "dark" || saved === "system") setTheme(saved);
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
    if (!isDemo) return;
    try {
      const saved = localStorage.getItem(shipmentStorageKey);
      const plans = saved ? JSON.parse(saved) : null;
      if (plans && typeof plans === "object" && !Array.isArray(plans)) setShipmentChanges(plans);
      const created = JSON.parse(localStorage.getItem(demoCreatedKey) ?? "[]");
      if (Array.isArray(created)) setCreatedDemo(created);
      const deleted = JSON.parse(localStorage.getItem(demoDeletedKey) ?? "[]");
      if (Array.isArray(deleted)) setDeletedDemo(deleted);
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

  const shipments = database?.shipments ?? [...demoShipments, ...createdDemo]
    .filter((shipment) => !deletedDemo.includes(shipment.reference))
    .map((shipment) => normalizeShipment({ ...shipment, ...shipmentChanges[shipment.reference] }, shipment.reference));

  useEffect(() => {
    if (pendingDelete && !deleteDialog.current?.open) deleteDialog.current?.showModal();
  }, [pendingDelete]);

  useEffect(() => {
    if (page !== "dashboard" || !showNotifications) return;
    document.getElementById("eta-review-title")?.scrollIntoView({ block: "start", behavior: "instant" });
    setShowNotifications(false);
  }, [page, showNotifications]);

  const needle = query.trim().toLowerCase();
  const visibleShipments = shipments.filter((shipment) => {
    const matchesState = selectedState === "all" || shipment.state === selectedState;
    const searchableValues = [
      shipment.masterId, shipment.reference, shipmentTitle(shipment), shipment.cargo, shipment.brand, shipment.model,
      shipment.origin, shipment.destination, shipment.carrier, ...shipmentIntermediatePorts(shipment).map(({ port }) => port), shipment.shipmentMode,
      shipment.billOfLading, shipment.bookingReference, shipment.notes, shipment.shippingLine, shipment.vesselImo, ...(shipment.containerNumbers ?? []),
      ...(shipment.vinNumbers ?? []), ...shipmentFinance(shipment).invoices.map((invoice) => invoice.number),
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

  useEffect(() => {
    if (dialogRef.current?.open) dialogRef.current.scrollTop = 0;
  }, [dialogPage]);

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

  async function createShipment(snapshot: ShipmentSnapshot) {
    if (!canEdit) return false;
    return runWrite(async () => {
      const shipment = database ? await database.create(snapshot)
        : { ...snapshot, reference: `DEMO-${crypto.randomUUID()}` };
      if (!database) {
        const created = [...createdDemo, shipment];
        setCreatedDemo(created);
        try { localStorage.setItem(demoCreatedKey, JSON.stringify(created)); } catch { /* Keep the current session usable. */ }
      }
      openRegister("total");
      setSelectedShipment(shipment);
      setDialogPage("details");
    });
  }

  function requestDelete(target: Shipment | "all") {
    if (!canEdit || savingRef.current) return;
    setDeleteText("");
    setWriteError("");
    setPendingDelete(target);
  }

  async function confirmDelete() {
    if (!canEdit || !pendingDelete || (pendingDelete === "all" && deleteText !== "DELETE ALL")) return;
    const target = pendingDelete;
    const deleted = await runWrite(async () => {
      if (database) {
        if (target === "all") await database.removeAll();
        else await database.remove(target.reference);
      } else {
        const references = target === "all" ? shipments.map((shipment) => shipment.reference) : [target.reference];
        const next = [...new Set([...deletedDemo, ...references])];
        setDeletedDemo(next);
        try { localStorage.setItem(demoDeletedKey, JSON.stringify(next)); } catch { /* Session fallback. */ }
      }
    });
    if (!deleted) return;
    deleteDialog.current?.close();
    if (selectedShipment && (target === "all" || target.reference === selectedShipment.reference)) dialogRef.current?.close();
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

  async function reviewArrival(shipment: Shipment, stop: ArrivalStop, action: "update" | "remind") {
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
    setDialogPage("eta");
    setSelectedShipment(shipment);
  }

  const selectedClearance = selectedShipment && shipmentClearance(selectedShipment);
  const selectedTracking = selectedShipment && (trackingPortal(selectedShipment.shippingLine ?? "") ?? trackingPortal(selectedShipment.carrier));
  const dialogTitle = dialogTitles[dialogPage];

  return (
    <>
      <ShipTrackShell page={page} onNavigate={(next) => next === "shipments" ? openRegister("total") : setPage(next)}
        collapsed={collapsed} demo={!database} onCollapse={() => {
          const next = !collapsed;
          setCollapsed(next);
          try { localStorage.setItem("aha-cargotrack-sidebar", next ? "collapsed" : "expanded"); } catch { /* Session preference. */ }
        }}
        notifications={shipmentNotifications(shipments, today)} onNotifications={() => { setPage("dashboard"); setShowNotifications(true); }}
        stats={[
          { label: "Total", value: shipments.length, color: "blue", onClick: () => openRegister("total") },
          { label: "In Transit", value: shipments.filter(dashboardGroups.transit.matches).length, color: "indigo", onClick: () => openRegister("transit") },
          { label: "Pending Clearance", value: shipments.filter(dashboardGroups.pending.matches).length, color: "amber", onClick: () => openRegister("pending") },
        ]}>
        {database?.actionError && <p role="alert">{database.actionError}</p>}
        {!selectedShipment && !pendingDelete && writeError && <p className="arrival-error" role="alert">{writeError}</p>}
        {page === "dashboard" ? <OperationsDashboard shipments={shipments} today={today} onOpenRegister={openRegister} onView={openShipment}>
          {today && <NeedsAttention shipments={shipments} today={today} message={reviewMessage} onAction={reviewArrival} canEdit={canEdit}
          onViewDetails={openShipment} onEditDocuments={(shipment) => openShipment(shipment, "documents")}
          onReceiveDocuments={async (shipment) => {
            if (!await persistShipment(shipment, { originalDocumentsReceived: true })) return;
            setReviewMessage(`${shipmentTitle(shipment)} · Original documents marked as received.`);
          }} />}
        </OperationsDashboard> : page === "shipments" ? <>
          <PageHeading title="Shipments" actions={<>
            <label className="search">
              <Search size={18} aria-hidden="true" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} type="search"
                aria-label="Search shipments" placeholder="Search BL, Brand, Carrier, Vessel…" />
            </label>
            <ShipmentSpreadsheet all={shipments} canEdit={canEdit} onImport={importShipments} />
            {canEdit && <button className="detail-button save-eta intake-inline-button" type="button" onClick={() => {
              setSelectedShipment(null); setWriteError(""); setDialogPage("create");
            }}><Plus size={17} aria-hidden="true" /> New Shipment</button>}
            {canEdit && shipments.length > 0 && <button type="button" className="detail-button danger-button"
              onClick={() => requestDelete("all")}><Trash2 size={16} aria-hidden="true" /> Delete All</button>}
          </>}>Grouped by Operational Status</PageHeading>
          <section className="register-tools" aria-label="Shipment filters">
            <div className="status-tabs" aria-label="Shipment status">
              <button type="button" aria-pressed={selectedState === "all" && dashboardGroup === "total"} onClick={() => {
                setDashboardGroup("total"); setSelectedState("all");
              }}>All</button>
              {states.map((state) => <button key={state} type="button" aria-pressed={selectedState === state} onClick={() => {
                setDashboardGroup("total"); setSelectedState(state);
              }}>{shipmentStates[state]}</button>)}
            </div>
            <details className="register-filters">
              <summary><ListFilter size={16} aria-hidden="true" /> Advanced Filters {Object.values(registerFilters).filter(Boolean).length || ""}</summary>
              <div>
                {shipmentFilters.map(({ key, label, value }) => <label key={key}>{label}
                  <select value={registerFilters[key] ?? ""} onChange={(event) => setRegisterFilters({ ...registerFilters, [key]: event.target.value })}>
                    <option value="">All</option>
                    {Array.from(new Set(shipments.map(value).filter(Boolean))).sort().map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                </label>)}
              </div>
            </details>
            <div className="register-count">
              <p aria-live="polite">Showing <strong>{visibleShipments.length}</strong> of <strong>{shipments.length}</strong> shipments</p>
              {dashboardGroup !== "total" && <button type="button" className="operations-filter-chip" aria-label={`Clear ${dashboardGroups[dashboardGroup].label} filter`}
                onClick={() => setDashboardGroup("total")}>{dashboardGroups[dashboardGroup].label}<X size={14} aria-hidden="true" /></button>}
              {(selectedState !== "all" || Object.values(registerFilters).some(Boolean)) && <button type="button" className="operations-filter-chip" onClick={() => {
                setRegisterFilters({}); setSelectedState("all"); setDashboardGroup("total");
              }}>Reset Filters</button>}
            </div>
          </section>
          <section className="shipment-groups" aria-label="Shipment register">
            {states.map((state) => {
              const entries = visibleShipments.filter((shipment) => shipment.state === state).sort((a, b) => b.eta.localeCompare(a.eta));
              if (!entries.length) return null;
              return <section key={state} className="shipment-group">
                <h2>{shipmentStates[state]} <span>{entries.length}</span></h2>
                <ul>{entries.map((shipment) => {
                  const clearance = shipmentClearance(shipment);
                  const freeDays = shipmentFreeDays(shipment, today);
                  const docs = documentsWarning(shipment, today);
                  return <li key={shipment.reference} className="shiptrack-shipment-card">
                    <ShipmentBrand brand={shipment.brand} />
                    <div className="shiptrack-shipment-main">
                      <div className="shiptrack-badges">
                        <span className={`status ${state}`}>{shipmentStates[state]}</span>
                        {isDischarged(state) && !shipment.dischargedOn && <span className="status warning-warning">ATA missing</span>}
                        {clearance && <span className={`status clearance-${clearance}`}>{clearanceStates[clearance]}</span>}
                        {freeDays && <span className={`status warning-${freeDays.tone}`}>
                          {freeDays.days < 0 ? "Port: free days expired" : freeDays.days === 0 ? "Port: last free day today"
                            : `Port: ${freeDays.days} ${freeDays.days === 1 ? "day" : "days"} left`}
                        </span>}
                      </div>
                      <h3><button type="button" className="shipment-title-button shipment-card-link" onClick={() => openShipment(shipment)}>{shipmentTitle(shipment)}</button></h3>
                      {shipment.dischargedOn ? <p className="shipment-card-date">ATA: {formatShortShipmentDate(shipment.dischargedOn)}</p>
                        : <ShipmentArrival shipment={shipment} onEdit={canEdit ? () => openShipment(shipment, "eta") : undefined} />}
                      {shipment.billOfLading && <p className="shipment-card-bill">BL No. {shipment.billOfLading}</p>}
                      <p className="shipment-card-route">{[shipment.carrier, shipment.shipmentMode ?? "Container", shipmentRoute(shipment)].filter(Boolean).join(" · ")}</p>
                    </div>
                    <div className="shiptrack-shipment-actions">
                      {docs && <span className={`status docs-alert warning-${docs}`}>Original docs not received</span>}
                      {canEdit && <><button type="button" className="icon-button" aria-label={`Edit ${shipmentTitle(shipment)}`} title="Edit shipment"
                        onClick={() => openShipment(shipment, "edit")}><Pencil size={16} aria-hidden="true" /></button>
                        <button type="button" className="icon-button delete-shipment" aria-label={`Delete ${shipmentTitle(shipment)}`} title="Delete shipment"
                          onClick={() => requestDelete(shipment)}><Trash2 size={16} aria-hidden="true" /></button></>}
                    </div>
                  </li>;
                })}</ul>
              </section>;
            })}
            {!visibleShipments.length && <div className="shiptrack-empty"><Search size={32} aria-hidden="true" /><p>No shipments match your search.</p></div>}
          </section>
        </> : page === "vehicles" ? <ReceivedVehicles shipments={shipments} onView={openShipment} source={database} canEdit={canEdit} />
          : page === "tracking" ? <TrackingPortals />
            : page === "cheques" ? <ChequeTracking source={database} canEdit={canEdit} today={today} />
              : page === "analytics" ? <ShipmentAnalytics shipments={shipments} onView={openShipment} />
                : <AccountProfile onDownloadTemplate={downloadShipmentTemplate} username={database?.username} canEdit={canEdit} source={database} onLogout={database?.signOut} theme={theme} onTheme={(next) => {
                  setTheme(next);
                  try { localStorage.setItem("aha-cargotrack-appearance", next); } catch { /* Session preference. */ }
                }} />}
      </ShipTrackShell>
      <dialog ref={dialogRef} className={`shiptrack-modal${["create", "edit", "details"].includes(dialogPage) ? " shipment-workspace-modal" : ""}`}
        aria-labelledby="detail-title"
        onPointerDown={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          backdropPressed.current = event.target === event.currentTarget &&
            (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom);
        }}
        onClick={(event) => {
          if (backdropPressed.current && event.target === event.currentTarget && !savingRef.current) event.currentTarget.close();
          backdropPressed.current = false;
        }}
        onCancel={(event) => { if (savingRef.current) event.preventDefault(); }}
        onClose={() => { setDialogPage("details"); setSelectedShipment(null); setWriteError(""); }}>
        {dialogPage === "create" && <>
          <div className="detail-head"><h2 id="detail-title">New Shipment</h2>
            <button type="button" className="icon-button" aria-label="Close new shipment" disabled={saving}
              onClick={() => dialogRef.current?.close()}><X size={22} aria-hidden="true" /></button>
          </div>
          {writeError && <p className="arrival-error" role="alert">{writeError}</p>}
          {saving && <p role="status">Saving…</p>}
          <fieldset className="workspace-dialog-content" disabled={saving}>
            <NewShipment shipments={shipments} onSave={createShipment}
              onCancel={() => dialogRef.current?.close()} onOpenExisting={openShipment} />
          </fieldset>
        </>}
        {selectedShipment && <>
          <div className="detail-head">
            <div className="shipment-dialog-heading">
              <h2 id="detail-title">{dialogTitle || "Shipment Details"}</h2>
              {(dialogPage === "edit" || dialogPage === "details") && <p>
                <bdi>{selectedShipment.masterId || selectedShipment.reference}</bdi>{selectedShipment.brand ? ` · ${selectedShipment.brand}` : ""}
              </p>}
            </div>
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
          {dialogPage === "edit" && (
            <ShipmentEdit shipments={shipments} shipment={selectedShipment} onSave={saveShipment} onCancel={() => setDialogPage("details")} />
          )}
          {dialogPage === "documents" && (
            <ShipmentDocumentsForm shipment={selectedShipment} onSave={saveShipment} onCancel={() => dialogRef.current?.close()} />
          )}
          {dialogPage === "details" && (
            <>
              <section className="shipment-detail-hero">
                <ShipmentBrand brand={selectedShipment.brand} size={60} />
                <div>
                  <div className="shiptrack-badges">
                    <span className={`status ${selectedShipment.state}`}>{shipmentStates[selectedShipment.state]}</span>
                    {selectedClearance && <span className={`status clearance-${selectedClearance}`}>{clearanceStates[selectedClearance]}</span>}
                  </div>
                  <h3>{shipmentTitle(selectedShipment)}</h3>
                  <ShipmentArrival shipment={selectedShipment} onEdit={canEdit ? () => setDialogPage("eta") : undefined} />
                </div>
                {canEdit && <div className="detail-admin-actions">
                  <button type="button" className="detail-button save-eta" onClick={() => setDialogPage("edit")}><Pencil size={16} aria-hidden="true" /> Edit Shipment</button>
                  <button type="button" className="detail-button danger-button" onClick={() => requestDelete(selectedShipment)}><Trash2 size={16} aria-hidden="true" /> Delete Shipment</button>
                </div>}
                {(selectedShipment.updatedBy || selectedShipment.createdBy) && <p className="shipment-audit">
                  {selectedShipment.updatedBy ? `Last edited by ${selectedShipment.updatedBy}` : `Created by ${selectedShipment.createdBy}`}
                  {(selectedShipment.updatedAt || selectedShipment.createdAt) && ` · ${formatShipmentDate(selectedShipment.updatedAt || selectedShipment.createdAt || "")}`}
                </p>}
              </section>
              {shipmentImportMissing(selectedShipment).length > 0 && <p className="arrival-error">
                Missing shipment information · {shipmentImportMissing(selectedShipment).join(", ")}
              </p>}
              <ShipmentSectionsNav sections={[
                ["shipment", "Shipment"], ["shipping", "Shipping"], ["arrival", "Arrival & Status"], ["invoicing", "Invoicing"],
                ["costs", "Costs"], ...(selectedShipment.cargo === "Vehicles" ? [["vin", "VINs"]] as const : []),
                ...(selectedShipment.notes ? [["notes", "Notes"]] as const : []),
              ]} />
              <div className="detail-grid shipment-readout">
                <section className="shipment-detail-section" data-section="shipment" tabIndex={-1}>
                  <h3>Shipment Details</h3>
                  <dl>
                <div><dt>Cargo</dt><dd>{selectedShipment.cargo}</dd></div>
                {selectedShipment.brand && <div><dt>Brand</dt><dd>{selectedShipment.brand}</dd></div>}

                {!selectedShipment.vehicleModels?.length && selectedShipment.model && <div><dt>Model</dt><dd>{selectedShipment.model}</dd></div>}
                {selectedShipment.cargoQuantity != null && (
                  <div><dt>{selectedShipment.cargo === "Spare Parts" ? "Package count (PKG)" : "Vehicle quantity"}</dt><dd>{selectedShipment.cargoQuantity}</dd></div>
                )}
                  </dl>
                  {!!selectedShipment.vehicleModels?.length && <table className="shipment-model-table">
                    <thead><tr><th scope="col">Vehicle model</th><th scope="col">Quantity</th></tr></thead>
                    <tbody>{selectedShipment.vehicleModels.map(({ model, quantity }) => <tr key={model}>
                      <th scope="row">{model}</th><td>{quantity.toLocaleString("en-QA")}</td>
                    </tr>)}</tbody>
                  </table>}
                </section>
                <section className="shipment-detail-section" data-section="shipping" tabIndex={-1}>
                  <h3>Shipping</h3>
                  <dl>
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
                <div><dt>Route</dt><dd>{shipmentRoute(selectedShipment)}</dd></div>
                {!isDischarged(selectedShipment.state) && !selectedShipment.arrivedOn && shipmentIntermediatePorts(selectedShipment).map(({ port, eta }, index) => <div key={index}>
                  <dt>{port}</dt><dd>{eta ? formatShipmentDate(eta) : "Port ETA pending"}</dd>
                </div>)}
                <div><dt>Freight Forwarder</dt><dd><bdi>{selectedShipment.carrier}</bdi></dd></div>
                {selectedShipment.shippingLine && <div><dt>Shipping line</dt><dd>{selectedShipment.shippingLine}</dd></div>}
                {selectedShipment.vesselImo && <div><dt>Vessel IMO</dt><dd>{selectedShipment.vesselImo}</dd></div>}
                {selectedShipment.billOfLading && <div><dt>Bill of lading</dt><dd><bdi>{selectedShipment.billOfLading}</bdi></dd></div>}
                {selectedShipment.bookingReference && <div><dt>Booking reference</dt><dd><bdi>{selectedShipment.bookingReference}</bdi></dd></div>}
                {selectedShipment.landViaOman && <div><dt>Qatar route</dt><dd>Land via Oman</dd></div>}
                  </dl>
                  {!!selectedShipment.containerNumbers?.length && <details className="shipment-disclosure">
                    <summary className="detail-button">Container numbers ({selectedShipment.containerNumbers.length})</summary>
                    <ul className="shipment-id-list">{selectedShipment.containerNumbers.map((number) => <li key={number}>{number}</li>)}</ul>
                  </details>}
                </section>
                <section className="shipment-detail-section" data-section="arrival" tabIndex={-1}>
                  <h3>Arrival &amp; Status</h3>
                  <dl>
                <div><dt>Qatar ETA</dt><dd>{selectedShipment.eta ? formatShipmentDate(selectedShipment.eta) : "Pending"}</dd></div>
                <div><dt>ATA</dt><dd>{selectedShipment.arrivedOn || selectedShipment.dischargedOn ? formatShipmentDate(selectedShipment.arrivedOn || selectedShipment.dischargedOn || "") : "Pending"}</dd></div>
                {selectedClearance && <div><dt>Clearance</dt><dd>{clearanceStates[selectedClearance]}</dd></div>}
                  </dl>
                </section>
                <section className="shipment-detail-section" data-section="invoicing" tabIndex={-1}>
                  <h3>Invoicing</h3>
                  <dl>
                {shipmentFinance(selectedShipment).invoices.map((invoice, index) => <div key={index}>
                  <dt>{invoice.number || `Invoice ${index + 1}`}</dt><dd>{invoice.amount == null ? "—" : `${invoice.amount.toLocaleString("en-QA")} ${shipmentFinance(selectedShipment).currency}`}</dd>
                </div>)}
                <div><dt>Original Documents</dt><dd>{selectedShipment.originalDocumentsReceived ? "Received" : "Not received"}</dd></div>
                <div><dt>CAN</dt><dd>{shipmentCanReceived(selectedShipment) ? "Received" : "Not received"}</dd></div>
                {calculateRegisterFinance(selectedShipment).invoiceTotal != null && (
                  <div><dt>Invoice total</dt><dd>{calculateRegisterFinance(selectedShipment).invoiceTotal?.toLocaleString("en-QA")} {shipmentFinance(selectedShipment).currency}</dd></div>
                )}
                  </dl>
                </section>
                <section className="shipment-detail-section details-wide" data-section="costs" tabIndex={-1}>
                  <h3>Costs</h3>
                  {selectedShipment.finance?.actualExpenses != null && <dl><div><dt>Actual Local Expenses</dt><dd>{selectedShipment.finance.actualExpenses.toLocaleString("en-QA")} QAR</dd></div></dl>}
                  <EstimatedFundSummary inputs={selectedShipment} />
                </section>
                {selectedShipment.cargo === "Vehicles" && <section className="shipment-detail-section" data-section="vin" tabIndex={-1}>
                  <h3>VIN List</h3>
                  {selectedShipment.vinNumbers?.length ? <details className="shipment-disclosure">
                    <summary className="detail-button">Show VINs ({selectedShipment.vinNumbers.length})</summary>
                    <ul className="shipment-id-list">{selectedShipment.vinNumbers.map((vin) => <li key={vin}>{vin}</li>)}</ul>
                  </details> : <p>No VINs recorded.</p>}
                </section>}
                {selectedShipment.notes && <section className="shipment-detail-section" data-section="notes" tabIndex={-1}>
                  <h3>Notes</h3><p className="shipment-notes">{selectedShipment.notes}</p>
                </section>}
              </div>
              {(selectedShipment.billOfLading || !!selectedShipment.containerNumbers?.length || selectedShipment.vesselImo) && <div className="shipment-actions">
                {selectedTracking && selectedShipment.billOfLading && <a href={selectedTracking[1]} target="_blank" rel="noopener noreferrer" className="detail-button"
                  onClick={() => {
                    if (!navigator.clipboard) { setTrackingMessage(`B/L ${selectedShipment.billOfLading}`); return; }
                    void navigator.clipboard.writeText(selectedShipment.billOfLading!).then(
                      () => setTrackingMessage("Bill of lading copied."),
                      () => setTrackingMessage(`Could not copy automatically. B/L ${selectedShipment.billOfLading}`),
                    );
                  }}>Track Shipment</a>}
                {!!selectedShipment.containerNumbers?.length && <button type="button" className="detail-button" onClick={() => void navigator.clipboard.writeText(selectedShipment.containerNumbers!.join("\n")).then(
                  () => setTrackingMessage("Container numbers copied."), () => setTrackingMessage("Could not copy the container numbers."),
                )}>Copy containers</button>}
                {selectedShipment.vesselImo && /^\d{7}$/.test(selectedShipment.vesselImo) && <a
                  href={`https://www.marinetraffic.com/en/ais/details/ships/imo:${selectedShipment.vesselImo}`}
                  target="_blank" rel="noopener noreferrer" className="detail-button">Track Vessel</a>}
              </div>}
              {trackingMessage && <p role="status">{trackingMessage}</p>}
            </>
          )}
          </fieldset>
        </>}
      </dialog>
      <dialog ref={deleteDialog} className="shiptrack-modal delete-confirmation" aria-labelledby="shipment-delete-title"
        onCancel={(event) => { if (savingRef.current) event.preventDefault(); }}
        onClose={() => { setPendingDelete(null); setWriteError(""); }}>
        {pendingDelete && <form className="arrival-form" onSubmit={(event) => { event.preventDefault(); void confirmDelete(); }}>
          <header className="detail-head"><h2 id="shipment-delete-title">{pendingDelete === "all" ? "Delete all shipments?" : "Delete shipment?"}</h2></header>
          <p>{pendingDelete === "all" ? "This permanently removes every shipment, including records outside your current filters."
            : `This permanently removes ${shipmentTitle(pendingDelete)}.`}</p>
          {pendingDelete === "all" && <label>Type DELETE ALL to confirm<input value={deleteText} onChange={(event) => setDeleteText(event.target.value)}
            autoComplete="off" disabled={saving} required /></label>}
          {writeError && <p className="arrival-error" role="alert">{writeError}</p>}
          <div className="arrival-actions">
            <button type="button" className="detail-button" disabled={saving} onClick={() => deleteDialog.current?.close()}>Cancel</button>
            <button type="submit" className="detail-button danger-button" disabled={saving || (pendingDelete === "all" && deleteText !== "DELETE ALL")}>
              {saving ? "Deleting…" : pendingDelete === "all" ? "Delete all shipments" : "Delete shipment"}
            </button>
          </div>
        </form>}
      </dialog>
    </>
  );
}
