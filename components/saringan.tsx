"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Ikon } from "./ikon";
import { Pilih, type Opsi } from "./pilih";

export interface NilaiSaring { bulan: string; jenis: string; kategori: string; dompet: string; cari: string }
/** Saringan langsung diterapkan saat dipilih; pencarian menunggu ketikan berhenti sejenak. */
export function Saringan({ nilai, bulan, kategori, dompet }: { nilai: NilaiSaring; bulan: Opsi[]; kategori: Opsi[]; dompet: Opsi[] }) {
  const router = useRouter();
  const [muat, mulai] = useTransition();
  const [v, setV] = useState(nilai);
  const tunda = useRef<ReturnType<typeof setTimeout>>(undefined);
  const kunci = JSON.stringify(nilai);
  useEffect(() => setV(JSON.parse(kunci)), [kunci]);
  useEffect(() => () => clearTimeout(tunda.current), []);
  const terap = (baru: NilaiSaring) => {
    clearTimeout(tunda.current);
    const q = new URLSearchParams(Object.entries(baru).filter(([, x]) => x));
    mulai(() => router.replace(`/transaksi?${q}`, { scroll: false }));
  };
  const ubah = (k: keyof NilaiSaring) => (x: string) => { const baru = { ...v, [k]: x }; setV(baru); terap(baru); };
  const ada = v.jenis || v.kategori || v.dompet || v.cari;
  return <form className="saring" role="search" onSubmit={(e) => { e.preventDefault(); terap(v); }} aria-busy={muat}>
    <label className="cari"><span className="tersembunyi">Cari toko, catatan, atau item</span><Ikon nama="cari" /><input type="search" value={v.cari} placeholder="Cari toko, catatan, atau item" maxLength={60} enterKeyHint="search"
      onChange={(e) => { const baru = { ...v, cari: e.target.value }; setV(baru); clearTimeout(tunda.current); tunda.current = setTimeout(() => terap(baru), 400); }} /></label>
    <div className="deret">
      <Pilih ringkas label="Bulan" opsi={bulan} nilai={v.bulan} onUbah={ubah("bulan")} />
      <Pilih ringkas label="Semua jenis" opsi={[{ nilai: "", teks: "Semua jenis" }, { nilai: "expense", teks: "Pengeluaran" }, { nilai: "income", teks: "Pemasukan" }, { nilai: "transfer", teks: "Pindah dana" }]} nilai={v.jenis} onUbah={ubah("jenis")} />
      <Pilih ringkas label="Semua kategori" opsi={[{ nilai: "", teks: "Semua kategori" }, ...kategori]} nilai={v.kategori} onUbah={ubah("kategori")} />
      <Pilih ringkas label="Semua dompet" opsi={[{ nilai: "", teks: "Semua dompet" }, ...dompet]} nilai={v.dompet} onUbah={ubah("dompet")} />
      {ada && <button type="button" className="polos lepas" onClick={() => { const b = { bulan: v.bulan, jenis: "", kategori: "", dompet: "", cari: "" }; setV(b); terap(b); }}>Hapus saringan</button>}
    </div>
  </form>;
}
