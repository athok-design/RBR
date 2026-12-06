import { requireProfile } from '@/lib/session';
import { PageHeader } from '@/components/ui';
import TabBar, { BIAYA_TABS } from '@/components/TabBar';
import WorkTypesSection from '@/components/WorkTypesSection';

export const metadata = { title: 'Biaya & Pekerjaan' };

export default async function PekerjaanPage() {
  await requireProfile(['admin_rt']);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Biaya & Pekerjaan" subtitle="Tarif selisih sawah, jenis pekerjaan, jumlah orang, dan ganti rugi." />
      <TabBar tabs={BIAYA_TABS} active="/rt/pekerjaan" />
      <WorkTypesSection />
    </div>
  );
}
