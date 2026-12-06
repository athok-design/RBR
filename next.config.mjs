/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Bukti laporan maksimal 5 MB dikirim lewat server action
    serverActions: { bodySizeLimit: '6mb' },
  },
};
export default nextConfig;
