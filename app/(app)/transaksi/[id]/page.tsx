import { notFound, redirect } from "next/navigation";
import { ambil, db } from "@/lib/db";
import { wajibMasuk } from "@/lib/masuk";

/** Tautan pendek ke satu transaksi: membuka bulannya dengan rincian terpilih. */
export default async function Halaman({ params }: { params: Promise<{ id: string }> }) {
  await wajibMasuk();
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) notFound();
  const t = await ambil<{ occurred_on: string } | null>(db().from("transactions").select("occurred_on").eq("id", id).maybeSingle());
  if (!t) notFound();
  redirect(`/transaksi?bulan=${t.occurred_on.slice(0, 7)}&id=${id}`);
}
