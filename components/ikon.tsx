const JALUR = {
  rumah: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", transaksi: "M5 8h14l-4-4M19 16H5l4 4", kategori: "M4 4h7v7H4zM17.500 4a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7M4 14h7v6H4zM14 14h6v6h-6z",
  dompet: "M4 7a2 2 0 0 1 2-2h11v3M4 7v10a2 2 0 0 0 2 2h14V8H5.500M16.500 13.500h.01", utang: "M9 4a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7M3 20c0-4 2.500-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 .800 3 3 3 6",
  tambah: "M12 5v14M5 12h14", tutup: "M6 6l12 12M18 6L6 18", kanan: "M9 5l7 7-7 7", kiri: "M15 5l-7 7 7 7",
  bawah: "M6 9l6 6 6-6", cek: "M5 12.500l4.500 4.500L19 7.500", cari: "M10.500 4a6.500 6.500 0 1 1 0 13 6.500 6.500 0 0 1 0-13M15.500 15.500L20 20",
  matahari: "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400",
  bulan: "M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z", keluar: "M14 4H6v16h8M10 12h11M17.500 8.500L21 12l-3.500 3.500", unduh: "M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14",
} as const;
export type NamaIkon = keyof typeof JALUR;
export const Ikon = ({ nama, className = "" }: { nama: NamaIkon; className?: string }) => <svg className={`ikon ${className}`} viewBox="0 0 24 24" aria-hidden><path d={JALUR[nama]} /></svg>;
