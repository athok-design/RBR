'use client';

import { useState } from 'react';
import Icon from './Icon';

// Kolom kata sandi dengan tombol mata untuk menampilkan / menyembunyikan isinya
export function PasswordInput({ id, name, autoComplete = 'current-password', minLength, required = true, placeholder }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        type={show ? 'text' : 'password'}
        required={required}
        minLength={minLength}
        autoComplete={autoComplete}
        placeholder={placeholder}
        className="input pr-14"
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
        aria-pressed={show}
        className="absolute inset-y-0 right-1 my-auto grid size-11 place-items-center rounded-lg text-[#4A5568] hover:bg-biru-muda hover:text-biru"
      >
        <Icon name={show ? 'eyeOff' : 'eye'} size={22} />
      </button>
    </div>
  );
}

// NIK: hanya angka, maksimal 16 digit (sesuai KTP/KK), dengan penghitung digit
export function NikInput({ id = 'nik', name = 'nik' }) {
  const [v, setV] = useState('');
  const full = v.length === 16;
  return (
    <>
      <div className="relative">
        <input
          id={id}
          name={name}
          required
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]{16}"
          minLength={16}
          maxLength={16}
          value={v}
          onChange={(e) => setV(e.target.value.replace(/\D/g, '').slice(0, 16))}
          className="input pr-20 font-mono tracking-wider"
          placeholder="16 digit sesuai KTP / KK"
          aria-describedby={`${id}-hint`}
        />
        <span className={`pointer-events-none absolute inset-y-0 right-3 my-auto h-fit text-sm font-semibold ${full ? 'text-ok-tua' : 'text-[#59625A]'}`}>
          {v.length}/16
        </span>
      </div>
      <span id={`${id}-hint`} className="hint">NIK terdiri dari 16 angka. Hanya dilihat Admin untuk memastikan Anda warga desa, tidak ditampilkan ke warga lain.</span>
    </>
  );
}

// Nomor WhatsApp: hanya angka (boleh diawali +)
export function WaInput({ id = 'phone', name = 'phone', defaultValue = '', required = true }) {
  const [v, setV] = useState(defaultValue ? (defaultValue.startsWith('62') ? '0' + defaultValue.slice(2) : defaultValue) : '');
  return (
    <input
      id={id}
      name={name}
      required={required}
      inputMode="tel"
      autoComplete="tel"
      maxLength={16}
      value={v}
      onChange={(e) => setV(e.target.value.replace(/[^0-9+]/g, '').slice(0, 16))}
      pattern="(\+?62|0)8[0-9]{7,11}"
      className="input"
      placeholder="Contoh: 081234567890"
    />
  );
}
