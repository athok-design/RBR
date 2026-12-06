'use client';

import { useState } from 'react';
import { todayWib } from '@/lib/format';

// Tanggal dan jam dipisah; nilainya digabung ke input tersembunyi (format datetime-local, WIB)
export default function DateTimeFields({ name = 'scheduled_at', idPrefix = 'jadwal', defaultValue = '', dateLabel = 'Tanggal', timeLabel = 'Jam (WIB)' }) {
  const [tanggal, setTanggal] = useState(defaultValue ? defaultValue.slice(0, 10) : '');
  const [jam, setJam] = useState(defaultValue ? defaultValue.slice(11, 16) : '07:00');
  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-tanggal`} className="label">{dateLabel}</label>
        <input id={`${idPrefix}-tanggal`} type="date" required min={todayWib()} value={tanggal} onChange={(e) => setTanggal(e.target.value)} className="input" />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-jam`} className="label">{timeLabel}</label>
        <input id={`${idPrefix}-jam`} type="time" required value={jam} onChange={(e) => setJam(e.target.value)} className="input" />
      </div>
      <input type="hidden" name={name} value={tanggal && jam ? `${tanggal}T${jam}` : ''} />
    </>
  );
}
