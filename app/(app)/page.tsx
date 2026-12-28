import Link from "next/link";
import { DaftarTransaksi } from "@/components/daftar";
import { GrafikHarian } from "@/components/klien";
import { ambil, db, semuaDompet, utangTerbuka } from "@/lib/db";
import { cariTransaksi, perubahan, totalKategori, totalPeriode } from "@/lib/laporan";
import { rupiah } from "@/lib/uang";
import { bulanSah, geserBulan, hariIni, rentangBulan, selisihHari, tambahHari, tulisBulan } from "@/lib/waktu";
import { wajibMasuk } from "@/lib/masuk";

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

  const [total, sebelum, kategori, harian, dompet, utang, terakhir] = await Promise.all([
    totalPeriode(dari, sampai), totalPeriode(lalu.dari, laluSampai), totalKategori(dari, sampai),
    ambil<{ day: string; total: number }[]>(db().rpc("daily_expense", { p_from: dari, p_to: sampai })),
    semuaDompet(), utangTerbuka(), cariTransaksi(dari, sampai, {}),
  ]);
  const perHari = new Map(harian.map((h) => [h.day, h.total]));
  const hari = Array.from({ length: selisihHari(dari, sampai) + 1 }, (_, i) => ({ day: tambahHari(dari, i), total: perHari.get(tambahHari(dari, i)) ?? 0 }));
  const keluar = kategori.filter((k) => k.kind === "expense");
  const beda = perubahan(total.expense, sebelum.expense);
  const aktif = dompet.filter((d) => !d.archived);
  const jumlahUtang = (a: string) => utang.filter((u) => u.direction === a).reduce((s, u) => s + u.remaining, 0);
  const sisa = total.income - total.expense;

  return <>
    <div className="kepala">
      <h1>{tulisBulan(ym)}</h1>
      <div className="baris">
        <Link className="tombol sekunder" href={`/?bulan=${geserBulan(ym, -1)}`}>{tulisBulan(geserBulan(ym, -1))}</Link>
        {!berjalan && <Link className="tombol sekunder" href={`/?bulan=${geserBulan(ym, 1)}`}>{tulisBulan(geserBulan(ym, 1))}</Link>}
        <a className="tombol sekunder" href="/api/ekspor">Unduh Excel</a>
      </div>
    </div>
    <div className="beranda">
      <section className="struk" aria-label="Struk bulan ini">
        <header><h2>Struk {tulisBulan(ym)}</h2><p className="pudar kecil">{total.tx_count} transaksi tercatat</p></header>
        <div className="sekat" />
        {keluar.length ? <ul>{keluar.map((k) => {
          const persen = k.monthly_limit ? (k.total / k.monthly_limit) * 100 : 0;
          return <li key={k.category_id ?? 0}>
            <Link className="pasang" href={`/transaksi?bulan=${ym}${k.category_id ? `&kategori=${k.category_id}` : ""}`}><span>{k.name}</span><span>{rupiah(k.total)}</span></Link>
            {k.monthly_limit ? <><div className={`pakai ${persen >= 100 ? "penuh" : ""}`}><i style={{ width: `${Math.min(persen, 100)}%` }} /></div>
              <p className={`kecil ${persen >= 100 ? "lewat" : "pudar"}`}>{persen > 100 ? `Lewat ${rupiah(k.total - k.monthly_limit)} dari anggaran` : `${Math.round(persen)}% dari anggaran ${rupiah(k.monthly_limit)}`}</p></> : null}
          </li>;
        })}</ul> : <p>Belum ada pengeluaran. Kirim foto struk ke bot, atau <Link href="/transaksi/baru">catat di sini</Link>.</p>}
        <div className="sekat" />
        <dl>
          <div className="pasang total"><dt>Total</dt><dd>{rupiah(total.expense)}</dd></div>
          {beda && <p className="pudar kecil">Pengeluaran {beda}</p>}
          <div className="sekat" />
          <div className="pasang"><dt>Pemasukan</dt><dd>{rupiah(total.income)}</dd></div>
          <div className="pasang"><dt>{sisa >= 0 ? "Sisa" : "Kurang"}</dt><dd className={sisa < 0 ? "lewat" : undefined}><strong>{rupiah(Math.abs(sisa))}</strong></dd></div>
        </dl>
      </section>
      <div className="isi">
        <section><h2>Pengeluaran per hari</h2><GrafikHarian data={hari} /></section>
        <section>
          <h2>Uang saat ini: {rupiah(aktif.reduce((a, d) => a + d.balance, 0))}</h2>
          <div className="dompet">{aktif.map((d) => <Link key={d.id} href={`/transaksi?bulan=${ym}&dompet=${d.id}`} style={{ color: "inherit", textDecoration: "none" }}><span className="pudar kecil">{d.name}</span><strong className={d.balance < 0 ? "lewat" : ""}>{rupiah(d.balance)}</strong></Link>)}</div>
          {utang.length > 0 && <p className="kecil" style={{ marginTop: "1rem" }}><Link href="/utang">Piutang {rupiah(jumlahUtang("they_owe"))}, utang {rupiah(jumlahUtang("i_owe"))}</Link></p>}
        </section>
        <section>
          <div className="baris" style={{ justifyContent: "space-between" }}><h2>Transaksi terakhir</h2><Link href={`/transaksi?bulan=${ym}`}>Lihat semua</Link></div>
          {terakhir.length ? <DaftarTransaksi data={terakhir.slice(0, 8)} /> : <p className="pudar" style={{ marginTop: ".5rem" }}>Belum ada transaksi bulan ini.</p>}
        </section>
      </div>
    </div>
  </>;
}
