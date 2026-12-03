import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/syne";
import "@fontsource/tajawal/500.css";
import "@fontsource/tajawal/700.css";
import "@fontsource/tajawal/800.css";
import "./globals.css";
import "./workspace-glass.css";
import "./analytics.css";

export const metadata: Metadata = {
  title: "AHA CargoTrack | Shipment Dashboard",
  description: "Shipment operations, clearance and tracking for Qatar.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
