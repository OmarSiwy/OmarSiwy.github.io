// figkit.mjs — a small hand-drawn figure kit: rough.js strokes, Figtree text
// converted to outlines (so the SVG needs no fonts), 1344 px wide like the
// figures in "Verilog-A for Architecture and Testbenches".
import rough from 'roughjs';
import opentype from 'opentype.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const loadFont = (f) => opentype.parse(new Uint8Array(fs.readFileSync(path.join(HERE, 'fonts', f))).buffer);
const FONTS = {
  400: [loadFont('figtree-latin-400-normal.woff'), loadFont('Inter-Regular.otf')],
  600: [loadFont('figtree-latin-600-normal.woff'), loadFont('Inter-SemiBold.otf')],
  700: [loadFont('figtree-latin-700-normal.woff'), loadFont('Inter-Bold.otf')],
};

export const C = {
  ink: '#1b1b1b', gray: '#555555', light: '#8c8c8c', rule: '#c9c9c9',
  white: '#ffffff', blue: '#dee9f8', peach: '#fce7de', cream: '#fff1d6', green: '#d3eed3', mist: '#f2f2f2',
  red: '#c8423d', grn: '#17a117', blu: '#2a6fc9', org: '#d9822b', pur: '#7a55c7',
  redfill: '#f8d4d0',
};

const n1 = (v) => String(Math.round(v * 10) / 10);
// opentype.js 2.0 toPathData() emits NaN for some values, so serialise commands here
function pd(pathObj) {
  let d = '';
  for (const c of pathObj.commands) {
    if (c.type === 'M' || c.type === 'L') d += c.type + n1(c.x) + ' ' + n1(c.y);
    else if (c.type === 'Q') d += 'Q' + n1(c.x1) + ' ' + n1(c.y1) + ' ' + n1(c.x) + ' ' + n1(c.y);
    else if (c.type === 'C') d += 'C' + n1(c.x1) + ' ' + n1(c.y1) + ' ' + n1(c.x2) + ' ' + n1(c.y2) + ' ' + n1(c.x) + ' ' + n1(c.y);
    else if (c.type === 'Z') d += 'Z';
  }
  return d;
}
const r1 = (d) => d.replace(/-?\d+\.\d+/g, (m) => String(Math.round(parseFloat(m) * 10) / 10));

// ---------- text ----------
function parseRuns(str, weight) {
  // markup: **bold**, _{sub}, ^{sup}
  const runs = [];
  let i = 0, bold = false, buf = '';
  const flush = (mode = 'n') => { if (buf) { runs.push({ text: buf, weight: bold ? 700 : weight, mode }); buf = ''; } };
  while (i < str.length) {
    if (str.startsWith('**', i)) { flush(); bold = !bold; i += 2; continue; }
    if ((str[i] === '_' || str[i] === '^') && str[i + 1] === '{') {
      flush();
      const j = str.indexOf('}', i);
      buf = str.slice(i + 2, j); flush(str[i] === '_' ? 'sub' : 'sup');
      i = j + 1; continue;
    }
    buf += str[i++];
  }
  flush();
  return runs;
}
function pickFont(ch, weight) {
  const list = FONTS[weight] || FONTS[400];
  for (const f of list) { if (f.charToGlyph(ch).index > 0) return f; }
  if (ch.trim()) console.warn(`  !! no glyph for "${ch}" (U+${ch.codePointAt(0).toString(16)})`);
  return list[0];
}
function layoutRuns(runs, size) {
  // returns glyph placements relative to x=0 on the baseline
  const out = []; let x = 0;
  for (const run of runs) {
    const s = run.mode === 'n' ? size : size * 0.7;
    const dy = run.mode === 'sub' ? size * 0.2 : run.mode === 'sup' ? -size * 0.38 : 0;
    let prev = null, prevFont = null;
    for (const ch of run.text) {
      const font = pickFont(ch, run.weight);
      const g = font.charToGlyph(ch);
      const k = s / font.unitsPerEm;
      if (prev && prevFont === font) { try { const kv = font.getKerningValue(prev, g); if (Number.isFinite(kv)) x += kv * k; } catch (e) { /* no kerning */ } }
      out.push({ g, x, dy, s });
      x += g.advanceWidth * k; prev = g; prevFont = font;
    }
    if (run.mode !== 'n') x += size * 0.03;
  }
  return { glyphs: out, width: x };
}
export function measure(str, size = 22, weight = 400) {
  return layoutRuns(parseRuns(str, weight), size).width;
}
function wrapLine(str, size, weight, maxWidth) {
  if (!maxWidth || measure(str, size, weight) <= maxWidth) return [str];
  const words = str.split(' '); const lines = []; let cur = '';
  let bold = false; // carry ** state across lines
  const count = (s) => (s.match(/\*\*/g) || []).length;
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (cur && measure((bold ? '**' : '') + t, size, weight) > maxWidth) {
      lines.push((bold ? '**' : '') + cur + ((count(cur) % 2 === 1) !== bold ? '**' : ''));
      if (count(cur) % 2 === 1) bold = !bold;
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push((bold ? '**' : '') + cur);
  return lines;
}

// ---------- figure ----------
export class Fig {
  constructor({ w = 1344, h = 560, seed = 1, title = null, name = 'fig' } = {}) {
    this.w = w; this.h = h; this.name = name; this.items = []; this.seed = seed * 1000;
    this.gen = rough.generator();
    this.alt = title || '';
    if (title) this.text(43, 58, title, { size: 28, weight: 700 });
  }
  _seed() { return ++this.seed; }
  _emit(drawable, { dash = null, cap = 'round' } = {}) {
    for (const p of this.gen.toPaths(drawable)) {
      const fill = p.fill && p.fill !== 'none' ? p.fill : 'none';
      const stroke = p.stroke && p.stroke !== 'none' ? p.stroke : 'none';
      let s = `<path d="${r1(p.d)}" fill="${fill}" stroke="${stroke}"`;
      if (stroke !== 'none') s += ` stroke-width="${p.strokeWidth}" stroke-linecap="${cap}" stroke-linejoin="round"`;
      if (dash && stroke !== 'none') s += ` stroke-dasharray="${dash.join(' ')}"`;
      this.items.push(s + '/>');
    }
  }
  raw(svg) { this.items.push(svg); return this; }

  text(x, y, str, { size = 22, weight = 400, color = C.ink, anchor = 'start', lh = 1.32, valign = 'base', maxWidth = null, opacity = 1 } = {}) {
    let lines = [];
    for (const l of String(str).split('\n')) lines.push(...wrapLine(l, size, weight, maxWidth));
    const H = lines.length * size * lh;
    let y0 = y;
    if (valign === 'middle') y0 = y - H / 2 + size * lh / 2 + size * 0.34;
    if (valign === 'top') y0 = y + size * 0.95;
    let d = '', wmax = 0;
    lines.forEach((line, i) => {
      const { glyphs, width } = layoutRuns(parseRuns(line, weight), size);
      wmax = Math.max(wmax, width);
      const x0 = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
      for (const q of glyphs) d += pd(q.g.getPath(x0 + q.x, y0 + i * size * lh + q.dy, q.s));
    });
    this.items.push(`<path d="${d}" fill="${color}"${opacity < 1 ? ` opacity="${opacity}"` : ''}/>`);
    return { width: wmax, height: H, lines: lines.length };
  }

  // stack of lines centred in a box: [{t,size,weight,color}] or strings
  label(cx, cy, lines, { gap = 6, anchor = 'middle', maxWidth = null } = {}) {
    const L = lines.map((l, i) => (typeof l === 'string' ? { t: l } : l)).map((l, i) => ({
      size: i === 0 ? 24 : 21, weight: i === 0 ? 700 : 400, color: C.ink, ...l,
    }));
    // expand wrapping first
    const rows = [];
    for (const l of L) for (const piece of String(l.t).split('\n')) for (const w of wrapLine(piece, l.size, l.weight, maxWidth)) rows.push({ ...l, t: w });
    const H = rows.reduce((a, l) => a + l.size * 1.22, 0) + gap * (rows.length - 1);
    let y = cy - H / 2;
    for (const l of rows) {
      const lhp = l.size * 1.22;
      this.text(cx, y + lhp * 0.5 + l.size * 0.35, l.t, { size: l.size, weight: l.weight, color: l.color, anchor });
      y += lhp + gap;
    }
    return H;
  }

  box(x, y, w, h, { fill = C.white, stroke = C.ink, sw = 2.3, roughness = 1.0, dash = null, lines = null, gap = 6, pad = 14, fillStyle = 'solid', align = 'middle' } = {}) {
    const d = this.gen.rectangle(x, y, w, h, { seed: this._seed(), roughness, bowing: 0.8, stroke, strokeWidth: sw, fill: fill === 'none' ? undefined : fill, fillStyle, hachureGap: 7, fillWeight: 1 });
    this._emit(d, { dash });
    if (lines) {
      if (align === 'middle') this.label(x + w / 2, y + h / 2, lines, { gap, maxWidth: w - 2 * pad });
      else this.label(x + pad, y + h / 2, lines, { gap, maxWidth: w - 2 * pad, anchor: 'start' });
    }
    return { x, y, w, h, cx: x + w / 2, cy: y + h / 2, l: x, r: x + w, t: y, b: y + h };
  }
  diamond(cx, cy, w, h, { fill = C.white, stroke = C.ink, sw = 2.3, lines = null } = {}) {
    const pts = [[cx, cy - h / 2], [cx + w / 2, cy], [cx, cy + h / 2], [cx - w / 2, cy]];
    this._emit(this.gen.polygon(pts, { seed: this._seed(), roughness: 0.9, bowing: 0.6, stroke, strokeWidth: sw, fill, fillStyle: 'solid' }));
    if (lines) this.label(cx, cy, lines);
    return { cx, cy, l: cx - w / 2, r: cx + w / 2, t: cy - h / 2, b: cy + h / 2 };
  }
  ellipse(cx, cy, w, h, { fill = 'none', stroke = C.ink, sw = 2.3, roughness = 0.8, dash = null } = {}) {
    this._emit(this.gen.ellipse(cx, cy, w, h, { seed: this._seed(), roughness, stroke, strokeWidth: sw, fill: fill === 'none' ? undefined : fill, fillStyle: 'solid', curveFitting: 0.97 }), { dash });
  }
  dot(cx, cy, r = 6, { fill = C.ink, stroke = null, sw = 2 } = {}) {
    this.items.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${sw}"` : ''}/>`);
  }
  poly(pts, { fill = C.white, stroke = C.ink, sw = 2.3, roughness = 0.9, dash = null } = {}) {
    this._emit(this.gen.polygon(pts, { seed: this._seed(), roughness, bowing: 0.6, stroke, strokeWidth: sw, fill: fill === 'none' ? undefined : fill, fillStyle: 'solid' }), { dash });
  }
  // clean (non-rough) filled region, e.g. shading under a curve
  area(pts, { fill = C.mist, opacity = 1 } = {}) {
    this.items.push(`<path d="M${pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}Z" fill="${fill}"${opacity < 1 ? ` opacity="${opacity}"` : ''}/>`);
  }
  rect(x, y, w, h, { fill = C.mist, opacity = 1 } = {}) { this.area([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { fill, opacity }); }

  line(pts, { color = C.ink, sw = 2.3, dash = null, roughness = 0.7, multi = false, curve = false, bowing = 0.7, cap = 'round' } = {}) {
    const o = { seed: this._seed(), roughness, bowing, stroke: color, strokeWidth: sw, disableMultiStroke: !multi, preserveVertices: true };
    const d = curve ? this.gen.curve(pts, o) : this.gen.linearPath(pts, o);
    this._emit(d, { dash, cap });
  }
  // exact data curve with a faint second pass, so plots stay honest
  plot(pts, { color = C.ink, sw = 3, dash = null } = {}) {
    this.items.push(`<path d="M${pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''}/>`);
  }
  _head(tip, from, { color, sw, size = 15 }) {
    const a = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
    for (const da of [0.42, -0.42]) {
      const p = [tip[0] - size * Math.cos(a + da), tip[1] - size * Math.sin(a + da)];
      this.line([p, tip], { color, sw, roughness: 0.35 });
    }
  }
  arrow(pts, { color = C.ink, sw = 2.3, dash = null, head = 'end', roughness = 0.7, curve = false, headSize = 15, label = null, lpos = 0.5, lside = -1, loff = 14, lsize = 20, lcolor = C.gray, lanchor = 'middle', lweight = 400 } = {}) {
    this.line(pts, { color, sw, dash, roughness, curve });
    const n = pts.length;
    if (head === 'end' || head === 'both') this._head(pts[n - 1], pts[n - 2], { color, sw, size: headSize });
    if (head === 'start' || head === 'both') this._head(pts[0], pts[1], { color, sw, size: headSize });
    if (label) {
      // place along the longest segment
      let best = 0, bi = 0;
      for (let i = 0; i < n - 1; i++) { const L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); if (L > best) { best = L; bi = i; } }
      const [a, b] = [pts[bi], pts[bi + 1]];
      const mx = a[0] + (b[0] - a[0]) * lpos, my = a[1] + (b[1] - a[1]) * lpos;
      const horiz = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
      if (horiz) this.text(mx, my + (lside < 0 ? -loff : loff + lsize * 0.75), label, { size: lsize, color: lcolor, anchor: lanchor, weight: lweight });
      else this.text(mx + (lside < 0 ? -loff : loff), my + lsize * 0.35, label, { size: lsize, color: lcolor, anchor: lside < 0 ? 'end' : 'start', weight: lweight });
    }
  }
  // numbered badge
  badge(cx, cy, str, { r = 16, fill = C.ink, color = C.white, size = 19 } = {}) {
    this.dot(cx, cy, r, { fill });
    this.text(cx, cy + size * 0.35, String(str), { size, weight: 700, color, anchor: 'middle' });
  }
  // a stack of "table sheets" (lookup tables)
  sheets(x, y, w, h, labels, { fill = C.blue, off = 14, size = 20 } = {}) {
    const n = labels.length;
    for (let i = n - 1; i >= 0; i--) {
      const bx = x + i * off, by = y + i * off;
      this.box(bx, by, w, h, { fill, roughness: 0.8 });
    }
    return { x, y, w, h };
  }

  // ---------- schematic symbols ----------
  wire(pts, o = {}) { this.line(pts, { roughness: 0.45, sw: 2.2, ...o }); }
  node(x, y) { this.dot(x, y, 4.5); }
  gnd(x, y, s = 1) {
    this.wire([[x, y], [x, y + 10 * s]]);
    this.wire([[x - 16 * s, y + 10 * s], [x + 16 * s, y + 10 * s]]);
    this.wire([[x - 10 * s, y + 17 * s], [x + 10 * s, y + 17 * s]]);
    this.wire([[x - 4 * s, y + 24 * s], [x + 4 * s, y + 24 * s]]);
  }
  cap(x, y1, y2, { label = null, lsize = 21 } = {}) {
    const m = (y1 + y2) / 2;
    this.wire([[x, y1], [x, m - 6]]); this.wire([[x, m + 6], [x, y2]]);
    this.wire([[x - 18, m - 6], [x + 18, m - 6]], { sw: 2.6 }); this.wire([[x - 18, m + 6], [x + 18, m + 6]], { sw: 2.6 });
    if (label) this.text(x + 28, m + lsize * 0.35, label, { size: lsize });
  }
  isrc(x, y1, y2, { down = true, label = null, lsize = 21, lside = 1 } = {}) {
    const m = (y1 + y2) / 2, r = 22;
    this.wire([[x, y1], [x, m - r]]); this.wire([[x, m + r], [x, y2]]);
    this.ellipse(x, m, 2 * r, 2 * r, { roughness: 0.5, sw: 2.2 });
    const a = down ? [[x, m - 11], [x, m + 11]] : [[x, m + 11], [x, m - 11]];
    this.arrow(a, { roughness: 0.3, headSize: 9, sw: 2 });
    if (label) this.text(x + lside * 34, m + lsize * 0.35, label, { size: lsize, anchor: lside > 0 ? 'start' : 'end' });
  }
  // MOSFET, channel vertical. NMOS: drain on top. PMOS: source on top. flip=true puts the gate on the right.
  mos(x, y, { type = 'n', flip = false, s = 1.25, label = null, lsize = 20, lcolor = C.gray, lgap = 12 } = {}) {
    const f = flip ? -1 : 1;
    const X = (dx) => x + f * dx * s, Y = (dy) => y + dy * s;
    this.wire([[X(0), Y(-20)], [X(0), Y(20)]], { sw: 2.8 });          // channel
    this.wire([[X(-9), Y(-15)], [X(-9), Y(15)]], { sw: 2.4 });         // gate plate
    this.wire([[X(-9), Y(0)], [X(-34), Y(0)]]);                        // gate lead
    this.wire([[X(0), Y(-14)], [X(22), Y(-14)], [X(22), Y(-36)]]);     // top terminal
    this.wire([[X(0), Y(14)], [X(22), Y(14)], [X(22), Y(36)]]);        // bottom terminal
    if (type === 'n') this._head([X(16), Y(14)], [X(2), Y(14)], { color: C.ink, sw: 2, size: 9 });
    else this._head([X(5), Y(-14)], [X(20), Y(-14)], { color: C.ink, sw: 2, size: 9 });
    if (label) this.text(X(22) + f * lgap, Y(0) + lsize * 0.35, label, { size: lsize, color: lcolor, anchor: flip ? 'end' : 'start' });
    const top = [X(22), Y(-36)], bot = [X(22), Y(36)], g = [X(-34), Y(0)];
    return type === 'n' ? { g, d: top, s: bot } : { g, s: top, d: bot };
  }

  svg() {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img"><title>${this.alt.replace(/[<&>]/g, '').replace(/\*\*|[_^]\{|\}/g, '')}</title><rect width="${this.w}" height="${this.h}" fill="#ffffff"/>${this.items.join('')}</svg>`;
  }
  save(outDir = path.join(HERE, 'out')) {
    fs.mkdirSync(outDir, { recursive: true });
    const base = path.join(outDir, this.name);
    fs.writeFileSync(base + '.svg', this.svg());
    execFileSync('rsvg-convert', ['-w', String(this.w), base + '.svg', '-o', base + '.png']);
    execFileSync('convert', [base + '.png', '-quality', '88', '-define', 'webp:method=6', base + '.webp']);
    const kb = (f) => (fs.statSync(f).size / 1024).toFixed(0) + ' kB';
    console.log(`${this.name}: ${this.w}x${this.h}  svg ${kb(base + '.svg')}  webp ${kb(base + '.webp')}`);
  }
}
