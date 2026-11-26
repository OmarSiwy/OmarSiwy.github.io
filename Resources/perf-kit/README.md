# Software Fundamentals for the LLM Era: the kit

Companion to the article of the same name (`article.md`). Everything the article measures, quotes
or claims to enforce is in here and can be re-run.

```
article.md            the article, with Rust | C++ | Zig code side by side
article/              its prose; tools/build_article.py inserts the code from examples/
examples/rust         one module per topic, tests, benchmark, checksum CLI
examples/cpp          the same in C++20 (header per topic)
examples/zig          the same in Zig (0.17.1 and 0.18-dev tested)
examples/bench-all.sh builds every toolchain for x86-64-v3 and prints CSV; summarize.py tabulates
lint/perf_tidy.py     the cross-language linter (Python 3.9+, no dependencies)
lint/test_perf_tidy.py, lint/fixtures/   its self-test
lint/rust             lints.toml, clippy.toml, rustfmt.toml, build.rs, layout.rs
lint/cpp              .clang-tidy, PerfLint.cmake, layout.hpp
lint/zig              perf_lint.zig, layout.zig
../skills/            one skill per language (rust/cpp/zig-performance-fundamentals)
tools/                looptext.py, asmstat.py (assembly), build_article.py
results/              raw.csv and best.csv from the run quoted in the article
verify.sh             runs every check, including "a broken rule must fail the build"
```

## Quick start

```sh
./verify.sh                                   # everything; about 80 seconds
python3 lint/perf_tidy.py --list-rules        # the 56 rules
python3 lint/perf_tidy.py path/to/your/src    # lint your own code
python3 tools/build_article.py > article.md   # rebuild the article from the sources

cd examples && ZIG="zig zig-0.18" ./bench-all.sh > raw.csv && python3 summarize.py raw.csv
```

Requirements: Python 3, Rust 1.88 or newer with clippy, CMake and Ninja, GCC or Clang with
clang-tidy, and Zig 0.17 for the Zig examples (their I/O and build APIs are the 0.16+ ones).

## Adopting the gates in your own project

**Rust.** Copy the `[lints.*]` tables from `lint/rust/lints.toml` into `Cargo.toml`, copy
`clippy.toml` and `rustfmt.toml` next to it, and copy `lint/rust/build.rs` to the crate root
(set `PERF_TIDY=/path/to/perf_tidy.py`, or `PERF_TIDY=off` to skip). Then
`cargo clippy --all-targets -- -D warnings`.

**C++.** Copy `lint/cpp/.clang-tidy` to the project root and add to `CMakeLists.txt`:

```cmake
include(path/to/lint/cpp/PerfLint.cmake)
perf_lint(my_target)             # warnings as errors + clang-tidy + perf_tidy
perf_sanitize(my_tests address)  # or: undefined, thread (separate build directory)
```

**Zig.** Copy `lint/zig/perf_lint.zig` next to `build.zig` and add:

```zig
const lint = @import("perf_lint.zig").addTo(b, .{
    .paths = &.{ "src", "build.zig" },
    .script = "path/to/perf_tidy.py",
});
b.getInstallStep().dependOn(lint);
```

## Marking code for the linter

```
// tidy: hot-file                  every function in this file is a hot path
// tidy: hot                       the next function is a hot path
// tidy: allow(rule) reason        silence `rule` on this line or the next
// tidy: allow-fn(rule) reason     silence `rule` in the next function or type
// tidy: allow-file(rule) reason   silence `rule` in the whole file
```

The strict rules (no allocation, no lock, no dynamic dispatch, no unexplained branch in a loop)
apply only to code marked hot. A reason is mandatory on every allow.

## Limits

`perf_tidy.py` reads text, not types. It is a tripwire for the common mistakes, tested by fixtures
on both sides, and it can still miss a violation or flag correct code; that is what the allows are
for. The numbers in the article come from one two-core cloud VM. Re-run `bench-all.sh` on your own
hardware before quoting them.
