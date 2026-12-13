import { requireProfile } from '@/lib/session';
import { PageHeader, Card } from '@/components/ui';
import { ColorIcon } from '@/components/Illustrations';
import RateInfo from '@/components/RateInfo';
import { createClient } from '@/lib/supabase/server';
import { getWorkTypes } from '@/lib/warga';

export const metadata = { title: 'Panduan' };

const LANGKAH = [
  ['megaphone', 'Cari pembantu', 'Pemohon memilih bidang sawahnya, jenis pekerjaan, dan tanggal. Jumlah orang sudah ditetapkan Admin per jenis pekerjaan. Warga satu desa bisa mendaftar membantu, lalu pemohon memilih peserta tepat sejumlah itu.'],
  ['people', 'Pembantu mendaftar', 'Pembantu memilih sawahnya sendiri yang nanti dibantu balik. Perkiraan tarif selisih langsung tampil. Pemohon menekan Terima (langsung jadi peserta) atau Tolak.'],
  ['check', 'Kerjakan sawah pemohon', 'Pemohon menekan Terima pada pendaftar; begitu jumlah peserta pas, kegiatan otomatis terjadwal pada tanggal permintaan. Peserta yang tidak bisa hadir menekan Tidak bisa hadir. Setelah dikerjakan, pemohon menekan Konfirmasi.'],
  ['tractor', 'Balas & lunasi', 'Setelah kegiatan selesai, pemohon berutang balasan. Saat pembantu membuat permintaan bantuan sendiri, pemohon otomatis masuk sebagai peserta balasan (mengisi 1 dari kuota). Setelah pekerjaan itu dikonfirmasi selesai, tinggal tarif selisih: penerima uang menekan “sudah diterima”, lalu kewajiban selesai.'],
];

const ATURAN = [
  ['Seluruh sawah', 'Bantuan selalu untuk seluruh bidang sawah yang dipilih, tidak separuh.'],
  ['Tarif selisih', 'Luas sawah pemohon dibandingkan dengan sawah tiap pembantu. Selisih luas × tarif Admin; pemilik sawah lebih luas membayar ke pemilik sawah lebih sempit, langsung antarwarga.'],
  ['Tidak bisa membalas', 'Peserta balasan yang menolak jadwal tidak bisa minta ganti tanggal: ia membayar ganti rugi sesuai ketentuan Admin, lalu pemohon memilih pengganti dari pendaftar.'],
  ['Ganti rugi', 'Nominal ditetapkan Admin per jenis pekerjaan. Dibayar langsung ke penerima, lalu penerima menekan “sudah diterima”. Tarif selisih sawah tetap berlaku terpisah.'],
  ['Data sawah', 'Tambahkan sawah setelah akun aktif, di menu Data Sawah (boleh lebih dari satu bidang). Admin dapat mengoreksi luas bila tidak sesuai. Perubahan tersimpan di riwayat.'],
  ['Notifikasi', 'Lonceng di kanan atas menampilkan kabar terbaru: pendaftar, jadwal, dan pembayaran.'],
  ['Masalah', 'Laporkan ke Admin. Admin memeriksa, mencatat mediasi, lalu menutup laporan dengan hasilnya. Catatan tidak dapat diedit; koreksi dicatat sebagai entri baru.'],
  ['Privasi', 'Nomor WhatsApp hanya terlihat oleh Admin dan sesama warga desa yang aktif. Bukti laporan hanya untuk pihak terkait dan Admin.'],
];

export default async function PanduanPage() {
  await requireProfile();
  const rates = await getWorkTypes(await createClient()).catch(() => []);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Panduan Rakyat Bantu Rakyat" subtitle="Aturan dan informasi sistem tukar jasa pertanian antarwarga satu desa." />
      <h2 className="mb-3 text-xl font-bold text-biru">Alur gotong royong (4 langkah)</h2>
      <ol className="grid gap-3 sm:grid-cols-2">
        {LANGKAH.map(([ic, t, d], i) => (
          <li key={t} className="flex gap-4 rounded-2xl border border-garis bg-white p-4 shadow-sm">
            <ColorIcon name={ic} size={52} className="shrink-0" />
            <div>
              <p className="font-bold text-biru"><span className="mr-1 text-oranye">{i + 1}.</span>{t}</p>
              <p className="mt-1 text-[15px] text-[#3D4656]">{d}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-8"><RateInfo rates={rates} /></div>

      <h2 className="mb-3 mt-8 text-xl font-bold text-biru">Aturan penting</h2>
      <Card>
        <dl className="divide-y divide-garis">
          {ATURAN.map(([t, d]) => (
            <div key={t} className="py-3">
              <dt className="font-bold">{t}</dt>
              <dd className="mt-0.5 text-[#3D4656]">{d}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <h2 className="mb-3 mt-8 text-xl font-bold text-biru">Peran</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          ['people', 'Warga', 'Membuat permintaan, ikut membantu, membalas bantuan, dan membuat laporan.'],
          ['report', 'Admin', 'Memverifikasi warga & sawah, mengatur jenis pekerjaan dan tarif, memeriksa kegiatan, serta menangani laporan.'],
        ].map(([ic, t, d]) => (
          <Card key={t}>
            <ColorIcon name={ic} size={44} />
            <p className="mt-2 font-bold text-biru">{t}</p>
            <p className="text-[15px] text-[#3D4656]">{d}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
