// Figures 1 to 5: product of hand-offs, golden bench, the flow, burn-down tree, headroom.
import { Fig, C, measure } from './figkit.mjs';

export function product() {
  const f = new Fig({ h: 600, seed: 1, name: 'system-designer-handoffs', title: 'P(success) is a product: one weak hand-off sinks the chip' });
  const states = ['spec', 'architecture', 'schematic', 'layout', 'system', 'silicon', 'shipped part'];
  const leaks = [
    "specs fixed before the system's sensitivity is known",
    'a spec that is just met sits at 50 % yield',
    'parasitics, layout effects, coupling',
    'coupling, bias, start-up order, control logic',
    'models wrong by an unknown amount',
    'finite test time; interfaces margin cannot see',
  ];
  const fixes = ['stage 1', 'stages 2 to 4', 'stages 5 and 6', 'equivalence checks, functional gate', 'model margin, trim', 'observability, test'];
  const bw = 136, pitch = 187, y = 118, bh = 64;
  states.forEach((s, i) => {
    const x = 43 + i * pitch;
    f.box(x, y, bw, bh, { fill: i === 0 ? C.cream : i === 6 ? C.green : C.white, lines: [{ t: s, size: 21, weight: 600 }] });
    if (i < 6) {
      const cx = x + bw + (pitch - bw) / 2;
      f.arrow([[x + bw + 7, y + bh / 2], [x + pitch - 7, y + bh / 2]], { headSize: 12 });
      f.text(cx, y - 6, `p_{${i + 1}}`, { size: 24, weight: 700, anchor: 'middle' });
      f.line([[cx, y + bh / 2 + 16], [cx, 232]], { color: C.rule, sw: 1.6, dash: [4, 6], roughness: 0.2 });
      f.text(cx, 262, leaks[i], { size: 19, color: C.red, anchor: 'middle', maxWidth: 172, lh: 1.28 });
      f.text(cx, 412, fixes[i], { size: 19, color: C.grn, weight: 700, anchor: 'middle', maxWidth: 172, lh: 1.28 });
    }
  });
  f.text(43, 262, 'why it\nleaks', { size: 19, color: C.gray, lh: 1.28 });
  f.text(43, 412, 'raised\nby', { size: 19, color: C.gray, lh: 1.28 });
  f.line([[43, 372], [1301, 372]], { color: C.rule, sw: 1.6, roughness: 0.3 });
  f.text(672, 520, 'P(success) ≈ p_{1} · p_{2} · p_{3} · p_{4} · p_{5} · p_{6}', { size: 28, weight: 700, anchor: 'middle' });
  f.text(672, 562, 'six hand-offs at 90 % each multiply to 53 %; at 99 % each, to 94 %', { size: 21, color: C.gray, anchor: 'middle' });
  f.save();
}

export function goldenBench() {
  const f = new Fig({ h: 650, seed: 2, name: 'system-designer-golden-bench', title: 'One bench judges every view, and nobody edits the bench' });
  const views = [
    ['golden model', 'one Verilog-A block', C.blue],
    ['block diagram', 'children as models', C.blue],
    ['transistor blocks', 'models burned down', C.peach],
    ['extracted layout', 'with R, C and coupling', C.peach],
  ];
  const bench = f.box(455, 112, 262, 396, { fill: C.cream, lines: [{ t: 'golden bench', size: 26 }, { t: ' ', size: 8 }, { t: 'written once,\nat stage 1', color: C.gray }, { t: ' ', size: 8 }, { t: 'every limit is a\nparameter named\nafter its spec', color: C.gray }] });
  views.forEach(([a, b, col], i) => {
    const v = f.box(43, 112 + i * 104, 320, 84, { fill: col, lines: [a, { t: b, color: C.gray, size: 20 }] });
    f.arrow([[v.r + 10, v.cy], [bench.l - 10, v.cy]]);
  });
  f.text(203, 548, 'four views of the same design', { size: 20, color: C.gray, anchor: 'middle' });
  const chk = f.box(815, 250, 250, 120, { fill: C.green, lines: ['independent check', { t: 'recomputes the\ndeciding number', color: C.gray, size: 20 }] });
  f.arrow([[bench.r + 10, 310], [chk.l - 10, 310]], { label: 'raw data', lsize: 19 });
  const dm = f.diamond(1200, 310, 200, 124, { lines: [{ t: 'slack ≥', size: 22, weight: 400 }, { t: 'margin?', size: 22, weight: 700 }] });
  f.arrow([[chk.r + 8, 310], [dm.l - 8, 310]]);
  f.arrow([[dm.cx, dm.t - 6], [dm.cx, 178]]);
  f.text(dm.cx, 160, 'yes: next block', { size: 21, color: C.grn, weight: 700, anchor: 'middle' });
  f.arrow([[dm.cx, dm.b + 6], [dm.cx, 440]]);
  f.text(dm.cx, 468, 'no: back to the stage\nthat owns the spec', { size: 21, color: C.red, weight: 700, anchor: 'middle' });
  // the illegal way back
  f.arrow([[dm.cx, 512], [dm.cx, 596], [586, 596], [586, bench.b + 10]], { color: C.red, dash: [10, 8] });
  f.line([[874, 580], [906, 612]], { color: C.red, sw: 4.5 }); f.line([[906, 580], [874, 612]], { color: C.red, sw: 4.5 });
  f.text(890, 640, 'never: a bench edited to pass', { size: 20, color: C.red, anchor: 'middle' });
  f.save();
}

export function flow() {
  const f = new Fig({ h: 1262, seed: 3, name: 'system-designer-flow', title: 'Eight gated stages, and only four legal ways back' });
  const stages = [
    ['1. Spec table, golden model, golden bench', 'split to fundamental blocks; specs flow down with margin', C.cream],
    ['2. Topology per block', 'three candidates compared by arithmetic; a decision record', C.white],
    ['3. Sizing from corner tables', 'g_{m}/I_{D} or I_{D}/W intents; burn the models down to zero', C.blue],
    ['4. Design centering', 'maximize the smallest slack over corners and kσ mismatch', C.blue],
    ['5. Layout', 'generator code; constraints as check scripts', C.peach],
    ['6. Post-layout', 'the same benches on the extracted netlist', C.peach],
    ['7. Optional: the minimum', 'least area or power that still clears the post-layout floor', C.white],
    ['8. Sign-off and handoff', 'legal, functional, parametric, reliable; export the intents', C.green],
  ];
  const gates = ['G0', 'decision record', 'G1, G1f', 'G2', 'G3, G4', 'G5, G6', 'G5 at the yield bound', 'G7'];
  const X = 345, W = 590, H = 80, P = 136, Y0 = 104;
  const b = [];
  // forward arrows first, so gate pills sit on top of them
  for (let i = 0; i < 8; i++) {
    const y = Y0 + i * P;
    const yEnd = i < 7 ? y + P - 5 : y + H + 62;
    f.arrow([[X + W / 2, y + H + 4], [X + W / 2, yEnd]], { headSize: 12 });
  }
  stages.forEach(([t, s, col], i) => {
    const y = Y0 + i * P;
    b.push(f.box(X, y, W, H, { fill: col, dash: i === 6 ? [9, 7] : null, lines: [{ t, size: 23 }, { t: s, size: 19, color: C.gray }] }));
    const gw = measure(gates[i], 18, 700) + 26, gy = y + H + 12;
    f.box(X + W / 2 - gw / 2, gy, gw, 30, { sw: 1.8, roughness: 0.6, pad: 2, lines: [{ t: gates[i], size: 18, weight: 700 }] });
  });
  f.text(X + W / 2, Y0 + 7 * P + H + 88, 'to silicon, with a trim knob for what margin cannot see', { size: 20, color: C.gray, anchor: 'middle' });

  // the only legal ways back (red, dashed), on the right
  const back = (from, to, note) => {
    const xr = X + W, xo = xr + 34;
    f.arrow([[xr + 6, b[from].cy - 14], [xo, b[from].cy - 14], [xo, b[to].cy + 14], [xr + 8, b[to].cy + 14]], { color: C.red, dash: [9, 7], headSize: 12 });
    f.text(xo + 18, (b[from].cy + b[to].cy) / 2 - 22, note, { size: 19, color: C.red, maxWidth: 300, lh: 1.26 });
  };
  back(1, 0, 'no candidate fits this supply and kit: renegotiate the split or the spec');
  back(2, 1, 'a spec that sizing cannot meet goes back to the topology');
  back(3, 2, 'no center clears the margin floor at the power budget');
  back(5, 4, 'a post-layout miss: fix the largest contributor in layout first');
  // the minimum's own loop
  {
    const xr = X + W, xo = xr + 34, c = b[6];
    f.arrow([[xr + 6, c.cy + 16], [xo, c.cy + 16], [xo, c.cy - 16], [xr + 8, c.cy - 16]], { headSize: 12 });
    f.text(xo + 18, c.cy - 6, 'the generator re-lays out and extracts every candidate', { size: 19, color: C.gray, maxWidth: 300, lh: 1.26 });
  }
  // sizing and layout loop (blue), on the left
  {
    const xo = X - 36;
    f.arrow([[X - 6, b[5].cy], [xo, b[5].cy], [xo, b[2].cy], [X - 8, b[2].cy]], { color: C.blu, sw: 2.8, headSize: 13 });
    f.text(43, b[2].cy + 62, 'sizing and layout loop', { size: 20, color: C.blu, weight: 700 });
    f.text(43, b[2].cy + 96, '**analog block:** runs once. Extracted R and C return to the benches as fixed parasitics, then re-center.', { size: 19, color: C.gray, maxWidth: 252, lh: 1.26 });
    f.text(43, b[2].cy + 252, '**cell or tile:** stages 3 to 6 are one evaluation, and the gate number is the extracted one.', { size: 19, color: C.gray, maxWidth: 252, lh: 1.26 });
  }
  // legend
  f.line([[60, 150], [112, 150]], { sw: 2.3 }); f.text(124, 157, 'forward, through a gate', { size: 19, color: C.gray });
  f.line([[60, 184], [112, 184]], { color: C.red, dash: [9, 7] }); f.text(124, 191, 'a legal way back', { size: 19, color: C.gray });
  f.line([[60, 218], [112, 218]], { color: C.blu, sw: 2.8 }); f.text(124, 225, 'part of the flow', { size: 19, color: C.gray });
  f.save();
}

export function burnDown() {
  const f = new Fig({ h: 690, seed: 4, name: 'system-designer-burn-down', title: 'Retire one model at a time, leaf first, until none are left' });
  const node = (cx, y, w, name, sub, col, order) => {
    const b = f.box(cx - w / 2, y, w, 84, { fill: col, lines: [name, { t: sub, color: C.gray, size: 19 }] });
    f.badge(b.r - 4, b.t + 4, order, { r: 17, fill: C.ink });
    return b;
  };
  const dp = node(218, 440, 350, 'diffpair *', 'diffpair_tail → M1 M2 M5 M6, I_{ref}', C.peach, 3);
  const mi = node(590, 440, 300, 'mirror *', 'cmirror → M3 M4', C.peach, 2);
  const s1 = node(404, 276, 320, 'stage1', 'ota_beh → XDP, XLD', C.blue, 4);
  const cs = node(840, 276, 340, 'cs_stage *', 'cs_stage → M6 M7 M8, I_{ref}', C.peach, 1);
  const top = node(622, 112, 340, 'opamp2', 'opamp_beh → XS1, XS2, C_{c}', C.blue, 5);
  const tee = (p, kids) => {
    const ym = (p.b + kids[0].t) / 2;
    f.wire([[p.cx, p.b + 3], [p.cx, ym]]);
    f.wire([[kids[0].cx, ym], [kids[kids.length - 1].cx, ym]]);
    for (const k of kids) f.wire([[k.cx, ym], [k.cx, k.t - 3]]);
  };
  tee(top, [s1, cs]); tee(s1, [dp, mi]);
  // legend on the right
  const lx = 1070;
  f.text(lx, 140, 'each node:', { size: 20, color: C.gray });
  f.text(lx, 168, 'model → what\nreplaces it', { size: 20, color: C.gray, lh: 1.25 });
  f.box(lx, 230, 26, 26, { fill: C.blue, sw: 1.8, roughness: 0.6 }); f.text(lx + 38, 250, 'a diagram of children', { size: 19, color: C.gray });
  f.box(lx, 268, 26, 26, { fill: C.peach, sw: 1.8, roughness: 0.6 }); f.text(lx + 38, 288, 'transistors', { size: 19, color: C.gray });
  f.badge(lx + 13, 322, 1, { r: 13, size: 16 }); f.text(lx + 38, 329, 'order of retirement', { size: 19, color: C.gray });
  // progress bar
  f.text(lx, 420, 'Verilog-A models left', { size: 20, weight: 700 });
  [5, 4, 3, 2, 1, 0].forEach((n, i) => {
    f.box(lx + i * 40, 438, 34, 34, { fill: n === 0 ? C.green : C.white, sw: 1.8, roughness: 0.6, lines: [{ t: String(n), size: 19, weight: 700 }] });
  });
  f.text(lx, 502, 'the progress bar', { size: 19, color: C.gray });
  f.text(43, 588, '* a fundamental block: one known topology, one sizing procedure, a spec sheet measurable on its own pins.', { size: 20, color: C.gray });
  f.text(43, 620, 'A leaf retires when its transistors pass its own golden bench. A parent retires only after all its children,', { size: 20, color: C.gray });
  f.text(43, 648, "when the children's diagram matches the parent's own model on the parent's bench.", { size: 20, color: C.gray });
  f.save();
}

export function headroom() {
  const f = new Fig({ h: 690, seed: 5, name: 'system-designer-headroom', title: 'At 0.8 V, every stacked device takes 0.15 V from the output swing' });
  const yg = 600, pxV = 500, yv = yg - 0.8 * pxV; // ground and V_DD rails, to scale
  const bwid = 200;
  f.line([[150, yv], [1290, yv]], { sw: 2.3, roughness: 0.4 }); f.text(140, yv + 7, 'V_{DD} = 0.8 V', { size: 20, anchor: 'end' });
  f.line([[150, yg], [1290, yg]], { sw: 2.3, roughness: 0.4 }); f.text(140, yg + 7, '0 V', { size: 20, anchor: 'end' });
  const cols = [
    { cx: 330, name: 'telescopic cascode', n: '5 devices in the stack', bot: ['tail', 'input pair', 'cascode'], top: ['cascode', 'current source'], swing: '0.05 V' },
    { cx: 720, name: 'folded cascode', n: '4 devices in the output branch', bot: ['current sink', 'cascode'], top: ['cascode', 'current source'], swing: '0.2 V' },
    { cx: 1110, name: 'two-stage output', n: '2 devices', bot: ['driver'], top: ['load'], swing: '0.5 V' },
  ];
  const h = 0.15 * pxV;
  for (const c of cols) {
    f.text(c.cx, 116, c.name, { size: 24, weight: 700, anchor: 'middle' });
    f.text(c.cx, 146, c.n, { size: 20, color: C.gray, anchor: 'middle' });
    const x = c.cx - bwid / 2;
    c.bot.forEach((t, i) => f.box(x, yg - (i + 1) * h, bwid, h, { fill: C.blue, roughness: 0.7, lines: [{ t, size: 20, weight: 400 }] }));
    c.top.forEach((t, i) => f.box(x, yv + (c.top.length - 1 - i) * h, bwid, h, { fill: C.peach, roughness: 0.7, lines: [{ t, size: 20, weight: 400 }] }));
    const y1 = yv + c.top.length * h, y2 = yg - c.bot.length * h;
    f.rect(x + 2, y1 + 2, bwid - 4, y2 - y1 - 4, { fill: C.green });
    f.box(x, y1, bwid, y2 - y1, { fill: 'none', stroke: C.grn, sw: 2.6, roughness: 0.6 });
    if (y2 - y1 > 60) {
      f.text(c.cx, (y1 + y2) / 2 - 4, c.swing, { size: 30, weight: 700, color: C.grn, anchor: 'middle' });
      f.text(c.cx, (y1 + y2) / 2 + 24, 'left for the output', { size: 19, color: C.gray, anchor: 'middle' });
    } else {
      f.arrow([[x + bwid + 62, (y1 + y2) / 2], [x + bwid + 8, (y1 + y2) / 2]], { color: C.grn, headSize: 11 });
      f.text(x + bwid + 70, (y1 + y2) / 2 - 2, c.swing, { size: 30, weight: 700, color: C.grn });
      f.text(x + bwid + 70, (y1 + y2) / 2 + 24, 'left', { size: 19, color: C.gray });
    }
  }
  // one brick = one V_Dsat
  f.arrow([[212, yg - h + 7], [212, yg - 7]], { head: 'both', headSize: 10, color: C.gray, sw: 2 });
  f.text(200, yg - h / 2 - 4, 'V_{Dsat}', { size: 20, color: C.gray, anchor: 'end' });
  f.text(200, yg - h / 2 + 22, '≈ 0.15 V', { size: 20, color: C.gray, anchor: 'end' });
  f.box(43, 640, 22, 22, { fill: C.peach, sw: 1.6, roughness: 0.5 }); f.text(74, 658, 'PMOS, hanging from V_{DD}', { size: 19, color: C.gray });
  f.box(330, 640, 22, 22, { fill: C.blue, sw: 1.6, roughness: 0.5 }); f.text(361, 658, 'NMOS, standing on ground', { size: 19, color: C.gray });
  f.text(1301, 658, 'drawn to scale: 0.15 V per device', { size: 19, color: C.gray, anchor: 'end' });
  f.save();
}

if (process.argv[1].endsWith('figs_a.mjs')) { product(); goldenBench(); flow(); burnDown(); headroom(); }
