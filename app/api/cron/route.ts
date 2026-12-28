import { jalankanJadwal } from "@/lib/jadwal";
import { bearerSah } from "@/lib/sesi";

export const maxDuration = 60;

export async function GET(req: Request) {
  if (!bearerSah(req)) return new Response("Ditolak", { status: 401 });
  const h = await jalankanJadwal();
  return Response.json(h, { status: h.gagal.length ? 500 : 200 });
}
