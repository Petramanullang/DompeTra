import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env.ts";
import type { Dompet, Kategori, Utang } from "./tipe.ts";

let klien: SupabaseClient | undefined;
export function db(): SupabaseClient {
  return (klien ??= createClient(env("SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    // Next.js menyimpan hasil fetch; data keuangan harus selalu segar.
    global: { fetch: (url, opsi) => fetch(url, { ...opsi, cache: "no-store" }) },
  }));
}

export class GalatData extends Error {
  kode: string;
  constructor(pesan: string) { super(pesan); this.name = "GalatData"; this.kode = pesan; }
}

export async function ambil<T>(kueri: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await kueri;
  if (error) throw new GalatData(error.message);
  return data as T;
}

/** Supabase membatasi 1.000 baris per permintaan, jadi diambil per halaman. */
export async function ambilSemua<T>(
  buat: (dari: number, sampai: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const semua: T[] = [];
  for (let i = 0; ; i += 1000) {
    const bagian = await ambil<T[]>(buat(i, i + 999));
    semua.push(...bagian);
    if (bagian.length < 1000) return semua;
  }
}

export const semuaDompet = () => ambil<Dompet[]>(db().from("account_balances").select("*").order("sort").order("id"));
export const semuaKategori = () => ambil<Kategori[]>(db().from("categories").select("*").order("sort").order("id"));
export const utangTerbuka = () =>
  ambil<Utang[]>(db().from("debt_status").select("*").gt("remaining", 0).order("occurred_on").order("id"));

/** Mencatat bahwa sebuah pesan sudah dikirim. False bila sudah pernah. */
export async function klaimSekali(key: string): Promise<boolean> {
  const baru = await ambil<unknown[]>(db().from("sent_log").upsert({ key }, { onConflict: "key", ignoreDuplicates: true }).select());
  return baru.length > 0;
}
export const batalKlaim = (key: string) => ambil(db().from("sent_log").delete().eq("key", key));
