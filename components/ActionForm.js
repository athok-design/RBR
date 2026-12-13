'use client';

import { useActionState, useEffect, useRef, useState, startTransition } from 'react';
import Icon from './Icon';

/**
 * Formulir yang memanggil Server Action.
 * - Tombol Simpan: SEKALI TEKAN langsung tersimpan (tanpa langkah "Tinjau").
 *   Langkah peninjauan HANYA untuk aksi merusak/berisiko (variant danger / danger-outline),
 *   misalnya hapus permanen, batalkan, atau keluar yang kena ganti rugi.
 * - Isian TIDAK hilang saat validasi gagal (form tidak di-reset otomatis).
 * - Pesan error/berhasil tampil di atas tombol dan dibacakan pembaca layar.
 * - Setelah berhasil: di dalam <details> → panel segera ditutup; di luar <details> →
 *   tombol & isian langsung disembunyikan (tinggal pesan berhasil), kecuali formulir resetOnSuccess.
 */
export default function ActionForm({
  action,
  children,
  submitLabel = 'Simpan',
  submitIcon,
  variant = 'primary',
  confirm,
  confirmLabel,
  className = '',
  buttonClassName = '',
  extraButtons,
  resetOnSuccess = false,
  submitName,
  submitValue,
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [pendingData, setPendingData] = useState(null);
  // true = aksi sekali-jalan sudah berhasil → tombol & isian disembunyikan, tinggal pesan berhasil
  const [done, setDone] = useState(false);
  const formRef = useRef(null);

  // Peninjauan hanya untuk aksi merusak/berisiko. Tombol Simpan biasa langsung jalan.
  const berisiko = variant === 'danger' || variant === 'danger-outline';
  const perluTinjau = berisiko && !!confirm;

  function send(fd) {
    startTransition(() => formAction(fd));
  }

  useEffect(() => {
    if (!state?.ok) return;
    if (resetOnSuccess) formRef.current?.reset();
    const panel = formRef.current?.closest('details');
    if (!panel) {
      // Aksi sekali-jalan (Terima, Setujui, Konfirmasi, Simpan, dll.): sembunyikan isian & tombol segera.
      // Formulir "tambah lagi" (resetOnSuccess) tetap tampil dengan isian kosong.
      if (!resetOnSuccess) setDone(true);
      return;
    }
    // Formulir di dalam panel lipat (<details>): tutup panelnya cepat agar isian langsung hilang.
    const t = setTimeout(() => { panel.open = false; }, 500);
    return () => clearTimeout(t);
  }, [state, resetOnSuccess]);

  function onSubmit(e) {
    e.preventDefault();
    const submitter = e.nativeEvent.submitter;
    const fd = new FormData(e.currentTarget, submitter);
    if (!submitter?.formNoValidate && !e.currentTarget.reportValidity()) return;
    if (perluTinjau) {
      const content = typeof confirm === 'function' ? confirm(fd) : confirm;
      if (content) { setPendingData({ fd, content, label: submitter?.dataset?.confirmLabel }); return; }
    }
    send(fd);
  }

  const btn = {
    primary: 'bg-oranye text-white hover:bg-oranye-tua',
    secondary: 'border-2 border-biru bg-white text-biru hover:bg-biru-muda',
    danger: 'bg-merah text-white hover:bg-[#8C2828]',
    'danger-outline': 'border-2 border-merah bg-white text-merah hover:bg-[#FBEAEA]',
  }[variant];

  return (
    <form ref={formRef} onSubmit={onSubmit} className={className} noValidate={false}>
      {done ? null : children}

      <div aria-live="polite">
        {state?.error ? (
          <p className="mt-3 flex items-start gap-2 rounded-xl border border-merah/30 bg-[#FBEAEA] p-3 font-medium text-merah" role="alert">
            <Icon name="alert" size={20} className="mt-0.5 shrink-0" /> {state.error}
          </p>
        ) : null}
        {state?.ok ? (
          <p className="mt-3 flex items-start gap-2 rounded-xl border border-biru/25 bg-biru-muda p-3 font-medium text-biru-tua">
            <Icon name="check" size={20} className="mt-0.5 shrink-0" /> {state.ok}
          </p>
        ) : null}
      </div>

      {pendingData ? (
        <div className="mt-4 rounded-2xl border-2 border-[#E8C860] bg-kuning p-4" role="dialog" aria-label="Tinjau sebelum menyimpan">
          <p className="mb-2 flex items-center gap-2 font-bold">
            <Icon name="eye" /> Tinjau sebelum melanjutkan
          </p>
          <div className="text-[15px] leading-relaxed">{pendingData.content}</div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                const fd = pendingData.fd;
                setPendingData(null);
                send(fd);
              }}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 font-semibold ${btn}`}
            >
              <Icon name="check" size={18} /> {pendingData.label || confirmLabel || submitLabel}
            </button>
            <button type="button" onClick={() => setPendingData(null)} className="min-h-11 rounded-xl px-4 font-semibold text-biru hover:bg-white/60">
              Periksa lagi
            </button>
          </div>
        </div>
      ) : done ? null : (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="submit"
            name={submitName}
            value={submitValue}
            disabled={pending}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2 font-semibold shadow-sm transition disabled:opacity-60 ${btn} ${buttonClassName}`}
          >
            {pending ? <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : submitIcon ? <Icon name={submitIcon} size={19} strokeWidth={2.2} /> : null}
            {pending ? 'Menyimpan…' : submitLabel}
          </button>
          {extraButtons}
        </div>
      )}
    </form>
  );
}
