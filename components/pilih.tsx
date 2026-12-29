"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Ikon } from "./ikon";

export interface Opsi { nilai: string; teks: string; ket?: string; warna?: string }
interface Props { nama?: string; label: string; opsi: Opsi[]; awal?: string; nilai?: string; onUbah?: (nilai: string) => void; ringkas?: boolean }

/**
 * Pengganti <select>. Papan ketik: panah, Home, End, Enter, Escape, dan ketik huruf awal.
 * Daftarnya memakai popover supaya tampil di atas laci; di ponsel muncul sebagai lembar bawah.
 */
export function Pilih({ nama, label, opsi, awal, nilai, onUbah, ringkas }: Props) {
  const [dalam, setDalam] = useState(awal ?? opsi[0]?.nilai ?? "");
  const [buka, setBuka] = useState(false);
  const [sorot, setSorot] = useState(0);
  const tombol = useRef<HTMLButtonElement>(null), daftar = useRef<HTMLDivElement>(null);
  const ketik = useRef({ teks: "", waktu: 0 });
  const id = useId();
  const kini = nilai ?? dalam;
  const terpilih = opsi.find((o) => o.nilai === kini) ?? opsi[0];

  const bukaDaftar = () => { setSorot(Math.max(0, opsi.findIndex((o) => o.nilai === terpilih?.nilai))); setBuka(true); };
  const pilih = (o?: Opsi) => { if (o) { setDalam(o.nilai); if (o.nilai !== kini) onUbah?.(o.nilai); } setBuka(false); tombol.current?.focus(); };

  useLayoutEffect(() => {
    const d = daftar.current, t = tombol.current;
    if (!buka || !d || !t) return;
    d.showPopover();
    const letak = () => {
      if (matchMedia("(max-width: 760px)").matches) { d.removeAttribute("style"); return; }
      const r = t.getBoundingClientRect(), bawah = innerHeight - r.bottom - 14, atas = r.top - 14, keAtas = bawah < 240 && atas > bawah;
      const lebar = Math.max(r.width, 250);
      Object.assign(d.style, { width: `${lebar}px`, left: `${Math.max(8, Math.min(r.left, innerWidth - lebar - 8))}px`, maxHeight: `${Math.min(340, keAtas ? atas : bawah)}px`,
        top: keAtas ? "auto" : `${r.bottom + 6}px`, bottom: keAtas ? `${innerHeight - r.top + 6}px` : "auto" });
    };
    letak();
    const luar = (e: PointerEvent) => { if (!d.contains(e.target as Node) && !t.contains(e.target as Node)) setBuka(false); };
    const gulir = (e: Event) => { if (!d.contains(e.target as Node)) letak(); };
    document.addEventListener("pointerdown", luar, true);
    addEventListener("scroll", gulir, true); addEventListener("resize", letak);
    return () => { document.removeEventListener("pointerdown", luar, true); removeEventListener("scroll", gulir, true); removeEventListener("resize", letak); if (d.isConnected && d.matches(":popover-open")) d.hidePopover(); };
  }, [buka]);
  useEffect(() => { if (buka) daftar.current?.querySelector(`[data-i="${sorot}"]`)?.scrollIntoView({ block: "nearest" }); }, [buka, sorot]);

  const tekan = (e: React.KeyboardEvent) => {
    const geser = (n: number) => { e.preventDefault(); if (buka) setSorot(Math.max(0, Math.min(opsi.length - 1, n))); else bukaDaftar(); };
    if (e.key === "ArrowDown") geser(sorot + 1);
    else if (e.key === "ArrowUp") geser(sorot - 1);
    else if (e.key === "Home" && buka) geser(0);
    else if (e.key === "End" && buka) geser(opsi.length - 1);
    else if ((e.key === "Enter" || e.key === " ") && buka) { e.preventDefault(); pilih(opsi[sorot]); }
    else if (e.key === "Escape" && buka) { e.preventDefault(); e.stopPropagation(); setBuka(false); }
    else if (e.key === "Tab") setBuka(false);
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = ketik.current;
      k.teks = (Date.now() - k.waktu < 700 ? k.teks : "") + e.key.toLowerCase(); k.waktu = Date.now();
      const i = opsi.findIndex((o) => o.teks.toLowerCase().startsWith(k.teks));
      if (i >= 0) { if (!buka) setBuka(true); setSorot(i); }
    }
  };

  return (
    <div className={`pilih ${ringkas ? "ringkas" : ""}`}>
      {!ringkas && <span className="label" id={`${id}l`}>{label}</span>}
      {nama && <input type="hidden" name={nama} value={terpilih?.nilai ?? ""} />}
      <button ref={tombol} type="button" className="kotak" role="combobox" aria-haspopup="listbox" aria-expanded={buka} aria-controls={`${id}d`} aria-label={`${label}: ${terpilih?.teks ?? ""}`}
        aria-activedescendant={buka ? `${id}-${sorot}` : undefined} data-isi={ringkas && kini ? "" : undefined} onClick={() => (buka ? setBuka(false) : bukaDaftar())} onKeyDown={tekan}>
        {terpilih?.warna && <i className="titik" style={{ background: terpilih.warna }} />}<span>{ringkas && !kini ? label : terpilih?.teks}</span><Ikon nama="bawah" /></button>
      {buka && <div ref={daftar} popover="manual" id={`${id}d`} className="pilihan" role="listbox" aria-label={label}>
        <p className="judul-pilihan" aria-hidden>{label}</p>
        {opsi.map((o, i) => <div key={o.nilai} id={`${id}-${i}`} data-i={i} role="option" aria-selected={o.nilai === terpilih?.nilai} data-sorot={i === sorot ? "" : undefined}
          onPointerMove={() => setSorot(i)} onClick={() => pilih(o)}>
          {o.warna && <i className="titik" style={{ background: o.warna }} />}<span>{o.teks}{o.ket && <small>{o.ket}</small>}</span>{o.nilai === terpilih?.nilai && <Ikon nama="cek" />}</div>)}
      </div>}
    </div>
  );
}

/** Untuk dua atau tiga pilihan: semuanya terlihat, tanpa perlu membuka daftar. */
export function Segmen({ nama, label, opsi, awal, onUbah }: { nama: string; label: string; opsi: [string, string][]; awal?: string; onUbah?: (v: string) => void }) {
  return <fieldset className="segmen"><legend className="label">{label}</legend><div>{opsi.map(([v, teks], i) => (
    <label key={v}><input type="radio" name={nama} value={v} defaultChecked={awal ? awal === v : i === 0} onChange={() => onUbah?.(v)} /><span>{teks}</span></label>))}</div></fieldset>;
}
