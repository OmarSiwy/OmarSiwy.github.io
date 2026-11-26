---
title: Verilog-A for Architecture and Testbenches
description: Nine lessons on architecture-level Verilog-A that swaps one-for-one with the schematic, built on a 10-bit SAR front end, with one self-checking testbench for every mix of views.
publishedAt: 2026-11-26
updatedAt: 2026-11-26
slug: verilog-a-architecture-testbenches
tags:
  - analog
  - verilog-a
  - verification
draft: false
---
Verilog-A describes what a block does at its pins. The schematic describes how transistors do it. Nine lessons follow, each with one rule, one picture, one worked example, the what-ifs and a self-check.

**Copy the rules.** The whole guide, compressed into a style guide that is also an agent skill: [`Resources/skills/writing-verilog-a/SKILL.md`](https://github.com/OmarSiwy/OmarSiwy.github.io/blob/main/Resources/skills/writing-verilog-a/SKILL.md). Drop the folder into `~/.claude/skills/` and your agent follows the same rules.

## Start here

**The one idea.** A Verilog-A module and a SPICE subcircuit are two views of the same block. They share a name and a pin list, so either one fits the same socket in the testbench.

![Spec refines to architecture in Verilog-A, which is implemented as a schematic; the same testbench checks both](assets/verilog-a-levels.webp)

| | Architecture (Verilog-A) | Component level (schematic) |
| --- | --- | --- |
| Says | What the block does at its pins | How devices produce it |
| Vocabulary | gain, bandwidth, offset, swing, delay, noise density | W/L, gm, mirrors, resistors, capacitors |
| Parameters | Block specs, each with a range | Device sizes |
| Changes when | The architecture changes | The circuit topology changes |

**The test.** If a line of Verilog-A names a device (`M3`, `gm1`, a mirror ratio), it belongs in the schematic. Replace it with the spec that device produces (`gain`, `bw`, `vos`).

**How each lesson is built.** Rule, picture, worked example, what if, check yourself. One new idea at a time, a model answer before you practise, a question after each step (Rosenshine's principles of instruction).

**The running example.** A 10-bit SAR front end. Every lesson adds one piece to it.

![The six blocks of the SAR front end and how they connect](assets/verilog-a-running-example.webp)

| Module | Job | Built in |
| --- | --- | --- |
| `afe_top` | Wiring only, no behaviour | Lesson 1 |
| `pga` | Programmable-gain amplifier | Lessons 2 and 4 |
| `bias_ref` | Reference voltage and bias currents | Lesson 3 |
| `cdac` | Capacitor DAC | Lesson 5 |
| `comp` | Clocked comparator | Lesson 6 |
| `sah` | Sample and hold | Exercise, same pattern as `pga` |
| `sar_logic` | Successive-approximation logic | Digital Verilog, outside this guide |

## What already exists

No current public guide covers architecture-level Verilog-A with SPICE-swappable testbenches. The newest best-practice documents target device (compact) models. This guide takes its rules from the sources below and adds the worked examples.

| Source | Date | Covers | Gap for this guide |
| --- | --- | --- | --- |
| Si2 CMC, Verilog-A Code Standards v1.3.0 | June 2024, public since March 2025 | Coding rules for compact models | Device level |
| McAndrew et al., Best Practices for Compact Modeling in Verilog-A | 2015 | Smoothness, convergence, maintainable model code | Device level |
| verilogams.com, Functional Modeling | Online tutorial | `cross`, `transition` and events in functional blocks | No swap or testbench method |
| Kundert, A Formal Top-Down Design Process for Mixed-Signal Circuits | 2001 | Partitioning, pin-accurate models, mixed-level simulation | Method, little code |
| Kundert and Chang, Verification of Complex Analog Integrated Circuits | 2005 | Models with supply and bias checks, self-checking testbenches, regression | Method, little code |
| Cadence course, Behavioral Modeling with Verilog-AMS | Current, on Xcelium 25.09 and Spectre 25.1 | Smoothing, analog effects, connect modules, best practices | Paid, Cadence tools |
| Accellera, Verilog-AMS 2023 LRM | February 2024 | The language | Not a style guide |
| Accellera, UVM-MS 1.0 | January 2025 | UVM agents driving analog pins through an MS Bridge | SystemVerilog and UVM flows |

## The toolchain: VerA

VerA compiles Verilog-AMS into device code that a simulator calls. One source file serves lint, a built-in testbench and a circuit simulator. The facts below come from the docs in the VerA repository at v0.23.0; its conformance suite holds the test fixtures.

![One source file feeds lint, the built-in testbench and the circuit simulator](assets/verilog-a-toolchain.webp)

| Command | Use it for |
| --- | --- |
| `vera pga.va` | Lint: parse, elaborate, check. Run on every save |
| `vera --sim=verilogA pga.va` | Refuse anything outside the Verilog-A subset (LRM Annex C) |
| `vera --run tb_pga.va` | Build and run the `//!` testbench written in the file |
| `vera --run tb_pga.va --param gain=4` | Override a top-level parameter for one run |
| `vera --run tb_pga.va -D PGA_SCH --spice pga.sp` | Swap a block: `.SUBCKT` cards become modules the source can instantiate |
| `vera --emit-osdi pga.va` | Build an OSDI 0.4 library that ngspice loads with `pre_osdi` |
| `vera --explain W0750` | Long form of any diagnostic |

VerA compiles the one module that nobody instantiates and flattens its children into it. That top module is your testbench.

**Three limits that shape how you write models.**

1. `--run` checks equations, not waveforms. It steps the `//!` time grid with fixed-step backward Euler and no error control. In an analog-only model, a `cross` or `timer` event fires on the next listed point (W0750).
2. `--spice` reads a subset. A `.SUBCKT` may hold numeric R, C, L, V, I, E, F, G, H cards and M, Q, J, D cards whose `.MODEL` is a Verilog-A module. X cards, `PARAMS:`, `{expr}` values, nested `.SUBCKT` and binned models are refused (E0928). Full PDK netlists run in the circuit simulator instead.
3. Under OSDI the simulator cannot reject a step or report acceptance. Event timing is approximate and `$strobe` output is not printed. Check event-driven blocks with `vera --run` first.

## Lesson 1: Cut blocks where the schematic will be cut

**Rule.** One Verilog-A module is one schematic cell with one owner. Draw the block boundaries once and use them for both.

![A bad cut through a feedback loop against a good cut at a driven node](assets/verilog-a-partitioning.webp)

**Why.** A block can only be swapped if the model and the schematic start and stop at the same nodes. Kundert's test for a block: it can be designed and verified as a unit, and its interfaces avoid interactions that are hard to model, such as loading and coupling (top-down design paper, section 3.3).

**Where to cut.**

1. Cut at a driven node: a low-impedance output into a high-impedance input, a sampled voltage, a logic bus.
2. Keep every feedback loop inside one block. If a cut must cross a loaded node, both sides model their impedance (Lesson 2).
3. Give each block one supply domain and its own bias inputs.
4. Keep the top level as wiring only. Behaviour in the top level has no schematic to replace it.
5. Use the same hierarchy and the same instance names in models and schematics.
6. Stop splitting when a block's spec fits in about ten numbers.

**Worked example.** The top level of the running example holds instances and nets, nothing else.

```verilog
`include "disciplines.vams"

// afe_top: wiring only. No analog block, no parameters, no behaviour.
module afe_top(inp, inn, clks, clkb, en, d, vdd, vss);
  input inp, inn, clks, clkb, en;
  output [9:0] d;
  inout vdd, vss;
  electrical inp, inn, clks, clkb, en, vdd, vss;
  electrical [9:0] d;

  electrical vref, vcm, ib_pga, ib_cmp;   // bias and reference
  electrical pga_p, pga_n, sh;            // signal path
  electrical dac, cmp;                    // SAR loop

  bias_ref  u_bias (.vref(vref), .vcm(vcm), .ib_pga(ib_pga), .ib_cmp(ib_cmp),
                    .en(en), .vdd(vdd), .vss(vss));
  pga       u_pga  (.inp(inp), .inn(inn), .outp(pga_p), .outn(pga_n),
                    .ibias(ib_pga), .en(en), .vdd(vdd), .vss(vss));
  sah       u_sah  (.inp(pga_p), .inn(pga_n), .out(sh), .clk(clks),
                    .vcm(vcm), .vdd(vdd), .vss(vss));
  comp      u_comp (.inp(sh), .inn(dac), .clk(clkb), .out(cmp),
                    .ibias(ib_cmp), .vdd(vdd), .vss(vss));
  sar_logic u_sar  (.cmp(cmp), .clks(clks), .clkb(clkb), .d(d),
                    .vdd(vdd), .vss(vss));
  cdac      u_cdac (.d(d), .out(dac), .vref(vref), .vdd(vdd), .vss(vss));
endmodule
```

**What if.**

| If you | Then |
| --- | --- |
| Cut between an op-amp and its feedback network | Loop gain and settling depend on both sides. Ideal ports hide that, and the swap changes the result |
| Let the model hierarchy differ from the schematic hierarchy | No block can be swapped alone |
| Put a gain stage or a filter in the top level | It never gets a schematic, so it never gets verified |
| Cut at the `pga` output, which drives `sah` | Each side is designed, tested and swapped alone |

**Check yourself.** The comparator kicks charge back into the CDAC output. Is the `comp` / `cdac` boundary a legal cut?

**Answer.** Yes, if both models carry impedance at that node: the CDAC output as a capacitance behind a resistance, the comparator input as a capacitance. A CDAC modelled as an ideal voltage source would hide the kickback.

## Lesson 2: Make every block swappable

**Rule.** Model and schematic share one interface contract: name, pin order, pin meaning, signal ranges. Write the contract before either view exists.

![One instance line in the testbench, two interchangeable views behind it](assets/verilog-a-swap.webp)

**Why.** The testbench instantiates a name with a pin list. If both views honour it, a swap is a file-list change and the testbench stays untouched. Kundert asks for every block and every pin to be captured and documented before block design starts (top-down design paper, section 3.1).

**The contract.**

1. Same name and pin order as the `.SUBCKT` line.
2. Supply, ground, bias, enable, clock and trim pins all present, even if the first model barely uses them.
3. No hidden ground. Write `V(out, vss)`, never `V(out)`.
4. Ports carry current. Inputs load their driver. Outputs drive through an output resistance.
5. No parameter overrides on top-level instances. Block specs live with the block.

**Worked example.** The interface of `pga` in both views.

```verilog
// pga.va: behavioural view
module pga(inp, inn, outp, outn, ibias, en, vdd, vss);
  input inp, inn, ibias, en;
  output outp, outn;
  inout vdd, vss;
  electrical inp, inn, outp, outn, ibias, en, vdd, vss;
  // behaviour comes in Lesson 4
endmodule
```

```spice
* pga.sp: schematic view. Same name, same pin order.
.SUBCKT pga inp inn outp outn ibias en vdd vss
* devices go here
.ENDS pga
```

**Swap inside VerA.** A Verilog-AMS module wins over a SPICE subcircuit of the same name (LRM Annex E.3.3, warning W0951). Leave the module out and the instance resolves to the `.SUBCKT`.

```verilog
// tb_pga.va
`ifndef PGA_SCH
`include "pga.va"   // behavioural view
`endif              // with -D PGA_SCH the instance falls through to pga.sp
```

```sh
vera --run tb_pga.va                                # model
vera --run tb_pga.va -D PGA_SCH --spice pga.sp      # schematic, same testbench
```

**Swap in the circuit simulator.** For netlists outside VerA's SPICE subset, load the model as a compiled device and choose the view in the deck. The syntax follows VerA's own ngspice test decks. ESPice decks load a module with `.hdl "pga.va"` instead of `pre_osdi`.

```spice
* views/pga_beh.sp: the model, wrapped in the contract's subcircuit
.model pga_m pga gain=8 bw=20meg
.SUBCKT pga inp inn outp outn ibias en vdd vss
N1 inp inn outp outn ibias en vdd vss pga_m
.ENDS pga
```

```spice
* tb.sp: one include line decides the view
.control
pre_osdi pga.osdi
.endc
* swap this line for views/pga_sch.sp to run the schematic
.include "views/pga_beh.sp"
Xpga inp inn outp outn ib en vdd 0 pga
```

If your simulator keeps modules and subcircuits in one namespace, give the wrapped module a `_beh` suffix.

**What if.**

| If you | Then |
| --- | --- |
| Leave `vdd` and `vss` off the model | The schematic has two more pins, so every instance line changes at swap time |
| Write `V(out) <+ ...` against global ground | Ground offsets, supply bounce and differential signals vanish from the model |
| Pass `.gain(8)` from the top level | The schematic view has no such parameter. The netlist breaks or ignores it |
| Drive the output as an ideal voltage source | The next stage's input capacitance does nothing, and settling looks perfect |
| Give the inputs no loading | The previous stage sees an open circuit instead of the real input capacitance |

**Check yourself.** Your model has pins `(in, out)`. The schematic has `(in, out, vdd, vss, ibias)`. What is lost besides the netlist line?

**Answer.** Every supply and bias error: a missing bias wire, a wrong supply domain, power-down current. The model cannot see them, so the top-level simulation cannot catch them.

## Lesson 3: Model the bias, do not assume it

**Rule.** Bias is a signal. Give it a pin, a direction, a load and a check inside every block that uses it.

![One bias generator feeding two consumers, each wire loaded and checked](assets/verilog-a-bias.webp)

**Why.** Wrong or missing bias is a wiring error, and a model can only show a wiring error if it has the wire. Kundert and Chang's reference model has supply and bias pins, loads the bias line just enough for the generator to work, and flags a fault when supply or bias leaves its window (analog verification paper, section 3.4).

**What to model.**

1. Direction and mode: who sources, who sinks, current or voltage. One wire feeds one consumer.
2. The load: a consumer presents a realistic voltage at its bias pin.
3. The check: bias within 10% of nominal while enabled.
4. Enable and supply: outputs fade smoothly when `en` drops or `vdd` falls below its minimum.
5. Start-up: the generator takes time to settle. Give that time a parameter.
6. Supply current: draw it from `vdd` to `vss` so top-level power adds up.

**Worked example, generator.** It sources 10 µA into each consumer. The start-up state lives on an internal node, so no variable hides memory from the solver.

```verilog
`include "disciplines.vams"

module bias_ref(vref, vcm, ib_pga, ib_cmp, en, vdd, vss);
  output vref, vcm, ib_pga, ib_cmp;
  input en;
  inout vdd, vss;
  electrical vref, vcm, ib_pga, ib_cmp, en, vdd, vss;
  electrical st;                                       // start-up state, 0 to 1

  parameter real vref_nom = 1.0   from (0:inf);        // V at 300.15 K
  parameter real tc       = 20e-6;                     // 1/K, first-order tempco
  parameter real psr      = 1e-3  from [0:1);          // V/V, supply sensitivity
  parameter real vdd_nom  = 1.8   from (0:inf);        // V
  parameter real vdd_min  = 1.5   from (0:inf);        // V, reference dies below this
  parameter real ib_nom   = 10u   from (0:inf);        // A, per output
  parameter real tstart   = 20u   from (0:inf);        // s, start-up time constant
  parameter real rout     = 1k    from (0:inf);        // ohm, vref and vcm outputs
  parameter real iq       = 50u   from [0:inf);        // A, own supply current

  real act, vr;

  analog begin
    // enabled AND supply high enough, both smooth
    act = 0.25 * (1 + tanh((V(en, vss) - 0.5 * V(vdd, vss)) / 0.05))
               * (1 + tanh((V(vdd, vss) - vdd_min) / 0.05));
    I(st) <+ V(st) - act + tstart * ddt(V(st));        // V(st) follows act with time constant tstart

    vr = vref_nom * (1 + tc * ($temperature - 300.15)) + psr * (V(vdd, vss) - vdd_nom);

    I(vref, vss)   <+ (V(vref, vss) - V(st) * vr) / rout;
    I(vcm, vss)    <+ (V(vcm, vss) - 0.5 * V(st) * vr) / rout;
    I(vdd, ib_pga) <+ V(st) * ib_nom;                  // sources current into the consumer
    I(vdd, ib_cmp) <+ V(st) * ib_nom;
    I(vdd, vss)    <+ V(st) * iq;
  end
endmodule
```

**Worked example, consumer.** These lines go inside `pga` and `comp`.

```verilog
parameter real ib_nom = 10u from (0:inf);   // A, expected bias
parameter real vb_nom = 0.6 from (0:inf);   // V at the pin when ib = ib_nom
real ib;

// in the analog block:
ib = V(ibias, vss) * ib_nom / vb_nom;       // the pin looks like vb_nom / ib_nom ohms
I(ibias, vss) <+ ib;

// fault = enabled AND bias outside the 10% window
@(above(min(V(en, vss) - 0.5 * V(vdd, vss), abs(ib - ib_nom) - 0.1 * ib_nom)))
  $strobe("%m bias FAULT t=%g s ib=%g A", $abstime, ib);
@(above(0.1 * ib_nom - abs(ib - ib_nom)))
  $strobe("%m bias valid t=%g s ib=%g A", $abstime, ib);
```

A FAULT line at power-up followed by a valid line measures the wake-up time. A FAULT line later is a bug. A block with no enable pin, such as the comparator, drops the enable term.

**What if.**

| If you | Then |
| --- | --- |
| Make bias a parameter (`ibias = 10u`) with no pin | A missing or mis-wired bias net passes every simulation |
| Leave the bias pin unloaded in the model | The generator's current has nowhere to go. The node rails or the solver fails |
| Feed two consumers from one bias wire | Each gets a share set by its load, not 10 µA, and both checks fire |
| Switch the block off with `if (en)` | The output jumps. Use a smooth gate or `transition` |
| Skip the supply current | Top-level power and power-down tests mean nothing |

**Check yourself.** The generator sources current into `ibias`. The schematic designer built a mirror that needs current pulled out of the pin. Which style of model exposes this?

**Answer.** The pin-and-load style. In the mixed-level run the bias node sits at a rail and the block is dead. With bias as a parameter there is no node to look at.

## Lesson 4: Add non-idealities one step at a time

**Rule.** Start ideal. Add an effect only when a test in the plan needs it, and make every effect a parameter you can switch off.

![Model fidelity as a six-step staircase, each step one parameter](assets/verilog-a-fidelity.webp)

**Why.** A simple model is fast, easy to check, and tells you which effect breaks the system. Kundert's modelling plan: start simple, add effects as the plan requires, model behaviour and not structure, and flag out-of-range conditions with warnings instead of modelling them (top-down design paper, sections 3.2 and 3.6).

**Worked example.** The complete `pga`. Each parameter is one step of the staircase, and each has a neutral value that removes it.

```verilog
`include "disciplines.vams"
`include "constants.vams"

module pga(inp, inn, outp, outn, ibias, en, vdd, vss);
  input inp, inn, ibias, en;
  output outp, outn;
  inout vdd, vss;
  electrical inp, inn, outp, outn, ibias, en, vdd, vss;
  electrical nz, nf;                                  // internal: noise source, filtered signal

  parameter real gain    = 8     from (0:inf);        // step 0: V/V, differential
  parameter real vswing  = 0.6   from (0:inf);        // step 1: V, differential output limit
  parameter real bw      = 20e6  from (0:inf);        // step 2: Hz, -3 dB bandwidth
  parameter real vos     = 0;                         // step 3: V, input-referred offset
  parameter real a3      = 0     from [0:inf);        // step 3: 1/V^2, third-order term
  parameter real vn      = 0     from [0:inf);        // step 4: V/sqrt(Hz), input-referred white noise
  parameter real fc      = 0     from [0:inf);        // step 4: Hz, flicker corner
  parameter real cin     = 0     from [0:inf);        // step 5: F, each input to vss
  parameter real rout    = 200   from (0:inf);        // step 5: ohm, each output
  parameter real ib_nom  = 10u   from (0:inf);        // A, expected bias (Lesson 3)
  parameter real vb_nom  = 0.6   from (0:inf);        // V at ibias when ib = ib_nom
  parameter real vdd_min = 1.5   from (0:inf);        // V, block dies below this
  parameter real iq      = 400u  from [0:inf);        // A, supply current when on

  real ib, act, vid, vlin, u2, vout, vcm;

  analog begin
    // bias pin, enable, supply current (Lesson 3; add its two bias checks here)
    ib = V(ibias, vss) * ib_nom / vb_nom;
    I(ibias, vss) <+ ib;
    act = 0.25 * (1 + tanh((V(en, vss) - 0.5 * V(vdd, vss)) / 0.05))
               * (1 + tanh((V(vdd, vss) - vdd_min) / 0.05));
    I(vdd, vss) <+ act * iq * ib / ib_nom;

    // step 5: input loading
    I(inp, vss) <+ cin * ddt(V(inp, vss));
    I(inn, vss) <+ cin * ddt(V(inn, vss));

    // step 4: input-referred noise on its own internal node
    V(nz) <+ white_noise(vn * vn, "thermal") + flicker_noise(vn * vn * fc, 1, "flicker");

    // steps 0 and 3: gain, offset, third-order term
    vid  = V(inp, inn) + vos + V(nz);
    vlin = gain * (vid - a3 * vid * vid * vid);

    // step 1: smooth limit that stays linear until close to vswing
    u2   = (vlin / vswing) * (vlin / vswing);
    vout = act * vlin / pow(1 + u2 * u2 * u2, 1.0 / 6.0);

    // step 2: one pole. V(nf) follows vout with time constant 1 / (2 pi bw)
    I(nf) <+ V(nf) - vout + ddt(V(nf)) / (`M_TWO_PI * bw);

    // outputs: differential around mid-supply, behind rout
    vcm = 0.5 * V(vdd, vss);
    I(outp, vss) <+ (V(outp, vss) - (vcm + 0.5 * V(nf))) / rout;
    I(outn, vss) <+ (V(outn, vss) - (vcm - 0.5 * V(nf))) / rout;
  end
endmodule
```

Every parameter maps to a schematic measurement. That mapping is what lets Lesson 9 validate the model.

| Step | Parameter | Neutral value | Measure it on the schematic with |
| --- | --- | --- | --- |
| 0 | `gain` | none, always on | DC sweep, or AC at low frequency |
| 1 | `vswing` | very large | DC sweep into clipping |
| 2 | `bw` | very large | AC −3 dB point, small-step settling |
| 3 | `vos` | 0 | Monte Carlo DC offset |
| 3 | `a3` | 0 | Sine input and FFT. HD3 ≈ a3 × A² / 4 for input amplitude A |
| 4 | `vn`, `fc` | 0 | Noise analysis, input-referred |
| 5 | `cin`, `rout` | 0, very small | AC input and output impedance |

**What if.**

| If you | Then |
| --- | --- |
| Model every effect on day one | Simulations slow down, nobody can calibrate the parameters, and model bugs hide system bugs |
| Clip with `if (v > vmax) v = vmax;` | The slope jumps at the corner. Newton iterations fail or the time step collapses there |
| Limit the signal with `tanh` | It bends long before the limit. At two-thirds of full swing it adds about −29 dB of HD3 and swamps `a3`. The sixth-order form above stays linear until close to the limit |
| Hard-wire an effect instead of making it a parameter | You cannot switch it off to find which effect breaks the system |
| Add a parameter that no schematic measurement can produce | The model can never be validated |
| Model reverse supply or other abuse | Wasted effort. Print a message for the condition instead |

**Check yourself.** System ENOB is 0.8 bit below target. How do you find the culprit in a handful of runs?

**Answer.** Neutralise one effect per run: `vn = 0`, then `a3 = 0`, then a very large `bw`, then a very large `vswing`. The run that recovers the ENOB names the effect.

## Lesson 5: Design for margin, not for nominal

**Rule.** An architecture is finished when it meets spec with every block parameter at its worst allowed value. The ranges you sweep become each block's spec.

![Design A is tuned at nominal and fails at the corner; design B has margin and passes](assets/verilog-a-margin.webp)

**Why.** Process, supply, temperature and mismatch move every block. At architecture level they appear as ranges on model parameters. A design tuned to pass exactly at nominal fails as soon as one parameter moves.

**How.**

1. Give each parameter a range: minimum, typical, maximum. Agree it with the block designer.
2. Sweep one parameter at a time to find the sensitive ones.
3. Run the corners: every sensitive parameter at its worst value together.
4. Add mismatch per instance with a seed, and run many seeds.
5. Put supply and temperature in the equations as `V(vdd, vss)` and `$temperature`, never as constants.
6. Check every loop and every settling time at the worst corner, with margin left over.

**Worked example: three ways variation enters a model.**

```verilog
// process: one factor shifts every RC time constant together
parameter real k_rc = 1.0 from (0:inf);   // 0.8 fast, 1.0 typical, 1.2 slow
I(nf) <+ V(nf) - vout + k_rc * ddt(V(nf)) / (`M_TWO_PI * bw);

// temperature: thermal noise power is proportional to T
V(nz) <+ white_noise(vn * vn * $temperature / 300.15, "thermal");

// supply: a threshold follows the pin, never a constant
@(cross(V(clk, vss) - 0.5 * V(vdd, vss), +1))
  q = (V(inp, inn) > 0);
```

**Worked example: mismatch.** Each `cdac` instance draws its own capacitor errors from `seed`.

```verilog
`include "disciplines.vams"

module cdac(d, out, vref, vdd, vss);
  input [9:0] d;
  input vref;
  output out;
  inout vdd, vss;
  electrical [9:0] d;
  electrical out, vref, vdd, vss;

  parameter real    sigma_u = 0    from [0:inf);   // sigma of one unit capacitor, dC/C
  parameter integer seed    = 1;                   // one value per Monte Carlo sample
  parameter real    tau     = 100p from (0:inf);   // s, output settling time constant
  parameter real    rout    = 1k   from (0:inf);   // ohm, output resistance
  parameter real    tr      = 50p  from (0:inf);   // s, bit edge time

  real w[0:9], wsum, acc;
  integer i, s;
  genvar k;

  analog begin
    @(initial_step) begin
      s = seed;
      wsum = 1;                                    // the terminating unit
      for (i = 0; i < 10; i = i + 1) begin
        // bit i holds 2^i units, so its sigma grows with sqrt(2^i)
        w[i] = pow(2, i) + sigma_u * sqrt(pow(2, i)) * $rdist_normal(s, 0, 1);
        wsum = wsum + w[i];
      end
    end

    acc = 0;
    for (k = 0; k < 10; k = k + 1) begin
      @(cross(V(d[k], vss) - 0.5 * V(vdd, vss)))
        ;                                          // a time point on every bit edge
      acc = acc + w[k] * transition((V(d[k], vss) > 0.5 * V(vdd, vss)) ? 1.0 : 0.0, 0, tr);
    end

    // output: vref * code / 1024 behind rout, settling with tau
    I(out, vss) <+ (V(out, vss) - V(vref, vss) * acc / wsum) / rout
                 + (tau / rout) * ddt(V(out, vss));
  end
endmodule
```

**Worked numbers: what margin means.** The CDAC output settles as e^(−t/τ). The largest step is half of full scale, 512 LSB. Settling within 0.5 LSB needs a bit time above τ × ln(1024) = 6.9 τ.

| Design | Bit time | Error at typical τ | Error at slow corner, τ + 20% |
| --- | --- | --- | --- |
| A, tuned at nominal | 7.5 τ | 0.28 LSB, pass | 0.99 LSB, fail |
| B, with margin | 10 τ | 0.02 LSB, pass | 0.12 LSB, pass |

**Sweeps in VerA.** A `//! psweep` line reruns the same checks once per value. Parameter sweeps apply to the model view only. The schematic view gets real corners in the circuit simulator.

```verilog
//! psweep k_rc = 0.8, 1.0, 1.2
//! temp 398.15
```

**What if.**

| If you | Then |
| --- | --- |
| Verify only at typical | The design passes simulation and fails at the slow or hot corner |
| Write `0.9` instead of `0.5 * V(vdd, vss)` | Supply sweeps change nothing in the model, and the design looks supply-independent |
| Give every instance the same seed | All instances get identical errors. Real mismatch is independent |
| Tune a loop or a settling time to just meet spec at nominal | Any shift in gain or time constant pushes it over the limit |
| Sweep ranges nobody agreed | The schematic cannot meet them, or meets them by wasting power |

**Check yourself.** Bit time is 7.5 τ. The slow corner raises τ by 20%. Pass or fail, and by how much?

**Answer.** Fail. The bit time is now 6.25 τ, which leaves 512 × e^(−6.25) ≈ 0.99 LSB of error against a 0.5 LSB limit.

## Lesson 6: Write code the solver likes

**Rule.** Continuous equations stay smooth. Decisions happen at events. Outputs change through `transition`.

![A plain if lands the edge late on the next time point; cross plus transition puts a time point on the crossing and ramps the edge](assets/verilog-a-events.webp)

**Why.** The solver picks time points to follow smooth curves. A threshold tested with a plain `if` is invisible to it, and a jump at an output breaks Newton's method. The three habits for functional models are `cross` for thresholds, `transition` for discrete levels, and events for digital control (verilogams.com).

**The rules.**

| Do | Do not | Because |
| --- | --- | --- |
| `@(cross(V(in, vss) - vth))` on every threshold | A bare `if (V(in) > vth)` | Without the event, the edge lands on whichever time point comes next |
| `transition(level, 0, tr)` with `tr` as long as you can accept | Assign a level straight to an output | A jump stalls the solver, and very short edges force tiny time steps |
| Feed `transition` a stepwise value and multiply by `V(vdd, vss)` outside it | `transition(V(vdd, vss) * q, 0, tr)` | A node voltage moves a little at every point and keeps restarting the transition |
| Smooth limiters: `tanh` for gates, the sixth-order form for signals | `if`, `min`, `max` clamps on a signal | A slope jump makes Newton iterations fail |
| One unconditional contribution per branch | A `<+` inside one arm of an `if` | The branch changes type when the condition flips |
| Continuous state on nodes (`ddt`, `idt`, an internal node). Discrete state assigned only inside `@` events | Hand-made integration or filtering with variables and `$abstime` | The solver cannot see or reject that state, so results depend on the time step (hidden state) |
| A `from` range on every parameter | Unbounded parameters | A bad value fails at compile time instead of as a mystery at run time |
| `1.0 / 2.0`, `ln()` for natural log, `!` for logical not | `1 / 2`, `log()`, `~` | Integer division gives 0, `log` is base 10, `~` flips all 32 bits |

**Worked example: a comparator, wrong then right.**

```verilog
// WRONG: four faults in five lines
analog begin
  if (V(inp) > V(inn))   // 1. no event on the threshold   2. hidden ground
    V(out) <+ 1.8;       // 3. the output jumps            4. hard-coded supply
  else
    V(out) <+ 0;
end
```

```verilog
// RIGHT: clocked comparator for the SAR loop
`include "disciplines.vams"

module comp(inp, inn, clk, out, ibias, vdd, vss);
  input inp, inn, clk, ibias;
  output out;
  inout vdd, vss;
  electrical inp, inn, clk, out, ibias, vdd, vss;

  parameter real    vos    = 0;                    // V, input offset
  parameter real    vn_rms = 0    from [0:inf);    // V rms, input noise per decision
  parameter integer seed   = 7;
  parameter real    td     = 100p from [0:inf);    // s, decision delay
  parameter real    tr     = 50p  from (0:inf);    // s, output edge time
  parameter real    cin    = 0    from [0:inf);    // F, each input to vss
  parameter real    rout   = 500  from (0:inf);    // ohm
  parameter real    ib_nom = 10u  from (0:inf);    // A, expected bias
  parameter real    vb_nom = 0.6  from (0:inf);    // V at ibias when biased

  integer q, s;

  analog begin
    @(initial_step) begin
      q = 0;
      s = seed;
    end

    I(ibias, vss) <+ V(ibias, vss) * ib_nom / vb_nom;   // bias load (Lesson 3)
    I(inp, vss)   <+ cin * ddt(V(inp, vss));
    I(inn, vss)   <+ cin * ddt(V(inn, vss));

    // decide once, on the rising clock edge
    @(cross(V(clk, vss) - 0.5 * V(vdd, vss), +1))
      q = (V(inp, inn) + vos + vn_rms * $rdist_normal(s, 0, 1) > 0);

    // the level change becomes a ramp; the supply multiplies outside transition
    I(out, vss) <+ (V(out, vss) - V(vdd, vss) * transition(q, td, tr)) / rout;
  end
endmodule
```

In an analog-only `vera --run`, this `cross` fires on the next `//!` time point (W0750). Put grid points on the clock edges, or run the block in the circuit simulator.

**What if.**

| If you | Then |
| --- | --- |
| Set `tr = 1p` to look ideal | Each edge costs roughly 10 to 20 extra time points. A clocked system slows to a crawl |
| Decide inside `@(cross)` and skip `@(initial_step)` | The variable starts at 0 whatever the inputs are, until the first edge |
| Need a continuous comparator with no clock | Compute the level every step and add `@(cross(V(inp, inn) + vos))` with an empty body, so a time point lands on the crossing |

**Check yourself.** Why does `V(vdd, vss)` multiply outside `transition()` and not inside?

**Answer.** `transition` expects a value that changes only in steps. A node voltage changes slightly at every time point, so each tiny change would start a new transition.

## Lesson 7: Build the top-level testbench

**Rule.** One testbench runs every mix of views. It never knows which blocks are models and which are schematics.

![Stimulus, an untouched DUT, checkers and monitors, with the view list kept outside](assets/verilog-a-testbench.webp)

**Why.** If the testbench changes with the views, differences come from the testbench and not from the block. Kundert and Chang define a testbench as stimulus, monitors and comparison against expected results with tolerances. It checks itself and runs in nightly regression, because inspecting waveforms by eye does not scale (analog verification paper, sections 3.1.4 and 3.3).

**Parts.**

1. The DUT instance, untouched.
2. Stimulus: supplies that ramp, an enable sequence, clocks, the input signal.
3. Checkers that print a verdict for every measurement: `got`, `want`, then `ok=1` or `ok=0`.
4. Monitors on bias and reference nets. A check written inside a model vanishes when its schematic is swapped in.
5. A view list kept outside the testbench.

**The test plan.** Write it before the testbench. Each test names the views it runs with.

| Test | Checks | Catches | Views |
| --- | --- | --- | --- |
| Power-up and power-down | Supply current off and on, bias valid, wake-up time | Enable polarity, sequencing, floating nodes | All models, then `bias_ref` as schematic |
| Connectivity | A ramp input gives rising codes, every bit toggles | Swapped bits, inverted signals | All models |
| Static accuracy | Offset, gain error, short INL | Reference and gain errors | All models, then `cdac` as schematic |
| Dynamic | SNDR, SFDR, ENOB from a coherent sine | Noise, distortion, settling | All models, then one block at a time as schematic |
| Corners | The tests above over the Lesson 5 ranges | Missing margin | All models |
| Pairs | `bias_ref` with each consumer | Bias direction and headroom | Both blocks as schematics |

Inverted signals, swapped bit lines and wrong power-up sequencing are the functional failures Kundert and Chang list as most common.

**Worked example: a self-checking power test in VerA.** The testbench is the top module. Its ports are driven by `//!` lines, and `//! solve` finds every other node. The `CHECK` macro is the one from VerA's testbench documentation.

```verilog
// tb_afe_power.va
//! bias V(vdd) = 1.8, V(vss) = 0, V(inp) = 0.9, V(inn) = 0.9, V(clks) = 0, V(clkb) = 0
//! sweep V(en) = 0, 1.8
//! solve
//! print none
`include "disciplines.vams"
`include "views.vh"   // the view list

`define CHECK(NAME, GOT, WANT, TOL) \
  $strobe("%s got=%g want=%g ok=%d", NAME, GOT, WANT, (abs((GOT) - (WANT)) <= (TOL)))

module tb_afe_power(inp, inn, clks, clkb, en, vdd, vss);
  inout inp, inn, clks, clkb, en, vdd, vss;
  electrical inp, inn, clks, clkb, en, vdd, vss;
  electrical vddi;                          // DUT supply, behind a current probe
  electrical [9:0] d;

  parameter real i_on = 470u from (0:inf);  // A, sum of the block supply budgets
  real isup;

  afe_top dut (.inp(inp), .inn(inn), .clks(clks), .clkb(clkb), .en(en),
               .d(d), .vdd(vddi), .vss(vss));

  analog begin
    V(vdd, vddi) <+ 0;                      // zero-volt source: its current is the supply current
    isup = I(vdd, vddi);

    if (V(en, vss) < 0.9)
      `CHECK("off: supply current", isup, 0.0, 1u);
    else
      `CHECK("on: supply current", isup, i_on, 0.1 * i_on);
  end
endmodule
```

```verilog
// views.vh: the only file that changes between runs
`include "afe_top.va"
`include "bias_ref.va"
`include "sah.va"
`include "cdac.va"
`include "sar_logic.va"
`ifndef PGA_SCH
`include "pga.va"
`endif
`ifndef COMP_SCH
`include "comp.va"
`endif
```

```sh
vera --run tb_afe_power.va                                  # every block as a model
vera --run tb_afe_power.va -D COMP_SCH --spice comp.sp      # comparator as schematic
```

Dynamic tests run in the circuit simulator. `vera --run` steps a fixed grid with backward Euler, so SNDR and settling numbers come from a deck. Its skeleton has the same parts.

```spice
* tb_afe_dyn.sp: coherent sine, 1024 samples at 100 MS/s
.param fs=100meg nfft=1024 mcyc=127
.param fin={mcyc*fs/nfft}
.include "views.inc"
Vdd vdd 0 pwl(0 0 10u 1.8)
Ven en 0 pwl(0 0 20u 0 20.1u 1.8)
Vinp inp 0 sin(0.9 0.03 {fin})
Vinn inn 0 sin(0.9 -0.03 {fin})
* clocks, then the DUT, then code capture for the FFT of Lesson 8
Xdut inp inn clks clkb en d9 d8 d7 d6 d5 d4 d3 d2 d1 d0 vdd 0 afe_top
```

**What if.**

| If you | Then |
| --- | --- |
| Edit the testbench when you swap a view | You no longer compare like with like |
| Check by looking at waveforms | Nobody reruns it, and regressions slip through |
| Keep every check inside the models | The checks disappear with the model when the schematic goes in |
| Start the supplies at full voltage at t = 0 | Start-up and sequencing bugs are never exercised |
| Run every block as schematic at once | Kundert and Chang's example: about 5 minutes with HDL models, about a week at full transistor level. Swap one block or one pair at a time |

**Check yourself.** A check lives inside `pga.va`. You swap in `pga.sp`. What happens to the check, and where should it have been?

**Answer.** It is gone with the model. A check that must survive the swap belongs in the testbench, as a monitor on the block's pins.

## Lesson 8: Block testbenches and what to measure

**Rule.** Every block gets its own self-checking testbench, and every number it reports is also a model parameter.

![Amplifier measurements laid out on Razavi's analog design octagon](assets/verilog-a-octagon.webp)

**Why.** The block testbench is the contract between architect and circuit designer. It runs on the model first and on the schematic later, and its numbers go back into the model in Lesson 9.

**Amplifiers.** Razavi's analog design octagon (_Design of Analog CMOS Integrated Circuits_, chapter 3) names eight quantities that trade against each other. Measure all eight, plus offset and stability.

| Quantity | Measure | Testbench | Model parameter |
| --- | --- | --- | --- |
| Gain | Low-frequency gain | DC sweep or AC | `gain` |
| Speed | −3 dB bandwidth, slew rate, settling time | AC, small step, large step | `bw` |
| Noise | Input-referred density, integrated noise | Noise analysis | `vn`, `fc` |
| Linearity | HD3, THD, 1 dB compression | Sine with FFT, DC sweep | `a3`, `vswing` |
| Voltage swings | Output swing, input common-mode range | DC sweeps | `vswing` |
| Supply voltage | Minimum supply, PSRR | Supply sweep, AC from the supply pin | `vdd_min` |
| Power | Supply current, on and off | DC | `iq` |
| Input and output impedance | Zin, Zout | AC at each port | `cin`, `rout` |
| Offset | Mean and sigma | Monte Carlo DC | `vos` |
| Stability | Phase margin of each feedback loop, at every corner | Loop-gain analysis on the schematic | Seen by the model as `bw` and settling |

**DACs.** Razavi's _Analysis and Design of Data Converters_ splits DAC performance into static and dynamic parameters (section 8.2).

| Quantity | Measure | Testbench |
| --- | --- | --- |
| Offset, gain error | Errors at the end points | Code 0 and full-scale code |
| DNL | Each step size minus 1 LSB | Code ramp, settled output per code |
| INL | Deviation from the end-point line | Same data, running sum of DNL |
| Monotonicity | No negative step | Same data |
| Settling time | Time to stay within 0.5 LSB | Major-carry step, 0111111111 to 1000000000 |
| Glitch | Area of the spike at a code change | Major-carry step |
| SFDR, SNDR | Spectrum of a sine output | Coherent sine codes, FFT of the output |

**ADCs.** The same book lists offset, gain error, DNL, INL, SNDR with ENOB, and SFDR (section 12.3).

| Quantity | Measure | Testbench |
| --- | --- | --- |
| Offset, gain error | First and last code transitions | Slow ramp |
| DNL, INL, missing codes | Width of every code | Slow ramp, or sine histogram |
| SNDR, SFDR, THD | Spectrum of the output codes | Coherent sine, FFT with no window |
| ENOB | (SNDR − 1.76) / 6.02 (Analog Devices) | Computed from SNDR |
| Input bandwidth | SNDR against input frequency | Repeat the sine test up to Nyquist |
| Power, conversion time | Supply current, clock edge to valid data | DC and transient |

**Coherent sampling.** Choose f_in = M / N × f_s, with N a power of two and M odd. The sine then fits the record exactly and the FFT needs no window. Example: f_s = 100 MS/s, N = 1024, M = 127 gives f_in = 12.402 MHz. An ideal 10-bit converter reads SNDR = 6.02 × 10 + 1.76 = 62 dB.

**Other blocks.**

| Block | Measure |
| --- | --- |
| Comparator | Offset, delay against overdrive, input noise, kickback, metastability |
| Sample and hold | Tracking bandwidth, pedestal from charge injection, droop, kT/C noise, aperture jitter |
| Bias and reference | Accuracy over temperature, line regulation, start-up time, noise, supply current |

**Worked example 1: amplifier DC test, model or schematic.** The testbench uses the real `bias_ref`, so the bias wire is tested with the amplifier. `tb_check.vh` holds the `CHECK` macro of Lesson 7.

```verilog
// tb_pga_dc.va
//! bias V(inp) = 0.905, V(inn) = 0.895, V(en) = 1.8, V(vdd) = 1.8, V(vss) = 0
//! solve
//! print none
`include "disciplines.vams"
`include "tb_check.vh"
`include "bias_ref.va"
`ifndef PGA_SCH
`include "pga.va"
`endif

module tb_pga_dc(inp, inn, en, vdd, vss);
  inout inp, inn, en, vdd, vss;
  electrical inp, inn, en, vdd, vss;
  electrical outp, outn, vref, vcm, ib, ibx;

  bias_ref u_bias (.vref(vref), .vcm(vcm), .ib_pga(ib), .ib_cmp(ibx),
                   .en(en), .vdd(vdd), .vss(vss));
  pga      dut    (.inp(inp), .inn(inn), .outp(outp), .outn(outn),
                   .ibias(ib), .en(en), .vdd(vdd), .vss(vss));

  analog begin
    I(ibx, vss) <+ V(ibx, vss) / 60k;   // load for the unused bias output
    `CHECK("gain", V(outp, outn) / V(inp, inn), 8.0, 0.08);
    `CHECK("output common mode", 0.5 * (V(outp, vss) + V(outn, vss)), 0.9, 0.02);
    `CHECK("bias pin voltage", V(ib, vss), 0.6, 0.06);
  end
endmodule
```

**Worked example 2: DAC static test.** The code is a testbench parameter and `psweep` steps it. Codes 511 and 512 straddle the major carry, where mismatch shows most.

```verilog
// tb_cdac_static.va
//! bias V(vdd) = 1.8, V(vss) = 0, V(vref) = 1.0
//! psweep code = 0, 1, 511, 512, 1023
//! solve
//! print none
`include "disciplines.vams"
`include "tb_check.vh"
`include "cdac.va"

module tb_cdac_static(vref, vdd, vss);
  inout vref, vdd, vss;
  electrical vref, vdd, vss;
  electrical out;
  electrical [9:0] d;

  parameter integer code = 0 from [0:1023];
  genvar k;

  cdac dut (.d(d), .out(out), .vref(vref), .vdd(vdd), .vss(vss));

  analog begin
    for (k = 0; k < 10; k = k + 1)
      V(d[k], vss) <+ V(vdd, vss) * ((code >> k) & 1);

    // ideal output is vref * code / 1024; pass within half an LSB
    `CHECK("dac output", V(out, vss), V(vref, vss) * code / 1024.0, 0.5 * V(vref, vss) / 1024.0);
  end
endmodule
```

**What if.**

| If you | Then |
| --- | --- |
| Test the amplifier with an ideal bias source | The bias wire and its load are never tested |
| Use a sine that is not coherent | Spectral leakage buries the noise floor and SNDR reads low |
| Measure INL with too little settling time per code | You measure settling, not linearity |
| Report a number that has no model parameter | The architecture cannot use it |

**Check yourself.** f_s = 100 MS/s and N = 1024. Why is M = 128 a poor choice?

**Answer.** 128 / 1024 = 1 / 8, so the record repeats the same 8 sample phases 128 times. Only a few codes are exercised and the quantisation error piles onto harmonics. An odd M visits 1024 different phases.

## Lesson 9: Prove the model matches the schematic

**Rule.** A model is trusted only after the same testbench, run on model and schematic, returns the same numbers within a tolerance stated in advance.

![Validation loop: two runs, one comparison, one decision](assets/verilog-a-validation.webp)

**Why.** An unchecked model drifts from the circuit, and every top-level result built on it is fiction. Kundert's three steps: test the idea with an idealised model, replace it with the block netlist, then replace the netlist with a model extracted from it and compare the two (top-down design paper, section 3.5).

**Procedure.**

1. Run the block testbench on the model. Save the numbers.
2. Run the same testbench on the schematic at every corner. Save the numbers.
3. Compare each number against its tolerance.
4. Back-annotate. Set each parameter's typical value to the measured typical and its range to the measured minimum and maximum.
5. Rerun the Lesson 5 corner sweeps at top level with the new ranges.
6. Repeat steps 2 and 3 automatically whenever the schematic changes.

**Worked example: the comparison table for `pga`.** The numbers are illustrative.

| Parameter | Model | Schematic, typical | Schematic, corners | Tolerance | Verdict |
| --- | --- | --- | --- | --- | --- |
| `gain` | 8.00 | 7.92 | 7.80 to 8.03 | 2% | Pass |
| `bw` | 20 MHz | 17.5 MHz | 14.1 to 22.0 MHz | 10% | Fail, 12.5% low |
| `vn` | 5.0 nV/√Hz | 5.4 nV/√Hz | 4.9 to 6.2 nV/√Hz | 1 dB | Pass, 0.7 dB |
| `iq` | 400 µA | 410 µA | 350 to 480 µA | 10% | Pass |

The `bw` row is the lesson. The architecture was built on 20 MHz and the circuit delivers 14.1 MHz at its slow corner. Set `bw` to 17.5 MHz with a range of 14.1 to 22.0 MHz, then rerun the top-level settling test at 14.1 MHz.

**What if.**

| If you | Then |
| --- | --- |
| Never compare | Top-level simulations verify a model nobody built |
| Compare by overlaying waveforms | The result is not repeatable, and nobody reruns it |
| Use different testbenches for the two views | Differences come from the testbench |
| Back-annotate typical values only | Margin analysis runs on stale ranges |
| Tune the model until the waveforms match exactly | You have rebuilt the schematic in Verilog-A. Match the numbers the architecture needs, then stop |

**Check yourself.** The model passes a check and the schematic fails it. Which one is wrong?

**Answer.** Neither automatically. The model is the specification. Either the circuit misses its spec and must be fixed, or the spec was out of reach and the architecture must be re-budgeted with the measured value. The comparison forces that decision.

## Checklist

**Status of the examples.** The code follows the Verilog-AMS 2023 LRM and VerA's documented behaviour. It was not compiled with `vera` while writing this guide, so lint each file before relying on it.

The same checklist closes the [style guide and skill](https://github.com/OmarSiwy/OmarSiwy.github.io/blob/main/Resources/skills/writing-verilog-a/SKILL.md).

**Per block**

- [ ] Module name, pin order and pin meaning match the schematic cell
- [ ] Supply, ground, bias, enable and clock pins are present and used
- [ ] Every voltage is referenced to a pin, none to global ground
- [ ] The bias pin is loaded and checked, and supply current is drawn
- [ ] Parameters are block specs with `from` ranges, with no device names
- [ ] Each non-ideality has a neutral value that switches it off
- [ ] Each parameter maps to one schematic measurement
- [ ] Signals use smooth limits, thresholds use `cross`, outputs use `transition`
- [ ] No contribution sits inside one arm of an `if`
- [ ] `vera` lint is clean
- [ ] The block testbench prints `ok=` for every check
- [ ] The same testbench passes on the schematic view
- [ ] Parameters are back-annotated and their ranges cover every corner

**Top level**

- [ ] The top level is wiring only
- [ ] The view list is the only file that changes between runs
- [ ] Power-up, connectivity, static and dynamic tests exist and check themselves
- [ ] Every test passes with each parameter at its worst-case value
- [ ] Each block has run as a schematic inside the full system
- [ ] The bias generator has run with each consumer, both as schematics

## References

**Method**

- Ken Kundert, _A Formal Top-Down Design Process for Mixed-Signal Circuits_
- Ken Kundert and Henry Chang, _Verification of Complex Analog Integrated Circuits_
- Accellera, _Universal Verification Methodology for Mixed-Signal (UVM-MS) 1.0_, January 2025

**Language and coding**

- Accellera, _Verilog-AMS Language Reference Manual 2023_
- verilogams.com, _Functional Modeling_
- Ken Kundert, _Hidden State in SpectreRF_
- Ken Kundert and Olaf Zinke, _The Designer's Guide to Verilog-AMS_, Kluwer, 2004
- Si2 Compact Model Coalition, _Verilog-A Code Standards v1.3.0_
- Colin McAndrew et al., _Best Practices for Compact Modeling in Verilog-A_, IEEE Journal of the Electron Devices Society, 2015
- Cadence, _Behavioral Modeling with Verilog-AMS_, training course

**Circuits and measurements**

- Behzad Razavi, _Design of Analog CMOS Integrated Circuits_, McGraw-Hill. Chapter 3 introduces the analog design octagon
- Behzad Razavi, _Analysis and Design of Data Converters_, Cambridge University Press, 2025
- Analog Devices, _Defining and Testing Dynamic Parameters in High-Speed ADCs, Part 1_
- Walt Kester, Analog Devices tutorial MT-003, _Understand SINAD, ENOB, SNR, THD, THD + N, and SFDR_

**Toolchain**

- VerA, read at v0.23.0: `docs/using/testbenches.md`, `docs/using/cli.md`, `docs/host/osdi.md`, `docs/learn/events.md`
- VAMS Conformance Suite

**Teaching method**

- Barak Rosenshine, _Principles of Instruction_, American Educator, 2012
