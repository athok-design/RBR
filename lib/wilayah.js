// Daftar dusun beserta RT-nya (untuk pilihan di formulir). Setiap RT punya RW;
// label = "RT 01 / RW 02".
const urut = (a, b) => (a || '').localeCompare(b || '', 'id', { numeric: true });

export async function getWilayah(supabase) {
  const { data } = await supabase.from('hamlets').select('id, name, rt_units(id, name, rw, label)').order('name');
  return (data || []).map((h) => {
    const rts = (h.rt_units || []).sort((a, b) => urut(a.rw, b.rw) || urut(a.name, b.name));
    const rws = [...new Set(rts.map((r) => r.rw || ''))].sort(urut);
    return { id: h.id, name: h.name, rts, rws };
  });
}

// Tarif acuan yang sedang aktif (ditampilkan transparan ke warga)
export async function getActiveRate(supabase) {
  const { data } = await supabase.from('adjustment_rates').select('id, amount, unit, note, activated_at').eq('is_active', true).maybeSingle();
  return data;
}
