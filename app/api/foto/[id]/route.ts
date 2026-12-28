import { ambil, db } from "@/lib/db";
import { sudahMasuk } from "@/lib/masuk";
import { unduh } from "@/lib/telegram";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await sudahMasuk())) return new Response("Ditolak", { status: 401 });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) return new Response("Tidak ada", { status: 404 });
  const t = await ambil<{ file_id: string | null } | null>(db().from("transactions").select("file_id").eq("id", id).maybeSingle());
  if (!t?.file_id) return new Response("Tidak ada", { status: 404 });
  const { isi, mime } = await unduh(t.file_id);
  return new Response(new Uint8Array(isi), {
    headers: { "content-type": mime, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" },
  });
}
