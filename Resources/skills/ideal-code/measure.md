# Measuring and going faster

For when speed is the task, or before claiming a speedup. The five passes in SKILL.md come first: they fix most slow code without a profiler, and they leave less to measure.

## 1. Find where the time goes

State the target as a number: how many elements, in how long. Then profile the real workload with `perf record`, or your platform's profiler. Speeding up a part that takes 10% of the time can save at most 10%.

Done when you can name the function that takes the most time and the share it takes.

## 2. Match the symptom

| What the profile shows | Cause | Go to |
|---|---|---|
| Time in the allocator | allocation inside a loop | pass 2 |
| Time in the kernel | a system call per item | pass 2 |
| Many cache misses, few instructions per cycle | layout, or jumps through memory | pass 1, then the memory table in pass 4 |
| Many branch misses | a branch nobody can predict | pass 3 |
| Few misses of either kind, one element at a time in the assembly | a loop the compiler could not vectorize | pass 4 |
| Slower with more threads | threads writing the same cache line, or waiting on a lock | Threads, below |
| None of these | the algorithm does too much work | do less: a better algorithm, or a result kept from last time |

## 3. Read the assembly for two CPUs

The compiler has the last word on every form. Build the hot function for the CPU baseline you ship and for one unlike it, such as `aarch64`, and find the inner loop in each.

```sh
zig build-obj -OReleaseFast -target aarch64-linux -mcpu=generic -fno-emit-bin -femit-asm=out.s file.zig
cargo rustc --release -- --emit asm -C codegen-units=1
clang++ -O3 -march=x86-64-v3 -S -masm=intel file.cpp -o out.s
```

- Vectorized: arithmetic on whole registers (`ymm`, `zmm`, `v0.4s`), with names ending in `ps`, `pd` or a lane size. On x86, `xmm` with a name ending in `ss` or `sd` is one element at a time.
- Without a branch: `cmov`, `set`, `csel` or `cset` where the condition was, and one jump at the bottom of the loop.
- Total kept in a register: no store to the total inside the loop.

Done when both listings show the form you meant, or you can say what blocks it.

## 4. Time it

- Compare against the plain version on the same input, built the way you ship.
- Hide every input from the optimizer and use every result: `std.mem.doNotOptimizeAway`, `std::hint::black_box`, or an empty `asm volatile`. A result near zero means the work was removed.
- Use real sizes: one that fits the cache and one that does not. Use real data: a branch that looks free on sorted or repeated input can cost ten times more on shuffled input.
- Repeat and keep the fastest run. Other programs only ever add time. Report time or cycles per element.

Keep the change when the gain is clear on both sizes. When the plain version wins, keep the plain version and report the number.

## Threads

- Give each thread its own range of the input and its own local total, and combine the totals once at the end.
- Hand out work in blocks from one atomic counter, so a slow thread takes fewer.
- Counters use relaxed ordering. Handing data to another thread uses release on the write and acquire on the read. Anything stronger carries a comment saying why.
- Every queue has a capacity.

## When the block form is not enough

Some work needs each element to look at its neighbours, or to be rearranged by its value: UTF-8, JSON, compression, searching for many patterns at once. In order:

1. Use a library that already does it: simdjson, simdutf, `memchr`, or the platform's BLAS for matrices.
2. Find independent streams, and run one per lane.
3. Write intrinsics for one CPU in one function. The plain version stays beside it, as the fallback on other CPUs and as the answer key in its test.

## Reporting

Give the before and after numbers, the input size and data, the CPU, the compiler and its flags, and anything you could not check.
