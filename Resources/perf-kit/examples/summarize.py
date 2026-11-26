#!/usr/bin/env python3
"""Merge bench CSV lines (language,topic,variant,unit,value) from several runs.

Keeps the fastest value per cell and prints one row per kernel with one column
per toolchain, plus the largest max/min spreads as a noise check.

    ./bench-all.sh > raw.csv && python3 summarize.py raw.csv
"""

import collections
import csv
import sys


def main() -> None:
    best: dict[tuple[str, ...], float] = collections.defaultdict(lambda: float("inf"))
    worst: dict[tuple[str, ...], float] = collections.defaultdict(float)
    languages: list[str] = []
    rows: list[tuple[str, str, str]] = []
    with open(sys.argv[1], newline="") as handle:
        for language, topic, variant, unit, value in csv.reader(handle):
            key = (topic, variant, unit, language)
            best[key] = min(best[key], float(value))
            worst[key] = max(worst[key], float(value))
            if language not in languages:
                languages.append(language)
            if (topic, variant, unit) not in rows:
                rows.append((topic, variant, unit))

    rows.sort(key=lambda row: row[0])  # stable: keeps each binary's own order within a topic
    print(",".join(["topic", "variant", "unit", *languages]))
    for row in rows:
        cells = [f"{best[(*row, lang)]:.3f}" if (*row, lang) in best else "" for lang in languages]
        print(",".join([*row, *cells]))

    spreads = sorted(((worst[key] / best[key], key) for key in best if best[key] > 0), reverse=True)
    for ratio, key in spreads[:5]:
        print(f"# spread x{ratio:.2f} {'/'.join(key)}", file=sys.stderr)


if __name__ == "__main__":
    main()
