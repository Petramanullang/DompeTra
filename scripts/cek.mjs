// Memeriksa setiap pengaturan tanpa menampilkan isinya.
const e = process.env;
let gagal = 0;
const cek = async (nama, kerja) => {
  try { console.log(`OK     ${nama}: ${await kerja()}`); }
  catch (x) { gagal++; console.log(`GAGAL  ${nama}: ${x.message}`); }
};
const wajib = (n) => { const v = e[n]?.trim(); if (!v) throw new Error(`${n} belum diisi`); return v; };
const ambil = async (url, opsi) => {
  // Koneksi kadang putus sesaat, jadi dicoba sampai tiga kali.
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { ...opsi, signal: AbortSignal.timeout(30_000) });
      return { status: r.status, isi: await r.json().catch(() => ({})) };
    } catch {
      if (i === 3) throw new Error("tidak bisa tersambung setelah tiga kali; periksa internet atau VPN");
      await new Promise((s) => setTimeout(s, 1500));
    }
  }
};
const supa = async (jalur) => {
  const url = wajib("SUPABASE_URL").replace(/\/+$/, ""), key = wajib("SUPABASE_SECRET_KEY");
  if (/\/rest\/v1$/.test(url)) throw new Error("SUPABASE_URL cukup sampai .supabase.co");
  if (key.startsWith("sb_publishable_")) throw new Error("ini publishable key; yang dibutuhkan adalah secret key (sb_secret_...)");
  const h = { apikey: key, "content-type": "application/json" };
  if (key.startsWith("eyJ")) h.authorization = `Bearer ${key}`;
  const r = await ambil(`${url}/rest/v1/${jalur}`, { headers: h });
  if (r.status === 401) throw new Error("secret key ditolak");
  if (r.status === 404 || r.isi.code === "42P01" || r.isi.code === "PGRST205") throw new Error("tabel belum ada; jalankan supabase/schema.sql di SQL Editor");
  if (r.status >= 400) throw new Error(r.isi.message ?? `HTTP ${r.status}`);
  return r.isi;
};
const tele = async (m) => {
  const r = await ambil(`${e.TELEGRAM_API_BASE ?? "https://api.telegram.org"}/bot${wajib("TELEGRAM_BOT_TOKEN")}/${m}`);
  if (!r.isi.ok) throw new Error(r.isi.description ?? `HTTP ${r.status}`);
  return r.isi.result;
};

await cek("Database", async () => `${(await supa("accounts?select=id")).length} dompet, ${(await supa("categories?select=id")).length} kategori`);
await cek("Bot Telegram", async () => `@${(await tele("getMe")).username}`);
await cek("Pemilik bot", async () => { const v = wajib("TELEGRAM_OWNER_ID"); if (!/^\d+$/.test(v)) throw new Error("harus berupa angka"); return "terisi"; });
await cek("Webhook", async () => {
  const w = await tele("getWebhookInfo");
  if (!w.url) throw new Error("belum dipasang; jalankan npm run pasang-bot setelah deploy");
  if (w.last_error_message) throw new Error(`galat terakhir ${new Date(w.last_error_date * 1000).toLocaleString("id-ID")}: ${w.last_error_message}`);
  return `aktif di ${new URL(w.url).host}`;
});
await cek("Gemini", async () => {
  const model = e.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const r = await ambil(`${e.GEMINI_API_BASE ?? "https://generativelanguage.googleapis.com/v1beta"}/models/${model}:generateContent`, {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": wajib("GEMINI_API_KEY") },
    body: JSON.stringify({
      contents: [{ parts: [{ text: "Balas dengan ok bernilai true dan catatan null." }] }],
      generationConfig: { responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: { type: "object", properties: { ok: { type: "boolean" }, catatan: { type: ["string", "null"] } }, required: ["ok", "catatan"] } } } },
    }),
  });
  if (r.status !== 200) throw new Error(`HTTP ${r.status} ${r.isi.error?.message ?? ""}`);
  return `${model} menjawab`;
});
await cek("Rahasia", async () => { for (const n of ["TELEGRAM_WEBHOOK_SECRET", "SESSION_SECRET", "CRON_SECRET"]) wajib(n); return "terisi"; });
await cek("Alamat website", async () => { const u = new URL(wajib("APP_URL")); if (u.protocol !== "https:") throw new Error("APP_URL harus alamat https dari Vercel"); return u.host; });
console.log(gagal ? `\n${gagal} hal perlu diperbaiki.` : "\nSemua siap.");
process.exitCode = gagal ? 1 : 0;
