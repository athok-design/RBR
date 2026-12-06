// Ikon berwarna & logo RBR (SVG buatan sendiri, mengikuti gaya mockup).

export function LogoMark({ size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M6 22 24 7l18 15" fill="none" stroke="#F07A1A" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M11 20v20a2 2 0 0 0 2 2h22a2 2 0 0 0 2-2V20" fill="#fff" stroke="#F07A1A" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="18" cy="26" r="3.4" fill="#2F6FD6" />
      <circle cx="30" cy="26" r="3.4" fill="#F07A1A" />
      <circle cx="24" cy="23.5" r="3.8" fill="#123A6B" />
      <path d="M12.5 41c0-5 2.6-8.4 5.5-8.4s5.5 3.4 5.5 8.4z" fill="#2F6FD6" />
      <path d="M24.5 41c0-5 2.6-8.4 5.5-8.4s5.5 3.4 5.5 8.4z" fill="#F07A1A" />
      <path d="M17.5 41c0-6 3-9.8 6.5-9.8s6.5 3.8 6.5 9.8z" fill="#123A6B" />
    </svg>
  );
}

export function Wordmark({ light = true, small = false }) {
  return (
    <span className={`flex flex-col font-extrabold leading-[1.05] ${small ? 'text-base' : 'text-lg sm:text-xl'}`}>
      <span className={light ? 'text-white' : 'text-biru'}>Rakyat</span>
      <span className="text-oranye">Bantu Rakyat</span>
    </span>
  );
}

const IC = {
  tractor: (
    <>
      <rect x="10" y="22" width="22" height="12" rx="2" fill="#F07A1A" />
      <path d="M14 22V12h12l4 10" fill="#FFB25E" stroke="#123A6B" strokeWidth="2" strokeLinejoin="round" />
      <path d="M17 14h7l2.5 8H17z" fill="#BFE3FF" />
      <rect x="32" y="26" width="12" height="8" rx="2" fill="#F07A1A" />
      <rect x="40" y="18" width="3" height="8" fill="#123A6B" />
      <circle cx="17" cy="38" r="7" fill="#123A6B" /><circle cx="17" cy="38" r="3" fill="#FFB25E" />
      <circle cx="39" cy="40" r="5" fill="#123A6B" /><circle cx="39" cy="40" r="2" fill="#FFB25E" />
    </>
  ),
  megaphone: (
    <>
      <path d="M8 20h8l18-10v28L16 28H8z" fill="#F07A1A" stroke="#C85A06" strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="6" y="19" width="8" height="10" rx="2" fill="#123A6B" />
      <path d="M14 28l3 10h5l-3-10" fill="#123A6B" />
      <path d="M39 16l4-3M40 24h5M39 32l4 3" stroke="#F07A1A" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  report: (
    <>
      <rect x="9" y="6" width="26" height="34" rx="3" fill="#fff" stroke="#2E7D32" strokeWidth="2.6" />
      <path d="M15 15h14M15 21h14M15 27h9" stroke="#2E7D32" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="35" cy="35" r="8" fill="#F07A1A" />
      <path d="M31.5 35l2.5 2.5 4.5-5" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  clipboard: (
    <>
      <rect x="10" y="8" width="28" height="34" rx="4" fill="#2E9E4F" />
      <rect x="17" y="5" width="14" height="7" rx="2" fill="#1E5E22" />
      <path d="M17 26l5 5 10-11" stroke="#fff" strokeWidth="3.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  scale: (
    <>
      <path d="M24 7v33M14 42h20M10 14h28" stroke="#F07A1A" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="9" r="3" fill="#F07A1A" />
      <path d="M10 14l-6 13h12zM38 14l-6 13h12z" fill="none" stroke="#F07A1A" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M4 27a6 4 0 0 0 12 0zM32 27a6 4 0 0 0 12 0z" fill="#F07A1A" />
    </>
  ),
  people: (
    <>
      <circle cx="14" cy="16" r="5" fill="#F07A1A" /><circle cx="34" cy="16" r="5" fill="#F07A1A" />
      <circle cx="24" cy="13" r="6" fill="#F07A1A" />
      <path d="M4 36c0-7 4.5-11 10-11s10 4 10 11zM24 36c0-7 4.5-11 10-11s10 4 10 11z" fill="#F07A1A" />
      <path d="M12 38c0-8 5.4-13 12-13s12 5 12 13z" fill="#F07A1A" stroke="#fff" strokeWidth="1.5" />
    </>
  ),
  handshake: (
    <>
      <path d="M3 20l8-7 6 3-9 12z" fill="#123A6B" />
      <path d="M45 20l-8-7-8 4 10 11z" fill="#123A6B" />
      <path d="M11 26l9-10h8l9 11-10 9z" fill="#F07A1A" />
      <path d="M16 31l4 4M20 28l5 5M24 25l5 5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  check: (
    <>
      <circle cx="24" cy="24" r="19" fill="#2E9E4F" />
      <path d="M15 24.5l6 6 12-13" stroke="#fff" strokeWidth="4.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  star: <path d="M24 5l5.8 12.2 13.2 1.6-9.7 9.2 2.5 13.2L24 34.8 12.2 41.2l2.5-13.2L5 18.8l13.2-1.6z" fill="#F7A21B" />,
  clock: (
    <>
      <circle cx="24" cy="24" r="17" fill="#fff" stroke="#F07A1A" strokeWidth="3.4" />
      <path d="M24 14v11l7 5" stroke="#F07A1A" strokeWidth="3.4" fill="none" strokeLinecap="round" />
    </>
  ),
  book: (
    <>
      <path d="M5 11c7-2 13-1 19 3v26c-6-4-12-5-19-3z" fill="#F07A1A" />
      <path d="M43 11c-7-2-13-1-19 3v26c6-4 12-5 19-3z" fill="#FFB25E" />
      <path d="M24 14v26" stroke="#C85A06" strokeWidth="2" />
    </>
  ),
};

export function ColorIcon({ name, size = 48, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden="true">
      {IC[name]}
    </svg>
  );
}
