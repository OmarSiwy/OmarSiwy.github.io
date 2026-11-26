#!/usr/bin/env python3
"""asmstat.py FILE.s NAME... : per-function instruction statistics from compiler asm output."""
import re, sys
text = open(sys.argv[1]).read()
funcs = {}
for m in re.finditer(r"^([A-Za-z_.$][\w.$@]*):\n(.*?)(?=^\s+\.cfi_endproc)", text, re.S | re.M):
    funcs[m.group(1)] = m.group(2)
for want in sys.argv[2:]:
    hits = [k for k in funcs if want in k]
    if not hits:
        print(f"{want:28s} NOT FOUND"); continue
    for k in hits[:3]:
        body = funcs[k]
        ins = [l.split()[0] for l in body.split("\n") if l.startswith("\t") and not l.strip().startswith(".")]
        regs = {r: len(re.findall(r, body)) for r in ("zmm", "ymm", "xmm")}
        print(f"{want:28s} insns={len(ins):4d} zmm={regs['zmm']:3d} ymm={regs['ymm']:3d} xmm={regs['xmm']:3d} "
              f"jcc={sum(1 for i in ins if i.startswith('j') and i != 'jmp'):3d} cmov/set={sum(1 for i in ins if i.startswith(('cmov','set'))):2d} "
              f"call={sum(1 for i in ins if i.startswith('call')):2d} div={sum(1 for i in ins if 'div' in i)} "
              f"panic={len(re.findall(r'panic|bounds_check|slice_index', body))} "
              f"packed={sum(1 for i in ins if re.fullmatch(r'v?(add|sub|mul|div|and|andn|or|xor|blendv?|cmp\\w*|max|min|fmadd\\d+)p[sd]|v?p(add|sub|and|or|xor|cmp\\w+|blend\\w*|maxu?|minu?)[bwdq]?\\w*', i))} "
              f"scalar_fp={sum(1 for i in ins if re.fullmatch(r'v?(add|sub|mul|div|fmadd\\d+)s[sd]', i))}")
