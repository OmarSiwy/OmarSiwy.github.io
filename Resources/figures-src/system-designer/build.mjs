// Rebuild every figure: node build.mjs   (needs rsvg-convert and ImageMagick `convert` on PATH)
import * as a from './figs_a.mjs';
import * as b from './figs_b.mjs';
import * as c from './figs_c.mjs';
for (const mod of [a, b, c]) for (const fn of Object.values(mod)) if (typeof fn === 'function') fn();
