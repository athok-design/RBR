import { avatarUrl } from '@/lib/config';

export function initials(name = '') {
  return name.split(' ').filter(Boolean).slice(0, 2).map((s) => s[0]).join('').toUpperCase();
}

// Foto profil bulat; bila belum ada foto, tampil inisial nama.
export default function Avatar({ name, path, size = 40, className = '' }) {
  const url = avatarUrl(path);
  const style = { width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.36)) };
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" style={style} className={`shrink-0 rounded-full object-cover ${className}`} />;
  }
  return (
    <span style={style} className={`grid shrink-0 place-items-center rounded-full bg-oranye font-bold text-white ${className}`} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
