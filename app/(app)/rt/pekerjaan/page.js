import { requireProfile } from '@/lib/session';
import { PageHeader } from '@/components/ui';
import WorkTypesSection from '@/components/WorkTypesSection';

export const metadata = { title: 'Biaya & Pekerjaan' };

export default async function PekerjaanPage() {
  await requireProfile(['admin_rt']);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Biaya & Pekerjaan" subtitle="Jenis pekerjaan, jumlah orang, ganti rugi, dan tarif selisih sawah per jenis pekerjaan." />
      <WorkTypesSection />
    </div>
  );
}
