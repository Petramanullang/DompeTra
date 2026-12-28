const fmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

export const angka = (n: number) => fmt.format(n);
export const rupiah = (n: number) => (n < 0 ? "-Rp" : "Rp") + fmt.format(Math.abs(n));

/** Ringkas untuk sumbu grafik: 1.250.000 menjadi 1,3 jt. */
export function rupiahRingkas(n: number): string {
  const satuan: [number, string][] = [[1e9, " M"], [1e6, " jt"], [1e3, " rb"]];
  for (const [batas, akhiran] of satuan) {
    if (Math.abs(n) >= batas) {
      return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(n / batas) + akhiran;
    }
  }
  return fmt.format(n);
}

export interface Nominal {
  nilai: number;
  awal: number;
  akhir: number;
  /** Ditulis dengan Rp, satuan, atau pemisah ribuan, jadi pasti uang. */
  kuat: boolean;
}

const POLA =
  /(?<![\p{L}\d.,])(rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d+)?)(?:\s*(rb|ribu|k|jt|juta|miliar|milyar))?(?![\p{L}\d])/giu;

const KALI: Record<string, number> = {
  rb: 1e3, ribu: 1e3, k: 1e3, jt: 1e6, juta: 1e6, miliar: 1e9, milyar: 1e9,
};

export function cariNominal(teks: string): Nominal[] {
  const hasil: Nominal[] = [];
  for (const m of teks.matchAll(POLA)) {
    const [semua, rp, mentah, unit] = m;
    const satuan = unit?.toLowerCase();
    const kali = satuan ? KALI[satuan] : 1;
    const berkelompok = /^\d{1,3}(?:[.,]\d{3})+(?:,\d{1,2})?$/.test(mentah);
    let nilai: number;
    // "1.250 jt" berarti 1,25 juta; "1.250 rb" berarti 1.250 ribu.
    if (berkelompok && !(kali >= 1e6 && /^\d{1,3}[.,]\d{3}$/.test(mentah))) {
      nilai = Number(mentah.replace(/,\d{1,2}$/, "").replace(/[.,]/g, "")) * kali;
    } else {
      nilai = Number(mentah.replace(",", ".")) * kali;
    }
    hasil.push({
      nilai: Math.round(nilai),
      awal: m.index,
      akhir: m.index + semua.length,
      kuat: Boolean(rp || satuan || berkelompok),
    });
  }
  return hasil;
}

/** Satu nominal dari jawaban singkat, misalnya "25rb". Null bila tidak jelas. */
export function bacaSatuNominal(teks: string): number | null {
  const semua = cariNominal(teks);
  if (semua.length !== 1 || semua[0].nilai < 100) return null;
  return semua[0].nilai;
}
