// Figures 11 to 18: intents, the OTA, acceptance region, centering loop, layout in the loop,
// the minimum, mean versus spread, who does what.
import { Fig, C, measure } from './figkit.mjs';

const range = (a, b, N) => Array.from({ length: N + 1 }, (_, i) => a + (b - a) * i / N);

export function intents() {
  const f = new Fig({ h: 600, seed: 11, name: 'system-designer-intents', title: 'Store intents, not widths' });
  f.text(213, 122, 'stored: ports across kits', { size: 20, color: C.gray, anchor: 'middle' });
  const it = f.box(43, 140, 340, 330, { fill: C.cream });
  f.text(213, 196, 'intent', { size: 26, weight: 700, anchor: 'middle' });
  ['topology and specs', 'g_{m}/I_{D} and I_{D} per device', 'the rule that chose L', 'current ratios'].forEach((t, i) => {
    f.dot(76, 250 + i * 50, 4.5, { fill: C.gray }); f.text(92, 257 + i * 50, t, { size: 21 });
  });
  f.text(1065, 122, 'solved: per kit and per corner, does not port', { size: 20, color: C.gray, anchor: 'middle' });
  const rows = [
    { y: 150, kit: 'FreePDK45 tables', res: ['gain 35.7 dB'] },
    { y: 330, kit: 'ASAP7 tables', res: ['gain 24.6 dB (one gate length)', 'input-pair area ÷50, offset σ ×7'] },
  ];
  for (const r of rows) {
    const s = f.box(470, r.y, 270, 130, { fill: C.blue, lines: [{ t: 'solve on', size: 21, weight: 400, color: C.gray }, { t: r.kit, size: 23 }] });
    f.arrow([[it.r + 10, s.cy], [s.l - 10, s.cy]]);
    const o = f.box(830, r.y, 470, 130, { fill: C.white, lines: [{ t: 'W and V_{GS} for this kit', size: 22 }, ...r.res.map((t) => ({ t, size: 20, color: C.gray }))] });
    f.arrow([[s.r + 10, s.cy], [o.l - 10, o.cy]]);
  }
  f.text(672, 528, 'Current, power and GBW agree within 7 %. Gain and offset do not.', { size: 22, weight: 700, anchor: 'middle' });
  f.text(672, 562, 'Re-solve on each kit, at its own corners, and re-center before trusting any margin.', { size: 20, color: C.gray, anchor: 'middle' });
  f.save();
}

export function ota() {
  const f = new Fig({ h: 710, seed: 12, name: 'system-designer-ota', title: 'The five-transistor OTA used below: four knobs, four specs' });
  const s = 1.25, xL = 380, xR = 700, yp = 215, yn = 400, yt = 550, vdd = 130, gy = 630;
  const knob = { lcolor: C.blu, lsize: 21 };
  f.wire([[150, vdd], [790, vdd]], { sw: 2.6 }); f.text(802, vdd + 7, 'V_{DD}', { size: 22 });
  const m3 = f.mos(xL + 27.5, yp, { type: 'p', flip: true, s, label: 'W_{p}/L', ...knob });
  const m4 = f.mos(xR - 27.5, yp, { type: 'p', s, label: 'W_{p}/L', ...knob });
  const m1 = f.mos(xL - 27.5, yn, { type: 'n', s, label: 'W_{n}/L', ...knob });
  const m2 = f.mos(xR + 27.5, yn, { type: 'n', flip: true, s, label: 'W_{n}/L', ...knob });
  const m5 = f.mos(540 - 27.5, yt, { type: 'n', s, label: '10 µm / 2 µm, fixed' });
  const m6 = f.mos(205 + 27.5, yt, { type: 'n', flip: true, s, label: '10 µm / 2 µm' });
  // supply
  f.wire([m3.s, [xL, vdd]]); f.wire([m4.s, [xR, vdd]]); f.node(xL, vdd); f.node(xR, vdd);
  // mirror gate line and diode connection
  f.wire([m3.g, m4.g]); f.wire([[480, yp], [480, 305], [xL, 305]]); f.node(480, yp); f.node(xL, 305);
  f.wire([m3.d, m1.d]); f.wire([m4.d, m2.d]);
  // output
  f.node(xR, 305); f.wire([[xR, 305], [925, 305]]); f.node(870, 305);
  f.cap(870, 305, 440, { label: 'C_{L}' }); f.gnd(870, 440, 1.1);
  f.ellipse(933, 305, 14, 14, { roughness: 0.4, sw: 2, fill: C.white }); f.text(948, 312, 'v_{out}', { size: 22 });
  // inputs
  f.wire([m1.g, [270, yn]]); f.ellipse(262, yn, 14, 14, { roughness: 0.4, sw: 2, fill: C.white }); f.text(252, yn - 16, 'v_{in+}', { size: 22 });
  f.wire([m2.g, [812, yn]]); f.ellipse(820, yn, 14, 14, { roughness: 0.4, sw: 2, fill: C.white }); f.text(778, yn - 16, 'v_{in−}', { size: 22 });
  // tail
  f.wire([m1.s, [xL, 480], [xR, 480], m2.s]); f.node(540, 480); f.wire([[540, 480], m5.d]);
  f.wire([m6.g, m5.g]); f.wire([[330, yt], [330, 492], [205, 492]]); f.node(330, yt); f.node(205, 492);
  f.wire([m6.d, [205, 492]]);
  f.isrc(205, vdd, 492, { label: 'I_{B}', lside: -1 }); f.node(205, vdd);
  f.wire([m6.s, [205, gy], [540, gy], m5.s]); f.gnd(372, gy, 1.1); f.node(372, gy);
  // notes
  const nx = 1060;
  f.text(nx, 190, 'Four knobs', { size: 23, weight: 700 });
  f.text(nx, 224, 'W_{n}, W_{p}, the shared L, I_{B}', { size: 21, color: C.blu, weight: 700 });
  f.text(nx, 296, 'Four specs', { size: 23, weight: 700 });
  ['A_{0} ≥ 100 V/V', 'UGF ≥ 20 MHz into 1 pF', 'PM ≥ 60°', 'offset ≤ 10 mV'].forEach((t, i) => f.text(nx, 330 + i * 30, t, { size: 21 }));
  f.text(nx, 490, 'Checked at', { size: 23, weight: 700 });
  f.text(nx, 524, 'five corners, plus 3σ of\ninput-pair mismatch, which\nscales as 1/√(WL)', { size: 20, color: C.gray, lh: 1.36 });
  f.save();
}

// closed Catmull-Rom spline through points
function closedSpline(P, seg = 24) {
  const out = [], N = P.length;
  for (let i = 0; i < N; i++) {
    const p0 = P[(i - 1 + N) % N], p1 = P[i], p2 = P[(i + 1) % N], p3 = P[(i + 2) % N];
    for (let k = 0; k < seg; k++) {
      const t = k / seg, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((d) => 0.5 * ((2 * p1[d]) + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3)));
    }
  }
  return out;
}
function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export function acceptance() {
  const f = new Fig({ h: 690, seed: 13, name: 'system-designer-acceptance-region', title: 'A nominal optimum sits on the edge; a centered design sits in the middle' });
  const X = (x) => 90 + 100 * x, Y = (y) => 640 - 100 * y, M = ([x, y]) => [X(x), Y(y)];
  f.arrow([[X(0), Y(0)], [X(6.4), Y(0)]], { roughness: 0.4, headSize: 12 }); f.text(X(6.4) + 10, Y(0) + 7, 'x_{1}', { size: 22 });
  f.arrow([[X(0), Y(0)], [X(0), Y(5.0)]], { roughness: 0.4, headSize: 12 }); f.text(X(0) - 8, Y(5.0) - 12, 'x_{2}', { size: 22, anchor: 'middle' });
  f.text(X(0) + 30, Y(4.95), 'two of the sizing variables', { size: 19, color: C.light });
  const blob = closedSpline([[1.1, 2.4], [1.7, 1.2], [3.6, 1.0], [4.9, 1.25], [5.25, 2.6], [4.9, 3.8], [3.6, 4.25], [2.2, 4.1], [1.3, 3.4]]);
  const poly = blob.map(M);
  f.area(poly, { fill: C.green, opacity: 0.85 });
  f.line([...poly, poly[0]], { sw: 2.6, roughness: 0.5, color: C.grn });
  f.text(X(1.55), Y(3.55), 'A', { size: 30, weight: 700, color: C.grn });
  f.text(X(3.6), Y(4.25) - 16, 'gain at ss', { size: 20, color: C.gray, anchor: 'middle' });
  f.text(X(5.25) + 14, Y(2.6) + 7, 'PM at ff', { size: 20, color: C.gray });
  f.text(X(4.1), Y(1.0) + 34, 'UGF at ss', { size: 20, color: C.gray, anchor: 'middle' });
  // nominal: on the boundary, half its cloud outside
  for (const p of [[1.65, 0.95], [2.15, 1.45], [1.75, 1.4], [2.1, 0.98], [1.55, 1.25], [2.25, 1.15], [1.9, 0.85], [2.0, 1.55], [1.5, 1.0], [2.3, 1.4], [1.8, 1.1], [2.05, 1.28]]) {
    f.dot(X(p[0]), Y(p[1]), 4.5, { fill: inside(p, blob) ? C.gray : C.red });
  }
  f.dot(X(1.9), Y(1.19), 9, { fill: C.red, stroke: C.white, sw: 2 });
  f.text(X(1.42), Y(0.62), 'nominal', { size: 21, weight: 700, color: C.red, anchor: 'middle' });
  // center: largest inscribed circle
  f.ellipse(X(3.6), Y(2.6), 320, 320, { stroke: C.blu, dash: [9, 7], roughness: 0.4, sw: 2.2 });
  for (const p of [[3.4, 2.4], [3.9, 2.8], [3.5, 2.9], [3.8, 2.3], [3.3, 2.7], [3.95, 2.55], [3.6, 2.2], [3.7, 3.0], [3.25, 2.45], [3.85, 2.95], [3.55, 2.65], [3.75, 2.5]]) f.dot(X(p[0]), Y(p[1]), 4.5, { fill: C.gray });
  f.arrow([[X(3.6) + 12, Y(2.6)], [X(5.2) - 4, Y(2.6)]], { head: 'both', headSize: 9, sw: 2, color: C.blu, roughness: 0.3 });
  f.text(X(4.55), Y(2.6) - 10, 't', { size: 22, weight: 700, color: C.blu, anchor: 'middle' });
  f.arrow([[X(3.6), Y(2.6) - 12], [X(3.6), Y(4.2) + 4]], { head: 'both', headSize: 9, sw: 2, color: C.blu, roughness: 0.3 });
  f.text(X(3.6) + 10, Y(3.6), 't', { size: 22, weight: 700, color: C.blu });
  f.dot(X(3.6), Y(2.6), 9, { fill: C.blu, stroke: C.white, sw: 2 });
  f.text(X(3.72), Y(3.18), 'center', { size: 21, weight: 700, color: C.blu });
  // slide along the power axis
  f.arrow([[X(3.56), Y(2.48)], [X(3.33), Y(1.8)]], { dash: [6, 6], headSize: 10, sw: 2, color: C.org, roughness: 0.3 });
  f.ellipse(X(3.3), Y(1.7), 140, 140, { stroke: C.org, dash: [6, 6], roughness: 0.4, sw: 2 });
  f.dot(X(3.3), Y(1.7), 8, { fill: C.white, stroke: C.org, sw: 3 });
  f.text(X(3.42), Y(1.52), 'slide', { size: 21, weight: 700, color: C.org });
  // explanations
  const px = 800, pw = 500;
  f.text(px, 150, 'A: every spec met at every corner', { size: 21, weight: 700, color: C.grn });
  f.text(px, 180, 'the cloud around a point is its variation; yield is the part of the cloud inside A', { size: 20, color: C.gray, maxWidth: pw, lh: 1.3 });
  f.dot(px + 9, 268, 9, { fill: C.red }); f.text(px + 30, 275, 'nominal', { size: 22, weight: 700, color: C.red });
  f.text(px + 30, 305, 'the smallest W_{n} and I_{B} that pass. It sits on the boundary, so half of its cloud is outside A: 50 % yield on that spec.', { size: 20, color: C.gray, maxWidth: pw - 30, lh: 1.3 });
  f.dot(px + 9, 420, 9, { fill: C.blu }); f.text(px + 30, 427, 'center', { size: 22, weight: 700, color: C.blu });
  f.text(px + 30, 457, 'the largest inscribed circle in normalized slack t. The binding specs touch it at once.', { size: 20, color: C.gray, maxWidth: pw - 30, lh: 1.3 });
  f.dot(px + 9, 546, 8, { fill: C.white, stroke: C.org, sw: 3 }); f.text(px + 30, 553, 'slide', { size: 22, weight: 700, color: C.org });
  f.text(px + 30, 583, 'the least I_{B} whose re-centered slack still clears the floor.', { size: 20, color: C.gray, maxWidth: pw - 30, lh: 1.3 });
  f.save();
}

export function centeringLoop() {
  const f = new Fig({ h: 640, seed: 14, name: 'system-designer-centering-loop', title: 'The centering loop: maximize the smallest slack over every corner and seed' });
  const opt = f.box(43, 190, 280, 130, { fill: C.cream, lines: [{ t: 'optimizer', size: 26 }, { t: 'derivative-free, on log x', color: C.gray, size: 20 }] });
  f.text(183, 160, 'starts from the stage 3 sizing', { size: 19, color: C.gray, anchor: 'middle' });
  // corner x seed grid
  const gx = 470, gy = 150, cell = 40, gap = 6;
  const cs = ['tt', 'ss', 'ff', 'sf', 'fs'];
  cs.forEach((c, r) => {
    for (let s = 0; s < 7; s++) f.box(gx + s * (cell + gap), gy + r * (cell + gap), cell, cell, { fill: s === 0 ? C.blue : C.peach, sw: 1.8, roughness: 0.6 });
    f.text(gx - 14, gy + r * (cell + gap) + cell / 2 + 7, c, { size: 20, weight: 700, anchor: 'end' });
  });
  const gw = 7 * cell + 6 * gap, gh = 5 * cell + 4 * gap;
  f.text(gx + cell / 2, gy - 14, 'nominal', { size: 19, color: C.gray, anchor: 'middle' });
  f.text(gx + cell + gap + (6 * cell + 5 * gap) / 2, gy - 14, 'N mismatch seeds', { size: 19, color: C.gray, anchor: 'middle' });
  f.arrow([[opt.r + 10, 255], [gx - 52, 255]], { label: 'sizing x', lsize: 20 });
  f.text(gx + gw + 30, gy + 60, 'every run in parallel,', { size: 20, color: C.gray });
  f.text(gx + gw + 30, gy + 88, 'same seeds for every x', { size: 20, color: C.gray });
  f.text(gx + gw + 30, gy + 142, 'corners: global variation', { size: 20, color: C.gray });
  f.text(gx + gw + 30, gy + 170, 'seeds: local mismatch only', { size: 20, color: C.gray });
  // slack
  const sl = f.box(430, 470, 610, 84, { fill: C.white, lines: [{ t: 's_{ic} = [ sense_{i} · (f_{ic} − b_{i}) − kσ_{i} ] / |b_{i}|', size: 23, weight: 400 }] });
  f.arrow([[gx + gw / 2, gy + gh + 10], [gx + gw / 2, sl.t - 10]], { label: 'f_{ic}, and σ_{i} from the seeds', lside: 1, lsize: 20 });
  const mn = f.box(43, 470, 280, 84, { fill: C.green, lines: [{ t: 't(x) = min_{i,c} s_{ic}', size: 23, weight: 400 }] });
  f.arrow([[sl.l - 10, 512], [mn.r + 10, 512]]);
  f.arrow([[183, mn.t - 10], [183, opt.b + 10]], { label: 'maximize t', lside: 1, lsize: 20, lcolor: C.grn, lweight: 700 });
  f.text(43, 606, 'Converged: full Monte Carlo at every corner, then again after extraction (G2).', { size: 20, color: C.gray });
  f.save();
}

export function layoutLoop() {
  const f = new Fig({ h: 640, seed: 15, name: 'system-designer-layout-loop', title: 'Layout enters once for a block, and every time for a cell' });
  // (a)
  f.text(43, 122, '(a) Analog block: the loop runs once', { size: 23, weight: 700 });
  const a = [['size and center', 'schematic + parasitic-scale corner', C.blue], ['generate the layout', 'DRC and LVS clean', C.peach], ['extract, same benches', 'the post-layout gate', C.green]]
    .map(([t, s, c], i) => f.box(43, 160 + i * 140, 350, 90, { fill: c, lines: [t, { t: s, color: C.gray, size: 20 }] }));
  f.arrow([[218, a[0].b + 8], [218, a[1].t - 8]]); f.arrow([[218, a[1].b + 8], [218, a[2].t - 8]]);
  f.arrow([[a[2].r + 8, a[2].cy], [440, a[2].cy], [440, a[0].cy], [a[0].r + 10, a[0].cy]], { color: C.blu, sw: 2.8 });
  f.text(458, 300, '**once:** extracted\nR and C go back\nas fixed parasitics,\nthen re-center', { size: 20, color: C.blu, lh: 1.3 });
  f.plot([[655, 110], [655, 610]], { color: C.rule, sw: 2, dash: [5, 8] });
  // (b)
  f.text(700, 122, '(b) Cell or tile: layout is inside the objective', { size: 23, weight: 700 });
  const op = f.box(700, 180, 250, 100, { fill: C.cream, lines: ['optimizer'] });
  const su = f.box(1040, 180, 261, 100, { fill: C.blue, lines: ['surrogate', { t: "fitted to the\ngenerator's layouts", color: C.gray, size: 19 }], gap: 2 });
  const ge = f.box(1040, 440, 261, 100, { fill: C.peach, lines: ['generator', { t: 'DRC and LVS as feasibility', color: C.gray, size: 19 }] });
  const ex = f.box(700, 440, 250, 100, { fill: C.green, lines: ['extract, bench', { t: 'what the gate sees', color: C.gray, size: 19 }] });
  f.arrow([[op.r + 8, op.cy], [su.l - 8, su.cy]], { label: 'ranks', lsize: 20 });
  f.arrow([[su.cx, su.b + 8], [ge.cx, ge.t - 8]], { label: 'top K only', lside: 1, lsize: 20 });
  f.arrow([[ge.l - 8, ge.cy], [ex.r + 8, ex.cy]], { label: 'layout', lsize: 20 });
  f.arrow([[ex.cx - 40, ex.t - 8], [op.cx - 40, op.b + 8]], { label: 'extracted\nnumber', lsize: 20, lside: -1 });
  f.arrow([[ex.r - 10, ex.t - 8], [su.l + 20, su.b + 8]], { color: C.light, dash: [8, 7], sw: 2 });
  f.text(1014, 372, 'refit on a new\ngenerator or kit', { size: 19, color: C.light, lh: 1.3 });
  f.text(700, 600, 'The gate number is always the extracted one.', { size: 20, color: C.gray });
  f.save();
}

export function minimum() {
  const f = new Fig({ h: 730, seed: 16, name: 'system-designer-minimum', title: 'The minimum: the least budget whose centered slack still clears the floor' });
  const x0 = 130, x1 = 960, y0 = 540, sy = 880;
  const X = (B) => x0 + (x1 - x0) * Math.log(B / 6) / Math.log(26 / 6), Y = (t) => y0 - sy * t;
  // measured points, taken from the original figure's coordinates: B = 6 (26/6)^(x/10), t = y/8
  const raw = [[0.854, -0.68], [1.876, 0.576], [2.375, 1.248], [2.689, 1.568], [2.765, 1.728], [2.915, 1.904], [5.006, 3.16], [9.164, 3.248]];
  const pts = raw.map(([x, y]) => [6 * Math.pow(26 / 6, x / 10), y / 8]);
  console.log('  minimum fig points:', pts.map(([b, t]) => `${b.toFixed(2)} µA: ${t.toFixed(3)}`).join(', '));
  f.rect(x0, Y(0), x1 - x0, Y(-0.1) - Y(0), { fill: C.redfill, opacity: 0.6 });
  f.text(x1 - 12, Y(-0.05) + 7, 't < 0: some spec fails at some corner', { size: 19, color: C.red, anchor: 'end' });
  f.arrow([[x0, Y(-0.1)], [x1 + 36, Y(-0.1)]], { roughness: 0.4, headSize: 12 });
  f.arrow([[x0, Y(-0.1)], [x0, Y(0.47)]], { roughness: 0.4, headSize: 12 });
  f.text(x0 + 16, Y(0.47) + 8, 'centered slack t*(B)', { size: 21 });
  f.text((x0 + x1) / 2, Y(-0.1) + 70, 'budget B: bias current (µA, log scale)', { size: 21, anchor: 'middle' });
  for (const B of [6, 8, 10, 15, 20, 25]) { f.line([[X(B), Y(-0.1) - 6], [X(B), Y(-0.1) + 6]], { roughness: 0.2, sw: 2 }); f.text(X(B), Y(-0.1) + 30, String(B), { size: 20, color: C.gray, anchor: 'middle' }); }
  for (const t of [0, 0.1, 0.2, 0.3, 0.4]) { f.line([[x0 - 6, Y(t)], [x0 + 6, Y(t)]], { roughness: 0.2, sw: 2 }); f.text(x0 - 14, Y(t) + 7, t === 0 ? '0' : t.toFixed(1), { size: 20, color: C.gray, anchor: 'end' }); }
  f.plot([[x0, Y(0.2)], [x1, Y(0.2)]], { color: C.grn, sw: 2.4, dash: [9, 7] });
  f.text(x1 + 8, Y(0.2) + 7, 'floor t = 0.2', { size: 20, weight: 700, color: C.grn });
  f.plot([...pts.map(([b, t]) => [X(b), Y(t)]), [X(26), Y(pts[7][1])]], { color: C.ink, sw: 3.2 });
  pts.slice(0, 7).forEach(([b, t]) => f.dot(X(b), Y(t), 6, { fill: C.ink, stroke: C.white, sw: 1.5 }));
  // the center
  f.dot(X(pts[7][0]), Y(pts[7][1]), 10, { fill: C.blu, stroke: C.white, sw: 2 });
  f.text(X(pts[7][0]), Y(pts[7][1]) - 24, '**center:** t = 0.406 at 23 µA', { size: 21, color: C.blu, anchor: 'middle' });
  // the minimum
  f.dot(X(9.04), Y(0.2), 10, { fill: C.white, stroke: C.org, sw: 3.4 });
  f.arrow([[X(9.04) + 96, Y(0.2) + 96], [X(9.04) + 12, Y(0.2) + 12]], { color: C.org, headSize: 11 });
  f.text(X(9.04) + 104, Y(0.2) + 106, '**minimum:** 9.04 µA (33 µW)', { size: 21, color: C.org });
  f.text(X(9.04) + 104, Y(0.2) + 134, 'the least budget whose centered\nslack clears the floor', { size: 20, color: C.gray, lh: 1.3 });
  // notes
  const nx = 1010;
  f.text(nx, 190, 'Each point is the slack\nafter re-centering at a\nfixed bias current.', { size: 20, color: C.gray, lh: 1.32 });
  f.text(nx, 450, 't*(B) never falls as B\ngrows, so bisect on B.', { size: 20, color: C.gray, lh: 1.32 });
  f.save();
}

export function spread() {
  const f = new Fig({ h: 620, seed: 17, name: 'system-designer-mean-and-spread', title: 'Centering sets the mean, not the spread' });
  const X = (g) => 110 + (g - 8) * 140, yb = 520;
  const g1 = (g) => yb - 150 * Math.exp(-((g - 12) ** 2) / 2), g2 = (g) => yb - 300 * Math.exp(-((g - 12) ** 2) / 0.5);
  // failing tail of the wide distribution
  f.area([[X(8), yb], ...range(8, 10, 60).map((g) => [X(g), g1(g)]), [X(10), yb]], { fill: C.red, opacity: 0.45 });
  f.arrow([[X(8) - 10, yb], [X(16) + 40, yb]], { roughness: 0.4, headSize: 12 });
  for (const g of [8, 10, 12, 14, 16]) { f.line([[X(g), yb - 6], [X(g), yb + 6]], { roughness: 0.2, sw: 2 }); f.text(X(g), yb + 32, `${g} GHz`, { size: 20, color: C.gray, anchor: 'middle' }); }
  f.plot([[X(12), yb], [X(12), 150]], { color: C.light, sw: 2, dash: [4, 7] });
  f.text(X(12) + 14, 136, 'both means at 12 GHz: the same 20 % margin', { size: 20, color: C.gray });
  f.plot(range(8, 16, 240).map((g) => [X(g), g1(g)]), { color: C.org, sw: 3.2, dash: [10, 7] });
  f.plot(range(9.6, 14.4, 240).map((g) => [X(g), g2(g)]), { color: C.blu, sw: 3.4 });
  f.line([[X(10), yb + 8], [X(10), 150]], { color: C.red, sw: 3, roughness: 0.3 });
  f.text(X(10) - 12, 136, 'spec: 10 GHz minimum', { size: 20, weight: 700, color: C.red, anchor: 'end' });
  // labels
  f.arrow([[X(9.0), 392], [X(9.55), yb - 14]], { color: C.org, headSize: 10 });
  f.text(X(9.0), 344, 'σ = 1 GHz', { size: 21, color: C.org, weight: 700, anchor: 'middle' });
  f.text(X(9.0), 374, '2.3 % fail', { size: 24, color: C.red, weight: 700, anchor: 'middle' });
  f.arrow([[X(13.3), 290], [X(12.5) + 8, 300]], { color: C.blu, headSize: 10 });
  f.text(X(13.4), 280, 'σ = 0.5 GHz', { size: 21, color: C.blu, weight: 700 });
  f.text(X(13.4), 312, '32 ppm fail', { size: 24, color: C.blu, weight: 700 });
  f.text(X(13.4), 344, 'the spec is 4σ away, not 2σ', { size: 20, color: C.gray });
  f.text(110, 596, 'Same mean, same margin. Only the spread decides the yield, and trim, calibration and larger devices are what move it.', { size: 20, color: C.gray });
  f.save();
}

export function roles() {
  const f = new Fig({ h: 570, seed: 18, name: 'system-designer-roles', title: 'The agent writes, the optimizer searches, an independent check decides' });
  const y = 220, h = 160;
  const you = f.box(43, y, 230, h, { fill: C.cream, lines: [{ t: 'you', size: 26 }, { t: 'spec, acceptance criteria, deadlines, waivers', color: C.gray, size: 20 }] });
  const ag = f.box(366, y, 270, h, { fill: C.blue, lines: [{ t: 'agent', size: 26 }, { t: 'writes netlists, Verilog-A, benches, generators, check scripts', color: C.gray, size: 20 }] });
  const sim = f.box(729, y, 240, h, { fill: C.peach, lines: [{ t: 'simulator', size: 26 }, { t: 'plus the optimizer, which owns every search', color: C.gray, size: 20 }] });
  const chk = f.box(1062, y, 239, h, { fill: C.green, lines: [{ t: 'independent check', size: 23 }, { t: 'recomputes the deciding number from raw data', color: C.gray, size: 20 }] });
  f.arrow([[you.r + 8, you.cy], [ag.l - 8, ag.cy]], { label: 'spec', lsize: 20 });
  f.arrow([[ag.r + 8, ag.cy], [sim.l - 8, sim.cy]], { label: 'text', lsize: 20 });
  f.arrow([[sim.r + 8, sim.cy], [chk.l - 8, chk.cy]], { label: 'raw data', lsize: 19 });
  // pictures back to you
  f.arrow([[ag.cx, ag.t - 8], [ag.cx, 150], [you.cx, 150], [you.cx, you.t - 8]], { color: C.blu });
  f.text((ag.cx + you.cx) / 2, 134, 'rendered schematics and plots', { size: 20, color: C.blu, anchor: 'middle' });
  f.text(ag.cx + 24, 156, 'text in, picture out', { size: 20, color: C.gray });
  // verdict to you, never through the agent
  f.arrow([[chk.cx, chk.b + 8], [chk.cx, 478], [you.cx, 478], [you.cx, you.b + 8]], { color: C.grn, sw: 2.8 });
  f.text((chk.cx + you.cx) / 2, 514, 'the gate verdict goes to you, never through the agent', { size: 22, weight: 700, color: C.grn, anchor: 'middle' });
  f.text(ag.cx, ag.b + 34, 'never grades its own work', { size: 20, weight: 700, color: C.red, anchor: 'middle' });
  f.save();
}

if (process.argv[1].endsWith('figs_c.mjs')) { intents(); ota(); acceptance(); centeringLoop(); layoutLoop(); minimum(); spread(); roles(); }
