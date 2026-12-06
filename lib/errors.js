// Mengubah error Supabase menjadi pesan yang aman & mudah dipahami.
// Pesan dari fungsi database (kode P0001) sudah berbahasa Indonesia.
// Detail teknis lain tidak ditampilkan ke pengguna.
export function pesanError(error) {
  if (!error) return null;
  if (error.code === 'P0001' && error.message) return error.message;
  if (error.code === '42501') return 'Akses ditolak untuk tindakan ini.';
  if (error.code === '23505') return 'Data yang sama sudah tercatat.';
  if (error.code === '23514') return 'Ada isian yang tidak sesuai ketentuan. Periksa kembali formulir.';
  if (error.message && /fetch|network/i.test(error.message)) return 'Gagal terhubung ke server. Periksa jaringan lalu coba lagi.';
  console.error('[RBR]', error);
  return 'Terjadi kendala saat menyimpan. Silakan coba lagi.';
}
