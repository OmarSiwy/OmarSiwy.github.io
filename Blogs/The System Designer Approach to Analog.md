---
title: The System Designer Approach to Analog
description: How to take an analog design from spec to signed-off layout with P(success) as close to 1 as possible before fabrication, sizing from per-corner gm/ID and ID/W tables, centering before minimizing, and letting LLMs type but never grade.
publishedAt: 2026-11-07
updatedAt: 2026-11-26
slug: system-designer-approach-analog
tags:
  - analog
  - tooling
  - llm
draft: false
---

As analog design becomes more and more accessible to the public, a wave of people wanting to work on their own projects has started. However, the typical design flow of analog projects is not widely discussed, especially with the involvement of LLMs. Below, we discuss how to approach any analog design project to ensure P(success) is as close to 1 as possible before fabrication.

The short version: a design dies at its hand-offs, so P(success) is roughly the product of the probabilities that each hand-off preserves the spec. Make every hand-off an executable check with margin, size from simulated device tables, one per corner, center over corners and mismatch, then shrink to the minimum cost. Let the LLM type; never let it grade.

## P(success) is a product

![Seven states of a design from spec to shipped part, the six hand-offs between them, why each one leaks and which stage raises it](assets/system-designer-handoffs.webp)

*Figure 1. P(success) as a product of six hand-offs, why each factor falls below one, and the stage of the flow that raises it. Six hand-offs at 90% each multiply to 53%.*

First-silicon success fell from about 32% of ASIC projects in 2020 [1] to 24% in 2022 [2] and 14% in 2024, the lowest in more than twenty years of the survey [3]. Logic and functional flaws lead; flaws in tuning analog circuits rose to 41% of respins in 2020, at almost every node including 150 nm and larger [1]; and a reading of the 2024 survey puts 70% of respins down to design errors from spec changes [4]. LLMs move only $p_2$. In Yoshioka's vibe-tapeout study, every agent arm met SNDR at schematic level on sky130, then lost 8 to 13 dB at its first post-extraction simulation [5].

## Ground rules

![Four views of one design feed one golden bench; an independent check recomputes the deciding number, and a failure never goes back to the bench](assets/system-designer-golden-bench.webp)

*Figure 2. One golden bench judges every view of the design. An independent script recomputes the deciding number, and a failure returns to the stage that owns the spec, never to the bench.*

- **The spec is executable:** a model and a bench you run daily, not a document [6].
- **Margin is a number**, set per spec at stage 1. A pass without margin is a fail.
- **Derive, never type.** Numbers come from a spec plus margin or from a lookup on the active kit, at the corner that binds.
- **Cite, then log.** Every decision names its source, and every tool run is logged so the next session resumes instead of redoing.

## The flow

![The flow as eight gated stages, with four legal ways back and the sizing and layout loop](assets/system-designer-flow.webp)

*Figure 3. The flow as a chain of gated stages. Dashed arrows are the only legal ways back; stage 7 is optional and runs after layout, with the generator inside its loop.*

The flow is top-down and burn-down: each stage swaps one behavioral model for transistors and re-runs the same bench, which is top-down design in Kundert's sense [6] with specifications translated level by level as in [7]. The long version, with my tools at each step, is [[Analog Design Flow|the full flow note]].

### Stage 1. Spec, golden model, golden bench, hierarchy

![Burn-down tree of a two-stage Miller op-amp: five Verilog-A models retired leaf first](assets/system-designer-burn-down.webp)

*Figure 4. The burn-down tree for a two-stage Miller op-amp, from my verified run: five Verilog-A nodes retired leaf first, each against its own golden bench.*

1. **Spec table:** condition, target with margin, unit and the deciding measurement, one row per requirement. No condition, no spec.
2. **Golden model and bench:** the system as one Verilog-A block, digital control in Verilog, every limit a parameter named after its spec.
3. **Hierarchy:** split to fundamental blocks, with specs flowing down with margin [7]. The children must match the parent's model on its bench. In Figure 4 they lost 7° of phase margin to a right-half-plane zero the model ignored, and the gap was charged to the second stage, not hidden in a looser bench.
4. **Spec sensitivity:** before any transistor exists, sweep each block's model parameters by its margin on the system bench to see where the margin must go.

Writing functional models first raised schematic-level SNDR by 5.6 dB and halved the power against starting from the spec alone [5]. How to write the model so that the schematic swaps in on the same bench is its own guide: [Verilog-A for Architecture and Testbenches](/blog/verilog-a-architecture-testbenches/).

### Stage 2. Topology

![Three output stacks at 0.8 V drawn to scale: a telescopic cascode keeps 0.05 V of swing, a folded cascode 0.2 V, a two-stage output 0.5 V](assets/system-designer-headroom.webp)

*Figure 5. Headroom at 0.8 V, drawn to scale: every stacked device takes about 0.15 V of $V_{Dsat}$, and the output keeps what is left.*

An LLM will justify any plausible topology, so make it compute. Pick converter and PLL architectures first, against the noise and jitter floors and the published frontier [8]. Compare three candidates from the literature in numbers at your supply and kit, discard what fails headroom (Figure 5) or gain, and keep the most mature survivor and the runner-up, with the table and its sources. Gain is just as blunt: with the single gate length of ASAP7 [9], a five-transistor OTA gives 24 to 28 dB and a two-stage 52 to 57 dB, so 60 dB at 0.8 V needs a cascoded first stage, gain boosting or three stages.

### Stage 3. Sizing with gm/ID and ID/W

The square law misjudges a nanometer device's $g_m$ by 20 to 60% in strong inversion and by 2× or more in moderate inversion [10]. So simulate each device once per kit and per corner, sweeping $L$, $V_{GS}$, $V_{DS}$ and $V_{SB}$ on a reference width, and size from the tables. The $g_m/I_D$ methodology [10], [11], current density $I_D/W$, the inversion coefficient of the EKV model [12] and Razavi's reference-transistor scaling [13] are one idea: the simulator names the operating point with a width-independent ratio, and width scales it, because $K$ devices in parallel multiply $I_D$ and $g_m$ by $K$ and leave every ratio alone.

![Transconductance efficiency against current density, with weak, moderate and strong inversion and the index to use in each](assets/system-designer-gmid-curve.webp)

*Figure 6. Transconductance efficiency against current density (basic EKV, $n = 1.3$). Adapted from [10], Figs. 1.6 and 2.8.*

Index by $g_m/I_D$ in strong and moderate inversion, where it is the power knob and sets headroom. Index by $I_D/W$ in weak inversion, where $g_m/I_D$ stops moving. Same table, same point, two names.

#### Corners live in the tables

**Rule.** A table is the device at one process corner and one temperature. Run the same sweep at every corner you sign off, then read each corner at the index your bias circuit holds.

![The same device at three corners: a current bias holds I_D/W and g_m/I_D moves; a constant-g_m bias holds g_m/W and the current moves](assets/system-designer-corner-tables.webp)

*Figure 7. One table per corner, read two ways. (a) A current bias holds $I_D/W$, so $g_m/I_D$ moves. (b) A constant-$g_m$ bias holds $g_m/W$, so the current moves. An illustration with the basic EKV model of Figure 6, mobility falling as $T^{-1.5}$ and ±10% of process; the two cases are those of [10], Sec. 5.6, and [14].*

**Why.** Supply already has its axes in the table: a supply corner only changes which terminal voltages you look up. Process and temperature change the device itself, so each combination needs its own sweep. Jespers and Murmann ask one question of those sweeps: what does the bias circuit hold still while the device moves? [10], [14]

| The bias holds | The index that stays put | What moves, read from the corner table |
| --- | --- | --- |
| the current, mirrored from a reference | $I_D/W$ | $g_m/I_D$, and with it $g_m$, GBW and noise; $f_T$ |
| $g_m$, from a constant-$g_m$ cell | $g_m/W$ | $I_D$, and with it power; $V_{Dsat} \approx 2/(g_m/I_D)$, and with it headroom |

Real bias circuits sit between the two rows [14]. Either way the threshold shift, usually the largest part of a corner, is to first order absent from these axes: it lands on $V_{GS}$, which is an output. $V_{GS}$ moves 100 to 200 mV over corners, so bias by current and let it move.

**How big.** For a 100 nm n-channel device with fast at −40 °C, nominal at 27 °C and slow at 125 °C, Murmann reads about ±25% in GBW under a current bias. Under a constant-$g_m$ bias he reads about −30% to +60% in current, and $V_{Dsat}$ moves enough that the scheme is impractical in strong inversion at a low supply and acceptable in moderate inversion [14]. The toy model of Figure 7 lands in the same place: −24% and +27% in $g_m/I_D$, −31% and +54% in current.

The spread you read is also the range of the block's model parameter. Write it into the golden model as minimum, typical and maximum, and the system bench of stage 1 runs the same corners on blocks that do not exist yet ([Verilog-A for Architecture and Testbenches](/blog/verilog-a-architecture-testbenches/), Lessons 5 and 9).

#### One device

Sizing is the worst-corner flow of [10], Sec. 5.6.3:

1. Find the corner that binds each spec. For a class-A stage under a current bias, speed and noise usually bind slow and hot, with exceptions [14]. Headroom, stability and gain can bind elsewhere, so read them.
2. Size on that corner's table (Figure 8). The steps are the nominal ones with a different file loaded.
3. Hold the bias index and read every other corner's table for $g_m$, $f_T$, $V_{Dsat}$ and $g_m/g_{ds}$. A spec that fails there has its own binding corner: size it on that table and read again.
4. Simulate every corner anyway [14]. Konishi et al. generated their tables from worst-case simulations, sized an OTA from them, and met the spec at every corner with no further tweaking [15].

![Six steps to size one device on the binding corner's table, then read the other corners](assets/system-designer-sizing-step.webp)

*Figure 8. The sizing step for one device, on the binding corner's table. Adapted from [10], Sec. 1.2.3 and Fig. 1.7, with the corner step of Sec. 5.6.3.*

![The intrinsic gain stage and its Bode plot: DC gain g_m/g_ds, unity-gain frequency g_m/C_L](assets/system-designer-gain-stage.webp)

*Figure 9. The intrinsic gain stage, also the half circuit of every differential pair. Adapted from [10], Figs. 3.1 to 3.3.*

**Worked example.** For 1 GHz into 1 pF at 60 nm and 15 S/A, $g_m = 6.28$ mS, $I_D = 419$ µA, and at 10.05 µA/µm, $W = 41.7$ µm; SPICE lands 3% low until the device's own drain capacitance joins $C_L$ and the step repeats [10]. Those are nominal-table numbers. Suppose the slow, hot table reads 25% less $g_m/I_D$ at the same 10.05 µA/µm. The nominal sizing then delivers 750 MHz at that corner. Sized on the slow, hot table, the same 1 GHz costs $419/0.75 = 559$ µA and 55.6 µm, and the nominal corner runs at 1.33 GHz.

The shortcut is to stay on the nominal table and pre-distort the spec, for example designing for $\omega_u/0.7$ [10]. It is the same arithmetic with a typed number: 0.7 belongs to one device, one bias scheme and one kit. A table at the corner turns it into a lookup.

**What if.**

| If you | Then |
| --- | --- |
| Size on the nominal table and check corners later | The slow, hot corner comes back about a quarter short on GBW, after the topology and the power budget are fixed |
| Hold $g_m/I_D$ across corners in the sizing script | No bias circuit does that. The script must hold what the circuit holds: $I_D/W$ or $g_m/W$ |
| Take one corner as the worst for every spec | Speed, headroom, stability and gain bind at different corners, and a corner model is not always the worst case for your metric [16] |
| Use a constant-$g_m$ bias in strong inversion at a low supply | $V_{Dsat}$ grows at the slow, hot corner until a device leaves saturation [14] |
| Expect the corner tables to cover mismatch | They carry global variation only. Local mismatch enters as seeds in stage 4 |

**Check yourself.** Your input pair is mirrored from a bandgap current. At the slow, hot corner, which of $I_D/W$, $g_m/I_D$ and $g_m/W$ stayed where the nominal table put it?

**Answer.** Only $I_D/W$. The current and the width are both fixed, so read $g_m/I_D$ at that $I_D/W$ on the slow, hot table. $g_m/W$ falls with it.

#### A whole amplifier

The specs land in a fixed order, ratios before absolutes. Step 0 picks the table. Steps 1, 2, 3 and 6 are normalized, so a stage for 1 GHz into 1 pF is also the stage for 100 MHz into 10 pF.

![Nine amplifier specs in order, each fixing one sizing quantity, starting with the choice of corner table](assets/system-designer-spec-order.webp)

*Figure 10. Each amplifier spec fixes one sizing quantity, in this order. After [10], Secs. 3.1, 5.6.3, 6.1.2 and 6.4.*

Switches size from the $V_{DS} = 0$ table, latches from $C/g_m$, matched pairs from area. The tables cannot see the final terminal voltages (look up again once biased), width effects on $g_m/g_{ds}$ (10 to 20% at long $L$ in weak inversion [10]), or layout effects, which can move bias points 20 to 30% [17]. Murmann puts the everyday lookup errors (finger width against the table's reference width, off-grid $V_{DS}$ and $V_{SB}$, interpolation) at typically under 10% in total [18]. The optima are shallow: a few S/A below the minimum-current point costs about 20% more current and saves about 45% of the width [10].

Check the script the way you check a block. Baseline its design equations against one SPICE run before trusting them, and do not tune the script by trial until the numbers agree, which is tweaking moved from the circuit into the code [19]. Murmann's 2026 Circuit Insights lecture is the current one-hour introduction to the method [20].

![One stored intent solved on two kits: current, power and GBW agree, gain and offset do not](assets/system-designer-intents.webp)

*Figure 11. Store intents, not widths: one five-transistor OTA intent solved on FreePDK45 [21] and ASAP7 [9], from my runs.*

Inversion level and current ratios are what port between processes [22]; widths are solved per kit and per corner, so re-center on each kit before trusting a margin. G1 then checks every spec at every corner and in mismatch Monte Carlo, loop stability closed-loop at the real operating point [23], and start-up at slow and fast supply ramps. Derivations and worked OTAs: [[gm-ID Design Methodology|gm/ID design methodology]] and [[MosFETs#Why gm/ID, why ID/W|why gm/ID and ID/W work]].

### Stage 4. Design centering

![Schematic of the five-transistor OTA with its four sizing knobs and four specs](assets/system-designer-ota.webp)

*Figure 12. The five-transistor OTA used in the centering and minimum examples.*

![Acceptance region in two sizing variables, with a nominal optimum on the boundary, the design center, and the slide to lower power](assets/system-designer-acceptance-region.webp)

*Figure 13. The acceptance region in two sizing variables. A nominal optimum sits on the boundary; the center maximizes the smallest normalized slack. After [24], [25].*

A nominal optimizer pushes until some spec hits equality, which leaves half the variation cloud outside (Figure 13). Centering maximizes the smallest normalized slack over every spec and corner instead [24]:

$$
\max_{x}\; t \quad \text{subject to} \quad \mathrm{sense}_i \, \frac{f_i(x, c) - b_i}{s_i} \;\ge\; t \quad \text{for every spec } i \text{ and corner } c .
$$

$s_i = |b_i|$ gives relative margin, the "20% on every spec" designers mean. $s_i = \sigma_i$ gives the worst-case distance in sigmas, and every partial yield is at least $\Phi(t)$ [25]. $\sigma$ depends on the sizing, since mismatch scales as $1/\sqrt{WL}$ [26].

![The centering loop: an optimizer proposes a sizing, every corner and mismatch seed runs in parallel, and the smallest normalized slack is maximized](assets/system-designer-centering-loop.webp)

*Figure 14. The centering loop: every corner and mismatch seed in parallel, slack normalized per spec, the smallest slack maximized.*

The loop starts from the stage 3 sizing, which already passes at its binding corners, so its runs buy margin, not feasibility. Corners carry global variation and the seeds carry local mismatch only, because process Monte Carlo stacked on a corner counts global variation twice [24]. On sky130, `tt_mm` adds local mismatch to `tt`, while `mc` adds global variation too. On the OTA the loop reached $t = 0.406$ (every spec 40.6% inside its limit at every corner) in 725 runs and 0.46 s, with four specs binding at once, which is what centered looks like. On sky130 with 16 seeds it gave $t = 0.134$ in 31 s, with about 18% error on each sigma, hence the final full Monte Carlo.

Brute force resolves about 4σ with $10^5$ samples. Replicated cells sign off nearer 6σ, since block yield is $Y_\text{chip}^{1/N}$ [27], and need worst-case-distance or scaled-sigma methods [28]. The search belongs to the optimizer, never to the LLM: a goal moved to make the slack positive is a lie. More in [[Design Centering|design centering]].

### Stage 5. Layout

![Where layout enters the loop: once for an analog block, inside the objective for a cell or tile](assets/system-designer-layout-loop.webp)

*Figure 15. Where layout enters the loop: (a) once, for the centered analog block; (b) inside the objective, for a cell or tile [29] and for the minimum in stage 7.*

- **Generators, not drawn geometry.** A generator re-runs on another kit; a GDS can only be redrawn [30], [31]. Free-form place-and-route [32], [33] stays optional.
- **Start from a reference.** From-scratch agent layouts came out 1.6 to 2.8× the area of the ported one, which reached sign-off in 18.9 hours without intervention [5].
- **Constraints as check scripts** over the extracted netlist [26], [34]: C and R difference per differential net, capacitor weights, electromigration. A greedy router can give the two halves of a common-centroid pair 0.34 and 0.88 fF of coupling and pass both DRC and LVS.
- **Three checkpoints.** Look at the first layout at full scale. Explain the first post-extraction gap one change at a time, largest contributor first; an SAR emulator fed the extracted capacitor weights predicted 63.9 dB for the fix, and extraction then gave 63.6 dB [5]. Before finishing, list what passes DRC and LVS but could still fail.

A generator that re-runs cheaply is what lets stage 7 search on extracted numbers (Figure 15b); for a whole tile, where the candidates are many, a surrogate fitted to the generator's layouts picks which ones earn a layout [29]. The gate number is always the extracted one. G3 and G4 are DRC and LVS on the foundry's own decks.

### Stage 6. Post-layout

The same golden benches run on the extracted netlist, coupling included, at every corner and in mismatch Monte Carlo (G5). Re-run everything after any fix, since fixes move other parasitics: shrinking a unit capacitor to fix slow-corner timing shifted the DAC weights through routing coupling [5]. A miss that layout cannot fix goes back to sizing with the extracted parasitics fixed in the benches. G6 covers electromigration and IR drop from simulated currents, safe operating area and aging. The re-centered, extracted design is where stage 7 starts.

### Stage 7. Optional: shrink to the minimum

Centering buys the most margin; the minimum spends it. Search for it after layout: the layout is a generator, so every candidate the search tries is regenerated, checked and extracted cheaply, and the yield bound it constrains is a post-layout bound. That matters most here, because the minimum sits on the yield boundary, where a parasitic estimate is least trustworthy. Minimize cost subject to a yield floor, which structural engineers call reliability-based design optimization [35]:

$$
\min_{x}\; \mathrm{cost}(x) \quad \text{subject to} \quad \beta_{w,i}(x) \ge \beta_{\min} \quad \text{for every spec } i \text{ and corner } c ,
$$

with $\beta_{w,i}$ the worst-case distance in sigmas [25]. The centered slack under a budget never falls as the budget grows, so bisect on the budget; the curve is the yield-optimized Pareto front [36].

![Centered slack against bias-current budget for the OTA: the minimum is 9.04 µA, where the curve crosses the 0.2 floor](assets/system-designer-minimum.webp)

*Figure 16. The minimum on the OTA: slack after re-centering at each bias-current budget, from the schematic-level runs in [[Design Centering|design centering]]. In the flow, each point is a regenerated, extracted layout.*

Noise and model error also hurt most at the boundary, so tighten the statistics:

1. **Set $\beta_{\min}$ from the chip.** $Y_\text{block} = Y_\text{chip}^{1/N}$, so 32 comparators at a 3σ chip target need about 4σ each [37].
2. **Fix the seeds during the search.** Sampled yield lets the optimizer pick the candidate whose noise landed high, the optimizer's curse [38]; common seeds shrink it [39].
3. **Constrain the Clopper-Pearson lower bound** on yield [40], never the point estimate.
4. **Respect the mismatch model.** The search drives matched devices to the smallest $WL$ allowed, where mismatch stops following $1/\sqrt{\text{area}}$ [41]. Keep geometry floors, and take $\sigma$ from the kit's Monte Carlo.
5. **Verify with fresh seeds** on the final extracted layout: more than 2,300 zero-fail samples per corner prove 3σ at 95% confidence [42], the rule of three, $P_\text{fail} \le 3/N$ [43].
6. **Add a model-error margin.** Bump $\beta_{\min}$, or with silicon data, optimize over a distributionally robust set [44].

More in [[The Minimum, the Loop, and the Sign-off|the minimum, the loop and the sign-off]].

### Stage 8. Sign-off

Everything so far is legal or parametric, yet "catastrophic failures in chips are due to functional bugs, and not due to missed performance specifications," often "simple" errors such as inverted signals, swapped bit lines and incorrect power-up sequencing [45]. Analog verification also finds control-logic bugs in blocks with many settings and start-up deadlocks between a regulator and a shared bias [46], and power-aware mixed-signal simulation finds missing level shifters and incorrect power-up and power-down sequences [47]. So sign-off has four factors:

| Factor | Gates | Green means |
|---|---|---|
| legal | G3, G4 | foundry DRC and LVS clean or waived in writing; ERC, antenna, density, ESD, latch-up |
| functional | G1f | every mode and control bit in a self-checking run; polarity and connectivity assertions; start-up at slow and fast ramps; power sequencing; co-simulation with the real digital |
| parametric | G1, G2, G5 | corners × mismatch Monte Carlo on the extracted netlist; the Clopper-Pearson yield bound at target with 95% confidence; high sigma for replicated cells |
| reliable | G6 | electromigration, IR drop, safe operating area, aging |

G0 opens the flow (every spec has a number, unit, condition and margin), and G7 closes it (export the intents, list what the target must recreate, re-center on the target kit). No gate goes green on nominal-only results, capacitance-only extraction of a fast block, too few samples, or a number only the design run reported. The functional gate is the cheapest to add: once the benches are code, every mode and control bit is a loop.

## What margin cannot fix

![Two distributions with the same 12 GHz mean against a 10 GHz minimum: a 1 GHz sigma fails 2.3% of parts, a 0.5 GHz sigma fails 32 ppm](assets/system-designer-mean-and-spread.webp)

*Figure 17. Centering sets the mean, not the spread: the same 20% margin fails 2.3% of parts at a 1 GHz sigma and 32 ppm at 0.5 GHz.*

- **Wrong models.** On a 7 nm design, silicon was slower than the slow-slow corner for some dies at 0.675 V while the fast-fast target was over-margined; correlating the models to silicon cut design margins by 3.5% [48].
- **Corners** that are not worst cases for your metric [16], and start-up or overload, which steady-state margin never sees.
- **Defects and aging.** An open via is not a sigma.
- **Integration.** Supply and substrate coupling, bias distribution and start-up order exist nowhere before it; co-simulate the behavioral models with the transistor blocks.

Insure what you cannot bound. Trim, calibration and observability turn a parametric miss into a register write: digitally assisted analog cut an amplifier's power 62% with a digital post-processor costing 3.6% of the power and 18% of the area [49], [50]. Every control bit is a new place for a functional bug, so G1f must cover them all.

## Where the LLM sits

![Division of labor between you, the agent, the simulator with its optimizer, and an independent check that sends the verdict to you](assets/system-designer-roles.webp)

*Figure 18. Who does what: the agent writes, the optimizer searches, an independent check decides, and you own the spec and the waivers. After the division of labor in [5].*

In the vibe-tapeout study the agent was very good at porting a block with a reference design and good at producing DRC- and LVS-clean block layouts, but poor at debugging from symptoms, verifying itself and knowing when to stop [5]. The failures that matter are silent, and each was caught only by independent re-verification:

| False pass [5] | Caught by |
|---|---|
| extraction overestimated SNDR at 66.99 dB; R and C combined from separate extractions gave 57.67 dB | a capacitance-only extraction to compare; count the coupling cards |
| LVS passed with open nets | an open-net report and a functional simulation of the extracted block |
| GDS exported without ports | re-read the GDS, list its labels, run LVS from that file |
| a "pass" from a decoder whose nonbinary weights were chosen after seeing the FFT | evaluate through the output path the chip has |
| a bench edited to pass | diff against the stage 1 copy |

The Analog Design Bench agrees: across 15 agent configurations, full-specification pass rates on its 50 tasks ran from 8.0% to 78.0%, and most failed submissions passed legality but failed electrical acceptance [51].

## Tools

| Need | Open options |
|---|---|
| kits | sky130, gf180mcu, IHP SG13G2; FreePDK45 and ASAP7 are predictive, with no open LVS deck |
| simulation | ngspice, Xyce, [ESPice](https://github.com/OmarSiwy/ESPice); Verilog-A through [OpenVAF-Reloaded](https://github.com/OpenVAF/OpenVAF-Reloaded) or [VerA](https://github.com/OmarSiwy/VerA) |
| schematics and benches | xschem, [Schemify](https://github.com/OmarSiwy/Schemify) |
| $g_m/I_D$ tables, one per corner | [GmIDVisualizer](https://github.com/OmarSiwy/GmIDVisualizer), [pygmid](https://github.com/dreoilin/pygmid), [Mosplot](https://github.com/medwatt/gmid) (one table per corner, and it sizes against all of them at once), [Murmann's scripts](https://github.com/bmurmann/Book-on-gm-ID-design) |
| centering and the minimum | a hundred-line script around the simulator; nothing open does worst-case-distance centering yet |
| layout | generator frameworks such as BAG [30], [31]; [Philis](https://github.com/UW-ASIC/Philis) and [GPurify](https://github.com/UW-ASIC/GPurify), both pre-1.0 |
| sign-off | the kit's own decks in [KLayout](https://www.klayout.de), [Magic](http://opencircuitdesign.com/magic/) and [Netgen](http://opencircuitdesign.com/netgen/) |
| chip and fabrication | [OpenROAD](https://github.com/The-OpenROAD-Project/OpenROAD), [LibreLane](https://github.com/librelane/librelane); [Tiny Tapeout](https://tinytapeout.com/) and [wafer.space](https://wafer.space) shuttles |

The claim is narrow. Variation is the part a flow can bound at design time, to a stated confidence: center first, then shrink to the minimum against a yield bound. Functional bugs it bounds with exhaustive mode simulation, cheap once the benches are code. Wrong models it can only insure against, with trim and observability. Silicon test answers the rest.

## References

1. H. Foster, "Part 12: The 2020 Wilson Research Group functional verification study," *Verification Horizons*, Siemens EDA, Feb. 3, 2021. [Online]. Available: https://blogs.sw.siemens.com/verificationhorizons/2021/02/03/part-12-the-2020-wilson-research-group-functional-verification-study/
2. H. Foster, "Part 12: The 2022 Wilson Research Group functional verification study," *Verification Horizons*, Siemens EDA, Jan. 9, 2023. [Online]. Available: https://blogs.sw.siemens.com/verificationhorizons/2023/01/09/part-12-the-2022-wilson-research-group-functional-verification-study/
3. H. Foster, "Why first-silicon success is getting harder for system companies," *Verification Horizons*, Siemens EDA, Sep. 3, 2025. [Online]. Available: https://blogs.sw.siemens.com/verificationhorizons/2025/09/03/why-first-silicon-success-is-getting-harder-for-system-companies/
4. E. Sperling, "First-time silicon success plummets," *Semiconductor Engineering*, Mar. 27, 2025. [Online]. Available: https://semiengineering.com/first-time-silicon-success-plummets/
5. K. Yoshioka, "The era of vibe tapeout: Dark age or golden age for analog circuit design?" arXiv:2610.15240, Oct. 2026. [Online]. Available: https://arxiv.org/abs/2610.15240
6. K. Kundert, "Principles of top-down mixed-signal design," Designer's Guide Consulting, Feb. 2003. [Online]. Available: https://designers-guide.org/design/tdd-principles.pdf
7. G. G. E. Gielen and R. A. Rutenbar, "Computer-aided design of analog and mixed-signal integrated circuits," *Proc. IEEE*, vol. 88, no. 12, pp. 1825-1854, Dec. 2000, doi: [10.1109/5.899053](https://doi.org/10.1109/5.899053).
8. B. Murmann, "ADC performance survey 1997-2026." [Online]. Available: https://github.com/bmurmann/ADC-survey
9. L. T. Clark *et al.*, "ASAP7: A 7-nm finFET predictive process design kit," *Microelectronics J.*, vol. 53, pp. 105-115, Jul. 2016, doi: [10.1016/j.mejo.2016.04.006](https://doi.org/10.1016/j.mejo.2016.04.006).
10. P. G. A. Jespers and B. Murmann, *Systematic Design of Analog CMOS Circuits: Using Pre-Computed Lookup Tables*. Cambridge, U.K.: Cambridge Univ. Press, 2017, doi: [10.1017/9781108125840](https://doi.org/10.1017/9781108125840).
11. F. Silveira, D. Flandre, and P. G. A. Jespers, "A gm/ID based methodology for the design of CMOS analog circuits and its application to the synthesis of a silicon-on-insulator micropower OTA," *IEEE J. Solid-State Circuits*, vol. 31, no. 9, pp. 1314-1319, Sep. 1996, doi: [10.1109/4.535416](https://doi.org/10.1109/4.535416).
12. C. C. Enz, F. Krummenacher, and E. A. Vittoz, "An analytical MOS transistor model valid in all regions of operation and dedicated to low-voltage and low-current applications," *Analog Integr. Circuits Signal Process.*, vol. 8, no. 1, pp. 83-114, Jul. 1995, doi: [10.1007/BF01239381](https://doi.org/10.1007/BF01239381).
13. B. Razavi, *Design of Analog CMOS Integrated Circuits*, 2nd ed. New York, NY, USA: McGraw-Hill Education, 2017.
14. B. Murmann, "Systematic design of analog circuits using pre-computed lookup tables," presented at the IEEE SSCS Toronto Chapter, Feb. 26, 2016. [Online]. Available: https://www.ieeetoronto.ca/wp-content/uploads/2020/06/20160226toronto_sscs.pdf
15. T. Konishi, K. Inazu, J. G. Lee, M. Natsui, S. Masui, and B. Murmann, "Design optimization of high-speed and low-power operational transconductance amplifier using gm/ID lookup table methodology," *IEICE Trans. Electron.*, vol. E94-C, no. 3, pp. 334-345, Mar. 2011, doi: [10.1587/transele.E94.C.334](https://doi.org/10.1587/transele.E94.C.334).
16. C. C. McAndrew, I.-S. Lim, B. Braswell, and D. Garrity, "Corner models: Inaccurate at best, and it only gets worst...," in *Proc. IEEE Custom Integr. Circuits Conf. (CICC)*, 2013, pp. 1-4, doi: [10.1109/CICC.2013.6658428](https://doi.org/10.1109/CICC.2013.6658428).
17. P. G. Drennan, M. L. Kniffin, and D. R. Locascio, "Implications of proximity effects for analog design," in *Proc. IEEE Custom Integr. Circuits Conf. (CICC)*, 2006, pp. 169-176, doi: [10.1109/CICC.2006.320869](https://doi.org/10.1109/CICC.2006.320869).
18. B. Murmann, "Gm/ID-based analog circuit sizing using ngspice and Python," presented at the MOS-AK Workshop, Silicon Valley, 2024. [Online]. Available: https://www.mos-ak.org/silicon_valley_2024/Presentations/T8_Murmann_MOS-AK_2024.pdf
19. B. Murmann, "Practical aspects of script-based analog design using precomputed lookup tables," in *Proc. IEEE Int. Symp. Circuits Syst. (ISCAS)*, 2024, doi: [10.1109/ISCAS58744.2024.10558027](https://doi.org/10.1109/ISCAS58744.2024.10558027).
20. B. Murmann, "CMOS transistor sizing: Gm/ID approach," ISSCC 2026 Circuit Insights, Feb. 14, 2026. [Online]. Available: https://www.youtube.com/watch?v=oNDmJ2a3tWI
21. J. E. Stine *et al.*, "FreePDK: An open-source variation-aware design kit," in *Proc. IEEE Int. Conf. Microelectronic Systems Education (MSE)*, 2007, pp. 173-174, doi: [10.1109/MSE.2007.44](https://doi.org/10.1109/MSE.2007.44).
22. C. Galup-Montoro, M. C. Schneider, and R. M. Coitinho, "Resizing rules for MOS analog-design reuse," *IEEE Des. Test Comput.*, vol. 19, no. 2, pp. 50-58, 2002, doi: [10.1109/54.990442](https://doi.org/10.1109/54.990442).
23. M. Tian, V. Visvanathan, J. Hantgan, and K. Kundert, "Striving for small-signal stability," *IEEE Circuits Devices Mag.*, vol. 17, no. 1, pp. 31-41, Jan. 2001, doi: [10.1109/101.900125](https://doi.org/10.1109/101.900125).
24. H. E. Graeb, *Analog Design Centering and Sizing*. Dordrecht, The Netherlands: Springer, 2007, doi: [10.1007/978-1-4020-6004-5](https://doi.org/10.1007/978-1-4020-6004-5).
25. K. J. Antreich, H. E. Graeb, and C. U. Wieser, "Circuit analysis and optimization driven by worst-case distances," *IEEE Trans. Comput.-Aided Design Integr. Circuits Syst.*, vol. 13, no. 1, pp. 57-71, Jan. 1994, doi: [10.1109/43.273749](https://doi.org/10.1109/43.273749).
26. M. J. M. Pelgrom, A. C. J. Duinmaijer, and A. P. G. Welbers, "Matching properties of MOS transistors," *IEEE J. Solid-State Circuits*, vol. 24, no. 5, pp. 1433-1439, Oct. 1989, doi: [10.1109/JSSC.1989.572629](https://doi.org/10.1109/JSSC.1989.572629).
27. T. McConaghy, K. Breen, J. Dyck, and A. Gupta, *Variation-Aware Design of Custom Integrated Circuits: A Hands-on Field Guide*. New York, NY, USA: Springer, 2013, doi: [10.1007/978-1-4614-2269-3](https://doi.org/10.1007/978-1-4614-2269-3).
28. S. Sun, X. Li, H. Liu, K. Luo, and B. Gu, "Fast statistical analysis of rare circuit failure events via scaled-sigma sampling for high-dimensional variation space," *IEEE Trans. Comput.-Aided Design Integr. Circuits Syst.*, vol. 34, no. 7, pp. 1096-1109, Jul. 2015, doi: [10.1109/TCAD.2015.2404895](https://doi.org/10.1109/TCAD.2015.2404895).
29. C. Chiasson and V. Betz, "COFFE: Fully-automated transistor sizing for FPGAs," in *Proc. Int. Conf. Field-Programmable Technol. (FPT)*, 2013, pp. 34-41, doi: [10.1109/FPT.2013.6718327](https://doi.org/10.1109/FPT.2013.6718327).
30. J. Crossley *et al.*, "BAG: A designer-oriented integrated framework for the development of AMS circuit generators," in *Proc. IEEE/ACM Int. Conf. Comput.-Aided Design (ICCAD)*, 2013, pp. 74-81, doi: [10.1109/ICCAD.2013.6691100](https://doi.org/10.1109/ICCAD.2013.6691100).
31. E. Chang *et al.*, "BAG2: A process-portable framework for generator-based AMS circuit design," in *Proc. IEEE Custom Integr. Circuits Conf. (CICC)*, 2018, pp. 1-8, doi: [10.1109/CICC.2018.8357061](https://doi.org/10.1109/CICC.2018.8357061).
32. K. Kunal *et al.*, "ALIGN: Open-source analog layout automation from the ground up," in *Proc. 56th ACM/IEEE Design Autom. Conf. (DAC)*, 2019, pp. 1-4, doi: [10.1145/3316781.3323471](https://doi.org/10.1145/3316781.3323471).
33. H. Chen *et al.*, "MAGICAL: An open-source fully automated analog IC layout system from netlist to GDSII," *IEEE Des. Test*, vol. 38, no. 2, pp. 19-26, 2021, doi: [10.1109/MDAT.2020.3024153](https://doi.org/10.1109/MDAT.2020.3024153).
34. A. Hastings, *The Art of Analog Layout*, 2nd ed. Upper Saddle River, NJ, USA: Prentice Hall, 2005.
35. R. H. Lopez and A. T. Beck, "Reliability-based design optimization strategies based on FORM: A review," *J. Braz. Soc. Mech. Sci. Eng.*, vol. 34, no. 4, pp. 506-514, 2012, doi: [10.1590/S1678-58782012000400012](https://doi.org/10.1590/S1678-58782012000400012).
36. D. Mueller-Gritschneder and H. Graeb, "Computation of yield-optimized Pareto fronts for analog integrated circuit specifications," in *Proc. Design, Autom. Test Eur. Conf. (DATE)*, 2010, pp. 1088-1093, doi: [10.1109/DATE.2010.5456971](https://doi.org/10.1109/DATE.2010.5456971).
37. P. B. Y. Tan, A. V. Kordesch, and O. Sidek, "How to design for analog yield using Monte Carlo mismatch SPICE models," in *Proc. NSTI Nanotech Workshop on Compact Modeling*, 2005. [Online]. Available: https://briefs.techconnect.org/wp-content/volumes/Nanotech2005WCM/pdf/1031.pdf
38. J. E. Smith and R. L. Winkler, "The optimizer's curse: Skepticism and postdecision surprise in decision analysis," *Manage. Sci.*, vol. 52, no. 3, pp. 311-322, 2006, doi: [10.1287/mnsc.1050.0451](https://doi.org/10.1287/mnsc.1050.0451).
39. W.-K. Mak, D. P. Morton, and R. K. Wood, "Monte Carlo bounding techniques for determining solution quality in stochastic programs," *Oper. Res. Lett.*, vol. 24, no. 1-2, pp. 47-56, 1999, doi: [10.1016/S0167-6377(98)00054-6](https://doi.org/10.1016/S0167-6377%2898%2900054-6).
40. C. J. Clopper and E. S. Pearson, "The use of confidence or fiducial limits illustrated in the case of the binomial," *Biometrika*, vol. 26, no. 4, pp. 404-413, 1934, doi: [10.1093/biomet/26.4.404](https://doi.org/10.1093/biomet/26.4.404).
41. P. G. Drennan and C. C. McAndrew, "Understanding MOSFET mismatch for analog design," *IEEE J. Solid-State Circuits*, vol. 38, no. 3, pp. 450-456, Mar. 2003, doi: [10.1109/JSSC.2002.808305](https://doi.org/10.1109/JSSC.2002.808305).
42. H. Liu, S. Weber, and W. Zhang, "Efficient extraction of K-sigma corners from Monte Carlo simulation," U.S. Patent 9 805 158 B1, Oct. 31, 2017 (assigned to Cadence Design Systems). [Online]. Available: https://patents.google.com/patent/US9805158B1/en
43. J. A. Hanley and A. Lippman-Hand, "If nothing goes wrong, is everything all right? Interpreting zero numerators," *JAMA*, vol. 249, no. 13, pp. 1743-1745, 1983, doi: [10.1001/jama.1983.03330370053031](https://doi.org/10.1001/jama.1983.03330370053031).
44. Y. Pan, Z. He, N. Guo, and Z. Zhang, "Distributionally robust circuit design optimization under variation shifts," arXiv:2308.08111, Aug. 2023. [Online]. Available: https://arxiv.org/abs/2308.08111
45. K. Kundert and H. Chang, "Verification of complex analog integrated circuits," in *Proc. IEEE Custom Integr. Circuits Conf. (CICC)*, 2006, pp. 177-184, doi: [10.1109/CICC.2006.320883](https://doi.org/10.1109/CICC.2006.320883).
46. H. Chang and K. Kundert, "Introduction to analog verification," Designer's Guide Consulting, Oct. 2009. [Online]. Available: https://kenkundert.com/docs/av-intro.pdf
47. A. Pandey, M. Welponer, and G. Kowalczyk, "Power-aware verification in mixed-signal simulation," presented at DVCon Europe, 2014. [Online]. Available: https://dvcon-proceedings.org/wp-content/uploads/power-aware-verification-in-mixed-signal-simulation.pdf
48. Synopsys, "Model to hardware correlation," Silicon Lifecycle Management use-case datasheet. [Online]. Available: https://www.synopsys.com/content/dam/synopsys/solutions/slm/datasheets/slm-mhc-use-case-ds.pdf
49. B. Murmann, "Digitally assisted analog circuits," presented at Hot Chips 17, 2005. [Online]. Available: https://old.hotchips.org/wp-content/uploads/hc_archives/hc17/3_Tue/HC17.S5/HC17.S5T3.pdf
50. B. Murmann, "Digitally assisted analog circuits," *IEEE Micro*, vol. 26, no. 2, pp. 38-47, 2006, doi: [10.1109/MM.2006.33](https://doi.org/10.1109/MM.2006.33).
51. Analog Design Bench Team, "Long-horizon analog design bench: Benchmarking agents on hours-long analog and mixed-signal circuit design tasks," arXiv:2609.33356, Sep. 2026. [Online]. Available: https://arxiv.org/abs/2609.33356
