import { BatangSebaran } from "@/components/daftar";
import { Ikon } from "@/components/ikon";
import { IsianDompet, IsianTransaksi, Laci } from "@/components/klien";
import { semuaDompet, semuaKategori } from "@/lib/db";
import { wajibMasuk } from "@/lib/masuk";
import { rupiah } from "@/lib/uang";
import { hariIni } from "@/lib/waktu";
import { sebaranDompet, tulisPorsi } from "@/lib/warna";

export const metadata = { title: "Dompet" };
export default async function Halaman() {
  await wajibMasuk();
  const [dompet, kategori] = await Promise.all([semuaDompet(), semuaKategori()]);
  const aktif = sebaranDompet(dompet);
  const arsip = dompet.filter((d) => d.archived).map((d) => ({ ...d, warna: "var(--s8)", porsi: null }));
  return <>
    <div className="kepala"><h1>Dompet</h1><div className="baris">
      {aktif.length > 1 && <Laci judul="Pindah dana" pemicu="Pindah dana"><IsianTransaksi dompet={dompet} kategori={kategori} hariIni={hariIni()} awal="transfer" /></Laci>}
      <Laci judul="Tambah dompet" kelas="" pemicu={<><Ikon nama="tambah" />Tambah dompet</>}><IsianDompet /></Laci></div></div>
    <dl className="angka"><div><dt className="pudar">Total semua dompet</dt><dd>{rupiah(aktif.reduce((a, d) => a + d.balance, 0))}</dd></div></dl>
    {([[aktif, ""], [arsip, "Diarsipkan"]] as const).map(([isi, judul]) => isi.length > 0 && <section key={judul} style={{ maxWidth: 760, marginBottom: "2rem" }}>{judul ? <h2>{judul}</h2> : <BatangSebaran data={aktif} />}
      <div className="daftar">{isi.map((d) => <Laci key={d.id} judul={d.name} kelas="polos satu" pemicu={<><span><span className="kunci" style={{ "--w": d.warna } as React.CSSProperties}><strong>{d.name}</strong>{d.porsi !== null && <span className="pudar kecil">{tulisPorsi(d.porsi)}</span>}</span><span className="pudar kecil" style={{ display: "block" }}>{d.aliases.length ? `Dikenali dari: ${d.aliases.join(", ")}` : "Belum ada nama lain"}{!d.balance_set_at && ". Saldo belum diatur"}</span></span><span className={`uang ${d.balance < 0 ? "lewat" : ""}`}>{rupiah(d.balance)}</span></>}><IsianDompet d={d} /></Laci>)}</div></section>)}
  </>;
}
