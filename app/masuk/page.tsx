import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { KUKI, UMUR_SESI, buatSesi, pakaiToken } from "@/lib/sesi";
import { sudahMasuk } from "@/lib/masuk";

export const metadata = { title: "Masuk" };

async function masuk(form: FormData) {
  "use server";
  const token = String(form.get("token") ?? "");
  if (!token || !(await pakaiToken(token))) redirect("/masuk?gagal=1");
  (await cookies()).set(KUKI, buatSesi(), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: UMUR_SESI, path: "/",
  });
  redirect("/");
}

export default async function Masuk({ searchParams }: { searchParams: Promise<{ t?: string; gagal?: string }> }) {
  const { t, gagal } = await searchParams;
  if (await sudahMasuk()) redirect("/");
  // Token baru dipakai setelah tombol ditekan, supaya pratinjau tautan tidak menghabiskannya.
  return (
    <div className="tengah"><div className="struk">
      <h1>Dompetku</h1>
      {typeof t === "string" && t ? (
        <form action={masuk}><input type="hidden" name="token" value={t} /><button>Masuk di perangkat ini</button></form>
      ) : (
        <p>{gagal ? "Tautan ini sudah dipakai atau kedaluwarsa. Minta yang baru: kirim" : "Untuk masuk, kirim"} <code>/web</code> ke bot Telegram kamu, lalu buka tautan yang dibalas.</p>
      )}
    </div></div>
  );
}
