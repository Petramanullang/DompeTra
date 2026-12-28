import type { Dompet, Kategori } from "./tipe.ts";
/** Warna melekat pada kategori, bukan peringkatnya, supaya tidak berubah antarbulan. */
export function warnaKategori(kategori: Kategori[]) {
  const peta = new Map(kategori.filter((k) => k.kind === "expense").map((k, i) => [k.id, `var(--s${i < 7 ? i + 1 : 8})`]));
  return (id: number | null) => peta.get(id ?? 0) ?? "var(--s8)";
}

/** Letak uang: warna mengikuti urutan dompet, porsi dihitung dari saldo yang positif saja. */
export function sebaranDompet(dompet: Dompet[]) {
  const semua = [...dompet].sort((a, b) => a.sort - b.sort || a.id - b.id).map((d, i) => ({ ...d, warna: `var(--s${i < 7 ? i + 1 : 8})` }));
  const aktif = semua.filter((d) => !d.archived);
  const total = aktif.reduce((a, d) => a + Math.max(0, d.balance), 0);
  return aktif.map((d) => ({ ...d, porsi: total ? Math.max(0, d.balance) / total : 0 })).sort((a, b) => b.balance - a.balance);
}
export const tulisPorsi = (p: number) => (p === 0 ? "0%" : p < 0.01 ? "<1%" : `${Math.round(p * 100)}%`);
