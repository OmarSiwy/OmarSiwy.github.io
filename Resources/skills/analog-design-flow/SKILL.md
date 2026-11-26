---
name: analog-design-flow
description: Gated analog and mixed-signal design flow, spec to sign-off, for an agent working inside a schematic and simulation harness. Says per stage what a human decides, what runs unattended, what may loop, and which gate ends it. Use for any analog block or chip work (spec table, Verilog-A golden model, bench, topology choice, gm/ID or ID/W sizing, corners, centering, layout, extraction, sign-off), and whenever asked "what next", "can this run overnight", "why did the gate fail", or to resume a design session.
---

# Analog Design Flow

## Summary

- Design dies at hand-offs. P(success) = product of hand-offs. Each hand-off = executable check with margin.
- Labor split: agent writes. Optimizer searches. Independent check grades. Human owns spec, bench, waivers.
- Three modes. **DECIDE** = human. **RUN** = once, unattended. **LOOP** = repeat until gate or stop rule.
- Roles, not tools. `caps` names the tool behind each role. Swap a tool, flow unchanged.
- Reasoning: https://github.com/OmarSiwy/OmarSiwy.github.io/blob/main/Blogs/The%20System%20Designer%20Approach%20to%20Analog.md and https://github.com/OmarSiwy/OmarSiwy.github.io/blob/main/Blogs/Accelerating%20Analog%20Design%20with%20LLM%20Usage.md

## Session Start

1. `status`. Stage, open gates, frozen hashes, log tail.
2. `caps`. Role-to-tool map, kit, corners, tables present.
3. Resume at first open gate. Redo nothing the log marks done. Never explore the tree for what these two print.

## Verbs

Harness roles. Same verbs on any toolchain.

- `status`, `caps`: orient.
- `doc <cell>`: cell page. Spec rows, intent, decision record, gate history.
- `lut <device> <corner> <index>=<value> L=<l>`: table lookup. Sweep only if table missing.
- `edit <cell|model|bench|generator>`: frozen files refuse.
- `view <block>=beh|sch|ext`: swap view. Bench untouched.
- `run <bench> corners= mc= seeds=`: parallel. Returns run id, raw-data path.
- `gate <G> <block>`: frozen bench, independent recompute. Returns slack per spec per corner, verdict.
- `render <cell|plot|layout>`: picture for human review.
- `loop goal= budget= stop=`: harness counts, logs, halts.
- `ask`: one question, evidence, options, pick. Blocks that branch only.
- `log`: decision, source, run id.

## Stages

Each: mode. Work. Gate. Done. Back edge.

1. **Spec.** RUN draft, DECIDE sign. Spec table (condition, target + margin, unit, measurement), golden model, golden bench, hierarchy to fundamental blocks, sensitivity sweep. Specs flow down with margin. G0. Done: human signs, spec + bench hashes frozen.
2. **Topology.** RUN, then DECIDE. Three literature candidates, arithmetic at this supply and kit: headroom, gain, power. Done: decision record (table, sources, runner-up), human picks. Back to 1: no candidate fits.
3. **Sizing.** LOOP per block, leaf first. Size on binding corner's table; read which corner binds, never assume (speed, noise: usually slow + hot). Hold bias index (I_D/W for current bias, g_m/W for constant-g_m), read other corners. Swap one model for transistors, rerun same bench. Parent retires after all children, when their diagram matches parent's model on parent's bench. G1, G1f. Done: zero behavioral models, slack ≥ margin at every corner. Back to 2: spec unreachable.
4. **Centering.** LOOP. Optimizer owns search. Maximize smallest normalized slack over corners × fixed seeds. G2: full Monte Carlo, every corner. Back to 3: no center clears floor at power budget.
5. **Layout.** LOOP to clean, then DECIDE. Generator code, never drawn geometry. Constraints = check scripts on extracted netlist. G3 DRC, G4 LVS. Human sees first layout at full scale, plus list "passes DRC and LVS, could still fail".
6. **Post-layout.** RUN, then DECIDE on first gap. Same benches, extracted R + C + coupling, every corner, Monte Carlo. G5, G6. Gap: predict, one change, largest contributor first, rerun all. Back to 5 first; to 3 with parasitics fixed.
7. **Minimum.** Optional. LOOP. Bisect budget. Regenerate + extract every candidate. Constrain yield lower bound. Verify on fresh seeds.
8. **Sign-off.** RUN evidence, DECIDE sign. Legal, functional, parametric, reliable. Human signs waivers. G7: export intents.

## Gates

- G0 spec complete: number, unit, condition, margin per row.
- G1 parametric, schematic: every spec, every corner, mismatch Monte Carlo.
- G1f functional: every mode, control bit, polarity, start-up at slow and fast ramp, power sequence.
- G2 centered. G3 DRC. G4 LVS. G5 parametric, extracted. G6 EM, IR drop, SOA, aging. G7 handoff.
- Pass = slack ≥ margin. Pass without margin = fail.

## Loop Contract

- Loop only with: gate number, frozen bench, independent check, reversible edits. Missing one: RUN once, then `ask`.
- Declare first: goal (gate, block), budget (iterations, sim hours), stop (pass | no gain in k | budget).
- Iteration: one change, `run`, `gate`, `log`.
- Pass: full gate set once, `render`, `ask` for review.
- Stall or budget: `ask` with best point, binding spec + corner, two options.
- Fixed inside loop: bench, spec, margin, corner list, seeds.
- Human away: park at each DECIDE, queue `ask`, move to next independent block.

## Never

- Edit bench, spec, margin or checker to pass. Diff against frozen copy = fail.
- Grade own work. Verdict = `gate` output, verbatim.
- Type a number. Number = spec + margin, or lookup citing table, corner, index.
- Search by hand. Search = optimizer.
- Fake a missing tool, model or table. Stop, `ask`.
- Call pass on: nominal only; C-only extraction of fast block; too few samples; number only the design run reported; LVS with no open-net report; GDS not re-read; output path picked after seeing result.

## Ask Human

- Spec, margin, waiver, topology, any back edge to stage 1 or 2.
- First layout. First post-layout gap. Sign-off.
- Loop stall. Model against schematic outside tolerance. Same tool error twice.
- Human relaxes a limit: spec change, not bench edit. Log waiver + reason, re-sign G0, re-freeze, rerun downstream gates.

## State

- State lives in project files, never in memory: spec table, decision records, intents, gate results, run log.
- Store intents (g_m/I_D, I_D, L rule, ratios). Widths re-solved per kit, per corner.
- Every decision cites source. Every run logged: id, view, corners, seeds, result path.

## Before Reporting Done

- [ ] Verdict quoted from `gate`, with slack and binding corner
- [ ] Every number traced to spec or lookup
- [ ] Frozen hashes unchanged
- [ ] Log holds change, run id, verdict
- [ ] Open DECIDE items listed as `ask`
