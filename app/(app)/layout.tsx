import Link from "next/link";
import { wajibMasuk } from "@/lib/masuk";
import { Navigasi, Segarkan } from "@/components/klien";
import { keluar } from "./aksi";

export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await wajibMasuk();
  return <>
    <Segarkan />
    <div className="atas">
      <Link href="/">Dompetku</Link>
      <Navigasi />
      <form action={keluar}><button className="sekunder">Keluar</button></form>
    </div>
    <main>{children}</main>
  </>;
}
