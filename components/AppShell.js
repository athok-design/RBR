'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import Avatar from './Avatar';
import { LogoMark, Wordmark } from './Illustrations';
import { logout } from '@/app/actions/auth';

// Menu atas (desktop) per peran. Profil tidak di sini — dibuka dari foto profil di pojok kanan atas.
const NAV = {
  warga: [
    { href: '/beranda', label: 'Beranda', icon: 'home' },
    { href: '/cari-bantuan', label: 'Bantu Warga', icon: 'users' },
    { href: '/permintaan', label: 'Permintaan', icon: 'clipboard' },
    { href: '/kewajiban', label: 'Tukar Jasa', icon: 'handshake' },
    { href: '/pembayaran', label: 'Pembayaran', icon: 'swap' },
    { href: '/laporan', label: 'Laporan', icon: 'report' },
  ],
  admin_rt: [
    { href: '/rt', label: 'Ringkasan', icon: 'home' },
    { href: '/rt/kegiatan', label: 'Tukar Jasa', icon: 'handshake', match: ['/rt/kegiatan', '/rt/kewajiban'] },
    { href: '/rt/warga', label: 'Warga & Sawah', icon: 'users', match: ['/rt/warga', '/rt/sawah'] },
    { href: '/rt/pekerjaan', label: 'Biaya & Pekerjaan', icon: 'swap', match: ['/rt/pekerjaan', '/rt/tarif'] },
    { href: '/rt/wilayah', label: 'Wilayah', icon: 'map' },
    { href: '/rt/laporan', label: 'Laporan', icon: 'report' },
  ],
};

// Isi menu tarik-turun di foto profil
const ACCOUNT = {
  warga: [
    { href: '/profil', label: 'Profil saya', icon: 'user' },
    { href: '/sawah', label: 'Data Sawah', icon: 'sprout' },
    { href: '/pembayaran', label: 'Pembayaran', icon: 'swap' },
    { href: '/riwayat', label: 'Riwayat', icon: 'history' },
    { href: '/panduan', label: 'Panduan', icon: 'info' },
  ],
  admin_rt: [
    { href: '/profil', label: 'Profil saya', icon: 'user' },
    { href: '/rt/riwayat', label: 'Riwayat', icon: 'history' },
    { href: '/panduan', label: 'Panduan', icon: 'info' },
  ],
};

// Menu bawah (ponsel). Item `fab` = tombol bulat oranye di tengah.
const MOBILE = {
  warga: [
    { href: '/beranda', label: 'Beranda', icon: 'home' },
    { href: '/cari-bantuan', label: 'Bantu', icon: 'users' },
    { href: '/permintaan/baru', label: 'Buat Baru', icon: 'plus', fab: true },
    { href: '/permintaan', label: 'Permintaan', icon: 'clipboard' },
    { href: '/kewajiban', label: 'Tukar Jasa', icon: 'handshake' },
  ],
  admin_rt: [
    { href: '/rt', label: 'Ringkasan', icon: 'home' },
    { href: '/rt/kegiatan', label: 'Tukar Jasa', icon: 'handshake', match: ['/rt/kegiatan', '/rt/kewajiban'] },
    { href: '/rt/warga', label: 'Warga', icon: 'users', match: ['/rt/warga', '/rt/sawah'] },
    { href: '/rt/pekerjaan', label: 'Biaya', icon: 'swap', match: ['/rt/pekerjaan', '/rt/tarif'] },
    { href: '/rt/laporan', label: 'Laporan', icon: 'report' },
  ],
};

const ROLE_LABEL = { warga: 'Warga', admin_rt: 'Admin' };

// Menu atas tampil sejak layar lg (Warga 5 menu, Admin 6 menu).
// Kelas ditulis lengkap agar terbaca Tailwind.
const BP = {
  warga: { pad: 'pb-24 lg:pb-0', sep: 'lg:block', nav: 'lg:flex', right: 'lg:ml-0', mobileOnly: 'lg:hidden', item: 'px-2.5 text-[15px] xl:px-3.5' },
  admin_rt: { pad: 'pb-24 lg:pb-0', sep: 'lg:block', nav: 'lg:flex', right: 'lg:ml-0', mobileOnly: 'lg:hidden', item: 'px-2.5 text-[15px] xl:px-3.5' },
};

function isActive(pathname, item) {
  const { href, match } = typeof item === 'string' ? { href: item } : item;
  if (match) return match.some((m) => pathname === m || pathname.startsWith(m + '/'));
  if (href === '/rt') return pathname === href;
  if (href === '/permintaan') return pathname === href || (pathname.startsWith('/permintaan/') && pathname !== '/permintaan/baru');
  return pathname === href || pathname.startsWith(href + '/');
}

export default function AppShell({ profile, todoCount = 0, children }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const items = NAV[profile.role] || [];
  const mobileItems = MOBILE[profile.role] || [];
  const konteks = `${profile.rt_name} · ${profile.village_name}`;
  const home = profile.role === 'admin_rt' ? '/rt' : '/beranda';
  const bp = BP[profile.role] || BP.warga;

  // Tutup menu saat pindah halaman, klik di luar, atau tekan Esc
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className={`flex min-h-dvh flex-col ${bp.pad}`}>
      <a href="#isi" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
        Lompat ke isi
      </a>

      <header className="sticky top-0 z-30 bg-biru-tua text-white shadow-lg">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5">
          <Link href={home} className="flex items-center gap-2.5 pr-2" aria-label="Rakyat Bantu Rakyat — beranda">
            <span className="grid size-12 place-items-center rounded-xl bg-white/5"><LogoMark size={42} /></span>
            <Wordmark />
          </Link>
          <span className={`mx-2 hidden h-10 w-px bg-white/25 ${bp.sep}`} />

          <nav className={`hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] ${bp.nav}`} aria-label="Menu utama">
            {items.map((it) => {
              const active = isActive(pathname, it);
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl font-semibold transition ${bp.item} ${
                    active ? 'bg-oranye text-white shadow' : 'text-white/90 hover:bg-white/10'
                  }`}
                >
                  <Icon name={it.icon} size={19} /> {it.label}
                </Link>
              );
            })}
          </nav>

          <div className={`ml-auto flex shrink-0 items-center gap-1.5 ${bp.right}`}>
            <Link href="/notifikasi" className="relative grid size-11 place-items-center rounded-xl hover:bg-white/10" aria-label={`Notifikasi: ${todoCount} belum dibaca`}>
              <Icon name="bell" size={24} />
              {todoCount > 0 ? (
                <span className="absolute right-1 top-1 grid min-w-5 place-items-center rounded-full bg-[#E53935] px-1 text-xs font-bold leading-5">{todoCount > 99 ? '99+' : todoCount}</span>
              ) : null}
            </Link>
            <div ref={boxRef} className="relative">
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                aria-haspopup="menu"
                aria-controls="menu-akun"
                aria-label="Menu akun"
                className="flex items-center gap-1 rounded-full p-1 hover:bg-white/10"
              >
                <Avatar name={profile.full_name} path={profile.avatar_path} size={42} className="border-2 border-white" />
                <Icon name="chevron" size={18} className={`transition ${open ? '-rotate-90' : 'rotate-90'}`} />
              </button>

              {open ? (
                <div
                  id="menu-akun"
                  role="menu"
                  className="absolute right-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-garis bg-white text-teks shadow-xl"
                >
                  <div className="flex items-center gap-3 bg-biru-muda px-4 py-3">
                    <Avatar name={profile.full_name} path={profile.avatar_path} size={46} />
                    <div className="min-w-0">
                      <p className="truncate font-bold">{profile.full_name}</p>
                      <p className="truncate text-sm text-[#4A5568]">{ROLE_LABEL[profile.role]} · {konteks}</p>
                    </div>
                  </div>
                  <div className="max-h-[70vh] overflow-y-auto p-2">
                    <div className={bp.mobileOnly}>
                      {items.map((it) => (
                        <Link key={it.href} href={it.href} role="menuitem" className="flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium hover:bg-biru-muda">
                          <Icon name={it.icon} size={19} className="text-biru" /> {it.label}
                        </Link>
                      ))}
                      <hr className="my-1 border-garis" />
                    </div>
                    {(ACCOUNT[profile.role] || []).map((it) => (
                      <Link key={it.href} href={it.href} role="menuitem" className="flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium hover:bg-biru-muda">
                        <Icon name={it.icon} size={19} className="text-biru" /> {it.label}
                      </Link>
                    ))}
                    <hr className="my-1 border-garis" />
                    <form action={logout}>
                      <button role="menuitem" className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 font-semibold text-merah hover:bg-red-50">
                        <Icon name="logout" size={19} /> Keluar
                      </button>
                    </form>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      {profile.role !== 'warga' ? (
        <div className="border-b border-garis bg-white">
          <p className="mx-auto max-w-6xl px-4 py-2 text-sm">
            <Icon name="shield" size={16} className="mr-1 inline text-oranye" />
            Anda masuk sebagai <strong>{ROLE_LABEL[profile.role]}</strong> — {konteks}
          </p>
        </div>
      ) : null}
      {profile.status === 'suspended' ? (
        <div className="border-b border-[#F2C0C0] bg-[#FBEAEA]">
          <p className="mx-auto max-w-6xl px-4 py-2 text-sm text-merah">
            <Icon name="alert" size={16} className="mr-1 inline" />
            Akun Anda sedang <strong>ditangguhkan Admin</strong>. Anda tetap bisa menyelesaikan utang, ganti rugi, dan tarif selisih, tetapi tidak bisa membuat permintaan atau mendaftar membantu sampai dipulihkan.
          </p>
        </div>
      ) : null}

      <main id="isi" className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:py-7">
        {children}
      </main>

      <footer className="hidden border-t border-garis bg-white sm:block">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-4 text-sm text-[#4A5568]">
          <span className="flex items-center gap-2"><LogoMark size={34} /><Wordmark light={false} small /></span>
          <span className="h-8 w-px bg-garis" />
          <span>Saling Bantu, Desa Maju Bersama</span>
          <span className="ml-auto">© {new Date().getFullYear()} Rakyat Bantu Rakyat</span>
        </div>
      </footer>

      <nav className={`fixed inset-x-0 bottom-0 z-30 border-t border-garis bg-white shadow-[0_-4px_16px_rgba(0,0,0,0.06)] ${bp.mobileOnly}`} aria-label="Menu bawah">
        <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${mobileItems.length}, minmax(0, 1fr))` }}>
          {mobileItems.map((it) => {
            const active = isActive(pathname, it);
            if (it.fab) {
              return (
                <li key={it.href} className="flex justify-center">
                  <Link href={it.href} className="-mt-6 flex flex-col items-center text-[13px] font-semibold text-[#3D4656]" aria-label="Buat permintaan baru">
                    <span className="grid size-16 place-items-center rounded-full border-4 border-white bg-oranye text-white shadow-lg">
                      <Icon name="plus" size={30} strokeWidth={2.6} />
                    </span>
                    {it.label}
                  </Link>
                </li>
              );
            }
            return (
              <li key={it.href} className="p-1">
                <Link
                  href={it.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center text-[13px] font-semibold ${active ? 'text-oranye' : 'text-[#3D4656]'}`}
                >
                  <Icon name={it.icon} size={25} strokeWidth={active ? 2.4 : 1.9} />
                  {it.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
