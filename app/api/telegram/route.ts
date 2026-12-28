import { after } from "next/server";
import { prosesUpdate } from "@/lib/bot";
import { ambil, db } from "@/lib/db";
import { env } from "@/lib/env";
import { samaAman } from "@/lib/sesi";
import type { Update } from "@/lib/telegram";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (!samaAman(req.headers.get("x-telegram-bot-api-secret-token") ?? "", env("TELEGRAM_WEBHOOK_SECRET"))) {
    return new Response("Ditolak", { status: 401 });
  }
  const u = (await req.json().catch(() => null)) as Update | null;
  if (typeof u?.update_id !== "number") return new Response("Format salah", { status: 400 });
  // Telegram mengirim ulang pesan yang lambat dijawab. Pesan yang sama hanya diproses sekali.
  const baru = await ambil<unknown[]>(
    db().from("telegram_updates").upsert({ update_id: u.update_id }, { onConflict: "update_id", ignoreDuplicates: true }).select());
  if (baru.length) after(() => prosesUpdate(u).catch((e) => console.error("Gagal membalas:", e instanceof Error ? e.message : e)));
  return new Response("ok");
}
