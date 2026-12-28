"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { rupiah, rupiahRingkas } from "@/lib/uang";
import { tulisHari } from "@/lib/waktu";
import type { Dompet, Kategori, Transaksi } from "@/lib/tipe";
import type { Balasan } from "@/app/(app)/aksi";

const HALAMAN = [["/", "Ringkasan"], ["/transaksi", "Transaksi"], ["/anggaran", "Anggaran"], ["/utang", "Utang"], ["/pengaturan", "Pengaturan"]] as const;
export function Navigasi() {
  const jalur = usePathname();
  return <nav aria-label="Halaman">{HALAMAN.map(([href, nama]) => (
    <Link key={href} href={href} aria-current={(href === "/" ? jalur === "/" : jalur.startsWith(href)) ? "page" : undefined}>{nama}</Link>
  ))}</nav>;
}

/** Memuat ulang data saat halaman terlihat, supaya catatan dari Telegram langsung muncul. */
export function Segarkan() {
  const router = useRouter();
  useEffect(() => {
    const segar = () => { if (document.visibilityState === "visible") router.refresh(); };
    const t = setInterval(segar, 15_000);
    document.addEventListener("visibilitychange", segar);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", segar); };
  }, [router]);
  return null;
}

type Aksi = (lama: Balasan, form: FormData) => Promise<Balasan>;
export function Formulir({ aksi, tombol, children, sekunder }: { aksi: Aksi; tombol: string; children: React.ReactNode; sekunder?: boolean }) {
  const [balasan, kirim, tunggu] = useActionState(aksi, null);
  return (
    <form action={kirim} className="formulir">
      {children}
      <button disabled={tunggu} className={sekunder ? "sekunder" : undefined}>{tombol}</button>
      <p role="status" className={`penuh pesan kecil ${balasan?.galat ? "lewat" : "masuk"}`} hidden={!balasan}>{balasan?.galat ?? balasan?.pesan}</p>
    </form>
  );
}

export function TombolHapus({ aksi, id, tanya, label = "Hapus" }: { aksi: Aksi; id: number; tanya: string; label?: string }) {
  const [balasan, kirim, tunggu] = useActionState(aksi, null);
  return (
    <form action={kirim} onSubmit={(e) => { if (!confirm(tanya)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <button className="hapus" disabled={tunggu}>{label}</button>
      {balasan?.galat && <p role="alert" className="lewat kecil">{balasan.galat}</p>}
    </form>
  );
}

export function IsianTransaksi({ t, dompet, kategori, hariIni }: { t?: Transaksi; dompet: Dompet[]; kategori: Kategori[]; hariIni: string }) {
  const [jenis, setJenis] = useState<Transaksi["kind"]>(t?.kind ?? "expense");
  const pilihan = dompet.filter((d) => !d.archived || d.id === t?.account_id || d.id === t?.to_account_id);
  return <>
    {t && <input type="hidden" name="id" value={t.id} />}
    <label>Jenis<select name="kind" value={jenis} onChange={(e) => setJenis(e.target.value as Transaksi["kind"])}>
      <option value="expense">Pengeluaran</option><option value="income">Pemasukan</option><option value="transfer">Pindah dana</option>
    </select></label>
    <label>Jumlah<input name="amount" required inputMode="text" placeholder="45.500 atau 45rb" defaultValue={t ? rupiah(t.amount) : ""} /></label>
    <label>Tanggal<input type="date" name="occurred_on" required max={hariIni} defaultValue={t?.occurred_on ?? hariIni} /></label>
    <label>{jenis === "transfer" ? "Dari dompet" : "Dompet"}<select name="account_id" defaultValue={t?.account_id}>{pilihan.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    {jenis === "transfer"
      ? <label>Ke dompet<select name="to_account_id" defaultValue={t?.to_account_id ?? pilihan[1]?.id}>{pilihan.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      : <label>Kategori<select key={jenis} name="category_id" defaultValue={t?.category_id ?? undefined}>{kategori.filter((k) => k.kind === jenis).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>}
    <label>Toko atau pihak<input name="merchant" maxLength={120} defaultValue={t?.merchant ?? ""} /></label>
    <label>Catatan<input name="note" maxLength={300} defaultValue={t?.note ?? ""} /></label>
  </>;
}

function batasAtas(n: number) {
  const pangkat = 10 ** Math.floor(Math.log10(n));
  return ([1, 2, 4, 5, 10].find((k) => k * pangkat >= n) ?? 10) * pangkat;
}
export function GrafikHarian({ data }: { data: { day: string; total: number }[] }) {
  const [aktif, setAktif] = useState<number | null>(null);
  const atas = batasAtas(Math.max(...data.map((d) => d.total), 1000));
  return (
    <div className="grafik" role="group" aria-label="Pengeluaran per hari">
      <div className="bidang">
        {[1, 0.5].map((f) => <div key={f} className="skala" style={{ bottom: `${f * 100}%` }}><span>{rupiahRingkas(atas * f)}</span></div>)}
        {data.map((d, i) => (
          <button type="button" key={d.day} className="hari" aria-label={`${tulisHari(d.day)}: ${rupiah(d.total)}`}
            onMouseEnter={() => setAktif(i)} onMouseLeave={() => setAktif(null)} onFocus={() => setAktif(i)} onBlur={() => setAktif(null)} onClick={() => setAktif(i)}>
            {d.total > 0 && <i style={{ height: `max(3px, ${(d.total / atas) * 100}%)` }} />}
            {aktif === i && <span className="keterangan">{tulisHari(d.day)}: {rupiah(d.total)}</span>}
          </button>
        ))}
      </div>
      <div className="sumbu" aria-hidden>{data.map((d, i) => <span key={d.day}>{i === 0 || (i + 1) % 5 === 0 ? i + 1 : ""}</span>)}</div>
    </div>
  );
}
