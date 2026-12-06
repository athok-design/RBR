import Link from 'next/link';
import Icon, { workIcon } from './Icon';
import { StatusBadge } from './ui';
import { formatRange, formatDateTime, formatArea, formatM2 } from '@/lib/format';
import { REQUEST_STATUS, OBLIGATION_STATUS, REPORT_STATUS, REPORT_CATEGORY, ACTIVITY_STATUS, statusOf } from '@/lib/labels';

export function WorkTile({ type, size = 'md' }) {
  const s = size === 'lg' ? 'size-20' : 'size-14';
  return (
    <span className={`grid ${s} shrink-0 place-items-center rounded-2xl bg-biru-muda text-biru`} aria-hidden="true">
      <Icon name={workIcon(type)} size={size === 'lg' ? 42 : 30} strokeWidth={1.6} />
    </span>
  );
}

// Kartu permintaan: judul, pemohon, tanggal, lokasi, metode ajakan, kapasitas, status, tombol detail
export function RequestCard({ r, showStatus = true, extra }) {
  return (
    <article className="flex gap-3 rounded-2xl border border-garis bg-white p-3.5 shadow-sm sm:gap-4 sm:p-4">
      <WorkTile type={r.work_type} />
      <div className="min-w-0 flex-1">
        <h3 className="text-lg font-bold leading-snug">
          {r.title}
          <span className="font-semibold text-[#4A524A]"> · {r.requester?.full_name || 'Saya'} · {r.rt?.name}</span>
        </h3>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[15px] text-[#3D453D]">
          <span className="inline-flex items-center gap-1.5"><Icon name="calendar" size={17} className="text-biru" />{formatRange(r.date_start, r.date_end)}</span>
          {r.capacity ? <span className="inline-flex items-center gap-1.5"><Icon name="users" size={17} className="text-biru" />Butuh {r.capacity} orang</span> : null}
          {(r.sawah?.area_m2 ?? r.land_m2) ? <span className="inline-flex items-center gap-1.5"><Icon name="sprout" size={17} className="text-biru" />{formatM2(r.sawah?.area_m2 ?? r.land_m2)}</span> : null}
          <span className="inline-flex items-center gap-1.5"><Icon name="pin" size={17} className="text-tanah" />{r.location || 'Lokasi belum diisi'}</span>
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {showStatus ? <StatusBadge status={statusOf(REQUEST_STATUS, r.status)} /> : null}
          {extra}
        </div>
      </div>
      <Link href={`/permintaan/${r.id}`} className="self-center rounded-xl border-2 border-biru px-3 py-2 font-semibold text-biru hover:bg-biru-muda max-sm:hidden">
        Lihat detail <Icon name="chevron" size={16} className="inline" />
      </Link>
      <Link href={`/permintaan/${r.id}`} className="grid size-11 place-items-center self-center text-[#3D453D] sm:hidden" aria-label={`Lihat detail ${r.title}`}>
        <Icon name="chevron" />
      </Link>
    </article>
  );
}

// Kartu kewajiban: asal bantuan, dua pihak, ringkasan kerja, jadwal/status, langkah berikutnya
export function ObligationCard({ o, meId }) {
  const saya = o.obligor_id === meId ? 'Anda membalas' : o.recipient_id === meId ? 'Anda menerima' : null;
  return (
    <Link href={`/kewajiban/${o.id}`} className="block rounded-2xl border border-garis bg-white p-4 shadow-sm transition hover:border-biru/50">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-tanah">Asal: {o.activity?.request?.title}</p>
          <h3 className="text-lg font-bold leading-snug">
            {o.obligor?.full_name} <Icon name="swap" size={18} className="inline text-biru" /> {o.recipient?.full_name}
          </h3>
        </div>
        <StatusBadge status={statusOf(OBLIGATION_STATUS, o.status)} />
      </div>
      <p className="mt-1.5">{o.work_summary}</p>
      <p className="mt-1 text-[15px] text-[#3D453D]">
        <Icon name="calendar" size={16} className="mr-1 inline text-biru" />
        {o.scheduled_at ? formatDateTime(o.scheduled_at) : 'Jadwal belum ditentukan'}
        {saya ? <span className="ml-2 rounded-md bg-biru-muda px-1.5 py-0.5 text-sm font-semibold text-biru-tua">{saya}</span> : null}
      </p>
    </Link>
  );
}

export function ReportCard({ r }) {
  return (
    <Link href={`/laporan/${r.id}`} className="block rounded-2xl border border-garis bg-white p-4 shadow-sm transition hover:border-biru/50">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-tanah">{REPORT_CATEGORY[r.category]}</p>
          <h3 className="font-bold leading-snug">
            Pelapor: {r.reporter?.full_name} {r.rt?.name ? <span className="font-normal text-[#4A524A]">· {r.rt.name}</span> : null}
          </h3>
        </div>
        <StatusBadge status={statusOf(REPORT_STATUS, r.status)} />
      </div>
      <p className="mt-1.5 line-clamp-2 text-[15px] text-[#3D453D]">{r.description}</p>
      <p className="mt-1 text-sm text-[#59625A]">Dikirim {formatDateTime(r.created_at)}</p>
    </Link>
  );
}

export function ActivityRow({ a }) {
  const r = a.request;
  return (
    <Link href={`/kegiatan/${a.id}`} className="flex items-center gap-3 rounded-2xl border border-garis bg-white p-3.5 shadow-sm hover:border-biru/50">
      <WorkTile type={r?.work_type} />
      <div className="min-w-0 flex-1">
        <p className="font-bold">{r?.title} <span className="font-semibold text-[#4A524A]">· {r?.requester?.full_name}</span></p>
        <p className="text-[15px] text-[#3D453D]">{formatDateTime(a.scheduled_at)} · {formatArea(r?.land_area, r?.land_unit)}</p>
        <div className="mt-1.5"><StatusBadge status={statusOf(ACTIVITY_STATUS, a.status)} /></div>
      </div>
      <Icon name="chevron" className="text-[#59625A]" />
    </Link>
  );
}
