/** Membaca pengaturan rahasia. Pesannya menyebut nama yang belum diisi, bukan isinya. */
export function env(nama: string): string {
  const v = process.env[nama]?.trim();
  if (!v) throw new Error(`Pengaturan ${nama} belum diisi`);
  return v;
}
export const appUrl = () => env("APP_URL").replace(/\/+$/, "");
