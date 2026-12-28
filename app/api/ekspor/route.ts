import { sudahMasuk } from "@/lib/masuk";
import { buatEkspor } from "@/lib/ekspor";
import { bearerSah } from "@/lib/sesi";

export const maxDuration = 60;

export async function GET(req: Request) {
  if (!(await sudahMasuk()) && !bearerSah(req)) return new Response("Ditolak", { status: 401 });
  const x = await buatEkspor();
  return new Response(new Uint8Array(x.isi), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${x.nama}"`,
      "cache-control": "no-store",
    },
  });
}
