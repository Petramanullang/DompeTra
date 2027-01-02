# Panduan memasang Dompetku

Ikuti dari atas ke bawah. Semua layanan di sini punya paket gratis. Kamu perlu Node.js 22 atau lebih baru; cek dengan `node -v`.

Token dan kunci pada langkah 2 sampai 4 hanya ditulis di berkas `.env.local` dan di pengaturan Vercel. Jangan kirim ke chat mana pun dan jangan unggah ke GitHub. Berkas `.env.local` sudah dikecualikan dari Git.

## 1. Siapkan proyek

Ekstrak `dompetku.zip`, misalnya ke `E:\Code\dompetku`, lalu buka terminal di folder itu:

```
npm install
npm run buat-rahasia
```

Perintah kedua membuat `.env.local` dan mengisi tiga rahasia acak. Baris lain kamu isi pada langkah berikutnya.

## 2. Database di Supabase

1. Buka https://supabase.com/dashboard, masuk, lalu buat proyek baru. Pilih wilayah Singapore. Simpan kata sandi database di pengelola kata sandi kamu.
2. Setelah proyek siap, buka SQL Editor. Salin seluruh isi `supabase/schema.sql`, tempel, lalu jalankan. Hasil yang benar adalah pesan sukses tanpa baris data.
3. Tekan Connect di bagian atas untuk melihat alamat proyek, bentuknya `https://abcd.supabase.co`. Salin ke `SUPABASE_URL`.
4. Buka Settings, lalu API Keys. Salin kunci yang diawali `sb_secret_` ke `SUPABASE_SECRET_KEY`. Jangan tertukar dengan `sb_publishable_`.

## 3. Bot Telegram

1. Di Telegram, buka @BotFather. Pastikan ada tanda terverifikasi.
2. Kirim `/newbot`, tulis nama bot, lalu nama pengguna yang berakhiran `bot`.
3. Salin token yang dibalas ke `TELEGRAM_BOT_TOKEN`.

Pakai bot baru, bukan bot yang sudah dipakai n8n. Satu bot hanya bisa mengirim pesan ke satu tujuan.

`TELEGRAM_OWNER_ID` biarkan kosong dulu.

## 4. Kunci Gemini

1. Buka https://aistudio.google.com/apikey dan masuk dengan akun Google.
2. Tekan Create API key, lalu salin ke `GEMINI_API_KEY`.

Pada paket gratis, Google memakai isi permintaan untuk mengembangkan produknya. Jangan kirim foto yang memuat nomor kartu atau nomor rekening lengkap. Kalau keberatan, aktifkan paket berbayar pada proyek Google kamu.

## 5. Unggah ke GitHub dan Vercel

1. Buat repositori **privat** kosong di GitHub, misalnya `dompetku`. Lalu di terminal:

```
git init -b main
git add .
git status
git commit -m "Versi pertama"
git remote add origin git@github.com:NAMA_AKUN/dompetku.git
git push -u origin main
```

Periksa hasil `git status` sebelum commit: `.env.local` tidak boleh ada di daftar.

2. Buka https://vercel.com/new dan impor repositori itu.
3. Pada bagian Environment Variables, tempel seluruh isi `.env.local`. Hapus baris yang nilainya masih kosong.
4. Tekan Deploy dan tunggu selesai.
5. Salin alamat produksinya, misalnya `https://dompetku-petra.vercel.app`, ke `APP_URL` di `.env.local`. Pakai alamat pendek yang tertulis di bagian Domains, bukan alamat panjang per deployment.

## 6. Hubungkan bot

1. Jalankan:

```
npm run pasang-bot
```

2. Kirim `halo` ke bot kamu. Bot membalas dengan ID Telegram kamu. Salin angkanya ke `TELEGRAM_OWNER_ID` di `.env.local`.
3. Di Vercel, buka Settings, lalu Environment Variables. Tambahkan `APP_URL` dan `TELEGRAM_OWNER_ID` dengan nilai yang sama.
4. Buka Deployments, pilih yang teratas, lalu Redeploy. Pengaturan baru hanya berlaku setelah langkah ini.
5. Periksa semuanya:

```
npm run cek
```

Setiap baris harus berawalan OK. Baris GAGAL menyebut penyebabnya.

## 7. Pengaturan awal

1. Kirim `/web` ke bot dan buka tautannya. Tautan berlaku 10 menit dan sekali pakai. Setelah itu kamu tetap masuk selama 30 hari di perangkat tersebut.
2. Buka halaman Dompet. Isi saldo sekarang setiap dompet, dan ubah daftarnya sesuai dompet kamu. Kantong Jago bisa dibuat sebagai dompet sendiri, misalnya `Jago Makan`.
3. Buka halaman Kategori, pilih kategori, lalu isi anggaran per bulan.
4. Kirim satu foto struk ke bot. Periksa hasilnya, lalu tekan Simpan.

## 8. n8n (opsional)

Rekap mingguan, rekap bulanan, dan pengingat jatuh tempo sudah berjalan dari Vercel, antara pukul 07.00 dan 08.00 WIB. n8n menambahkan dua hal: rekap tepat pukul 06.30, dan backup Excel mingguan ke PC kamu. Keduanya boleh aktif bersamaan, karena setiap rekap hanya terkirim sekali.

1. Pasang Docker Desktop di PC server.
2. Salin folder `n8n` ke PC itu, buka terminal di dalamnya, lalu jalankan `docker compose up -d`.
3. Buka http://localhost:5678 dan buat akun pemilik.
4. Buat workflow baru, pilih Import from File, lalu pilih `dompetku-workflow.json`.
5. Buka node "Kirim rekap dan pengingat". Ganti `GANTI-DENGAN-ALAMAT-WEBSITE` dengan alamat Vercel kamu.
6. Masih di node itu, buat kredensial Header Auth. Isi Name dengan `Authorization`, dan Value dengan `Bearer ` (pakai spasi) diikuti nilai `CRON_SECRET`.
7. Ulangi langkah 5 untuk node "Unduh Excel", lalu pilih kredensial yang sama.
8. Jalankan kedua alur secara manual satu kali. Berkas Excel harus muncul di folder `n8n/backup`.
9. Aktifkan workflow.

## Cara pakai

| Yang dikirim | Hasil |
|---|---|
| Foto struk | Item, pajak, diskon, dan total dibaca, lalu dihitung ulang |
| Foto dengan keterangan `pakai gopay` | Dompet langsung terpilih |
| Screenshot halaman saldo, atau `saldo seabank 350rb` | Saldo dompet diatur ke angka itu; catatan lama tidak menguranginya |
| Screenshot riwayat transaksi | Semua barisnya dibaca sekaligus; yang sudah tercatat dilewati |
| `kopi 18rb gopay` | Pengeluaran |
| `gaji 1,5jt jago` atau `+50rb dari paman` | Pemasukan |
| `pindah 100rb dari jago ke bibit` | Pindah dana, tidak dihitung sebagai pengeluaran |
| `budi utang 50rb buat makan` | Piutang |
| `utang ke andi 200rb jatuh tempo 5 jan` | Utang, dengan pengingat |
| `budi bayar 20rb` atau `bayar utang andi 100rb` | Pembayaran utang |
| `berapa habis buat kopi bulan ini?` | Jawaban dari data kamu |
| `berapa uang di gopay tanggal 31 desember 2026?` atau `saldo akhir bulan lalu` | Saldo pada akhir tanggal, bulan, atau tahun itu |

Untuk membagi tagihan, tekan Bagi tagihan pada hasil foto. Balas `budi, ani` untuk bagi rata, atau `budi 1 3, ani 2` menurut nomor item.

## Bunga harian

Bunga SeaBank dicatat otomatis setiap pagi, dari saldo akhir hari sebelumnya. Kalau bank mengubah suku bunganya, buka halaman Dompet, pilih SeaBank, lalu ganti angkanya; suku bunga baru berlaku mulai hari itu. Bank lain yang mencairkan bunga setiap hari bisa diaktifkan dengan cara yang sama.

## Kalau ada masalah

| Gejala | Yang dilakukan |
|---|---|
| Bot diam | Jalankan `npm run cek`, lihat baris Webhook dan Pemilik bot |
| Bot masih membalas dengan ID kamu | `TELEGRAM_OWNER_ID` belum ada di Vercel, atau belum Redeploy |
| "tabel belum ada" | Jalankan lagi `supabase/schema.sql`; data lama tidak terhapus |
| Kuota Gemini habis | Tunggu, atau catat dengan teks. Catatan teks yang kata kuncinya dikenal tidak memakai AI |
| Model Gemini tidak ditemukan | Isi `GEMINI_MODEL` di Vercel dengan model Flash yang masih tersedia, lalu Redeploy |
| Data tidak bisa dimuat | Buka Supabase. Proyek gratis dijeda setelah seminggu tanpa aktivitas; tekan Restore |
| Alamat website berubah | Perbarui `APP_URL` di dua tempat, Redeploy, lalu `npm run pasang-bot` lagi |

Untuk mengubah kode, jalankan `npm run tes` sebelum push. Vercel memasang versi baru setiap kali kamu push ke `main`.
