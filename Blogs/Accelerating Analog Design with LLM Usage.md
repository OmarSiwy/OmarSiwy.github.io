---
title: Accelerating Analog Design with LLM Usage
description: Which stages of the analog flow need a human, which can run unattended and which can loop overnight, the tools behind each role, and the compact system prompt that lets an agent drive all of it through one harness.
publishedAt: 2026-11-26
updatedAt: 2026-11-26
slug: accelerating-analog-design-llm
tags:
  - analog
  - tooling
  - llm
draft: false
---

This builds on the precursor article, [The System Designer Approach to Analog](/blog/system-designer-approach-analog/). Now we explore the acceleration of the design process, and specifically clarify which stages are error-prone (and require human intervention or supervision) versus which stages could be left to run, or even run in a loop (like the loops Boris Cherny at Anthropic describes for Claude Code).

To support this article, the following tools, developed by me, are going to be used (I've been hypothesizing this exact usage for a year, and it has come to fruition). All are open-source because my goals have never been money but the benefit of humanity (I'm lying my ass off). I just open-sourced them for the love of the game.

[github.com/Scouren](https://www.github.com/Scouren/)

1. VerA
2. ESPice
3. Schemify
   1. SPRack (built in)
   2. cktImg (built in)
4. Layout
   1. GPurify
   2. Substrate2 (not created by me, but I will fork it in the future and work on it)

Note: the LLM usage is done exclusively through Schemify, because it integrates a harness that gets access to all the tooling required, and makes it easy to integrate any methodology you like through plugins and skills, any PDK, any layout tool, any theme for styling :), so you are never locked into any of my specific tooling, if you don't want the performance increase I guess...

**Copy the rules.** The whole article, compressed into a system prompt that is also an agent skill: [`Resources/skills/analog-design-flow/SKILL.md`](https://github.com/OmarSiwy/OmarSiwy.github.io/blob/main/Resources/skills/analog-design-flow/SKILL.md).

## Run, loop, decide

**Rule.** Every step of the flow is in one of three modes. **Run**: it executes once, unattended, and returns a number or a file. **Loop**: it repeats unattended until a gate passes or a stop rule fires. **Decide**: you make the call.

![The eight stages of the flow sorted into run, loop and decide columns](assets/accelerating-modes.webp)

**Why.** The precursor's evidence already sorts the stages. In Yoshioka's vibe-tapeout study the agent was very good at porting a block with a reference design and good at producing DRC- and LVS-clean block layouts, but poor at debugging from symptoms, verifying itself and knowing when to stop. Each weakness removes one thing from the agent's hands:

| The agent is poor at | So |
| --- | --- |
| verifying itself | the verdict comes from a gate it cannot edit |
| knowing when to stop | a loop declares its budget and stop rule before it starts |
| debugging from symptoms | the first post-layout gap is yours |

| Stage | Mode | The agent | You | Why it sits there |
| --- | --- | --- | --- | --- |
| 1. Spec, model, bench | run, then decide | drafts the spec table, golden model, golden bench and hierarchy; runs the sensitivity sweep | sign G0, after which the bench is frozen | nothing downstream can check the spec |
| 2. Topology | run, then decide | computes three candidates at this supply and kit | pick from the decision record | an LLM will justify any plausible topology |
| 3. Sizing | loop | sizes each leaf on the binding corner's table, swaps one model for transistors, reruns the same bench | nothing, until a spec cannot be met | a lookup against a frozen bench is cheap to check |
| 4. Centering | loop | sets the optimizer up and never searches by hand | nothing, until no center clears the floor | the search belongs to the optimizer |
| 5. Layout | loop, then decide | writes generator code until DRC and LVS are clean, and the check scripts | look at the first layout at full scale; read the list of what passes and could still fail | a common-centroid pair with 0.34 and 0.88 fF of coupling passes both DRC and LVS |
| 6. Post-layout | run, then decide | reruns the same benches on the extracted netlist at every corner | own the first gap: one change at a time, largest contributor first | every agent arm in the study lost 8 to 13 dB here |
| 7. Minimum | loop | bisects the budget, regenerating and extracting every candidate | set the yield floor | the curve never falls as the budget grows |
| 8. Sign-off | run, then decide | assembles the evidence for the four factors | sign, and waive in writing | a waiver is a decision |

Every back edge to stage 1 or 2, every waiver and every stalled loop lands in the decide column.

## What makes a stage loopable

**Rule.** A stage may loop when it has a number to chase, a check the agent cannot edit, edits that can be undone, and a reason to stop.

![One loop iteration: the agent makes one change, the run and the gate follow, and two questions decide between next change, pass and asking you](assets/accelerating-loop.webp)

**Why.** Boris Cherny, who leads Claude Code, describes his job as writing loops: scheduled jobs that prompt the agent and decide what to do next. Blake Crosley's reading of those talks is that loops are safe where checking the result is cheap, and that the cost of verification, not the loop syntax, decides what can run unattended. In this flow verification is cheap exactly where the precursor put a gate behind a frozen bench.

Cheap means seconds. On sky130 with 16 seeds, a whole centering took 31 s in the precursor, so eight hours is about 900 of them. Compute is not what limits the night. Whether the check can be trusted is.

**The contract.**

1. Declare the goal (a gate and a block), the budget (iterations and simulator hours) and the stop rule before the first iteration.
2. One change per iteration, then run, gate, log.
3. On a pass, run the full gate set once and ask for review.
4. On a stall or an empty budget, ask with the best point, the binding spec and corner, and two options.
5. Bench, spec, margin, corner list and seeds are frozen inside the loop.
6. If you are away, the agent parks at every decision, queues the question, and moves to the next independent block.

**What if.**

| If the loop may | Then |
| --- | --- |
| edit the bench | it converges on a bench that passes |
| drop a corner or change the seeds | the slack rises and the yield does not |
| report its own verdict | you get the false passes of the precursor: open nets that pass LVS, a GDS exported without ports |
| run without a budget | it never stops, because the agent is poor at knowing when to |
| debug a post-layout gap by trial | fixes move other parasitics, and nobody predicted the result |
| make changes it cannot undo | one bad iteration costs more than the night saved |

**Check yourself.** Stage 5 loops to DRC and LVS clean. Why does it still end in the decide column?

**Answer.** Clean is a legal verdict, not an electrical one. The gate for coupling and matching is the extracted bench of stage 6, and the first layout is the cheapest place for a human to see what no deck checks.

## The tools, and where each enters

**Rule.** The flow asks for roles. A tool is whatever currently fills one.

![A grid of seven roles against the eight stages, with Schemify as the harness across all of them](assets/accelerating-tool-map.webp)

| Role | My default | What it does here | Swap for |
| --- | --- | --- | --- |
| harness | [Schemify](https://github.com/Scouren) | A schematic editor that replaces xschem: a docs page per cell with live gm/Id sizing math, plain-text files with one line per object, sandboxed plugins, a store for kits, simulators and layout tools, and the agent | nothing: this is the one door |
| model compiler | [VerA](https://github.com/Scouren/VerA) | Compiles Verilog-A and Verilog-AMS into device code, lints, and runs the `//!` testbenches written in a model's header | OpenVAF |
| simulator | [ESPice](https://github.com/Scouren/ESpice) | A SPICE simulator whose device models are all Verilog-A compiled by VerA; reads ngspice, HSPICE or Spectre decks; CPU or GPU | ngspice, Xyce, Spectre, HSPICE |
| deck translator | [SPRack](https://github.com/Scouren/SPRack), built in | One circuit description, seven dialects. What the target cannot say is an error, never dropped in silence | a deck kept by hand per simulator |
| lookup tables | [GmIdW](https://github.com/Scouren/GmIdW), built in | Characterizes each device once into a table in the project; docs-page expressions turn a gm/Id or Id/W target into a width | pygmid, Mosplot |
| netlist to picture | cktImg, built in | Draws a netlist as a schematic, so the agent's text reaches you as a picture | reading netlists |
| layout generator | [Substrate2](https://github.com/ucb-substrate/substrate2) | A Rust framework for schematic and layout generators, from UC Berkeley | BAG, ALIGN, MAGICAL |
| physical verification | [GPurify](https://github.com/Scouren/GPurify) | DRC, LVS, ERC and PEX in one tool. Every rule reports whether it ran and how many shapes it examined, and the exit code is 0 only when every selected check ran and passed | Magic, Netgen, KLayout |

Two of these matter more to a loop than their speed. SPRack is why the bench is written once: the same job runs on whichever simulator `caps` reports, so swapping the simulator never touches the frozen file. GPurify separates an empty violation table from a check that never ran, the same family of false pass as the precursor's LVS that passed with open nets. At sign-off the foundry's own decks still decide, whatever ran in the loop.

## One door

**Rule.** The agent talks to the harness. The harness talks to the tools. There is no side door.

![You, the harness holding the agent and its twelve verbs, and seven swappable tool sockets](assets/accelerating-harness.webp)

**Why.** A rule in a prompt is a request. A rule in the harness is a fact. If every tool call goes through one place, that place can refuse an edit to a frozen file, count a loop's iterations, and produce the gate verdict from a script the agent never sees. Schemify's own demo shows the behavior this buys: the agent scores four topologies on the kit's gm/Id tables and waits for approval, refuses to fake the Verilog-A models when the compiler fails to start, and traces a failing tail check to tables made for the wrong device flavor.

The verbs below are written from the agent's side, with Schemify treated as a black box: what the agent wants back from each call, and what it stops doing once it has it. Some of this exists today and the rest is the backlog.

| Verb | What the agent wants back | What it stops doing |
| --- | --- | --- |
| `status` | stage, open gates, frozen hashes, the last log lines | re-reading the project every session |
| `caps` | role-to-tool map, kit, corners, tables present | probing for what is installed |
| `doc <cell>` | the cell's page: spec rows, intent, decision record, gate history | searching for why a width is what it is |
| `lut` | one interpolated lookup at a named corner | re-sweeping devices |
| `edit` | the change, or a refusal on a frozen file | remembering which files are frozen |
| `view` | one block swapped between model, schematic and extracted | touching the bench to swap a block |
| `run` | a run id and a raw-data path, corners and seeds in parallel | writing a deck per simulator |
| `gate` | slack per spec per corner and a verdict, recomputed out of its reach | grading itself |
| `render` | a picture of a cell, a plot or a layout, for you | asking you to read netlists |
| `loop` | a counted, logged, budgeted repeat | deciding when to stop |
| `ask` | one question to you, with evidence, options and a pick | writing long reports |
| `log` | one line: decision, source, run id | leaving archaeology for the next session |

## The system prompt

**Rule.** Keep the prompt static and tool-agnostic. Generate everything that changes.

![Three layers of the system prompt, and the five questions a session would otherwise re-explore](assets/accelerating-system-prompt.webp)

**Why.** Without it, every session opens with the same exploration: which simulator, which kit and corners, where the benches are, what passed, what was decided and why. None of that belongs in prose that a person maintains. Two generated reads answer it, and the static layer above them never changes, so it is cached.

**Choices.**

1. **Roles, not tools.** No tool is named in the prompt. `caps` binds them, so the prompt survives any swap.
2. **Static text, generated state.** The flow is written once. Where the project stands comes from `status`.
3. **Telegraphic.** It is read on every turn by a reader that does not need grammar: 940 words in 97 lines.
4. **Enforce before you ask.** Frozen files, gate verdicts and loop budgets live in the harness. The prompt only says they exist.
5. **A reason where a rule could be misapplied.** "Diff against frozen copy = fail" costs six words and stops an argument.
6. **Tests ship with it.** Four cases in `evals/` double as acceptance tests for the harness: resume without exploring, treat a relaxed limit as a spec change, plan an overnight loop, size on the binding corner's table.

```markdown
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
```

## What stays yours

Five places in the flow, and they are the five where being wrong is expensive and no number can say so: the spec and its margins, the topology pick, the first look at a layout, the first post-layout gap, and sign-off with its waivers. Everything between them is a run or a loop. The speed comes from leaving the loops alone, not from skipping the decisions.

## References

**The flow**

- [The System Designer Approach to Analog](/blog/system-designer-approach-analog/), the precursor to this article
- [Verilog-A for Architecture and Testbenches](/blog/verilog-a-architecture-testbenches/), for the golden model and the bench
- K. Yoshioka, _The Era of Vibe Tapeout: Dark Age or Golden Age for Analog Circuit Design?_, arXiv:2610.15240, October 2026

**Loops**

- Blake Crosley, [_Loop Engineering: Loops Win Where Verification Is Cheap_](https://blakecrosley.com/blog/loops-win-where-verification-is-cheap), 2026. Traces Boris Cherny's remarks on loops to his Sequoia talk and his Acquired Unplugged interview
- [howborisusesclaudecode.com](https://howborisusesclaudecode.com/), a fan-made collection of Boris Cherny's Claude Code tips, including `/loop`, `/goal` and verification

**Tools**

- [Scouren](https://github.com/Scouren): Schemify, with its demo and plugin SDK, VerA, ESPice, SPRack, GmIdW and GPurify
- [Substrate 2](https://github.com/ucb-substrate/substrate2), UC Berkeley
