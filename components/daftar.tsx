import Link from "next/link";
import { TandaMuat } from "./muat";
import type { Hasil } from "@/lib/laporan";
import { rupiah } from "@/lib/uang";
import { tulisHari, tulisTanggal } from "@/lib/waktu";
import { sebaranDompet, tulisPorsi } from "@/lib/warna";

/* Warna selalu ditemani tanda plus atau minus, supaya tetap terbaca tanpa membedakan warna. */
export const WARNA_JENIS: Record<string, string> = { income: "masuk", expense: "lewat", transfer: "pindah" };
export const TANDA_JENIS: Record<string, string> = { income: "+", expense: "-", transfer: "" };

export function DaftarTransaksi({ data, tautan, terpilih }: { data: Hasil[]; tautan: (id: number) => string; terpilih?: number | null }) {
  const hari = Map.groupBy(data, (t) => t.occurred_on);
  return <div className="daftar">{[...hari].map(([tgl, isi]) => <section key={tgl}>
    <h3>{tulisHari(tgl)} {tgl.slice(0, 4)}</h3>
    {isi.map((t, i) => <Link key={`${t.id}-${i}`} className="satu" href={tautan(t.id)} scroll={false} aria-current={t.id === terpilih ? "true" : undefined}>
      <span><strong>{t.kind === "transfer" && t.label === "Transaksi" ? "Pindah dana" : t.label}</strong><span className="pudar kecil"><time dateTime={t.occurred_on}>{tulisTanggal(t.occurred_on)}</time>, {t.kind === "transfer" ? "antardompet" : (t.category ?? "Tanpa kategori")}</span></span>
      <TandaMuat /><span className={`uang ${WARNA_JENIS[t.kind]}`}>{TANDA_JENIS[t.kind]}{rupiah(t.amount)}</span>
    </Link>)}
  </section>)}</div>;
}
export function Batang({ total, batas }: { total: number; batas: number }) {
  const p = (total / batas) * 100;
  return <><div className={`batang ${p >= 100 ? "penuh" : ""}`}><i style={{ width: `${Math.min(p, 100)}%` }} /></div>
    <p className={`kecil ${p > 100 ? "lewat" : "pudar"}`}>{p > 100 ? `Lewat ${rupiah(total - batas)} dari ${rupiah(batas)}` : `Sisa ${rupiah(batas - total)} dari ${rupiah(batas)}`}</p></>;
}

/** Satu batang yang menunjukkan porsi uang di tiap dompet. Angkanya ada pada daftar di bawahnya. */
export function BatangSebaran({ data }: { data: ReturnType<typeof sebaranDompet> }) {
  const isi = data.filter((d) => d.porsi > 0);
  if (!isi.length) return null;
  return <div className="sebaran" role="img" aria-label={`Letak uang: ${isi.map((d) => `${d.name} ${tulisPorsi(d.porsi)}`).join(", ")}`}>
    {isi.map((d) => <i key={d.id} title={`${d.name}: ${rupiah(d.balance)} (${tulisPorsi(d.porsi)})`} style={{ flexGrow: d.porsi, background: d.warna }} />)}</div>;
}
