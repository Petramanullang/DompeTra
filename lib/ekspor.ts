import writeExcelFile from "write-excel-file/node";
import { ambilSemua, db, semuaDompet, semuaKategori } from "./db.ts";
import { hariIni } from "./waktu.ts";
import type { RincianStruk, Transaksi, Utang } from "./tipe.ts";

type Isi = string | number | null | undefined;
const JENIS = { expense: "Pengeluaran", income: "Pemasukan", transfer: "Pindah dana" };
const tgl = (iso: string | null) => (iso ? { value: new Date(iso + "T00:00:00Z"), type: Date, format: "dd/mm/yyyy" } : null);
const uang = (n: number) => ({ value: n, type: Number, format: "#,##0" });

function lembar(sheet: string, kepala: [string, number][], baris: (Isi | ReturnType<typeof tgl> | ReturnType<typeof uang>)[][]) {
  return {
    sheet, stickyRowsCount: 1,
    columns: kepala.map(([, width]) => ({ width })),
    data: [
      kepala.map(([value]) => ({ value, fontWeight: "bold" as const, backgroundColor: "#DDE5F0" })),
      ...baris.map((b) => b.map((s) => (s === null || s === undefined || s === "" ? null : typeof s === "object" ? s : { value: s, type: typeof s === "number" ? Number : String }))),
    ],
  };
}

export async function buatEkspor(): Promise<{ nama: string; isi: Buffer; jumlah: number }> {
  const [dompet, kategori, tx, item, utang] = await Promise.all([
    semuaDompet(), semuaKategori(),
    ambilSemua<Transaksi>((a, b) => db().from("transactions").select("*").order("occurred_on").order("id").range(a, b)),
    ambilSemua<{ transaction_id: number; name: string; qty: number; line_total: number }>((a, b) => db().from("receipt_items").select("*").order("id").range(a, b)),
    ambilSemua<Utang>((a, b) => db().from("debt_status").select("*").order("occurred_on").order("id").range(a, b)),
  ]);
  const nd = new Map(dompet.map((d) => [d.id, d.name]));
  const nk = new Map(kategori.map((k) => [k.id, k.name]));
  const nt = new Map(tx.map((t) => [t.id, t]));
  const bulan = new Map<string, [number, number]>();
  for (const t of tx) {
    if (t.kind === "transfer") continue;
    const x = bulan.get(t.occurred_on.slice(0, 7)) ?? [0, 0];
    x[t.kind === "income" ? 0 : 1] += t.amount;
    bulan.set(t.occurred_on.slice(0, 7), x);
  }
  const lembaran = [
    lembar("Transaksi", [["Tanggal", 12], ["Jenis", 14], ["Jumlah", 16], ["Kategori", 24], ["Dompet", 16], ["Ke dompet", 16], ["Toko", 28], ["Catatan", 36], ["Total struk", 16]],
      tx.map((t) => [tgl(t.occurred_on), JENIS[t.kind], uang(t.amount), nk.get(t.category_id ?? 0), nd.get(t.account_id), nd.get(t.to_account_id ?? 0), t.merchant, t.note,
        (t.receipt as RincianStruk | null)?.total ? uang(t.receipt!.total) : null])),
    lembar("Item struk", [["Tanggal", 12], ["Toko", 28], ["Item", 40], ["Banyak", 10], ["Jumlah", 16]],
      item.map((i) => [tgl(nt.get(i.transaction_id)?.occurred_on ?? null), nt.get(i.transaction_id)?.merchant, i.name, Number(i.qty), uang(i.line_total)])),
    lembar("Per bulan", [["Bulan", 12], ["Pemasukan", 16], ["Pengeluaran", 16], ["Selisih", 16]],
      [...bulan].sort().map(([b, [m, k]]) => [b, uang(m), uang(k), uang(m - k)])),
    lembar("Utang piutang", [["Tanggal", 12], ["Nama", 20], ["Jenis", 22], ["Jumlah", 16], ["Terbayar", 16], ["Sisa", 16], ["Jatuh tempo", 14], ["Catatan", 36]],
      utang.map((u) => [tgl(u.occurred_on), u.person, u.direction === "they_owe" ? "Berutang kepada saya" : "Utang saya", uang(u.amount), uang(u.paid), uang(u.remaining), tgl(u.due_on), u.note])),
    lembar("Dompet", [["Dompet", 20], ["Saldo sekarang", 16], ["Saldo saat diatur", 18], ["Diatur pada", 14]], dompet.map((d) => [d.name, uang(d.balance), uang(d.opening_balance), tgl(d.balance_set_at && hariIni(new Date(d.balance_set_at)))])),
  ];
  const isi = await writeExcelFile(lembaran as Parameters<typeof writeExcelFile>[0]).toBuffer();
  return { nama: `dompetku-${hariIni()}.xlsx`, isi, jumlah: tx.length };
}
