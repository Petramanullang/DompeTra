export const ZONA = "Asia/Jakarta";

/** Tanggal hari ini di Jakarta dalam bentuk YYYY-MM-DD. */
export function hariIni(sekarang = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(sekarang);
}

const keUtc = (iso: string) => new Date(iso + "T00:00:00Z");
const keIso = (d: Date) => d.toISOString().slice(0, 10);

export function tambahHari(iso: string, n: number): string {
  const d = keUtc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return keIso(d);
}

export function tanggalSah(iso: unknown): iso is string {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = keUtc(iso);
  return !Number.isNaN(d.getTime()) && keIso(d) === iso;
}

export const tulisTanggal = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(keUtc(iso));

export const tulisHari = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(keUtc(iso));

export const tulisBulan = (ym: string) =>
  new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(keUtc(ym + "-01"));

export const bulanSah = (ym: unknown): ym is string => typeof ym === "string" && tanggalSah(ym + "-01");

export function rentangBulan(ym: string): { dari: string; sampai: string } {
  const [y, m] = ym.split("-").map(Number);
  return { dari: ym + "-01", sampai: keIso(new Date(Date.UTC(y, m, 0))) };
}

export function geserBulan(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  return keIso(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7);
}

/** Senin dari pekan yang memuat tanggal ini. */
export function awalPekan(iso: string): string {
  return tambahHari(iso, -((keUtc(iso).getUTCDay() + 6) % 7));
}

export const selisihHari = (a: string, b: string) => Math.round((+keUtc(b) - +keUtc(a)) / 864e5);

const BULAN: Record<string, number> = {
  jan: 1, januari: 1, feb: 2, februari: 2, mar: 3, maret: 3, apr: 4, april: 4, mei: 5, jun: 6, juni: 6,
  jul: 7, juli: 7, agu: 8, ags: 8, agustus: 8, sep: 9, sept: 9, september: 9, okt: 10, oktober: 10,
  nov: 11, november: 11, des: 12, desember: 12,
};
const NAMA_BULAN = Object.keys(BULAN).sort((a, b) => b.length - a.length).join("|");

export interface TanggalTertulis { iso: string; awal: number; akhir: number }

/**
 * Mencari satu tanggal dalam kalimat. Tanggal tanpa tahun dibaca sebagai yang
 * terakhir lewat, atau yang akan datang bila arah = "depan" (jatuh tempo).
 */
export function cariTanggal(teks: string, acuan: string, arah: "lalu" | "depan" = "lalu"): TanggalTertulis | null {
  const t = teks.toLowerCase();
  const pakai = (m: RegExpMatchArray, iso: string | null): TanggalTertulis | null =>
    iso ? { iso, awal: m.index!, akhir: m.index! + m[0].length } : null;
  let m: RegExpMatchArray | null;

  if ((m = t.match(/\b(\d{4}-\d{2}-\d{2})\b/)) && tanggalSah(m[1])) return pakai(m, m[1]);
  if ((m = t.match(/\bkemarin (?:lusa|dulu)\b/))) return pakai(m, tambahHari(acuan, -2));
  if ((m = t.match(/\bkemarin\b/))) return pakai(m, tambahHari(acuan, -1));
  if ((m = t.match(/\b(?:hari ini|tadi(?: pagi| siang| sore| malam)?)\b/))) return pakai(m, acuan);
  if ((m = t.match(/\bbesok\b/)) && arah === "depan") return pakai(m, tambahHari(acuan, 1));
  if ((m = t.match(/\b(\d{1,3}) hari (?:yang )?lalu\b/))) return pakai(m, tambahHari(acuan, -Number(m[1])));

  const [ty, tm] = acuan.split("-").map(Number);
  const susun = (y: number, b: number, d: number) => {
    const iso = `${y}-${String(b).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return tanggalSah(iso) ? iso : null;
  };
  const tanpaTahun = (b: number, d: number) => {
    const ini = susun(ty, b, d);
    if (arah === "lalu") return ini && ini <= acuan ? ini : susun(ty - 1, b, d);
    return ini && ini >= acuan ? ini : susun(ty + 1, b, d);
  };
  const tahun = (s: string) => (s.length === 2 ? 2000 + Number(s) : Number(s));

  m = t.match(new RegExp(`\\b(?:(?:tanggal|tgl)\\.? )?(\\d{1,2}) (${NAMA_BULAN})(?: (\\d{4}))?\\b`));
  if (m) return pakai(m, m[3] ? susun(Number(m[3]), BULAN[m[2]], Number(m[1])) : tanpaTahun(BULAN[m[2]], Number(m[1])));
  m = t.match(/\b(?:(?:tanggal|tgl)\.? )?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?\b/);
  if (m) return pakai(m, m[3] ? susun(tahun(m[3]), Number(m[2]), Number(m[1])) : tanpaTahun(Number(m[2]), Number(m[1])));
  m = t.match(/\b(?:tanggal|tgl)\.? (\d{1,2})\b/);
  if (m) {
    const d = Number(m[1]);
    // Bulan tanpa tanggal itu (misalnya 31) dilewati ke bulan berikutnya yang memilikinya.
    for (let i = 0; i < 4; i++) {
      const geser = arah === "lalu" ? -i : i;
      const [y, b] = geserBulan(`${ty}-${String(tm).padStart(2, "0")}`, geser).split("-").map(Number);
      const iso = susun(y, b, d);
      if (iso && (arah === "lalu" ? iso <= acuan : iso >= acuan)) return pakai(m, iso);
    }
  }
  return null;
}

/**
 * Membaca saat yang ditanyakan dan mengembalikan hari terakhirnya: "31 desember 2026",
 * "desember 2026", "bulan lalu", "akhir tahun lalu", "2026". Masa berjalan berakhir hari ini.
 */
export function cariSaat(teks: string, acuan: string): TanggalTertulis | null {
  const t = teks.toLowerCase();
  const tgl = cariTanggal(t, acuan);
  if (tgl) return tgl;
  const pakai = (m: RegExpMatchArray, iso: string): TanggalTertulis => ({ iso: iso > acuan && iso.slice(0, 7) === acuan.slice(0, 7) ? acuan : iso, awal: m.index!, akhir: m.index! + m[0].length });
  const ym = acuan.slice(0, 7), y = Number(acuan.slice(0, 4));
  let m: RegExpMatchArray | null;
  if ((m = t.match(/\b(?:akhir )?bulan (?:lalu|kemarin|kemaren|sebelumnya)\b/))) return pakai(m, rentangBulan(geserBulan(ym, -1)).sampai);
  if ((m = t.match(/\b(?:akhir )?tahun (?:lalu|kemarin|kemaren|sebelumnya)\b/))) return pakai(m, `${y - 1}-12-31`);
  if ((m = t.match(new RegExp(`\\b(?:(?:akhir|bulan) ){0,2}(${NAMA_BULAN})(?: (\\d{4}))?\\b`)))) {
    const b = `-${String(BULAN[m[1]]).padStart(2, "0")}`;
    const bulan = m[2] ? m[2] + b : y + b <= ym ? y + b : y - 1 + b;
    return pakai(m, rentangBulan(bulan).sampai);
  }
  if ((m = t.match(/\b(?:akhir )?(?:tahun )?(20\d{2})\b/))) return { ...pakai(m, `${m[1]}-12-31`), iso: Number(m[1]) === y ? acuan : `${m[1]}-12-31` };
  return null;
}
