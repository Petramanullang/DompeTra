"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { rupiah, rupiahRingkas } from "@/lib/uang";
import { tulisHari } from "@/lib/waktu";

export interface TitikHari { day: string; masuk: number; keluar: number; totalMasuk: number; totalKeluar: number }
const batasAtas = (n: number) => { const p = 10 ** Math.floor(Math.log10(n)); return ([1, 2, 3, 4, 5, 6, 8, 10].find((k) => k * p >= n) ?? 10) * p; };

/** Dua garis berjenjang: jumlah yang sudah masuk dan keluar sejak awal bulan. */
export function GrafikGaris({ data, jumlahHari }: { data: TitikHari[]; jumlahHari: number }) {
  const [aktif, setAktif] = useState<number | null>(null);
  const wadah = useRef<HTMLDivElement>(null);
  const [L, setL] = useState(640);
  // Digambar menurut lebar sebenarnya, jadi tulisan dan garis tetap tajam di layar mana pun.
  useEffect(() => { const w = wadah.current; if (!w) return; const o = new ResizeObserver(([e]) => setL(Math.max(240, Math.round(e.contentRect.width)))); o.observe(w); return () => o.disconnect(); }, []);
  const T = L < 460 ? 210 : 260, kiri = L < 460 ? 46 : 58, bawah = 26, atas = 10;
  const maks = batasAtas(Math.max(1000, ...data.map((d) => Math.max(d.totalMasuk, d.totalKeluar))));
  const x = (i: number) => kiri + (i / Math.max(1, jumlahHari - 1)) * (L - kiri - 8);
  const y = (v: number) => atas + (1 - v / maks) * (T - atas - bawah);
  const jalur = (k: "totalMasuk" | "totalKeluar") => data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join("");
  const pilih = (px: number, lebar: number) => setAktif(Math.max(0, Math.min(data.length - 1, Math.round((((px / lebar) * L - kiri) / (L - kiri - 8)) * (jumlahHari - 1)))));
  const a = aktif === null ? null : data[aktif];
  const persen = aktif === null ? 0 : (x(aktif) / L) * 100;
  if (!data.length) return <p className="pudar">Belum ada data.</p>;
  return (
    <div className="garis" ref={wadah}>
      <svg viewBox={`0 0 ${L} ${T}`} tabIndex={0} role="img" aria-label={`Terkumpul sampai ${tulisHari(data.at(-1)!.day)}: pemasukan ${rupiah(data.at(-1)!.totalMasuk)}, pengeluaran ${rupiah(data.at(-1)!.totalKeluar)}. Gunakan panah kiri dan kanan untuk melihat per hari.`}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); pilih(e.clientX - r.left, r.width); }} onPointerLeave={() => setAktif(null)} onBlur={() => setAktif(null)}
        onKeyDown={(e) => { const g = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (g) { e.preventDefault(); setAktif((v) => Math.max(0, Math.min(data.length - 1, (v ?? data.length - 1) + g))); } }}>
        {[0, 0.5, 1].map((f) => <g key={f}><line x1={kiri} x2={L} y1={y(maks * f)} y2={y(maks * f)} stroke="var(--garis)" /><text x={kiri - 10} y={y(maks * f) + 4} textAnchor="end">{rupiahRingkas(maks * f)}</text></g>)}
        {Array.from({ length: jumlahHari }, (_, i) => i).filter((i) => i === 0 || (i + 1) % 5 === 0).map((i) => <text key={i} x={x(i)} y={T - 4} textAnchor="middle">{i + 1}</text>)}
        <path d={`${jalur("totalMasuk")}L${x(data.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill="var(--s1)" opacity=".1" />
        <path d={jalur("totalMasuk")} fill="none" stroke="var(--s1)" strokeWidth="2.500" strokeLinejoin="round" strokeLinecap="round" />
        <path d={jalur("totalKeluar")} fill="none" stroke="var(--s2)" strokeWidth="2.500" strokeLinejoin="round" strokeLinecap="round" />
        {aktif !== null && a && <><line x1={x(aktif)} x2={x(aktif)} y1={atas} y2={y(0)} stroke="var(--pudar)" />{([["totalMasuk", 1], ["totalKeluar", 2]] as const).map(([k, s]) => <circle key={k} cx={x(aktif)} cy={y(a[k])} r="5" fill={`var(--s${s})`} stroke="var(--panel)" strokeWidth="2" />)}</>}
      </svg>
      {a && <div className="balon" style={{ top: 0, left: `${persen}%`, transform: `translateX(${persen > 55 ? "calc(-100% - 12px)" : "12px"})` }}>
        <strong>{tulisHari(a.day)}</strong><br />Masuk {rupiah(a.totalMasuk)}{a.masuk > 0 && ` (+${rupiah(a.masuk)})`}<br />Keluar {rupiah(a.totalKeluar)}{a.keluar > 0 && ` (+${rupiah(a.keluar)})`}</div>}
    </div>
  );
}

export function DonatKategori({ data, bulan }: { data: { id: number | null; name: string; total: number; warna: string }[]; bulan: string }) {
  const [aktif, setAktif] = useState<number | null>(null);
  const total = data.reduce((a, d) => a + d.total, 0);
  const titik = (sudut: number, r: number) => `${(100 + r * Math.sin(sudut)).toFixed(2)},${(100 - r * Math.cos(sudut)).toFixed(2)}`;
  let mulai = 0;
  const irisan = data.map((d) => { const s = mulai, e = (mulai += (d.total / total) * Math.PI * 2); return { ...d, s, e: Math.min(e, s + Math.PI * 1.9999) }; });
  const p = aktif === null ? null : data[aktif];
  const sorot = (i: number) => ({ onPointerEnter: () => setAktif(i), onPointerLeave: () => setAktif(null) });
  return <div className="kategori-donat">
    <svg className="donat" viewBox="0 0 200 200" role="img" aria-label="Pembagian pengeluaran per kategori; angkanya ada di daftar di bawah">
      {irisan.map((d, i) => { const b = d.e - d.s > Math.PI ? 1 : 0; return (
        <path key={d.id ?? 0} fill={d.warna} stroke="var(--latar)" strokeWidth={data.length > 1 ? 3 : 0} data-redup={aktif !== null && aktif !== i ? "" : undefined} {...sorot(i)}
          d={`M${titik(d.s, 98)}A98,98 0 ${b} 1 ${titik(d.e, 98)}L${titik(d.e, 68)}A68,68 0 ${b} 0 ${titik(d.s, 68)}Z`} />); })}
      <text x="100" y="98" textAnchor="middle" fontSize="19" fontWeight="600">{rupiahRingkas(p?.total ?? total)}</text>
      <text x="100" y="117" textAnchor="middle" fontSize="10.500">{p ? `${p.name.slice(0, 18)}, ${Math.round((p.total / total) * 100)}%` : "Pengeluaran"}</text>
    </svg>
    <div className="daftar-kat">{data.map((k, i) => <Link key={k.id ?? 0} className="apit" data-redup={aktif !== null && aktif !== i ? "" : undefined} {...sorot(i)} href={`/transaksi?bulan=${bulan}${k.id ? `&kategori=${k.id}` : ""}`}>
      <span className="kunci" style={{ "--w": k.warna } as React.CSSProperties}>{k.name}</span><span>{rupiah(k.total)}</span></Link>)}</div>
  </div>;
}

/** Satu garis: jumlah uang pada akhir tiap hari. */
export function GrafikSaldo({ data }: { data: { day: string; total: number }[] }) {
  const wadah = useRef<HTMLDivElement>(null);
  const [L, setL] = useState(700);
  const [aktif, setAktif] = useState<number | null>(null);
  useEffect(() => { const w = wadah.current; if (!w) return; const o = new ResizeObserver(([e]) => setL(Math.max(240, Math.round(e.contentRect.width)))); o.observe(w); return () => o.disconnect(); }, []);
  const T = 200, kiri = L < 460 ? 46 : 58, bawah = 26, atas = 12, n = data.length;
  const maks = batasAtas(Math.max(1000, ...data.map((d) => d.total))), min = Math.min(0, ...data.map((d) => d.total));
  const x = (i: number) => kiri + (i / Math.max(1, n - 1)) * (L - kiri - 10);
  const y = (v: number) => atas + (1 - (v - min) / (maks - min)) * (T - atas - bawah);
  const garis = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.total).toFixed(1)}`).join("");
  const geser = (i: number) => setAktif(Math.max(0, Math.min(n - 1, i)));
  const a = aktif === null ? null : data[aktif];
  const tanda = [...new Set([0, Math.round((n - 1) / 2), n - 1])];
  return <div className="garis" ref={wadah}>
    <svg viewBox={`0 0 ${L} ${T}`} tabIndex={0} role="img" aria-label={`Jumlah uang dari ${tulisHari(data[0].day)}, ${rupiah(data[0].total)}, sampai ${tulisHari(data[n - 1].day)}, ${rupiah(data[n - 1].total)}. Gunakan panah kiri dan kanan untuk melihat per hari.`}
      onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); geser(Math.round((((e.clientX - r.left) / r.width) * L - kiri) / (L - kiri - 10) * (n - 1))); }} onPointerLeave={() => setAktif(null)} onBlur={() => setAktif(null)}
      onKeyDown={(e) => { const g = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (g) { e.preventDefault(); geser((aktif ?? n - 1) + g); } }}>
      {[0, maks / 2, maks].map((v) => <g key={v}><line x1={kiri} x2={L} y1={y(v)} y2={y(v)} stroke="var(--garis)" /><text x={kiri - 10} y={y(v) + 4} textAnchor="end">{rupiahRingkas(v)}</text></g>)}
      {tanda.map((i) => <text key={i} x={x(i)} y={T - 4} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>{tulisHari(data[i].day).replace(/^\S+ /, "")}</text>)}
      <path d={`${garis}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill="var(--s1)" opacity=".12" /><path d={garis} fill="none" stroke="var(--s1)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(aktif ?? n - 1)} cy={y((a ?? data[n - 1]).total)} r="5" fill="var(--s1)" stroke="var(--latar)" strokeWidth="2" />
    </svg>
    {a && <div className="balon" style={{ top: 0, left: `${(x(aktif!) / L) * 100}%`, transform: `translateX(${x(aktif!) > L / 2 ? "calc(-100% - 12px)" : "12px"})` }}><strong>{tulisHari(a.day)}</strong><br />{rupiah(a.total)}</div>}
  </div>;
}
