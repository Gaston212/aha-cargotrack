import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/syne";
import "./globals.css";
import "./analytics.css";

export const metadata: Metadata = {
  title: "AHA CargoTrack | Shipment Dashboard",
  description: "Shipment operations, clearance and tracking for Qatar.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
