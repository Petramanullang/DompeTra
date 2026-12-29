import Link from "next/link";
import { Kabar, MenuBawah, Navigasi, Segarkan, TambahCepat, Tema } from "@/components/klien";
import { Ikon } from "@/components/ikon";
import { semuaDompet, semuaKategori } from "@/lib/db";
import { wajibMasuk } from "@/lib/masuk";
import { hariIni } from "@/lib/waktu";
import { keluar } from "./aksi";

export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await wajibMasuk();
  const [dompet, kategori] = await Promise.all([semuaDompet(), semuaKategori()]);
  const rujukan = { dompet, kategori, hariIni: hariIni() };
  return <>
    <Segarkan />
    <div className="app">
      <div className="samping">
        <Link href="/" className="merek">Dompetku</Link>
        <TambahCepat {...rujukan} />
        <Navigasi />
        <div className="bawah"><Tema /><form action={keluar}><button className="polos keluar" aria-label="Keluar"><Ikon nama="keluar" /><span>Keluar</span></button></form></div>
      </div>
      <main>{children}</main>
    </div>
    <MenuBawah {...rujukan} />
    <Kabar />
  </>;
}
