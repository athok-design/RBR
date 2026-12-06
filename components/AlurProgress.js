import Icon from './Icon';

// Langkah sederhana tukar jasa, supaya warga tahu sedang di tahap mana
const LANGKAH = ['Cari pembantu', 'Peserta lengkap', 'Dikerjakan', 'Dibalas & lunas'];

export function langkahPermintaan(status) {
  if (['draft', 'open'].includes(status)) return 0;
  if (status === 'selection') return 1;
  if (['scheduled', 'in_progress'].includes(status)) return 2;
  if (status === 'completed') return 3;
  return -1;
}

export default function AlurProgress({ step }) {
  if (step < 0) return null;
  return (
    <ol className="mb-4 grid grid-cols-4 gap-1 rounded-2xl bg-white p-2 shadow-sm" aria-label="Tahap tukar jasa">
      {LANGKAH.map((l, i) => {
        const done = i < step;
        const now = i === step;
        return (
          <li key={l} aria-current={now ? 'step' : undefined}
            className={`flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-center text-xs font-semibold sm:text-sm ${now ? 'bg-oranye text-white' : done ? 'bg-biru-muda text-biru' : 'text-[#8A938A]'}`}>
            <span className={`grid size-7 place-items-center rounded-full ${now ? 'bg-white/25' : done ? 'bg-biru text-white' : 'bg-latar'}`}>
              {done ? <Icon name="check" size={16} /> : i + 1}
            </span>
            {l}
          </li>
        );
      })}
    </ol>
  );
}
