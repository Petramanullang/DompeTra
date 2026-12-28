import { env } from "./env.ts";

const dasar = () => process.env.TELEGRAM_API_BASE ?? "https://api.telegram.org";
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface Tombol { text: string; callback_data: string }
export interface Pesan {
  message_id: number; text?: string; caption?: string;
  chat: { id: number; type: string }; from?: { id: number };
  photo?: { file_id: string; file_unique_id: string; file_size?: number }[];
  document?: { file_id: string; file_unique_id: string; mime_type?: string; file_size?: number };
}
export interface Update {
  update_id: number; message?: Pesan;
  callback_query?: { id: string; from: { id: number }; data?: string; message?: Pesan };
}

export async function panggil<T = unknown>(metode: string, isi: Record<string, unknown> | FormData): Promise<T> {
  const form = isi instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`${dasar()}/bot${env("TELEGRAM_BOT_TOKEN")}/${metode}`, {
      method: "POST",
      headers: form ? undefined : { "content-type": "application/json" },
      body: form ? isi : JSON.stringify(isi),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    // Pesan galat asli memuat URL beserta token, jadi tidak diteruskan.
    throw new Error(`Telegram ${metode}: tidak tersambung`);
  }
  const json = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
  if (!json.ok) throw new Error(`Telegram ${metode}: ${json.description}`);
  return json.result as T;
}

const opsi = (tombol?: Tombol[][]) => ({
  parse_mode: "HTML",
  link_preview_options: { is_disabled: true },
  reply_markup: { inline_keyboard: tombol ?? [] },
});

export const kirim = (chat_id: number, text: string, tombol?: Tombol[][]) =>
  panggil<Pesan>("sendMessage", { chat_id, text: text.slice(0, 4096), ...opsi(tombol) });

export async function ubahPesan(chat_id: number, message_id: number, text: string, tombol?: Tombol[][]) {
  try {
    await panggil("editMessageText", { chat_id, message_id, text: text.slice(0, 4096), ...opsi(tombol) });
  } catch (e) {
    if (!String(e).includes("message is not modified")) throw e;
  }
}
export const jawabTombol = (id: string, text?: string) =>
  panggil("answerCallbackQuery", { callback_query_id: id, text }).catch(() => {});

export async function kirimBerkas(chat_id: number, nama: string, isi: Uint8Array, caption: string) {
  const f = new FormData();
  f.set("chat_id", String(chat_id));
  f.set("caption", caption);
  f.set("document", new Blob([new Uint8Array(isi)]), nama);
  await panggil("sendDocument", f);
}

const TIPE: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", pdf: "application/pdf",
};
export async function unduh(fileId: string): Promise<{ isi: Buffer; mime: string }> {
  const { file_path } = await panggil<{ file_path: string }>("getFile", { file_id: fileId });
  let res: Response;
  try {
    res = await fetch(`${dasar()}/file/bot${env("TELEGRAM_BOT_TOKEN")}/${file_path}`, { signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new Error("Telegram: gagal mengunduh berkas");
  }
  if (!res.ok) throw new Error(`Telegram: gagal mengunduh berkas (HTTP ${res.status})`);
  const ekstensi = file_path.split(".").pop()?.toLowerCase() ?? "";
  return { isi: Buffer.from(await res.arrayBuffer()), mime: TIPE[ekstensi] ?? "image/jpeg" };
}
