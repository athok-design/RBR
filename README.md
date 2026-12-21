# Rakyat Bantu Rakyat (RBR)

Aplikasi web untuk tukar jasa pertanian antarwarga di satu desa. Idenya sederhana: kalau saya dibantu tandur atau panen oleh tetangga, nanti saya gantian membantu di sawah mereka. Selama ini kesepakatan seperti itu cuma diingat-ingat, jadi sering lupa siapa yang masih punya utang tenaga. Lewat aplikasi ini semuanya tercatat.

Proyek ini saya buat untuk tugas UAS mata kuliah Pemrograman Berorientasi Objek (PBO).

- Nama: Muhamad Atho'urrohman Annawas
- NIM: 251101031
- Kelas: TI3A
- Dosen: Dwi Purbo Yuwono, S.Kom., M.Kom.
- Lokasi uji coba: RT 012 RW 003, Desa Sumberagung

Aplikasi bisa dibuka di **https://rbr.unugiri.workers.dev/**

## Teknologi

- Next.js 15 (App Router) dan React 19
- Supabase untuk login, database PostgreSQL, dan penyimpanan file bukti
- Tailwind CSS 4
- Di-hosting di Cloudflare Workers

## Pengguna

Ada dua jenis pengguna.

**Warga** mendaftar sendiri dengan nama dan NIK, lalu masuk pakai username dan kata sandi. Akun baru bisa dipakai setelah diverifikasi Admin. Kalau lupa kata sandi, minta Admin membuatkan yang baru, nanti saat masuk warga diminta menggantinya.

**Admin** (cukup satu orang, misalnya pengurus RT) masuk pakai email. Admin yang memverifikasi warga dan sawah, mengatur jenis pekerjaan beserta tarifnya, dan menangani laporan.

## Cara kerjanya

1. Warga mencatat sawahnya (luas dalam m² atau ha). Admin mengecek luasnya dulu sebelum sawah bisa dipakai. Satu warga satu sawah.
2. Warga yang butuh tenaga membuat permintaan: pilih jenis pekerjaan, tanggal, dan jam. Jumlah orang yang dibutuhkan sudah diatur Admin, misalnya Tandur 7 orang, Panen 8, Matun 10, Daud 4.
3. Warga lain mendaftar untuk membantu. Pemohon memilih siapa yang diterima. Begitu jumlahnya pas, kegiatan langsung terjadwal.
4. Setelah pekerjaan selesai, pemohon menandai siapa saja yang hadir. Dari situ tercatat bahwa pemohon punya utang balasan ke tiap orang yang membantu.
5. Nanti waktu si pembantu gantian butuh tenaga, orang yang masih berutang kepadanya otomatis ikut jadi peserta. Mereka harus konfirmasi hadir paling lambat H-2.
6. Karena luas sawah tiap orang beda, ada uang selisih. Yang sawahnya lebih luas membayar ke yang lebih sempit, sesuai tarif per m² dari Admin. Selisih ini dihitung sekali saja, waktu balasannya lunas.
7. Kalau tidak bisa membalas atau tidak datang, ada ganti rugi yang nominalnya juga ditentukan Admin. Utang balasan yang lewat 120 hari otomatis berubah jadi ganti rugi.
8. Kalau ada masalah (luas sawah tidak sesuai, ada yang tidak mau membalas, dan lain-lain), warga bisa membuat laporan. Peserta yang merasa hadir tapi ditandai tidak hadir juga bisa menyanggah dalam 3 hari. Masalah yang tidak selesai di aplikasi diteruskan ke Lurah untuk diselesaikan secara kekeluargaan.

Aplikasi ini tidak memproses pembayaran. Uang tetap diserahkan langsung, aplikasi hanya mencatat dan penerima menekan tombol konfirmasi kalau uangnya sudah diterima.

## Menjalankan di komputer sendiri

Butuh Node.js versi 18 ke atas.

```bash
git clone https://github.com/athok-design/RBR.git
cd RBR
npm install
npm run dev
```

Lalu buka http://localhost:3000.

Alamat dan key Supabase ada di `lib/config.js`. Key itu jenis publishable yang memang boleh terlihat di browser, karena data sudah dijaga dengan Row Level Security di database. Kalau mau pakai proyek Supabase sendiri, salin `.env.example` jadi `.env.local`, isi alamat dan key-nya, lalu jalankan file SQL di folder `supabase/migrations` secara berurutan.

## Susunan folder

```
app/(auth)        halaman masuk, daftar, lupa sandi
app/(app)         halaman warga (beranda, permintaan, kegiatan, kewajiban, sawah, laporan, profil)
app/(app)/rt      halaman Admin
app/actions       server action yang memanggil fungsi di database
components        komponen tampilan
lib               koneksi Supabase, sesi login, format angka dan tanggal
supabase          file migrasi database
```

## Catatan keamanan

Semua tabel memakai Row Level Security. Warga tidak bisa mengubah data langsung ke tabel, semua perubahan lewat fungsi database yang mengecek dulu siapa penggunanya dan apakah langkahnya sah. NIK tidak bisa dibaca warga lain, dan foto bukti laporan disimpan di bucket privat. Tindakan Admin seperti menghapus data atau menutup utang wajib diberi alasan dan tercatat di log.

Kata sandi akun tidak saya tulis di sini.
