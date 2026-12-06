// Ilustrasi sawah, gunung, dan rumah (SVG buatan sendiri) untuk sapaan beranda.
export default function HeroIllustration({ className = '' }) {
  return (
    <svg viewBox="0 0 400 180" className={className} aria-hidden="true" preserveAspectRatio="xMaxYMax slice">
      <defs>
        <linearGradient id="langit" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF8EA" stopOpacity="0" />
          <stop offset="1" stopColor="#EAF4E4" />
        </linearGradient>
      </defs>
      <rect width="400" height="180" fill="url(#langit)" />
      <ellipse cx="300" cy="38" rx="34" ry="12" fill="#fff" opacity=".9" />
      <ellipse cx="325" cy="32" rx="22" ry="10" fill="#fff" opacity=".9" />
      <path d="M150 120 L250 40 L330 110 Z" fill="#8FB8A8" />
      <path d="M230 120 L300 60 L400 118 Z" fill="#7AA796" />
      <path d="M0 125 C80 105 160 112 260 100 S380 96 400 100 V180 H0Z" fill="#A9D07A" />
      <g>
        <rect x="292" y="86" width="44" height="26" fill="#E7C9A2" />
        <path d="M286 88 L314 70 L342 88 Z" fill="#9A5B3A" />
        <rect x="308" y="96" width="10" height="16" fill="#7A4A2E" />
      </g>
      <g fill="#3E8A4E">
        <circle cx="360" cy="78" r="18" />
        <circle cx="380" cy="88" r="14" />
        <rect x="358" y="88" width="4" height="22" fill="#6B4A2E" />
        <circle cx="262" cy="92" r="12" />
        <rect x="260" y="98" width="3" height="14" fill="#6B4A2E" />
      </g>
      <path d="M0 140 C90 128 190 132 400 122 V180 H0Z" fill="#8CC063" />
      <g stroke="#5E9C3C" strokeWidth="2" opacity=".8">
        {Array.from({ length: 22 }).map((_, i) => (
          <path key={i} d={`M${20 + i * 18} 178 l-6 -22 M${20 + i * 18} 178 l0 -26 M${20 + i * 18} 178 l6 -22`} />
        ))}
      </g>
    </svg>
  );
}
