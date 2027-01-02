"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ambil, db, GalatData } from "@/lib/db";
import { wajibMasuk } from "@/lib/masuk";
import { namaOrang } from "@/lib/parser";
import { KUKI } from "@/lib/sesi";
import { cekStruk } from "@/lib/struk";
import type { AturanBunga, RincianStruk } from "@/lib/tipe";
import { bacaSatuNominal, rupiah } from "@/lib/uang";
import { hariIni, tambahHari, tanggalSah } from "@/lib/waktu";

export type Balasan = { pesan?: string; galat?: string } | null;
class Salah extends Error {}

const kata = (f: FormData, n: string, maks = 300) => String(f.get(n) ?? "").trim().slice(0, maks) || null;
const nomor = (f: FormData, n: string) => {
  const v = Number(f.get(n));
  if (!Number.isSafeInteger(v) || v <= 0) throw new Salah("Ada pilihan yang belum diisi.");
  return v;
};
const nominal = (f: FormData, n: string) => {
  const v = bacaSatuNominal(String(f.get(n) ?? ""));
  if (!v || v > 1e12) throw new Salah("Jumlahnya belum jelas. Tulis misalnya 45.500 atau 45rb.");
  return v;
};
const tanggal = (f: FormData, n: string) => {
  const v = f.get(n);
  if (!tanggalSah(v) || v > hariIni()) throw new Salah("Pilih tanggal yang sudah terjadi.");
  return v;
};
const daftarKata = (f: FormData, n: string) =>
  [...new Set(String(f.get(n) ?? "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean))].slice(0, 60);
const persen = (f: FormData, n: string, boleh = false): number | null => {
  const s = String(f.get(n) ?? "").replace("%", "").replace(",", ".").trim();
  if (!s && boleh) return null;
  const v = Number(s);
  if (!s || !(v > 0 && v <= 30)) throw new Salah("Suku bunga belum benar. Tulis misalnya 2,5.");
  return v;
};
const saldo = (f: FormData, n: string) => {
  const s = String(f.get(n) ?? "").trim();
  if (!s || /^(?:rp\s*)?0$/i.test(s)) return 0;
  const v = bacaSatuNominal(s.replace(/^-/, ""));
  if (v === null) throw new Salah("Saldonya belum jelas. Tulis misalnya 250.000.");
  return s.startsWith("-") ? -v : v;
};

async function jalankan(pesan: string, kerja: () => Promise<void>): Promise<Balasan> {
  await wajibMasuk();
  try {
    await kerja();
  } catch (e) {
    if (e instanceof Salah) return { galat: e.message };
    if (!(e instanceof GalatData)) throw e;
    const lebih = e.message.match(/LEBIH_DARI_SISA:(\d+)/);
    if (lebih) return { galat: `Jumlahnya melebihi sisa utang, yaitu ${rupiah(Number(lebih[1]))}.` };
    if (/duplicate key/.test(e.message)) return { galat: "Nama itu sudah dipakai." };
    if (/foreign key/.test(e.message)) return { galat: "Dompet ini sudah punya transaksi atau utang. Pilih Arsipkan, lalu simpan." };
    if (/account_id/.test(e.message) && /check/.test(e.message)) return { galat: "Dompet asal dan tujuan harus berbeda." };
    console.error("Gagal menyimpan:", e.message);
    return { galat: "Belum tersimpan karena database menolak data ini." };
  }
  revalidatePath("/", "layout");
  return { pesan };
}

export async function simpanTransaksi(_: Balasan, f: FormData): Promise<Balasan> {
  const id = f.get("id");
  return jalankan(id ? "Perubahan tersimpan" : "Transaksi tercatat", async () => {
    const kind = String(f.get("kind"));
    if (!["expense", "income", "transfer"].includes(kind)) throw new Salah("Pilih jenis transaksi.");
    const pindah = kind === "transfer";
    const isi = {
      kind, amount: nominal(f, "amount"), occurred_on: tanggal(f, "occurred_on"), account_id: nomor(f, "account_id"),
      to_account_id: pindah ? nomor(f, "to_account_id") : null, category_id: pindah ? null : nomor(f, "category_id"),
      merchant: kata(f, "merchant", 120), note: kata(f, "note"),
    };
    if (isi.account_id === isi.to_account_id) throw new Salah("Dompet asal dan tujuan harus berbeda.");
    await ambil(id ? db().from("transactions").update(isi).eq("id", nomor(f, "id")) : db().from("transactions").insert({ ...isi, source: "web" }));
  });
}
export async function hapusTransaksi(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Transaksi dihapus", async () => { await ambil(db().from("transactions").delete().eq("id", nomor(f, "id"))); });
}
export async function simpanItem(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Item tersimpan", async () => {
    const tx = nomor(f, "id");
    let mentah: unknown;
    try { mentah = JSON.parse(String(f.get("item"))); } catch { throw new Salah("Daftar item tidak terbaca."); }
    if (!Array.isArray(mentah) || mentah.length > 200) throw new Salah("Daftar item tidak terbaca.");
    const [t, lama] = await Promise.all([
      ambil<{ receipt: RincianStruk | null } | null>(db().from("transactions").select("receipt").eq("id", tx).maybeSingle()),
      ambil<{ id: number; line_total: number; own_total: number }[]>(db().from("receipt_items").select("id,line_total,own_total").eq("transaction_id", tx)),
    ]);
    if (!t) throw new Salah("Transaksinya sudah tidak ada.");
    const baru = mentah.map((m, i) => {
      const name = String(m?.name ?? "").trim().slice(0, 120), qty = Number(String(m?.qty ?? "").replace(",", "."));
      if (!name) throw new Salah(`Item ${i + 1} belum punya nama.`);
      if (!(qty > 0 && qty < 1e6)) throw new Salah(`Banyaknya item ${i + 1} belum benar.`);
      const harga = String(m?.harga ?? "").trim();
      const line_total = /^(?:rp\s*)?0$/i.test(harga) ? 0 : bacaSatuNominal(harga);
      if (line_total === null) throw new Salah(`Harga item ${i + 1} belum jelas.`);
      const asal = lama.find((l) => l.id === m?.id);
      // Porsi saya pada tagihan yang dibagi tetap sama walaupun harganya dikoreksi.
      const own_total = asal && asal.line_total ? Math.round((line_total * asal.own_total) / asal.line_total) : line_total;
      return { id: asal?.id, isi: { name, qty, line_total, own_total } };
    });
    const tambah = baru.filter((b) => !b.id).map((b) => ({ ...b.isi, transaction_id: tx }));
    await Promise.all(baru.filter((b) => b.id).map((b) => ambil(db().from("receipt_items").update(b.isi).eq("id", b.id!))));
    if (tambah.length) await ambil(db().from("receipt_items").insert(tambah));
    const buang = lama.filter((l) => !baru.some((b) => b.id === l.id)).map((l) => l.id);
    if (buang.length) await ambil(db().from("receipt_items").delete().in("id", buang));
    if (t.receipt) {
      const receipt = cekStruk({ ...t.receipt, items: baru.map((b) => ({ name: b.isi.name, qty: b.isi.qty, lineTotal: b.isi.line_total })) });
      await ambil(db().from("transactions").update({ receipt }).eq("id", tx));
    }
  });
}
export async function simpanKategori(_: Balasan, f: FormData): Promise<Balasan> {
  const id = f.get("id");
  return jalankan(id ? "Perubahan tersimpan" : "Kategori ditambahkan", async () => {
    const name = kata(f, "name", 40);
    if (!name) throw new Salah("Isi nama kategori.");
    const s = String(f.get("limit") ?? "").trim();
    const isi = { name, keywords: daftarKata(f, "keywords"), monthly_limit: !s || /^(?:rp\s*)?0$/i.test(s) ? null : nominal(f, "limit") };
    await ambil(id ? db().from("categories").update(isi).eq("id", nomor(f, "id")) : db().from("categories").insert({ ...isi, kind: f.get("kind") === "income" ? "income" : "expense" }));
  });
}
export async function hapusKategori(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Kategori dihapus", async () => {
    const id = nomor(f, "id");
    if (f.get("pindah_ke")) {
      const ke = nomor(f, "pindah_ke");
      const dua = await ambil<{ kind: string }[]>(db().from("categories").select("kind").in("id", [id, ke]));
      if (dua.length !== 2 || dua[0].kind !== dua[1].kind) throw new Salah("Kategori tujuannya tidak cocok.");
      await ambil(db().from("transactions").update({ category_id: ke }).eq("category_id", id));
    }
    await ambil(db().from("categories").delete().eq("id", id));
  });
}
export async function simpanDompet(_: Balasan, f: FormData): Promise<Balasan> {
  const id = f.get("id");
  return jalankan(id ? "Perubahan tersimpan" : "Dompet ditambahkan", async () => {
    const name = kata(f, "name", 40);
    if (!name) throw new Salah("Isi nama dompet.");
    const angka = saldo(f, "balance");
    const lama = id ? await ambil<{ balance: number; balance_set_at: string | null } | null>(db().from("account_balances").select("balance,balance_set_at").eq("id", nomor(f, "id")).maybeSingle()) : null;
    // Saldo hanya diatur ulang bila angkanya diganti, supaya mengubah nama tidak menggeser waktunya.
    const atur = !lama || angka !== lama.balance || f.get("tetapkan") === "on";
    const bunga = f.get("bunga") === "on";
    const lalu = id ? (await ambil<{ interest: AturanBunga | null } | null>(db().from("accounts").select("interest").eq("id", nomor(f, "id")).maybeSingle()))?.interest : null;
    let interest: AturanBunga | null = null;
    if (bunga) {
      const baru = { rate: persen(f, "rate")!, highRate: persen(f, "highRate", true), highFrom: f.get("highFrom") ? nominal(f, "highFrom") : null };
      if ((baru.highRate === null) !== (baru.highFrom === null)) throw new Salah("Isi bunga untuk saldo besar beserta batas saldonya, atau kosongkan keduanya.");
      const sama = lalu && lalu.rate === baru.rate && (lalu.highRate ?? null) === baru.highRate && (lalu.highFrom ?? null) === baru.highFrom;
      // Suku bunga baru berlaku mulai hari ini; bunga yang sudah dicatat tidak dihitung ulang.
      const sejak = lalu || atur || !lama?.balance_set_at ? hariIni() : tambahHari(hariIni(new Date(lama.balance_set_at)), 1);
      interest = { ...baru, from: sama ? lalu.from : sejak > hariIni() ? hariIni() : sejak };
    }
    const isi = { name, interest, aliases: daftarKata(f, "aliases"), ...(atur ? { opening_balance: angka, balance_set_at: new Date().toISOString() } : {}) };
    await ambil(id ? db().from("accounts").update({ ...isi, archived: f.get("archived") === "on" }).eq("id", nomor(f, "id")) : db().from("accounts").insert(isi));
    if (interest) await ambil(db().rpc("accrue_interest", { p_today: hariIni() }));
  });
}
export async function hapusDompet(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Dompet dihapus", async () => { await ambil(db().from("accounts").delete().eq("id", nomor(f, "id"))); });
}
export async function simpanUtang(_: Balasan, f: FormData): Promise<Balasan> {
  const id = f.get("id");
  return jalankan(id ? "Perubahan tersimpan" : "Utang tercatat", async () => {
    const person = kata(f, "person", 60), direction = f.get("direction"), due = f.get("due_on");
    if (!person) throw new Salah("Isi nama orangnya.");
    if (direction !== "they_owe" && direction !== "i_owe") throw new Salah("Pilih jenis utang.");
    if (due && !tanggalSah(due)) throw new Salah("Tanggal jatuh tempo tidak sah.");
    const isi = {
      person: namaOrang(person), direction, amount: nominal(f, "amount"), occurred_on: tanggal(f, "occurred_on"),
      due_on: due || null, account_id: f.get("account_id") ? nomor(f, "account_id") : null, note: kata(f, "note"),
    };
    if (!id) return void (await ambil(db().from("debts").insert(isi)));
    const lama = await ambil<{ paid: number } | null>(db().from("debt_status").select("paid").eq("id", nomor(f, "id")).maybeSingle());
    if (lama && isi.amount < lama.paid) throw new Salah(`Sudah dibayar ${rupiah(lama.paid)}, jadi jumlahnya tidak bisa lebih kecil dari itu.`);
    await ambil(db().from("debts").update(isi).eq("id", nomor(f, "id")));
  });
}
export async function hapusUtang(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Catatan utang dihapus", async () => { await ambil(db().from("debts").delete().eq("id", nomor(f, "id"))); });
}
export async function bayarUtang(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Pembayaran tercatat", async () => {
    await ambil(db().rpc("pay_debt", {
      p_person: kata(f, "person", 60), p_direction: String(f.get("direction")), p_amount: nominal(f, "amount"),
      p_account: f.get("account_id") ? nomor(f, "account_id") : null, p_date: hariIni(),
    }));
  });
}
export async function ubahBayar(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Perubahan tersimpan", async () => {
    const id = nomor(f, "id"), amount = nominal(f, "amount");
    const b = await ambil<{ debt_id: number; amount: number } | null>(db().from("debt_payments").select("debt_id,amount").eq("id", id).maybeSingle());
    if (!b) throw new Salah("Pembayaran ini sudah tidak ada.");
    const u = await ambil<{ remaining: number }>(db().from("debt_status").select("remaining").eq("id", b.debt_id).single());
    if (amount > u.remaining + b.amount) throw new Salah(`Paling banyak ${rupiah(u.remaining + b.amount)} untuk catatan utang ini.`);
    await ambil(db().from("debt_payments").update({ amount, paid_on: tanggal(f, "paid_on"), account_id: f.get("account_id") ? nomor(f, "account_id") : null }).eq("id", id));
  });
}
export async function hapusBayar(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Pembayaran dihapus", async () => { await ambil(db().from("debt_payments").delete().eq("id", nomor(f, "id"))); });
}
export async function keluar() {
  (await cookies()).delete(KUKI);
  redirect("/masuk");
}
