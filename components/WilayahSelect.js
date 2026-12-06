'use client';

import { useState } from 'react';

// Pilih dusun → RW → RT (pilihan berikutnya mengikuti pilihan sebelumnya)
export default function WilayahSelect({ wilayah, name, idPrefix, label, defaultRt = '', required = true, hint }) {
  const awal = wilayah.find((h) => h.rts.some((r) => r.id === defaultRt));
  const [hamlet, setHamlet] = useState(awal?.id || (wilayah.length === 1 ? wilayah[0].id : ''));
  const dusun = wilayah.find((h) => h.id === hamlet);
  const rws = dusun?.rws || [];
  const rwAwal = dusun?.rts.find((r) => r.id === defaultRt)?.rw ?? (rws.length === 1 ? rws[0] : null);
  const [rw, setRw] = useState(rwAwal == null ? null : rwAwal);
  const rts = (dusun?.rts || []).filter((r) => rw != null && (r.rw || '') === rw);

  function pilihDusun(id) {
    setHamlet(id);
    const d = wilayah.find((h) => h.id === id);
    setRw(d?.rws.length === 1 ? d.rws[0] : null);
  }

  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label htmlFor={`${idPrefix}-dusun`} className="text-sm font-semibold text-[#4A5568]">Dusun</label>
          <select id={`${idPrefix}-dusun`} value={hamlet} onChange={(e) => pilihDusun(e.target.value)} required={required} className="input">
            <option value="" disabled>Pilih dusun</option>
            {wilayah.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-rw`} className="text-sm font-semibold text-[#4A5568]">RW</label>
          <select key={hamlet} id={`${idPrefix}-rw`} value={rw ?? '__'} onChange={(e) => setRw(e.target.value)} required={required} className="input">
            <option value="__" disabled>Pilih RW</option>
            {rws.map((w) => <option key={w || 'kosong'} value={w}>{w ? `RW ${w}` : 'RW belum diisi'}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-rt`} className="text-sm font-semibold text-[#4A5568]">RT</label>
          <select key={`${hamlet}-${rw}`} id={`${idPrefix}-rt`} name={name} defaultValue={rts.some((r) => r.id === defaultRt) ? defaultRt : ''} required={required} className="input">
            <option value="" disabled>Pilih RT</option>
            {rts.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </div>
      </div>
      {hint ? <span className="hint">{hint}</span> : null}
    </fieldset>
  );
}
