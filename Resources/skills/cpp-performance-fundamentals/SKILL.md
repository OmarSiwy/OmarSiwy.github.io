---
name: cpp-performance-fundamentals
description: Write, review and optimize C++ (C++20) so that it is fast by construction - data-oriented layout, branchless and SIMD kernels with intrinsics and run-time dispatch, instruction-level and thread parallelism, pmr arenas, batched I/O, release-mode checks - and wire up build-time gates (warnings as errors, a clang-tidy policy, perf_tidy via CMake) that fail the build when a rule is broken. Use for any C++ work where performance matters or is mentioned - hot paths, SIMD, cache misses, allocation, virtual calls, benchmarks, "make this faster", "why is this slow" - and whenever creating a new C++ target or reviewing C++ written by a model.
---

# C++ performance fundamentals

Fast code is mostly decided before the first loop is written: by the layout of the data, by what the
API forces callers to do, and by what the compiler is allowed to assume. This skill makes those
decisions explicit, in the order they matter, and then makes the build enforce them.

Safety comes first, then performance, then convenience. C++ will not stop you from writing undefined
behavior, so the checks in this skill are not optional.

## The working order

1. **Find the hot path and state the budget.** Which loop runs most often, over how many elements,
   and how fast must it be? Estimate first (elements x bytes, cache lines touched, system calls).
   Mark the hot code: `// tidy: hot` above a function or `// tidy: hot-file` at the top of a file.
2. **Design the data first** (D1-D6). Decide arrays, field order and sizes before classes.
3. **Design the API in layers** (A1-A5) and the memory plan (M1-M4).
4. **Write the obvious loop**, then give the compiler the facts it cannot prove (C1-C7).
5. **Remove unpredictable branches** (B1-B4), then **vectorize** (S1-S6), then **add accumulators and
   threads** (P1-P6). In that order.
6. **Add checks and a differential test** against the obvious version (K1-K6).
7. **Measure** with the protocol below. Keep a change only if the measurement says so.
8. **Run the gates**: a full build with `PerfLint.cmake` (warnings as errors, clang-tidy,
   perf_tidy), the tests, and the tests again under the address and thread sanitizers.

When reviewing existing code, walk the same list and report each finding as
`file:line [rule] problem -> fix`.

## Rules

### Clean code and API

- **A1. Functions fit on a screen**: at most 70 lines, 100 columns, at most 6 parameters (six
  integer arguments travel in registers), at most one `bool` parameter. No recursion without a
  stated depth bound.
- **A2. Control flow lives in the parent.** Push `if` up and `for` down. A hot loop is its own
  function taking spans and plain values, not a member function reading through `this`.
- **A3. Layer the API.** `void encode_into(std::span<const std::uint8_t> src, std::span<char> dst)`
  at the bottom (no allocation, no I/O), an append-to-caller's-buffer layer above it, the
  convenient `std::string encode(...)` on top. Each layer is written in terms of the one below.
- **A4. Pass `std::span` and `std::string_view` by value; pass anything up to 16 bytes by value**,
  never `const float&` or `const int&` (a reference may alias and forces a load). Mark results
  `[[nodiscard]]`.
- **A5. No dynamic dispatch on a hot path**: no `virtual`, `std::function` or `dynamic_cast`. Use an
  `enum class Kind : std::uint8_t` with dense values and a `switch`, or better a table:
  `area_factor[static_cast<std::size_t>(s.kind)] * s.width * s.height`. Use templates when the
  variation is known at compile time.

### Data-oriented design

- **D1. Struct of arrays for loops that read some fields of every element.** One `std::vector` per
  hot field, cold fields in a separate vector. In the kernel, copy `data()` and `size()` into
  locals first.
- **D2. Existence instead of flags.** No `bool alive` tested in the loop: an element exists exactly
  when it is in the array; remove by moving the last element into the hole. Three or more `bool`
  members mean the objects should be split into one array per state.
- **D3. Declare members by decreasing alignment and pin the size**:
  `static_assert(sizeof(Particle) == 64);`. Every struct in a hot file gets one. Use `alignas(64)`
  for anything two threads write.
- **D4. Choose integer widths**: `std::uint32_t` indices instead of `std::size_t` or pointers in
  stored data.
- **D5. No node-based or pointer-per-element containers**: no `std::list`, `std::map`, `std::set`,
  `std::unordered_map` on a hot path, no `std::vector<std::unique_ptr<T>>`, no
  `std::vector<std::vector<T>>`. Use flat vectors, sorted vectors and index handles.
- **D6. Prefer small elements in anything you sort or move**: `std::string_view` (16 bytes) into
  arena memory instead of `std::string` (32 bytes with a small-string branch on every move).

### Branchless

- **B1. Turn a data-dependent `if` into arithmetic**:
  `out[kept] = value; kept += static_cast<std::size_t>(value < limit);`.
- **B2. Put the select off the dependency chain**: `sum += value < limit ? value : 0.0f;` instead
  of `if (value < limit) sum += value;`.
- **B3. Use the named operation**: `std::popcount`, `std::countr_zero`, `std::bit_ceil`,
  `std::rotl`, `std::clamp`. One unsigned compare for a range: `x - low < high - low`. Tables for
  byte classification. `__builtin_unpredictable(c) ? a : b` (Clang) for a known coin flip.
- **B4. Keep predictable branches**, mark the rare side `[[unlikely]]`, and say so in a comment
  (`// rare: ...`) when the branch is inside a hot loop.

### SIMD with intrinsics

```cpp
[[gnu::target("avx2")]] inline float sum_below_avx2(std::span<const float> values, float limit) {
    const __m256 limit_v = _mm256_set1_ps(limit);
    __m256 sum = _mm256_setzero_ps();
    std::size_t i = 0;
    for (; i + 8 <= values.size(); i += 8) {
        const __m256 v = _mm256_loadu_ps(values.data() + i);
        const __m256 mask = _mm256_cmp_ps(v, limit_v, _CMP_LT_OQ); // compare -> mask
        sum = _mm256_add_ps(sum, _mm256_and_ps(mask, v));          // mask -> keep or zero
    }
    float total = horizontal_sum(sum); // once, outside the loop
    for (; i < values.size(); ++i) total += values[i] < limit ? values[i] : 0.0f; // tail
    return total;
}

inline float sum_below(std::span<const float> values, float limit) {
    static const bool has_avx2 = __builtin_cpu_supports("avx2");
    return has_avx2 ? sum_below_avx2(values, limit) : sum_below_scalar(values, limit);
}
```

- **S1. Structure**: main loop over whole vectors, decisions as masks, a handled tail, one reduction
  after the loop.
- **S2. Every function that uses AVX intrinsics carries `[[gnu::target("...")]]`**, and the file
  dispatches with `__builtin_cpu_supports`. Never build a shipped binary with `-march=native`; name
  a baseline such as `-march=x86-64-v3`.
- **S3. Always handle the tail**, and test every length from 0 to a few vector widths.
- **S4. Many comparisons, one branch**: `_mm256_movemask_ps` plus `std::countr_zero` to locate a hit.
- **S5. Check that auto-vectorization helps before relying on it.** GCC vectorizes strided
  array-of-struct loops into something slower than scalar code; fix the layout (D1), not the flags.
- **S6. No `-ffast-math` for the whole build.** If a float reduction must reorder, do it explicitly
  with several accumulators.

### Parallelism

- **P1. Break dependency chains**: four vector accumulators in a hot float reduction, combined
  pairwise at the end. Compute a product in its own statement before adding it to an accumulator:
  `const float area = f * w * h; total += area;`. In one expression Clang fuses it into a
  multiply-add on the chain, which doubles the chain's latency.
- **P2. Do not hand-unroll a loop the compiler already vectorizes.** Check the assembly first.
- **P3. Threads share nothing while they work.** Claim blocks with one
  `cursor.fetch_add(block, std::memory_order_relaxed)`, keep the result in a local, store once at
  the end. Use `std::jthread`.
- **P4. Pad shared slots**: `struct alignas(64) PaddedCounter { std::atomic<std::uint64_t> value; };`.
  Never a `std::vector<std::atomic<T>>` written by several threads.
- **P5. Orderings**: `relaxed` for counters, `release`/`acquire` for hand-offs,
  `memory_order_seq_cst` only with a comment saying why.
- **P6. No `std::mutex` and no `std::shared_ptr` on a hot path.** Bound every queue.

### Allocation and I/O

- **M1. Allocate by lifetime.** Temporaries of one request go into a
  `std::pmr::monotonic_buffer_resource` over a stack or reused buffer, released once per request.
  No `new`, `make_unique`, `std::string` or `std::vector` construction inside a hot function.
- **M2. `reserve` before a counted `push_back` loop.**
- **M3. Handles, not pointers**: index plus generation; the pool bumps the generation on free and
  lookup rejects a stale handle.
- **M4. Batch system calls.** Never `std::endl` (it flushes); write `'\n'` and flush once, checking
  the stream afterwards. No `std::cout`, `fflush`, `fopen` or `fstream` construction inside a loop.
  For bulk numeric output, `std::to_chars` into your own 64 KiB buffer is several times faster than
  `operator<<`.

### Working with the compiler

- **C1. Accumulate into a local, store once.** `std::uint64_t sum = total; for (...) sum += v;
  total = sum;`. A member reached through `this` may alias the data being read, and GCC then
  reloads and stores it on every iteration.
- **C2. State no-overlap**: `float* __restrict dst`, and small parameters by value.
- **C3. Thin template shell, non-template body** defined once in a `.cpp` file. Template bodies over
  25 lines are compiled once per type.
- **C4. Cold paths out of line**: `[[noreturn, gnu::cold, gnu::noinline]] void fail(...);`. No
  forced inlining of functions over 20 lines.
- **C5. Build**: `-O3`, link-time optimization (`CMAKE_INTERPROCEDURAL_OPTIMIZATION_RELEASE`), a
  named `-march` baseline. Size builds: `-Os -ffunction-sections -fdata-sections
  -Wl,--gc-sections -s`.
- **C6. Write the obvious arithmetic** and use range-`for` and standard algorithms: the compiler
  knows the shift, `lea` and magic-multiply tricks. Use unsigned types for sizes and divisors.
- **C7. Never form a pointer outside its array**, not even for a prefetch: do the arithmetic on
  `std::uintptr_t`.

### Correctness

- **K1. Checks that stay on in release.** `assert` vanishes with `NDEBUG`, which is where optimized
  code runs. Use a `CHECK(condition)` macro whose failure function is `[[noreturn, gnu::cold,
  gnu::noinline]]`. Any function over 15 lines has at least one check; one condition per check.
- **K2. Every fast version has an obvious version and a differential test** over random inputs of
  every length from 0 to a few vector widths.
- **K3. Fuzz the differential check**: `extern "C" int LLVMFuzzerTestOneInput(const std::uint8_t*
  data, std::size_t size)` built with `-fsanitize=fuzzer,address,undefined`.
- **K4. Run the tests under sanitizers**: `-fsanitize=address,undefined -fno-sanitize-recover=all`
  and, in a separate build, `-fsanitize=thread`.
- **K5. No swallowed errors**: no empty `catch (...) {}`, no ignored return values (`fclose`,
  `fwrite`, `std::from_chars`). No `throw` or `try` on a hot path.
- **K6. Every loop has a bound**: a `for (;;)` carries a comment saying what ends it. Every
  `// NOLINT(check)` and every `// tidy: allow(rule)` carries its reason.

## Measurement protocol

Never claim a speedup you did not measure, and never trust a number you cannot explain.

```cpp
template <typename T>
inline void do_not_optimize(const T& value) { asm volatile("" : : "r,m"(value) : "memory"); }

/// Hides a value from constant propagation: the compiler must assume the
/// empty asm statement may have changed it.
template <typename T>
inline T opaque(T value) {
    if constexpr (std::is_scalar_v<T>) {
        asm volatile("" : "+r"(value) : : "memory");
    } else {
        asm volatile("" : "+m"(value) : : "memory");
    }
    return value;
}
// time: best of N runs of  do_not_optimize(kernel(opaque(in), opaque(limit), opaque(out)));
```

- Hide **every** argument, output buffers included, and use the result. With link-time
  optimization, also call the kernel through an `opaque` function pointer, or the optimizer
  specializes it for the benchmark.
- Report the minimum of many runs, as nanoseconds per element, before and after.
- Use realistic sizes and data: in-cache and out-of-cache behave differently; so do sorted and
  random inputs.
- If a result is surprising, read the assembly before explaining it (`-S -masm=intel`, or Compiler
  Explorer). Find the inner loop, find the loop-carried register, look at what is on that chain,
  and check that a "vectorized" loop is short.
- Identical machine code can differ by 50% with array placement (4 KiB aliasing between a store and
  a load). Place benchmark arrays at different page offsets.

## Build-time enforcement

Set this up once per project; afterwards a broken rule fails the build.

1. **If the repository has `lint/cpp/PerfLint.cmake`**, use it:

```cmake
include(lint/cpp/PerfLint.cmake)   # warnings as errors, clang-tidy, perf_tidy, LTO
add_library(core STATIC core.cpp)
perf_lint(core)
add_executable(tests tests.cpp)
perf_lint(tests)
perf_sanitize(tests address)       # separate build directory; or: undefined, thread
```

2. **Otherwise set up the three layers by hand.** Warning flags on every target:
   `-Wall -Wextra -Wpedantic -Werror -Wconversion -Wsign-conversion -Wdouble-promotion
   -Wfloat-conversion -Wshadow -Wcast-align -Wold-style-cast -Wnon-virtual-dtor
   -Woverloaded-virtual -Wimplicit-fallthrough -Wswitch-enum -Wformat=2 -Wundef -Wvla`.
   Then clang-tidy on every translation unit (`set(CMAKE_CXX_CLANG_TIDY clang-tidy)`) with this
   `.clang-tidy`:

```yaml
Checks: >
  -*, performance-*, bugprone-*, -bugprone-easily-swappable-parameters,
  clang-analyzer-core.*, clang-analyzer-cplusplus.*, clang-analyzer-optin.performance.Padding,
  concurrency-mt-unsafe, cert-err33-c, misc-no-recursion, misc-unused-parameters,
  modernize-use-nodiscard, modernize-use-emplace, cppcoreguidelines-init-variables,
  cppcoreguidelines-pro-type-member-init, cppcoreguidelines-narrowing-conversions,
  readability-function-size, readability-function-cognitive-complexity
WarningsAsErrors: '*'
HeaderFilterRegex: '.*'
CheckOptions:
  readability-function-size.LineThreshold: 70
  readability-function-size.ParameterThreshold: 6
  readability-function-size.NestingThreshold: 4
  readability-function-cognitive-complexity.Threshold: 20
  clang-analyzer-optin.performance.Padding:AllowedPad: 7
```

3. **Format**: a `.clang-format` with `ColumnLimit: 100`, checked in CI.
4. **The cross-language linter**, if `lint/perf_tidy.py` exists: `python3 lint/perf_tidy.py src`
   as a `PRE_BUILD` custom command on each target (PerfLint.cmake does this).

If `perf_tidy.py` is not available, apply its rules by review using the list above; the rule names
it reports (`allocation-in-hot-path`, `branch-in-hot-loop`, `struct-padding`, `missing-assertion`,
`compound-assertion`, `member-accumulator`, `small-type-by-reference`, `intrinsics-without-target`,
`simd-without-dispatch`, `atomic-array-unpadded`, `endl`, `print-in-loop`, ...) map one to one onto
the rules in this skill.

## Before reporting done

- [ ] Hot code is marked, and its data layout was decided before its classes.
- [ ] Every fast path has an obvious twin and a differential test; tests pass, also under the
      address and thread sanitizers.
- [ ] Before and after numbers exist, measured with hidden inputs, as ns per element.
- [ ] The build is clean with warnings as errors, clang-tidy and perf_tidy, under GCC and Clang.
- [ ] Every `NOLINT`, every `tidy: allow` and every `seq_cst` carries its reason.
- [ ] The report states what was measured, on what data, and what could not be verified.
