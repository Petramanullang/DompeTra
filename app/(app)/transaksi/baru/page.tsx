import { redirect } from "next/navigation";

// Mencatat transaksi kini lewat tombol di setiap halaman.
export default function Halaman() {
  redirect("/transaksi");
}
