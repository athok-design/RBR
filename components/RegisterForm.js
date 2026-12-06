'use client';

import ActionForm from './ActionForm';
import WilayahSelect from './WilayahSelect';
import { register } from '@/app/actions/auth';
import { PasswordInput, NikInput, WaInput } from './FormInputs';

export default function RegisterForm({ wilayah }) {
  return (
    <ActionForm action={register} submitLabel="Buat akun" submitIcon="user" buttonClassName="w-full">
      <div className="space-y-5">
        <fieldset className="space-y-4">
          <legend className="mb-1 text-lg font-bold text-biru">1. Data diri</legend>
          <div>
            <label htmlFor="full_name" className="label">Nama lengkap</label>
            <input id="full_name" name="full_name" required minLength={2} maxLength={80} autoComplete="name" className="input" />
          </div>
          <div>
            <label htmlFor="nik" className="label">NIK (16 digit)</label>
            <NikInput />
          </div>
          <WilayahSelect wilayah={wilayah} name="rt_id" idPrefix="tinggal" label="Alamat: dusun, RW & RT tempat tinggal" hint="Dusun, RW & RT dikelola Admin. RT/RW tempat tinggal tidak dapat diubah sendiri setelah terdaftar." />
          <div>
            <label htmlFor="phone" className="label">Nomor WhatsApp</label>
            <WaInput />
            <span className="hint">Wajib. Dipakai warga lain untuk menghubungi Anda lewat WhatsApp saat bernegosiasi tukar jasa.</span>
          </div>
        </fieldset>

        <fieldset className="space-y-4 border-t border-garis pt-4">
          <legend className="mb-1 text-lg font-bold text-biru">2. Akun</legend>
          <div>
            <label htmlFor="username" className="label">Username</label>
            <input id="username" name="username" required minLength={3} maxLength={30} pattern="[a-zA-Z0-9_.]{3,30}" autoComplete="username" autoCapitalize="none" spellCheck={false} className="input" placeholder="Contoh: budi.santoso" />
            <span className="hint">Dipakai untuk masuk. 3–30 karakter: huruf, angka, titik, atau garis bawah, tanpa spasi.</span>
          </div>
          <div>
            <label htmlFor="password" className="label">Kata sandi</label>
            <PasswordInput id="password" name="password" minLength={8} autoComplete="new-password" />
            <span className="hint">Minimal 8 karakter.</span>
          </div>
          <div>
            <label htmlFor="password2" className="label">Ulangi kata sandi</label>
            <PasswordInput id="password2" name="password2" minLength={8} autoComplete="new-password" />
          </div>
          <label className="choice">
            <input type="checkbox" name="setuju_aturan" required /> Saya sudah membaca aturan tarif selisih tukar jasa di atas
          </label>
        </fieldset>
      </div>
    </ActionForm>
  );
}
