import Icon from './Icon';
import { formatRupiah, formatDate } from '@/lib/format';
import { RATE_UNIT_LABEL } from '@/lib/labels';

// Informasi tarif & aturan tarif selisih — ditampilkan transparan ke warga
export default function RateInfo({ rate, compact = false }) {
  return (
    <div className="rounded-2xl border border-[#F2D7A6] bg-[#FFF8EC] p-4">
      <p className="flex items-center gap-2 font-bold text-biru">
        <Icon name="info" className="text-oranye" /> Aturan tarif selisih tukar jasa
      </p>
      <p className="mt-1 text-[15px]">
        Tarif acuan saat ini:{' '}
        {rate ? (
          <strong>{formatRupiah(rate.amount)} {RATE_UNIT_LABEL[rate.unit]}</strong>
        ) : (
          <strong>belum ditetapkan Admin</strong>
        )}
        {rate?.activated_at ? <span className="text-sm text-[#6B5A3A]"> · berlaku sejak {formatDate(rate.activated_at)}</span> : null}
      </p>
      {!compact ? (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-[#3D4656]">
          <li>Pemohon memilih bidang sawahnya saat membuat permintaan. Pembantu memilih sawahnya sendiri saat mendaftar.</li>
          <li>Luas kedua sawah dibandingkan. Selisih luas × tarif acuan = tarif selisih. Pemilik sawah yang <strong>lebih luas</strong> membayar ke pemilik sawah yang <strong>lebih sempit</strong>, langsung antarwarga.</li>
          <li>Perkiraan tarif langsung terlihat saat mendaftar. Tagihan tercatat otomatis saat kegiatan selesai; Admin dapat mengoreksi bila ada kesalahan data.</li>
          <li>Perubahan tarif tidak mengubah tagihan yang sudah tercatat.</li>
        </ul>
      ) : null}
    </div>
  );
}
