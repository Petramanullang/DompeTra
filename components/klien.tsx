"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef, useState } from "react";
import { rupiah } from "@/lib/uang";
import { warnaKategori } from "@/lib/warna";
import { ZONA } from "@/lib/waktu";
import type { Dompet, Kategori, Transaksi, Utang } from "@/lib/tipe";
import type { Balasan } from "@/app/(app)/aksi";
import { bayarUtang, hapusBayar, hapusDompet, hapusKategori, hapusTransaksi, hapusUtang, simpanDompet, simpanItem, simpanKategori, simpanTransaksi, simpanUtang, ubahBayar } from "@/app/(app)/aksi";
import { Ikon, type NamaIkon } from "./ikon";
import { Pilih, Segmen } from "./pilih";

const HALAMAN: [string, string, NamaIkon][] = [["/", "Ringkasan", "rumah"], ["/transaksi", "Transaksi", "transaksi"], ["/kategori", "Kategori", "kategori"], ["/dompet", "Dompet", "dompet"], ["/utang", "Utang", "utang"]];
function Tautan() {
  const jalur = usePathname();
  return HALAMAN.map(([href, nama, ikon]) => <Link key={href} href={href} aria-current={(href === "/" ? jalur === "/" : jalur.startsWith(href)) ? "page" : undefined}><Ikon nama={ikon} /><span>{nama}</span></Link>);
}
export const Navigasi = () => <nav aria-label="Halaman"><Tautan /></nav>;

export function Tema() {
  const [tema, setTema] = useState<string>();
  useEffect(() => setTema(document.documentElement.dataset.tema ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "gelap" : "terang")), []);
  const pilih = (t: string) => { document.documentElement.dataset.tema = t; document.cookie = `tema=${t}; path=/; max-age=31536000; samesite=lax`; setTema(t); };
  return <div className="tema" role="group" aria-label="Tampilan">{["terang", "gelap"].map((t) => <button key={t} type="button" aria-pressed={tema === t} aria-label={`Tampilan ${t}`} title={`Tampilan ${t}`} onClick={() => pilih(t)}><Ikon nama={t === "terang" ? "matahari" : "bulan"} /></button>)}</div>;
}

/** Memuat ulang data saat halaman terlihat, supaya catatan dari Telegram langsung muncul. */
export function Segarkan() {
  const router = useRouter();
  useEffect(() => {
    // Ditunda selama laci terbuka supaya isian tidak terganggu.
    const segar = () => { if (document.visibilityState === "visible" && !document.querySelector("dialog[open]")) router.refresh(); };
    const t = setInterval(segar, 15_000);
    document.addEventListener("visibilitychange", segar);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", segar); };
  }, [router]);
  return null;
}

const beri = (pesan: string) => window.dispatchEvent(new CustomEvent("kabar", { detail: pesan }));
export function Kabar() {
  const [pesan, setPesan] = useState("");
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const terima = (e: Event) => { setPesan((e as CustomEvent<string>).detail); clearTimeout(t); t = setTimeout(() => setPesan(""), 3500); };
    window.addEventListener("kabar", terima);
    return () => { clearTimeout(t); window.removeEventListener("kabar", terima); };
  }, []);
  return <div role="status">{pesan && <p className="kabar">{pesan}</p>}</div>;
}

const TutupLaci = createContext<() => void>(() => {});
/** Tombol yang membuka laci. Isinya baru dibuat saat dibuka, jadi selalu memakai data terkini. */
export function Laci({ judul, pemicu, kelas = "sekunder", children }: { judul: string; pemicu: React.ReactNode; kelas?: string; children: React.ReactNode }) {
  const [buka, setBuka] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (buka) ref.current?.showModal(); }, [buka]);
  const tutup = () => ref.current?.close();
  return <>
    <button type="button" className={kelas} onClick={() => setBuka(true)}>{pemicu}</button>
    {buka && <dialog ref={ref} className="laci" aria-label={judul} onClose={() => setBuka(false)} onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); if (e.target === e.currentTarget && (e.clientX < r.left || e.clientY < r.top)) tutup(); }}>
      <header><h2>{judul}</h2><button type="button" className="polos" aria-label="Tutup" onClick={tutup}><Ikon nama="tutup" /></button></header>
      <TutupLaci value={tutup}>{children}</TutupLaci>
    </dialog>}
  </>;
}

type Aksi = (lama: Balasan, form: FormData) => Promise<Balasan>;
function pakaiAksi(aksi: Aksi) {
  const tutup = useContext(TutupLaci);
  const [balasan, kirim, tunggu] = useActionState(async (lama: Balasan, form: FormData) => {
    const h = await aksi(lama, form);
    if (h?.pesan) { beri(h.pesan); tutup(); }
    return h;
  }, null);
  // Dikirim lewat onSubmit: atribut action akan mengosongkan isian ketika ada yang salah.
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => kirim(f)); };
  return { balasan, onSubmit, tunggu };
}
function Formulir({ aksi, tombol, children }: { aksi: Aksi; tombol: string; children: React.ReactNode }) {
  const { balasan, onSubmit, tunggu } = pakaiAksi(aksi);
  return <form onSubmit={onSubmit} className="formulir">{children}{balasan?.galat && <p role="alert" className="lewat kecil">{balasan.galat}</p>}<button disabled={tunggu}>{tombol}</button></form>;
}
function Hapus({ aksi, id, akibat, children }: { aksi: Aksi; id: number; akibat: string; children?: React.ReactNode }) {
  const { balasan, onSubmit, tunggu } = pakaiAksi(aksi);
  const [yakin, setYakin] = useState(false);
  if (!yakin) return <div className="kaki"><button type="button" className="hapus" onClick={() => setYakin(true)}>Hapus</button></div>;
  return <form onSubmit={onSubmit} className="formulir kaki" style={{ display: "grid" }}><input type="hidden" name="id" value={id} /><p>{akibat}</p>{children}
    {balasan?.galat && <p role="alert" className="lewat kecil">{balasan.galat}</p>}
    <div className="baris"><button className="hapus pasti" disabled={tunggu}>Ya, hapus</button><button type="button" className="sekunder" onClick={() => setYakin(false)}>Tidak jadi</button></div></form>;
}

const PilihDompet = ({ nama = "account_id", label = "Dompet", dompet, nilai, kosong }: { nama?: string; label?: string; dompet: Dompet[]; nilai?: number | null; kosong?: boolean }) => (
  <Pilih nama={nama} label={label} awal={nilai === null ? "" : String(nilai ?? dompet.find((d) => !d.archived)?.id ?? "")}
    opsi={[...dompet.filter((d) => !d.archived || d.id === nilai).map((d) => ({ nilai: String(d.id), teks: d.name, ket: rupiah(d.balance) })), ...(kosong ? [{ nilai: "", teks: "Tanpa uang berpindah" }] : [])]} />);

type Jenis = Transaksi["kind"];
export interface Rujukan { dompet: Dompet[]; kategori: Kategori[]; hariIni: string }
export function IsianTransaksi({ t, awal = "expense", dompet, kategori, hariIni }: Rujukan & { t?: Transaksi; awal?: Jenis }) {
  const [jenis, setJenis] = useState<Jenis>(t?.kind ?? awal);
  const warna = warnaKategori(kategori);
  const lain = dompet.filter((d) => !d.archived)[1]?.id;
  return <><Formulir aksi={simpanTransaksi} tombol={t ? "Simpan perubahan" : "Simpan"}>
    {t && <input type="hidden" name="id" value={t.id} />}
    <Segmen nama="kind" label="Jenis" awal={jenis} onUbah={(v) => setJenis(v as Jenis)} opsi={[["expense", "Keluar"], ["income", "Masuk"], ["transfer", "Pindah"]]} />
    <div className="dua-kolom"><label>Jumlah<input name="amount" required placeholder="45.500 atau 45rb" defaultValue={t ? rupiah(t.amount) : ""} autoFocus={!t} /></label>
      <label>Tanggal<input type="date" name="occurred_on" required max={hariIni} defaultValue={t?.occurred_on ?? hariIni} /></label></div>
    <div className="dua-kolom"><PilihDompet label={jenis === "transfer" ? "Dari dompet" : "Dompet"} dompet={dompet} nilai={t?.account_id} />
      {jenis === "transfer" ? <PilihDompet nama="to_account_id" label="Ke dompet" dompet={dompet} nilai={t?.to_account_id ?? lain} />
        : <Pilih key={jenis} nama="category_id" label="Kategori" awal={t?.category_id && kategori.some((k) => k.id === t.category_id && k.kind === jenis) ? String(t.category_id) : undefined} opsi={kategori.filter((k) => k.kind === jenis).map((k) => ({ nilai: String(k.id), teks: k.name, warna: jenis === "expense" ? warna(k.id) : undefined }))} />}</div>
    <label>Toko atau pihak<input name="merchant" maxLength={120} defaultValue={t?.merchant ?? ""} /></label><label>Catatan<input name="note" maxLength={300} defaultValue={t?.note ?? ""} /></label>
  </Formulir>{t && <Hapus aksi={hapusTransaksi} id={t.id} akibat={`Transaksi ${rupiah(t.amount)} ini dan item struknya akan hilang permanen.`} />}</>;
}

export interface BarisItem { id?: number; name: string; qty: number; line_total: number }
export function IsianItem({ transaksi, item }: { transaksi: number; item: BarisItem[] }) {
  const kosong = () => ({ kunci: crypto.randomUUID(), id: undefined as number | undefined, name: "", qty: "1", harga: "" });
  const [baris, setBaris] = useState(() => item.length ? item.map((i) => ({ kunci: String(i.id), id: i.id, name: i.name, qty: String(i.qty).replace(".", ","), harga: rupiah(i.line_total) })) : [kosong()]);
  const ubah = (k: string, isi: object) => setBaris((b) => b.map((x) => (x.kunci === k ? { ...x, ...isi } : x)));
  return <Formulir aksi={simpanItem} tombol="Simpan item"><input type="hidden" name="id" value={transaksi} /><input type="hidden" name="item" value={JSON.stringify(baris.map(({ id, name, qty, harga }) => ({ id, name, qty, harga })))} />
    <p className="pudar kecil">Harga adalah jumlah per baris, bukan harga satuan. Mengubah item tidak mengubah jumlah transaksi.</p>
    {baris.map((b, i) => <div className="item-ubah" key={b.kunci}><label>Item {i + 1}<input value={b.name} onChange={(e) => ubah(b.kunci, { name: e.target.value })} maxLength={120} required /></label><label>Banyak<input value={b.qty} onChange={(e) => ubah(b.kunci, { qty: e.target.value })} inputMode="decimal" required /></label>
      <label>Harga<input value={b.harga} onChange={(e) => ubah(b.kunci, { harga: e.target.value })} required /></label><button type="button" className="polos" aria-label={`Hapus item ${i + 1}`} onClick={() => setBaris((x) => x.filter((y) => y.kunci !== b.kunci))}><Ikon nama="tutup" /></button></div>)}
    <button type="button" className="sekunder" onClick={() => setBaris((b) => [...b, kosong()])}>Tambah item</button></Formulir>;
}

export function IsianKategori({ k, kategori, dipakai = 0 }: { k?: Kategori; kategori: Kategori[]; dipakai?: number }) {
  const [jenis, setJenis] = useState<Kategori["kind"]>(k?.kind ?? "expense");
  return <><Formulir aksi={simpanKategori} tombol={k ? "Simpan perubahan" : "Simpan"}>{k && <input type="hidden" name="id" value={k.id} />}
    <label>Nama<input name="name" required maxLength={40} defaultValue={k?.name} /></label>
    {!k && <Segmen nama="kind" label="Jenis" onUbah={(v) => setJenis(v as Kategori["kind"])} opsi={[["expense", "Pengeluaran"], ["income", "Pemasukan"]]} />}
    {jenis === "expense" && <label>Anggaran per bulan<input name="limit" placeholder="800rb, kosongkan untuk tanpa batas" defaultValue={k?.monthly_limit ? rupiah(k.monthly_limit) : ""} /></label>}
    <label>Kata kunci, pisahkan dengan koma<input name="keywords" placeholder="kopi, warteg" defaultValue={k?.keywords.join(", ")} /></label><p className="pudar kecil">Bot memakai kata kunci untuk memilih kategori dari pesan kamu.</p></Formulir>
    {k && <Hapus aksi={hapusKategori} id={k.id} akibat={dipakai ? `${dipakai} transaksi bulan ini memakai kategori ini. Semua transaksinya tetap ada.` : "Transaksi yang memakai kategori ini tetap ada."}>
      <Pilih nama="pindah_ke" label="Pindahkan transaksinya ke" opsi={[{ nilai: "", teks: "Tanpa kategori" }, ...kategori.filter((x) => x.kind === k.kind && x.id !== k.id).map((x) => ({ nilai: String(x.id), teks: x.name }))]} /></Hapus>}</>;
}

const waktuTulis = (iso: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: ZONA }).format(new Date(iso));
const tulisPersen = (n?: number | null) => (n ? String(n).replace(".", ",") : "");
function IsianBunga({ d }: { d?: Dompet }) {
  const b = d?.interest;
  const [aktif, setAktif] = useState(Boolean(b));
  return <><label className="centang"><input type="checkbox" name="bunga" checked={aktif} onChange={(e) => setAktif(e.target.checked)} />Catat bunga harian otomatis</label>
    {aktif && <><div className="dua-kolom"><label>Bunga per tahun (%)<input name="rate" required inputMode="decimal" placeholder="2,5" defaultValue={tulisPersen(b?.rate)} /></label></div>
      <div className="dua-kolom"><label>Bunga saldo besar (%)<input name="highRate" inputMode="decimal" placeholder="3,5" defaultValue={tulisPersen(b?.highRate)} /></label><label>Mulai saldo<input name="highFrom" placeholder="Rp150.000.000" defaultValue={b?.highFrom ? rupiah(b.highFrom) : ""} /></label></div>
      <p className="pudar kecil">Dihitung tiap pagi dari saldo akhir kemarin, dibagi 365. Dipotong pajak 20% hanya kalau saldonya di atas Rp7.500.000. Cocok untuk bank yang mencairkan bunga setiap hari.</p></>}</>;
}
export const IsianDompet = ({ d }: { d?: Dompet }) => <><Formulir aksi={simpanDompet} tombol={d ? "Simpan perubahan" : "Simpan"}>{d && <input type="hidden" name="id" value={d.id} />}
  <label>Nama<input name="name" required maxLength={40} defaultValue={d?.name} /></label><label>Saldo sekarang<input name="balance" placeholder="0" defaultValue={d ? rupiah(d.balance) : ""} /></label>
  <p className="pudar kecil">Tulis angka yang tampil di aplikasi banknya. Catatan sebelum saat ini tetap ada di laporan, tetapi tidak mengurangi saldo ini.{d?.balance_set_at && ` Terakhir diatur ${waktuTulis(d.balance_set_at)}.`}</p>
  {d && !d.balance_set_at && <label className="centang"><input type="checkbox" name="tetapkan" />Angka di atas sudah benar, tetapkan sebagai saldo sekarang</label>}
  <label>Nama lain, pisahkan dengan koma<input name="aliases" placeholder="jago, qris" defaultValue={d?.aliases.join(", ")} /></label><IsianBunga d={d} />{d && <label className="centang"><input type="checkbox" name="archived" defaultChecked={d.archived} />Arsipkan: sembunyikan dari pilihan dan total</label>}</Formulir>
  {d && <Hapus aksi={hapusDompet} id={d.id} akibat="Hanya dompet tanpa transaksi yang bisa dihapus. Kalau sudah dipakai, arsipkan saja." />}</>;

export const IsianUtang = ({ u, dompet, hariIni }: { u?: Utang; dompet: Dompet[]; hariIni: string }) => <><Formulir aksi={simpanUtang} tombol={u ? "Simpan perubahan" : "Simpan"}>{u && <input type="hidden" name="id" value={u.id} />}
  <Segmen nama="direction" label="Siapa yang berutang?" awal={u?.direction} opsi={[["they_owe", "Orang lain"], ["i_owe", "Saya"]]} />
  <div className="dua-kolom"><label>Nama<input name="person" required maxLength={60} defaultValue={u?.person} /></label><label>Jumlah<input name="amount" required placeholder="50rb" defaultValue={u ? rupiah(u.amount) : ""} /></label></div>
  <div className="dua-kolom"><label>Tanggal<input type="date" name="occurred_on" required max={hariIni} defaultValue={u?.occurred_on ?? hariIni} /></label><label>Jatuh tempo<input type="date" name="due_on" defaultValue={u?.due_on ?? ""} /></label></div>
  <PilihDompet dompet={dompet} nilai={u ? u.account_id : undefined} kosong /><label>Catatan<input name="note" maxLength={300} defaultValue={u?.note ?? ""} /></label></Formulir>
  {u && <Hapus aksi={hapusUtang} id={u.id} akibat={`Catatan ${rupiah(u.amount)} ini dan riwayat pembayarannya akan hilang permanen. Saldo dompet ikut menyesuaikan.`} />}</>;

export const IsianBayar = ({ orang, arah, sisa, dompet }: { orang: string; arah: string; sisa: number; dompet: Dompet[] }) => <Formulir aksi={bayarUtang} tombol="Catat pembayaran"><input type="hidden" name="person" value={orang} /><input type="hidden" name="direction" value={arah} />
  <label>Jumlah dibayar<input name="amount" required defaultValue={rupiah(sisa)} /></label><PilihDompet dompet={dompet} kosong /><p className="pudar kecil">Dipotong dari catatan yang paling lama dulu.</p></Formulir>;

export interface Bayar { id: number; debt_id: number; amount: number; paid_on: string; account_id: number | null }
export const IsianUbahBayar = ({ b, dompet, hariIni }: { b: Bayar; dompet: Dompet[]; hariIni: string }) => <><Formulir aksi={ubahBayar} tombol="Simpan perubahan"><input type="hidden" name="id" value={b.id} />
  <label>Jumlah<input name="amount" required defaultValue={rupiah(b.amount)} /></label><label>Tanggal<input type="date" name="paid_on" required max={hariIni} defaultValue={b.paid_on} /></label><PilihDompet dompet={dompet} nilai={b.account_id} kosong /></Formulir>
  <Hapus aksi={hapusBayar} id={b.id} akibat={`Pembayaran ${rupiah(b.amount)} dihapus, dan sisa utangnya bertambah lagi.`} /></>;

export const TambahCepat = (r: Rujukan) => <div className="cepat"><Laci judul="Tambah pengeluaran" kelas="" pemicu={<><Ikon nama="tambah" />Pengeluaran</>}><IsianTransaksi {...r} /></Laci><Laci judul="Tambah pemasukan" pemicu={<><Ikon nama="tambah" />Pemasukan</>}><IsianTransaksi {...r} awal="income" /></Laci></div>;
export const MenuBawah = (r: Rujukan) => <nav className="menu-bawah" aria-label="Menu ponsel"><Tautan /><Laci judul="Tambah transaksi" kelas="" pemicu={<><Ikon nama="tambah" />Catat</>}><IsianTransaksi {...r} /></Laci></nav>;
