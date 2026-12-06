import { formatM2, formatRupiah } from '@/lib/format';
import { hitungTarif } from '@/lib/tarif';

// Kotak perkiraan tarif selisih antara sawah pemohon dan sawah pembantu
export default function TarifEstimate({ sawahPemohon, sawahPembantu, rate, pemohon = 'Pemohon', pembantu = 'Pembantu', compact = false }) {
  if (!sawahPemohon) return <p className="text-sm text-[#59625A]">Pemohon belum memilih bidang sawah, tarif selisih belum bisa dihitung.</p>;
  if (!sawahPembantu) return null;
  if (!rate) return <p className="text-sm text-[#59625A]">Admin belum mengatur tarif aktif, tarif selisih belum bisa dihitung.</p>;
  const t = hitungTarif(sawahPemohon.area_m2, sawahPembantu.area_m2, rate);
  const siapa = t.pembayar === 'pemohon' ? `${pemohon} membayar ke ${pembantu}` : t.pembayar === 'pembantu' ? `${pembantu} membayar ke ${pemohon}` : null;
  if (compact) {
    return (
      <p className="text-sm">
        Tarif selisih: <strong>{formatRupiah(t.nominal)}</strong>{siapa ? ` · ${siapa}` : ' · luas sama'}
      </p>
    );
  }
  return (
    <div className="mt-3 rounded-2xl border border-dashed border-biru/40 bg-biru-muda/40 p-4">
      <p className="text-sm font-semibold uppercase tracking-wide text-[#4A5568]">Perkiraan tarif selisih</p>
      <p className="mt-1 text-[15px]">Sawah {pemohon}: {sawahPemohon.label} · {formatM2(sawahPemohon.area_m2)}</p>
      <p className="text-[15px]">Sawah {pembantu}: {sawahPembantu.label} · {formatM2(sawahPembantu.area_m2)}</p>
      <p className="mt-2 text-xl font-bold text-biru">{formatRupiah(t.nominal)}</p>
      <p className="text-[15px] font-semibold">{siapa || 'Luas sama, tidak ada tarif selisih'}</p>
      <p className="mt-1 text-sm text-[#4A5568]">Selisih {formatM2(t.selisih)} × {formatRupiah(rate.amount)} per {rate.unit}. Sawah yang lebih luas membayar ke sawah yang lebih sempit. Tagihan tercatat otomatis saat kegiatan selesai.</p>
    </div>
  );
}
