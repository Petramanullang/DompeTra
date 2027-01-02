import { ambilSemua, db, semuaDompet } from "./db.ts";
import type { Dompet } from "./tipe.ts";
import { tulisTanggal } from "./waktu.ts";

export type Dasar = "maju" | "mundur" | "catatan" | "kosong";
interface Baris { day: string; account_id: number; balance: number | null; basis: Dasar; anchor_on: string | null }
export type SaldoDompet = Dompet & { saldo: number; dasar: Dasar; jangkar: string | null };

/** Saldo semua dompet pada akhir tiap tanggal yang diminta. */
export async function saldoPada(tanggal: string[]): Promise<{ dompet: Dompet[]; peta: Map<string, Baris[]> }> {
  const [dompet, baris] = await Promise.all([semuaDompet(), ambilSemua<Baris>((a, b) => db().rpc("balances_at", { p_dates: tanggal }).range(a, b))]);
  const peta = new Map<string, Baris[]>(tanggal.map((t) => [t, []]));
  for (const b of baris) peta.get(b.day)?.push(b);
  return { dompet, peta };
}

/** Dompet yang kini diarsipkan tetap dihitung bila pada tanggal itu masih berisi. */
export function pilihSaldo(dompet: Dompet[], baris: Baris[]) {
  const semua: SaldoDompet[] = dompet.flatMap((d) => {
    const b = baris.find((x) => x.account_id === d.id);
    return b && b.balance !== null && (!d.archived || d.balance_set_at || b.balance !== 0) ? [{ ...d, saldo: b.balance, dasar: b.basis, jangkar: b.anchor_on }] : [];
  });
  return { semua, berisi: semua.filter((x) => x.saldo !== 0), total: semua.reduce((a, x) => a + x.saldo, 0), kosong: !baris.length || baris.every((b) => b.basis === "kosong") };
}

/** Menjelaskan dari mana angkanya, supaya perkiraan tidak dikira angka pasti. */
export function tulisDasar(s: SaldoDompet[], tanggal: string): string {
  const nama = (x: SaldoDompet[]) => x.map((y) => y.name).join(", ");
  const maju = s.filter((x) => x.dasar === "maju"), mundur = s.filter((x) => x.dasar === "mundur"), catatan = s.filter((x) => x.dasar === "catatan");
  const k: string[] = [];
  const jangkar = [...new Set(maju.map((x) => x.jangkar))];
  if (maju.length) k.push(jangkar.length === 1 ? `Dihitung dari saldo yang kamu atur ${tulisTanggal(jangkar[0]!)}${jangkar[0] === tanggal ? "" : ", ditambah dan dikurangi transaksi sesudahnya"}.` : "Dihitung dari saldo terakhir yang kamu atur sebelum tanggal ini, ditambah dan dikurangi transaksi sesudahnya.");
  if (mundur.length) k.push(`Perkiraan untuk ${nama(mundur)}: dihitung mundur dari saldo ${tulisTanggal(mundur[0].jangkar!)}. Tepat hanya kalau semua transaksi di antaranya tercatat.`);
  if (catatan.length) k.push(`Saldo ${nama(catatan)} belum pernah diatur, jadi hanya jumlah transaksi yang tercatat.`);
  return k.join(" ");
}
