"""Compiler diagnostic parsing for GCC/Clang output mapped back to notebook cells."""
from __future__ import annotations

import re
from typing import Any

from app.models.execution import ExecutionDiagnostic


def diagnostic_regex(filename_pattern: str) -> re.Pattern[str]:
    return re.compile(
        rf"(?P<file>{filename_pattern}):(?P<line>\d+):(?:(?P<column>\d+):)?\s*"
        r"(?P<severity>fatal error|error|warning|note):\s*(?P<message>.*)"
    )


def parse_diagnostics(pattern: re.Pattern[str], stderr: str, generated: Any) -> list[ExecutionDiagnostic]:
    diagnostics: list[ExecutionDiagnostic] = []
    for raw in stderr.splitlines():
        match = pattern.search(raw)
        if not match:
            continue
        diagnostics.append(
            ExecutionDiagnostic(
                cellId=generated.filename_to_cell.get(match.group("file")),
                line=int(match.group("line")),
                column=int(match.group("column")) if match.group("column") else None,
                severity=match.group("severity"),
                message=match.group("message"),
                raw=raw,
            )
        )
    return diagnostics


# "file.cpp: In function 'int main()':" / "file.c: At top level:" context lines.
_CONTEXT_RE = re.compile(r"^(?P<file>(?:[A-Za-z]:)?[^:]+?):\s+(?P<context>(?:In |At top level).*:)\s*$")
_USER_MAIN_RE = re.compile(r"__(?:cppbook|codebook)_user_main_[A-Za-z0-9_]+")


def _context_line(raw: str, generated: Any) -> str | None:
    """Rewrite a compiler context line for the user, or ``None`` to drop it.

    Context inside CodeBook's generated ``main`` (where top-level statements run)
    or in the runtime prelude means nothing to the user, so it is dropped."""
    match = _CONTEXT_RE.match(raw)
    if not match:
        return raw
    cell_id = generated.filename_to_cell.get(match.group("file"))
    context = match.group("context")
    if cell_id is None or "int main()" in context or context.startswith("At top level"):
        return None
    cell_number = generated.cell_order.get(cell_id)
    label = f"Cell {cell_number}" if cell_number else cell_id
    return f"{label}: {_USER_MAIN_RE.sub('main', context)}"


def friendly_stderr(pattern: re.Pattern[str], stderr: str, generated: Any, title: str) -> str:
    rewritten: list[str] = [title, ""]
    for raw in stderr.splitlines():
        match = pattern.search(raw)
        if not match:
            line = _context_line(raw, generated)
            if line is not None:
                rewritten.append(line)
            continue
        filename = match.group("file")
        cell_id = generated.filename_to_cell.get(filename, filename)
        cell_number = generated.cell_order.get(cell_id)
        label = f"Cell {cell_number}" if cell_number else cell_id
        column = match.group("column")
        location = f"{label}, line {match.group('line')}" + (f", column {column}" if column else "")
        rewritten.append(f"{location}: {match.group('severity')}: {match.group('message')}")
    return "\n".join(rewritten).strip() + "\n"
