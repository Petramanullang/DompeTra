import Link from "next/link";
import { DaftarTransaksi, TANDA_JENIS, WARNA_JENIS } from "@/components/daftar";
import { IsianItem, IsianTransaksi, Laci, type BarisItem } from "@/components/klien";
import { Ikon } from "@/components/ikon";
import { Saringan } from "@/components/saringan";
import { TandaMuat } from "@/components/muat";
import { ambil, db, semuaDompet, semuaKategori } from "@/lib/db";
import { cariTransaksi } from "@/lib/laporan";
import { wajibMasuk } from "@/lib/masuk";
import type { Transaksi } from "@/lib/tipe";
import { sudahTermasuk } from "@/lib/saldo";
import { angka, rupiah } from "@/lib/uang";
import { sebaranDompet, warnaKategori } from "@/lib/warna";
import { bulanSah, geserBulan, hariIni, rentangBulan, tulisBulan, tulisHari } from "@/lib/waktu";

export const metadata = { title: "Transaksi" };
const JENIS = { expense: "Pengeluaran", income: "Pemasukan", transfer: "Pindah dana" } as const;
const SUMBER: Record<string, string> = { photo: "Foto di Telegram", text: "Teks di Telegram", web: "Website", bunga: "Otomatis" };

export default async function Halaman({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await wajibMasuk();
  const mentah = await searchParams;
  const s = Object.fromEntries(["bulan", "jenis", "kategori", "dompet", "cari", "id"].flatMap((k) => (typeof mentah[k] === "string" && mentah[k] ? [[k, mentah[k] as string]] : []))) as Record<string, string | undefined>;
  const kini = hariIni();
  const ym = bulanSah(s.bulan) ? s.bulan : kini.slice(0, 7);
  const nomor = (v?: string) => (v && /^\d{1,15}$/.test(v) ? Number(v) : null);
  const jenis = s.jenis && s.jenis in JENIS ? s.jenis : "";
  const cari = s.cari?.trim().slice(0, 60) ?? "";
  const id = nomor(s.id);
  const { dari, sampai } = rentangBulan(ym);
  const [dompet, kategori, data, t, item] = await Promise.all([
    semuaDompet(), semuaKategori(),
    cariTransaksi(dari, sampai, { kind: jenis || null, category: nomor(s.kategori), account: nomor(s.dompet), keyword: cari || null }),
    id ? ambil<Transaksi | null>(db().from("transactions").select("*").eq("id", id).maybeSingle()) : null,
    id ? ambil<BarisItem[]>(db().from("receipt_items").select("id,name,qty,line_total").eq("transaction_id", id).order("id")) : [],
  ]);
  const jumlah = (k: string) => data.filter((x) => x.kind === k).reduce((a, x) => a + x.amount, 0);
  const alamat = (pilih?: number) => {
    const q = new URLSearchParams({ bulan: ym });
    for (const [k, v] of [["jenis", jenis], ["kategori", s.kategori], ["dompet", s.dompet], ["cari", cari]] as const) if (v) q.set(k, v);
    if (pilih) q.set("id", String(pilih));
    return `/transaksi?${q}`;
  };
  const nd = (x: number | null) => dompet.find((d) => d.id === x)?.name ?? "";
  const asal = dompet.find((d) => d.id === t?.account_id);
  const termasuk = Boolean(t && asal && sudahTermasuk(asal, t.occurred_on, t.before_balance, t.created_at));
  const r = t?.receipt;
  const rujukan = { dompet, kategori, hariIni: kini };
  // Bunga harian diringkas satu baris supaya tidak menutupi transaksi lain.
  const kBunga = kategori.find((k) => k.name === "Bunga tabungan");
  const bunga = data.filter((x) => kBunga && x.category === kBunga.name);
  const ringkasBunga = bunga.length > 0 && !s.kategori && !cari && bunga.length < data.length && !bunga.some((x) => x.id === id);
  const warna = warnaKategori(kategori);
  const bulan = Array.from({ length: 24 }, (_, i) => geserBulan(kini.slice(0, 7), -i)).map((b) => ({ nilai: b, teks: tulisBulan(b) }));
  if (!bulan.some((b) => b.nilai === ym)) bulan.push({ nilai: ym, teks: tulisBulan(ym) });

  return <>
    <div className="kepala"><h1>Transaksi</h1><Laci judul="Tambah transaksi" kelas="lebar" pemicu={<><Ikon nama="tambah" />Tambah transaksi</>}><IsianTransaksi {...rujukan} /></Laci></div>
    <div className={`induk ${t ? "ada" : ""}`}>
      <div className="kiri">
        <Saringan nilai={{ bulan: ym, jenis, kategori: s.kategori ?? "", dompet: s.dompet ?? "", cari }} bulan={bulan}
          kategori={kategori.map((k) => ({ nilai: String(k.id), teks: k.name, warna: k.kind === "expense" ? warna(k.id) : undefined, ket: k.kind === "income" ? "Pemasukan" : undefined }))}
          dompet={sebaranDompet(dompet).map((d) => ({ nilai: String(d.id), teks: d.name, warna: d.warna }))} />
        {data.length ? <><p>{data.length} catatan. Keluar <strong className="lewat">{rupiah(jumlah("expense"))}</strong>, masuk <strong className="masuk">{rupiah(jumlah("income"))}</strong>{jumlah("transfer") > 0 && <>, pindah dana <strong className="pindah">{rupiah(jumlah("transfer"))}</strong></>}.</p>{ringkasBunga && <p className="pudar kecil" style={{ marginTop: ".35rem" }}>Termasuk bunga tabungan {rupiah(bunga.reduce((a, x) => a + x.amount, 0))} dari {bunga.length} hari. <Link href={`/transaksi?bulan=${ym}&kategori=${kBunga!.id}`}>Lihat bunga per hari</Link></p>}<DaftarTransaksi data={ringkasBunga ? data.filter((x) => !bunga.includes(x)) : data} tautan={alamat} terpilih={id} /></>
          : <p className="pudar">Tidak ada transaksi yang cocok. Ubah saringan di atas, atau tambahkan transaksi baru.</p>}
      </div>
      {t ? <section className="rinci" aria-label="Rincian transaksi">
        <Link className="tombol sekunder kembali" href={alamat()}><Ikon nama="kiri" />Kembali<TandaMuat /></Link>
        <h2>{t.merchant ?? t.note ?? (t.kind === "transfer" ? "Pindah dana" : "Transaksi")}</h2><p className={`besar ${WARNA_JENIS[t.kind]}`}>{TANDA_JENIS[t.kind]}{rupiah(t.amount)}</p>
        <dl>{([["Jenis", JENIS[t.kind]], ["Tanggal", `${tulisHari(t.occurred_on)} ${t.occurred_on.slice(0, 4)}`], ["Dompet", t.kind === "transfer" ? `${nd(t.account_id)} ke ${nd(t.to_account_id)}` : nd(t.account_id)],
          ["Kategori", t.kind === "transfer" ? "" : (kategori.find((k) => k.id === t.category_id)?.name ?? "Tanpa kategori")], ["Catatan", t.merchant ? t.note : ""], ["Dicatat lewat", SUMBER[t.source] ?? t.source], ["Saldo", termasuk ? "Tidak berubah, terjadi sebelum saldo diatur" : ""]] as const)
          .filter(([, v]) => v).map(([n, v]) => <div className="apit" key={n}><dt className="pudar">{n}</dt><dd style={{ whiteSpace: "normal", textAlign: "right" }}>{v}</dd></div>)}</dl>
        {item.length > 0 && <><div className="sekat" />{item.map((i) => <div className="apit" key={i.id}><span>{i.name}{Number(i.qty) !== 1 && <span className="pudar"> x{String(i.qty).replace(".", ",")}</span>}</span><span>{angka(i.line_total)}</span></div>)}</>}
        {r && ([["Diskon", -r.discount], ["Pajak", r.tax], ["Layanan", r.service], ["Lain-lain", r.other]] as const).filter(([, v]) => v).map(([n, v]) => <div className="apit pudar" key={n}><span>{n}</span><span>{angka(v)}</span></div>)}
        {r?.total ? <><div className="sekat" /><div className="apit"><strong>Total struk</strong><strong>{rupiah(r.total)}</strong></div>{r.total !== t.amount && <div className="apit"><span>Tercatat untuk saya</span><strong>{rupiah(t.amount)}</strong></div>}
          {r.bisaDicek && r.selisih !== 0 && <p className="lewat kecil">Jumlah item berbeda {rupiah(Math.abs(r.selisih))} dari total struk.</p>}</> : null}
        <div className="baris"><Laci judul="Ubah transaksi" kelas="utama" pemicu="Ubah atau hapus"><IsianTransaksi t={t} {...rujukan} /></Laci>
          {t.kind !== "transfer" && <Laci judul="Item struk" pemicu={item.length ? "Ubah item" : "Tambah item"}><IsianItem transaksi={t.id} item={item} /></Laci>}
          {t.file_id && <a className="tombol sekunder" href={`/api/foto/${t.id}`} target="_blank" rel="noreferrer">Lihat foto</a>}</div>
      </section> : <aside className="rinci"><h2>Belum ada yang dipilih</h2><p className="pudar" style={{ marginTop: ".4rem" }}>{id ? "Transaksi itu sudah tidak ada." : "Pilih satu transaksi untuk melihat item struknya, mengubah, atau menghapusnya."}</p></aside>}
    </div>
  </>;
}
