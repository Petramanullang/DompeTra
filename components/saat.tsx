"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

/** Memilih tanggal saldo: pintasan yang sering dipakai, atau tanggal bebas. */
export function PilihSaat({ nilai, kini, pintasan }: { nilai: string; kini: string; pintasan: { teks: string; tanggal: string }[] }) {
  const router = useRouter();
  const [muat, mulai] = useTransition();
  const [v, setV] = useState(nilai);
  useEffect(() => setV(nilai), [nilai]);
  const buka = (t: string) => { setV(t); mulai(() => router.replace(t === kini ? "/dompet" : `/dompet?tanggal=${t}`, { scroll: false })); };
  return <div className="saat" aria-busy={muat}>
    <div className="deret">{pintasan.map((p) => <button key={p.teks} type="button" className="cip" aria-pressed={v === p.tanggal} onClick={() => buka(p.tanggal)}>{p.teks}</button>)}</div>
    <label><span className="tersembunyi">Lihat saldo pada tanggal</span><input type="date" value={v} max={kini} required onChange={(e) => { const t = e.target.value; setV(t); if (/^20\d{2}-\d{2}-\d{2}$/.test(t) && t <= kini) buka(t); }} /></label>
  </div>;
}
