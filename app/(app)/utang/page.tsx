import { Formulir, TombolHapus } from "@/components/klien";
import { semuaDompet, utangTerbuka } from "@/lib/db";
import { kelompokUtang } from "@/lib/laporan";
import { wajibMasuk } from "@/lib/masuk";
import { rupiah } from "@/lib/uang";
import { hariIni, tulisTanggal } from "@/lib/waktu";
import { bayarUtang, hapusUtang, tambahUtang } from "../aksi";

export const metadata = { title: "Utang" };
export default async function Halaman() {
  await wajibMasuk();
  const [utang, semua] = await Promise.all([utangTerbuka(), semuaDompet()]);
  const kini = hariIni();
  const dompet = <label>Dompet<select name="account_id">{semua.filter((d) => !d.archived).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}<option value="">Tanpa uang berpindah</option></select></label>;
  const orang = kelompokUtang(utang);
  return <>
    <div className="kepala"><h1>Utang dan piutang</h1></div>
    {([["they_owe", "Berutang kepada saya"], ["i_owe", "Utang saya"]] as const).map(([arah, judul]) => {
      const isi = orang.filter((o) => o.direction === arah);
      return <section className="lembar" key={arah}><div className="pasang"><h2>{judul}</h2><strong>{rupiah(isi.reduce((a, o) => a + o.remaining, 0))}</strong></div>
        {!isi.length && <p className="pudar">Tidak ada yang belum lunas.</p>}
        {isi.map((o) => <details key={o.person}><summary><span className="pasang"><span>{o.person}{o.due && <span className={o.due < kini ? "lewat" : "pudar"}>, jatuh tempo {tulisTanggal(o.due)}</span>}</span><strong>{rupiah(o.remaining)}</strong></span></summary>
          <div className="daftar">{utang.filter((u) => u.direction === arah && u.person.toLowerCase() === o.person.toLowerCase()).map((u) => <div className="satu" key={u.id}>
            <span><strong>{u.note ?? "Tanpa catatan"}</strong><span className="pudar kecil">{tulisTanggal(u.occurred_on)}{u.paid > 0 && `, sudah dibayar ${rupiah(u.paid)} dari ${rupiah(u.amount)}`}</span></span>
            <span className="baris"><span className="uang">{rupiah(u.remaining)}</span><TombolHapus aksi={hapusUtang} id={u.id} tanya={`Hapus catatan utang ${rupiah(u.amount)} beserta riwayat pembayarannya? Data ini tidak bisa dikembalikan.`} /></span></div>)}</div>
          <Formulir aksi={bayarUtang} tombol="Catat pembayaran" sekunder><input type="hidden" name="person" value={o.person} /><input type="hidden" name="direction" value={arah} />
            <label>Jumlah dibayar<input name="amount" required defaultValue={rupiah(o.remaining)} /></label>{dompet}</Formulir></details>)}
      </section>;
    })}
    <section className="lembar"><h2>Catat utang baru</h2><Formulir aksi={tambahUtang} tombol="Simpan">
      <label>Jenis<select name="direction"><option value="they_owe">Orang lain berutang kepada saya</option><option value="i_owe">Saya berutang</option></select></label>
      <label>Nama<input name="person" required maxLength={60} /></label><label>Jumlah<input name="amount" required placeholder="50rb" /></label>
      <label>Tanggal<input type="date" name="occurred_on" required defaultValue={kini} max={kini} /></label><label>Jatuh tempo<input type="date" name="due_on" /></label>{dompet}
      <label>Catatan<input name="note" maxLength={300} /></label></Formulir></section>
  </>;
}
