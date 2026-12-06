import Link from 'next/link';
import Icon from './Icon';

// Tab sederhana untuk menu Admin yang menggabungkan dua halaman (mis. Kegiatan + Kewajiban)
export default function TabBar({ tabs, active }) {
  return (
    <nav className="mb-5 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-sm" aria-label="Bagian halaman">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={active === t.href ? 'page' : undefined}
          className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 py-2.5 font-semibold ${active === t.href ? 'bg-biru text-white' : 'text-[#3D453D] hover:bg-biru-muda'}`}
        >
          {t.icon ? <Icon name={t.icon} size={18} /> : null}
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export const TUKAR_JASA_TABS = [
  { href: '/rt/kegiatan', label: 'Kegiatan', icon: 'calendar' },
  { href: '/rt/kewajiban', label: 'Kewajiban', icon: 'handshake' },
];

export const WARGA_SAWAH_TABS = [
  { href: '/rt/warga', label: 'Warga', icon: 'users' },
  { href: '/rt/sawah', label: 'Sawah', icon: 'sprout' },
];

export const BIAYA_TABS = [
  { href: '/rt/tarif', label: 'Tarif selisih', icon: 'swap' },
  { href: '/rt/pekerjaan', label: 'Jenis pekerjaan', icon: 'shovel' },
];
