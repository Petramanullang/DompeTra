import type { Bagian, ItemStruk, RincianStruk } from "./tipe.ts";

export interface AngkaStruk { items: ItemStruk[]; discount: number; tax: number; service: number; other: number; total: number }

/**
 * Menghitung ulang struk. PPN sering sudah termasuk di harga item, jadi pajak
 * hanya ditambahkan bila itu yang membuat totalnya cocok.
 */
export function cekStruk(s: AngkaStruk): RincianStruk {
  const jumlah = s.items.reduce((a, i) => a + i.lineTotal, 0);
  const dasar = { total: s.total, discount: s.discount, tax: s.tax, service: s.service, other: s.other };
  if (s.items.length === 0) return { ...dasar, selisih: 0, bisaDicek: false };
  const pakaiPajak = s.total - (jumlah - s.discount + s.tax + s.service + s.other);
  const pajakTermasuk = s.total - (jumlah - s.discount + s.service + s.other);
  if (s.tax && Math.abs(pajakTermasuk) <= 100 && Math.abs(pajakTermasuk) < Math.abs(pakaiPajak)) {
    return { ...dasar, tax: 0, selisih: pajakTermasuk, bisaDicek: true };
  }
  return { ...dasar, selisih: pakaiPajak, bisaDicek: true };
}

/** Membagi bilangan bulat menurut bobot. Jumlah hasilnya selalu tepat sama dengan total. */
export function bagiProporsional(total: number, bobot: number[]): number[] {
  const jumlah = bobot.reduce((a, b) => a + b, 0);
  if (jumlah <= 0) throw new Error("Bobot harus lebih dari nol");
  const pas = bobot.map((b) => (total * b) / jumlah);
  const hasil = pas.map(Math.floor);
  let sisa = total - hasil.reduce((a, b) => a + b, 0);
  const urut = pas.map((p, i) => [p - Math.floor(p), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; sisa > 0; k++, sisa--) hasil[urut[k % urut.length][1]]++;
  return hasil;
}

const SAYA = /^(?:saya|aku|gue|gw|me)$/i;
export type HasilBagi = { ok: true; splits: Bagian[]; milikSaya: number; items: ItemStruk[] } | { ok: false; alasan: string };

/**
 * "budi, ani"         bagi rata dengan saya
 * "budi 1 3, ani 2"   menurut nomor item; item yang tidak disebut milik saya,
 *                     item yang disebut beberapa orang dibagi rata di antara mereka
 */
export function bagiTagihan(teks: string, total: number, items: ItemStruk[], rapikanNama: (s: string) => string): HasilBagi {
  const orang = new Map<string, Set<number>>();
  for (const b of teks.split(/[,;\n]|\sdan\s/i).map((s) => s.trim()).filter(Boolean)) {
    const m = b.match(/^([\p{L}][\p{L}'. -]*?)\s*:?\s*((?:\d+[\s+&]*)*)$/u);
    if (!m) return { ok: false, alasan: `Saya tidak mengerti bagian "${b}".` };
    const nama = SAYA.test(m[1]) ? "saya" : rapikanNama(m[1]);
    const set = orang.get(nama) ?? new Set<number>();
    for (const n of m[2].match(/\d+/g) ?? []) {
      if (Number(n) < 1 || Number(n) > items.length) return { ok: false, alasan: `Item nomor ${n} tidak ada di struk.` };
      set.add(Number(n) - 1);
    }
    orang.set(nama, set);
  }
  const lain = [...orang.keys()].filter((n) => n !== "saya");
  if (!lain.length) return { ok: false, alasan: "Sebutkan minimal satu nama selain kamu." };

  const bernomor = [...orang.values()].filter((s) => s.size).length;
  if (bernomor === 0) {
    const nama = ["saya", ...lain];
    const h = bagiProporsional(total, nama.map(() => 1));
    return { ok: true, items: items.map((i) => ({ ...i, ownTotal: undefined })), milikSaya: h[0], splits: lain.map((person, i) => ({ person, amount: h[i + 1] })) };
  }
  const tanpaNomor = lain.find((n) => orang.get(n)!.size === 0);
  if (tanpaNomor) return { ok: false, alasan: `${tanpaNomor} belum punya nomor item.` };

  const nama = ["saya", ...lain];
  const bobot = nama.map(() => 0);
  const punyaSaya = items.map((item, i) => {
    const pemilik = nama.filter((n) => orang.get(n)?.has(i));
    const siapa = pemilik.length ? pemilik : ["saya"];
    for (const n of siapa) bobot[nama.indexOf(n)] += item.lineTotal / siapa.length;
    return { ...item, ownTotal: siapa.includes("saya") ? Math.round(item.lineTotal / siapa.length) : 0 };
  });
  if (bobot.some((b) => b < 0) || bobot.every((b) => b === 0)) return { ok: false, alasan: "Harga item di struk ini tidak bisa dibagi per item. Bagi rata saja." };
  const h = bagiProporsional(total, bobot);
  const splits = lain.map((person, i) => ({ person, amount: h[i + 1] })).filter((s) => s.amount > 0);
  if (!splits.length) return { ok: false, alasan: "Bagian orang lain nol." };
  return { ok: true, items: punyaSaya, milikSaya: h[0], splits };
}
