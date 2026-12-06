import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/syne";
import "@fontsource-variable/inter";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-700.css";
import "./globals.css";
import "./workspace-glass.css";
import "./shipment-workspace.css";
import "./analytics.css";

export const metadata: Metadata = {
  title: "AHA CargoTrack | Shipment Dashboard",
  description: "Shipment operations, clearance and tracking for Qatar.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
