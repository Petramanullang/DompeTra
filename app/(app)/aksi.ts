"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ambil, db, GalatData } from "@/lib/db";
import { wajibMasuk } from "@/lib/masuk";
import { namaOrang } from "@/lib/parser";
import { KUKI } from "@/lib/sesi";
import { bacaSatuNominal, rupiah } from "@/lib/uang";
import { hariIni, tanggalSah } from "@/lib/waktu";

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
const saldo = (f: FormData, n: string) => {
  const s = String(f.get(n) ?? "").trim();
  if (!s || /^(?:rp\s*)?0$/i.test(s)) return 0;
  const v = bacaSatuNominal(s.replace(/^-/, ""));
  if (v === null) throw new Salah("Saldo awal belum jelas. Tulis misalnya 250.000.");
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
    if (/foreign key/.test(e.message)) return { galat: "Masih dipakai oleh transaksi, jadi tidak bisa dihapus." };
    if (/account_id/.test(e.message) && /check/.test(e.message)) return { galat: "Dompet asal dan tujuan harus berbeda." };
    console.error("Gagal menyimpan:", e.message);
    return { galat: "Belum tersimpan karena database menolak data ini." };
  }
  revalidatePath("/", "layout");
  return { pesan };
}

export async function simpanTransaksi(_: Balasan, f: FormData): Promise<Balasan> {
  const id = f.get("id");
  const h = await jalankan("Tersimpan.", async () => {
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
  if (!id && h?.pesan) redirect("/transaksi");
  return h;
}
export async function hapusTransaksi(_: Balasan, f: FormData): Promise<Balasan> {
  const h = await jalankan("Dihapus.", async () => { await ambil(db().from("transactions").delete().eq("id", nomor(f, "id"))); });
  if (h?.pesan) redirect("/transaksi");
  return h;
}
export async function simpanAnggaran(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Tersimpan.", async () => {
    const s = String(f.get("limit") ?? "").trim();
    await ambil(db().from("categories").update({ monthly_limit: !s || /^(?:rp\s*)?0$/i.test(s) ? null : nominal(f, "limit") }).eq("id", nomor(f, "id")));
  });
}
export async function tambahUtang(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Tercatat.", async () => {
    const person = kata(f, "person", 60);
    const direction = f.get("direction");
    if (!person) throw new Salah("Isi nama orangnya.");
    if (direction !== "they_owe" && direction !== "i_owe") throw new Salah("Pilih jenis utang.");
    const due = f.get("due_on");
    if (due && !tanggalSah(due)) throw new Salah("Tanggal jatuh tempo tidak sah.");
    await ambil(db().from("debts").insert({
      person: namaOrang(person), direction, amount: nominal(f, "amount"), occurred_on: tanggal(f, "occurred_on"),
      due_on: due || null, account_id: f.get("account_id") ? nomor(f, "account_id") : null, note: kata(f, "note"),
    }));
  });
}
export async function bayarUtang(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Pembayaran tercatat.", async () => {
    await ambil(db().rpc("pay_debt", {
      p_person: kata(f, "person", 60), p_direction: String(f.get("direction")), p_amount: nominal(f, "amount"),
      p_account: f.get("account_id") ? nomor(f, "account_id") : null, p_date: hariIni(),
    }));
  });
}
export async function hapusUtang(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Dihapus.", async () => { await ambil(db().from("debts").delete().eq("id", nomor(f, "id"))); });
}
export async function simpanDompet(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Tersimpan.", async () => {
    const name = kata(f, "name", 40);
    if (!name) throw new Salah("Isi nama dompet.");
    const isi = { name, opening_balance: saldo(f, "opening_balance"), aliases: daftarKata(f, "aliases") };
    await ambil(f.get("id") ? db().from("accounts").update({ ...isi, archived: f.get("archived") === "on" }).eq("id", nomor(f, "id")) : db().from("accounts").insert(isi));
  });
}
export async function simpanKategori(_: Balasan, f: FormData): Promise<Balasan> {
  return jalankan("Tersimpan.", async () => {
    const name = kata(f, "name", 40);
    if (!name) throw new Salah("Isi nama kategori.");
    const isi = { name, keywords: daftarKata(f, "keywords") };
    await ambil(f.get("id") ? db().from("categories").update(isi).eq("id", nomor(f, "id"))
      : db().from("categories").insert({ ...isi, kind: f.get("kind") === "income" ? "income" : "expense" }));
  });
}
export async function keluar() {
  (await cookies()).delete(KUKI);
  redirect("/masuk");
}
