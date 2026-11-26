---
name: writing-verilog-a
description: Verilog-A / Verilog-AMS behavioral models and testbenches that swap with the schematic. Use when writing, editing, or reviewing a .va/.vams file, an architecture-level block model, a mixed-level testbench, or model-vs-schematic validation.
---

# Writing Verilog-A: Style Guide

## Summary

- Model = what block does at pins. Schematic = how transistors do it.
- Model and `.SUBCKT` = two views, one socket. Every rule serves the **swap**.
- Full worked examples: https://github.com/OmarSiwy/OmarSiwy.github.io/blob/main/Blogs/Verilog-A%20for%20Architecture%20and%20Testbenches.md

## Steps

1. **Cut.** One module = one schematic cell, one owner. Done: every cut at a driven node, every feedback loop inside one block, top level wiring only.
2. **Contract.** Name, pin order, pin meaning, signal range match `.SUBCKT`. Done: supply, ground, bias, enable, clock, trim pins all present before any behavior.
3. **Model ideal.** Gain, swing only. Done: block lints clean, block testbench passes.
4. **Add effects.** One parameter per effect, each with a neutral value. Done: each new parameter maps to one schematic measurement.
5. **Margin.** Every parameter has min/typ/max agreed with block designer. Done: spec met with every sensitive parameter at worst value together.
6. **Testbench.** Self-checking, same file for every mix of views. Done: every measurement prints `got`, `want`, `ok=`.
7. **Validate.** Same testbench on model and schematic at every corner. Done: every number within tolerance stated in advance, ranges back-annotated, top-level corners rerun.

## Interface

- Reference every voltage to a pin: `V(out, vss)`.
- Inputs load driver (`cin`). Outputs drive through `rout`.
- Block specs live with block. Top-level instances carry no parameter overrides.
- Parameters = block specs (`gain`, `bw`, `vos`). Device names (`M3`, `gm1`, mirror ratio) belong in schematic.
- Every parameter gets a `from` range.

## Bias and Supply

- Bias = signal: pin, direction, load, check.
- One bias wire, one consumer.
- Consumer pin looks like `vb_nom / ib_nom` ohms.
- Check: bias within 10% of nominal while enabled. Print FAULT / valid with `@(above(...))`.
- Enable and supply-low fade output through smooth `tanh` gate.
- Start-up state on internal node with time-constant parameter.
- Draw supply current `I(vdd, vss)` so top-level power adds up.

## Solver-Friendly Code

- Threshold: `@(cross(V(in, vss) - vth))`.
- Discrete level to output: `transition(q, td, tr)`, `tr` as long as acceptable.
- Stepwise value inside `transition`; multiply by `V(vdd, vss)` outside.
- Signal limit: sixth-order form `v / pow(1 + u2*u2*u2, 1.0/6.0)`. Gate: `tanh`.
- One unconditional contribution per branch.
- Continuous state on nodes (`ddt`, `idt`, internal node). Discrete state assigned only inside `@` events, initialized in `@(initial_step)`.
- Real math: `1.0/2.0`, `ln()` natural log, `!` logical not.

## Variation

- Supply, temperature in equations: `0.5 * V(vdd, vss)`, `$temperature`.
- Process: one factor (`k_rc`) scales every RC together.
- Mismatch: per-instance `seed`, `$rdist_normal`, sigma scales with sqrt(units).

## Testbench

- Parts: untouched DUT, ramped supplies, enable sequence, clocks, stimulus, checkers, pin monitors.
- Checks live in testbench as pin monitors. Checks inside a model vanish on swap.
- View list (`views.vh`, `ifndef BLOCK_SCH`) = only file changing between runs.
- Swap one block or one pair at a time.
- Test plan first: power-up, connectivity, static, dynamic, corners, bias pairs.
- Dynamic: coherent sine, `f_in = M/N * f_s`, N power of two, M odd, no window.
- Every reported number = a model parameter.

## VerA Limits

- `vera --run`: fixed-step backward Euler, events fire on next `//!` grid point (W0750). Put grid points on clock edges.
- `--spice`: numeric R, C, L, V, I, E, F, G, H cards; M, Q, J, D with Verilog-A `.MODEL`. Full PDK netlists go to circuit simulator.
- OSDI: approximate event timing, no `$strobe`. Check event blocks with `--run` first.
- Module beats same-name `.SUBCKT` (W0951).

## Checklist

- [ ] Name, pin order, pin meaning match schematic cell
- [ ] Supply, bias, enable, clock pins present and used
- [ ] Every voltage pin-referenced
- [ ] Bias pin loaded, checked; supply current drawn
- [ ] Parameters = specs with `from` ranges
- [ ] Every effect has neutral value
- [ ] Every parameter maps to one schematic measurement
- [ ] Smooth limits, `cross` thresholds, `transition` outputs
- [ ] `vera` lint clean
- [ ] Testbench prints `ok=` per check, passes on both views
- [ ] Parameters back-annotated, ranges cover every corner
