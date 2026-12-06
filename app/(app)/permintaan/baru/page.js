import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { PageHeader } from '@/components/ui';
import RequestForm from '@/components/RequestForm';
import { saveRequest } from '@/app/actions/rbr';
import { getMyFields, getWorkTypes } from '@/lib/warga';

export const metadata = { title: 'Buat permintaan bantuan' };

export default async function BuatPermintaanPage() {
  const me = await requireProfile(['warga']);
  const supabase = await createClient();
  const [fields, workTypes] = await Promise.all([getMyFields(supabase, me.id), getWorkTypes(supabase)]);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back="/permintaan" title="Buat permintaan bantuan" subtitle="Simpan sebagai draf bila belum lengkap. Ringkasan ditampilkan sebelum diterbitkan." />
      <RequestForm action={saveRequest.bind(null, null)} fields={fields} workTypes={workTypes} />
    </div>
  );
}
