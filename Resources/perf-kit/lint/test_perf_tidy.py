#!/usr/bin/env python3
"""Self-test for perf_tidy: every rule must fire where a fixture expects it,
and nowhere else.

    python3 lint/test_perf_tidy.py

A fixture line may end in `// expect: rule-a, rule-b` (or `# expect:` in build
files). An `expect` comment that stands alone applies to the next line of code.
Files named good.* (and files in a *good directory) must produce no finding. The table at the bottom
lists the rules each language has to cover, so a rule cannot lose its test.
"""

from __future__ import annotations

import collections
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import perf_tidy  # noqa: E402

EXPECT = re.compile(r"\s*(?://|#)\s*expect:\s*(.*)$")

# Rules every language must demonstrate. Language-specific ones follow.
COMMON = {
    "function-too-long", "line-too-long", "too-many-parameters", "bool-parameters", "recursion",
    "missing-assertion", "large-generic-function", "inline-always-large", "dynamic-dispatch-in-hot-path",
    "linked-list", "nested-growable", "manual-bit-trick", "division-in-hot-loop", "branch-in-hot-loop",
    "atomic-array-unpadded", "lock-in-hot-path", "allocation-in-loop", "allocation-in-hot-path",
    "print-in-loop", "flush-in-loop", "io-call-in-loop", "compound-assertion", "swallowed-error",
    "seqcst-unjustified", "unbounded-loop", "float-reduction-single-chain", "struct-padding",
    "bool-heavy-struct", "missing-size-assert", "arch-sized-field", "benchmark-without-black-box",
    "allow-without-reason",
}
REQUIRED = {
    "rust": COMMON | {
        "boxed-elements", "siphash-in-hot-path", "shared-ownership-in-hot-path", "unbounded-queue",
        "missing-reserve", "unbuffered-file-write", "simd-helper-not-inlined", "simd-tail-unhandled",
    },
    "cpp": COMMON | {
        "boxed-elements", "node-container-in-hot-path", "shared-ownership-in-hot-path",
        "small-type-by-reference", "member-accumulator", "endl", "exception-in-hot-path",
        "intrinsics-without-target", "simd-without-dispatch",
    },
    "zig": COMMON | {
        "fixed-vector-width", "default-prefetch-options", "global-allocator-in-library",
        "member-accumulator", "unbuffered-writer", "float-mode-unjustified", "missing-reserve",
    },
    "build": {"native-cpu-in-build", "fast-math-global", "release-build-not-tuned", "warnings-not-strict"},
}


def expectations(text: str) -> tuple[str, collections.Counter]:
    """Strips the `expect` comments and returns what they asked for."""
    lines = text.split("\n")
    expected: collections.Counter = collections.Counter()
    pending: list[str] = []
    for index, line in enumerate(lines):
        rules: list[str] = []
        if m := EXPECT.search(line):
            rules = [rule.strip() for rule in m.group(1).split(",") if rule.strip()]
            line = lines[index] = line[:m.start()]
        if not line.strip():
            pending += rules  # a comment on its own: wait for the next line with content
            continue
        for rule in pending + rules:
            expected[(index + 1, rule)] += 1
        pending = []
    return "\n".join(lines), expected


def main() -> int:
    fixtures = Path(__file__).parent / "fixtures"
    failures = 0
    covered: dict[str, set[str]] = collections.defaultdict(set)
    files = [path for path in sorted(fixtures.rglob("*")) if path.is_file()]
    for path in files:
        text, expected = expectations(path.read_text(encoding="utf-8"))
        if (path.name.startswith("good") or path.parent.name.endswith("good")) and expected:
            print(f"FAIL {path}: a good fixture must not expect findings")
            failures += 1
        actual = collections.Counter((f.line, f.rule) for f in perf_tidy.lint_text(str(path), text))
        language = perf_tidy.LANGUAGE_BY_SUFFIX.get(path.suffix)
        if path.name in perf_tidy.BUILD_FILE_NAMES:
            language = "build"
        covered[language or "build"] |= {rule for _, rule in expected}
        for (line, rule), count in sorted((expected - actual).items()):
            print(f"FAIL {path}:{line}: expected [{rule}] x{count}, not reported")
            failures += 1
        for (line, rule), count in sorted((actual - expected).items()):
            print(f"FAIL {path}:{line}: unexpected [{rule}] x{count}")
            failures += 1
    for language, rules in REQUIRED.items():
        for rule in sorted(rules - covered[language]):
            print(f"FAIL no {language} fixture exercises [{rule}]")
            failures += 1
    required = set().union(*REQUIRED.values())
    for rule in sorted(required ^ set(perf_tidy.RULES)):
        print(f"FAIL [{rule}] is not both in the rule catalog and in a language's required set")
        failures += 1
    for rule in sorted(perf_tidy.WARNINGS - set(perf_tidy.RULES)):
        print(f"FAIL warning-level [{rule}] is not in the rule catalog")
        failures += 1
    total = sum(len(rules) for rules in REQUIRED.values())
    print(f"{len(files)} fixtures, {total} rule/language pairs required, {failures} failure(s)")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
