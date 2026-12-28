import Link from "next/link";
import type { Hasil } from "@/lib/laporan";
import { rupiah } from "@/lib/uang";
import { tulisHari } from "@/lib/waktu";

export function DaftarTransaksi({ data }: { data: Hasil[] }) {
  const hari = Map.groupBy(data, (t) => t.occurred_on);
  return <div className="daftar">{[...hari].map(([tgl, isi]) => <section key={tgl}>
    <h3>{tulisHari(tgl)}</h3>
    {isi.map((t, i) => <Link key={`${t.id}-${i}`} href={`/transaksi/${t.id}`}>
      <span><strong>{t.label}</strong><span className="pudar kecil">{t.kind === "transfer" ? "Pindah dana" : (t.category ?? "Tanpa kategori")}</span></span>
      <span className={`uang ${t.kind === "income" ? "masuk" : t.kind === "transfer" ? "pudar" : ""}`}>{t.kind === "income" ? "+" : ""}{rupiah(t.amount)}</span>
    </Link>)}
  </section>)}</div>;
}
