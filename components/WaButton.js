import Icon from './Icon';

// Ubah nomor tersimpan (62xxxx / 08xxxx) menjadi tautan wa.me
export function waHref(phone, text) {
  if (!phone) return null;
  let n = String(phone).replace(/\D/g, '');
  if (n.startsWith('0')) n = '62' + n.slice(1);
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export function formatWa(phone) {
  if (!phone) return '';
  const n = String(phone).replace(/\D/g, '');
  return n.startsWith('62') ? '0' + n.slice(2) : n;
}

// Tombol hijau "Chat WA" — membuka WhatsApp dengan pesan pembuka
export default function WaButton({ phone, name, text, small = false, className = '' }) {
  const href = waHref(phone, text);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] font-semibold text-white shadow-sm hover:bg-[#1DA851] ${small ? 'min-h-9 px-3 text-sm' : 'min-h-11 px-4'} ${className}`}
      aria-label={`Chat WhatsApp ${name || ''} (${formatWa(phone)})`.trim()}
    >
      <Icon name="wa" size={small ? 17 : 20} /> {small ? 'Chat WA' : `Chat WA${name ? ` ${name.split(' ')[0]}` : ''}`}
    </a>
  );
}
