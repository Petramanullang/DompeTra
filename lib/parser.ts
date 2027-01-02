import { cariNominal, type Nominal } from "./uang.ts";
import { cariSaat, cariTanggal } from "./waktu.ts";
import type { Arah, Dompet, Draf, Kategori } from "./tipe.ts";

export interface Konteks {
  dompet: Pick<Dompet, "id" | "name" | "aliases">[];
  kategori: Pick<Kategori, "id" | "name" | "kind" | "keywords">[];
  utang: { person: string; direction: Arah }[];
  hariIni: string;
}
export type HasilBaca = { ok: true; draf: Draf; kategoriPasti: boolean } | { ok: false; alasan: string; baris: string };

const lolos = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const kataUtuh = (k: string) => new RegExp(`(?<![\\p{L}\\d])${lolos(k.toLowerCase())}(?![\\p{L}\\d])`, "u");
const rapikan = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s,.;:+-]+|[\s,;:+-]+$/g, "").trim();
export const namaOrang = (s: string) =>
  rapikan(s).toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

function cariDompet(teks: string, ctx: Konteks): { id: number; awal: number; akhir: number }[] {
  const t = teks.toLowerCase();
  const temuan: { id: number; awal: number; akhir: number }[] = [];
  for (const d of ctx.dompet) {
    for (const alias of [d.name, ...d.aliases].filter(Boolean)) {
      const m = t.match(kataUtuh(alias));
      if (m) temuan.push({ id: d.id, awal: m.index!, akhir: m.index! + m[0].length });
    }
  }
  // Alias terpanjang menang bila bertumpuk.
  temuan.sort((a, b) => b.akhir - b.awal - (a.akhir - a.awal));
  const pakai: typeof temuan = [];
  for (const x of temuan) {
    if (!pakai.some((p) => p.id === x.id || (x.awal < p.akhir && p.awal < x.akhir))) pakai.push(x);
  }
  return pakai.sort((a, b) => a.awal - b.awal);
}

export function dompetDariTeks(teks: string, ctx: Konteks): number | null {
  return cariDompet(teks, ctx)[0]?.id ?? null;
}

export function tebakKategori(teks: string, ctx: Konteks, kind?: "expense" | "income") {
  const t = teks.toLowerCase();
  let terbaik: { id: number; kind: "expense" | "income"; panjang: number } | null = null;
  for (const k of ctx.kategori) {
    if (kind && k.kind !== kind) continue;
    for (const kata of [k.name, ...k.keywords].filter(Boolean)) {
      if (kata.length > (terbaik?.panjang ?? 0) && kataUtuh(kata).test(t)) {
        terbaik = { id: k.id, kind: k.kind, panjang: kata.length };
      }
    }
  }
  return terbaik;
}

export const kategoriCadangan = (ctx: Konteks, kind: "expense" | "income") => {
  const cocok = ctx.kategori.filter((k) => k.kind === kind);
  return (cocok.find((k) => /lain/i.test(k.name)) ?? cocok.at(-1))?.id ?? null;
};

function pilihNominal(teks: string): Nominal[] {
  const semua = cariNominal(teks);
  const kuat = semua.filter((n) => n.kuat);
  if (kuat.length) return kuat;
  // "beli 2 kopi 36000": angka terbesar adalah harganya.
  const besar = semua.filter((n) => n.nilai >= 1000);
  return besar.length ? besar : semua.slice(-1);
}

const potong = (t: string, awal: number, akhir: number) => t.slice(0, awal) + " " + t.slice(akhir);

/** Memecah pesan menjadi baris transaksi: per baris, atau per koma bila tiap bagian punya nominal. */
export function pecahBaris(teks: string): string[] {
  return teks.split(/\n+/).map((s) => s.trim()).filter(Boolean).flatMap((baris) => {
    if (pilihNominal(baris).filter((n) => n.kuat).length < 2) return [baris];
    const bagian = baris.split(/\s*(?:;|,(?!\d)|\s\+\s|\sdan\s|\sterus\s)\s*/i).filter(Boolean);
    return bagian.length > 1 && bagian.every((b) => pilihNominal(b).some((n) => n.kuat)) ? bagian : [baris];
  });
}

export function bacaBaris(baris: string, ctx: Konteks): HasilBaca {
  const gagal = (alasan: string): HasilBaca => ({ ok: false, alasan, baris });
  let sisa = baris.trim();

  let dueOn: string | null = null;
  const tempo = sisa.match(/(?:jatuh )?tempo\s+(.*)$/i);
  if (tempo) {
    const d = cariTanggal(tempo[1], ctx.hariIni, "depan");
    if (d) {
      dueOn = d.iso;
      const mulai = tempo.index! + tempo[0].length - tempo[1].length;
      sisa = potong(sisa, tempo.index!, mulai + d.akhir);
    }
  }
  let date = ctx.hariIni;
  const tgl = cariTanggal(sisa, ctx.hariIni);
  if (tgl) {
    if (tgl.iso > ctx.hariIni) return gagal("Tanggalnya belum terjadi.");
    date = tgl.iso;
    sisa = potong(sisa, tgl.awal, tgl.akhir);
  }

  const nominal = pilihNominal(sisa);
  if (nominal.length === 0) return gagal("Nominalnya belum ada.");
  if (nominal.length > 1) return gagal("Ada lebih dari satu nominal. Tulis satu transaksi per baris.");
  const amount = nominal[0].nilai;
  if (amount < 100) return gagal(`Nominal ${amount} terlalu kecil. Kalau maksudnya ribuan, tulis ${amount}rb.`);
  if (amount > 1e12) return gagal("Nominalnya terlalu besar.");
  const plus = /^\s*\+/.test(sisa);
  sisa = rapikan(potong(sisa, nominal[0].awal, nominal[0].akhir));

  const dompet = cariDompet(sisa, ctx);
  const utama = ctx.dompet[0]?.id ?? null;
  const dasar = { amount, date, source: "text" as const };
  const hasil = (draf: Omit<Draf, "amount" | "date" | "source">, kategoriPasti = true): HasilBaca => ({
    ok: true, draf: { ...dasar, ...draf }, kategoriPasti,
  });

  // Pindah dana: perlu dua dompet, atau tarik tunai.
  if (/^(?:pindah|transfer|tf|top ?up|isi|geser|tarik tunai|setor|nabung|tabung)/i.test(sisa)) {
    let pasangan = dompet;
    if (/^tarik tunai/i.test(sisa)) {
      const tunai = ctx.dompet.find((d) => /tunai|cash/i.test(d.name));
      const asal = dompet.find((d) => d.id !== tunai?.id);
      if (tunai && asal) return hasil({ kind: "transfer", accountId: asal.id, toAccountId: tunai.id, note: "Tarik tunai" });
      pasangan = [];
    }
    if (pasangan.length === 2) {
      const [a, b] = pasangan;
      const sebelum = (x: { awal: number }) => sisa.slice(0, x.awal).toLowerCase().trimEnd();
      const bAsal = /(?:dari|pakai|pake|via)$/.test(sebelum(b));
      const [asal, tujuan] = bAsal ? [b, a] : [a, b];
      return hasil({ kind: "transfer", accountId: asal.id, toAccountId: tujuan.id, note: "Pindah dana" });
    }
  }

  // Buang nama dompet beserta kata depannya dari catatan.
  let bersih = sisa;
  for (const d of [...dompet].reverse()) {
    const kiri = bersih.slice(0, d.awal).match(/(?:\b(?:pakai|pake|via|dari|lewat|dengan|pk)\s+)$/i);
    // Tanpa kata depan, hanya dibuang bila berada di ujung kalimat.
    if (kiri || !bersih.slice(d.akhir).trim()) bersih = potong(bersih, d.awal - (kiri?.[0].length ?? 0), d.akhir);
  }
  bersih = rapikan(bersih);
  const accountId = dompet[0]?.id ?? utama;

  const NAMA = "([\\p{L}][\\p{L}'.-]*(?: (?!buat|untuk|bayar|utang|hutang|pinjam|pinjem|uang)[\\p{L}][\\p{L}'.-]*)?)";
  const EKOR = "(?:\\s+(?:buat|untuk|karena|soal)\\s+(.+))?$";
  const cocok = (pola: string) => bersih.match(new RegExp("^" + pola + EKOR, "iu"));
  const catatan = (s?: string) => (s ? rapikan(s) : null);
  const punya = (nama: string, arah: Arah) =>
    ctx.utang.some((u) => u.direction === arah && u.person.toLowerCase() === nama.toLowerCase());
  let m: RegExpMatchArray | null;

  if ((m = cocok(`(?:bayar|lunasi|cicil|balikin|kembalikan)(?: (?:utang|hutang|uang))+(?: (?:ke|sama|si))? ${NAMA}`))) {
    return hasil({ kind: "debt_payment", direction: "i_owe", person: namaOrang(m[1]), accountId, note: catatan(m[2]) });
  }
  if ((m = cocok(`${NAMA} (?:bayar|balikin|ngembaliin|mengembalikan|lunasi|lunas|cicil)(?: (?:utang|hutang|uang))?`)) && punya(m[1], "they_owe")) {
    return hasil({ kind: "debt_payment", direction: "they_owe", person: namaOrang(m[1]), accountId, note: catatan(m[2]) });
  }
  if ((m = cocok(`(?:(?:aku|saya|gue|gw) )?(?:utang|hutang|ngutang|pinjam|pinjem|minjem|minjam)(?: uang| duit)?(?: (?:ke|sama|dari|si))? ${NAMA}`))) {
    return hasil({ kind: "debt", direction: "i_owe", person: namaOrang(m[1]), accountId, dueOn, note: catatan(m[2]) });
  }
  if ((m = cocok(`(?:pinjemin|pinjamin|pinjamkan|pinjami|meminjamkan|kasih pinjam|talangin|nalangin|talangi)(?: (?:ke|si))? ${NAMA}`)) ||
      (m = cocok(`(?!saya |aku |gue |gw )${NAMA} (?:utang|hutang|ngutang|pinjam|pinjem|minjem|minjam)(?: uang| duit)?(?: (?:ke )?(?:aku|saya|gue|gw))?`))) {
    return hasil({ kind: "debt", direction: "they_owe", person: namaOrang(m[1]), accountId, dueOn, note: catatan(m[2]) });
  }

  const awalanMasuk = /^(?:dapat|dapet|terima|menerima|pemasukan|uang masuk|dibayar)\b/i.test(bersih);
  const tebak = tebakKategori(bersih, ctx, plus || awalanMasuk ? "income" : undefined);
  const kind = plus || awalanMasuk ? "income" : (tebak?.kind ?? "expense");
  return hasil({
    kind, accountId,
    categoryId: tebak?.id ?? kategoriCadangan(ctx, kind),
    note: bersih ? bersih[0].toUpperCase() + bersih.slice(1) : null,
  }, Boolean(tebak));
}

export const sepertiPertanyaan = (teks: string) =>
  /\?\s*$/.test(teks) || /^(?:berapa|brp|kapan|apa|total|paling|tampilkan|lihat|cek|bandingkan)\b/i.test(teks.trim());

export interface AturSaldo { saldo: { accountId: number | null; label: string; amount: number }[]; kabur: string[]; sisa: string }

/**
 * Membaca "atur saldo gopay jadi 46.287, seabank 2.866.000" di mana pun letaknya dalam pesan.
 * Null bila pesan bukan perintah mengatur saldo. "isi saldo gopay 50rb" tetap dibaca sebagai pindah dana.
 */
export function bacaAturSaldo(teks: string, ctx: Pick<Konteks, "dompet">): AturSaldo | null {
  const m = teks.match(/(?:^|[\s,.;])(?:dan\s+)?(?:(?:atur|set|setel|ubah|ganti|tetapkan|perbarui|update|jadikan)\s+(?:semua\s+)?saldo(?:nya)?|(?<=^\s*(?:dan\s+)?)saldo)(?=\s)/i);
  if (!m) return null;
  const isi = teks.slice(m.index! + m[0].length);
  const nominal = cariNominal(isi);
  if (!nominal.length) return null;
  const hasil: AturSaldo = { saldo: [], kabur: [], sisa: rapikan(teks.slice(0, m.index!)) };
  let mulai = 0;
  for (const n of nominal) {
    const potongan = isi.slice(mulai, n.awal);
    mulai = n.akhir;
    const d = cariDompet(potongan, ctx as Konteks).at(-1);
    const label = rapikan(potongan.replace(/(?<![\p{L}\d])(?:dan|saldo|sekarang|jadi|menjadi|adalah|ke|sebesar|yang|di|untuk|terus|serta)(?![\p{L}\d])/giu, " ").replace(/[=:]/g, " "));
    if (!d && !label) { hasil.kabur.push(isi.slice(n.awal, n.akhir)); continue; }
    if (n.nilai > 0 && n.nilai < 100) { hasil.kabur.push(rapikan(potongan + isi.slice(n.awal, n.akhir))); continue; }
    hasil.saldo.push({ accountId: d?.id ?? null, label: d ? ctx.dompet.find((x) => x.id === d.id)!.name : label, amount: n.nilai });
  }
  return hasil;
}

export interface TanyaSaldo { tanggal: string; accountId: number | null }
/**
 * "berapa uang di gopay pada 31 desember 2026" atau "saldo desember 2026". Diperiksa sebelum
 * perintah atur saldo, supaya tahun tidak terbaca sebagai nominal. Null bila bukan pertanyaan saldo lampau.
 */
export function bacaTanyaSaldo(teks: string, ctx: Pick<Konteks, "dompet" | "hariIni">): TanyaSaldo | null {
  const t = teks.toLowerCase();
  if (!/\bsaldo\b|\b(?:uang|duit)(?:ku|nya)?\b/.test(t)) return null;
  // Pertanyaan tentang arus uang dan perintah mengubah saldo ditangani bagian lain.
  if (/\b(?:habis|keluar|masuk|pengeluaran|pemasukan|belanja|bayar|dibayar|dapat|dapet|terima|jajan|transfer|utang|hutang|pinjam|atur|set|setel|ubah|ganti|jadi|jadikan|menjadi|tetapkan|perbarui|update|isi|top ?up)\b/.test(t)) return null;
  const saat = cariSaat(t, ctx.hariIni);
  if (!saat) return null;
  const sisa = potong(teks, saat.awal, saat.akhir);
  if (cariNominal(sisa).length) return null;
  return { tanggal: saat.iso, accountId: cariDompet(sisa, ctx as Konteks)[0]?.id ?? null };
}
