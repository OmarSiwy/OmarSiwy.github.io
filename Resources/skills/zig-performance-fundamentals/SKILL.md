---
name: zig-performance-fundamentals
description: Write, review and optimize Zig (0.16 to 0.18) so that it is fast by construction - data-oriented layout with MultiArrayList, branchless and explicit @Vector kernels, instruction-level and thread parallelism, arena and fixed-buffer allocators, buffered writers, assertions and fuzz tests - and wire up a build-time lint step (zig fmt check plus perf_tidy) that fails zig build when a rule is broken. Use for any Zig work where performance matters or is mentioned - hot paths, SIMD, cache misses, allocation, benchmarks, "make this faster", "why is this slow" - and whenever creating a new Zig project or reviewing Zig written by a model.
---

# Zig performance fundamentals

Fast code is mostly decided before the first loop is written: by the layout of the data, by what the
API forces callers to do, and by what the compiler is allowed to assume. This skill makes those
decisions explicit, in the order they matter, and then makes the build enforce them.

Safety comes first, then performance, then convenience. Zig has no lint tool of its own, so the
build step at the end of this skill is the only thing standing between these rules and drift.

## The working order

1. **Find the hot path and state the budget.** Which loop runs most often, over how many elements,
   and how fast must it be? Estimate first (elements x bytes, cache lines touched, system calls).
   Mark the hot code: `// tidy: hot` above a function or `// tidy: hot-file` at the top of a file.
2. **Design the data first** (D1-D5). Decide arrays, field order and sizes before functions.
3. **Design the API in layers** (A1-A5) and the memory plan (M1-M4).
4. **Write the obvious loop**, then give the compiler the facts it cannot prove (C1-C6).
5. **Remove unpredictable branches** (B1-B4), then **vectorize explicitly** (S1-S6), then **add
   accumulators and threads** (P1-P6). In that order.
6. **Add assertions, a differential test and a fuzz test** against the obvious version (K1-K6).
7. **Measure** with the protocol below, in `ReleaseFast`. Keep a change only if the numbers say so.
8. **Run the gates**: `zig build test` (Debug, so safety checks are on), then
   `zig build test -Doptimize=ReleaseSafe`, then `zig build lint`. All must pass.

When reviewing existing code, walk the same list and report each finding as
`file:line [rule] problem -> fix`.

## Version facts that change what you write

- **Zig 0.16 and 0.17 ship with LLVM's loop auto-vectorizer switched off.** A plain loop over a
  slice stays scalar in `ReleaseFast`. On these versions every hot loop that should use SIMD must
  be written with `@Vector` (S1). The 0.18 development builds vectorize again; explicit vectors are
  still correct there and equally fast.
- **The default target is the build machine's CPU.** A binary built without `-Dcpu=` or `-Dtarget=`
  may not run elsewhere. For shipped builds name a baseline: `zig build -Dcpu=x86_64_v3`.
- **I/O and allocation are explicit arguments.** `pub fn main(init: std.process.Init) !void` hands
  you `init.io`, `init.gpa` and `init.arena`; `std.ArrayList(T)` starts as `.empty` and takes the
  allocator on each call; a writer is created with its buffer: `file.writer(io, &buffer)`.
- **The standard sort is slow on short lists of slices** (its small-input path swaps element
  pairs). For lists under about 24 elements on a hot path, use a shifting insertion sort (C6).

## Rules

### Clean code and API

- **A1. Functions fit on a screen**: at most 70 lines, 100 columns, at most 6 parameters, at most one
  `bool` parameter (use an enum or an options struct). No recursion without a stated depth bound.
- **A2. Control flow lives in the parent.** Push `if` up and `for` down. A hot loop is its own
  function taking slices and plain values.
- **A3. Layer the API.** `fn encodeInto(src: []const u8, dst: []u8) void` at the bottom: no
  allocator parameter, so it visibly cannot allocate. `fn encodeAppend(gpa, src, out:
  *std.ArrayList(u8)) !void` above it, and the allocating convenience on top.
- **A4. Library code never reaches for a global allocator** (`std.heap.page_allocator`,
  `c_allocator`, `smp_allocator`). It takes an `Allocator`, and names the parameter for its role:
  `gpa`, `arena`, `scratch`.
- **A5. No indirect calls on a hot path**: no `*const fn`, no `*anyopaque` vtables. Use an
  `enum(u8)` kind with a `switch`, or better a table: `area_factor[@backingInt(s.kind)] * s.width *
  s.height`. Use `comptime` parameters when the variation is known at compile time.

### Data-oriented design

- **D1. Struct of arrays for loops that read some fields of every element**:
  `std.MultiArrayList(Particle)`, then `const columns = list.slice();` and
  `for (columns.items(.x), columns.items(.vx)) |*x, vx| x.* += vx * dt;`.
- **D2. Existence instead of flags.** No `alive: bool` tested in the loop: an element exists exactly
  when it is in the list; remove with `swapRemove`. Three or more `bool` fields mean the objects
  should be split into one list per state.
- **D3. Pin sizes at compile time**: `comptime { assert(@sizeOf(Particle) == 64); }` for every
  struct in a hot file. In `extern struct`, order fields by decreasing alignment (a plain `struct`
  may be reordered by the compiler; an `extern` one may not).
- **D4. Choose integer widths**: `u32` indices instead of `usize` or pointers in stored data.
- **D5. No linked lists and no list of lists.** Flatten into one list with computed indices, or a
  pool with handles.

### Branchless

- **B1. Turn a data-dependent `if` into arithmetic**:
  `out[kept] = value; kept += @intFromBool(value < limit);`.
- **B2. Put the select off the dependency chain**: `sum += if (value < limit) value else 0;`
  instead of `if (value < limit) sum += value;`.
- **B3. Use the builtin**: `@popCount`, `@ctz`, `@clz`, `std.math.ceilPowerOfTwo`, `std.math.rotl`,
  `std.math.clamp`. One wrapping compare for a range: `x -% low < high - low`. Comptime-built
  tables for byte classification. `@branchHint(.unpredictable)` for a known coin flip.
- **B4. Keep predictable branches**, mark the rare side `@branchHint(.cold)` or `.unlikely`, and say
  so in a comment (`// rare: ...`) when the branch is inside a hot loop.

### SIMD with @Vector

```zig
pub const lanes = std.simd.suggestVectorLength(f32) orelse 4; // 4 SSE, 8 AVX2, 16 AVX-512
pub const Vec = @Vector(lanes, f32);

pub fn sumBelow(values: []const f32, limit: f32) f32 {
    const limit_v: Vec = @splat(limit);
    const zero: Vec = @splat(0);
    var sum = zero;
    var i: usize = 0;
    while (i + lanes <= values.len) : (i += lanes) {
        const v: Vec = values[i..][0..lanes].*;
        sum += @select(f32, v < limit_v, v, zero); // compare -> bool vector -> select
    }
    var total = @reduce(.Add, sum); // one horizontal sum, outside the loop
    for (values[i..]) |value| total += if (value < limit) value else 0; // tail
    return total;
}
```

- **S1. Structure**: main loop over whole vectors, decisions as `@select`, a handled tail, one
  `@reduce` after the loop.
- **S2. Take the width from the target**: `std.simd.suggestVectorLength(T) orelse N`. Never a
  literal `@Vector(8, f32)` in library code.
- **S3. Always handle the tail**, and test every length from 0 to a few vector widths.
- **S4. Many comparisons, one branch**: `if (std.simd.firstTrue(v == needle_v)) |lane| return i +
  lane;`.
- **S5. Ask for fused multiply-add explicitly**: `@mulAdd(f32, x, k, y)`. Zig never fuses `x * k +
  y` by itself. Do not put a `@mulAdd` on a loop-carried accumulator: it doubles the chain latency.
- **S6. `@setFloatMode(.optimized)` changes results.** Use it per function, with a comment saying
  why that is acceptable. Spell out `@prefetch` options: `.{ .rw = .read, .locality = 3, .cache =
  .data }`.

### Parallelism

- **P1. Break dependency chains**: four vector accumulators in a hot reduction
  (`var sums: [4]Vec = @splat(zero);` filled with `inline for (&sums, 0..) |*sum, chain|`), combined
  pairwise at the end.
- **P2. Do not hand-unroll scalar code hoping for speed.** Either write the vectors (S1) or leave
  the loop plain; check the assembly.
- **P3. Threads share nothing while they work.** Claim blocks with one
  `cursor.fetchAdd(block, .monotonic)` on a `std.atomic.Value(usize)`, keep the result in a local,
  store once at the end. Join every spawned thread, also on the error path.
- **P4. Pad shared slots**: `value: std.atomic.Value(u64) align(std.atomic.cache_line) = .init(0)`.
  Never an array of bare atomics written by several threads.
- **P5. Orderings**: `.monotonic` for counters, `.release`/`.acquire` for hand-offs, `.seq_cst` only
  with a comment saying why.
- **P6. No mutex on a hot path. Bound every queue.**

### Allocation and I/O

- **M1. Allocate by lifetime.** Temporaries of one request go into a `std.heap.ArenaAllocator`
  reset with `.retain_capacity`, or a `std.heap.FixedBufferAllocator` over a reused buffer, reset
  once per request. No allocation inside a hot function; none in a loop without a reason.
- **M2. Reserve, then use the `AssumeCapacity` calls**: `try list.ensureTotalCapacity(gpa, n);` and
  `list.appendAssumeCapacity(x);`. The loop then has no error path and no allocator call.
- **M3. Handles, not pointers**: `struct { index: u32, generation: u32 }`; the pool bumps the
  generation on free and lookup returns `null` for a stale handle. Use the pointer immediately;
  never store it.
- **M4. Batch system calls.** Never `file.writer(io, &.{})` (every write becomes a system call):
  give the writer a real buffer, 64 KiB for bulk output, and `try out.flush();` once at the end. No
  `std.debug.print`, `flush`, `openFile` or `stat` inside a loop.

### Working with the compiler

- **C1. Accumulate into a local, store once.** `var total = stats.total; for (values) |v| total +=
  v; stats.total = total;`. A field reached through a pointer may alias the slice being read.
- **C2. State no-overlap and lengths**: `noalias dst: []f32`, and `assert(a.len == dst.len);`
  before a multi-slice `for (dst, a, b) |*d, x, y|`.
- **C3. Thin generic shell, non-generic body.** `pub fn checksum(comptime T: type, items: []const T)
  u32 { return adler32(std.mem.sliceAsBytes(items)); }`. Bodies taking `anytype` or `comptime T`
  are compiled once per type; keep them under 25 lines.
- **C4. No `inline fn` over 20 lines**, and keep failure paths cold (`@branchHint(.cold)`).
- **C5. Build modes**: measure and ship `ReleaseFast` (or `ReleaseSafe` when the checks are worth
  more than the speed), size builds with `-Doptimize=ReleaseSmall` and `.strip = true`. Always
  strip before comparing sizes: debug information is most of an unstripped binary.
- **C6. For short lists on a hot path, sort by shifting**:

```zig
fn sortShort(words: [][]const u8) void {
    if (words.len < 2) return;
    for (1..words.len) |i| {
        const word = words[i];
        var hole = i;
        while (hole > 0 and std.mem.lessThan(u8, word, words[hole - 1])) : (hole -= 1) {
            words[hole] = words[hole - 1];
        }
        words[hole] = word;
    }
}
```

### Correctness

- **K1. Assert arguments, results and invariants** with `std.debug.assert`. Any function over 15
  lines has at least one assertion; one condition per assertion (`assert(a); assert(b);`, never
  `assert(a and b)`). Assert type sizes and constant relationships in `comptime` blocks.
- **K2. Every fast version has an obvious version and a differential test** over random inputs of
  every length from 0 to a few vector widths. Run tests in Debug: overflow, bounds and unreachable
  checks are on, and they find the empty-input bugs.
- **K3. Fuzz the differential check**:

```zig
test "fuzz: fast matches obvious" {
    try std.testing.fuzz({}, fuzzOne, .{});
}

fn fuzzOne(_: void, smith: *std.testing.Smith) !void {
    var bytes: [256]u8 = undefined;
    const len = smith.valueRangeAtMost(u16, 0, bytes.len);
    smith.bytes(bytes[0..len]);
    try checkAgainstObvious(std.testing.allocator, bytes[0..len]);
}
```

- **K4. No swallowed errors**: no `catch {}`, no `catch unreachable` outside tests. Return the
  error with `try`.
- **K5. Every loop has a bound**: a `while (true)` carries a comment saying what ends it.
- **K6. Every exception has a reason**: `// tidy: allow(rule) reason` (or `allow-fn`,
  `allow-file`). An allow without a reason is itself a finding.

## Measurement protocol

Never claim a speedup you did not measure, and never trust a number you cannot explain.

```zig
pub fn bench(io: std.Io, elements: usize, runs: u32, comptime work: anytype, args: anytype) f64 {
    var best = std.math.inf(f64);
    for (0..runs) |_| {
        const start = std.Io.Timestamp.now(io, .awake);
        const result = @call(.auto, work, args);
        std.mem.doNotOptimizeAway(result);
        const elapsed = start.durationTo(std.Io.Timestamp.now(io, .awake));
        best = @min(best, @as(f64, @floatFromInt(elapsed.nanoseconds)));
    }
    return best / @as(f64, @floatFromInt(elements)); // ns per element, fastest run
}

pub fn hide(value: anytype) @TypeOf(value) { // after this, the value could be anything
    var copy = value;
    std.mem.doNotOptimizeAway(&copy);
    return copy;
}
// bench(io, in.len, 50, kernel, .{ hide(in), hide(@as(u32, 50)), hide(out) })
```

- Hide **every** argument, output buffers included, and use the result.
- Build with `-Doptimize=ReleaseFast -Dcpu=<baseline>` and report the minimum of many runs, as
  nanoseconds per element, before and after.
- Use realistic sizes and data: in-cache and out-of-cache behave differently; so do sorted and
  random inputs.
- If a result is surprising, read the assembly before explaining it: `zig build-obj -OReleaseFast
  -femit-asm=out.s -fno-emit-bin file.zig` on a file that `export`s a wrapper around the kernel.
  Find the inner loop and check for `ymm` or `zmm` registers: on 0.16 and 0.17 a plain loop has
  none.
- When the standard library is the suspect, profile by instruction count (`valgrind
  --tool=callgrind`) before rewriting anything.

## Build-time enforcement

Set this up once per project; afterwards a broken rule fails `zig build`.

If the repository has `lint/zig/perf_lint.zig` and `lint/perf_tidy.py`, copy `perf_lint.zig` next
to `build.zig` and add:

```zig
const perf_lint = @import("perf_lint.zig");

pub fn build(b: *std.Build) void {
    // ... modules, executables, test_step ...
    const lint = perf_lint.addTo(b, .{ .paths = &.{ "src", "build.zig" } });
    b.getInstallStep().dependOn(lint); // no binaries without a clean lint
    test_step.dependOn(lint); // and no tests
}
```

Otherwise write the step directly:

```zig
const lint = b.step("lint", "Check formatting and the performance rules");
const format = b.addFmt(.{ .paths = &.{ b.path("src"), b.path("build.zig") }, .check = true });
lint.dependOn(&format.step);
const tidy = b.addSystemCommand(&.{ "python3", "lint/perf_tidy.py", "src", "build.zig" });
tidy.has_side_effects = true; // run on every build
lint.dependOn(&tidy.step);
b.getInstallStep().dependOn(lint);
```

Add compile-time layout checks next to the types they protect (the kit's `layout.zig` has
`assertSize`, `assertNoPadding` and `assertCacheAligned`):

```zig
comptime {
    assert(@sizeOf(Particle) == 64);
    assert(@alignOf(PaddedCounter) >= std.atomic.cache_line);
}
```

If `perf_tidy.py` is not available, keep the `zig fmt --check` step and apply the rules by review
using the list above; the rule names the linter reports (`allocation-in-hot-path`,
`branch-in-hot-loop`, `struct-padding`, `missing-assertion`, `compound-assertion`,
`member-accumulator`, `fixed-vector-width`, `unbuffered-writer`, `global-allocator-in-library`,
`atomic-array-unpadded`, `print-in-loop`, ...) map one to one onto the rules in this skill.

## Before reporting done

- [ ] Hot code is marked, and its data layout was decided before its functions.
- [ ] On Zig 0.16 and 0.17, every hot loop that should be SIMD is written with `@Vector`.
- [ ] Every fast path has an obvious twin, a differential test and a fuzz test; `zig build test`
      passes in Debug and in ReleaseSafe.
- [ ] Before and after numbers exist, measured in ReleaseFast with hidden inputs, as ns per element.
- [ ] `zig build lint` is clean, and every `tidy: allow` and every `.seq_cst` carries its reason.
- [ ] The report states what was measured, on what data, on which Zig version, and what could not
      be verified.
