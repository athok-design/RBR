import AppShell from '@/components/AppShell';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';

export default async function AppLayout({ children }) {
  const profile = await requireProfile();
  // Angka lonceng = notifikasi yang belum dibaca
  const supabase = await createClient();
  // Tandai permintaan yang jadwalnya terlewat sebelum terjadwal sebagai kedaluwarsa
  await supabase.rpc('rbr_expire_overdue');
  const { count } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
  const todoCount = count || 0;
  return <AppShell profile={profile} todoCount={todoCount}>{children}</AppShell>;
}
