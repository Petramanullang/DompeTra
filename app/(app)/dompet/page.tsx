import Link from "next/link";
import { BatangSebaran } from "@/components/daftar";
import { GrafikSaldo } from "@/components/grafik";
import { Ikon } from "@/components/ikon";
import { IsianDompet, IsianTransaksi, Laci } from "@/components/klien";
import { TandaMuat } from "@/components/muat";
import { PilihSaat } from "@/components/saat";
import { semuaKategori } from "@/lib/db";
import { wajibMasuk } from "@/lib/masuk";
import { pilihSaldo, saldoPada, tulisDasar } from "@/lib/saldo-lampau";
import { rupiah } from "@/lib/uang";
import { geserBulan, hariIni, rentangBulan, selisihHari, tambahHari, tanggalSah, tulisBulan, tulisTanggal } from "@/lib/waktu";
import { sebaranDompet, tulisPorsi } from "@/lib/warna";

export const metadata = { title: "Dompet" };

export default async function Halaman({ searchParams }: { searchParams: Promise<{ tanggal?: string }> }) {
  await wajibMasuk();
  const kini = hariIni();
  const { tanggal } = await searchParams;
  const saat = tanggalSah(tanggal) && tanggal < kini ? tanggal : kini;
  const lampau = saat < kini;
  const bulan = kini.slice(0, 7);
  const hari = Array.from({ length: 31 }, (_, i) => tambahHari(saat, i - 30));
  const akhirBulan = Array.from({ length: 12 }, (_, i) => rentangBulan(geserBulan(bulan, -i - 1)).sampai);
  const [kategori, { dompet, peta }] = await Promise.all([semuaKategori(), saldoPada([...new Set([...hari, ...akhirBulan, kini])])]);

  const s = pilihSaldo(dompet, peta.get(saat)!);
  const aktif = lampau ? sebaranDompet(dompet, s.semua) : sebaranDompet(dompet);
  const arsip = lampau ? [] : dompet.filter((d) => d.archived).map((d) => ({ ...d, warna: "var(--s8)", porsi: null }));
  const total = aktif.reduce((a, d) => a + d.balance, 0);
  const ringkas = (t: string) => ({ day: t, ...pilihSaldo(dompet, peta.get(t)!) });
  const garis = hari.map(ringkas).filter((x) => !x.kosong);
  const perBulan = akhirBulan.map(ringkas).filter((x) => !x.kosong);
  const sekarang = ringkas(kini).total;
  const baris = (d: (typeof aktif)[number] | (typeof arsip)[number]) => <><span><span className="kunci" style={{ "--w": d.warna } as React.CSSProperties}><strong>{d.name}</strong>{d.porsi !== null && <span className="pudar kecil">{tulisPorsi(d.porsi)}</span>}</span>
    {!lampau && <span className="pudar kecil" style={{ display: "block" }}>{d.aliases.length ? `Dikenali dari: ${d.aliases.join(", ")}` : "Belum ada nama lain"}{!d.balance_set_at && ". Saldo belum diatur"}{d.interest && `. Bunga otomatis ${String(d.interest.rate).replace(".", ",")}% per tahun`}</span>}</span>
    <span className={`uang ${d.balance < 0 ? "lewat" : ""}`}>{rupiah(d.balance)}</span></>;

  return <>
    <div className="kepala"><h1>Dompet</h1><div className="baris">
      {dompet.filter((d) => !d.archived).length > 1 && <Laci judul="Pindah dana" pemicu="Pindah dana"><IsianTransaksi dompet={dompet} kategori={kategori} hariIni={kini} awal="transfer" /></Laci>}
      <Laci judul="Tambah dompet" kelas="" pemicu={<><Ikon nama="tambah" />Tambah dompet</>}><IsianDompet /></Laci></div></div>
    <PilihSaat nilai={saat} kini={kini} pintasan={[{ teks: "Sekarang", tanggal: kini }, { teks: "Kemarin", tanggal: tambahHari(kini, -1) },
      { teks: `Akhir ${tulisBulan(geserBulan(bulan, -1))}`, tanggal: akhirBulan[0] }, ...(akhirBulan[0].endsWith("-12-31") ? [] : [{ teks: `Akhir ${Number(kini.slice(0, 4)) - 1}`, tanggal: `${Number(kini.slice(0, 4)) - 1}-12-31` }])]} />
    <div className="dua"><section>
      <dl className="angka" style={{ marginBottom: lampau ? 0 : undefined }}><div><dt className="pudar">{lampau ? `Uang saya pada akhir ${tulisTanggal(saat)}` : "Uang saya saat ini"}</dt><dd>{lampau && s.kosong ? "Belum ada catatan" : rupiah(total)}</dd></div></dl>
      {lampau && <p className="pudar kecil dasar">{s.kosong ? "Saldo hanya diketahui sejak catatan pertama kamu. Pilih tanggal yang lebih baru." : <>{tulisDasar(s.berisi, saat)}{s.total !== sekarang && ` Sekarang uang kamu ${sekarang > s.total ? "bertambah" : "berkurang"} ${rupiah(Math.abs(sekarang - s.total))} sejak saat itu.`}</>}</p>}
      {!(lampau && s.kosong) && <><BatangSebaran data={aktif} />
        <div className="daftar">{aktif.map((d) => lampau ? <Link key={d.id} className="satu" style={{ minHeight: "3.1rem" }} href={`/transaksi?bulan=${saat.slice(0, 7)}&dompet=${d.id}`}>{baris(d)}</Link>
          : <Laci key={d.id} judul={d.name} kelas="polos satu" pemicu={baris(d)}><IsianDompet d={d} /></Laci>)}</div></>}
      {arsip.length > 0 && <div style={{ marginTop: "2rem" }}><h2>Diarsipkan</h2><div className="daftar">{arsip.map((d) => <Laci key={d.id} judul={d.name} kelas="polos satu" pemicu={baris(d)}><IsianDompet d={d} /></Laci>)}</div></div>}
    </section>
    <div className="tumpuk">
      {garis.length > 1 && <section><h2>{selisihHari(garis[0].day, saat) + 1} hari sampai {tulisTanggal(saat)}</h2><GrafikSaldo data={garis.map(({ day, total }) => ({ day, total }))} /></section>}
      {perBulan.length > 0 && <section><h2>Uang pada akhir bulan</h2><div className="daftar" style={{ marginTop: ".6rem" }}>{perBulan.map((x, i) => {
        const beda = perBulan[i + 1] ? x.total - perBulan[i + 1].total : null;
        return <Link key={x.day} className="satu" href={`/dompet?tanggal=${x.day}`} scroll={false} aria-current={x.day === saat ? "true" : undefined}><span><strong>{tulisBulan(x.day.slice(0, 7))}</strong>{beda !== null && <span className="pudar kecil">{beda === 0 ? "Sama dengan bulan sebelumnya" : `${beda > 0 ? "Naik" : "Turun"} ${rupiah(Math.abs(beda))}`}</span>}</span><TandaMuat /><span className="uang">{rupiah(x.total)}</span></Link>;
      })}</div></section>}
    </div></div>
  </>;
}
