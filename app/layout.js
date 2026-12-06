import './globals.css';

export const metadata = {
  title: { default: 'Rakyat Bantu Rakyat', template: '%s · RBR' },
  description: 'Tukar jasa pertanian antarwarga satu desa — gotong royong yang tercatat.',
};

export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#1B5235' };

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
