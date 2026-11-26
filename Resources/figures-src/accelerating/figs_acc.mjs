// Figures for "Accelerating Analog Design with LLM Usage".
import { Fig, C, measure } from './figkit.mjs';

export function modes() {
  const f = new Fig({ h: 800, seed: 21, name: 'accelerating-modes', title: 'Run, loop, decide: who holds each stage' });
  const cols = [
    { k: 'RUN', x: 300, w: 310, fill: C.blue, sub: 'once, unattended' },
    { k: 'LOOP', x: 630, w: 320, fill: C.green, sub: 'repeats to a gate or a stop rule' },
    { k: 'DECIDE', x: 970, w: 331, fill: C.cream, sub: 'you' },
  ];
  const Y0 = 196, P = 66, H = 48;
  for (const c of cols) {
    f.rect(c.x, 104, c.w, Y0 + 8 * P - 104 + 2, { fill: c.fill, opacity: 0.38 });
    f.text(c.x + c.w / 2, 138, c.k, { size: 24, weight: 700, anchor: 'middle' });
    f.text(c.x + c.w / 2, 166, c.sub, { size: 19, color: C.gray, anchor: 'middle' });
  }
  const rows = [
    ['Spec, model, bench', { RUN: 'draft table, model, bench', DECIDE: 'sign G0, freeze the bench' }],
    ['Topology', { RUN: 'three candidates, computed', DECIDE: 'pick from the record' }],
    ['Sizing', { LOOP: 'size, swap a model, same bench' }],
    ['Centering', { LOOP: 'optimizer maximizes the slack' }],
    ['Layout', { LOOP: 'generator to DRC and LVS clean', DECIDE: 'look at the first layout' }],
    ['Post-layout', { RUN: 'same benches, extracted', DECIDE: 'own the first gap' }],
    ['Minimum (optional)', { LOOP: 'bisect the budget' }],
    ['Sign-off', { RUN: 'assemble the evidence', DECIDE: 'sign, waive in writing' }],
  ];
  rows.forEach(([name, cells], i) => {
    const y = Y0 + i * P;
    if (i > 0) f.line([[43, y - 9], [1301, y - 9]], { color: C.rule, sw: 1.4, roughness: 0.2 });
    f.badge(60, y + H / 2, i + 1, { r: 15, size: 17 });
    f.text(86, y + H / 2 + 7, name, { size: 21, weight: 600 });
    let prev = null;
    for (const c of cols) {
      if (!cells[c.k]) continue;
      const b = f.box(c.x + 10, y, c.w - 20, H, { fill: c.fill, roughness: 0.8, sw: 2, dash: i === 6 ? [8, 6] : null, lines: [{ t: cells[c.k], size: 19, weight: 400 }], pad: 6 });
      if (prev) f.arrow([[prev.r + 6, prev.cy], [b.l - 8, b.cy]], { headSize: 11 });
      prev = b;
    }
  });
  f.text(43, Y0 + 8 * P + 34, 'Every back edge to stage 1 or 2, every waiver and every stalled loop lands in the decide column.', { size: 20, color: C.gray });
  f.save();
}

function padlock(f, x, y, s = 1) {
  f.line([[x + 5 * s, y], [x + 5 * s, y - 9 * s], [x + 9 * s, y - 14 * s], [x + 15 * s, y - 14 * s], [x + 19 * s, y - 9 * s], [x + 19 * s, y]], { sw: 2.4, roughness: 0.3, curve: true });
  f.box(x, y, 24 * s, 18 * s, { fill: C.ink, sw: 2, roughness: 0.4 });
}

export function loop() {
  const f = new Fig({ h: 690, seed: 22, name: 'accelerating-loop', title: 'A loop needs a number, a check it cannot edit, and a reason to stop' });
  const ag = f.box(43, 130, 270, 104, { fill: C.blue, lines: ['agent', { t: 'one change', color: C.gray, size: 20 }] });
  const rn = f.box(400, 130, 270, 104, { fill: C.peach, lines: ['run', { t: 'every corner, fixed seeds', color: C.gray, size: 20 }] });
  const gt = f.box(757, 130, 330, 104, { fill: C.green, lines: ['gate', { t: 'frozen bench, independent check', color: C.gray, size: 19 }] });
  f.arrow([[ag.r + 8, ag.cy], [rn.l - 8, rn.cy]]); f.arrow([[rn.r + 8, rn.cy], [gt.l - 8, gt.cy]]);
  const d1 = f.diamond(922, 356, 250, 124, { lines: [{ t: 'slack ≥ margin?', size: 21, weight: 700 }] });
  f.arrow([[gt.cx, gt.b + 6], [d1.cx, d1.t - 6]], { label: 'slack per spec, per corner', lside: 1, lsize: 19 });
  const ok = f.box(1100, 304, 201, 104, { fill: C.green, lines: [{ t: 'stop: pass', size: 23 }, { t: 'full gate set,\nthen your review', color: C.gray, size: 19 }], gap: 2 });
  f.arrow([[d1.r + 4, d1.cy], [ok.l - 8, ok.cy]], { label: 'yes', lsize: 20, lcolor: C.grn, lweight: 700 });
  const d2 = f.diamond(520, 356, 330, 124, { lines: [{ t: 'budget left,', size: 21, weight: 700 }, { t: 'still gaining?', size: 21, weight: 700 }] });
  f.arrow([[d1.l - 4, d1.cy], [d2.r + 6, d2.cy]], { label: 'no', lsize: 20, lcolor: C.red, lweight: 700 });
  f.arrow([[d2.l - 4, d2.cy], [178, d2.cy], [178, ag.b + 8]], { color: C.blu, sw: 2.8 });
  f.text(190, d2.cy - 14, 'yes: next change', { size: 20, color: C.blu, weight: 700 });
  const as = f.box(370, 500, 300, 104, { fill: C.cream, lines: [{ t: 'stop: ask you', size: 23 }, { t: 'best point, binding spec\nand corner, two options', color: C.gray, size: 19 }], gap: 2 });
  f.arrow([[d2.cx, d2.b + 4], [as.cx, as.t - 8]], { label: 'no', lside: 1, lsize: 20, lcolor: C.red, lweight: 700 });
  const lg = f.box(797, 500, 250, 104, { fill: C.white, lines: [{ t: 'log', size: 23 }, { t: 'change, numbers, verdict', color: C.gray, size: 19 }] });
  f.arrow([[d1.cx, d1.b + 4], [lg.cx, lg.t - 8]], { dash: [8, 7], color: C.gray, label: 'every iteration', lside: 1, lsize: 19 });
  padlock(f, 43, 648, 1.1);
  f.text(84, 664, '**Frozen inside the loop:** bench, spec, margin, corner list, seeds.', { size: 20, color: C.gray });
  f.save();
}

export function toolMap() {
  const f = new Fig({ h: 770, seed: 23, name: 'accelerating-tool-map', title: 'Where each tool enters the flow' });
  const stages = ['Spec', 'Topology', 'Sizing', 'Centering', 'Layout', 'Post-layout', 'Minimum', 'Sign-off'];
  const X0 = 452, CW = 106, Y0 = 268, P = 62;
  stages.forEach((s, i) => {
    f.badge(X0 + i * CW + CW / 2, 122, i + 1, { r: 15, size: 17 });
    f.text(X0 + i * CW + CW / 2, 164, s, { size: 18, color: C.gray, anchor: 'middle' });
  });
  f.text(43, 216, 'harness', { size: 21, weight: 700 }); f.text(140, 216, 'Schemify', { size: 20, color: C.gray });
  f.box(X0 + 4, 186, 8 * CW - 8, 48, { fill: C.cream, roughness: 0.8, lines: [{ t: 'the one door: schematic, docs pages, plugins, skills, the log', size: 19, weight: 400 }] });
  const rows = [
    ['model compiler', 'VerA', [1, 3], C.blue],
    ['deck translator', 'SPRack', [1, 3, 4, 6, 8], C.blue],
    ['simulator', 'ESPice', [1, 3, 4, 6, 7, 8], C.blue],
    ['lookup tables', 'GmIdW', [2, 3], C.green],
    ['netlist to picture', 'cktImg', [1, 3], C.green],
    ['layout generator', 'Substrate2', [5, 7], C.peach],
    ['physical verification', 'GPurify', [5, 6, 7, 8], C.peach],
  ];
  rows.forEach(([role, tool, on, fill], r) => {
    const y = Y0 + r * P;
    f.line([[43, y - 8], [1301, y - 8]], { color: C.rule, sw: 1.4, roughness: 0.2 });
    const w = f.text(43, y + 30, role, { size: 21, weight: 700 }).width;
    f.text(43 + w + 14, y + 30, tool, { size: 20, color: C.gray });
    for (let i = 1; i <= 8; i++) {
      const cx = X0 + (i - 1) * CW + CW / 2;
      if (on.includes(i)) f.box(cx - 40, y + 3, 80, 40, { fill, roughness: 0.8, sw: 2 });
      else f.dot(cx, y + 23, 3, { fill: C.rule });
    }
  });
  const yb = Y0 + 7 * P + 26;
  f.text(43, yb, '**Bold:** the role the flow needs. Gray: my default for it. Swap the tool and the row stays.', { size: 20, color: C.gray });
  f.save();
}

export function harness() {
  const f = new Fig({ h: 720, seed: 24, name: 'accelerating-harness', title: 'One door: the agent talks to the harness, the harness talks to the tools' });
  const you = f.box(43, 280, 190, 120, { fill: C.cream, lines: [{ t: 'you', size: 26 }, { t: 'spec, picks,\nwaivers', color: C.gray, size: 20 }], gap: 2 });
  const HX = 376;
  const hb = f.box(HX, 112, 540, 500, { fill: C.white, sw: 2.8 });
  f.text(HX + 24, 150, 'Schemify', { size: 26, weight: 700 }); f.text(HX + 146, 150, 'the harness', { size: 20, color: C.gray });
  const ag = f.box(HX + 24, 176, 492, 76, { fill: C.blue, lines: [{ t: 'agent + flow skill', size: 23 }, { t: 'writes text, never grades', color: C.gray, size: 19 }], gap: 2 });
  f.text(HX + 24, 288, 'verbs', { size: 20, weight: 700 });
  const verbs = [['status', 'caps', 'doc'], ['lut', 'edit', 'view'], ['run', 'gate', 'render'], ['loop', 'ask', 'log']];
  verbs.forEach((row, r) => row.forEach((v, c) => {
    f.box(HX + 24 + c * 167, 302 + r * 52, 158, 42, { fill: C.mist, sw: 1.8, roughness: 0.6, lines: [{ t: v, size: 20, weight: 600 }] });
  }));
  f.box(HX + 24, 524, 492, 62, { fill: C.cream, roughness: 0.8, lines: [{ t: 'frozen files, gate verdicts, loop budgets, one log', size: 20, weight: 400 }] });
  f.arrow([[you.r + 8, you.cy - 22], [hb.l - 10, you.cy - 22]], { label: 'decide', lsize: 19 });
  f.arrow([[hb.l - 8, you.cy + 22], [you.r + 10, you.cy + 22]], { label: 'ask, render', lside: 1, lsize: 19 });
  const sockets = [['model compiler', 'VerA', C.blue], ['simulator', 'ESPice', C.blue], ['deck translator', 'SPRack, built in', C.blue], ['lookup tables', 'GmIdW, built in', C.green], ['netlist to picture', 'cktImg, built in', C.green], ['layout generator', 'Substrate2', C.peach], ['physical verification', 'GPurify', C.peach]];
  sockets.forEach(([role, tool, fill], i) => {
    const y = 112 + i * 72;
    const b = f.box(1010, y, 291, 60, { fill, roughness: 0.8, dash: [9, 6], lines: [{ t: role, size: 20 }, { t: tool, color: C.gray, size: 18 }], gap: 0 });
    f.arrow([[hb.r + 8, b.cy], [b.l - 10, b.cy]], { headSize: 11 });
  });
  f.text(1155, 648, 'dashed: swap any socket,\nthe verbs stay', { size: 19, color: C.gray, anchor: 'middle', lh: 1.3 });
  f.text(646, 656, 'No side door: the agent never calls a tool directly.', { size: 21, weight: 700, color: C.red, anchor: 'middle' });
  f.text(646, 688, 'That is what lets the harness enforce the freezes and the budgets.', { size: 20, color: C.gray, anchor: 'middle' });
  f.save();
}

export function systemPrompt() {
  const f = new Fig({ h: 690, seed: 25, name: 'accelerating-system-prompt', title: 'The system prompt in three layers: one static, two generated' });
  const L = [
    ['flow skill', 'static, tool-agnostic\nstages, gates, modes, loop contract, never list', C.cream, 'written once, cached'],
    ['caps', 'generated: role to tool, kit, corners, tables present', C.blue, 'changes when a tool changes'],
    ['status', 'generated: stage, open gates, frozen hashes, log tail', C.green, 'changes every session'],
  ];
  const b = L.map(([t, s, fill, tag], i) => {
    const bx = f.box(43, 112 + i * 166, 560, 116, { fill, gap: 3, lines: [{ t, size: 25 }, { t: s, color: C.gray, size: 19 }] });
    f.text(323, 112 + i * 166 + 140, tag, { size: 18, color: C.light, anchor: 'middle' });
    return bx;
  });
  f.text(1000, 128, 'What a session would otherwise re-explore', { size: 21, weight: 700, anchor: 'middle' });
  const Q = [
    ['What is the flow, and what may I never do?', 0],
    ['Which simulator, compiler and checker?', 1],
    ['Which kit, corners and tables?', 1],
    ['Where is the project, and what passed?', 2],
    ['What was decided last time, and why?', 2],
  ];
  Q.forEach(([q, k], i) => {
    const y = 158 + i * 92;
    const qb = f.box(740, y, 561, 60, { fill: C.white, roughness: 0.8, lines: [{ t: q, size: 20, weight: 400 }] });
    f.arrow([[qb.l - 8, qb.cy], [b[k].r + 12, b[k].cy + (i === 2 ? 24 : i === 4 ? 24 : i === 1 || i === 3 ? -24 : 0)]], { color: C.gray, sw: 2, headSize: 11 });
  });
  f.text(672, 656, 'Three reads replace a round of exploration, and the agent starts at the first open gate.', { size: 21, weight: 700, anchor: 'middle' });
  f.save();
}

if (process.argv[1].endsWith('figs_acc.mjs')) { modes(); loop(); toolMap(); harness(); systemPrompt(); }
