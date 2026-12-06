'use client';

import ActionForm from './ActionForm';
import WilayahSelect from './WilayahSelect';
import { UNITS } from '@/lib/labels';

export default function FieldForm({ action, wilayah, field, submitLabel = 'Simpan data sawah' }) {
  const f = field || {};
  return (
    <ActionForm
      action={action}
      submitLabel={submitLabel}
      submitIcon="check"
      resetOnSuccess={!field}
      confirm={field ? 'Data sawah akan diubah. Riwayat data lama tetap tersimpan.' : null}
      confirmLabel="Ya, simpan perubahan"
    >
      <div className="mt-3 space-y-4">
        <div>
          <label htmlFor={`label-${f.id || 'baru'}`} className="label">Nama bidang</label>
          <input id={`label-${f.id || 'baru'}`} name="label" maxLength={60} defaultValue={f.label || ''} className="input" placeholder="Contoh: Sawah utara" />
        </div>
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <div>
            <label htmlFor={`area-${f.id || 'baru'}`} className="label">Luas</label>
            <input id={`area-${f.id || 'baru'}`} name="area" required inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" defaultValue={f.area_value ?? ''} className="input" />
          </div>
          <div>
            <label htmlFor={`unit-${f.id || 'baru'}`} className="label">Satuan</label>
            <select id={`unit-${f.id || 'baru'}`} name="unit" defaultValue={f.area_unit || 'ha'} className="input">
              {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
        </div>
        <WilayahSelect wilayah={wilayah} name="rt_id" idPrefix={`sawah-${f.id || 'baru'}`} label="Dusun, RW & RT lokasi sawah" defaultRt={f.rt_id || ''} />
        <div>
          <label htmlFor={`loc-${f.id || 'baru'}`} className="label">Patokan lokasi (opsional)</label>
          <input id={`loc-${f.id || 'baru'}`} name="location" maxLength={200} defaultValue={f.location_note || ''} className="input" />
        </div>
      </div>
    </ActionForm>
  );
}
