import Link from 'next/link';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { auditText } from '@/lib/labels';
import { formatDateTime } from '@/lib/format';
import { PageHeader, EmptyState } from '@/components/ui';
import Icon from '@/components/Icon';

export const metadata = { title: 'Notifikasi' };

const LINK = {
  request: (id) => `/permintaan/${id}`,
  activity: (id) => `/kegiatan/${id}`,
  obligation: (id) => `/kewajiban/${id}`,
  report: (id) => `/laporan/${id}`,
};
// Kalimat yang ditujukan ke penerima notifikasi (selain ini memakai teks riwayat biasa)
const TEKS = {
  pendaftaran_masuk: 'Ada warga yang mendaftar membantu permintaan Anda',
  pendaftar_diterima: 'Pendaftaran Anda diterima pemohon',
  pendaftar_ditolak: 'Pendaftaran Anda ditolak pemohon',
  jadwal_diajukan: 'Ada rincian kegiatan yang perlu Anda setujui',
  rincian_diubah: 'Rincian kegiatan diubah — mohon setujui ulang',
  kegiatan_terjadwal: 'Kegiatan sudah terjadwal',
  kegiatan_selesai: 'Kegiatan selesai',
  kedaluwarsa: 'Jadwal permintaan Anda terlewat — ganti tanggal atau batalkan',
  kewajiban_tercatat: 'Utang bantuan balasan tercatat — dibalas lewat permintaan bantuan si penerima',
  balasan_ditautkan: 'Anda otomatis masuk sebagai peserta balasan di permintaan bantuan',
  balasan_dikonfirmasi: 'Bantuan balasan sudah dikerjakan',
  ganti_rugi_ditetapkan: 'Bantuan balasan diganti uang ganti rugi — konfirmasi setelah uang diterima',
  peserta_balasan_ganti_rugi: 'Peserta balasan tidak bisa hadir — pilih pengganti dari pendaftar',
  kompensasi_diterima: 'Ganti rugi sudah diterima',
  balasan_dilepas: 'Peserta balasan tidak bisa hadir — pilih pengganti dari pendaftar',
  penyesuaian_ditetapkan: 'Tarif selisih sudah dihitung',
  status_active: 'Akun Anda sudah diverifikasi Admin',
  laporan_dikirim: 'Ada laporan baru dari warga',
};
const ICON = { request: 'clipboard', activity: 'calendar', obligation: 'handshake', report: 'report', profile: 'user' };

export default async function NotifikasiPage() {
  const me = await requireProfile();
  const supabase = await createClient();
  const { data } = await supabase.rpc('rbr_my_notifications', { p_limit: 60 });
  const list = data || [];
  // Halaman dibuka = semua notifikasi dianggap sudah dibaca
  if (list.some((n) => !n.read_at)) await supabase.rpc('rbr_read_notifications');

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Notifikasi" subtitle="Kabar terbaru tentang permintaan, kegiatan, bantuan balasan, dan laporan Anda." />
      {list.length ? (
        <ul className="divide-y divide-garis overflow-hidden rounded-2xl border border-garis bg-white shadow-sm">
          {list.map((n) => {
            const href = LINK[n.object_type]?.(n.object_id) || (me.role === 'admin_rt' ? '/rt' : '/beranda');
            return (
              <li key={n.id}>
                <Link href={href} className={`flex gap-3 px-4 py-3 hover:bg-biru-muda ${n.read_at ? '' : 'bg-oranye-muda/50'}`}>
                  <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-biru-muda text-biru"><Icon name={ICON[n.object_type] || 'bell'} size={20} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold leading-snug">
                      {!n.read_at ? <span className="mr-2 inline-block size-2.5 rounded-full bg-[#E53935] align-middle" aria-label="Baru" /> : null}
                      {TEKS[n.action] || auditText(n.action)}
                    </span>
                    <span className="block text-sm text-[#59625A]">{n.actor_name || 'Sistem'} · {formatDateTime(n.created_at)}</span>
                    {n.note ? <span className="mt-0.5 block text-[15px]">“{n.note}”</span> : null}
                  </span>
                  <Icon name="chevron" size={18} className="mt-3 shrink-0 text-[#8A938A]" />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon="bell" title="Belum ada notifikasi" />
      )}
    </div>
  );
}
