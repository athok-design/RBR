'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { HOME_BY_ROLE } from '@/lib/session';
import { pesanError } from '@/lib/errors';

async function origin() {
  const h = await headers();
  return h.get('origin') || `http://${h.get('host')}`;
}

// Warga masuk dengan username, Admin dengan email.
// Akun warga memakai alamat internal <username>@warga.rbr.test (tidak pernah dikirimi email).
export async function login(prev, formData) {
  const id = String(formData.get('identity') || '').trim();
  const password = String(formData.get('password') || '');
  if (!id || !password) return { error: 'Isi username/email dan kata sandi.' };
  const email = id.includes('@') ? id : `${id.toLowerCase()}@warga.rbr.test`;

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (/confirm/i.test(error.message)) return { error: 'Email belum dikonfirmasi. Buka tautan konfirmasi di email Anda.' };
    return { error: 'Username/email atau kata sandi tidak cocok.' };
  }
  const { data: profile } = await supabase.rpc('rbr_my_profile');
  if (!profile || !['active', 'suspended'].includes(profile.status)) redirect('/menunggu-verifikasi');
  redirect(HOME_BY_ROLE[profile.role] || '/');
}

// Pendaftaran warga: nama + NIK (bukti warga desa) + username & kata sandi. Tanpa email.
export async function register(prev, formData) {
  const g = (k) => String(formData.get(k) || '').trim();
  const full_name = g('full_name');
  const nik = g('nik').replace(/\s/g, '');
  const username = g('username').toLowerCase();
  const rt_id = g('rt_id');
  const phone = g('phone');
  const password = String(formData.get('password') || '');
  const password2 = String(formData.get('password2') || '');

  if (full_name.length < 2) return { error: 'Nama lengkap minimal 2 huruf.' };
  if (!/^[0-9]{16}$/.test(nik)) return { error: 'NIK harus 16 digit angka sesuai KTP/KK.' };
  if (!rt_id) return { error: 'Pilih dusun, RW, dan RT tempat tinggal Anda.' };
  if (!/^(\+?62|0)8[0-9]{7,11}$/.test(phone)) return { error: 'Isi Nomor WhatsApp yang aktif, contoh 081234567890.' };
  if (!/^[a-z0-9_.]{3,30}$/.test(username)) return { error: 'Username 3–30 karakter: huruf kecil, angka, titik, atau garis bawah (tanpa spasi).' };
  if (password.length < 8) return { error: 'Kata sandi minimal 8 karakter.' };
  if (password !== password2) return { error: 'Ulangi kata sandi belum sama.' };
  if (formData.get('setuju_aturan') !== 'on') return { error: 'Centang bahwa Anda sudah membaca aturan tarif selisih.' };

  const supabase = await createClient();
  // Peran TIDAK dikirim dari formulir: database selalu membuat peran "warga" berstatus menunggu verifikasi.
  const { error } = await supabase.rpc('rbr_register_warga', {
    p: { full_name, nik, username, password, rt_id, phone },
  });
  if (error) return { error: pesanError(error) };

  const { error: e2 } = await supabase.auth.signInWithPassword({ email: `${username}@warga.rbr.test`, password });
  if (e2) return { ok: 'Akun dibuat. Silakan masuk dengan username Anda setelah diverifikasi Admin.' };
  redirect('/menunggu-verifikasi');
}

export async function forgotPassword(prev, formData) {
  const email = String(formData.get('email') || '').trim();
  if (!email || !email.includes('@')) return { error: 'Isi alamat email Admin.' };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await origin()}/auth/callback?next=/reset-sandi`,
  });
  // Pesan sama untuk email terdaftar maupun tidak (tidak membocorkan data akun)
  return { ok: 'Jika email terdaftar, tautan untuk membuat kata sandi baru sudah dikirim.' };
}

export async function resetPassword(prev, formData) {
  const password = String(formData.get('password') || '');
  const password2 = String(formData.get('password2') || '');
  if (password.length < 8) return { error: 'Kata sandi minimal 8 karakter.' };
  if (password !== password2) return { error: 'Ulangi kata sandi belum sama.' };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: 'Tautan sudah kedaluwarsa. Minta tautan baru dari halaman lupa sandi.' };
  redirect('/');
}

// Ganti kata sandi sendiri (Admin & Warga). Kata sandi lama diperiksa dulu.
export async function changePassword(prev, formData) {
  const oldPw = String(formData.get('old_password') || '');
  const password = String(formData.get('new_password') || '');
  const password2 = String(formData.get('new_password2') || '');
  if (!oldPw) return { error: 'Isi kata sandi sekarang.' };
  if (password.length < 8) return { error: 'Kata sandi baru minimal 8 karakter.' };
  if (password !== password2) return { error: 'Ulangi kata sandi baru belum sama.' };
  if (password === oldPw) return { error: 'Kata sandi baru harus berbeda dari yang sekarang.' };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Sesi berakhir. Silakan masuk lagi.' };
  const { error: e1 } = await supabase.auth.signInWithPassword({ email: user.email, password: oldPw });
  if (e1) return { error: 'Kata sandi sekarang salah.' };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: 'Kata sandi gagal diganti. Coba lagi.' };
  return { ok: 'Kata sandi berhasil diganti. Gunakan kata sandi baru saat masuk berikutnya.' };
}

export async function forcedPasswordChange(prev, formData) {
  const password = String(formData.get('password') || '');
  const password2 = String(formData.get('password2') || '');
  if (password.length < 8) return { error: 'Kata sandi baru minimal 8 karakter.' };
  if (password !== password2) return { error: 'Ulangi kata sandi belum sama.' };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/masuk');
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: 'Kata sandi gagal diganti. Coba lagi.' };
  await supabase.rpc('rbr_password_changed');
  redirect('/');
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/masuk');
}
