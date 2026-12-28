import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { KUKI, sesiSah } from "./sesi.ts";

export const sudahMasuk = async () => sesiSah((await cookies()).get(KUKI)?.value);
export async function wajibMasuk() {
  if (!(await sudahMasuk())) redirect("/masuk");
}
