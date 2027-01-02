import Link from "next/link";
import { Suspense } from "react";
import { Batang, BatangSebaran, DaftarTransaksi } from "@/components/daftar";
import { DonatKategori, GrafikGaris, type TitikHari } from "@/components/grafik";
import { Ikon } from "@/components/ikon";
import { KerangkaIsiRingkasan } from "@/components/kerangka";
import { TandaMuat } from "@/components/muat";
import { ambilSemua, db, semuaDompet, semuaKategori } from "@/lib/db";
import { cariTransaksi, perubahan, totalKategori, totalPeriode } from "@/lib/laporan";
import { wajibMasuk } from "@/lib/masuk";
import { pilihSaldo, saldoPada, tulisDasar } from "@/lib/saldo-lampau";
import { rupiah } from "@/lib/uang";
import { sebaranDompet, warnaKategori } from "@/lib/warna";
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
  const berjalan = ym === kini.slice(0, 7);
  return <>
    <div className="kepala"><h1>{salam()}</h1>
      <div className="baris bulan">
        <Link className="bulat" href={`/?bulan=${geserBulan(ym, -1)}`} aria-label={`Buka ${tulisBulan(geserBulan(ym, -1))}`}><Ikon nama="kiri" /><TandaMuat /></Link><strong>{tulisBulan(ym)}</strong>
        {berjalan ? <span className="bulat mati" aria-hidden><Ikon nama="kanan" /></span> : <Link className="bulat" href={`/?bulan=${geserBulan(ym, 1)}`} aria-label={`Buka ${tulisBulan(geserBulan(ym, 1))}`}><Ikon nama="kanan" /><TandaMuat /></Link>}
        <a className="tombol sekunder" href="/api/ekspor" aria-label="Unduh Excel" title="Unduh Excel"><Ikon nama="unduh" /><span>Excel</span></a>
      </div></div>
    <Suspense key={ym} fallback={<KerangkaIsiRingkasan />}><Isi ym={ym} kini={kini} /></Suspense>
  </>;
}

/** Arus satu bulan: dua batang dengan skala yang sama, supaya mana yang lebih besar langsung terlihat. */
function Arus({ masuk, keluar, bulan, beda }: { masuk: number; keluar: number; bulan: string; beda: string }) {
  const maks = Math.max(masuk, keluar, 1), selisih = masuk - keluar;
  return <div className="arus"><h2>Arus uang {bulan}</h2>
    {([["Masuk", masuk, "masuk-b"], ["Keluar", keluar, "keluar-b"]] as const).map(([n, v, k]) => <div key={n}><div className="apit"><span>{n}</span><strong>{rupiah(v)}</strong></div><div className="alur"><i className={k} style={{ width: `${(v / maks) * 100}%` }} /></div></div>)}
    <p>{!masuk && !keluar ? "Belum ada yang tercatat bulan ini." : selisih === 0 ? "Yang masuk dan keluar sama besar." : <>Bulan ini yang {selisih > 0 ? "masuk" : "keluar"} lebih banyak <strong>{rupiah(Math.abs(selisih))}</strong>.</>}{beda && ` Pengeluaran ${beda}.`}</p></div>;
}

async function Isi({ ym, kini }: { ym: string; kini: string }) {
  const { dari, sampai } = rentangBulan(ym);
  const berjalan = ym === kini.slice(0, 7);
  const lalu = rentangBulan(geserBulan(ym, -1));
  // Bulan berjalan dibandingkan dengan rentang hari yang sama pada bulan lalu.
  const laluSampai = berjalan ? [`${lalu.dari.slice(0, 8)}${kini.slice(8)}`, lalu.sampai].sort()[0] : lalu.sampai;

  const [total, sebelum, perKategori, harian, dompet, kategori, terakhir, lampau] = await Promise.all([
    totalPeriode(dari, sampai), totalPeriode(lalu.dari, laluSampai), totalKategori(dari, sampai),
    ambilSemua<{ occurred_on: string; kind: string; amount: number }>((a, b) => db().from("transactions").select("occurred_on,kind,amount").neq("kind", "transfer").gte("occurred_on", dari).lte("occurred_on", sampai).order("id").range(a, b)),
    semuaDompet(), semuaKategori(), cariTransaksi(dari, sampai, {}), berjalan ? null : saldoPada([sampai]),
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
  // Bulan yang sudah lewat menampilkan uang pada akhir bulan itu, bukan uang sekarang.
  const akhir = lampau && pilihSaldo(dompet, lampau.peta.get(sampai)!);
  const sebaran = akhir ? sebaranDompet(dompet, akhir.semua) : sebaranDompet(dompet);
  const beda = perubahan(total.expense, sebelum.expense);

  const uang = sebaran.reduce((a, d) => a + d.balance, 0);
  const berisi = sebaran.filter((d) => d.balance !== 0);

  return <>
    <section className="kini">
      <div><h2>{akhir ? `Uang saya pada akhir ${tulisBulan(ym)}` : "Uang saya saat ini"}</h2><p className="nominal">{akhir?.kosong ? "Belum ada catatan" : rupiah(uang)}</p>
        <BatangSebaran data={sebaran} />
        {berisi.length ? <ul className="isi-dompet">{berisi.map((d) => <li key={d.id}><Link href={`/transaksi?bulan=${ym}&dompet=${d.id}`}><span className="kunci" style={{ "--w": d.warna } as React.CSSProperties}>{d.name}</span><strong className={d.balance < 0 ? "lewat" : undefined}>{rupiah(d.balance)}</strong></Link></li>)}</ul>
          : !akhir && <p>Isi saldo tiap dompet supaya jumlahnya sesuai keadaan sekarang.</p>}
        <p className="ket">{akhir ? (akhir.kosong ? "Saldo hanya diketahui sejak catatan pertama kamu." : tulisDasar(akhir.berisi, sampai)) : "Jumlah isi semua dompet, termasuk uang yang sudah kamu punya sebelum mulai mencatat."} <Link href={akhir ? `/dompet?tanggal=${sampai}` : "/dompet"}>{akhir ? "Lihat rincian saldo" : "Kelola dompet"}</Link></p></div>
      <Arus masuk={total.income} keluar={total.expense} bulan={tulisBulan(ym)} beda={beda} />
    </section>
    <div className="dua">
      <div className="tumpuk">
      <section className="panel">
        <div className="apit"><h2>Pemasukan dan pengeluaran</h2></div>
        <p className="pudar kecil">Jumlah yang terkumpul sejak tanggal 1.</p>
        <GrafikGaris data={titik} jumlahHari={jumlahHari} />
        <div className="legenda kecil" style={{ marginTop: ".75rem" }}><span className="kunci" style={{ "--w": "var(--s1)" } as React.CSSProperties}>Pemasukan</span><span className="kunci" style={{ "--w": "var(--s2)" } as React.CSSProperties}>Pengeluaran</span></div>
      </section>
      <section><div className="apit"><h2>Transaksi terakhir</h2><Link href={`/transaksi?bulan=${ym}`}>Lihat semua</Link></div>
        {terakhir.length ? <DaftarTransaksi data={terakhir.filter((t) => t.category !== "Bunga tabungan").slice(0, 7)} tautan={(id) => `/transaksi?bulan=${ym}&id=${id}`} /> : <p className="pudar" style={{ marginTop: ".5rem" }}>Belum ada transaksi bulan ini.</p>}</section>
      </div>
      <div className="tumpuk">
      <section><h2>Pengeluaran per kategori</h2>
        {keluar.length ? <DonatKategori data={keluar} bulan={ym} />
          : <p className="pudar" style={{ marginTop: ".5rem" }}>Belum ada pengeluaran bulan ini. Kirim foto struk ke bot, atau tekan tombol Pengeluaran.</p>}</section>
        <section><div className="apit" style={{ marginBottom: ".75rem" }}><h2>Anggaran</h2><Link href="/kategori">Atur</Link></div>
          {anggaran.length ? anggaran.map((k) => <div key={k.id} style={{ marginBottom: "1rem" }}><div className="apit"><span>{k.name}</span><span>{rupiah(perKategori.find((p) => p.category_id === k.id)?.total ?? 0)}</span></div><Batang total={perKategori.find((p) => p.category_id === k.id)?.total ?? 0} batas={k.monthly_limit!} /></div>) : <p className="pudar">Belum ada anggaran. Pilih Atur untuk memberi batas pada satu kategori.</p>}</section>
      </div>
    </div>
  </>;
}
