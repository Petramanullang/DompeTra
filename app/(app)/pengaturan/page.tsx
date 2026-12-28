import { redirect } from "next/navigation";

// Halaman lama; isinya pindah ke /dompet.
export default function Halaman() {
  redirect("/dompet");
}
