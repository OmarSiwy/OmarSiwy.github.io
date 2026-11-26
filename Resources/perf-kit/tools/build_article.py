#!/usr/bin/env python3
"""Builds the Markdown edition of the article from article/*.md.in.

    python3 tools/build_article.py > article.md

Prose lives in the .md.in files. Code is never typed there: a directive pulls
it from the tested example files and lays the three languages out side by
side, so the article cannot drift from the code that ran.

    @@3 t04 branchless                       same snippet name in all three languages
    @@3 t03 soa+existence                    several snippets, joined, per cell
    @@3 rust=t04/unchecked cpp=t04/restrict zig=t04/noalias
    @@3 rust="Unchanged." cpp=t12/to_chars zig="Unchanged."

    @@begin3                                 literal code, for build files and one-liners
    @@rust toml
    ...
    @@cpp cmake
    ...
    @@zig
    ...
    @@end3

Snippets are delimited in the sources by `// snip:NAME` and `// endsnip`.
"""

from __future__ import annotations

import glob
import re
import shlex
import sys
import textwrap
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXAMPLES = ROOT / "examples"
LANGUAGES = [("rust", "Rust"), ("cpp", "C++"), ("zig", "Zig")]
SOURCE_GLOBS = {"rust": "rust/src/{key}_*.rs", "cpp": "cpp/{key}_*.hpp", "zig": "zig/src/{key}_*.zig"}
EXTRA_FILES = {
    ("cpp", "support"): "cpp/support.hpp",
    ("cpp", "fuzz"): "cpp/fuzz_filter.cpp",
    ("cpp", "cmake"): "cpp/CMakeLists.txt",
    ("rust", "cargo"): "rust/Cargo.toml",
    ("zig", "build"): "zig/build.zig",
}
FENCE = {"rust": "rust", "cpp": "cpp", "zig": "zig"}


def snippets(path: Path) -> dict[str, str]:
    found, name, lines = {}, None, []
    for line in path.read_text().split("\n"):
        if m := re.match(r"\s*(?://|#)\s*snip:(\w+)", line):
            name, lines = m.group(1), []
        elif re.match(r"\s*(?://|#)\s*endsnip", line) and name:
            found[name] = "\n".join(lines)
            name = None
        elif name is not None:
            lines.append(line)
    return found


def clean(code: str) -> str:
    """Drops what is there for the tools and not for the reader."""
    code = re.sub(r"(?m)^[ \t]*#\[allow\(\s*clippy[^\]]*\)\]\n", "", code)  # also the multi-line form
    kept = []
    for line in code.split("\n"):
        stripped = line.strip()
        if stripped.startswith("//") and re.search(r"//\s*(tidy:|NOLINT)", stripped):
            continue
        if stripped == "#[must_use]":
            continue
        kept.append(re.sub(r"\s*//\s*NOLINT\S*.*$", "", line))
    return textwrap.dedent("\n".join(kept)).strip("\n")


def source_file(language: str, key: str) -> Path:
    if (language, key) in EXTRA_FILES:
        return EXAMPLES / EXTRA_FILES[(language, key)]
    matches = glob.glob(str(EXAMPLES / SOURCE_GLOBS[language].format(key=key)))
    if len(matches) != 1:
        raise SystemExit(f"no unique {language} file for '{key}': {matches}")
    return Path(matches[0])


def cell_code(language: str, spec: str, default_key: str | None) -> str:
    """`t04/unchecked`, `unchecked` (with a default key), or several joined by `+`."""
    parts = []
    for item in spec.split("+"):
        key, _, name = item.rpartition("/")
        key = key or default_key
        found = snippets(source_file(language, key))
        if name not in found:
            raise SystemExit(f"no snippet '{name}' in {source_file(language, key)}")
        parts.append(clean(found[name]))
    return "\n\n".join(parts)


def table(cells: dict[str, tuple[str, str]]) -> str:
    """cells: language -> ("code", text, fence) or ("note", text)."""
    out = ["<table>", "<tr>" + "".join(f"<th>{title}</th>" for _, title in LANGUAGES) + "</tr>", "<tr>"]
    for language, _ in LANGUAGES:
        kind, text, *fence = cells[language]
        out.append('<td valign="top">')
        out.append("")
        out.append(f"```{fence[0]}\n{text}\n```" if kind == "code" else text)
        out.append("")
        out.append("</td>")
    out += ["</tr>", "</table>"]
    return "\n".join(out)


def directive(arguments: str) -> str:
    words = shlex.split(arguments)
    cells = {}
    if all("=" in word for word in words):
        for word in words:
            language, _, spec = word.partition("=")
            if re.fullmatch(r"[\w/+]+", spec):
                cells[language] = ("code", cell_code(language, spec, None), FENCE[language])
            else:
                cells[language] = ("note", f"*{spec}*")
    else:
        key, spec = words
        for language, _ in LANGUAGES:
            cells[language] = ("code", cell_code(language, spec, key), FENCE[language])
    return table(cells)


def build(text: str) -> str:
    out, literal, current = [], None, None
    for line in text.split("\n"):
        if literal is not None:
            if line.strip() == "@@end3":
                out.append(table({k: ("code", "\n".join(v[1]).strip("\n"), v[0]) for k, v in literal.items()}))
                literal = None
            elif m := re.match(r"@@(rust|cpp|zig)\s*(\w*)$", line.strip()):
                current = m.group(1)
                literal[current] = (m.group(2) or FENCE[current], [])
            else:
                literal[current][1].append(line)
        elif line.strip() == "@@begin3":
            literal = {}
        elif line.startswith("@@3 "):
            out.append(directive(line[4:]))
        else:
            out.append(line)
    return "\n".join(out)


def main() -> int:
    parts = sorted((ROOT / "article").glob("*.md.in"))
    if not parts:
        raise SystemExit("no article/*.md.in files")
    article = "\n".join(build(part.read_text()) for part in parts)
    if article.count("```") % 2:
        raise SystemExit("unbalanced code fence in the output")
    if "@@" in article:
        raise SystemExit("an unprocessed directive is left in the output")
    sys.stdout.write(article)
    return 0


if __name__ == "__main__":
    sys.exit(main())
