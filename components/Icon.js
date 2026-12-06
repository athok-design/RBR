// Ikon garis sederhana (SVG) agar tidak perlu paket ikon tambahan.
const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  clipboard: 'M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1zM8 6H6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-2M9 11h6M9 15h6',
  handshake: 'M2 12l4-4 4 2 3-3 3 1 4 4-3 3M6 8l-4 4 5 5 2-2M9 15l2 2 2-2M12 12l3 3M14 10l3 3',
  report: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 13.5A7 7 0 0 1 22 20',
  plus: 'M12 5v14M5 12h14',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  swap: 'M4 8h13l-3-3M20 16H7l3 3',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 11v6M12 7.5v.5',
  chevron: 'M9 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  check: 'M5 12l5 5 9-10',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  alert: 'M12 3l10 18H2zM12 10v4M12 17.5v.5',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 7v5l3 2',
  pin: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  file: 'M6 3h9l4 4v14H6zM14 3v5h5',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  landmark: 'M3 21h18M5 10v8M9 10v8M15 10v8M19 10v8M2 10l10-6 10 6zM12 2v2',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v4l3 2',
  menu: 'M4 7h16M4 12h16M4 17h16',
  sprout: 'M12 21v-8M12 13c0-4-3-7-8-7 0 4 3 7 8 7zM12 11c0-4 3-7 8-7 0 4-3 7-8 7z',
  wheat: 'M12 21V8M12 12c-2-1-3-3-3-5 2 1 3 3 3 5zM12 12c2-1 3-3 3-5-2 1-3 3-3 5zM12 16c-2-1-3-3-3-5 2 1 3 3 3 5zM12 16c2-1 3-3 3-5-2 1-3 3-3 5zM12 8c-1-1-1.5-3-1-5 1 1 1.5 3 1 5z',
  fruit: 'M8 21a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM16 18a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM8 12c0-3 1-5 4-6M16 10c0-2 1-4 3-5',
  shovel: 'M14 3l7 7M17.5 6.5 9 15M9 15l-3-3-3 6 3 3 6-3z',
  droplet: 'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M3 3l18 18M10.6 5.1A10.9 10.9 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.8 9.8 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
  wa: 'M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.3l-4.5 1.2zM9 8.5c0 3.5 3 6.5 6.5 6.5l1.2-1.6-2.2-1-1 .9a5 5 0 0 1-2.8-2.8l.9-1-1-2.2L9 8.5z',
  map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
};

export default function Icon({ name, size = 20, className = '', strokeWidth = 1.9, title }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      <path d={PATHS[name] || PATHS.dots} />
    </svg>
  );
}

export const WORK_ICON = { olah_lahan: 'shovel', tanam: 'sprout', rawat: 'droplet', panen: 'wheat', lainnya: 'dots' };

// Ikon untuk jenis pekerjaan buatan Admin (dicocokkan dari kata pada namanya)
export function workIcon(type = '') {
  if (WORK_ICON[type]) return WORK_ICON[type];
  const t = String(type).toLowerCase();
  if (/olah|bajak|cangkul|garap/.test(t)) return 'shovel';
  if (/panen|petik|potong|babat/.test(t)) return 'wheat';
  if (/rawat|siram|semprot|pupuk|air|hama|matun|siang/.test(t)) return 'droplet';
  return 'sprout';
}

export function Logo({ size = 34 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M20 34c0-10-6-16-15-17 0 9 6 15 15 17z" fill="#fff" />
      <path d="M20 34c0-11 6-19 16-21 0 10-6 18-16 21z" fill="#CFE8D7" />
      <path d="M20 34V20" stroke="#1B4D31" strokeWidth="1.6" />
    </svg>
  );
}
