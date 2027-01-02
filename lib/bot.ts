import { ambil, ambilSemua, db, GalatData, klaimSekali, semuaDompet, semuaKategori, utangTerbuka } from "./db.ts";
import { appUrl, env } from "./env.ts";
import { buatEkspor } from "./ekspor.ts";
import { bacaFoto, GalatAI, pilihKategori, type HasilFoto } from "./gemini.ts";
import { jawabPertanyaan, rekapBerjalan, teksAnggaran, teksSaldo, teksSaldoPada, teksUtang, totalKategori } from "./laporan.ts";
import { bacaAturSaldo, bacaBaris, bacaTanyaSaldo, dompetDariTeks, kategoriCadangan, namaOrang, pecahBaris, sepertiPertanyaan, tebakKategori, type AturSaldo, type Konteks } from "./parser.ts";
import { buatTokenMasuk } from "./sesi.ts";
import { bagiTagihan, cekStruk } from "./struk.ts";
import { esc, jawabTombol, kirim, kirimBerkas, panggil, ubahPesan, unduh, type Pesan, type Tombol, type Update } from "./telegram.ts";
import { bacaSatuNominal, rupiah } from "./uang.ts";
import { cariTanggal, hariIni, rentangBulan, selisihHari, tulisBulan, tulisTanggal } from "./waktu.ts";
import { hariAtur, sudahTermasuk } from "./saldo.ts";
import type { BarisRiwayat, Dompet, Draf, Kategori } from "./tipe.ts";

interface BarisDraf { id: string; chat_id: number; message_id: number | null; payload: Draf; status: "open" | "saved" | "cancelled" }
type Tanya = "jumlah" | "tanggal" | "bagi" | "baris";

const BANTUAN = `<b>Dompetku</b>

<b>Foto</b>
Kirim foto struk, bukti transfer, atau tangkapan layar QRIS. Tambahkan keterangan bila perlu, misalnya <code>pakai gopay</code>.
Tangkapan layar riwayat transaksi juga bisa: semua barisnya dibaca sekaligus.

<b>Atur saldo sekarang</b>
Kirim tangkapan layar halaman saldo di aplikasi bank, atau ketik <code>saldo seabank 350rb</code>. Bisa beberapa sekaligus, juga di keterangan foto: <code>atur saldo gopay jadi 46.287, seabank 2.866.000</code>. Catatan sebelumnya tidak mengurangi saldo ini.

<b>Teks</b>
<code>kopi 18rb gopay</code>
<code>bensin 25rb kemarin</code>
<code>gaji 1,5jt jago</code>
<code>pindah 100rb dari jago ke gopay</code>
<code>budi utang 50rb buat makan</code>
<code>utang ke andi 200rb jatuh tempo 5 jan</code>
<code>budi bayar 20rb</code>
Beberapa transaksi sekaligus: satu per baris.

<b>Tanya</b>
<code>berapa habis buat kopi bulan ini?</code>
<code>berapa uang di gopay tanggal 31 desember 2026?</code>
<code>saldo akhir bulan lalu</code>

<b>Perintah</b>
/saldo isi semua dompet
/rekap minggu atau bulan ini
/anggaran lihat atau atur batas
/utang utang dan piutang
/ekspor unduh Excel
/web buka website`;

async function muatKonteks(): Promise<Omit<Konteks, "dompet" | "kategori"> & { dompet: Dompet[]; kategori: Kategori[] }> {
  const [dompet, kategori, utang] = await Promise.all([semuaDompet(), semuaKategori(), utangTerbuka()]);
  return { dompet: dompet.filter((d) => !d.archived), kategori, utang, hariIni: hariIni() };
}

export async function prosesUpdate(u: Update): Promise<void> {
  const pesan = u.message ?? u.callback_query?.message;
  const dari = u.message?.from?.id ?? u.callback_query?.from.id;
  if (!pesan || !dari || pesan.chat.type !== "private") return;
  const pemilik = process.env.TELEGRAM_OWNER_ID?.trim();
  if (!pemilik) {
    if (u.message) await kirim(pesan.chat.id, `ID Telegram kamu: <code>${dari}</code>\n\nIsikan ke TELEGRAM_OWNER_ID, lalu deploy ulang.`);
    return;
  }
  if (String(dari) !== pemilik) return;
  const chat = pesan.chat.id;
  try {
    if (u.callback_query) await prosesTombol(chat, u.callback_query);
    else if (u.message!.photo || u.message!.document) await prosesFoto(chat, u.message!);
    else if (u.message!.text) await prosesTeks(chat, u.message!.text.trim());
    else await kirim(chat, "Saya bisa membaca teks, foto, dan PDF. Ketik /bantuan untuk contoh.");
  } catch (e) {
    console.error("Gagal memproses pesan:", e instanceof Error ? e.message : e);
    if (u.callback_query) await jawabTombol(u.callback_query.id);
    await kirim(chat, pesanGalat(e));
  }
}

function pesanGalat(e: unknown): string {
  if (e instanceof GalatAI) {
    if (/HTTP 429/.test(e.message)) return "Kuota gratis Gemini sedang habis. Coba lagi nanti, atau catat dengan teks: <code>belanja 45rb</code>";
    if (/HTTP 40[013]/.test(e.message)) return "Gemini menolak permintaan. Jalankan <code>npm run cek</code> untuk melihat penyebabnya.";
    return "Gemini sedang tidak menjawab. Belum ada yang tersimpan. Kirim ulang sebentar lagi, atau catat dengan teks.";
  }
  if (e instanceof GalatData) {
    const lebih = e.message.match(/LEBIH_DARI_SISA:(\d+)/);
    if (lebih) return Number(lebih[1]) ? `Pembayarannya melebihi sisa utang, yaitu ${rupiah(Number(lebih[1]))}. Belum ada yang tersimpan.` : "Tidak ada utang yang belum lunas atas nama itu.";
    return "Database tidak bisa dihubungi atau menolak data ini. Belum ada yang tersimpan.";
  }
  return "Terjadi kesalahan dan pesan ini belum diproses. Kirim ulang, atau jalankan <code>npm run cek</code> bila berulang.";
}

/* ---------- Teks dan perintah ---------- */

async function prosesTeks(chat: number, teks: string): Promise<void> {
  if (teks.startsWith("/")) {
    await hapusState(chat);
    return prosesPerintah(chat, teks);
  }
  const state = await bacaState(chat);
  if (state) return prosesJawaban(chat, teks, state);
  if (/saldo|uang|duit/i.test(teks)) {
    const ctx = await muatKonteks();
    const lampau = bacaTanyaSaldo(teks, ctx);
    if (lampau) return void (await kirim(chat, await teksSaldoPada(lampau.tanggal, lampau.accountId)));
    const atur = bacaAturSaldo(teks, ctx);
    if (atur) return drafAturSaldo(chat, atur, ctx);
  }
  if (sepertiPertanyaan(teks)) return void (await kirim(chat, await jawabPertanyaan(teks)));

  const ctx = await muatKonteks();
  const baris = pecahBaris(teks);
  if (baris.length > 20) return void (await kirim(chat, "Maksimal 20 transaksi dalam satu pesan."));
  const gagal: string[] = [];
  for (const b of baris) {
    const h = bacaBaris(b, ctx);
    if (!h.ok) { gagal.push(`<code>${esc(b)}</code>\n${esc(h.alasan)}`); continue; }
    if (!h.kategoriPasti && h.draf.note && (h.draf.kind === "expense" || h.draf.kind === "income")) {
      const pilihan = ctx.kategori.filter((k) => k.kind === h.draf.kind);
      // Tanpa AI pun transaksi tetap tercatat, hanya kategorinya umum.
      const nama = await pilihKategori(h.draf.note, pilihan.map((k) => k.name)).catch(() => null);
      h.draf.categoryId = pilihan.find((k) => k.name === nama)?.id ?? h.draf.categoryId;
    }
    await kirimDraf(chat, h.draf, ctx);
  }
  if (gagal.length) await kirim(chat, `Belum tercatat:\n\n${gagal.join("\n\n")}\n\nContoh: <code>kopi 18rb gopay</code>. Ketik /bantuan untuk contoh lain.`);
}

async function prosesPerintah(chat: number, teks: string) {
  const [awal, ...sisa] = teks.split(/\s+/);
  const isi = sisa.join(" ");
  switch (awal.toLowerCase().replace(/@.*$/, "")) {
    case "/start": case "/bantuan": case "/help": return void (await kirim(chat, BANTUAN));
    case "/saldo": return isi ? prosesTeks(chat, `saldo ${isi}`) : void (await kirim(chat, `${await teksSaldo()}\n\nAda saldo yang tidak sama dengan aplikasi banknya? Ketik nama dompet dan angka yang benar. Contoh: <code>saldo tunai 100rb</code>`));
    case "/utang": return void (await kirim(chat, await teksUtang()));
    case "/rekap": return void (await kirim(chat, await rekapBerjalan(/minggu|pekan/i.test(isi) ? "mingguan" : "bulanan"),
      [[{ text: "Minggu ini", callback_data: "R:mingguan" }, { text: "Bulan ini", callback_data: "R:bulanan" }]]));
    case "/web": {
      const token = await buatTokenMasuk();
      return void (await kirim(chat, `Tautan masuk, berlaku 10 menit dan hanya sekali pakai:\n${esc(`${appUrl()}/masuk?t=${token}`)}`));
    }
    case "/ekspor": {
      const x = await buatEkspor();
      return kirimBerkas(chat, x.nama, x.isi, `${x.jumlah} transaksi`);
    }
    case "/anggaran": return isi ? aturAnggaran(chat, isi) : void (await kirim(chat, await teksAnggaran()));
    default: return void (await kirim(chat, "Perintah itu tidak ada. Ketik /bantuan untuk daftarnya."));
  }
}

async function aturAnggaran(chat: number, isi: string) {
  const m = isi.match(/^(.+?)\s+((?:rp\.?\s*)?[\d.,]+\s*(?:rb|ribu|k|jt|juta)?)$/i);
  const nilai = m && (/^0+$/.test(m[2]) ? 0 : bacaSatuNominal(m[2]));
  if (!m || nilai === null) return void (await kirim(chat, "Tulis kategori lalu nominalnya: <code>/anggaran makan 800rb</code>"));
  const kat = (await semuaKategori()).filter((k) => k.kind === "expense");
  const cari = m[1].toLowerCase();
  const k = kat.find((x) => x.name.toLowerCase() === cari) ?? kat.find((x) => x.name.toLowerCase().includes(cari)) ?? kat.find((x) => x.keywords.includes(cari));
  if (!k) return void (await kirim(chat, `Kategori "${esc(m[1])}" tidak ada. Pilihannya: ${esc(kat.map((x) => x.name).join(", "))}.`));
  await ambil(db().from("categories").update({ monthly_limit: nilai || null }).eq("id", k.id));
  await kirim(chat, nilai ? `Anggaran ${esc(k.name)}: ${rupiah(nilai)} per bulan.` : `Anggaran ${esc(k.name)} dihapus.`);
}

/* ---------- Foto ---------- */

async function prosesFoto(chat: number, p: Pesan) {
  const berkas = p.photo?.at(-1) ?? p.document!;
  if (p.document && !/^(?:image\/|application\/pdf$)/.test(p.document.mime_type ?? "")) {
    return void (await kirim(chat, "Berkas ini bukan gambar atau PDF."));
  }
  if ((berkas.file_size ?? 0) > 12e6) return void (await kirim(chat, "Berkasnya terlalu besar. Maksimal 12 MB."));
  await panggil("sendChatAction", { chat_id: chat, action: "typing" }).catch(() => {});

  const ctx = await muatKonteks();
  // Perintah saldo di keterangan foto dikerjakan sendiri, dan tidak ikut dipakai menebak dompet.
  const atur = p.caption ? bacaAturSaldo(p.caption, ctx) : null;
  const keterangan = atur ? atur.sisa || undefined : p.caption;
  if (atur) await drafAturSaldo(chat, atur, ctx);
  const { isi, mime } = await unduh(berkas.file_id);
  const h = await bacaFoto(isi, mime, { kategori: ctx.kategori.map((k) => k.name), hariIni: ctx.hariIni, keterangan: keterangan });
  if (h.jenis === "riwayat" && h.riwayat.length) return drafRiwayat(chat, h, keterangan, berkas.file_id, ctx, new Set(atur?.saldo.map((s) => s.accountId)));
  if (h.jenis === "saldo" && h.saldo.length) {
    const daftar = h.saldo.map((s) => ({ label: s.dompet, amount: s.jumlah, accountId: dompetDariTeks(s.dompet, ctx) }));
    // Keterangan dari pemilik lebih pasti daripada tebakan bila hanya ada satu saldo.
    if (daftar.length === 1 && keterangan) daftar[0].accountId = dompetDariTeks(keterangan, ctx) ?? daftar[0].accountId;
    return drafSaldo(chat, daftar, "photo", ctx);
  }
  if (h.jenis === "bukan_keuangan" || h.total <= 0) {
    return void (await kirim(chat, "Saya tidak menemukan nominal di gambar ini. Foto ulang dengan struk rata dan terang, atau catat dengan teks: <code>belanja 45rb</code>"));
  }

  const kind = h.jenis === "uang_masuk" ? "income" : "expense";
  const peringatan: string[] = [];
  let date = h.tanggal ?? ctx.hariIni;
  if (!h.tanggal) peringatan.push("Tanggal tidak terbaca, jadi dipakai hari ini.");
  else if (h.tanggal > ctx.hariIni) { peringatan.push(`Tanggal terbaca ${tulisTanggal(h.tanggal)}, padahal belum terjadi. Dipakai hari ini.`); date = ctx.hariIni; }
  else if (selisihHari(h.tanggal, ctx.hariIni) > 60) peringatan.push("Tanggalnya sudah lebih dari 60 hari lalu. Periksa lagi.");

  const receipt = cekStruk(h);
  if (receipt.bisaDicek && receipt.selisih !== 0) {
    peringatan.push(`Jumlah item berbeda ${rupiah(Math.abs(receipt.selisih))} dari total struk. Ada item atau angka yang mungkin salah baca.`);
  }
  const kembar = await ambil<{ id: number; merchant: string | null; note: string | null; occurred_on: string }[]>(
    db().from("transactions").select("id,merchant,note,occurred_on")
      .or(`file_unique_id.eq.${berkas.file_unique_id},and(occurred_on.eq.${date},kind.eq.${kind},or(amount.eq.${h.total},receipt->>total.eq.${h.total}))`).limit(1));
  if (kembar[0]) peringatan.push(`Mirip dengan catatan yang sudah ada: ${kembar[0].merchant ?? kembar[0].note ?? "transaksi"}, ${tulisTanggal(kembar[0].occurred_on)}.`);

  const pilihan = ctx.kategori.filter((k) => k.kind === kind);
  await kirimDraf(chat, {
    kind, amount: h.total, date, source: "photo",
    accountId: (keterangan && dompetDariTeks(keterangan, ctx)) || (h.pembayaran && dompetDariTeks(h.pembayaran, ctx)) || ctx.dompet[0]?.id || null,
    categoryId: (keterangan && tebakKategori(keterangan, ctx, kind)?.id) || pilihan.find((k) => k.name === h.kategori)?.id || kategoriCadangan(ctx, kind),
    merchant: h.toko, note: h.catatan, items: h.items, receipt,
    fileId: berkas.file_id, fileUniqueId: berkas.file_unique_id, peringatan,
  }, ctx);
}

/* ---------- Atur saldo dan riwayat ---------- */

async function drafAturSaldo(chat: number, atur: AturSaldo, ctx: Awaited<ReturnType<typeof muatKonteks>>) {
  if (atur.kabur.length) await kirim(chat, `Saldo ini belum jelas, jadi dilewati: ${esc(atur.kabur.join("; "))}. Contoh: <code>saldo seabank 350rb</code>`);
  if (!atur.saldo.length) return;
  if (atur.saldo.every((s) => !s.accountId)) {
    return void (await kirim(chat, `Dompet "${esc(atur.saldo.map((s) => s.label).join(", "))}" belum ada. Yang ada: ${esc(ctx.dompet.map((d) => d.name).join(", "))}. Tambahkan di website, halaman Dompet.`));
  }
  return drafSaldo(chat, atur.saldo, "text", ctx);
}

async function drafSaldo(chat: number, daftar: NonNullable<Draf["balances"]>, source: Draf["source"], ctx: Awaited<ReturnType<typeof muatKonteks>>) {
  const unik = daftar.filter((s, i) => !s.accountId || daftar.findIndex((x) => x.accountId === s.accountId) === i);
  const peringatan = unik.length < daftar.length ? ["Ada dua saldo yang terbaca sebagai dompet yang sama. Hanya yang pertama dipakai."] : [];
  const asing = unik.filter((s) => !s.accountId);
  // Satu saldo tanpa dompet masih bisa dipilihkan lewat tombol; beberapa sekaligus tidak.
  const balances = unik.length === 1 ? unik : unik.filter((s) => s.accountId);
  if (!balances.length) return void (await kirim(chat, `Saldonya terbaca, tetapi dompetnya belum ada: ${esc(asing.map((s) => s.label).join(", "))}. Tambahkan di website, halaman Dompet, lalu kirim ulang.`));
  if (asing.length && unik.length > 1) peringatan.push(`Dilewati karena dompetnya belum ada: ${asing.map((s) => `${s.label} ${rupiah(s.amount)}`).join(", ")}.`);
  await kirimDraf(chat, { kind: "balance", amount: balances[0].amount, date: ctx.hariIni, accountId: balances[0].accountId ?? ctx.dompet[0]?.id ?? null, source, balances, peringatan }, ctx);
}

async function drafRiwayat(chat: number, h: HasilFoto, caption: string | undefined, fileId: string, ctx: Awaited<ReturnType<typeof muatKonteks>>, sedangDiatur = new Set<number | null>()) {
  const peringatan: string[] = [];
  const dariKeterangan = caption ? dompetDariTeks(caption, ctx) : null;
  const uang = h.riwayat.filter((r) => !r.koin);
  if (uang.length < h.riwayat.length) peringatan.push(`${h.riwayat.length - uang.length} baris koin atau poin dilewati karena bukan rupiah.`);
  if (!uang.length) return void (await kirim(chat, "Isinya hanya koin atau poin, jadi tidak ada yang dicatat."));
  let tanpaTanggal = 0, tanpaDompet = 0;
  const rows: BarisRiwayat[] = uang.map((r) => {
    const sah = r.tanggal && r.tanggal <= ctx.hariIni;
    if (!sah) tanpaTanggal++;
    const accountId = dariKeterangan ?? (r.dompet ? dompetDariTeks(r.dompet, ctx) : null);
    if (!accountId) tanpaDompet++;
    const kind = r.arah === "masuk" ? "income" as const : "expense" as const;
    const pilihan = ctx.kategori.filter((k) => k.kind === kind);
    const dompet = ctx.dompet.find((d) => d.id === (accountId ?? ctx.dompet[0].id))!;
    const date = sah ? r.tanggal! : ctx.hariIni;
    return {
      name: r.nama, date, kind, amount: r.jumlah, accountId: dompet.id, isiSaldo: r.isiSaldo,
      categoryId: tebakKategori(r.nama, ctx, kind)?.id ?? pilihan.find((k) => k.name === r.kategori)?.id ?? kategoriCadangan(ctx, kind),
      beforeBalance: date === hariAtur(dompet) || (date === ctx.hariIni && sedangDiatur.has(dompet.id)), skip: r.isiSaldo ? "asal" : null,
    };
  });
  if (tanpaTanggal) peringatan.push(`${tanpaTanggal} baris tanpa tanggal yang jelas memakai tanggal hari ini.`);
  if (tanpaDompet) peringatan.push(`${tanpaDompet} baris tanpa nama dompet yang dikenal. Periksa lewat tombol Dompet.`);

  // Tangkapan layar sering bertumpuk. Setiap catatan lama hanya menutup satu baris.
  const tanggal = rows.map((r) => r.date).sort();
  const lama = await ambilSemua<{ id: number; kind: string; amount: number; occurred_on: string; account_id: number; to_account_id: number | null; source: string; total: number | null }>((a, b) =>
    db().from("transactions").select("id,kind,amount,occurred_on,account_id,to_account_id,source,total:receipt->total").gte("occurred_on", tanggal[0]).lte("occurred_on", tanggal.at(-1)!).order("id").range(a, b));
  for (const r of rows) {
    // Bunga otomatis bisa berselisih beberapa rupiah dari bank, jadi dicocokkan tanpa melihat jumlahnya.
    const bunga = r.kind === "income" && /bunga|interest/i.test(r.name);
    const i = lama.findIndex((t) => t.occurred_on === r.date && (bunga && t.source === "bunga" && t.account_id === r.accountId || t.amount === r.amount || t.total === r.amount) &&
      (t.kind === "transfer" ? (r.kind === "income" ? t.to_account_id : t.account_id) === r.accountId : t.kind === r.kind));
    if (i >= 0) { r.skip = "ganda"; lama.splice(i, 1); }
  }
  await kirimDraf(chat, { kind: "batch", amount: 0, date: rows[0].date, accountId: rows[0].accountId, source: "photo", fileId, rows, peringatan }, ctx);
}

const ikut = (d: Draf) => d.rows?.filter((r) => !r.skip) ?? [];

function tulisRiwayat(d: Draf, ctx: { dompet: Dompet[]; kategori: Kategori[] }, status?: string): string {
  const rows = d.rows!, dipakai = ikut(d);
  const nama = (id?: number | null) => esc(ctx.dompet.find((x) => x.id === id)?.name ?? "?");
  const baris = (r: BarisRiwayat) => `${rows.indexOf(r) + 1}. ${esc(r.name.slice(0, 40))}: ${r.kind === "income" ? "+" : r.kind === "expense" ? "-" : ""}${rupiah(r.amount)}`;
  const b = [`<b>Riwayat: ${dipakai.length} transaksi</b>`];
  const kelompok = new Map<string, BarisRiwayat[]>();
  for (const r of dipakai) { const k = `${r.date}|${r.accountId}`; kelompok.set(k, [...(kelompok.get(k) ?? []), r]); }
  for (const isi of kelompok.values()) {
    b.push("", `<b>${tulisTanggal(isi[0].date)}, ${nama(isi[0].accountId)}</b>`);
    for (const r of isi) b.push(`${baris(r)}\n    ${r.kind === "transfer" ? `Pindah dana dari ${nama(r.accountId)} ke ${nama(r.toAccountId)}` : esc(ctx.kategori.find((k) => k.id === r.categoryId)?.name ?? "Tanpa kategori")}`);
  }
  const lewat = rows.filter((r) => r.skip);
  if (lewat.length) {
    b.push("", "<b>Tidak ikut disimpan</b>");
    for (const r of lewat) b.push(`${baris(r)}, ${r.skip === "ganda" ? "sudah tercatat" : r.skip === "asal" ? "pilih dulu asal uangnya" : "kamu lewati"}`);
  }
  const terkait = ctx.dompet.filter((x) => dipakai.some((r) => r.accountId === x.id || r.toAccountId === x.id));
  const belum = terkait.filter((x) => !x.balance_set_at);
  const masuk = dipakai.filter((r) => { const x = ctx.dompet.find((y) => y.id === r.accountId); return x && sudahTermasuk(x, r.date, r.beforeBalance); }).length;
  if (dipakai.length) b.push("", masuk === dipakai.length ? "Saldo dompet tidak berubah: semuanya terjadi sebelum saldo diatur." : masuk ? `${masuk} transaksi tidak mengubah saldo, sisanya mengubah saldo.` : "Saldo dompet ikut berubah.");
  if (!status && belum.length) b.push(`Saldo ${belum.map((x) => esc(x.name)).join(", ")} belum pernah diatur. Kirim misalnya <code>saldo ${esc((belum[0].aliases[0] ?? belum[0].name).toLowerCase())} 350rb</code>; catatan lama tidak akan menguranginya.`);
  if (!status && d.peringatan?.length) b.push("", ...d.peringatan.map((p) => `Perhatian: ${esc(p)}`));
  if (status) b.push("", `<b>${status}</b>`);
  return b.join("\n");
}

function tulisSaldo(d: Draf, ctx: { dompet: Dompet[] }, status?: string): string {
  const b = ["<b>Atur saldo sekarang</b>", ""];
  for (const s of d.balances!) {
    const x = ctx.dompet.find((y) => y.id === s.accountId);
    b.push(x ? `${esc(x.name)}: <b>${rupiah(s.amount)}</b>${status ? "" : ` (tercatat ${rupiah(x.balance)})`}` : `${esc(s.label)}: <b>${rupiah(s.amount)}</b>, pilih dompetnya dulu`);
  }
  b.push("", "Catatan sebelum saat ini tetap ada di laporan, tetapi tidak mengurangi saldo ini.");
  if (!status && d.peringatan?.length) b.push("", ...d.peringatan.map((p) => `Perhatian: ${esc(p)}`));
  if (status) b.push("", `<b>${status}</b>`);
  return b.join("\n");
}

/* ---------- Draf ---------- */

const tanpaBagian = (d: Draf) => d.items?.map((i) => ({ ...i, ownTotal: undefined }));

const JUDUL: Record<Draf["kind"], string> = {
  expense: "Pengeluaran", income: "Pemasukan", transfer: "Pindah dana", debt: "Utang", debt_payment: "Bayar utang", batch: "Riwayat", balance: "Atur saldo",
};

function tulisDraf(d: Draf, ctx: { dompet: Dompet[]; kategori: Kategori[] }, status?: string): string {
  if (d.kind === "batch") return tulisRiwayat(d, ctx, status);
  if (d.kind === "balance") return tulisSaldo(d, ctx, status);
  const nama = (id?: number | null) => esc(ctx.dompet.find((x) => x.id === id)?.name ?? "tanpa dompet");
  let judul = JUDUL[d.kind];
  if (d.kind === "debt") judul = d.direction === "i_owe" ? `Kamu berutang kepada ${d.person}` : `${d.person} berutang kepada kamu`;
  if (d.kind === "debt_payment") judul = d.direction === "i_owe" ? `Bayar utang kepada ${d.person}` : `${d.person} membayar utang`;
  const b = [`<b>${esc(judul)}: ${rupiah(d.amount)}</b>`];
  if (d.merchant) b.push(esc(d.merchant));
  if (d.note) b.push(esc(d.note));
  b.push(tulisTanggal(d.date) + (d.dueOn ? `, jatuh tempo ${tulisTanggal(d.dueOn)}` : ""));
  b.push(d.kind === "transfer" ? `${nama(d.accountId)} ke ${nama(d.toAccountId)}` : `Dompet: ${nama(d.accountId)}`);
  if (d.kind === "expense" || d.kind === "income") b.push(`Kategori: ${esc(ctx.kategori.find((k) => k.id === d.categoryId)?.name ?? "belum ada")}`);
  const asal = ctx.dompet.find((x) => x.id === d.accountId);
  if (asal && sudahTermasuk(asal, d.date, d.beforeBalance)) b.push(`Tidak mengubah saldo: terjadi sebelum saldo ${esc(asal.name)} diatur.`);
  if (d.items?.length) {
    b.push("");
    d.items.slice(0, 40).forEach((i, n) => b.push(`${n + 1}. ${esc(i.name.slice(0, 50))}${i.qty !== 1 ? ` x${String(i.qty).replace(".", ",")}` : ""}: ${rupiah(i.lineTotal)}`));
    if (d.items.length > 40) b.push(`dan ${d.items.length - 40} item lain`);
    const r = d.receipt;
    for (const [n, v] of [["Diskon", -(r?.discount ?? 0)], ["Pajak", r?.tax ?? 0], ["Layanan", r?.service ?? 0], ["Lain-lain", r?.other ?? 0]] as const) {
      if (v) b.push(`${n}: ${rupiah(v)}`);
    }
    if (r?.bisaDicek && r.selisih === 0 && r.total === d.amount) b.push("Jumlah item cocok dengan total.");
  }
  if (d.splits?.length) {
    b.push("", "<b>Pembagian</b>", `Kamu: ${rupiah(d.amount - d.splits.reduce((a, s) => a + s.amount, 0))}`, ...d.splits.map((s) => `${esc(s.person)}: ${rupiah(s.amount)}`));
  }
  if (!status && d.peringatan?.length) b.push("", ...d.peringatan.map((p) => `Perhatian: ${esc(p)}`));
  if (status) b.push("", `<b>${status}</b>`);
  return b.join("\n");
}

function tombolDraf(id: string, d: Draf, dompet: Dompet[]): Tombol[][] {
  const t = (text: string, kode: string): Tombol => ({ text, callback_data: `${kode}:${id}` });
  const samaHari = (x: { accountId: number | null; date: string }) => { const a = dompet.find((y) => y.id === x.accountId); return Boolean(a && hariAtur(a) === x.date); };
  if (d.kind === "balance") {
    const siap = d.balances!.every((s) => s.accountId);
    return [[...(siap ? [t("Simpan", "s")] : []), t("Batal", "x")], ...(d.balances!.length === 1 ? [[t("Dompet", "D"), t("Jumlah", "J")]] : [])];
  }
  if (d.kind === "batch") {
    const n = ikut(d).length;
    return [[...(n ? [t(`Simpan ${n} transaksi`, "s")] : []), t("Batal", "x")], [t("Dompet", "D"), t("Lewati baris", "L")],
      ...(d.rows!.some((r) => r.isiSaldo && r.skip !== "ganda") ? [[t("Asal isi saldo", "A")]] : []),
      ...(ikut(d).some(samaHari) ? [[t(ikut(d).filter(samaHari).every((r) => r.beforeBalance) ? "Kurangi saldo juga" : "Jangan ubah saldo", "P")]] : [])];
  }
  const biasa = d.kind === "expense" || d.kind === "income";
  const b: Tombol[][] = [[t("Simpan", "s"), t("Batal", "x")]];
  b.push([...(biasa ? [t("Kategori", "K")] : []), t("Dompet", "D"), t("Jumlah", "J"), t("Tanggal", "H")]);
  if (d.kind === "expense") b.push([t("Bagi tagihan", "B"), t("Jadikan pemasukan", "y")]);
  if (d.kind === "income") b.push([t("Jadikan pengeluaran", "y")]);
  if (d.kind !== "debt_payment" && samaHari(d)) b.push([t(d.beforeBalance ? "Ubah saldo juga" : "Sudah termasuk saldo", "P")]);
  return b;
}

async function kirimDraf(chat: number, payload: Draf, ctx: { dompet: Dompet[]; kategori: Kategori[] }) {
  if (!payload.accountId) return void (await kirim(chat, "Belum ada dompet aktif. Tambahkan di website, halaman Dompet."));
  const d = await ambil<BarisDraf>(db().from("drafts").insert({ chat_id: chat, payload }).select().single());
  const m = await kirim(chat, tulisDraf(payload, ctx), tombolDraf(d.id, payload, ctx.dompet));
  await ambil(db().from("drafts").update({ message_id: m.message_id }).eq("id", d.id));
}

/** Hanya draf yang masih terbuka yang berubah, supaya data tersimpan tidak tertimpa. */
async function perbaruiDraf(chat: number, d: BarisDraf, ubah: Partial<Draf>) {
  const payload = { ...d.payload, ...ubah };
  const kena = await ambil<unknown[]>(db().from("drafts").update({ payload }).eq("id", d.id).eq("status", "open").select("id"));
  if (!kena.length) return;
  const ctx = await muatKonteks();
  if (d.message_id) await ubahPesan(chat, d.message_id, tulisDraf(payload, ctx), tombolDraf(d.id, payload, ctx.dompet));
}

const ambilDraf = async (chat: number, id: string) =>
  ambil<BarisDraf | null>(db().from("drafts").select("*").eq("id", id).eq("chat_id", chat).maybeSingle());

async function prosesTombol(chat: number, q: NonNullable<Update["callback_query"]>) {
  const [kode, id = "", nilai] = (q.data ?? "").split(":");
  if (kode === "R") {
    await jawabTombol(q.id);
    return void (await kirim(chat, await rekapBerjalan(id === "mingguan" ? "mingguan" : "bulanan")));
  }
  if (!/^[0-9a-f-]{36}$/.test(id)) return void (await jawabTombol(q.id));
  const d = await ambilDraf(chat, id);
  if (!d) return void (await jawabTombol(q.id, "Catatan ini sudah kedaluwarsa. Kirim ulang."));
  const pesanId = q.message!.message_id;

  if (kode === "u") {
    const hasil = await ambil<string>(db().rpc("undo_draft", { p_id: id }));
    if (hasil === "has_payments") return void (await jawabTombol(q.id, "Utangnya sudah pernah dibayar. Ubah lewat website."));
    await jawabTombol(q.id, "Diurungkan");
    return ubahPesan(chat, pesanId, tulisDraf(d.payload, await muatKonteks(), "Diurungkan"));
  }
  if (d.status !== "open") return void (await jawabTombol(q.id, d.status === "saved" ? "Sudah tersimpan." : "Sudah dibatalkan."));
  if (kode === "s") return simpanDraf(chat, d, q.id, pesanId);

  await jawabTombol(q.id);
  const ctx = await muatKonteks();
  const baris2 = (isi: Tombol[]) => isi.reduce<Tombol[][]>((a, t, i) => (i % 2 ? a.at(-1)!.push(t) : a.push([t]), a), []);
  const kembali: Tombol[] = [{ text: "Kembali", callback_data: `V:${id}` }];
  const p = d.payload;
  switch (kode) {
    case "x":
      await ambil(db().from("drafts").update({ status: "cancelled" }).eq("id", id).eq("status", "open"));
      return ubahPesan(chat, pesanId, tulisDraf(p, ctx, "Dibatalkan, tidak disimpan"));
    case "V": return ubahPesan(chat, pesanId, tulisDraf(p, ctx), tombolDraf(id, p, ctx.dompet));
    case "K": return ubahPesan(chat, pesanId, tulisDraf(p, ctx), [...baris2(ctx.kategori.filter((k) => k.kind === p.kind)
      .map((k) => ({ text: k.name, callback_data: `k:${id}:${k.id}` }))), kembali]);
    case "D": return ubahPesan(chat, pesanId, tulisDraf(p, ctx), [...baris2([
      ...ctx.dompet.filter((x) => x.id !== p.toAccountId).map((x) => ({ text: x.name, callback_data: `d:${id}:${x.id}` })),
      ...(p.kind === "debt" || p.kind === "debt_payment" ? [{ text: "Tanpa uang berpindah", callback_data: `d:${id}:0` }] : []),
    ]), kembali]);
    case "k": return ctx.kategori.some((k) => k.id === Number(nilai)) ? perbaruiDraf(chat, d, { categoryId: Number(nilai) }) : undefined;
    case "d": {
      if (p.kind === "balance" || p.kind === "batch") {
        const x = ctx.dompet.find((y) => y.id === Number(nilai));
        if (!x) return;
        return perbaruiDraf(chat, d, p.kind === "balance" ? { accountId: x.id, balances: p.balances!.map((s) => ({ ...s, accountId: x.id })) }
          : { accountId: x.id, rows: p.rows!.map((r) => ({ ...r, ...(r.kind === "transfer" ? { toAccountId: x.id } : { accountId: x.id }), beforeBalance: r.date === hariAtur(x),
            ...(r.kind === "transfer" && r.accountId === x.id ? { kind: "income" as const, toAccountId: null, skip: "asal" as const } : {}) })), peringatan: p.peringatan?.filter((s) => !/nama dompet/.test(s)) });
      }
      const boleh = nilai === "0" ? p.kind.startsWith("debt") : ctx.dompet.some((x) => x.id === Number(nilai));
      return boleh ? perbaruiDraf(chat, d, { accountId: Number(nilai) || null }) : undefined;
    }
    case "y": {
      const kind = p.kind === "expense" ? "income" : "expense";
      return perbaruiDraf(chat, d, { kind, splits: [], items: tanpaBagian(p), categoryId: tebakKategori(`${p.merchant ?? ""} ${p.note ?? ""}`, ctx, kind)?.id ?? kategoriCadangan(ctx, kind) });
    }
    case "A": return ubahPesan(chat, pesanId, tulisDraf(p, ctx), [...baris2([
      ...ctx.dompet.filter((x) => !p.rows?.some((r) => r.isiSaldo && (r.toAccountId ?? r.accountId) === x.id)).map((x) => ({ text: `Dari ${x.name}`, callback_data: `a:${id}:${x.id}` })),
      { text: "Uang baru (pemasukan)", callback_data: `a:${id}:0` },
    ]), kembali]);
    case "a": {
      const asal = ctx.dompet.find((x) => x.id === Number(nilai));
      if (nilai !== "0" && !asal) return;
      return perbaruiDraf(chat, d, { rows: p.rows!.map((r) => {
        if (!r.isiSaldo || r.skip === "ganda") return r;
        const milik = r.kind === "transfer" ? r.toAccountId! : r.accountId;
        // Isi saldo yang keluar berarti dompet yang dipilih adalah tujuannya.
        if (r.kind === "expense") return asal ? { ...r, kind: "transfer" as const, toAccountId: asal.id, categoryId: null, skip: null } : { ...r, skip: null };
        return asal ? { ...r, kind: "transfer" as const, accountId: asal.id, toAccountId: milik, categoryId: null, beforeBalance: r.date === hariAtur(asal) || r.date === hariAtur(ctx.dompet.find((x) => x.id === milik)!), skip: null }
          : { ...r, kind: "income" as const, accountId: milik, toAccountId: null, categoryId: kategoriCadangan(ctx, "income"), skip: null };
      }) });
    }
    case "P": {
      if (p.kind !== "batch") return perbaruiDraf(chat, d, { beforeBalance: !p.beforeBalance });
      const sama = (r: BarisRiwayat) => !r.skip && r.date === hariAtur(ctx.dompet.find((x) => x.id === r.accountId)!);
      const nyala = !p.rows!.filter(sama).every((r) => r.beforeBalance);
      return perbaruiDraf(chat, d, { rows: p.rows!.map((r) => (sama(r) ? { ...r, beforeBalance: nyala } : r)) });
    }
    case "L": return tanyakan(chat, id, "baris", "Nomor berapa yang dilewati? Contoh: <code>2 4</code>\nTulis nomor yang sudah dilewati untuk memasukkannya lagi.");
    case "J": return tanyakan(chat, id, "jumlah", "Berapa jumlah yang benar? Contoh: <code>45.500</code>");
    case "H": return tanyakan(chat, id, "tanggal", "Tanggal berapa? Contoh: <code>kemarin</code>, <code>tgl 12</code>, atau <code>12 des</code>");
    case "B": return tanyakan(chat, id, "bagi", p.items?.length
      ? "Bagi dengan siapa?\n\nBagi rata dengan kamu: <code>budi, ani</code>\nMenurut nomor item: <code>budi 1 3, ani 2</code>\n\nItem yang tidak disebut menjadi milik kamu. Pajak dan diskon ikut terbagi."
      : "Bagi rata dengan siapa? Contoh: <code>budi, ani</code>");
  }
}

async function simpanDraf(chat: number, d: BarisDraf, queryId: string, pesanId: number) {
  const h = await ambil<{ status: string; fresh: boolean; debt_left: number | null }>(db().rpc("commit_draft", { p_id: d.id }));
  await jawabTombol(queryId, h.status === "saved" ? "Tersimpan" : "Sudah dibatalkan.");
  if (!h.fresh) return;
  const ctx = await muatKonteks();
  let status = "Tersimpan";
  if (h.debt_left !== null) status += h.debt_left === 0 ? ". Utangnya lunas" : `. Sisa utang ${rupiah(h.debt_left)}`;
  await ubahPesan(chat, pesanId, tulisDraf(d.payload, ctx, status), [[{ text: "Urungkan", callback_data: `u:${d.id}` }]]);
  if (d.payload.kind === "expense" && d.payload.categoryId) await cekAnggaran(chat, d.payload.categoryId, d.payload.date);
  const terkena = new Map(ikut(d.payload).filter((r) => r.kind === "expense" && r.categoryId).map((r) => [`${r.categoryId}${r.date.slice(0, 7)}`, r]));
  for (const r of terkena.values()) await cekAnggaran(chat, r.categoryId!, r.date);
}

export async function cekAnggaran(chat: number, kategori: number, tanggal: string) {
  const ym = tanggal.slice(0, 7);
  if (ym !== hariIni().slice(0, 7)) return;
  const { dari, sampai } = rentangBulan(ym);
  const k = (await totalKategori(dari, sampai)).find((x) => x.category_id === kategori && x.kind === "expense");
  if (!k?.monthly_limit) return;
  const persen = (k.total / k.monthly_limit) * 100;
  const tingkat = persen >= 100 ? 100 : persen >= 80 ? 80 : 0;
  if (!tingkat || !(await klaimSekali(`anggaran:${kategori}:${ym}:${k.monthly_limit}:${tingkat}`))) return;
  const sisaHari = selisihHari(hariIni(), sampai);
  await kirim(chat, tingkat === 100
    ? `<b>Anggaran ${esc(k.name)} ${k.total > k.monthly_limit ? "terlewati" : "habis"}</b>\n${rupiah(k.total)} dari ${rupiah(k.monthly_limit)} untuk ${tulisBulan(ym)}.`
    : `<b>Anggaran ${esc(k.name)} terpakai ${Math.floor(persen)}%</b>\nSisa ${rupiah(k.monthly_limit - k.total)} untuk ${sisaHari} hari lagi.`);
}

/* ---------- Jawaban lanjutan ---------- */

interface State { aksi: Tanya; draf: string }
const hapusState = (chat: number) => ambil(db().from("chat_state").delete().eq("chat_id", chat));
async function bacaState(chat: number): Promise<State | null> {
  const s = await ambil<{ state: State; updated_at: string } | null>(db().from("chat_state").select("*").eq("chat_id", chat).maybeSingle());
  return s && Date.now() - +new Date(s.updated_at) < 15 * 60_000 ? s.state : null;
}
async function tanyakan(chat: number, draf: string, aksi: Tanya, teks: string) {
  await ambil(db().from("chat_state").upsert({ chat_id: chat, state: { aksi, draf }, updated_at: new Date().toISOString() }));
  await kirim(chat, `${teks}\n\nKetik <code>batal</code> untuk kembali.`);
}

async function prosesJawaban(chat: number, teks: string, s: State): Promise<void> {
  if (/^batal$/i.test(teks)) { await hapusState(chat); return void (await kirim(chat, "Baik, catatannya tidak diubah.")); }
  const d = await ambilDraf(chat, s.draf);
  if (!d || d.status !== "open") { await hapusState(chat); return prosesTeks(chat, teks); }
  let ubah: Partial<Draf>;
  if (s.aksi === "jumlah") {
    const n = bacaSatuNominal(teks);
    if (!n) return void (await kirim(chat, "Nominalnya belum jelas. Contoh: <code>45.500</code> atau <code>45rb</code>"));
    ubah = d.payload.kind === "balance" ? { amount: n, balances: d.payload.balances!.map((x) => ({ ...x, amount: n })) } : { amount: n, splits: [], items: tanpaBagian(d.payload) };
  } else if (s.aksi === "tanggal") {
    const t = cariTanggal(/^\d{1,2}$/.test(teks) ? `tgl ${teks}` : teks, hariIni());
    if (!t || t.iso > hariIni()) return void (await kirim(chat, "Tanggalnya belum jelas atau belum terjadi. Contoh: <code>12 des</code>"));
    ubah = { date: t.iso, peringatan: d.payload.peringatan?.filter((p) => !/^Tanggal/.test(p)) };
  } else if (s.aksi === "baris") {
    const nomor = new Set((teks.match(/\d+/g) ?? []).map(Number)), rows = d.payload.rows ?? [];
    if (!nomor.size || [...nomor].some((n) => n < 1 || n > rows.length)) return void (await kirim(chat, `Tulis nomor antara 1 dan ${rows.length}. Contoh: <code>2 4</code>`));
    ubah = { rows: rows.map((r, i) => (nomor.has(i + 1) ? { ...r, skip: r.skip ? (r.isiSaldo && r.kind !== "transfer" ? "asal" as const : null) : "dipilih" as const } : r)) };
  } else {
    const h = bagiTagihan(teks, d.payload.amount, d.payload.items ?? [], namaOrang);
    if (!h.ok) return void (await kirim(chat, esc(h.alasan)));
    ubah = { splits: h.splits, items: h.items };
  }
  await hapusState(chat);
  await perbaruiDraf(chat, d, ubah);
  await kirim(chat, "Sudah diubah. Tekan Simpan pada catatan di atas.");
}

export const chatPemilik = () => Number(env("TELEGRAM_OWNER_ID"));
