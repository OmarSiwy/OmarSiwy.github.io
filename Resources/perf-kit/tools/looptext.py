#!/usr/bin/env python3
"""looptext.py FILE.s NAME... : print the innermost loop of each function, AT&T or Intel syntax."""
import re
import sys

text = open(sys.argv[1]).read()
lines = text.split("\n")
label_at = {m.group(1): i for i, line in enumerate(lines) if (m := re.match(r"^([.\w$@\"]+):", line))}


def body_of(name: str):
    starts = [i for label, i in label_at.items() if name in label and not label.startswith((".LBB", ".L_", ".Ltmp", ".LCPI", ".Lfunc", ".LJTI"))]
    if not starts:
        return None
    start = min(starts)
    end = next((i for i in range(start, len(lines)) if ".cfi_endproc" in lines[i] or re.match(r"^\.Lfunc_end", lines[i])), len(lines))
    return start, end


def is_instruction(line: str) -> bool:
    s = line.strip()
    return bool(s) and line[:1] in "\t " and not s.startswith((".", "#"))


for name in sys.argv[2:]:
    span = body_of(name)
    if span is None:
        print(f"== {name}: NOT FOUND")
        continue
    start, end = span
    loops = []
    for i in range(start, end):
        m = re.match(r"\s+j\w+\s+(\.?[\w.$]+)", lines[i])
        if m and m.group(1) in label_at and start <= label_at[m.group(1)] < i:
            loops.append((i - label_at[m.group(1)], label_at[m.group(1)], i))
    if not loops:
        print(f"== {name}: no loop")
        continue
    hot = [l for l in loops if any(re.search(r"[xyz]mm|\bimul|\bcmov|\badd", lines[k]) for k in range(l[1], l[2]))] or loops
    _, a, b = min(hot)
    body = [re.sub(r"\s+", " ", lines[k].split("#")[0].strip()) for k in range(a, b + 1) if is_instruction(lines[k])]
    print(f"== {name}: {len(body)} instructions in the inner loop")
    for instruction in body[:int(40)]:
        print("   ", instruction[:70])
