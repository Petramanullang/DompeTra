import Link from "next/link";
import { Batang, BatangSebaran, DaftarTransaksi } from "@/components/daftar";
import { Donat, GrafikGaris, type TitikHari } from "@/components/grafik";
import { Ikon } from "@/components/ikon";
import { ambilSemua, db, semuaDompet, semuaKategori } from "@/lib/db";
import { cariTransaksi, perubahan, totalKategori, totalPeriode } from "@/lib/laporan";
import { wajibMasuk } from "@/lib/masuk";
import { rupiah } from "@/lib/uang";
import { sebaranDompet, tulisPorsi, warnaKategori } from "@/lib/warna";
import { bulanSah, geserBulan, hariIni, rentangBulan, selisihHari, tambahHari, tulisBulan, ZONA } from "@/lib/waktu";

function salam() {
  const jam = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: ZONA }).format(new Date()));
  return `Selamat ${jam < 4 ? "malam" : jam < 11 ? "pagi" : jam < 15 ? "siang" : jam < 18 ? "sore" : "malam"}, Petra`;
}

export default async function Ringkasan({ searchParams }: { searchParams: Promise<{ bulan?: string }> }) {
  await wajibMasuk();
  const kini = hariIni();
  const { bulan } = await searchParams;
  const ym = bulanSah(bulan) && bulan <= kini.slice(0, 7) ? bulan : kini.slice(0, 7);
  const { dari, sampai } = rentangBulan(ym);
  const berjalan = ym === kini.slice(0, 7);
  const lalu = rentangBulan(geserBulan(ym, -1));
  // Bulan berjalan dibandingkan dengan rentang hari yang sama pada bulan lalu.
  const laluSampai = berjalan ? [`${lalu.dari.slice(0, 8)}${kini.slice(8)}`, lalu.sampai].sort()[0] : lalu.sampai;

  const [total, sebelum, perKategori, harian, dompet, kategori, terakhir] = await Promise.all([
    totalPeriode(dari, sampai), totalPeriode(lalu.dari, laluSampai), totalKategori(dari, sampai),
    ambilSemua<{ occurred_on: string; kind: string; amount: number }>((a, b) => db().from("transactions").select("occurred_on,kind,amount").neq("kind", "transfer").gte("occurred_on", dari).lte("occurred_on", sampai).order("id").range(a, b)),
    semuaDompet(), semuaKategori(), cariTransaksi(dari, sampai, {}),
  ]);
  const jumlahHari = selisihHari(dari, sampai) + 1;
  const titik: TitikHari[] = [];
  for (let i = 0; i < (berjalan ? Number(kini.slice(8)) : jumlahHari); i++) {
    const day = tambahHari(dari, i), h = harian.filter((t) => t.occurred_on === day);
    const masuk = h.filter((t) => t.kind === "income").reduce((a, t) => a + t.amount, 0), keluar = h.filter((t) => t.kind === "expense").reduce((a, t) => a + t.amount, 0);
    titik.push({ day, masuk, keluar, totalMasuk: (titik.at(-1)?.totalMasuk ?? 0) + masuk, totalKeluar: (titik.at(-1)?.totalKeluar ?? 0) + keluar });
  }
  const warna = warnaKategori(kategori);
  const keluar = perKategori.filter((k) => k.kind === "expense").map((k) => ({ id: k.category_id, name: k.name, total: k.total, warna: warna(k.category_id) }));
  const anggaran = kategori.filter((k) => k.monthly_limit);
  const sebaran = sebaranDompet(dompet);
  const sisa = total.income - total.expense;
  const beda = perubahan(total.expense, sebelum.expense);

  return <>
    <div className="kepala"><h1>{salam()}</h1>
      <div className="baris">
        <Link className="tombol sekunder" href={`/?bulan=${geserBulan(ym, -1)}`} aria-label="Bulan sebelumnya"><Ikon nama="kiri" /></Link><strong>{tulisBulan(ym)}</strong>
        {!berjalan && <Link className="tombol sekunder" href={`/?bulan=${geserBulan(ym, 1)}`} aria-label="Bulan berikutnya"><Ikon nama="kanan" /></Link>}
        <a className="tombol sekunder" href="/api/ekspor">Unduh Excel</a>
      </div></div>
    <dl className="angka">
      <div><dt className="pudar">Uang saat ini</dt><dd>{rupiah(sebaran.reduce((a, d) => a + d.balance, 0))}</dd></div>
      <div><dt className="pudar">Pemasukan</dt><dd>{rupiah(total.income)}</dd></div>
      <div><dt className="pudar">Pengeluaran</dt><dd>{rupiah(total.expense)}</dd></div>
      <div><dt className="pudar">{sisa >= 0 ? "Sisa" : "Kurang"}</dt><dd className={sisa < 0 ? "lewat" : undefined}>{rupiah(Math.abs(sisa))}</dd></div>
    </dl>
    <div className="dua">
      <div className="tumpuk">
      <section className="panel">
        <div className="apit"><h2>Pemasukan dan pengeluaran</h2></div>
        <p className="pudar kecil">Terkumpul sejak tanggal 1.{beda && ` Pengeluaran ${beda}.`}</p>
        <GrafikGaris data={titik} jumlahHari={jumlahHari} />
        <div className="legenda kecil" style={{ marginTop: ".75rem" }}><span className="kunci" style={{ "--w": "var(--s1)" } as React.CSSProperties}>Pemasukan</span><span className="kunci" style={{ "--w": "var(--s2)" } as React.CSSProperties}>Pengeluaran</span></div>
      </section>
      <section><div className="apit"><h2>Transaksi terakhir</h2><Link href={`/transaksi?bulan=${ym}`}>Lihat semua</Link></div>
        {terakhir.length ? <DaftarTransaksi data={terakhir.slice(0, 7)} tautan={(id) => `/transaksi?bulan=${ym}&id=${id}`} /> : <p className="pudar" style={{ marginTop: ".5rem" }}>Belum ada transaksi bulan ini.</p>}</section>
      </div>
      <div className="tumpuk">
      <section><h2>Pengeluaran per kategori</h2>
        {keluar.length ? <><Donat data={keluar} /><div className="daftar-kat">{keluar.map((k) => <Link key={k.id ?? 0} className="apit" href={`/transaksi?bulan=${ym}${k.id ? `&kategori=${k.id}` : ""}`}><span className="kunci" style={{ "--w": k.warna } as React.CSSProperties}>{k.name}</span><span>{rupiah(k.total)}</span></Link>)}</div></>
          : <p className="pudar" style={{ marginTop: ".5rem" }}>Belum ada pengeluaran bulan ini. Kirim foto struk ke bot, atau tekan tombol Pengeluaran.</p>}</section>
        <section><div className="apit" style={{ marginBottom: ".75rem" }}><h2>Anggaran</h2><Link href="/kategori">Atur</Link></div>
          {anggaran.length ? anggaran.map((k) => <div key={k.id} style={{ marginBottom: "1rem" }}><div className="apit"><span>{k.name}</span><span>{rupiah(perKategori.find((p) => p.category_id === k.id)?.total ?? 0)}</span></div><Batang total={perKategori.find((p) => p.category_id === k.id)?.total ?? 0} batas={k.monthly_limit!} /></div>) : <p className="pudar">Belum ada anggaran. Pilih Atur untuk memberi batas pada satu kategori.</p>}</section>
        <section><div className="apit"><h2>Letak uang</h2><Link href="/dompet">Kelola</Link></div><BatangSebaran data={sebaran} /><div className="daftar">{sebaran.map((d) => <Link key={d.id} className="satu" style={{ minHeight: "2.9rem" }} href={`/transaksi?bulan=${ym}&dompet=${d.id}`}><span className="kunci" style={{ "--w": d.warna } as React.CSSProperties}><strong>{d.name}</strong><span className="pudar kecil">{tulisPorsi(d.porsi)}</span></span><span className={`uang ${d.balance < 0 ? "lewat" : ""}`}>{rupiah(d.balance)}</span></Link>)}</div></section>
      </div>
    </div>
  </>;
}
