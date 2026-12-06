import Image from 'next/image';
import { LogoMark, Wordmark } from '@/components/Illustrations';

export default function AuthLayout({ children }) {
  return (
    <div className="min-h-dvh bg-latar">
      <header className="bg-biru-tua text-white">
        <div className="mx-auto flex max-w-xl items-center gap-2.5 px-4 py-3">
          <LogoMark size={42} />
          <Wordmark />
        </div>
      </header>
      <div className="relative h-44 overflow-hidden bg-biru-tua sm:h-52">
        <Image src="/img/hero-petani.jpg" alt="Dua petani berjabat tangan di sawah" fill priority className="object-cover object-center" sizes="100vw" />
        <div className="absolute inset-0 bg-gradient-to-t from-latar via-biru-tua/30 to-biru-tua/50" aria-hidden="true" />
      </div>
      <div className="relative mx-auto -mt-24 max-w-xl px-4 pb-10"><div className="rounded-3xl border border-garis bg-white p-5 shadow-xl sm:p-7">{children}</div></div>
    </div>
  );
}
