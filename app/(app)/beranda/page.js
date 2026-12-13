import Link from 'next/link';
import Image from 'next/image';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { formatDate, formatDateTime } from '@/lib/format';
import { REQUEST_STATUS, REPORT_CATEGORY, statusOf, REPORT_DONE } from '@/lib/labels';
import Icon from '@/components/Icon';
import { ColorIcon } from '@/components/Illustrations';
import { Notice } from '@/components/ui';

export const metadata = { title: 'Beranda' };

const MENU = [
  { href: '/kewajiban', icon: 'tractor', title: 'Tukar Jasa', desc: 'Lihat dan penuhi kewajiban tukar jasa', highlight: true },
  { href: '/permintaan', icon: 'megaphone', title: 'Permintaan Bantuan', desc: 'Buat dan kelola permintaan Anda' },
  { href: '/cari-bantuan', icon: 'people', title: 'Bantu Warga', desc: 'Daftar sebagai pembantu warga lain' },
  { href: '/sawah', icon: 'book', title: 'Data Sawah', desc: 'Luas & lokasi sawah Anda' },
  { href: '/laporan', icon: 'report', title: 'Laporan', desc: 'Laporkan masalah atau ketidaksesuaian' },
  { href: '/riwayat', icon: 'clipboard', title: 'Riwayat', desc: 'Riwayat kegiatan dan bantuan' },
];

const PILL = {
  green: 'bg-ok-muda text-ok-tua',
  yellow: 'bg-kuning text-[#8A5A00]',
  blue: 'bg-[#E3ECFA] text-[#1D4E9E]',
  gray: 'bg-[#EEF0F3] text-[#4A5568]',
  red: 'bg-[#FBEAEA] text-merah',
};

export default async function BerandaPage() {
  const me = await requireProfile(['warga']);
  const supabase = await createClient();

  const { count: jmlSawah } = await supabase.from('farm_fields').select('id', { count: 'exact', head: true }).eq('owner_id', me.id).eq('is_active', true);
  const [dash, myParticipations, myRequests, obligations, reports, villageReqs] = await Promise.all([
    supabase.rpc('rbr_dashboard'),
    supabase
      .from('participants')
      .select('id, consent, activity:activities!inner(id, status, scheduled_at, requester_confirmed_at, request:requests(title))')
      .eq('user_id', me.id)
      .eq('consent', 'pending')
      .in('activity.status', ['awaiting_participant_consent', 'scheduled']),
    supabase
      .from('requests')
      .select('id, title, status, date_start, created_at, applications(status), activities(id, status, requester_confirmed_at, scheduled_at)')
      .eq('requester_id', me.id)
      .neq('status', 'draft')
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('obligations')
      .select('id, status, obligor_id, recipient_id, proposed_by, scheduled_at, work_summary, created_at, obligor:profiles!obligations_obligor_id_fkey(full_name), recipient:profiles!obligations_recipient_id_fkey(full_name)')
      .or(`obligor_id.eq.${me.id},recipient_id.eq.${me.id}`)
      .order('created_at', { ascending: false })
      .limit(5),
    supabase.from('reports').select('id, status, category, created_at').eq('reporter_id', me.id).order('created_at', { ascending: false }).limit(3),
    supabase
      .from('requests')
      .select('id, title, status, date_start, created_at, requester:profiles!requests_requester_id_fkey(full_name)')
      .neq('requester_id', me.id)
      .in('status', ['open', 'selection'])
      .order('created_at', { ascending: false })
      .limit(3),
  ]);
  const d = dash.data || {};

  // ---------- Perlu tindakan ----------
  const todo = [];
  if (!jmlSawah) todo.push({ href: '/sawah', icon: 'sprout', text: 'Tambahkan data sawah Anda', sub: 'Wajib untuk membuat permintaan atau mendaftar membantu' });
  (myRequests.data || []).forEach((r) => {
    const act = r.activities?.[0];
    const baru = (r.applications || []).filter((x) => x.status === 'pending').length;
    if (r.status === 'expired')
      todo.push({ href: `/permintaan/${r.id}`, icon: 'alert', text: `Permintaan kedaluwarsa: ${r.title}`, sub: 'Ganti tanggal atau batalkan' });
    if (['open', 'selection'].includes(r.status) && baru > 0)
      todo.push({ href: `/permintaan/${r.id}`, icon: 'users', text: `Pendaftar baru: ${r.title}`, sub: `${baru} warga menunggu Anda terima/tolak` });
    if (act && act.status === 'scheduled' && new Date(act.scheduled_at) <= new Date())
      todo.push({ href: `/kegiatan/${act.id}`, icon: 'check', text: `Konfirmasi pelaksanaan: ${r.title}`, sub: 'Tekan Konfirmasi bila pekerjaan sudah selesai' });
  });
  (obligations.data || []).forEach((o) => {
    const perlu =
      (['awaiting_confirmation', 'awaiting_recipient_confirmation'].includes(o.status) && o.recipient_id === me.id) ||
      (o.status === 'scheduled' && o.recipient_id === me.id && o.scheduled_at && new Date(o.scheduled_at) <= new Date()) ||
      o.status === 'awaiting_payment' ||
      o.status === 'awaiting_party_consent';
    if (o.status === 'awaiting_schedule' && o.recipient_id === me.id)
      todo.push({ href: '/permintaan/baru', icon: 'plus', text: `${o.obligor?.full_name} berutang balasan kepada Anda`, sub: 'Buat permintaan bantuan — ia otomatis ikut sebagai peserta' });
    if (perlu) todo.push({ href: `/kewajiban/${o.id}`, icon: 'handshake', text: `Kewajiban tukar jasa: ${o.work_summary}`, sub: o.scheduled_at ? formatDateTime(o.scheduled_at) : 'Menunggu' });
  });

  (myParticipations.data || []).forEach((pp) => {
    const act = pp.activity;
    if (act && pp.consent === 'pending') todo.push({ href: `/kegiatan/${act.id}`, icon: 'check', text: `Konfirmasi kehadiran: ${act.request?.title || 'kegiatan'}`, sub: 'Tekan “Bisa” atau “Tidak bisa” pada jadwal kegiatan' });
  });

  // ---------- Aktivitas terbaru (gabungan, urut terbaru) ----------
  const act = [];
  (myRequests.data || []).forEach((r) => {
    const st = statusOf(REQUEST_STATUS, r.status);
    const aktif = ['open', 'selection', 'scheduled', 'in_progress'].includes(r.status);
    act.push({ at: r.created_at, href: `/permintaan/${r.id}`, img: 1, title: `Permintaan Bantuan ${r.title}`, sub: `${st.label} • ${formatDate(r.date_start)}`, dot: aktif ? 'bg-ok' : 'bg-[#9AA3AF]', pill: aktif ? ['Aktif', 'green'] : r.status === 'completed' ? ['Selesai', 'gray'] : ['Dibatalkan', 'red'] });
  });
  (obligations.data || []).forEach((o) => {
    const saya = o.obligor_id === me.id;
    const done = o.status === 'fulfilled';
    act.push({ at: o.created_at, href: `/kewajiban/${o.id}`, img: 2, title: 'Kewajiban Tukar Jasa', sub: saya ? `Untuk: ${o.recipient?.full_name}` : `Dari: ${o.obligor?.full_name}`, dot: 'bg-oranye', pill: done ? ['Selesai', 'gray'] : ['Menunggu', 'yellow'] });
  });
  (reports.data || []).forEach((r) => {
    const closed = REPORT_DONE.includes(r.status);
    act.push({ at: r.created_at, href: `/laporan/${r.id}`, img: 3, title: 'Laporan Masalah', sub: REPORT_CATEGORY[r.category], dot: 'bg-[#6B7A3A]', pill: closed ? ['Selesai', 'gray'] : ['Diproses', 'blue'] });
  });
  (villageReqs.data || []).forEach((r) =>
    act.push({ at: r.created_at, href: `/permintaan/${r.id}`, img: 1, title: `Permintaan ${r.title} · ${r.requester?.full_name}`, sub: `Pendaftaran dibuka • ${formatDate(r.date_start)}`, dot: 'bg-ok', pill: ['Terbuka', 'green'] })
  );
  const aktivitas = act.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 4);

  const stats = [
    { icon: 'people', value: d.warga_aktif ?? '—', label: 'Warga Aktif', short: 'Warga' },
    { icon: 'handshake', value: d.kegiatan ?? '—', label: 'Kegiatan Bantuan', short: 'Kegiatan' },
    { icon: 'check', value: d.kewajiban_saya ?? '—', label: 'Kewajiban Saya', short: 'Kewajiban' },
    { icon: 'star', value: d.tingkat_penyelesaian == null ? '—' : `${d.tingkat_penyelesaian}%`, label: 'Tingkat Penyelesaian', short: 'Selesai' },
  ];

  return (
    <div className="space-y-7">
      {/* ---------- Hero ---------- */}
      <section className="relative -mx-4 -mt-5 sm:mx-0 sm:mt-0">
        <div className="relative overflow-hidden bg-biru-tua sm:rounded-3xl">
          <Image
            src="/img/hero-petani.jpg"
            alt="Dua petani berjabat tangan di sawah"
            width={582}
            height={260}
            priority
            className="absolute inset-y-0 right-0 h-full w-[62%] object-cover object-center sm:w-[58%]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-biru-tua via-biru-tua/90 via-45% to-transparent" aria-hidden="true" />
          <div className="absolute inset-0 bg-gradient-to-b from-biru-tua via-biru-tua/55 via-40% to-transparent" aria-hidden="true" />
          <div className="relative max-w-[62%] px-5 pb-16 pt-7 sm:max-w-[55%] sm:px-9 sm:pb-24 sm:pt-10">
            <p className="mb-2 text-sm font-semibold text-white/80">Halo, {me.full_name.split(' ')[0]} · {me.rt_name}</p>
            <h1 className="text-[26px] font-extrabold leading-tight text-[#CFE0FF] sm:text-[40px]">
              Bersama Membangun <span className="text-white">Desa Lebih</span> <span className="text-oranye">Sejahtera</span>
            </h1>
            <p className="mt-2 text-[15px] text-white/90 sm:text-lg">Saling bantu, saling dukung untuk pertanian yang lebih maju</p>
            <Link href="/permintaan/baru" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-oranye px-5 py-3 font-bold text-white shadow-lg hover:bg-oranye-tua sm:text-lg">
              Buat Permintaan Bantuan <Icon name="arrow" size={20} strokeWidth={2.4} />
            </Link>
          </div>
        </div>

        {/* Bar statistik yang menumpuk di bawah hero */}
        <div className="relative z-10 mx-3 -mt-10 grid grid-cols-4 rounded-2xl bg-white p-2 shadow-xl sm:mx-8 sm:-mt-14 sm:p-4">
          {stats.map((s, i) => (
            <div key={s.label} className={`flex flex-col items-center gap-1 px-1 py-1.5 text-center sm:flex-row sm:gap-4 sm:px-5 sm:text-left ${i ? 'border-l border-garis' : ''}`}>
              <ColorIcon name={s.icon} size={44} className="size-8 sm:size-12" />
              <div>
                <p className="text-lg font-extrabold leading-none text-biru sm:text-3xl">{s.value}</p>
                <p className="mt-1 text-xs text-[#4A5568] sm:text-[15px]">
                  <span className="sm:hidden">{s.short}</span>
                  <span className="hidden sm:inline">{s.label}</span>
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- Perlu tindakan ---------- */}
      {todo.length ? (
        <section id="perlu-tindakan" className="scroll-mt-24">
          <h2 className="mb-3 flex items-center gap-2 text-xl font-bold text-biru">
            <Icon name="bell" className="text-oranye" /> Perlu tindakan ({todo.length})
          </h2>
          <ul className="grid gap-2 md:grid-cols-2">
            {todo.map((t, i) => (
              <li key={i}>
                <Link href={t.href} className="flex items-center gap-3 rounded-2xl border border-[#F2D7A6] bg-[#FFF8EC] p-3.5 hover:shadow">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-oranye text-white"><Icon name={t.icon} size={20} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold leading-snug">{t.text}</span>
                    <span className="block text-sm text-[#6B5A3A]">{t.sub}</span>
                  </span>
                  <Icon name="chevron" className="text-oranye" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <span id="perlu-tindakan" />
      )}

      {/* ---------- Menu utama ---------- */}
      <section>
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-2xl font-extrabold text-biru"><Icon name="sprout" size={26} className="text-ok" /> Menu Utama</h2>
            <p className="text-[15px] text-[#4A5568]">Akses fitur utama untuk mendukung gotong royong pertanian</p>
          </div>
          <Link href="/panduan" className="hidden shrink-0 items-center gap-1 text-sm font-semibold text-biru hover:underline sm:flex">Lihat Semua <Icon name="arrow" size={16} /></Link>
        </div>
        <ul className="grid grid-cols-3 gap-3 lg:grid-cols-6">
          {MENU.map((m) => (
            <li key={m.href}>
              <Link
                href={m.href}
                className={`group flex h-full flex-col items-center rounded-2xl p-3 text-center shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-5 ${
                  m.highlight ? 'bg-biru-tua text-white' : 'border border-garis bg-[#FFFCF7] text-teks'
                }`}
              >
                <ColorIcon name={m.icon} size={64} className="size-11 sm:size-16" />
                <span className={`mt-2 font-bold leading-tight sm:text-lg ${m.highlight ? '' : 'text-biru'}`}>{m.title}</span>
                <span className={`mt-1 hidden text-sm leading-snug sm:block ${m.highlight ? 'text-white/85' : 'text-[#4A5568]'}`}>{m.desc}</span>
                <span className={`mt-3 hidden size-9 place-items-center rounded-full sm:grid ${m.highlight ? 'bg-white text-biru' : 'bg-biru-muda text-biru'}`}>
                  <Icon name="arrow" size={18} strokeWidth={2.4} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* ---------- Aktivitas terbaru + Gotong royong ---------- */}
      <section className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xl font-extrabold text-biru"><Icon name="clock" /> Aktivitas Terbaru</h2>
            <Link href="/riwayat" className="flex items-center gap-1 text-sm font-semibold text-biru hover:underline">Lihat Semua <Icon name="arrow" size={16} /></Link>
          </div>
          {aktivitas.length ? (
            <ul className="divide-y divide-garis rounded-2xl border border-garis bg-white">
              {aktivitas.map((a, i) => (
                <li key={i}>
                  <Link href={a.href} className="flex items-center gap-3 p-3 hover:bg-[#FFFAF2]">
                    <Image src={`/img/aktivitas-${a.img}.jpg`} alt="" width={100} height={44} className="h-14 w-24 shrink-0 rounded-xl object-cover sm:w-28" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{a.title}</span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-sm text-[#4A5568]">
                        <span className={`size-2.5 shrink-0 rounded-full ${a.dot}`} aria-hidden="true" />
                        <span className="truncate">{a.sub}</span>
                      </span>
                    </span>
                    <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${PILL[a.pill[1]]}`}>{a.pill[0]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl border border-dashed border-garis bg-white p-5 text-center text-[#4A5568]">Belum ada aktivitas. Mulai dengan membuat permintaan bantuan.</p>
          )}
        </div>

        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#FFF4E2] to-[#FDE7C9] p-5 shadow-sm sm:p-6">
          <Image src="/img/gotong-royong.jpg" alt="" width={148} height={125} className="pointer-events-none absolute bottom-0 right-0 w-[44%] max-h-full object-contain object-right-bottom opacity-95 sm:h-full sm:w-[48%] sm:object-cover sm:object-center [mask-image:linear-gradient(to_right,transparent,black_40%)]" />
          <div className="relative max-w-[60%]">
            <ColorIcon name="handshake" size={56} />
            <h2 className="mt-1 text-2xl font-extrabold leading-tight text-biru">Gotong Royong, Kunci Desa Maju</h2>
            <p className="mt-2 text-[15px] text-[#3D4656]">Mari bersama wujudkan desa yang lebih kuat melalui semangat saling membantu.</p>
            <Link href="/panduan" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-oranye px-4 font-bold text-white hover:bg-oranye-tua">
              Pelajari Lebih Lanjut <Icon name="arrow" size={18} />
            </Link>
          </div>
        </div>
      </section>

      <Notice tone="yellow" icon="info">
        Tidak bisa membalas? Bayar ganti rugi sesuai ketentuan Admin. Pembayaran langsung antarwarga; penerima mengonfirmasi sebelum kewajiban ditutup.
      </Notice>
    </div>
  );
}
