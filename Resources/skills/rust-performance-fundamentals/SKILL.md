---
name: rust-performance-fundamentals
description: Write, review and optimize Rust so that it is fast by construction - data-oriented layout, branchless and SIMD kernels with macerator, instruction-level and thread parallelism, arenas, batched I/O, assertions - and wire up build-time lint gates (clippy policy plus perf_tidy) that fail the build when a rule is broken. Use for any Rust work where performance matters or is mentioned - hot paths, SIMD, cache misses, allocation, benchmarks, "make this faster", "why is this slow" - and whenever creating a new Rust crate or reviewing Rust written by a model.
---

# Rust performance fundamentals

Fast code is mostly decided before the first loop is written: by the layout of the data, by what the
API forces callers to do, and by what the compiler is allowed to assume. This skill makes those
decisions explicit, in the order they matter, and then makes the build enforce them.

Safety comes first, then performance, then convenience. Never trade a correctness check for speed
without a proof written next to the code.

## The working order

Follow this order for every task. Skipping ahead is how plausible-looking slow code gets written.

1. **Find the hot path and state the budget.** Which loop runs most often, over how many elements,
   and how fast must it be? Do a back-of-envelope estimate (elements x bytes, cache lines touched,
   system calls). Mark the hot code: `// tidy: hot` above a function or `// tidy: hot-file` at the
   top of a file.
2. **Design the data first** (rules D1-D6). Decide arrays, field order and sizes before functions.
3. **Design the API in layers** (rules A1-A5) and the memory plan (M1-M4). Bottom layer:
   caller-owned buffers, no allocation.
4. **Write the obvious loop**, then give the compiler the facts it cannot prove (rules C1-C6).
5. **Remove unpredictable branches** (B1-B4), then **vectorize** (S1-S6), then **add accumulators and
   threads** (P1-P6). In that order: each step assumes the previous one.
6. **Add assertions and a differential test** against the obvious version (K1-K6).
7. **Measure** with the protocol below. Keep a change only if the measurement says so.
8. **Run the gates**: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`,
   `python3 lint/perf_tidy.py src Cargo.toml`, `cargo test`. All must pass before you report done.

When reviewing existing code, walk the same list top to bottom and report each finding as
`file:line [rule] problem -> fix`.

## Rules

### Clean code and API

- **A1. Functions fit on a screen**: at most 70 lines, 100 columns, at most 6 parameters, at most one
  `bool` parameter (use an enum or an options struct). No recursion without a stated depth bound.
- **A2. Control flow lives in the parent.** Push `if` up and `for` down: leaf functions are
  straight-line work on plain values. A hot loop is its own function with primitive arguments.
- **A3. Layer the API.** `fn encode_into(src: &[u8], dst: &mut [u8])` at the bottom (no allocation,
  no I/O), `fn encode_append(src, out: &mut Vec<u8>)` above it, `fn encode(src) -> String` on top.
  Every layer is written in terms of the one below. Hot callers use the bottom.
- **A4. Take `&[T]` and `&str`, never `&Vec<T>` or `&String`.** Pass values of 16 bytes or less by
  value. A function that allocates takes the arena or the output buffer as a parameter.
- **A5. No dynamic dispatch on a hot path.** `&dyn Trait` and `Box<dyn Trait>` hide the data and
  block inlining. Use an enum with a `#[repr(u8)]` kind and a `match`, or better a table indexed by
  kind: `AREA_FACTOR[shape.kind as usize] * shape.width * shape.height`.

### Data-oriented design

- **D1. Struct of arrays for loops that read some fields of every element.** One `Vec` per hot
  field; cold fields in a separate `Vec<Info>`. Array of structs only when a loop reads every field.
- **D2. Existence instead of flags.** No `alive: bool` checked in the loop: an element exists
  exactly when it is in the array. Remove with `swap_remove`. Three or more `bool` fields in a
  struct means the objects should be split into one array per state.
- **D3. Order fields by decreasing alignment** in `#[repr(C)]` structs, and pin sizes at compile
  time: `const _: () = assert!(size_of::<Particle>() == 64);`. Every struct in a hot file gets one.
- **D4. Choose integer widths.** `u32` indices instead of `usize` or pointers in stored data.
- **D5. No pointer-per-element containers**: no `LinkedList`, `Vec<Box<T>>`, `Vec<Vec<T>>`,
  `Vec<Rc<T>>`. Flatten into one `Vec` with computed indices, or a pool with handles.
- **D6. No default `HashMap` on a hot path** (SipHash is slow by design). Index a `Vec`, sort and
  binary-search, or choose a fast hasher deliberately.

### Branchless

- **B1. Turn a data-dependent `if` into arithmetic.** `out[kept] = value; kept += usize::from(value
  < limit);` instead of `if value < limit { out[kept] = value; kept += 1; }`.
- **B2. Put the select off the dependency chain.** Write `sum += if c { v } else { 0.0 };`, not
  `if c { sum += v; }`: the second form puts a blend on the loop-carried chain.
- **B3. Use the named operation.** `count_ones`, `trailing_zeros`, `next_power_of_two`,
  `rotate_left`, `clamp`, `core::hint::select_unpredictable(c, a, b)`. One unsigned compare for a
  range: `x.wrapping_sub(low) < high - low`. Tables for byte classification.
- **B4. Keep predictable branches.** Error checks and rare cases stay branches; say so in a comment
  (`// Rare: ...`, `// Predictable: ...`) when they are inside a hot loop.

### SIMD with macerator

```rust
use macerator::{Scalar, Simd, Vector, vload_partial, with_simd}; // macerator 0.6

#[with_simd] // generates `sum_below(values, limit)`: detects the CPU, runs the best backend
pub fn sum_below<S: Simd>(values: &[f32], limit: f32) -> f32 {
    let lanes = f32::lanes::<S>();
    let limit = limit.splat::<S>();
    let zero = 0.0f32.splat::<S>();
    let mut sum = zero;
    let mut chunks = values.chunks_exact(lanes);
    for chunk in &mut chunks {
        let v = Vector::<S, f32>::load(chunk);
        sum += v.lt(limit).select(v, zero); // compare -> mask -> select
    }
    let tail = chunks.remainder();
    // SAFETY: reads exactly `tail.len()` elements, all inside `tail`.
    let v = unsafe { vload_partial::<S, f32>(tail.as_ptr(), tail.len()) };
    sum += v.lt(limit).select(v, zero);
    sum.reduce_add() // horizontal sum once, outside the loop
}
```

- **S1. Structure**: main loop over whole vectors, decisions as masks, a handled tail, one reduction
  after the loop.
- **S2. Every helper generic over `S: Simd` is `#[inline(always)]`.** Otherwise it is compiled
  without the backend's CPU features and silently runs slow code.
- **S3. Always handle the tail**: `chunks.remainder()` with `vload_partial`, or a scalar loop.
- **S4. Dispatch at run time, never `-C target-cpu=native` in shipped builds.** Name a baseline
  (`x86-64-v3`) if you need one. macerator's default features include AVX-512; disable the `avx512`
  feature to cap dispatch at AVX2.
- **S5. Many comparisons, one branch**: `if v.eq(needle).any() { break; }`, then finish scalar.
- **S6. `mul_add` only when the target has FMA.** Without it, `mul_add` is a libm call. Never put a
  fused multiply-add on a loop-carried accumulator: it doubles the chain latency.

### Parallelism

- **P1. Break dependency chains.** A hot float reduction uses several accumulators (four vector
  accumulators is the usual sweet spot), combined pairwise at the end.
- **P2. Do not hand-unroll a loop the compiler already vectorizes.** Check the assembly first.
- **P3. Threads share nothing while they work.** Claim blocks with one `AtomicUsize::fetch_add`,
  keep the running result in a local, publish once at the end. Use `std::thread::scope`.
- **P4. Pad shared slots**: `#[repr(align(64))] struct PaddedCounter(AtomicU64);`. Never a
  `Vec<AtomicU64>` written by several threads.
- **P5. Orderings**: `Relaxed` for counters, `Release`/`Acquire` for hand-offs, `SeqCst` only with a
  comment saying why. Prefer `fetch_add` to a compare-exchange loop.
- **P6. No `Mutex`, `Rc` or `Arc` on a hot path; no unbounded `mpsc::channel`** (use
  `sync_channel(capacity)`).

### Allocation and I/O

- **M1. Allocate by lifetime.** Temporaries of one request or frame go into one arena
  (`bumpalo::Bump`), reset once per request. No allocation inside a hot function; none in a loop
  without a reason.
- **M2. Reserve before a counted loop**: `Vec::with_capacity(n)` or `reserve(n)`.
- **M3. Handles, not pointers**: index plus generation (`struct Handle { index: u32, generation:
  u32 }`); the pool bumps the generation on free and `get` returns `None` for a stale handle.
- **M4. Batch system calls.** Wrap every `File` in `BufWriter::with_capacity(64 * 1024, file)` and
  call `flush()` explicitly, checking its result. No `println!`, `flush`, `File::open` or `fs::`
  call inside a loop.

### Working with the compiler

- **C1. Prove lengths once, then iterate.** `assert!(a.len() == dst.len());` before the loop and
  `for ((d, &x), &y) in dst.iter_mut().zip(a).zip(b)` instead of indexing.
- **C2. A bounds check that survives in a hot loop** is removed with `get_unchecked` only when a
  preceding assertion proves it, with a `// SAFETY:` comment stating the proof.
- **C3. Thin generic shell, non-generic body.** `pub fn checksum<B: AsRef<[u8]>>(data: B) -> u32 {
  adler32(data.as_ref()) }`. Generic bodies over 25 lines are compiled once per type.
- **C4. Cold paths out of line**: `#[cold] #[inline(never)] fn fail(...) -> !`. No
  `#[inline(always)]` on functions over 20 lines (SIMD kernels excepted, with a reason).
- **C5. Build profile**: `opt-level = 3`, `lto = "fat"`, `codegen-units = 1`. A size profile adds
  `opt-level = "z"`, `panic = "abort"`, `strip = true`. No fast-math-style global switches.
- **C6. Write the obvious arithmetic.** `x / 8`, `x * 10`, `iter().sum()`: the compiler knows the
  tricks. Use unsigned types for sizes and divisors.

### Correctness

- **K1. Assert arguments, results and invariants.** Any function over 15 lines has at least one
  assertion. One condition per `assert!` so a failure names its cause.
- **K2. Every fast version has an obvious version and a differential test** that runs both on
  random inputs of every length from 0 to a few vector widths, and compares exactly.
- **K3. Fuzz the differential check** (`cargo fuzz`, the target calls the same function as the test).
- **K4. No swallowed errors**: no `let _ = fallible();`, no `.ok();`. `unwrap` is denied; use `?` or
  `expect("why this cannot fail")`.
- **K5. Every loop has a bound.** A `loop {}` carries a comment saying what ends it.
- **K6. Every `unsafe` block has a `// SAFETY:` comment, and every lint exception has a reason**:
  `#[allow(clippy::x, reason = "...")]` or `// tidy: allow(rule) reason`.

## Measurement protocol

Never claim a speedup you did not measure, and never trust a number you cannot explain.

```rust
pub fn bench<R>(elements: usize, runs: u32, mut work: impl FnMut() -> R) -> f64 {
    let mut best = f64::INFINITY;
    for _ in 0..runs {
        let start = std::time::Instant::now();
        std::hint::black_box(work());
        best = best.min(start.elapsed().as_nanos() as f64);
    }
    best / elements as f64 // ns per element, fastest run
}
// bench(n, 30, || kernel(black_box(&input), black_box(limit), black_box(&mut out[..])))
```

- Hide **every** argument with `black_box`, output buffers included, and use the result.
- Report the minimum of many runs, as nanoseconds per element, before and after.
- Use realistic sizes and data: in-cache and out-of-cache behave differently; so do sorted and
  random inputs.
- If a result is surprising, read the assembly before explaining it:
  `cargo rustc --release -- --emit asm` (call the kernel from a small binary: small functions are
  inlined across crates and do not appear in the library's own output). Find the inner loop, find
  the loop-carried register, and look at what is on that chain.
- Identical machine code can differ by 50% with array placement (4 KiB aliasing between a store and
  a load). Place benchmark arrays at different page offsets.

## Build-time enforcement

Set this up once per crate; afterwards a broken rule fails `cargo build`.

1. **Lint policy in `Cargo.toml`.** If the repository has `lint/rust/lints.toml`, copy its
   `[lints.rust]` and `[lints.clippy]` tables. Otherwise add at least:

```toml
[lints.rust]
unsafe_op_in_unsafe_fn = "deny"
unused_must_use = "deny"

[lints.clippy]
perf = { level = "deny", priority = -1 }
correctness = { level = "deny", priority = -1 }
suspicious = { level = "deny", priority = -1 }
too_many_lines = "deny"
too_many_arguments = "deny"
fn_params_excessive_bools = "deny"
struct_excessive_bools = "deny"
trivially_copy_pass_by_ref = "deny"
large_types_passed_by_value = "deny"
ptr_arg = "deny"
linkedlist = "deny"
vec_box = "deny"
large_enum_variant = "deny"
mutex_atomic = "deny"
bool_to_int_with_if = "deny"
redundant_clone = "deny"
needless_collect = "deny"
format_push_string = "deny"
needless_range_loop = "deny"
manual_memcpy = "deny"
unwrap_used = "deny"
undocumented_unsafe_blocks = "deny"
let_underscore_must_use = "deny"
allow_attributes_without_reason = "deny"
inline_always = "warn"
print_stdout = "warn"
# suboptimal_flops stays off: it suggests mul_add, a libm call without +fma.
```

2. **`clippy.toml`** next to it: `too-many-lines-threshold = 70`,
   `too-many-arguments-threshold = 6`, `max-fn-params-bools = 1`, `max-struct-bools = 2`,
   `trivial-copy-size-limit = 16`, `enum-variant-size-threshold = 64`, and
   `disallowed-methods = [{ path = "std::sync::mpsc::channel", reason = "unbounded queue" }]`.
   **`rustfmt.toml`**: `max_width = 100`.
3. **`build.rs`** that runs the cross-language linter and forwards its findings, if
   `lint/perf_tidy.py` exists in the repository (copy `lint/rust/build.rs`). Its core:

```rust
let output = std::process::Command::new("python3")
    .arg(script).args(["--format", "cargo"]).arg("src").arg("Cargo.toml").output();
if let Ok(output) = output {
    print!("{}", String::from_utf8_lossy(&output.stdout)); // cargo::error=... fails the build
}
```

4. **CI**: `cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test`.

If `perf_tidy.py` is not available, apply its rules by review using the list above; the rule names
it reports (`allocation-in-hot-path`, `branch-in-hot-loop`, `struct-padding`, `missing-assertion`,
`compound-assertion`, `simd-tail-unhandled`, `simd-helper-not-inlined`, `atomic-array-unpadded`,
`unbuffered-file-write`, `print-in-loop`, ...) map one to one onto the rules in this skill.

## Before reporting done

- [ ] Hot code is marked, and its data layout was decided before its functions.
- [ ] Every fast path has an obvious twin and a differential test; tests pass.
- [ ] Before and after numbers exist, measured with hidden inputs, as ns per element.
- [ ] `cargo fmt --check`, clippy with `-D warnings`, perf_tidy and tests are all clean.
- [ ] Every `unsafe`, every `allow` and every `SeqCst` carries its reason.
- [ ] The report states what was measured, on what data, and what could not be verified.
