import { redirect } from "next/navigation";

// Halaman lama; isinya pindah ke /kategori.
export default function Halaman() {
  redirect("/kategori");
}
