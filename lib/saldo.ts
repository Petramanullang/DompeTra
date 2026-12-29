import { hariIni } from "./waktu.ts";

type Atur = { balance_set_at: string | null };
/** Tanggal (Jakarta) saat saldo dompet terakhir diatur ke angka nyata. */
export const hariAtur = (d: Atur) => (d.balance_set_at ? hariIni(new Date(d.balance_set_at)) : null);

/** Aturan yang sama dengan view account_balances: catatan ini tidak mengubah saldo. */
export function sudahTermasuk(d: Atur, tanggal: string, before = false, dicatat?: string): boolean {
  const atur = hariAtur(d);
  if (!atur || tanggal > atur) return false;
  return tanggal < atur || before || Boolean(dicatat && new Date(dicatat) <= new Date(d.balance_set_at!));
}
