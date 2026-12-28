import { Ikon } from "@/components/ikon";
import { IsianBayar, IsianUbahBayar, IsianUtang, Laci, type Bayar } from "@/components/klien";
import { ambilSemua, db, semuaDompet } from "@/lib/db";
import { kelompokUtang } from "@/lib/laporan";
import { wajibMasuk } from "@/lib/masuk";
import type { Utang } from "@/lib/tipe";
import { rupiah } from "@/lib/uang";
import { hariIni, tulisTanggal } from "@/lib/waktu";

export const metadata = { title: "Utang" };
export default async function Halaman() {
  await wajibMasuk();
  const [semua, bayar, dompet] = await Promise.all([
    ambilSemua<Utang>((a, b) => db().from("debt_status").select("*").order("occurred_on").order("id").range(a, b)),
    ambilSemua<Bayar>((a, b) => db().from("debt_payments").select("*").order("paid_on").order("id").range(a, b)), semuaDompet(),
  ]);
  const kini = hariIni();
  const orang = kelompokUtang(semua);
  const catatan = (daftar: Utang[]) => <div className="daftar">{daftar.flatMap((u) => [
    <Laci key={u.id} judul="Ubah utang" kelas="polos satu" pemicu={<><span><strong>{u.note ?? "Tanpa catatan"}</strong><span className="pudar kecil">{tulisTanggal(u.occurred_on)}{u.due_on && `, jatuh tempo ${tulisTanggal(u.due_on)}`}</span></span><span className="uang">{rupiah(u.amount)}</span></>}><IsianUtang u={u} dompet={dompet} hariIni={kini} /></Laci>,
    ...bayar.filter((b) => b.debt_id === u.id).map((b) => <Laci key={`b${b.id}`} judul="Ubah pembayaran" kelas="polos satu" pemicu={<><span className="pudar kecil">Dibayar {tulisTanggal(b.paid_on)}</span><span className="uang masuk">-{rupiah(b.amount)}</span></>}><IsianUbahBayar b={b} dompet={dompet} hariIni={kini} /></Laci>),
  ])}</div>;
  return <>
    <div className="kepala"><h1>Utang dan piutang</h1><Laci judul="Catat utang" kelas="" pemicu={<><Ikon nama="tambah" />Catat utang</>}><IsianUtang dompet={dompet} hariIni={kini} /></Laci></div>
    <div className="kolom">{([["they_owe", "Berutang kepada saya"], ["i_owe", "Utang saya"]] as const).map(([arah, judul]) => {
      const milik = orang.filter((o) => o.direction === arah), terbuka = milik.filter((o) => o.remaining > 0), lunas = milik.filter((o) => o.remaining === 0);
      const punya = (n: string) => semua.filter((u) => u.direction === arah && u.person.toLowerCase() === n.toLowerCase());
      return <section key={arah}><p className="pudar">{judul}</p><p style={{ fontSize: "2.25rem", letterSpacing: "-.035em", lineHeight: 1.2, marginBottom: "1rem" }}>{rupiah(terbuka.reduce((a, o) => a + o.remaining, 0))}</p>
        <div className="daftar">{!terbuka.length && <p className="pudar">Tidak ada yang belum lunas.</p>}
          {terbuka.map((o) => { const due = punya(o.person).filter((u) => u.remaining > 0 && u.due_on).map((u) => u.due_on!).sort()[0]; return <details key={o.person}><summary className="satu"><span><strong><Ikon nama="kanan" className="panah" />{o.person}</strong>{due && <span className={`kecil ${due < kini ? "lewat" : "pudar"}`}>Jatuh tempo {tulisTanggal(due)}</span>}</span><span className="uang">{rupiah(o.remaining)}</span></summary>
            {catatan(punya(o.person))}<div style={{ marginBottom: "1.25rem" }}><Laci judul={`Pembayaran ${o.person}`} pemicu="Catat pembayaran"><IsianBayar orang={o.person} arah={arah} sisa={o.remaining} dompet={dompet} /></Laci></div></details>; })}
          {lunas.map((o) => <details key={o.person}><summary className="satu pudar"><span><Ikon nama="kanan" className="panah" />{o.person}</span><span>Lunas</span></summary>{catatan(punya(o.person))}</details>)}</div></section>;
    })}</div>
  </>;
}
