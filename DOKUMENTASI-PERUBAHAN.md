# Dokumentasi Perubahan — Rakyat Bantu Rakyat

Catatan perubahan sesuai panduan `prompt-perbaikan-rbr.md`. Semua aturan ditegakkan di
**database** (fungsi `SECURITY DEFINER`, RLS, dan constraint), bukan hanya di tampilan.
Hanya 2 peran: **Warga** dan **Admin**. Lurah tidak punya akun — laporan diteruskan ke Lurah
sebagai status di dalam aplikasi, keputusannya di luar aplikasi.

Semua perubahan skema bersifat menambah (kolom nullable / `IF NOT EXISTS` / `OR REPLACE`),
tidak ada data lama yang dihapus atau diubah.

---

## A. Tarif selisih & kehadiran

### A1 — Tarif selisih dibebankan sekali
- Selisih luas sawah kini **hanya dihitung dan ditagih sekali**, yaitu saat utang balasan
  benar-benar **dibalas (lunas)** — bukan saat kegiatan bantuan pertama.
- Tarif per jenis pekerjaan di-**kunci (snapshot)** ke utang saat utang lahir. Jika Admin
  mengubah tarif pekerjaan nanti, utang yang sudah ada **tetap** memakai tarif saat itu.

**Contoh tarif (ilustrasi):** jenis pekerjaan *Semprot* ditetapkan **Rp500 / m²**.
- Warga A dibantu di sawah **1.000 m²**; balasannya mengerjakan sawah B seluas **800 m²**.
- Selisih = (1.000 − 800) m² × Rp500 = **Rp100.000**, ditagihkan **sekali** ketika balasan tuntas.
- Bila tarih Semprot kemudian diubah jadi Rp600/m², utang di atas **tidak berubah** (tetap Rp500/m²).

### A2 — Pencatatan kehadiran
- Setelah kegiatan, pemohon menandai siapa yang **hadir**. Yang tidak dicentang ditandai
  **tidak hadir (mangkir)**: tidak menimbulkan utang balasan, dan peserta **balasan** yang
  mangkir dikenai ganti rugi.

### A3 — Pemantauan Admin
- Beranda Admin menampilkan kegiatan yang **lewat >3 hari belum dikonfirmasi** dan daftar
  warga dengan **utang terbanyak / terlama**.

### A4 — Tenggat konfirmasi kehadiran balasan (H-2)
- Peserta balasan wajib mengonfirmasi kehadiran paling lambat **H-2** sebelum tanggal kegiatan.
- Lewat tenggat **tanpa jawaban** → otomatis dianggap **"Tidak bisa"**, kena **ganti rugi**,
  dan slot pesertanya dibuka kembali.
- **Pembebasan** ganti rugi karena tanggal pernah diganti hanya berlaku **sekali per utang**.
  Pembebasan hanya untuk penolakan **aktif** pada permintaan yang tanggalnya pernah diganti;
  kelalaian menjawab sampai tenggat tetap kena ganti rugi.

### A5 — Sanggahan kehadiran
- Peserta yang ditandai **tidak hadir** bisa menekan **"Sanggah: saya sebenarnya hadir"**
  dalam **3 hari** sejak ditandai, dengan **alasan wajib** dan **bukti opsional** (foto/PDF).
- Sanggahan menjadi laporan kategori **Sanggahan kehadiran** yang hanya dibuat sistem
  (tidak muncul di pilihan kategori laporan manual).

### A6 — Dampak & keputusan dalam satu transaksi
- Selama sanggahan ditinjau, konsekuensi terkait (ganti rugi / selisih) **ditahan**.
- Admin memutus sekali jalan:
  - **Peserta benar** → kehadiran dipulihkan (status `overturned`), ganti rugi dibatalkan,
    utang balasan yang seharusnya dicatat **dicatat**; untuk peserta balasan, utangnya
    diselesaikan dan selisih dihitung seperti alur normal.
  - **Pemohon benar** → status tidak hadir **tetap** berlaku.
- **Hapus permanen permintaan ditolak** selama masih ada laporan/sanggahan yang belum selesai
  pada permintaan/kegiatan itu.

---

## B. Sawah, balasan & jatuh tempo

- **B1/B2** — Peserta balasan otomatis hanya dicocokkan untuk **jenis pekerjaan yang sama**.
- **B4** — Luas sawah **dikunci** (tidak bisa diubah warga) selama masih ada keterlibatan aktif.
- **B5** — Satu warga hanya punya **satu** sawah terverifikasi; saat membuat permintaan atau
  mendaftar membantu, sistem **otomatis memakai** sawah terverifikasi itu (tanpa pilih sawah).
- **B3** — Utang balasan punya **masa berlaku** (default **120 hari**, dapat diatur Admin di
  menu *Pekerjaan*). Utang yang lewat tempo otomatis dikonversi menjadi **ganti rugi**.

---

## C. Laporan & akuntabilitas Admin

- **C1** — Laporan dapat **diteruskan ke Lurah** (status `forwarded_lurah`); penyelesaian wajib
  mengisi **hasil**.
- **C2** — Status warga bertambah **Ditangguhkan (suspended)**: warga masih bisa masuk dan
  menjawab/menyanggah, tetapi dibatasi membuat permintaan/mendaftar baru.
- **C3** — Tindakan Admin yang sensitif (menutup/menghapus utang, menghapus permintaan)
  **wajib beralasan** dan dicatat di **log tindakan Admin** (append-only).

---

## D. Keamanan

- Perbaikan alur **lupa sandi** email Admin (callback menerima `code` maupun `token_hash`).
- **Wajib ganti sandi**: setelah sandi direset Admin, warga diarahkan mengganti sandi dulu.
- Celah ubah profil sendiri lewat RLS ditutup; NIK dibuat **unik**.

---

## Istilah

- **Status sawah:** *Belum diverifikasi* → *Dalam pemeriksaan* → *Terverifikasi*. Hanya sawah
  **Terverifikasi** yang bisa dipakai membuat permintaan atau sebagai balasan.
- **Tingkat penyelesaian** (ditampilkan di beranda Admin): perbandingan kegiatan yang sudah
  dikonfirmasi selesai terhadap seluruh kegiatan terjadwal pada periode berjalan.
- **Mangkir:** peserta yang ditandai tidak hadir oleh pemohon.
- **Ganti rugi:** pembayaran pengganti saat peserta balasan tidak membalas / tidak hadir.
- **Selisih:** pembayaran atas selisih luas sawah antara bantuan dan balasannya.

---

## Batasan pengerjaan

Hanya perbaikan pada panduan ini yang dikerjakan. Fitur lain yang tidak disebut **tidak diubah**.
Bagian **"Pengembangan berikutnya"** di bawah **hanya didokumentasikan**, belum diterapkan.

### Pengembangan berikutnya (belum diterapkan)
- Notifikasi otomatis (WhatsApp/email) untuk tenggat H-2 dan hasil sanggahan.
- Dasbor statistik desa (tingkat gotong royong antarwilayah, tren musiman).
- Ekspor rekap utang & ganti rugi ke berkas untuk arsip Lurah.
- Riwayat tarif pekerjaan yang dapat ditelusuri per periode.
