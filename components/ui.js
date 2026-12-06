import Link from 'next/link';
import Icon from './Icon';
import { formatDateTime } from '@/lib/format';
import { auditText } from '@/lib/labels';

const TONES = {
  green: 'bg-ok-muda text-ok-tua border-ok/25',
  yellow: 'bg-kuning text-[#6B4E00] border-[#E8C860]',
  red: 'bg-[#FBEAEA] text-merah border-merah/30',
  gray: 'bg-[#EEF0EC] text-[#4A524A] border-[#D6DAD3]',
  brown: 'bg-[#F4ECE4] text-tanah border-tanah/30',
};
const TONE_ICON = { green: 'check', yellow: 'clock', red: 'alert', gray: 'info', brown: 'info' };

// Status selalu berupa teks + ikon; warna hanya penanda tambahan.
export function StatusBadge({ status, className = '' }) {
  if (!status) return null;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-semibold leading-tight ${TONES[status.tone] || TONES.gray} ${className}`}>
      <Icon name={TONE_ICON[status.tone] || 'info'} size={15} strokeWidth={2.2} />
      {status.label}
    </span>
  );
}

export function Card({ children, className = '', as: Tag = 'section' }) {
  return <Tag className={`rounded-2xl border border-garis bg-white p-4 shadow-sm sm:p-5 ${className}`}>{children}</Tag>;
}

export function PageHeader({ title, subtitle, back, action, badge }) {
  return (
    <div className="mb-5">
      {back ? (
        <Link href={back} className="mb-2 inline-flex min-h-11 items-center gap-1 font-semibold text-biru hover:underline">
          <Icon name="back" size={18} /> Kembali
        </Link>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight text-teks sm:text-3xl">{title}</h1>
          {subtitle ? <p className="mt-1 text-[#4A524A]">{subtitle}</p> : null}
          {badge ? <div className="mt-2">{badge}</div> : null}
        </div>
        {action}
      </div>
    </div>
  );
}

export function Notice({ tone = 'green', icon = 'info', title, children, className = '' }) {
  const bg = {
    green: 'bg-biru-muda border-biru/15',
    yellow: 'bg-kuning border-[#E8C860]',
    red: 'bg-[#FBEAEA] border-merah/30',
    gray: 'bg-[#EEF0EC] border-[#D6DAD3]',
  }[tone];
  return (
    <div className={`flex gap-3 rounded-2xl border p-4 ${bg} ${className}`} role={tone === 'red' ? 'alert' : undefined}>
      <Icon name={icon} size={24} className={`mt-0.5 shrink-0 ${tone === 'red' ? 'text-merah' : 'text-biru'}`} />
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className="text-[15px] leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({ icon = 'clipboard', title, children, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#CBD3C8] bg-white/60 px-5 py-8 text-center">
      <Icon name={icon} size={36} className="mx-auto text-biru/70" />
      <p className="mt-2 font-semibold">{title}</p>
      {children ? <p className="mt-1 text-[#4A524A]">{children}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ButtonLink({ href, children, variant = 'primary', icon, className = '' }) {
  const styles = {
    primary: 'bg-oranye text-white hover:bg-oranye-tua shadow-sm',
    secondary: 'border-2 border-biru text-biru bg-white hover:bg-biru-muda',
    ghost: 'text-biru hover:bg-biru-muda',
    danger: 'border-2 border-merah text-merah bg-white hover:bg-[#FBEAEA]',
  }[variant];
  return (
    <Link href={href} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 font-semibold transition ${styles} ${className}`}>
      {icon ? <Icon name={icon} size={20} strokeWidth={2.2} /> : null}
      {children}
    </Link>
  );
}

export function StatCard({ href, icon, label, value, hint }) {
  return (
    <Link href={href} className="group flex items-center gap-3 rounded-2xl border border-garis bg-white p-4 shadow-sm transition hover:border-biru/50 hover:shadow">
      <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-biru-muda text-biru">
        <Icon name={icon} size={26} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-tight">{label}</span>
        <span className="mt-1 inline-flex min-w-10 items-center justify-center rounded-lg bg-biru-muda px-2 text-2xl font-bold text-biru-tua">{value}</span>
        {hint ? <span className="mt-1 block text-sm text-[#59625A]">{hint}</span> : null}
      </span>
      <Icon name="chevron" className="text-[#59625A] group-hover:text-biru" />
    </Link>
  );
}

// Baris informasi label : nilai
export function InfoRow({ label, children }) {
  return (
    <div className="grid grid-cols-1 gap-0.5 py-2 sm:grid-cols-[180px_1fr] sm:gap-3">
      <dt className="text-sm font-semibold text-[#59625A]">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

// Garis waktu: siapa, kapan, apa, catatan ringkas
export function Timeline({ events }) {
  if (!events?.length) return <p className="text-[#59625A]">Belum ada catatan.</p>;
  return (
    <ol className="relative ml-2 border-l-2 border-biru/25">
      {events.map((e) => (
        <li key={e.id} className="mb-4 ml-5 last:mb-0">
          <span className="absolute -left-[7px] mt-1.5 size-3 rounded-full border-2 border-white bg-biru" aria-hidden="true" />
          <p className="font-semibold leading-snug">{auditText(e.action)}</p>
          <p className="text-sm text-[#59625A]">
            {e.actor?.full_name || 'Sistem'} · {formatDateTime(e.created_at)}
          </p>
          {e.note ? <p className="mt-1 text-[15px]">“{e.note}”</p> : null}
        </li>
      ))}
    </ol>
  );
}

export function SectionTitle({ children, action }) {
  return (
    <div className="mb-3 mt-7 flex items-center justify-between gap-3">
      <h2 className="text-xl font-bold">{children}</h2>
      {action}
    </div>
  );
}
