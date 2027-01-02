import { test } from "node:test";
import assert from "node:assert/strict";
import { bacaSatuNominal, cariNominal, rupiah } from "../lib/uang.ts";
import { awalPekan, cariTanggal, geserBulan, rentangBulan, hariIni } from "../lib/waktu.ts";
import { bacaAturSaldo, bacaBaris, bacaTanyaSaldo, pecahBaris, sepertiPertanyaan, namaOrang, type Konteks } from "../lib/parser.ts";
import { bagiProporsional, bagiTagihan, cekStruk } from "../lib/struk.ts";

const ctx: Konteks = {
  hariIni: "2026-12-28",
  dompet: [
    { id: 1, name: "Tunai", aliases: ["cash"] }, { id: 2, name: "Bank Jago", aliases: ["jago", "qris"] },
    { id: 3, name: "GoPay", aliases: ["gopay"] }, { id: 5, name: "Bibit", aliases: ["bibit"] },
  ],
  kategori: [
    { id: 1, name: "Makan dan minum", kind: "expense", keywords: ["kopi", "makan", "nasi", "mie", "es"] },
    { id: 3, name: "Transportasi", kind: "expense", keywords: ["bensin", "gojek"] },
    { id: 11, name: "Lainnya", kind: "expense", keywords: [] },
    { id: 12, name: "Gaji dan honor", kind: "income", keywords: ["gaji"] },
    { id: 15, name: "Pemasukan lain", kind: "income", keywords: [] },
  ],
  utang: [{ person: "Budi", direction: "they_owe" }],
};
const baca = (s: string) => { const h = bacaBaris(s, ctx); assert.ok(h.ok, JSON.stringify(h)); return h.draf; };

test("nominal", () => {
  const n = (s: string) => bacaSatuNominal(s);
  assert.equal(n("18rb"), 18000); assert.equal(n("18k"), 18000); assert.equal(n("Rp18.000"), 18000);
  assert.equal(n("Rp 18.500,00"), 18500); assert.equal(n("1,5jt"), 1500000); assert.equal(n("2.5 juta"), 2500000);
  assert.equal(n("1.250.000"), 1250000); assert.equal(n("1.250 jt"), 1250000); assert.equal(n("18"), null);
  assert.equal(cariNominal("kopi2go").length, 0);
  assert.equal(rupiah(-1500000), "-Rp1.500.000");
});
test("tanggal", () => {
  const t = (s: string, a?: "depan") => cariTanggal(s, "2026-12-28", a)?.iso;
  assert.equal(t("kemarin"), "2026-12-27"); assert.equal(t("tgl 12"), "2026-12-12"); assert.equal(t("tgl 30"), "2026-11-30");
  assert.equal(t("5 jan"), "2026-01-05"); assert.equal(t("5 jan", "depan"), "2027-01-05"); assert.equal(t("12/11/26"), "2026-11-12");
  assert.equal(t("3 hari lalu"), "2026-12-25"); assert.equal(t("kopi 18rb"), undefined);
  assert.equal(awalPekan("2026-12-27"), "2026-12-21"); assert.equal(awalPekan("2026-12-28"), "2026-12-28");
  assert.deepEqual(rentangBulan("2028-02"), { dari: "2028-02-01", sampai: "2028-02-29" });
  assert.equal(geserBulan("2026-01", -1), "2025-12");
  assert.equal(hariIni(new Date("2026-12-31T17:30:00Z")), "2027-01-01");
});
test("pengeluaran dan pemasukan", () => {
  let d = baca("kopi 18rb gopay");
  assert.deepEqual([d.kind, d.amount, d.accountId, d.categoryId, d.note], ["expense", 18000, 3, 1, "Kopi"]);
  d = baca("bensin 25.000 pakai jago kemarin");
  assert.deepEqual([d.amount, d.accountId, d.date, d.note], [25000, 2, "2026-12-27", "Bensin"]);
  d = baca("beli 2 kopi 36000"); assert.equal(d.amount, 36000); assert.equal(d.note, "Beli 2 kopi");
  d = baca("gaji asisten 1,2jt jago"); assert.deepEqual([d.kind, d.categoryId, d.accountId], ["income", 12, 2]);
  d = baca("+50rb dari paman"); assert.deepEqual([d.kind, d.categoryId], ["income", 15]);
  d = baca("tiket masuk museum 20rb"); assert.equal(d.kind, "expense");
  d = baca("jam meja 90rb"); assert.equal(d.categoryId, 11);
});
test("pindah dana", () => {
  for (const s of ["top up gopay 100rb dari jago", "pindah 100rb dari jago ke gopay", "transfer jago ke gopay 100rb"]) {
    const d = baca(s); assert.deepEqual([d.kind, d.accountId, d.toAccountId, d.amount], ["transfer", 2, 3, 100000], s);
  }
  const d = baca("tarik tunai 200rb dari jago"); assert.deepEqual([d.accountId, d.toAccountId], [2, 1]);
  assert.deepEqual([baca("transfer bibit 500rb dari jago").toAccountId], [5]);
  assert.equal(baca("transfer kosan 500rb jago").kind, "expense");
});
test("utang", () => {
  let d = baca("budi utang 50rb buat makan");
  assert.deepEqual([d.kind, d.direction, d.person, d.note], ["debt", "they_owe", "Budi", "makan"]);
  d = baca("utang ke andi 200rb jatuh tempo 5 jan");
  assert.deepEqual([d.direction, d.person, d.dueOn, d.date], ["i_owe", "Andi", "2027-01-05", "2026-12-28"]);
  d = baca("pinjemin siti rahma 75rb gopay"); assert.deepEqual([d.direction, d.person, d.accountId], ["they_owe", "Siti Rahma", 3]);
  d = baca("budi bayar 20rb"); assert.deepEqual([d.kind, d.direction, d.person], ["debt_payment", "they_owe", "Budi"]);
  d = baca("bayar utang andi 100rb"); assert.deepEqual([d.kind, d.direction, d.person], ["debt_payment", "i_owe", "Andi"]);
  assert.equal(baca("kos bayar 500rb").kind, "expense");
  assert.equal(baca("saya utang ke budi 10rb").direction, "i_owe");
});
test("pesan tidak jelas ditolak, bukan ditebak", () => {
  assert.equal(bacaBaris("kopi 18", ctx).ok, false); assert.equal(bacaBaris("halo", ctx).ok, false);
  assert.equal(bacaBaris("kopi 18rb roti 12rb", ctx).ok, false);
  assert.deepEqual(pecahBaris("kopi 18rb, roti 12rb\nbensin 20rb"), ["kopi 18rb", "roti 12rb", "bensin 20rb"]);
  assert.deepEqual(pecahBaris("nasi, ayam 25rb"), ["nasi, ayam 25rb"]);
  assert.ok(sepertiPertanyaan("berapa habis buat makan bulan ini")); assert.ok(!sepertiPertanyaan("kopi 18rb"));
});
test("struk dihitung ulang", () => {
  const items = [{ name: "A", qty: 1, lineTotal: 20000 }, { name: "B", qty: 2, lineTotal: 30000 }];
  const s = { items, discount: 0, tax: 5000, service: 0, other: 0 };
  assert.equal(cekStruk({ ...s, total: 55000 }).selisih, 0);
  const termasuk = cekStruk({ ...s, tax: 4955, total: 50000 }); assert.equal(termasuk.selisih, 0); assert.equal(termasuk.tax, 0);
  assert.equal(cekStruk({ ...s, total: 65000 }).selisih, 10000);
  assert.equal(cekStruk({ ...s, tax: 7000, total: 47000 }).selisih, -10000);
  assert.equal(cekStruk({ ...s, items: [], total: 1 }).bisaDicek, false);
});
test("bagi tagihan selalu pas dengan total", () => {
  assert.deepEqual(bagiProporsional(100000, [1, 1, 1]), [33334, 33333, 33333]);
  const items = [{ name: "A", qty: 1, lineTotal: 30000 }, { name: "B", qty: 1, lineTotal: 20000 }, { name: "C", qty: 1, lineTotal: 50000 }];
  let h = bagiTagihan("budi, ani", 100000, items, namaOrang); assert.ok(h.ok);
  assert.equal(h.milikSaya + h.splits.reduce((a, s) => a + s.amount, 0), 100000);
  h = bagiTagihan("budi 1, ani 2", 110000, items, namaOrang); assert.ok(h.ok);
  assert.deepEqual([h.milikSaya, h.splits], [55000, [{ person: "Budi", amount: 33000 }, { person: "Ani", amount: 22000 }]]);
  h = bagiTagihan("budi 1 3, saya 3", 100000, items, namaOrang); assert.ok(h.ok); assert.equal(h.splits[0].amount, 55000);
  assert.equal(bagiTagihan("budi 9", 1, items, namaOrang).ok, false);
  for (let t = 1000; t < 1500; t += 7) { const x = bagiTagihan("budi 1, ani 1 2, saya 3", t, items, namaOrang); assert.ok(x.ok); assert.equal(x.milikSaya + x.splits.reduce((a, s) => a + s.amount, 0), t); }
});
test("atur saldo", () => {
  const a = (s: string) => bacaAturSaldo(s, ctx);
  const isi = (s: string) => a(s)!.saldo.map((x) => [x.accountId, x.amount]);
  assert.deepEqual(isi("Dan Atur saldo Gopay sekarang jadi Rp.46.287, Jago Rp.2.866.000"), [[3, 46287], [2, 2866000]]);
  assert.deepEqual(isi("saldo jago 1,2jt"), [[2, 1200000]]); assert.deepEqual(isi("saldo cash 0"), [[1, 0]]);
  assert.deepEqual(isi("set saldo\ngopay: 20.500\njago = 350rb"), [[3, 20500], [2, 350000]]);
  assert.equal(a("pakai jago, atur saldo gopay 50rb")!.sisa, "pakai jago");
  assert.deepEqual(a("saldo antah 5rb")!.saldo, [{ accountId: null, label: "antah", amount: 5000 }]);
  assert.equal(a("saldo gopay 46")!.kabur.length, 1);
  for (const s of ["isi saldo gopay 50rb dari jago", "cek saldo", "berapa saldo gopay?", "top up saldo gopay 50rb", "kopi 18rb gopay"]) assert.equal(a(s), null, s);
});
test("tanya saldo lampau", () => {
  const q = (s: string, h = "2027-01-02") => bacaTanyaSaldo(s, { ...ctx, hariIni: h });
  assert.deepEqual(q("berapa uang yang ada pada Gopay saya pada Tanggal 31 Desember 2026"), { tanggal: "2026-12-31", accountId: 3 });
  assert.deepEqual(q("saldo gopay 31 desember 2026"), { tanggal: "2026-12-31", accountId: 3 });
  assert.deepEqual(q("saldo akhir desember 2026"), { tanggal: "2026-12-31", accountId: null });
  assert.equal(q("saldo desember")!.tanggal, "2026-12-31"); assert.equal(q("saldo jago 2026")!.tanggal, "2026-12-31");
  assert.equal(q("berapa uang saya bulan lalu?")!.tanggal, "2026-12-31"); assert.equal(q("uangku akhir tahun lalu")!.tanggal, "2026-12-31");
  assert.equal(q("saldo januari 2027")!.tanggal, "2027-01-02"); assert.equal(q("saldo kemarin")!.tanggal, "2027-01-01"); assert.equal(q("saldo 2027")!.tanggal, "2027-01-02");
  assert.equal(q("saldo 31 des 2027")!.tanggal, "2027-12-31");
  for (const s of ["berapa uang habis buat makan desember 2026", "saldo gopay 46.287", "saldo cash 2jt", "atur saldo gopay jadi 50rb", "berapa saldo gopay?", "uang masuk desember", "kopi 18rb kemarin", "uang kos 500rb kemarin"]) assert.equal(q(s), null, s);
});
