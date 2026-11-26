import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AHA CargoTrack | Shipment Dashboard",
  description: "A demo dashboard for ocean shipment tracking.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
