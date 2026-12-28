import { Formulir } from "@/components/klien";
import { semuaKategori } from "@/lib/db";
import { totalKategori } from "@/lib/laporan";
import { wajibMasuk } from "@/lib/masuk";
import { rupiah } from "@/lib/uang";
import { hariIni, rentangBulan, tulisBulan } from "@/lib/waktu";
import { simpanAnggaran } from "../aksi";

export const metadata = { title: "Anggaran" };
export default async function Halaman() {
  await wajibMasuk();
  const ym = hariIni().slice(0, 7);
  const { dari, sampai } = rentangBulan(ym);
  const [kategori, pakai] = await Promise.all([semuaKategori(), totalKategori(dari, sampai)]);
  return <>
    <div className="kepala"><div><h1>Anggaran {tulisBulan(ym)}</h1><p className="pudar">Bot memberi tahu saat anggaran terpakai 80% dan saat habis. Kosongkan untuk tanpa batas.</p></div></div>
    <div className="lembar">{kategori.filter((k) => k.kind === "expense").map((k) => {
      const t = pakai.find((p) => p.category_id === k.id && p.kind === "expense")?.total ?? 0;
      const persen = k.monthly_limit ? (t / k.monthly_limit) * 100 : 0;
      return <details key={k.id}><summary><span className="pasang"><span>{k.name}</span><span className={persen > 100 ? "lewat" : undefined}>{k.monthly_limit ? `${rupiah(t)} dari ${rupiah(k.monthly_limit)}` : rupiah(t)}</span></span>
        {k.monthly_limit ? <div className={`pakai ${persen >= 100 ? "penuh" : ""}`}><i style={{ width: `${Math.min(persen, 100)}%` }} /></div> : null}</summary>
        <Formulir aksi={simpanAnggaran} tombol="Simpan" sekunder><input type="hidden" name="id" value={k.id} />
          <label>Batas per bulan<input name="limit" placeholder="800rb" defaultValue={k.monthly_limit ? rupiah(k.monthly_limit) : ""} /></label></Formulir></details>;
    })}</div>
  </>;
}
