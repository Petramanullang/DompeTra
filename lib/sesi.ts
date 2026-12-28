import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ambil, db } from "./db.ts";
import { env } from "./env.ts";

export const KUKI = "dompetku_sesi";
export const UMUR_SESI = 30 * 86400;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const tanda = (s: string) => createHmac("sha256", env("SESSION_SECRET")).update(s).digest("base64url");

export function samaAman(a: string, b: string): boolean {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}
export function buatSesi(kini = Date.now()): string {
  const habis = String(Math.floor(kini / 1000) + UMUR_SESI);
  return `${habis}.${tanda(habis)}`;
}
export function sesiSah(nilai: string | undefined, kini = Date.now()): boolean {
  const [habis, ttd] = (nilai ?? "").split(".");
  return Boolean(habis && ttd && samaAman(ttd, tanda(habis)) && Number(habis) * 1000 > kini);
}
export async function buatTokenMasuk(): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  await ambil(db().from("login_tokens").insert({ hash: hash(token), expires_at: new Date(Date.now() + 600_000).toISOString() }));
  return token;
}
/** Token terhapus saat dipakai, jadi tidak bisa digunakan dua kali. */
export async function pakaiToken(token: string): Promise<boolean> {
  const b = await ambil<{ expires_at: string }[]>(db().from("login_tokens").delete().eq("hash", hash(token)).select());
  return b.length === 1 && +new Date(b[0].expires_at) > Date.now();
}
export const bearerSah = (req: Request) =>
  samaAman(req.headers.get("authorization") ?? "", `Bearer ${env("CRON_SECRET")}`);
