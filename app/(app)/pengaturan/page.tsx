import { Formulir } from "@/components/klien";
import { semuaDompet, semuaKategori } from "@/lib/db";
import { wajibMasuk } from "@/lib/masuk";
import { rupiah } from "@/lib/uang";
import { simpanDompet, simpanKategori } from "../aksi";

export const metadata = { title: "Pengaturan" };
export default async function Halaman() {
  await wajibMasuk();
  const [dompet, kategori] = await Promise.all([semuaDompet(), semuaKategori()]);
  return <>
    <div className="kepala"><h1>Pengaturan</h1></div>
    <section className="lembar"><h2>Dompet</h2><p className="pudar">Isi saldo awal sesuai uang kamu saat mulai mencatat. Nama lain dipakai bot untuk mengenali dompet dari teks dan struk.</p>
      {dompet.map((d) => <details key={d.id}><summary><span className="pasang"><span>{d.name}{d.archived && <span className="pudar">, diarsipkan</span>}</span><span>{rupiah(d.balance)}</span></span></summary>
        <Formulir aksi={simpanDompet} tombol="Simpan" sekunder><input type="hidden" name="id" value={d.id} /><label>Nama<input name="name" required defaultValue={d.name} /></label>
          <label>Saldo awal<input name="opening_balance" defaultValue={rupiah(d.opening_balance)} /></label><label>Nama lain, pisahkan dengan koma<input name="aliases" defaultValue={d.aliases.join(", ")} /></label>
          <label className="centang"><input type="checkbox" name="archived" defaultChecked={d.archived} />Arsipkan</label></Formulir></details>)}
      <details><summary>Tambah dompet</summary><Formulir aksi={simpanDompet} tombol="Tambah dompet"><label>Nama<input name="name" required /></label><label>Saldo awal<input name="opening_balance" placeholder="0" /></label><label>Nama lain, pisahkan dengan koma<input name="aliases" /></label></Formulir></details></section>
    <section className="lembar"><h2>Kategori</h2><p className="pudar">Kata kunci membuat bot memilih kategori tanpa bertanya kepada AI.</p>
      {kategori.map((k) => <details key={k.id}><summary>{k.name}{k.kind === "income" && <span className="pudar">, pemasukan</span>}</summary>
        <Formulir aksi={simpanKategori} tombol="Simpan" sekunder><input type="hidden" name="id" value={k.id} /><label>Nama<input name="name" required defaultValue={k.name} /></label><label>Kata kunci, pisahkan dengan koma<input name="keywords" defaultValue={k.keywords.join(", ")} /></label></Formulir></details>)}
      <details><summary>Tambah kategori</summary><Formulir aksi={simpanKategori} tombol="Tambah kategori"><label>Nama<input name="name" required /></label><label>Jenis<select name="kind"><option value="expense">Pengeluaran</option><option value="income">Pemasukan</option></select></label><label>Kata kunci, pisahkan dengan koma<input name="keywords" /></label></Formulir></details></section>
  </>;
}
