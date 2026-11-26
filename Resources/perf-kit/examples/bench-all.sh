#!/usr/bin/env bash
# Builds every benchmark for the same instruction set (x86-64-v3: AVX2 + FMA)
# and prints CSV rows from three interleaved rounds. Feed the output to
# summarize.py, which keeps the fastest value per kernel and toolchain.
#
#   ./bench-all.sh > raw.csv && python3 summarize.py raw.csv
#
# ZIG may name several compilers, e.g. ZIG="zig zig-0.18" to compare versions.
set -euo pipefail
cd "$(dirname "$0")"
out="${BENCH_BUILD_DIR:-/tmp/fundamentals-bench}"
rounds="${ROUNDS:-3}"
mkdir -p "$out"
runs=()

for zig in ${ZIG:-zig}; do
    version="$("$zig" version | cut -d. -f1,2 | tr . _)"
    (cd zig && "$zig" build -Doptimize=ReleaseFast -Dcpu=x86_64_v3 -p "$out/zig_$version" --cache-dir "$out/zig_cache_$version" >&2)
    runs+=("zig_$version:$out/zig_$version/bin/bench")
done

# --no-default-features drops macerator's AVX-512 backend, so its run-time
# dispatch stops at AVX2 like everything else in this comparison.
(cd rust && RUSTFLAGS="-C target-cpu=x86-64-v3" cargo build --release --no-default-features --target-dir "$out/rust" >&2)
runs+=("rust:$out/rust/release/bench")

for compiler in g++ clang++; do
    label="cpp_$([ "$compiler" = g++ ] && echo gcc || echo clang)"
    cmake -S cpp -B "$out/$label" -G Ninja -DCMAKE_CXX_COMPILER="$compiler" -DCMAKE_CXX_FLAGS=-march=x86-64-v3 >&2
    cmake --build "$out/$label" --target bench >&2
    runs+=("$label:$out/$label/bench")
done

for _ in $(seq "$rounds"); do
    for run in "${runs[@]}"; do
        "${run#*:}" | sed -E "s/^[a-z]+,/${run%%:*},/"
    done
done
