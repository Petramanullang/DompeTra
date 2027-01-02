import { pilihSaldo, saldoPada, tulisDasar } from "./saldo-lampau.ts";
import { ambil, ambilSemua, db, semuaDompet, semuaKategori, utangTerbuka } from "./db.ts";
import { pahamiPertanyaan } from "./gemini.ts";
import { esc } from "./telegram.ts";
import { rupiah } from "./uang.ts";
import { awalPekan, geserBulan, hariIni, rentangBulan, selisihHari, tambahHari, tulisBulan, tulisTanggal } from "./waktu.ts";
import type { Utang } from "./tipe.ts";

export interface TotalKategori { category_id: number | null; name: string; kind: "expense" | "income"; monthly_limit: number | null; total: number; tx_count: number }
export interface Hasil { id: number; occurred_on: string; kind: string; label: string; category: string | null; amount: number }

export const totalPeriode = async (dari: string, sampai: string) =>
  (await ambil<{ income: number; expense: number; tx_count: number }[]>(db().rpc("period_totals", { p_from: dari, p_to: sampai })))[0];
export const totalKategori = (dari: string, sampai: string) =>
  ambil<TotalKategori[]>(db().rpc("category_totals", { p_from: dari, p_to: sampai }));

export function perubahan(kini: number, lalu: number): string {
  if (!lalu) return "";
  const p = Math.round(((kini - lalu) / lalu) * 100);
  return p === 0 ? "sama dengan periode sebelumnya" : `${p > 0 ? "naik" : "turun"} ${Math.abs(p)}% dari periode sebelumnya`;
}

async function isiRekap(judul: string, dari: string, sampai: string, laluDari: string, laluSampai: string, anggaran: boolean) {
  const [kini, lalu, kategori, besar] = await Promise.all([
    totalPeriode(dari, sampai), totalPeriode(laluDari, laluSampai), totalKategori(dari, sampai),
    ambil<{ amount: number; merchant: string | null; note: string | null }[]>(db().from("transactions").select("amount,merchant,note")
      .eq("kind", "expense").gte("occurred_on", dari).lte("occurred_on", sampai).order("amount", { ascending: false }).limit(1)),
  ]);
  const b = [`<b>${esc(judul)}</b>`, `${tulisTanggal(dari)} sampai ${tulisTanggal(sampai)}`, ""];
  if (!kini.tx_count) return [...b, "Belum ada transaksi yang tercatat pada masa ini."].join("\n");
  const beda = perubahan(kini.expense, lalu.expense);
  b.push(`Pemasukan: ${rupiah(kini.income)}`, `Pengeluaran: <b>${rupiah(kini.expense)}</b>${beda ? ` (${beda})` : ""}`,
    `Selisih: ${rupiah(kini.income - kini.expense)}`);
  const keluar = kategori.filter((k) => k.kind === "expense");
  if (keluar.length) {
    b.push("", "<b>Pengeluaran per kategori</b>");
    for (const k of keluar.slice(0, 6)) {
      const batas = anggaran && k.monthly_limit ? `, ${Math.round((k.total / k.monthly_limit) * 100)}% dari anggaran` : "";
      b.push(`${esc(k.name)}: ${rupiah(k.total)}${batas}`);
    }
    const sisa = keluar.slice(6).reduce((a, k) => a + k.total, 0);
    if (sisa) b.push(`Kategori lain: ${rupiah(sisa)}`);
  }
  if (besar[0]) b.push("", `Terbesar: ${esc(besar[0].merchant ?? besar[0].note ?? "Transaksi")}, ${rupiah(besar[0].amount)}`);
  return b.join("\n");
}

export function rekapMingguan(senin: string, sampai = tambahHari(senin, 6)) {
  const laluDari = tambahHari(senin, -7);
  return isiRekap("Rekap mingguan", senin, sampai, laluDari, tambahHari(laluDari, selisihHari(senin, sampai)), false);
}
export function rekapBulanan(ym: string, sampai = rentangBulan(ym).sampai) {
  const lalu = rentangBulan(geserBulan(ym, -1));
  const penuh = sampai === rentangBulan(ym).sampai;
  const batas = `${lalu.dari.slice(0, 8)}${sampai.slice(8)}`;
  return isiRekap(`Rekap ${tulisBulan(ym)}`, ym + "-01", sampai, lalu.dari, penuh || batas > lalu.sampai ? lalu.sampai : batas, true);
}
export const rekapBerjalan = (jenis: "mingguan" | "bulanan") => {
  const kini = hariIni();
  return jenis === "mingguan" ? rekapMingguan(awalPekan(kini), kini) : rekapBulanan(kini.slice(0, 7), kini);
};

export async function teksSaldo(): Promise<string> {
  const d = (await semuaDompet()).filter((x) => !x.archived);
  return ["<b>Saldo dompet</b>", "", ...d.map((x) => `${esc(x.name)}: ${rupiah(x.balance)}`), "",
    `Total: <b>${rupiah(d.reduce((a, x) => a + x.balance, 0))}</b>`].join("\n");
}

/** Saldo pada akhir satu tanggal, untuk satu dompet atau semuanya. */
export async function teksSaldoPada(tanggal: string, accountId: number | null): Promise<string> {
  const kini = hariIni();
  if (tanggal > kini) return `${tulisTanggal(tanggal)} belum terjadi. Saya hanya bisa melihat saldo sampai hari ini.`;
  const { dompet, peta } = await saldoPada([tanggal]);
  const s = pilihSaldo(dompet, peta.get(tanggal)!);
  const kapan = tanggal === kini ? "hari ini" : `akhir ${tulisTanggal(tanggal)}`;
  if (s.kosong) return `Belum ada catatan untuk ${tulisTanggal(tanggal)}. Saya hanya tahu saldo sejak catatan pertama kamu.`;
  const satu = accountId ? s.semua.find((x) => x.id === accountId) : null;
  if (satu) return [`<b>Saldo ${esc(satu.name)}</b>, ${kapan}`, "", `<b>${rupiah(satu.saldo)}</b>`, "", tulisDasar([satu], tanggal)].join("\n");
  return [`<b>Uang kamu</b>, ${kapan}`, "", ...s.berisi.map((x) => `${esc(x.name)}: ${rupiah(x.saldo)}`), ...(s.berisi.length ? [""] : []), `Total: <b>${rupiah(s.total)}</b>`, "", tulisDasar(s.berisi, tanggal)].join("\n");
}

export function kelompokUtang(daftar: Utang[]) {
  const peta = new Map<string, { person: string; direction: Utang["direction"]; remaining: number; due: string | null }>();
  for (const u of daftar) {
    const kunci = u.direction + u.person.toLowerCase();
    const x = peta.get(kunci) ?? { person: u.person, direction: u.direction, remaining: 0, due: null };
    x.remaining += u.remaining;
    if (u.due_on && (!x.due || u.due_on < x.due)) x.due = u.due_on;
    peta.set(kunci, x);
  }
  return [...peta.values()].sort((a, b) => b.remaining - a.remaining);
}

export async function teksUtang(): Promise<string> {
  const k = kelompokUtang(await utangTerbuka());
  if (!k.length) return "Tidak ada utang atau piutang yang belum lunas.";
  const b: string[] = [];
  for (const [arah, judul] of [["they_owe", "Berutang kepada kamu"], ["i_owe", "Kamu berutang kepada"]] as const) {
    const isi = k.filter((x) => x.direction === arah);
    if (!isi.length) continue;
    b.push(`<b>${judul}</b>`, ...isi.map((x) => `${esc(x.person)}: ${rupiah(x.remaining)}${x.due ? `, jatuh tempo ${tulisTanggal(x.due)}` : ""}`), "");
  }
  b.push("Untuk mencatat pembayaran, kirim misalnya:", "<code>budi bayar 50rb</code>", "<code>bayar utang andi 100rb</code>");
  return b.join("\n");
}

export async function teksAnggaran(): Promise<string> {
  const ym = hariIni().slice(0, 7);
  const { dari, sampai } = rentangBulan(ym);
  const [kat, pakai] = await Promise.all([semuaKategori(), totalKategori(dari, sampai)]);
  const batas = kat.filter((k) => k.monthly_limit);
  const cara = "Untuk mengatur: <code>/anggaran makan 800rb</code>\nUntuk menghapus: <code>/anggaran makan 0</code>";
  if (!batas.length) return `Belum ada anggaran.\n\n${cara}`;
  return [`<b>Anggaran ${tulisBulan(ym)}</b>`, "", ...batas.map((k) => {
    const t = pakai.find((p) => p.category_id === k.id && p.kind === "expense")?.total ?? 0;
    const sisa = k.monthly_limit! - t;
    return `${esc(k.name)}: ${rupiah(t)} dari ${rupiah(k.monthly_limit!)} (${sisa >= 0 ? `sisa ${rupiah(sisa)}` : `lewat ${rupiah(-sisa)}`})`;
  }), "", cara].join("\n");
}

export const cariTransaksi = (dari: string, sampai: string, s: { kind?: string | null; category?: number | null; account?: number | null; keyword?: string | null }) =>
  ambilSemua<Hasil>((a, b) => db().rpc("search_transactions", {
    p_from: dari, p_to: sampai, p_kind: s.kind ?? null, p_category: s.category ?? null, p_account: s.account ?? null, p_keyword: s.keyword ?? null,
  }).range(a, b));

export async function jawabPertanyaan(tanya: string): Promise<string> {
  const [kat, dom] = await Promise.all([semuaKategori(), semuaDompet()]);
  const p = await pahamiPertanyaan(tanya, { kategori: kat.map((k) => k.name), dompet: dom.map((d) => d.name), hariIni: hariIni() });
  if (p.tujuan === "saldo") return teksSaldoPada(p.sampai > hariIni() ? hariIni() : p.sampai, dom.find((d) => d.name === p.dompet)?.id ?? null);
  if (p.tujuan === "utang") return teksUtang();
  if (p.tujuan === "di_luar_topik") return "Saya hanya bisa menjawab soal catatan keuangan kamu. Contoh: <i>berapa habis buat kopi bulan ini?</i>";

  const saring = {
    kind: p.jenis, keyword: p.kata_kunci,
    category: kat.find((k) => k.name === p.kategori)?.id, account: dom.find((d) => d.name === p.dompet)?.id,
  };
  const cari = async (dari: string, sampai: string) => (await cariTransaksi(dari, sampai, saring)).filter((h) => h.kind !== "transfer");
  const hasil = await cari(p.dari, p.sampai);
  const masa = p.dari === p.sampai ? tulisTanggal(p.dari) : `${tulisTanggal(p.dari)} sampai ${tulisTanggal(p.sampai)}`;
  // Saringan ditampilkan supaya salah paham AI langsung terlihat.
  const pokok = [p.jenis === "income" ? "Pemasukan" : p.jenis === "expense" ? "Pengeluaran" : "Transaksi",
    p.kata_kunci && `"${p.kata_kunci}"`, p.kategori, p.dompet && `di ${p.dompet}`].filter(Boolean).join(" ");
  const kepala = `<b>${esc(pokok)}</b>\n${masa}\n\n`;
  if (!hasil.length) return kepala + "Tidak ada transaksi yang cocok.";
  const jumlah = (h: Hasil[], k: string) => h.filter((x) => x.kind === k).reduce((a, x) => a + x.amount, 0);
  const baris = (h: Hasil) => `${tulisTanggal(h.occurred_on)}: ${esc(h.label)}, ${h.kind === "income" ? "+" : ""}${rupiah(h.amount)}`;
  const total = (h: Hasil[]) => {
    const [k, m] = [jumlah(h, "expense"), jumlah(h, "income")];
    return k && m ? `keluar <b>${rupiah(k)}</b>, masuk <b>${rupiah(m)}</b>` : `<b>${rupiah(k || m)}</b>`;
  };

  if (p.tujuan === "terbesar") return kepala + [...hasil].sort((a, b) => b.amount - a.amount).slice(0, 5).map(baris).join("\n");
  if (p.tujuan === "daftar") return kepala + hasil.slice(0, 15).map(baris).join("\n") + (hasil.length > 15 ? `\n\n${hasil.length - 15} transaksi lain ada di website.` : "");
  if (p.tujuan === "per_kategori") {
    const jenis = p.jenis ?? "expense";
    const peta = new Map<string, number>();
    for (const h of hasil.filter((x) => x.kind === jenis)) peta.set(h.category ?? "Tanpa kategori", (peta.get(h.category ?? "Tanpa kategori") ?? 0) + h.amount);
    return kepala + [...peta].sort((a, b) => b[1] - a[1]).map(([n, v]) => `${esc(n)}: ${rupiah(v)}`).join("\n");
  }
  let jawab = `${kepala}Total: ${total(hasil)}\nDari ${hasil.length} catatan.`;
  if (p.banding_dari && p.banding_sampai) {
    const lain = await cari(p.banding_dari, p.banding_sampai);
    jawab += `\n\nPembanding, ${tulisTanggal(p.banding_dari)} sampai ${tulisTanggal(p.banding_sampai)}: ${total(lain)}`;
  }
  return jawab;
}
