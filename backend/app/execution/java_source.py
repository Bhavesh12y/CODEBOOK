"""Java notebook source synthesis.

Every run generates one ``Main.java``:

* class-level chunks (methods, nested types, fields) become members of ``Main``;
* simple local declarations at cell top level (``int x = 5;``) are hoisted to
  ``static`` fields with the assignment left in place, so later cells can see
  them and may redeclare them (latest declaration wins) without
  "variable already defined" errors;
* the remaining statements run in order inside ``__codebook_run``, with
  output of replayed (non-target) cells silenced.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from app.execution.source_utils import (
    SourceChunk,
    brace_delta as _brace_delta,  # noqa: F401  (kept for backwards compatibility)
    first_word as _first_word,
    function_signature_key,
    safe_identifier,
    split_code_chunks,
    strip_comments,
    strip_line_comment as _strip_line_comment,  # noqa: F401
)
from app.models.execution import ExecutionCell


@dataclass
class CellParts:
    cell: ExecutionCell
    cell_index: int
    imports: list[str] = field(default_factory=list)
    class_level: list[SourceChunk] = field(default_factory=list)
    statements: list[SourceChunk] = field(default_factory=list)
    main_method: SourceChunk | None = None
    # Classes pasted as complete programs (they declare their own
    # ``public static void main``); their main is invoked when the cell runs.
    entry_classes: list[str] = field(default_factory=list)


@dataclass
class JavaGeneratedSource:
    source: str
    line_map: dict[int, tuple[str, int]]
    cell_order: dict[str, int]


CONTROL_PREFIXES = {
    "if", "for", "while", "switch", "catch", "try", "do", "else", "finally",
    "synchronized", "return", "throw", "new", "break", "continue", "case", "default",
}
NOT_A_TYPE = CONTROL_PREFIXES | {"var", "yield", "assert", "this", "super", "import", "package"}

DEFAULT_IMPORTS = [
    "import java.util.*;",
    "import java.io.*;",
    "import java.math.*;",
    "import java.time.*;",
    "import java.util.stream.*;",
]

MAIN_METHOD_RE = re.compile(r"\bpublic\s+static\s+void\s+main\s*\(")
USER_MAIN_RE = re.compile(r"\b__codebook_user_main_[A-Za-z0-9_]+\s*\(")
TYPE_DECL_RE = re.compile(r"\b(class|interface|enum|record)\s+([A-Za-z_][A-Za-z0-9_]*)")
FIELD_RE = re.compile(
    r"^(?:(?:public|private|protected|static|final|transient|volatile)\s+)*"
    r"(?P<type>[A-Za-z_][\w.]*(?:\s*<[^;=()]*>)?(?:\s*\[\s*\])*)\s+"
    r"(?P<name>[A-Za-z_]\w*)\s*(?:\[\s*\])*\s*(?:=\s*(?P<init>.+?))?\s*;\s*$",
    re.DOTALL,
)
LOCAL_DECL_RE = re.compile(
    r"^(?:final\s+)?(?P<type>[A-Za-z_][\w.]*(?:\s*<[^;=()]*>)?(?:\s*\[\s*\])*)\s+"
    r"(?P<name>[A-Za-z_]\w*)\s*(?:=\s*(?P<init>.+?))?\s*;\s*$",
    re.DOTALL,
)
MULTI_DECLARATOR_RE = re.compile(r",\s*[A-Za-z_]\w*\s*(?:=|;|$)")


def _is_class_level(text: str) -> bool:
    stripped = strip_comments(text).lstrip()
    first = _first_word(stripped)
    if first in CONTROL_PREFIXES:
        return False

    prefix = stripped.split("{", 1)[0]
    if TYPE_DECL_RE.search(prefix) and "{" in stripped:
        return True

    if "{" in stripped and "(" in stripped and ")" in stripped:
        if ";" not in prefix and ("=" not in prefix or "operator=" in prefix):
            if prefix.rfind(")") > prefix.rfind("("):
                return True

    return bool(re.match(r"(?:(?:public|private|protected)\s+)?static\s", stripped))


def _is_main_method(text: str) -> bool:
    if not _is_class_level(text):
        return False
    prefix = text.split("{", 1)[0]
    return MAIN_METHOD_RE.search(prefix) is not None or USER_MAIN_RE.search(prefix) is not None


ENTRY_CLASS_RE = re.compile(r"^(\s*)((?:public|final|abstract|static|\s)*)\bclass\s+([A-Za-z_][A-Za-z0-9_]*)")
STATIC_MAIN_RE = re.compile(r"\bstatic\s+void\s+main\s*\(\s*(?:final\s+)?String\s*(?:\[\s*\]\s*\w+|\.\.\.\s*\w+|\w+\s*\[\s*\])")
RESERVED_CLASS_NAME = "Main"
RENAMED_MAIN_CLASS = "UserMain"


def _type_name(text: str) -> str | None:
    prefix = strip_comments(text).split("{", 1)[0]
    match = TYPE_DECL_RE.search(prefix)
    if match and "(" not in prefix.split(match.group(0), 1)[0]:
        return match.group(2)
    return None


def _as_entry_class(text: str) -> tuple[str, str] | None:
    """If ``text`` is a class with its own ``static void main(String[])``,
    return ``(class_name, rewritten_text)`` where the class is made a static
    nested class so it compiles inside the generated ``Main``."""
    code = strip_comments(text)
    match = ENTRY_CLASS_RE.match(code)
    if not match or "{" not in code:
        return None
    body = code.split("{", 1)[1]
    if not STATIC_MAIN_RE.search(body):
        return None
    name = match.group(3)
    original = ENTRY_CLASS_RE.match(text)
    if not original:
        return None
    modifiers = original.group(2)
    keep = " ".join(m for m in modifiers.split() if m in {"final", "abstract"})
    rewritten = f"{original.group(1)}static {keep + ' ' if keep else ''}class {name}" + text[original.end():]
    return name, rewritten


def _main_method_name(cell_id: str) -> str:
    return f"__codebook_user_main_{safe_identifier(cell_id)}"


def _rewrite_main_method(text: str, replacement_name: str) -> str:
    if MAIN_METHOD_RE.search(text.split("{", 1)[0]):
        return MAIN_METHOD_RE.sub(f"public void {replacement_name}(", text, count=1)
    return text


def _existing_user_main_name(text: str) -> str | None:
    prefix = text.split("{", 1)[0]
    match = USER_MAIN_RE.search(prefix)
    if not match:
        return None
    return match.group(0).rsplit("(", 1)[0].strip().split()[-1]


def _split_code_chunks(lines: list[tuple[int, str]]) -> list[SourceChunk]:
    return split_code_chunks(lines, preprocessor=False)


def _has_top_level_declarator(init: str) -> bool:
    """True for ``1, b = 2`` (several declarators), False for ``f(a, b)``."""
    depth = 0
    for index, ch in enumerate(init):
        if ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
        elif ch == "," and depth == 0 and MULTI_DECLARATOR_RE.match(init[index:]):
            return True
    return False


def _hoist_local_declaration(chunk: SourceChunk) -> tuple[SourceChunk, SourceChunk | None] | None:
    """Split ``Type name = init;`` into a static field and an assignment."""
    code = strip_comments(chunk.text).strip()
    match = LOCAL_DECL_RE.match(code)
    if not match:
        return None
    type_text = re.sub(r"\s+", " ", match.group("type")).strip()
    name = match.group("name")
    if type_text.split("<", 1)[0].split("[", 1)[0] in NOT_A_TYPE:
        return None
    raw_init = match.group("init")
    if raw_init is not None:
        # Re-read the initializer from the original text (string contents
        # were blanked out in ``code``).
        original = chunk.text.strip()
        eq = original.find("=", original.find(name) + len(name))
        init = original[eq + 1:].rstrip().rstrip(";").strip() if eq != -1 else raw_init
        if _has_top_level_declarator(raw_init):
            return None
        if init.startswith("{"):
            init = f"new {type_text}{init}"
    else:
        init = None
    field_chunk = SourceChunk(chunk.cell_id, chunk.cell_index, chunk.start_line, f"static {type_text} {name};")
    assign_chunk = (
        SourceChunk(chunk.cell_id, chunk.cell_index, chunk.start_line, f"{name} = {init};") if init is not None else None
    )
    return field_chunk, assign_chunk


def split_cell(cell: ExecutionCell, cell_index: int) -> CellParts:
    parts = CellParts(cell=cell, cell_index=cell_index)
    code_lines: list[tuple[int, str]] = []

    for line_no, raw_line in enumerate(cell.source.splitlines(), start=1):
        stripped = raw_line.strip()
        if stripped.startswith("import "):
            parts.imports.append(stripped)
        elif stripped.startswith("package "):
            continue
        else:
            code_lines.append((line_no, raw_line))

    for chunk in _split_code_chunks(code_lines):
        chunk.cell_id = cell.id
        chunk.cell_index = cell_index
        # A type called ``Main`` would clash with the generated wrapper class.
        if _type_name(chunk.text) == RESERVED_CLASS_NAME:
            chunk = SourceChunk(chunk.cell_id, chunk.cell_index, chunk.start_line,
                                re.sub(rf"\b{RESERVED_CLASS_NAME}\b", RENAMED_MAIN_CLASS, chunk.text))
        entry = _as_entry_class(chunk.text) if _is_class_level(chunk.text) else None
        if entry:
            name, rewritten = entry
            parts.entry_classes.append(name)
            parts.class_level.append(SourceChunk(chunk.cell_id, chunk.cell_index, chunk.start_line, rewritten))
        elif _is_main_method(chunk.text):
            parts.main_method = chunk
            rewritten_name = _existing_user_main_name(chunk.text) or _main_method_name(cell.id)
            parts.class_level.append(
                SourceChunk(chunk.cell_id, chunk.cell_index, chunk.start_line, _rewrite_main_method(chunk.text, rewritten_name))
            )
        elif _is_class_level(chunk.text):
            parts.class_level.append(chunk)
        else:
            hoisted = _hoist_local_declaration(chunk)
            if hoisted:
                field_chunk, assign_chunk = hoisted
                parts.class_level.append(field_chunk)
                if assign_chunk:
                    parts.statements.append(assign_chunk)
            else:
                parts.statements.append(chunk)

    return parts


def _member_key(chunk: SourceChunk) -> str | None:
    code = strip_comments(chunk.text).strip()
    prefix = code.split("{", 1)[0]
    if "{" in code:
        type_match = TYPE_DECL_RE.search(prefix)
        if type_match and "(" not in prefix.split(type_match.group(0), 1)[0]:
            return f"type:{type_match.group(2)}"
        if USER_MAIN_RE.search(prefix):
            return None
        return function_signature_key(code)
    field_match = FIELD_RE.match(code)
    if field_match and not _has_top_level_declarator(field_match.group("init") or ""):
        return f"var:{field_match.group('name')}"
    return None


def _filter_redefinitions(parts: list[CellParts]) -> dict[str, list[SourceChunk]]:
    latest: dict[str, str] = {}
    for part in parts:
        for chunk in part.class_level:
            key = _member_key(chunk)
            if key:
                latest[key] = part.cell.id
    result: dict[str, list[SourceChunk]] = {}
    for part in parts:
        seen_here: set[str] = set()
        kept: list[SourceChunk] = []
        for chunk in part.class_level:
            key = _member_key(chunk)
            if key:
                if latest.get(key) != part.cell.id or key in seen_here:
                    continue
                seen_here.add(key)
            kept.append(chunk)
        result[part.cell.id] = kept
    return result


def _collect_imports(parts: list[CellParts]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for imp in DEFAULT_IMPORTS + [imp for part in parts for imp in part.imports]:
        if imp not in seen:
            seen.add(imp)
            result.append(imp)
    return result


def _generate(
    cells: list[ExecutionCell],
    parts: list[CellParts],
    target_cell_id: str | None,
    *,
    silence_prior: bool,
    run_method: str,
) -> JavaGeneratedSource:
    cell_order = {cell.id: i + 1 for i, cell in enumerate(cells)}
    source_lines: list[str] = []
    line_map: dict[int, tuple[str, int]] = {}

    def append_line(text: str = "", cell_id: str | None = None, source_line: int | None = None) -> None:
        source_lines.append(text)
        if cell_id is not None and source_line is not None:
            line_map[len(source_lines)] = (cell_id, source_line)

    def append_chunk(chunk: SourceChunk, indent: str = "") -> None:
        for offset, raw in enumerate(chunk.text.splitlines()):
            append_line(f"{indent}{raw}", chunk.cell_id, chunk.start_line + offset)

    for imp in _collect_imports(parts):
        append_line(imp)
    append_line()
    append_line("public class Main {")

    members_by_cell = _filter_redefinitions(parts)
    for part in parts:
        members = members_by_cell.get(part.cell.id, [])
        if not members:
            continue
        append_line(f"    // ===== Class level declarations from Cell {cell_order.get(part.cell.id, part.cell_index + 1)} =====")
        for chunk in members:
            append_chunk(chunk, indent="    ")
        append_line()

    append_line(f"    public void {run_method}(String[] args) throws Throwable {{")
    silence = silence_prior and any(part.cell.id != target_cell_id for part in parts)
    if silence:
        append_line("        PrintStream __orig_out = System.out;")
        append_line("        PrintStream __orig_err = System.err;")
        append_line("        PrintStream __silent = new PrintStream(OutputStream.nullOutputStream());")

    for part in parts:
        is_target = part.cell.id == target_cell_id
        if silence:
            append_line("        System.setOut(__orig_out);" if is_target else "        System.setOut(__silent);")
            append_line("        System.setErr(__orig_err);" if is_target else "        System.setErr(__silent);")
        append_line(f"        // ===== Cell {cell_order.get(part.cell.id, part.cell_index + 1)} =====")
        for chunk in part.statements:
            if silence and not is_target and re.match(r"^\s*return\b", chunk.text):
                continue
            append_chunk(chunk, indent="        ")
        if part.main_method:
            function_name = _existing_user_main_name(part.main_method.text) or _main_method_name(part.cell.id)
            append_line(f"        {function_name}(args);")
        elif part.entry_classes and (is_target or target_cell_id is None):
            # Only the program being run (or exported) starts its own main;
            # earlier cells just contribute their class definitions.
            append_line(f"        {part.entry_classes[-1]}.main(args);")

    if silence:
        append_line("        System.setOut(__orig_out);")
        append_line("        System.setErr(__orig_err);")
    append_line("    }")
    append_line()
    append_line("    public static void main(String[] args) throws Throwable {")
    append_line(f"        new Main().{run_method}(args);")
    append_line("    }")
    append_line("}")

    return JavaGeneratedSource("\n".join(source_lines) + "\n", line_map, cell_order)


def build_execution_source(cells: list[ExecutionCell], target_cell_id: str) -> JavaGeneratedSource:
    code_cells = [cell for cell in cells if cell.type == "code"]
    if not any(cell.id == target_cell_id for cell in code_cells):
        code_cells.append(ExecutionCell(id=target_cell_id, type="code", source="", committed=False))

    target_index = next(i for i, cell in enumerate(code_cells) if cell.id == target_cell_id)
    relevant_cells = [
        cell
        for index, cell in enumerate(code_cells)
        if (index < target_index and cell.committed) or cell.id == target_cell_id
    ]
    cell_order = {cell.id: i + 1 for i, cell in enumerate(cells)}
    parts = [split_cell(cell, cell_order.get(cell.id, index + 1) - 1) for index, cell in enumerate(relevant_cells)]
    return _generate(cells, parts, target_cell_id, silence_prior=True, run_method="__codebook_run")


def build_export_source(cells: list[ExecutionCell]) -> str:
    code_cells = [cell for cell in cells if cell.type == "code" and cell.source.strip()]
    parts = [split_cell(cell, index) for index, cell in enumerate(code_cells)]
    generated = _generate(code_cells, parts, None, silence_prior=False, run_method="run")

    header: list[str] = []
    for index, cell in enumerate(cells, start=1):
        if cell.type == "markdown" and cell.source.strip():
            header.append(f"// ===== Markdown Cell {index} =====")
            header.extend(f"// {line}" for line in cell.source.splitlines())
            header.append("")
    return ("\n".join(header) + "\n" if header else "") + generated.source
