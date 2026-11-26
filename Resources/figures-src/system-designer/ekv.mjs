// Basic EKV model used for the two illustrative plots (same model as the article's g_m/I_D figure).
// g_m/I_D = 1 / (n U_T (1 + q)),  IC = I_D/I_S = q^2 + q,  I_S ∝ mu C_ox U_T^2 (W/L)
export const n = 1.3, kB_q = 8.617333e-5; // V/K
export const T0 = 300.15;
export const corners = {
  fast: { T: 233.15, kmu: 1.1, label: 'fast, −40 °C' },
  nom: { T: 300.15, kmu: 1.0, label: 'nominal, 27 °C' },
  slow: { T: 398.15, kmu: 0.9, label: 'slow, 125 °C' },
};
export const UT = (T) => kB_q * T;
// specific-current ratio to nominal: mobility ∝ T^-1.5 times U_T^2 ∝ T^2, times the process factor
export const isRatio = (c) => c.kmu * Math.pow(c.T / T0, -1.5) * Math.pow(c.T / T0, 2);
// j = I_D/W normalised to the nominal specific current density (j = IC at nominal)
export function gmid(j, c = corners.nom) {
  const ic = j / isRatio(c);
  const q = (Math.sqrt(1 + 4 * ic) - 1) / 2;
  return 1 / (n * UT(c.T) * (1 + q));
}
export const gmw = (j, c) => gmid(j, c) * j; // g_m/W in units of (S/A) x nominal I_S/W
// solve g_m/W(j) = target for j (monotonic)
export function jAtGmw(target, c) {
  let lo = 1e-4, hi = 1e5;
  for (let i = 0; i < 200; i++) { const mid = Math.sqrt(lo * hi); if (gmw(mid, c) < target) lo = mid; else hi = mid; }
  return Math.sqrt(lo * hi);
}
if (process.argv[1].endsWith('ekv.mjs')) {
  const pct = (a, b) => ((a / b - 1) * 100).toFixed(1) + ' %';
  console.log('1/(n U_T) at 27 C:', (1 / (n * UT(T0))).toFixed(2), 'S/A');
  for (const j0 of [0.3, 1, 3, 10, 30]) {
    const g = Object.fromEntries(Object.entries(corners).map(([k, c]) => [k, gmid(j0, c)]));
    const tgt = gmw(j0, corners.nom);
    const jj = Object.fromEntries(Object.entries(corners).map(([k, c]) => [k, jAtGmw(tgt, c)]));
    console.log(`j0=${j0}: gm/ID nom ${g.nom.toFixed(2)}  slow ${g.slow.toFixed(2)} (${pct(g.slow, g.nom)})  fast ${g.fast.toFixed(2)} (${pct(g.fast, g.nom)})` +
      ` | const-gm: I_D slow ${pct(jj.slow, j0)} fast ${pct(jj.fast, j0)}; gm/ID slow ${gmid(jj.slow, corners.slow).toFixed(2)} fast ${gmid(jj.fast, corners.fast).toFixed(2)}`);
  }
}
