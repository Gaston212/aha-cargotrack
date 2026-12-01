import { ExternalLink, Ship } from "lucide-react";
import Image from "next/image";
import { PageHeading } from "./shiptrack-ui";

const vesselPortal = "https://www.marinetraffic.com/en/ais/home/centerx:51.813/centery:25.348/zoom:14";
const lines = [
  ["COSCO", "https://elines.coscoshipping.com/ebusiness/cargotracking"],
  ["OOCL", "https://www.oocl.com/eng/Pages/default.aspx"],
  ["MOL RORO", "https://www.molace.com/TRK/Search"],
  ["EUKOR RORO", "https://www.eukor.com/cargo-tracking"],
  ["CMA CGM", "https://www.cma-cgm.com/ebusiness/tracking"],
  ["GWC", "https://www.gwclogistics.com/track/"],
  ["HMM", "https://www.hmm21.com/e-service/general/DashBoard.do"],
  ["MSC", "https://www.msc.com/en/track-a-shipment"],
  ["Yang Ming", "https://www.yangming.com/en/esolution/cargo_tracking"],
  ["Asyad Line", "https://www.asyadline.om/Eself/REGISTER/Tracking.asp"],
  ["Apple Shipping", "https://appleship.ae/track-trace/"],
] as const;

export function trackingPortal(carrier: string) {
  const normalized = carrier.trim().toLowerCase();
  return lines.find(([name]) => name.toLowerCase() === normalized)
    ?? (normalized.length >= 4 ? lines.find(([name]) => name.toLowerCase().startsWith(normalized) || normalized.startsWith(name.toLowerCase())) : undefined);
}

export function TrackingPortals() {
  return <>
    <PageHeading title="Tracking Portals">Quick access to shipping line tracking websites</PageHeading>
    <div className="portal-grid tracking-grid">
      {[["MarineTraffic", vesselPortal], ...lines].map(([name, url]) => <section className="operations-panel portal-card" key={name}>
        <div className="tracking-card-mark">{name === "MarineTraffic" ? <Image src="/shiptrack/marinetraffic.png" width={112} height={32} alt="" unoptimized /> : <Ship size={23} aria-hidden="true" />}</div>
        <h2>{name}</h2>
        <a href={url} target="_blank" rel="noopener noreferrer" className="detail-button intake-inline-button">
          Open tracking <ExternalLink size={15} aria-hidden="true" />
        </a>
      </section>)}
    </div>
  </>;
}
