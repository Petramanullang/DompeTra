import type { Metadata, Viewport } from "next";
import "@fontsource-variable/instrument-sans/wdth.css";
import "./gaya.css";

export const metadata: Metadata = { title: { default: "Dompetku", template: "%s | Dompetku" }, description: "Catatan keuangan pribadi", robots: { index: false } };
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#E4E9EE" }, { media: "(prefers-color-scheme: dark)", color: "#12161F" }] };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="id"><body>{children}</body></html>;
}
