import { requireProfile } from '@/lib/session';
import { PageHeader, Card, InfoRow, Notice } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import { updateProfile, uploadAvatar, removeAvatar } from '@/app/actions/rbr';
import Avatar from '@/components/Avatar';
import { WaInput, PasswordInput } from '@/components/FormInputs';
import { changePassword } from '@/app/actions/auth';
import { formatDate, formatM2 } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { ButtonLink } from '@/components/ui';

export const metadata = { title: 'Profil' };

const ROLE = { warga: 'Warga', admin_rt: 'Admin' };

export default async function ProfilPage() {
  const me = await requireProfile();
  const supabase = await createClient();
  const [{ data: rt }, { data: fields }] = await Promise.all([
    me.rt_id ? supabase.from('rt_units').select('hamlet:hamlets(name)').eq('id', me.rt_id).maybeSingle() : Promise.resolve({ data: null }),
    me.role === 'warga' ? supabase.from('farm_fields').select('id, area_m2, status').eq('owner_id', me.id).eq('is_active', true) : Promise.resolve({ data: [] }),
  ]);
  const totalSawah = (fields || []).reduce((n, f) => n + Number(f.area_m2), 0);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Profil saya" />
      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={me.full_name} path={me.avatar_path} size={88} />
          <div className="min-w-0 flex-1">
            <p className="text-xl font-bold">{me.full_name}</p>
            <p className="text-[15px] text-[#4A5568]">{me.role === 'warga' ? `@${me.username}` : me.email}</p>
          </div>
        </div>
        <ActionForm action={uploadAvatar} submitLabel="Unggah foto" submitIcon="upload" resetOnSuccess>
          <label htmlFor="foto" className="label mt-4">Ganti foto profil</label>
          <input id="foto" name="foto" type="file" accept="image/jpeg,image/png,image/webp" required className="input py-2" />
          <span className="hint">JPG, PNG, atau WEBP, maksimal 2 MB. Foto terlihat oleh warga lain di desa.</span>
        </ActionForm>
        {me.avatar_path ? (
          <div className="mt-2"><ActionForm action={removeAvatar} submitLabel="Hapus foto" variant="danger-outline" /></div>
        ) : null}
      </Card>
      <Card>
        <h2 className="text-lg font-bold">Data yang ditetapkan desa</h2>
        <dl className="divide-y divide-garis">
          <InfoRow label="Peran">{ROLE[me.role]}</InfoRow>
          {me.role === 'warga' ? <InfoRow label="NIK">{me.nik}</InfoRow> : null}
          {me.role === 'warga' ? <InfoRow label="Username (untuk masuk)">{me.username}</InfoRow> : <InfoRow label="Email (untuk masuk)">{me.email}</InfoRow>}
          <InfoRow label="Desa">{me.village_name}</InfoRow>
          {rt?.hamlet?.name ? <InfoRow label="Dusun tempat tinggal">{rt.hamlet.name}</InfoRow> : null}
          {me.rt_name ? <InfoRow label="RT / RW">{me.rt_name}</InfoRow> : null}
          <InfoRow label="Terdaftar sejak">{formatDate(me.created_at)}</InfoRow>
        </dl>
        <p className="mt-2 text-sm text-[#59625A]">NIK, peran, desa, dan RT hanya dapat diubah melalui Admin / proses administratif desa.</p>
      </Card>

      {me.role === 'warga' ? (
        <Card className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Data sawah</h2>
              <p className="text-[15px]">{fields?.length ? `${fields.length} bidang · total ${formatM2(totalSawah)}` : 'Belum ada data sawah. Tambahkan agar dapat dipakai dalam tukar jasa.'}</p>
            </div>
            <ButtonLink href="/sawah" variant={fields?.length ? 'secondary' : 'primary'} icon="sprout">{fields?.length ? 'Lihat data sawah' : 'Isi data sawah'}</ButtonLink>
          </div>
        </Card>
      ) : null}

      <Card className="mt-4">
        <details>
          <summary className="min-h-11 cursor-pointer content-center text-lg font-bold text-biru">Ubah data saya</summary>
        <ActionForm action={updateProfile} submitLabel="Simpan profil" submitIcon="check">
          <div className="mt-3 space-y-4">
            <div>
              <label htmlFor="full_name" className="label">Nama tampilan</label>
              <input id="full_name" name="full_name" required minLength={2} maxLength={80} defaultValue={me.full_name} className="input" />
            </div>
            <div>
              <label htmlFor="phone" className="label">Nomor WhatsApp{me.role === 'warga' ? '' : ' (opsional)'}</label>
              <WaInput defaultValue={me.phone || ''} required={me.role === 'warga'} />
              <span className="hint">{me.role === 'warga' ? 'Wajib. Warga desa dapat menghubungi Anda lewat WhatsApp untuk negosiasi tukar jasa.' : 'Ditampilkan ke warga bila diisi.'}</span>
            </div>
          </div>
        </ActionForm>
        </details>
      </Card>
      <Card className="mt-4">
        <details>
          <summary className="min-h-11 cursor-pointer content-center text-lg font-bold text-biru">Ganti kata sandi</summary>
        <ActionForm action={changePassword} submitLabel="Simpan kata sandi baru" submitIcon="check" resetOnSuccess>
          <div className="mt-3 space-y-4">
            <div>
              <label htmlFor="old_password" className="label">Kata sandi sekarang</label>
              <PasswordInput id="old_password" name="old_password" autoComplete="current-password" />
            </div>
            <div>
              <label htmlFor="new_password" className="label">Kata sandi baru</label>
              <PasswordInput id="new_password" name="new_password" minLength={8} autoComplete="new-password" />
              <span className="hint">Minimal 8 karakter.</span>
            </div>
            <div>
              <label htmlFor="new_password2" className="label">Ulangi kata sandi baru</label>
              <PasswordInput id="new_password2" name="new_password2" minLength={8} autoComplete="new-password" />
            </div>
          </div>
        </ActionForm>
        </details>
      </Card>
      {me.role === 'warga' ? <Notice tone="gray" className="mt-4">Lupa kata sandi? Minta Admin membuatkan kata sandi baru.</Notice> : null}
    </div>
  );
}
