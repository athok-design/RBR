import { notFound, redirect } from 'next/navigation';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { PageHeader, Notice } from '@/components/ui';
import RequestForm from '@/components/RequestForm';
import { saveRequest } from '@/app/actions/rbr';
import { getMyFields, getWorkTypes } from '@/lib/warga';

export const metadata = { title: 'Ubah permintaan' };

export default async function UbahPermintaanPage({ params }) {
  const { id } = await params;
  const me = await requireProfile(['warga']);
  const supabase = await createClient();
  const { data: r } = await supabase.from('requests').select('*, activities(id)').eq('id', id).maybeSingle();
  if (!r || r.requester_id !== me.id) notFound();
  if (!['draft', 'open', 'expired'].includes(r.status) || r.activities?.length) redirect(`/permintaan/${id}`);
  const [fields, workTypes] = await Promise.all([getMyFields(supabase, me.id), getWorkTypes(supabase, { includeId: r.work_type_id })]);
  const published = r.status !== 'draft';
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back={`/permintaan/${id}`} title={published ? 'Ubah permintaan' : 'Lanjutkan draf'} />
      {published ? (
        <Notice tone="yellow" icon="info" className="mb-4">
          Permintaan sudah terbit. {r.status === 'expired' ? 'Permintaan kedaluwarsa. Pilih tanggal dan jam baru, lalu simpan — permintaan terbuka lagi untuk pendaftar.' : 'Anda masih dapat mengubah rincian sebelum memilih peserta.'}
        </Notice>
      ) : null}
      <RequestForm
        action={saveRequest.bind(null, id)}
        initial={r}
        fields={fields} workTypes={workTypes}
        published={published}
      />
    </div>
  );
}
