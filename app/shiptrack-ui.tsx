import Image from "next/image";
import type { ReactNode } from "react";

export function ShipTrackBrand({ compact = false }: { compact?: boolean }) {
  return <span className="shiptrack-brand">
    <Image className="workspace-logo" src="/aha.png" alt="AHA" width={compact ? 36 : 42} height={compact ? 36 : 42} unoptimized />
    <span className="shiptrack-wordmark"><b>AHA</b> ShipTrack</span>
  </span>;
}

const brandImages: Record<string, string> = {
  JAC: "/shiptrack/JAC.png",
  TATA: "/shiptrack/TATA.png",
  XCMG: "/shiptrack/XCMG.png",
};

export function ShipmentBrand({ brand, size = 44 }: { brand?: string; size?: number }) {
  return <Image className="shipment-brand-image" src={brandImages[brand?.trim().toUpperCase() ?? ""] ?? "/shiptrack/CNTR.png"}
    alt="" width={size} height={size} unoptimized />;
}

export function PageHeading({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return <header className="shiptrack-page-heading">
    <div><h1>{title}</h1>{children && <p>{children}</p>}</div>
    {actions && <div className="shiptrack-page-actions">{actions}</div>}
  </header>;
}
