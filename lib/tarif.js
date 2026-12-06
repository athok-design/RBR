// Perkiraan tarif selisih luas sawah (sama dengan perhitungan di database).
// Pemilik sawah yang lebih luas membayar selisihnya kepada pemilik sawah yang lebih sempit.
export function hitungTarif(sawahPemohonM2, sawahPembantuM2, rate) {
  if (sawahPemohonM2 == null || sawahPembantuM2 == null || !rate) return null;
  const a = Number(sawahPemohonM2);
  const b = Number(sawahPembantuM2);
  const selisih = Math.abs(a - b);
  const per = rate.unit === 'ha' ? 10000 : rate.unit === 'are' ? 100 : 1;
  const nominal = Math.round((selisih / per) * Number(rate.amount));
  const pembayar = a > b ? 'pemohon' : b > a ? 'pembantu' : null;
  return { selisih, nominal, pembayar };
}
