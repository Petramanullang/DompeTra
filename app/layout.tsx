import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "@fontsource-variable/plus-jakarta-sans/index.css";
import "./gaya.css";

export const metadata: Metadata = { title: { default: "Dompetku", template: "%s | Dompetku" }, description: "Catatan keuangan pribadi", robots: { index: false } };
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#e9edfc" }, { media: "(prefers-color-scheme: dark)", color: "#18181c" }] };

export default async function Layout({ children }: { children: React.ReactNode }) {
  // Dibaca di server supaya halaman tidak berkedip saat dibuka. Kosong berarti ikut perangkat.
  const tema = (await cookies()).get("tema")?.value;
  return <html lang="id" data-tema={tema === "gelap" || tema === "terang" ? tema : undefined}><body>{children}</body></html>;
}
