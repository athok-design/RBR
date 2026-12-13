import { redirect } from 'next/navigation';

// Tarif selisih kini ditetapkan per jenis pekerjaan di halaman Biaya & Pekerjaan.
export default function TarifPage() {
  redirect('/rt/pekerjaan');
}
