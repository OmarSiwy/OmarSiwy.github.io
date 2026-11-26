// Figures 6 to 10: g_m/I_D curve, corner tables, sizing one device, intrinsic gain stage, amplifier spec order.
import { Fig, C, measure } from './figkit.mjs';
import { n, UT, T0, corners, gmid, gmw, jAtGmw } from './ekv.mjs';

const range = (a, b, N) => Array.from({ length: N + 1 }, (_, i) => a + (b - a) * i / N);

export function gmidCurve() {
  const f = new Fig({ h: 700, seed: 6, name: 'system-designer-gmid-curve', title: 'One curve, two names for the operating point' });
  const x0 = 120, dec = 130, y0 = 590, sy = 12.5;
  const X = (lg) => x0 + dec * (lg + 2), Y = (v) => y0 - sy * v;
  // regions
  f.rect(X(-2), Y(32.5), X(-1) - X(-2), y0 - Y(32.5), { fill: C.blue, opacity: 0.75 });
  f.rect(X(-1), Y(32.5), X(1) - X(-1), y0 - Y(32.5), { fill: C.cream, opacity: 0.8 });
  f.rect(X(1), Y(32.5), X(4) - X(1), y0 - Y(32.5), { fill: C.peach, opacity: 0.6 });
  f.text((X(-2) + X(-1)) / 2, Y(32.5) - 12, 'weak', { size: 20, color: C.gray, anchor: 'middle' });
  f.text(X(0), Y(32.5) - 12, 'moderate inversion', { size: 20, color: C.gray, anchor: 'middle' });
  f.text((X(1) + X(4)) / 2, Y(32.5) - 12, 'strong inversion', { size: 20, color: C.gray, anchor: 'middle' });
  // axes
  f.arrow([[x0, y0], [X(4) + 34, y0]], { roughness: 0.4, headSize: 12 });
  f.arrow([[x0, y0], [x0, Y(32.5) - 62]], { roughness: 0.4, headSize: 12 });
  for (let e = -2; e <= 4; e++) {
    f.line([[X(e), y0 - 6], [X(e), y0 + 6]], { roughness: 0.2, sw: 2 });
    f.text(X(e), y0 + 30, `10^{${e < 0 ? '−' + (-e) : e}}`, { size: 20, color: C.gray, anchor: 'middle' });
  }
  for (const v of [10, 20, 30]) {
    f.line([[x0 - 6, Y(v)], [x0 + 6, Y(v)]], { roughness: 0.2, sw: 2 });
    f.text(x0 - 14, Y(v) + 7, String(v), { size: 20, color: C.gray, anchor: 'end' });
  }
  f.text(x0 + 16, Y(32.5) - 44, 'g_{m}/I_{D} (S/A)', { size: 21 });
  f.text(X(0.6), y0 + 68, 'I_{D}/I_{S}, proportional to current density I_{D}/W (log scale)', { size: 21, anchor: 'middle' });
  // asymptotes and the EKV curve
  const gmax = 1 / (n * UT(T0));
  f.plot([[X(-2), Y(gmax)], [X(4), Y(gmax)]], { color: C.light, sw: 2, dash: [8, 7] });
  f.plot(range(0, 4, 80).map((lg) => [X(lg), Y(gmax / Math.pow(10, lg / 2))]), { color: C.light, sw: 2, dash: [8, 7] });
  f.plot(range(-2, 4, 240).map((lg) => [X(lg), Y(gmid(Math.pow(10, lg)))]), { color: C.ink, sw: 3.6 });
  f.text(X(4) - 6, Y(gmax) + 28, '1/(nU_{T}) ≈ 30 S/A', { size: 19, color: C.gray, anchor: 'end' });
  f.text(X(1.55), Y(8.2), 'square law: 2/V_{OV}', { size: 19, color: C.gray });
  // the two rules
  const px = 965;
  f.box(px, 190, 336, 150, { fill: C.blue, align: 'start', pad: 18, lines: [{ t: 'weak inversion', size: 23 }, { t: 'g_{m}/I_{D} stops moving here,', size: 20, weight: 400 }, { t: 'so index by **I_{D}/W**', size: 22, weight: 400 }] });
  f.box(px, 366, 336, 192, { fill: C.cream, align: 'start', pad: 18, lines: [{ t: 'moderate and strong', size: 23 }, { t: 'index by **g_{m}/I_{D}**, the power', size: 21, weight: 400 }, { t: 'knob. It also sets headroom:', size: 20, weight: 400 }, { t: 'V_{Dsat} ≈ 2 / (g_{m}/I_{D})', size: 21, weight: 400 }] });
  f.text(px + 168, 606, 'Same table, same point,\ntwo names.', { size: 21, color: C.gray, anchor: 'middle', lh: 1.3 });
  f.text(X(4), y0 + 68, 'basic EKV, n = 1.3', { size: 19, color: C.light, anchor: 'end' });
  f.save();
}

export function cornerTables() {
  const f = new Fig({ h: 800, seed: 7, name: 'system-designer-corner-tables', title: 'Corners live in the tables: hold what the bias holds, read the rest' });
  const col = { fast: C.blu, nom: C.ink, slow: C.red };
  const j0 = 3;
  // ----- (a) constant current: hold I_D/W, read g_m/I_D
  {
    const x0 = 112, dec = 150, y0 = 610, sy = 9.2;
    const X = (j) => x0 + dec * (Math.log10(j) + 1), Y = (v) => y0 - sy * v;
    f.text(x0 - 62, 118, '(a) A current bias holds I_{D}/W', { size: 24, weight: 700 });
    f.text(x0 - 62, 150, 'the current stays; g_{m}, GBW and noise move', { size: 20, color: C.gray });
    f.arrow([[x0, y0], [X(100) + 28, y0]], { roughness: 0.4, headSize: 12 });
    f.arrow([[x0, y0], [x0, Y(40) - 26]], { roughness: 0.4, headSize: 12 });
    for (const j of [0.1, 1, 10, 100]) { f.line([[X(j), y0 - 6], [X(j), y0 + 6]], { roughness: 0.2, sw: 2 }); f.text(X(j), y0 + 30, String(j), { size: 19, color: C.gray, anchor: 'middle' }); }
    for (const v of [10, 20, 30, 40]) { f.line([[x0 - 6, Y(v)], [x0 + 6, Y(v)]], { roughness: 0.2, sw: 2 }); f.text(x0 - 13, Y(v) + 7, String(v), { size: 19, color: C.gray, anchor: 'end' }); }
    f.text(x0 + 14, Y(40) - 22, 'g_{m}/I_{D} (S/A)', { size: 20 });
    f.text(X(3.16), y0 + 64, 'I_{D}/W (normalized, log scale)', { size: 20, anchor: 'middle' });
    f.plot([[X(j0), y0], [X(j0), Y(31)]], { color: C.gray, sw: 2.2, dash: [8, 7] });
    f.text(X(j0), Y(31) - 12, 'held', { size: 19, color: C.gray, anchor: 'middle' });
    for (const k of ['fast', 'nom', 'slow']) f.plot(range(-1, 2, 150).map((lg) => [X(Math.pow(10, lg)), Y(gmid(Math.pow(10, lg), corners[k]))]), { color: col[k], sw: 3.2 });
    const lo = (gmid(j0, corners.slow) / gmid(j0, corners.nom) - 1) * 100, hi = (gmid(j0, corners.fast) / gmid(j0, corners.nom) - 1) * 100;
    const rx = X(j0) + 62; let ry = Y(39);
    f.text(rx, ry, 'read g_{m}/I_{D} on each table', { size: 20, color: C.gray }); ry += 34;
    for (const [k, nm] of [['fast', 'fast'], ['nom', 'nominal'], ['slow', 'slow']]) {
      const v = gmid(j0, corners[k]);
      f.dot(X(j0), Y(v), 7, { fill: col[k], stroke: C.white, sw: 2 });
      f.text(rx, ry, `${v.toFixed(1)} S/A`, { size: 22, weight: 700, color: col[k] });
      f.text(rx + 108, ry, nm, { size: 20, color: C.gray }); ry += 31;
    }
    f.text(rx, ry + 8, `−${Math.abs(lo).toFixed(0)} % to +${hi.toFixed(0)} %`, { size: 22, weight: 700 });
    f.text(rx, ry + 36, 'g_{m} and GBW move with it', { size: 19, color: C.gray });
    console.log(`  corner fig (a): gm/ID slow ${gmid(j0, corners.slow).toFixed(2)} nom ${gmid(j0, corners.nom).toFixed(2)} fast ${gmid(j0, corners.fast).toFixed(2)}  -> ${lo.toFixed(1)} % / +${hi.toFixed(1)} %`);
  }
  // ----- (b) constant g_m: hold g_m/W, read I_D/W
  {
    const x0 = 800, dec = 395, y0 = 610, decy = 300;
    const X = (j) => x0 + dec * Math.log10(j), Y = (v) => y0 - decy * (Math.log10(v) - 1);
    f.text(x0 - 62, 118, '(b) A constant-g_{m} bias holds g_{m}/W', { size: 24, weight: 700 });
    f.text(x0 - 62, 150, 'g_{m} and GBW stay; the current and V_{Dsat} move', { size: 20, color: C.gray });
    f.arrow([[x0, y0], [X(15.8) + 28, y0]], { roughness: 0.4, headSize: 12 });
    f.arrow([[x0, y0], [x0, Y(180) - 26]], { roughness: 0.4, headSize: 12 });
    for (const j of [1, 10]) { f.line([[X(j), y0 - 6], [X(j), y0 + 6]], { roughness: 0.2, sw: 2 }); f.text(X(j), y0 + 30, String(j), { size: 19, color: C.gray, anchor: j === 1 ? 'start' : 'middle' }); }
    for (const v of [10, 100]) { f.line([[x0 - 6, Y(v)], [x0 + 6, Y(v)]], { roughness: 0.2, sw: 2 }); f.text(x0 - 13, Y(v) + 7, String(v), { size: 19, color: C.gray, anchor: 'end' }); }
    f.text(x0 + 14, Y(180) - 22, 'g_{m}/W (normalized, log scale)', { size: 20 });
    f.text(X(12), y0 + 64, 'I_{D}/W (normalized, log scale)', { size: 20, anchor: 'end' });
    const tgt = gmw(j0, corners.nom);
    f.plot([[x0, Y(tgt)], [X(15.8), Y(tgt)]], { color: C.gray, sw: 2.2, dash: [8, 7] });
    f.text(X(15.8) - 4, Y(tgt) - 12, 'held', { size: 19, color: C.gray, anchor: 'end' });
    for (const k of ['fast', 'nom', 'slow']) f.plot(range(0, 1.2, 120).map((lg) => [X(Math.pow(10, lg)), Y(gmw(Math.pow(10, lg), corners[k]))]), { color: col[k], sw: 3.2 });
    const res = {};
    for (const k of ['fast', 'nom', 'slow']) {
      const j = jAtGmw(tgt, corners[k]); res[k] = j;
      f.plot([[X(j), Y(tgt)], [X(j), y0]], { color: col[k], sw: 1.8, dash: [4, 6] });
      f.dot(X(j), Y(tgt), 7, { fill: col[k], stroke: C.white, sw: 2 });
    }
    const pf = (res.fast / j0 - 1) * 100, ps = (res.slow / j0 - 1) * 100;
    f.text(X(res.fast), y0 + 30, `−${Math.abs(pf).toFixed(0)} %`, { size: 20, weight: 700, color: col.fast, anchor: 'middle' });
    f.text(X(res.nom), y0 + 30, 'I_{D}', { size: 20, weight: 700, color: col.nom, anchor: 'middle' });
    f.text(X(res.slow), y0 + 30, `+${ps.toFixed(0)} %`, { size: 20, weight: 700, color: col.slow, anchor: 'middle' });
    const vd = (k) => 2000 / gmid(res[k], corners[k]);
    f.text(X(1.25), Y(150), `I_{D}: −${Math.abs(pf).toFixed(0)} % to +${ps.toFixed(0)} %`, { size: 21, weight: 700 });
    f.text(X(1.25), Y(150) + 28, `V_{Dsat}: ${vd('fast').toFixed(0)} to ${vd('slow').toFixed(0)} mV`, { size: 19, color: C.gray });
    console.log(`  corner fig (b): I_D fast ${pf.toFixed(1)} % slow +${ps.toFixed(1)} %; gm/ID fast ${gmid(res.fast, corners.fast).toFixed(2)} nom ${gmid(res.nom, corners.nom).toFixed(2)} slow ${gmid(res.slow, corners.slow).toFixed(2)}; VDsat ${vd('fast').toFixed(0)} / ${vd('nom').toFixed(0)} / ${vd('slow').toFixed(0)} mV`);
  }
  // legend: one table per corner
  const ly = 706;
  f.text(43, ly + 7, 'one table per corner:', { size: 20, weight: 700 });
  let lx = 262;
  for (const k of ['fast', 'nom', 'slow']) {
    f.plot([[lx, ly], [lx + 44, ly]], { color: col[k], sw: 3.4 });
    f.text(lx + 54, ly + 7, corners[k].label, { size: 20, color: C.gray });
    lx += 54 + measure(corners[k].label, 20) + 34;
  }
  f.text(43, ly + 50, 'Illustration: basic EKV model, n = 1.3, mobility falling as T^{−1.5}, ±10 % process. Your numbers come from your own tables.', { size: 19, color: C.light });
  f.save();
}

export function sizingStep() {
  const f = new Fig({ h: 700, seed: 8, name: 'system-designer-sizing-step', title: "Size on the binding corner's table, then read the others" });
  const steps = [
    ['g_{m} from the spec', 'gain, bandwidth, noise'],
    ['Pick L', 'short: fast, small · long: gain, matching'],
    ['Pick g_{m}/I_{D}', 'large: low power, swing · small: fast, small'],
    ['I_{D} = g_{m} / (g_{m}/I_{D})', ''],
    ['W = I_{D} / (I_{D}/W)', ''],
    ['Hold the bias index, read the other corners', ''],
  ];
  const X = 43, W = 730, H = 62, P = 86, Y0 = 112;
  const b = steps.map(([m, t], i) => {
    const y = Y0 + i * P;
    const bx = f.box(X, y, W, H, { fill: i === 5 ? C.green : C.white });
    f.badge(X + 36, y + H / 2, i + 1, { r: 16, size: 18 });
    const w = f.text(X + 68, y + H / 2 + 8, m, { size: 22, weight: 700 }).width;
    if (t) f.text(X + 68 + w + 16, y + H / 2 + 8, t, { size: 19, color: C.gray });
    if (i > 0) f.arrow([[X + W / 2, y - P + H + 4], [X + W / 2, y - 5]], { headSize: 11 });
    return bx;
  });
  f.text(X + 68, b[5].b + 32, 'the bias index: I_{D}/W for a current bias, g_{m}/W for a constant-g_{m} bias', { size: 20, color: C.gray });
  f.text(X + 68, b[5].b + 60, 'read g_{m}, f_{T}, V_{Dsat} and g_{m}/g_{ds} there, and check every spec again', { size: 20, color: C.gray });
  // tables
  const tx = 900, tw = 380;
  f.text(tx, 118, 'each table: one SPICE sweep of L, V_{GS}, V_{DS}, V_{SB}', { size: 19, color: C.gray });
  f.text(tx, 144, 'on a reference width, at one corner', { size: 19, color: C.gray });
  const tA = f.box(tx, 190, tw, 150, { fill: C.blue, lines: [{ t: "the binding corner's table", size: 23 }, { t: 'usually slow and hot', color: C.gray, size: 20 }, { t: 'for speed and noise', color: C.gray, size: 20 }] });
  f.arrow([[tA.l - 8, 230], [b[1].r + 10, b[1].cy]], { color: C.blu });
  f.arrow([[tA.l - 8, 280], [b[2].r + 10, b[2].cy]], { color: C.blu });
  f.arrow([[tA.l - 8, 326], [b[4].r + 10, b[4].cy - 6]], { color: C.blu });
  f.box(tx + 16, 484, tw, 110, { fill: C.white, roughness: 0.8 });
  const tB = f.box(tx, 468, tw, 110, { fill: C.cream, lines: [{ t: "every other corner's table", size: 23 }, { t: 'nominal; fast and cold; and the rest', color: C.gray, size: 20 }] });
  f.arrow([[tB.l - 8, 548], [b[5].r + 10, b[5].cy]], { color: C.org });
  f.save();
}

export function gainStage() {
  const f = new Fig({ h: 600, seed: 9, name: 'system-designer-gain-stage', title: 'The intrinsic gain stage: L sets the gain, g_{m}/C_{L} sets the speed' });
  // schematic
  const m = f.mos(250, 390, { type: 'n', s: 1.35 });
  f.wire([[150, 390], m.g]); f.ellipse(142, 390, 14, 14, { roughness: 0.4, sw: 2, fill: C.white }); f.text(128, 397, 'v_{in}', { size: 22, anchor: 'end' });
  const xd = m.d[0], yo = 300;
  f.wire([m.d, [xd, yo]]);
  f.wire([[xd - 60, 150], [xd + 60, 150]], { sw: 2.6 }); f.text(xd + 72, 157, 'V_{DD}', { size: 22 });
  f.isrc(xd, 150, yo, { label: 'I_{D}', lside: -1 });
  f.wire([m.s, [xd, 470]]); f.gnd(xd, 470, 1.1);
  f.node(xd, yo);
  f.wire([[xd, yo], [470, yo]]); f.node(400, yo);
  f.cap(400, yo, 470, { label: 'C_{L}' }); f.gnd(400, 470, 1.1);
  f.ellipse(478, yo, 14, 14, { roughness: 0.4, sw: 2, fill: C.white }); f.text(494, yo + 7, 'v_{out}', { size: 22 });
  f.text(300, 560, 'also the half circuit of every differential pair', { size: 20, color: C.gray, anchor: 'middle' });
  // Bode magnitude
  const x0 = 680, y0 = 470, xc = 860, xu = 1130, xt = 1250, yp = 210;
  f.arrow([[x0, y0], [1300, y0]], { roughness: 0.4, headSize: 12 });
  f.arrow([[x0, y0], [x0, 130]], { roughness: 0.4, headSize: 12 });
  f.text(x0 + 14, 140, '|A_{v}| (dB)', { size: 21 });
  f.text(1300, y0 + 34, 'log ω', { size: 21, anchor: 'end' });
  f.line([[x0, yp], [xc, yp], [xu, y0]], { sw: 3.6, roughness: 0.5 });
  f.plot([[xc, yp], [xc, y0]], { color: C.light, sw: 2, dash: [7, 7] });
  f.text(xc, y0 + 30, 'ω_{c}', { size: 21, color: C.gray, anchor: 'middle' });
  f.text(xu, y0 + 30, 'ω_{u} = g_{m}/C_{L}', { size: 21, weight: 700, color: C.grn, anchor: 'middle' });
  f.plot([[xt, y0], [xt, 360]], { color: C.light, sw: 2, dash: [3, 6] });
  f.text(xt, 348, 'ω_{T}', { size: 21, color: C.gray, anchor: 'middle' });
  f.arrow([[xu + 8, 420], [xt - 8, 420]], { head: 'both', headSize: 9, sw: 2, color: C.gray });
  f.text((xu + xt) / 2, 408, 'FO = ω_{T}/ω_{u}', { size: 19, color: C.gray, anchor: 'middle' });
  f.text(x0 + 16, yp - 16, 'g_{m}/g_{ds}', { size: 22, weight: 700, color: C.blu });
  f.text(x0 + 16, yp + 34, 'DC gain: set by L', { size: 20, color: C.blu });
  f.text(1010, 300, '−20 dB/dec', { size: 20, color: C.gray });
  f.text(xu, y0 + 60, 'speed: set by g_{m}', { size: 20, color: C.grn, anchor: 'middle' });
  f.save();
}

export function specOrder() {
  const f = new Fig({ h: 900, seed: 10, name: 'system-designer-spec-order', title: 'Each amplifier spec fixes one sizing quantity, in this order' });
  const rows = [
    ['Corners', 'Pick the table: the corner that binds each spec', false],
    ['Swing, CM range, V_{DD}, HD3', 'g_{m}/I_{D} floor and ceiling per device', false],
    ['DC gain A_{0}, static error', 'L per device, from g_{m}/g_{ds}', true],
    ['Phase margin', 'f_{T} at the non-dominant nodes: their L, g_{m}/I_{D}', true],
    ['Noise (kT/C or PSD)', 'Capacitors C_{Ltot} (or g_{m} for a PSD spec)', false],
    ['Settling, GBW', 'g_{m} = ω_{u} C_{Ltot} / β', false],
    ['Power (minimize)', 'Input g_{m}/I_{D}: trade f_{T} against g_{m}/I_{D}', true],
    ['Slew rate, step size', 'I_{D} = max[ g_{m} / (g_{m}/I_{D}), SR · C ]', false],
    ['Offset, 1/f noise, area', 'W = I_{D} / (I_{D}/W); check WL and C_{dd}', true],
  ];
  const Y0 = 150, P = 78, H = 56, xl = 43, wl = 330, xr = 430, wr = 610;
  f.text(xl + wl / 2, 122, 'the spec', { size: 20, color: C.gray, anchor: 'middle' });
  f.text(xr + wr / 2, 122, 'the sizing quantity it fixes', { size: 20, color: C.gray, anchor: 'middle' });
  const b = rows.map(([s, t, lut], i) => {
    const y = Y0 + i * P;
    const a = f.box(xl, y, wl, H, { fill: C.cream, roughness: 0.8, lines: [{ t: s, size: 20, weight: 400 }] });
    const r = f.box(xr, y, wr, H, { fill: i === 0 ? C.green : C.white, roughness: 0.8 });
    f.badge(xr + 32, y + H / 2, i, { r: 15, size: 17 });
    f.text(xr + 60, y + H / 2 + 7, t, { size: 21, weight: i === 0 ? 700 : 400 });
    f.arrow([[a.r + 8, a.cy], [r.l - 8, r.cy]], { headSize: 11 });
    if (i > 0) f.arrow([[xr + wr / 2 + 180, y - P + H + 3], [xr + wr / 2 + 180, y - 4]], { headSize: 9, sw: 2, color: C.gray });
    if (lut) { f.box(r.r - 46, y + 15, 26, 26, { fill: C.blue, sw: 1.8, roughness: 0.5 }); f.line([[r.r - 46, y + 28], [r.r - 20, y + 28]], { sw: 1.4, roughness: 0.2 }); f.line([[r.r - 33, y + 15], [r.r - 33, y + 41]], { sw: 1.4, roughness: 0.2 }); }
    return r;
  });
  // loop 5..8
  const xo = xr + wr + 36;
  f.arrow([[b[8].r + 6, b[8].cy], [xo, b[8].cy], [xo, b[5].cy], [b[5].r + 8, b[5].cy]], { color: C.blu, sw: 2.6, headSize: 12 });
  f.text(xo + 18, (b[5].cy + b[8].cy) / 2 - 20, 'repeat 5 to 8\nuntil self-loading\nconverges', { size: 20, color: C.blu, lh: 1.3 });
  // legend
  const lx = xo + 18;
  f.box(lx, 232, 26, 26, { fill: C.blue, sw: 1.8, roughness: 0.5 }); f.line([[lx, 245], [lx + 26, 245]], { sw: 1.4, roughness: 0.2 }); f.line([[lx + 13, 232], [lx + 13, 258]], { sw: 1.4, roughness: 0.2 });
  f.text(lx + 38, 240, 'read from the', { size: 19, color: C.gray });
  f.text(lx + 38, 264, 'table step 0 chose', { size: 19, color: C.gray });
  f.text(lx, 168, 'ratios before', { size: 20, weight: 700 });
  f.text(lx, 194, 'absolutes', { size: 20, weight: 700 });
  f.text(xl, Y0 + 9 * P + 24, 'Steps 1, 2, 3 and 6 are normalized: a stage for 1 GHz into 1 pF is also the stage for 100 MHz into 10 pF.', { size: 20, color: C.gray });
  f.save();
}

if (process.argv[1].endsWith('figs_b.mjs')) { gmidCurve(); cornerTables(); sizingStep(); gainStage(); specOrder(); }
