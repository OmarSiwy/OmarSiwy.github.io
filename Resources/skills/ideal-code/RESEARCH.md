# Evidence behind the triggers

For whoever changes a rule. An agent writing code has no need of this file.

**Measured** means user-mode cycles from the CPU's own counter on a Ryzen 9 3950X (Zen 2) that was busy with other builds, keeping the fastest of many runs. It is one CPU. SKILL.md therefore states no cycle count as a rule: each cutoff is either checked against a range of CPUs below, or has a wide margin. **Compiled** means the assembly was read for each target, with nothing timed there.

## One source, every CPU

The modules in zig.md, rust.md and cpp.md (`sum`, `first_above`, `scale`), compiled for each target. The entry is the register the inner loop uses.

| Target | Clang 21 | GCC 16 | rustc 1.99 | Zig 0.16 |
|---|---|---|---|---|
| x86-64 (2003) | 128-bit | 128-bit | 128-bit | 128-bit |
| x86-64-v3 (AVX2) | 256-bit | 256-bit | 256-bit | 256-bit |
| Zen 5 (AVX-512) | 512-bit | 512-bit | 512-bit | 512-bit |
| Cortex-A76 (NEON) | 128-bit | not tested | not tested | 128-bit |
| RISC-V with V | vector | not tested | not tested | vector |

The plain float sum stayed one element at a time on x86 and Arm in every compiler. So did the plain search. The plain integer count vectorized everywhere except Zig 0.16.

`keep_below` compiled to a flag-to-integer instruction with no data-dependent jump on every target checked.

## Branch or select

Cycles per element, branch / select, by how often the condition is true and what the skipped side costs. Best of three cores.

| True | store only | about 2 cycles | 3 | 5 to 7 | 17 | 34 |
|---|---|---|---|---|---|---|
| 0% | 1.0 / 1.5 | 2.0 / 2.2 | 2.0 / 3.3 | 1.0 / 5.9 | 3.2 / 13.8 | 1.0 / 36.7 |
| 10% | 3.5 / 1.5 | 4.7 / 2.2 | 4.7 / 3.3 | 4.1 / 5.9 | 5.0 / 13.8 | 5.9 / 34.9 |
| 50% | 13.5 / 1.8 | 14.4 / 2.2 | 14.6 / 3.3 | 15.0 / 5.9 | 16.7 / 13.7 | 25.5 / 35.0 |
| 100% | 1.3 / 1.5 | 3.8 / 2.8 | 4.6 / 4.2 | 8.2 / 8.1 | 13.4 / 17.5 | 40.1 / 35.1 |

How each policy does against the best choice in every cell (78 cells, second set of runs):

| Policy | Average | Worst |
|---|---|---|
| always select | 1.58x | 36.7x |
| always branch | 1.36x | 7.5x |
| select between 25% and 75% (needs a profile) | 1.15x | 2.8x |
| **the rule in SKILL.md: rare side branches, otherwise select if the side costs at most 5** (needs only the source) | **1.05x** | 2.5x |
| full cost model (needs a profile) | 1.03x | 1.6x |

The averages depend on the grid of cells. "Rare" was scored as true at most 2% of the time.

**When the select does not survive.** Binary search with 16 queries in step, cycles per query. Table of 4,096 entries, x86-64-v3:

| | plain one-at-a-time | select, no hint | select with hint |
|---|---|---|---|
| Clang 21 | 245 | 276 to 280 | 42 |
| Zig 0.16 | 286 | 290 to 313 | 65 to 67 |
| rustc 1.99 | 245 | 276 to 294 | 59 |
| GCC 16 | 245 | 44 | not needed |

On the LLVM compilers a ternary, a multiply by the condition and a bit mask all came out as a branch. In Zig the hint works when the `if` produces a value, and is ignored on an `if` statement; the older `branchless` skill said it never works. The gap shrinks on large tables, where memory dominates: 20 million entries took 1,838 cycles plain, 777 without the hint and 490 with it on Clang.

**The limit of five operations.** For wrong-guess penalties of 8, 12, 16, 20 and 27 cycles and every mix of rates, a limit of 5 to 6 operations gives the lowest average loss. It is not tuned to one CPU. Published penalties: 11 to 18 cycles on Zen 2 to Zen 5 (AMD guides, section 2.8), 15 to 25 in Agner Fog's C++ manual (7.12). Zen 2 measured about 27 here, including the time to refill.

Sources: Intel Optimization Manual 3.4.1.1, Rule 2 (use a conditional move for unpredictable branches, "do not do this for predictable branches"). LLVM `SimplifyCFG` turns an `if` into a select when the extra work costs at most 4 units, the same order as the limit here. LLVM `X86CmovConversion` turns some selects back into branches, which is why measure.md says to read the assembly.

## The block form

Cycles per call to total `f32` values in `f64`. The block versions keep 16 running totals and add them up in order at the end.

| Elements | plain | Zig | C++ | Rust |
|---|---|---|---|---|
| 4 | 12 | 26 | 26 | 29 |
| 16 | 47 | 50 | 52 | 51 |
| 32 | 95 | 55 | 57 | 55 |
| 64 | 191 | 66 | 68 | 66 |
| 1,024 | 3,071 | 358 | 368 | 361 |
| 65,536 | 196,607 | 19,948 | 19,951 | 19,947 |

- **Why `f64` totals.** The mean of 5 million values of 88.5 came out as 93.5700 from a plain `f32` loop, 88.3034 from a block of `f32` totals, and 88.5000 from `f64` totals. `f32` totals in a block are about twice as fast again, and wrong. The first version of this skill had that bug; a blind trial found it, which is why SKILL.md asks for a test over millions of values.
- **Why 128 bytes.** Over 16 KB of `f64`, blocks of 64 / 128 / 256 bytes took 947 / 813 / 1,164 cycles on baseline x86-64 and 787 / 433 / 359 on AVX2. 256 bytes runs out of registers on older CPUs.
- **Why a fixed count.** Baseline and AVX2 builds gave bit-identical sums. A sum the compiler was allowed to reorder gave different last bits on the two.
- **Adding up the totals in order** beat a halving fold, 481 against 1,827 cycles at 4,096 `f32`, because the halving loop forced the totals out to memory.
- **GCC 16** vectorizes the same source at every width but makes a less tidy loop: 2,254 cycles at 4,096 elements against 1,283 from Clang, and 12,273 for the plain loop.
- **Unrolling.** The useful number of separate totals is the latency of the operation times how many can start per cycle (Intel manual, 15.15.1): 6 to 10 on recent x86. No language offers a way to ask for it at compile time. Google's Highway library fixes it at 4 for the same reason.
- **Float minimum and maximum.** Clang left a plain C maximum one element at a time on x86-64, AVX2 and Cortex-A76, and used full registers for the block form on all three. rustc vectorized both.
- **Search with no match**, 65,536 elements: plain 105,901 cycles, block about 9,000.
- **Keep half of random input**, 65,536 elements: branch 1,013,531 cycles, always-store 131,090. Rust takes 166,817 because of its bounds check.

## Prefetch

Cycles per access for `table[index[i]]` with random indexes, by table size and work per element. "Ahead 16" prefetches 16 elements early. Two cores.

| Table | Work per element | none | ahead 16 |
|---|---|---|---|
| 256 KB | none (adding only) | 2.0 to 2.3 | 3.0 |
| 256 KB | about 20 cycles | 21 | 21 |
| 4 MB | about 20 cycles | 22 to 42 | 21 to 26 |
| 256 MB | none | 35 to 37 | 29 to 44 |
| 256 MB | about 20 cycles | 167 to 193 | 45 to 56 |
| 256 MB | about 80 cycles | 385 to 394 | 91 to 93 |
| 256 MB | about 320 cycles | 812 to 815 | 323 to 356 |

- **One prefetch per row.** Rows in a 384 MB table, cycles per row with none / one / one per 64 bytes: 128-byte rows 150 to 174 / 64 to 77 / 85 to 101; 192-byte rows 250 to 303 / 104 to 122 / 130 to 162; 512-byte rows 625 to 728 / 419 to 488 / 305 to 333. Two blind trials measured the same thing on their own code.
- With no work, the CPU already overlaps the misses by itself, so a prefetch adds nothing. With work, it cannot see far enough ahead.
- On a table that turns out to be small, the cost is one cycle or less per access. That makes the trigger safe when the size is unknown.
- Two lookups in a row, 256 MB each: 329 to 427 without, 77 to 129 with both prefetched.
- Binary search in 256 MB, cycles per query: one at a time 3,711 to 3,752; 16 in step 1,258 to 1,368; 16 in step with prefetch 1,058 to 1,126. Below 4 MB, stepping gains nothing.
- Steady steps from 8 to 32,768 bytes: no reliable gain, and up to 26% slower. Walking 128 MB in order took 3.5 cycles per element, against about 40 at a 4 KB step, which is why loop order comes first in that table.
- Intel manual ch. 9 and its coding checklist: prefer the hardware for long regular patterns; prefetch "only when data access patterns are irregular and prefetch distance can be pre-determined". Agner Fog's C++ manual reports no gain in the examples tested there and says regular patterns need none.
- The form compiles to `prefetcht0` on x86-64, `prfm` on AArch64, and `prefetch.r` on RISC-V with Zicbop. Rust's portable `std::hint::prefetch_read` is still unstable in 1.99, so rust.md wraps the x86 intrinsic and does nothing elsewhere.

## Data

Cycles per flag for a full count, and per access at a random index, as bytes / bits. Best of three cores.

| Flags | count all | read one | set one | set one, atomic bit |
|---|---|---|---|---|
| 4 thousand | 0.106 / 0.018 | 1.4 / 1.8 | 1.9 / 1.8 | 17 |
| 2 million | 0.105 / 0.017 | 3.6 / 2.2 | 4.0 / 3.0 | 18 |
| 16 million | 0.267 / 0.014 | 22.4 / 4.8 | 33.2 / 5.7 | 19 |

- Bits win or tie for one writer. With several writers each bit needs an atomic update, about 10 times a byte store. C++ `[intro.memory]` makes neighbouring bits one memory location.
- Howard Hinnant, *On vector\<bool\>*: whole-set operations on bits run up to 75 times faster than on bytes when done a word at a time, and slower than bytes when done one bit at a time. Hence "processed a word at a time".
- **Narrow types are for storage.** Agner Fog's C++ manual 7.2: default size for simple variables, smallest size in large arrays. Intel Rules 33 and 34: use 32-bit registers for arithmetic. On AArch64, 8-bit and 16-bit arithmetic needs an extra masking instruction.

## Variables

- An 8-byte total updated through a field or an exported global took 1.22 cycles per element, against 1.00 for a local, in a loop the compiler could not vectorize. Where it can, the gap is larger: 0.299 against 0.081 ns with GCC (`perf-kit/results/best.csv`).
- A C++ function-local `static` with a run-time initializer tests a guard on every call (Itanium C++ ABI 3.3.3). Constant tables have none.
- TigerBeetle's TIGER_STYLE gives the same local-copy rule: loops as functions with primitive arguments, so the compiler need not prove a field can stay in a register.

## Contents lists

Sources disagree. PEP 257 recommends a list of a module's functions at the top. Ousterhout says to document each thing once, because copies go stale. PostgreSQL shows the risk: `heapam.c` lists 9 routines and defines at least 37. This skill keeps the list, and `check_style.py` fails when an entry is missing, no longer exists, or shows an old signature.

Google puts a function's contract at the declaration, and the Linux kernel puts it at the definition. In Zig and Rust those are the same place. For C and C++ this skill follows Google.

## What changed from the earlier skills

| Earlier rule | Now | Reason |
|---|---|---|
| Draft: write everything without a condition when possible | select only when the side is cheap and not rare | the worst policy of the five measured |
| `branchless`: keep the branch outside 25 to 75% | the source decides | with cheap sides, select already wins at 5 to 10% |
| Every skill's example: `f32` input totalled in `f32` | totalled in `f64` | wrong by 0.2% to 6% after 5 million additions |
| Draft: narrowest type for every variable | for stored data; locals use the natural width | Intel, Agner Fog, AArch64 |
| Draft: a bit is the default | bits for arrays of flags with one writer | atomic cost |
| Vector width taken from the target | a fixed 128-byte block | same speed, same result on every CPU |
| macerator in one Rust skill, `fearless_simd` in another | neither | the block form vectorizes on stable Rust by itself |
| SIMD from "a few hundred elements" | from 32 | break-even measured between 16 and 32 |

## Not checked

- Timings on any CPU but the 3950X. Arm and RISC-V were compiled and read, never run.
- Rust on Arm (no standard library for it was installed), MSVC, and Zig versions other than 0.16.0. The statements about Zig 0.17 and 0.18, and about `@setFloatMode`, come from the earlier `zig` and `simd-loops` skills.
- The limits of 16 map entries and four helper inputs. They come from the earlier skills.

## Trials

Fresh agents were given only this skill. The first reviewed a Zig file with planted problems, and found all of them while leaving alone the four constructs that should stay plain: a 7-element sum, a smoothing recurrence, a branch around `exp` and `log`, and a fixed 16-step inner loop. The second wrote a C++ module from a neutral specification. Their complaints about wording led to most of the detail in SKILL.md's longer rows. A third reviewed and fixed a Rust file, found every planted problem, and left alone the checksum and the 5-term filter. Its question about `select_unpredictable` led to the table above.
