"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bell, CarFront, ChartNoAxesCombined, ChevronLeft, ChevronRight, Compass, CreditCard, LayoutDashboard, Menu, Package, Search, Settings2, X } from "lucide-react";
import { ShipTrackBrand } from "./shiptrack-ui";

const pages = [
  ["dashboard", "Dashboard", LayoutDashboard],
  ["shipments", "Shipments", Package],
  ["vehicles", "Received Vehicles", CarFront],
  ["tracking", "Tracking Portals", Compass],
  ["cheques", "Cheque Tracking", CreditCard],
  ["analytics", "Analytics", ChartNoAxesCombined],
] as const;
export type WorkspacePage = typeof pages[number][0] | "account";

export function ShipTrackShell({ page, onNavigate, stats, collapsed, onCollapse, demo, notifications, onNotifications, children }: {
  page: WorkspacePage;
  onNavigate: (page: WorkspacePage) => void;
  stats: { label: string; value: number; color: string; onClick: () => void }[];
  collapsed: boolean;
  onCollapse: () => void;
  demo: boolean;
  notifications: { documents: number; eta: number; port: number };
  onNotifications: () => void;
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try {
      const accent = localStorage.getItem("cargotrack-analytics-accent");
      if (accent && ["indigo", "emerald", "ocean", "rose", "amber"].includes(accent)) document.documentElement.dataset.palette = accent;
    } catch { /* Default palette. */ }
  }, []);

  useEffect(() => {
    const element = drawer.current;
    if (mobileOpen && element && !element.open) element.showModal();
    if (!mobileOpen && element?.open) element.close();
    const desktop = window.matchMedia("(min-width: 64rem)");
    const resize = () => { if (desktop.matches && element?.open) setMobileOpen(false); };
    desktop.addEventListener("change", resize);
    return () => desktop.removeEventListener("change", resize);
  }, [mobileOpen]);

  function navigate(next: WorkspacePage) {
    setMobileOpen(false);
    onNavigate(next);
  }

  function navigation() {
    return <nav className="operations-nav" aria-label="Workspace">
      {pages.map(([key, label, Icon]) => <button key={key} type="button" aria-label={label} title={label}
        aria-current={page === key ? "page" : undefined} onClick={() => navigate(key)}>
        <span className="sidebar-icon"><Icon size={18} aria-hidden="true" /></span><span className="sidebar-label">{label}</span>
      </button>)}
    </nav>;
  }

  function notificationSummary() {
    const total = notifications.documents + notifications.eta + notifications.port;
    return <section className="sidebar-notifications" aria-label="Notifications">
      <button type="button" aria-label={`Notifications: ${total}`} title="Open Needs Attention" onClick={() => {
        setMobileOpen(false); onNotifications();
      }}>
        <span><Bell size={17} aria-hidden="true" /><strong className="sidebar-label">Notifications</strong><b>{total}</b></span>
        <small className="sidebar-label">{notifications.documents} Docs · {notifications.eta} ETA · {notifications.port} Port</small>
      </button>
    </section>;
  }

  function quickStats() {
    return <section className="sidebar-stats" aria-label="Quick Stats">
      <h2>Quick Stats</h2>
      {stats.map(({ label, value, color, onClick }) => <button key={label} type="button" title={`${label}: ${value}`}
        aria-label={`${label}: ${value}`} onClick={() => { setMobileOpen(false); onClick(); }}>
        <span className="sidebar-label">{label}</span><strong className={`sidebar-stat-${color}`}>{value}</strong>
      </button>)}
    </section>;
  }

  function account() {
    return <div className="sidebar-footer">
      {demo && <p className="sidebar-demo">Demo data</p>}
      <button className="sidebar-account" type="button" aria-label="Account & Profile" title="Account & Profile"
        aria-current={page === "account" ? "page" : undefined} onClick={() => navigate("account")}>
        <span className="sidebar-icon"><Settings2 size={18} aria-hidden="true" /></span><span className="sidebar-label">Account &amp; Profile</span>
      </button>
    </div>;
  }

  return <div className={`operations-layout${collapsed ? " sidebar-collapsed" : ""}`}>
    <div className="shiptrack-mobile-bar">
      <button ref={menuButton} type="button" className="icon-button" aria-label="Open menu" aria-expanded={mobileOpen}
        onClick={() => setMobileOpen(true)}><Menu size={24} aria-hidden="true" /></button>
      <button type="button" className="sidebar-brand-button" aria-label="Dashboard" onClick={() => navigate("dashboard")}><ShipTrackBrand compact /></button>
      <button type="button" className="icon-button" aria-label="Find shipments" onClick={() => navigate("shipments")}><Search size={22} aria-hidden="true" /></button>
    </div>
    <aside className="workspace-sidebar shiptrack-desktop-sidebar">
      <div className="shiptrack-sidebar-header">
        <button type="button" className="sidebar-brand-button" aria-label="Dashboard" onClick={() => navigate("dashboard")}><ShipTrackBrand /></button>
        <button type="button" className="sidebar-toggle" aria-expanded={!collapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={onCollapse}>{collapsed ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronLeft size={16} aria-hidden="true" />}</button>
      </div>
      {navigation()}{notificationSummary()}{quickStats()}{account()}
    </aside>
    <dialog className="workspace-sidebar shiptrack-mobile-drawer" aria-label="Workspace menu" ref={drawer}
      onClick={(event) => { if (event.target === event.currentTarget) setMobileOpen(false); }}
      onClose={() => { setMobileOpen(false); menuButton.current?.focus(); }}>
      <div className="shiptrack-sidebar-header">
        <button type="button" className="sidebar-brand-button" aria-label="Dashboard" onClick={() => navigate("dashboard")}><ShipTrackBrand /></button>
        <button type="button" className="icon-button" aria-label="Close menu" onClick={() => setMobileOpen(false)}><X size={21} aria-hidden="true" /></button>
      </div>
      {navigation()}{notificationSummary()}{quickStats()}{account()}
    </dialog>
    <main className="workspace operations-main" data-workspace-page={page}>{children}</main>
  </div>;
}
