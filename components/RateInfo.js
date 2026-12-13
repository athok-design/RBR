import Icon from './Icon';
import { formatRupiah } from '@/lib/format';

// Informasi tarif selisih — kini ditetapkan Admin per jenis pekerjaan.
// Prop `rates`: daftar jenis pekerjaan { name, rate_amount, rate_unit }.
export default function RateInfo({ rates, compact = false }) {
  const list = (rates || []).filter((w) => w.rate_amount != null);
  return (
    <div className="rounded-2xl border border-[#F2D7A6] bg-[#FFF8EC] p-4">
      <p className="flex items-center gap-2 font-bold text-biru">
        <Icon name="info" className="text-oranye" /> Aturan tarif selisih tukar jasa
      </p>
      <p className="mt-1 text-[15px]">
        Luas sawah pemohon dibandingkan dengan sawah tiap pembantu. Selisih luas × tarif per jenis pekerjaan = tarif selisih. Pemilik sawah yang <strong>lebih luas</strong> membayar ke pemilik sawah yang <strong>lebih sempit</strong>, langsung antarwarga.
      </p>
      {list.length ? (
        <div className="mt-2 text-[15px]">
          <p className="font-semibold">Tarif selisih per jenis pekerjaan:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {list.map((w) => <li key={w.name}>{w.name}: <strong>{formatRupiah(w.rate_amount)} per {w.rate_unit}</strong></li>)}
          </ul>
        </div>
      ) : (
        <p className="mt-2 text-[15px]">Tarif selisih ditetapkan Admin untuk tiap jenis pekerjaan.</p>
      )}
      {!compact ? (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-[#3D4656]">
          <li>Pemohon memilih bidang sawahnya saat membuat permintaan. Pembantu memilih sawahnya sendiri saat mendaftar.</li>
          <li>Perkiraan tarif langsung terlihat saat mendaftar. Tagihan tercatat otomatis saat kegiatan selesai; Admin dapat mengoreksi bila ada kesalahan data.</li>
          <li>Perubahan tarif tidak mengubah tagihan yang sudah tercatat.</li>
        </ul>
      ) : null}
    </div>
  );
}
