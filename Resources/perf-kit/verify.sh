#!/usr/bin/env bash
# Runs every check in the kit: the linter's self-test, the three example
# projects with their build-time gates, and a proof that each gate really
# stops a build when a rule is broken.
#
#   ./verify.sh            # needs python3, cargo, cmake + ninja, g++/clang++, zig
#   ZIG=zig-0.18 ./verify.sh
set -euo pipefail
cd "$(dirname "$0")"
root="$PWD"
zig="${ZIG:-zig}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

step() { printf '\n== %s\n' "$1"; }

step "linter self-test"
python3 lint/test_perf_tidy.py
python3 lint/perf_tidy.py examples

step "rust: format, clippy, build-time lint, tests"
(cd examples/rust && cargo fmt --check && cargo clippy --release --all-targets --quiet -- -D warnings \
    && cargo test --release --quiet 2>&1 | grep -E "^test result" | head -1)

step "c++: warnings as errors, clang-tidy, perf_tidy, tests (g++ and clang++)"
for compiler in g++ clang++; do
    cmake -S examples/cpp -B "$work/cpp-$compiler" -G Ninja -DCMAKE_CXX_COMPILER="$compiler" >/dev/null
    cmake --build "$work/cpp-$compiler" >/dev/null
    printf '%s: ' "$compiler" && "$work/cpp-$compiler/tests"
done
for compiler in g++ clang++; do
    "$compiler" -std=c++20 -Wall -Wextra -Werror -fsyntax-only lint/cpp/layout_test.cpp
done

step "zig: format check, perf_tidy, tests"
(cd examples/zig && "$zig" build test --cache-dir "$work/zig-cache" && echo "zig: all tests passed")

step "gates: a broken rule must fail each build"
expect_failure() { # name, command...
    local name="$1"
    shift
    if "$@" >"$work/gate.log" 2>&1; then
        echo "FAIL: $name built although a rule was broken" && exit 1
    fi
    grep -q "compound-assertion" "$work/gate.log" || { cat "$work/gate.log"; echo "FAIL: $name failed for another reason"; exit 1; }
    echo "ok: $name refused to build"
}
cp -r examples lint "$work/"
printf '\npub fn broken(a: usize, b: usize) {\n    assert!(a > 0 && b > 0);\n}\n' >>"$work/examples/rust/src/t04_branchless.rs"
expect_failure rust cargo build --quiet --manifest-path "$work/examples/rust/Cargo.toml" --target-dir "$work/rust-target"
printf '\ninline void broken(int a, int b) { assert(a > 0 && b > 0); }\n' >>"$work/examples/cpp/t04_branchless.hpp"
cmake -S "$work/examples/cpp" -B "$work/cpp-gate" -G Ninja -DPERF_LINT_TIDY=OFF >/dev/null
expect_failure c++ cmake --build "$work/cpp-gate"
printf '\npub fn broken(a: usize, b: usize) void {\n    assert(a > 0 and b > 0);\n}\n' >>"$work/examples/zig/src/t04_branchless.zig"
(cd "$work/examples/zig" && expect_failure zig "$zig" build --cache-dir "$work/zig-gate-cache")

printf '\nAll checks passed.\n'
