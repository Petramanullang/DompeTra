import { Formulir, IsianTransaksi } from "@/components/klien";
import { semuaDompet, semuaKategori } from "@/lib/db";
import { wajibMasuk } from "@/lib/masuk";
import { hariIni } from "@/lib/waktu";
import { simpanTransaksi } from "../../aksi";

export const metadata = { title: "Catat transaksi" };
export default async function Halaman() {
  await wajibMasuk();
  const [dompet, kategori] = await Promise.all([semuaDompet(), semuaKategori()]);
  return <div className="lembar"><h1>Catat transaksi</h1>
    <Formulir aksi={simpanTransaksi} tombol="Simpan"><IsianTransaksi dompet={dompet} kategori={kategori} hariIni={hariIni()} /></Formulir></div>;
}
