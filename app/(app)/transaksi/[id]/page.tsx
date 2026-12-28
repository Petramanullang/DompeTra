import { notFound } from "next/navigation";
import { Formulir, IsianTransaksi, TombolHapus } from "@/components/klien";
import { ambil, db, semuaDompet, semuaKategori } from "@/lib/db";
import { wajibMasuk } from "@/lib/masuk";
import { angka, rupiah } from "@/lib/uang";
import { hariIni } from "@/lib/waktu";
import type { Transaksi } from "@/lib/tipe";
import { hapusTransaksi, simpanTransaksi } from "../../aksi";

export const metadata = { title: "Rincian transaksi" };
export default async function Halaman({ params }: { params: Promise<{ id: string }> }) {
  await wajibMasuk();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) notFound();
  const [t, item, dompet, kategori] = await Promise.all([
    ambil<Transaksi | null>(db().from("transactions").select("*").eq("id", id).maybeSingle()),
    ambil<{ id: number; name: string; qty: number; line_total: number }[]>(db().from("receipt_items").select("*").eq("transaction_id", id).order("id")),
    semuaDompet(), semuaKategori(),
  ]);
  if (!t) notFound();
  const r = t.receipt;
  const ekstra: [string, number][] = r ? [["Diskon", -r.discount], ["Pajak", r.tax], ["Layanan", r.service], ["Lain-lain", r.other]] : [];
  return <>
    <div className="kepala"><h1>{t.merchant ?? t.note ?? "Transaksi"}</h1>
      <TombolHapus aksi={hapusTransaksi} id={t.id} tanya={`Hapus transaksi ${rupiah(t.amount)} ini? Data yang dihapus tidak bisa dikembalikan.`} /></div>
    <div className={item.length || t.file_id ? "dua" : undefined}>
      <section className="lembar"><h2>Ubah rincian</h2>
        <Formulir aksi={simpanTransaksi} tombol="Simpan perubahan"><IsianTransaksi t={t} dompet={dompet} kategori={kategori} hariIni={hariIni()} /></Formulir></section>
      {(item.length > 0 || t.file_id) && <section className="struk">
        <h2>Struk</h2>
        {item.map((i) => <div className="pasang" key={i.id}><span>{i.name}{Number(i.qty) !== 1 && <span className="pudar"> x{String(i.qty).replace(".", ",")}</span>}</span><span>{angka(i.line_total)}</span></div>)}
        {ekstra.filter(([, v]) => v).map(([n, v]) => <div className="pasang pudar" key={n}><span>{n}</span><span>{angka(v)}</span></div>)}
        {r?.total ? <><div className="sekat" /><div className="pasang"><strong>Total struk</strong><strong>{rupiah(r.total)}</strong></div>
          {r.total !== t.amount && <div className="pasang"><span>Bagian saya</span><strong>{rupiah(t.amount)}</strong></div>}
          {r.bisaDicek && r.selisih !== 0 && <p className="lewat kecil">Jumlah item berbeda {rupiah(Math.abs(r.selisih))} dari total struk.</p>}</> : null}
        {t.file_id && <a href={`/api/foto/${t.id}`} target="_blank" rel="noreferrer">Buka berkas asli</a>}
      </section>}
    </div>
  </>;
}
