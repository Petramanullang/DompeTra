import { Batang } from "@/components/daftar";
import { Ikon } from "@/components/ikon";
import { IsianKategori, Laci } from "@/components/klien";
import { semuaKategori } from "@/lib/db";
import { totalKategori } from "@/lib/laporan";
import { wajibMasuk } from "@/lib/masuk";
import { rupiah } from "@/lib/uang";
import { warnaKategori } from "@/lib/warna";
import { hariIni, rentangBulan, tulisBulan } from "@/lib/waktu";

export const metadata = { title: "Kategori" };
export default async function Halaman() {
  await wajibMasuk();
  const ym = hariIni().slice(0, 7), { dari, sampai } = rentangBulan(ym);
  const [kategori, pakai] = await Promise.all([semuaKategori(), totalKategori(dari, sampai)]);
  const warna = warnaKategori(kategori);
  return <>
    <div className="kepala"><div><h1>Kategori dan anggaran</h1><p className="pudar">Pemakaian {tulisBulan(ym)}. Bot memberi tahu saat anggaran terpakai 80% dan saat habis.</p></div>
      <Laci judul="Tambah kategori" kelas="" pemicu={<><Ikon nama="tambah" />Tambah kategori</>}><IsianKategori kategori={kategori} /></Laci></div>
    <div className="kolom">{([["expense", "Pengeluaran"], ["income", "Pemasukan"]] as const).map(([jenis, judul]) => <section key={jenis}><h2>{judul}</h2>
      <div className="daftar" style={{ marginTop: ".6rem" }}>{kategori.filter((k) => k.kind === jenis).map((k) => {
        const p = pakai.find((x) => x.category_id === k.id && x.kind === jenis);
        return <Laci key={k.id} judul={k.name} kelas="polos satu" pemicu={<span style={{ width: "100%" }}><span className="apit"><strong className={jenis === "expense" ? "kunci" : undefined} style={{ "--w": warna(k.id), display: "inline-flex" } as React.CSSProperties}>{k.name}</strong><span className="uang">{rupiah(p?.total ?? 0)}</span></span>
          {k.monthly_limit ? <Batang total={p?.total ?? 0} batas={k.monthly_limit} /> : null}</span>}><IsianKategori k={k} kategori={kategori} dipakai={p?.tx_count} /></Laci>;
      })}</div></section>)}</div>
  </>;
}
