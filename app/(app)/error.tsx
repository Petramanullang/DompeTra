"use client";
export default function Galat({ reset }: { reset: () => void }) {
  return <div className="lembar"><h1>Data tidak bisa dimuat</h1>
    <p style={{ margin: ".75rem 0 1rem" }}>Proyek Supabase mungkin sedang dijeda, atau kuncinya belum benar. Jalankan <code>npm run cek</code> untuk melihat penyebabnya.</p>
    <button onClick={reset}>Muat ulang</button></div>;
}
