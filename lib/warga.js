// Bidang sawah aktif milik pengguna (untuk pilihan di formulir permintaan)
export async function getMyFields(supabase, meId) {
  const { data } = await supabase
    .from('farm_fields')
    .select('id, label, area_value, area_unit, area_m2, location_note, status, rt:rt_units(name:label)')
    .eq('owner_id', meId)
    .eq('is_active', true)
    .order('created_at');
  return (data || []).map((f) => ({ id: f.id, label: f.label, area_value: f.area_value, area_unit: f.area_unit, area_m2: f.area_m2, location_note: f.location_note, status: f.status, rt_name: f.rt?.name }));
}

// Jenis pekerjaan dari Admin. `includeId` = pekerjaan lama pada permintaan yang sedang diubah (walau sudah nonaktif).
export async function getWorkTypes(supabase, { all = false, includeId = null } = {}) {
  const { data } = await supabase.from('work_types').select('id, name, workers, compensation, rate_amount, rate_unit, is_active, created_at').order('created_at');
  return (data || []).filter((w) => all || w.is_active || w.id === includeId);
}
