// Menghubungkan bot dengan website. Dijalankan sekali setelah deploy, atau saat alamat website berubah.
const e = process.env;
const wajib = (n) => { const v = e[n]?.trim(); if (!v) { console.log(`${n} belum diisi di .env.local.`); process.exit(1); } return v; };
const token = wajib("TELEGRAM_BOT_TOKEN"), url = wajib("APP_URL").replace(/\/+$/, ""), rahasia = wajib("TELEGRAM_WEBHOOK_SECRET");
if (!url.startsWith("https://")) { console.log("APP_URL harus diawali https://"); process.exit(1); }

async function panggil(metode, isi) {
  const r = await fetch(`${e.TELEGRAM_API_BASE ?? "https://api.telegram.org"}/bot${token}/${metode}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(isi),
  }).then((x) => x.json()).catch(() => ({ ok: false, description: "tidak bisa tersambung" }));
  if (!r.ok) { console.log(`Gagal (${metode}): ${r.description}`); process.exit(1); }
}
await panggil("setWebhook", { url: `${url}/api/telegram`, secret_token: rahasia, allowed_updates: ["message", "callback_query"], max_connections: 5 });
await panggil("setMyCommands", { commands: [
  { command: "saldo", description: "Isi semua dompet" }, { command: "rekap", description: "Rekap bulan ini" },
  { command: "anggaran", description: "Lihat atau atur anggaran" }, { command: "utang", description: "Utang dan piutang" },
  { command: "ekspor", description: "Unduh Excel" }, { command: "web", description: "Buka website" }, { command: "bantuan", description: "Contoh pemakaian" },
] });
console.log(`Bot terhubung ke ${new URL(url).host}. Kirim /bantuan ke bot untuk mencoba.`);
