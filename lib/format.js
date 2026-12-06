const TZ = 'Asia/Jakarta';

export function formatDate(value, opts = {}) {
  if (!value) return '—';
  // Kolom bertipe date ("2026-12-01") dibaca sebagai tanggal lokal
  const d = typeof value === 'string' && value.length === 10 ? new Date(value + 'T00:00:00+07:00') : new Date(value);
  return d.toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: TZ, ...opts });
}

export function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  return (
    d.toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: TZ }) +
    ', ' +
    d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) +
    ' WIB'
  );
}

export function formatRange(start, end) {
  if (!start) return '—';
  if (!end || end === start) return formatDate(start);
  return `${formatDate(start)} s.d. ${formatDate(end)}`;
}

export function formatRupiah(n) {
  if (n == null) return '—';
  return 'Rp' + Number(n).toLocaleString('id-ID');
}

export function formatArea(area, unit) {
  if (area == null) return '—';
  return `${Number(area).toLocaleString('id-ID')} ${unit || ''}`.trim();
}

// Nilai <input type="datetime-local"> dianggap WIB
export function wibToIso(local) {
  if (!local) return null;
  return `${local.length === 16 ? local + ':00' : local}+07:00`;
}

// Kebalikan wibToIso: untuk defaultValue input datetime-local
export function isoToWibInput(iso) {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 7 * 3600 * 1000);
  return d.toISOString().slice(0, 16);
}

export function todayWib() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

// Luas dalam m² → teks ramah (m² dan ha)
export function formatM2(m2) {
  if (m2 == null) return '—';
  const n = Number(m2);
  const ha = n / 10000;
  return `${n.toLocaleString('id-ID')} m²` + (n >= 1000 ? ` (${ha.toLocaleString('id-ID', { maximumFractionDigits: 3 })} ha)` : '');
}

export function toM2(value, unit) {
  const v = Number(value);
  if (!(v > 0)) return null;
  return unit === 'ha' ? v * 10000 : unit === 'are' ? v * 100 : v;
}
