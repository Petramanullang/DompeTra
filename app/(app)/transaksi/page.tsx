import Link from "next/link";
import { DaftarTransaksi } from "@/components/daftar";
import { semuaDompet, semuaKategori } from "@/lib/db";
import { cariTransaksi } from "@/lib/laporan";
import { wajibMasuk } from "@/lib/masuk";
import { rupiah } from "@/lib/uang";
import { bulanSah, hariIni, rentangBulan } from "@/lib/waktu";

export const metadata = { title: "Transaksi" };

export default async function Halaman({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await wajibMasuk();
  const s = await searchParams;
  const kini = hariIni().slice(0, 7);
  const ym = bulanSah(s.bulan) ? s.bulan : kini;
  const id = (v?: string) => (v && /^\d{1,15}$/.test(v) ? Number(v) : null);
  const cari = typeof s.cari === "string" ? s.cari.trim().slice(0, 60) : "";
  const { dari, sampai } = rentangBulan(ym);
  const [dompet, kategori, data] = await Promise.all([semuaDompet(), semuaKategori(),
    cariTransaksi(dari, sampai, { category: id(s.kategori), account: id(s.dompet), keyword: cari || null })]);
  const jumlah = (k: string) => data.filter((t) => t.kind === k).reduce((a, t) => a + t.amount, 0);
  return <>
    <div className="kepala"><h1>Transaksi</h1><Link className="tombol" href="/transaksi/baru">Catat transaksi</Link></div>
    <form className="saring" key={JSON.stringify(s)}>
      <label>Bulan<input type="month" name="bulan" defaultValue={ym} max={kini} /></label>
      <label>Kategori<select name="kategori" defaultValue={s.kategori ?? ""}><option value="">Semua</option>{kategori.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>
      <label>Dompet<select name="dompet" defaultValue={s.dompet ?? ""}><option value="">Semua</option>{dompet.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Toko, catatan, atau item<input name="cari" defaultValue={cari} /></label>
      <button className="sekunder">Terapkan</button>
    </form>
    <div className="lembar">
      {data.length ? <><p>Keluar <strong>{rupiah(jumlah("expense"))}</strong>, masuk <strong>{rupiah(jumlah("income"))}</strong></p><DaftarTransaksi data={data} /></>
        : <p>Tidak ada transaksi yang cocok. Ubah saringan di atas, atau catat transaksi baru.</p>}
    </div>
  </>;
}
