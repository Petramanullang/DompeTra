import { ambil, batalKlaim, db, klaimSekali, utangTerbuka } from "./db.ts";
import { chatPemilik } from "./bot.ts";
import { rekapBulanan, rekapMingguan } from "./laporan.ts";
import { esc, kirim } from "./telegram.ts";
import { rupiah } from "./uang.ts";
import { awalPekan, geserBulan, hariIni, selisihHari, tambahHari, tulisTanggal } from "./waktu.ts";

async function sekali(key: string, buat: () => Promise<string>): Promise<boolean> {
  if (!(await klaimSekali(key))) return false;
  try {
    await kirim(chatPemilik(), await buat());
    return true;
  } catch (e) {
    await batalKlaim(key); // supaya jadwal berikutnya mencoba lagi
    throw e;
  }
}

/**
 * Aman dipanggil berkali-kali, dari Vercel maupun n8n: tiap rekap hanya terkirim sekali.
 * Rekap yang terlewat masih dikirim dalam beberapa hari sesudahnya.
 */
export async function jalankanJadwal(kini = hariIni()): Promise<{ terkirim: string[]; gagal: string[] }> {
  const terkirim: string[] = [], gagal: string[] = [];
  const tugas: [string, () => Promise<string>][] = [];

  // Bunga lebih dulu, supaya ikut terhitung di rekap.
  try { if (await ambil<number>(db().rpc("accrue_interest", { p_today: kini }))) terkirim.push(`bunga:${kini}`); }
  catch (e) { console.error("Bunga gagal:", e instanceof Error ? e.message : e); gagal.push("bunga"); }

  const senin = awalPekan(kini);
  if (selisihHari(senin, kini) <= 2) tugas.push([`mingguan:${senin}`, () => rekapMingguan(tambahHari(senin, -7))]);
  if (Number(kini.slice(8)) <= 5) {
    const ym = geserBulan(kini.slice(0, 7), -1);
    tugas.push([`bulanan:${ym}`, () => rekapBulanan(ym)]);
  }
  for (const u of await utangTerbuka()) {
    if (!u.due_on) continue;
    const sisa = selisihHari(kini, u.due_on);
    const tahap = sisa > 3 ? null : sisa > 0 ? "dekat" : sisa === 0 ? "hari-ini" : "lewat";
    if (!tahap) continue;
    const kapan = sisa > 0 ? `${sisa} hari lagi` : sisa === 0 ? "hari ini" : `sejak ${tulisTanggal(u.due_on)}`;
    tugas.push([`tempo:${u.id}:${u.due_on}:${tahap}`, async () => u.direction === "i_owe"
      ? `<b>Utang jatuh tempo ${kapan}</b>\nKamu berutang ${rupiah(u.remaining)} kepada ${esc(u.person)}.`
      : `<b>Piutang jatuh tempo ${kapan}</b>\n${esc(u.person)} berutang ${rupiah(u.remaining)} kepada kamu.`]);
  }
  for (const [key, buat] of tugas) {
    try { if (await sekali(key, buat)) terkirim.push(key); }
    catch (e) { console.error("Jadwal gagal:", key, e instanceof Error ? e.message : e); gagal.push(key); }
  }

  const lama = (hari: number) => new Date(Date.now() - hari * 864e5).toISOString();
  await ambil(db().from("telegram_updates").delete().lt("received_at", lama(7)));
  await ambil(db().from("login_tokens").delete().lt("expires_at", lama(0)));
  await ambil(db().from("drafts").delete().neq("status", "saved").lt("created_at", lama(30)));
  return { terkirim, gagal };
}
