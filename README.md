# Rakyat Bantu Rakyat (RBR)

Sistem informasi tukar jasa pertanian antarwarga dalam satu desa — Proyek UAS.
Next.js (App Router) · Supabase Auth · PostgreSQL + RLS · Supabase Storage · Tailwind CSS v4.

## Menjalankan di komputer

```bash
cd "~/KULIAH S3/PBO/rakyat-bantu-rakyat"
npm install
npm run dev        # buka http://localhost:3000
npm run build      # cek sebelum deploy: harus selesai tanpa error
```

Koneksi ke proyek Supabase `rakyat-bantu-rakyat` sudah diatur di `lib/config.js` (publishable key, aman untuk browser). Untuk proyek lain, salin `.env.example` menjadi `.env.local` lalu isi. Tidak ada `service_role` key di aplikasi.

## Peran & akun

| Peran | Masuk dengan | Keterangan |
|---|---|---|
| Admin | email + kata sandi | Satu akun Admin. Ganti kata sandi di **Profil saya → Ganti kata sandi**. Lupa sandi: tautan dikirim ke email Admin. |
| Warga | username + kata sandi | Daftar sendiri (nama + NIK 16 digit), diverifikasi Admin. Lupa sandi: Admin membuatkan sandi baru (menu **Warga → Atur akun**). |

Kata sandi tidak ditulis di dokumen ini.

## Alur utama

1. **Data sawah** — warga menambah bidang sawah (luas m² atau ha). Admin bisa mengoreksi dengan tombol **Ubah luas**.
2. **Permintaan** — pemohon memilih jenis pekerjaan, bidang sawah, dan tanggal. Jumlah orang ditetapkan Admin per jenis pekerjaan (menu Biaya & Pekerjaan) dan peserta harus tepat sejumlah itu. Permintaan selalu **terbuka** untuk warga satu desa.
3. **Daftar membantu** — pembantu memilih sawahnya sendiri (yang nanti dibantu balik). Perkiraan tarif selisih langsung tampil.
4. **Terima peserta** — pemohon menekan **Terima** pada pendaftar (sampai kuota penuh). Begitu jumlah peserta pas, kegiatan **otomatis terjadwal** pada tanggal & jam permintaan. Peserta yang tidak bisa hadir menekan **Tidak bisa hadir**, lalu pemohon menerima pendaftar lain sebagai pengganti.
5. **Selesai** — pemohon mengonfirmasi pekerjaan sudah dilakukan. Utang bantuan balasan (pemohon → tiap pembantu) otomatis tercatat.
6. **Balasan & selisih** — saat pembantu membuat permintaan bantuan sendiri, semua yang berutang balasan kepadanya otomatis masuk sebagai **peserta balasan** (mengisi kuota, bukan menambah). Bila tidak bisa hadir: kena ganti rugi, kecuali tanggal permintaan pernah diganti (keluar tanpa ganti rugi, utang pindah ke permintaan berikutnya). Setelah pekerjaan itu dikonfirmasi selesai, utang balasan tercatat lunas. Tarif selisih = selisih luas sawah pemohon vs sawah tiap pembantu × tarif Admin; pemilik sawah lebih luas membayar ke yang lebih sempit. Penerima uang menekan “Uang selisih sudah saya terima”.
7. **Ganti rugi** — bila tidak bisa membalas, pengutang membayar ganti rugi yang ditetapkan Admin per jenis pekerjaan (menu Biaya & Pekerjaan). Peserta balasan yang menolak jadwal langsung kena ganti rugi (tidak ada ganti tanggal) dan keluar dari kegiatan; pemohon memilih pengganti. Tarif selisih sawah tetap berlaku terpisah.
8. **Laporan** — 3 kategori (Luas sawah salah, Tidak bisa/tidak mau membalas, Masalah lain) dan 3 status (**Baru → Diproses → Selesai**). Bukti foto/PDF dan tanggapan pihak terkait tetap ada.
9. **Notifikasi** — lonceng di kanan atas.

## Menu Admin

Ringkasan · **Tukar Jasa** (tab Kegiatan & Kewajiban) · **Warga & Sawah** (tab Warga & Sawah) · **Biaya & Pekerjaan** (tab Tarif selisih & Jenis pekerjaan — jumlah orang dan ganti rugi) · Wilayah · Laporan. Dari foto profil: Profil saya, Riwayat, Panduan. Hanya ada **satu tarif aktif**; mengubah tarif = menyimpan angka baru (tarif lama tersimpan sebagai riwayat).

## Akses penuh Admin

Admin dapat **menghapus permanen** permintaan bantuan (beserta kegiatan, pendaftar, utang balasan, laporan terkait), **mengubah & menghapus** data/akun warga, **mengubah & menghapus** bidang sawah, **menandai lunas / menghapus** kewajiban, dan **menghapus** laporan. Setiap penghapusan meminta konfirmasi dulu. Sawah yang masih dipakai di permintaan/kewajiban harus dihapus permintaannya dulu.

## Struktur

```
app/
  (auth)/masuk, daftar, lupa-sandi     Halaman umum
  (app)/beranda, permintaan, kegiatan, kewajiban, laporan, sawah, riwayat, profil   Warga
  (app)/rt/...                         Meja kerja Admin (tarif, pekerjaan, wilayah, dst.)
  actions/                             Server Action (memanggil fungsi RPC database)
components/                            Komponen UI
lib/                                   Klien Supabase, sesi & peran, label status, format
supabase/migrations/                   Skema, RLS, fungsi alur status, storage (0001–0030)
```

## Keamanan (ringkas)

- RLS aktif di semua tabel. Tabel hanya diberi hak **SELECT**; semua perubahan lewat fungsi database (`rbr_*`) yang memeriksa peran, kepemilikan, dan transisi status, lalu mencatat `audit_events`.
- NIK tidak bisa dibaca dari tabel; Admin melihatnya lewat `rbr_admin_warga`. Bukti laporan di bucket privat `bukti-laporan` (URL bertanda tangan 5 menit).
- Aplikasi tidak memproses pembayaran; uang hanya dicatat dan dikonfirmasi penerimanya.

## Sebelum deploy (misalnya ke Vercel)

1. Jalankan `npm run build` di komputer sendiri dan pastikan tanpa error.
2. Di Supabase → **Authentication → URL Configuration**: isi **Site URL** dengan alamat aplikasi (mis. `https://rbr.vercel.app`) dan tambahkan `https://rbr.vercel.app/**` di **Redirect URLs** (biarkan `http://localhost:3000/**` untuk uji lokal). Tanpa ini, tautan lupa sandi Admin kembali ke localhost.
3. Di Vercel, isi Environment Variables `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (nilainya sama dengan di `lib/config.js`).
4. Supabase paket Free **dijeda otomatis bila 7 hari tidak dipakai** — buka aplikasi sesekali menjelang presentasi.
5. Akun warga memakai alamat internal `<username>@warga.rbr.test` yang tidak pernah dikirimi email, jadi pengaturan konfirmasi email tidak memengaruhi warga.
