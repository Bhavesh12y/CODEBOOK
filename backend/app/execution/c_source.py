from __future__ import annotations

import re
from dataclasses import dataclass, field

from app.execution.source_utils import (
    SourceChunk,
    blank_comments,
    brace_delta as _brace_delta,
    dedupe_lines as _dedupe,
    first_word as _first_word,
    function_signature_key,
    plan_runtime_declaration,
    safe_identifier,
    split_code_chunks,
    strip_line_comment as _strip_line_comment,
    type_definition_key,
)
from app.models.execution import ExecutionCell

INCLUDE_RE = re.compile(r"^\s*#\s*include\b")
PREPROCESSOR_RE = re.compile(r"^\s*#")
CONTROL_PREFIXES = (
    "if", "for", "while", "switch", "do", "else",
    "return", "goto", "break", "continue", "case", "default",
)
MAIN_FUNCTION_RE = re.compile(r"\bmain\s*\(")

@dataclass
class CellParts:
    cell: ExecutionCell
    cell_index: int
    includes: list[str] = field(default_factory=list)
    globals: list[SourceChunk] = field(default_factory=list)
    statements: list[SourceChunk] = field(default_factory=list)
    main_function: SourceChunk | None = None

@dataclass
class GeneratedSource:
    source: str
    filename_to_cell: dict[str, str]
    cell_order: dict[str, int]

def _safe_filename(cell_id: str) -> str:
    return f"cb_cell_{safe_identifier(cell_id)}.c"

BUILTIN_TYPES = {
    "int", "char", "float", "double", "void", "short", "long", "unsigned", "signed",
    "size_t", "int8_t", "int16_t", "int32_t", "int64_t", "uint8_t", "uint16_t",
    "uint32_t", "uint64_t", "bool", "_Bool",
}

DECLARATION_PREFIXES = {
    "struct", "union", "enum", "typedef", "extern", "static", "const", "inline",
}

STATEMENT_STARTERS = {
    "printf", "scanf", "puts", "free",
}

def _looks_like_function_definition(text: str) -> bool:
    stripped = text.lstrip()
    word = _first_word(stripped)
    if word in CONTROL_PREFIXES:
        return False
    if "{" not in text or "(" not in text or ")" not in text:
        return False
    prefix = text.split("{", 1)[0]
    if ";" in prefix:
        return False
    if "=" in prefix:
        return False
    return prefix.rfind(")") > prefix.rfind("(")

CODEBOOK_USER_MAIN_RE = re.compile(r"\b__codebook_user_main_[A-Za-z0-9_]+\s*\(")

def _is_main_function_definition(text: str) -> bool:
    if not _looks_like_function_definition(text):
        return False
    prefix = text.split("{", 1)[0]
    return MAIN_FUNCTION_RE.search(prefix) is not None or CODEBOOK_USER_MAIN_RE.search(prefix) is not None

def _main_function_name(cell_id: str) -> str:
    safe = re.sub(r"[^A-Za-z0-9_]+", "_", cell_id).strip("_") or "cell"
    return f"__codebook_user_main_{safe}"

def _rewrite_main_function(text: str, replacement_name: str) -> str:
    if MAIN_FUNCTION_RE.search(text.split("{", 1)[0]):
        return MAIN_FUNCTION_RE.sub(f"{replacement_name}(", text, count=1)
    return text

def _existing_user_main_name(text: str) -> str | None:
    prefix = text.split("{", 1)[0]
    match = CODEBOOK_USER_MAIN_RE.search(prefix)
    if not match:
        return None
    return match.group(0).rsplit("(", 1)[0].strip()

def _main_parameter_count(text: str) -> int | None:
    prefix = text.split("{", 1)[0]
    match = re.search(
        r"\b(?:main|__codebook_user_main_[A-Za-z0-9_]+)\s*\((?P<params>[^)]*)\)",
        prefix,
        re.DOTALL,
    )
    if not match:
        return None
    params = match.group("params").strip()
    if not params or params == "void":
        return 0
    return len([part for part in params.split(",") if part.strip()])

def _is_global_chunk(text: str) -> bool:
    # A comment line above "struct P {...};" belongs to the same chunk: judge the code.
    stripped = blank_comments(text).strip()
    if not stripped:
        return False
    if PREPROCESSOR_RE.match(stripped):
        return True

    first_token_match = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)", stripped)
    if not first_token_match:
        return False

    first_token = first_token_match.group(1)
    if first_token in CONTROL_PREFIXES:
        return False
    if first_token in STATEMENT_STARTERS:
        return False

    # Standalone assignment to existing variable
    if re.match(r"^[A-Za-z_][A-Za-z0-9_]*(\[[^\]]*\])*\s*(\+=|-=|\*=|/=|%=|&=|\|=|\^=|<<=|>>=|=)\s*", stripped):
        if first_token not in BUILTIN_TYPES and first_token not in DECLARATION_PREFIXES:
            return False

    # Standalone increment/decrement
    if re.match(r"^(\+\+|--)[A-Za-z_][A-Za-z0-9_]*\s*;", stripped) or re.match(r"^[A-Za-z_][A-Za-z0-9_]*(\+\+|--)\s*;", stripped):
        return False

    # Standalone function call
    if re.match(r"^[A-Za-z_][A-Za-z0-9_]*\s*\([^)]*\)\s*;", stripped):
        if first_token not in BUILTIN_TYPES:
            return False

    if first_token in DECLARATION_PREFIXES:
        return True
    if any(
        stripped.startswith(prefix + " ")
        or stripped.startswith(prefix + "\n")
        or stripped.startswith(prefix + "\t")
        for prefix in DECLARATION_PREFIXES
    ):
        return True

    if first_token in BUILTIN_TYPES:
        return True

    if _looks_like_function_definition(stripped):
        return True

    if re.match(r"^[A-Za-z_][A-Za-z0-9_]*\s+[*&]*\s*[A-Za-z_][A-Za-z0-9_]*(\s*\[[^\]]*\])*\s*(=|\{|;|\()", stripped):
        return True

    return False

def _declared_var_name(chunk: SourceChunk) -> str | None:
    stripped = blank_comments(chunk.text).strip()
    if _looks_like_function_definition(stripped) or _is_main_function_definition(stripped):
        return None
    if (
        stripped.startswith("#")
        or stripped.startswith("typedef")
        or stripped.startswith("struct")
        or stripped.startswith("union")
        or stripped.startswith("enum")
    ):
        return None
    match = re.search(r"[*&\s]+([A-Za-z_][A-Za-z0-9_]*)(\s*\[[^\]]*\])*\s*(=|\{|;|\()", stripped)
    if match:
        return match.group(1)
    return None

def _split_code_chunks(lines: list[tuple[int, str]]) -> list[SourceChunk]:
    return split_code_chunks(lines)

def _place_global_chunk(parts: CellParts, chunk: SourceChunk, language: str) -> None:
    """Add a top-level declaration; values known only at run time are assigned in order."""
    plan = plan_runtime_declaration(chunk.text, language)
    if plan is None:
        parts.globals.append(chunk)
    elif plan == "local":
        parts.statements.append(chunk)
    else:
        declaration, assignment = plan
        parts.globals.append(SourceChunk(chunk.cell_id, chunk.cell_index, chunk.start_line, declaration))
        parts.statements.append(SourceChunk(chunk.cell_id, chunk.cell_index, chunk.start_line, assignment))


def split_cell(cell: ExecutionCell, cell_index: int) -> CellParts:
    parts = CellParts(cell=cell, cell_index=cell_index)
    code_lines: list[tuple[int, str]] = []

    for line_no, raw_line in enumerate(cell.source.splitlines(), start=1):
        stripped = raw_line.strip()
        if INCLUDE_RE.match(stripped):
            parts.includes.append(stripped)
        elif stripped.startswith("#") and not stripped.startswith("#line"):
            parts.globals.append(SourceChunk(cell.id, cell_index, line_no, stripped))
        else:
            code_lines.append((line_no, raw_line))

    for chunk in _split_code_chunks(code_lines):
        chunk.cell_id = cell.id
        chunk.cell_index = cell_index
        if _is_main_function_definition(chunk.text):
            parts.main_function = chunk
            existing_name = _existing_user_main_name(chunk.text)
            rewritten_name = existing_name or _main_function_name(cell.id)
            rewritten = SourceChunk(
                cell_id=chunk.cell_id,
                cell_index=chunk.cell_index,
                start_line=chunk.start_line,
                text=_rewrite_main_function(chunk.text, rewritten_name),
            )
            parts.globals.append(rewritten)
        elif _is_global_chunk(chunk.text):
            _place_global_chunk(parts, chunk, "c")
        else:
            parts.statements.append(chunk)

    return parts

def _append_line(lines: list[str], value: str = "") -> None:
    lines.append(value)

def _append_chunk(lines: list[str], chunk: SourceChunk, filename: str, indent: str = "") -> None:
    _append_line(lines, f'#line {chunk.start_line} "{filename}"')
    for raw in chunk.text.splitlines():
        if raw.strip().startswith("#"):
            _append_line(lines, raw)
        else:
            _append_line(lines, f"{indent}{raw}")
    _append_line(lines, '#line 1 "main.c"')

def _append_markdown_comment(lines: list[str], source: str, cell_number: int, indent: str = "") -> None:
    _append_line(lines, f"{indent}// ===== Markdown Cell {cell_number} =====")
    for raw in source.splitlines() or [""]:
        _append_line(lines, f"{indent}// {raw}")

def _symbol_key(chunk: SourceChunk) -> str | None:
    if _is_main_function_definition(chunk.text):
        return None
    key = function_signature_key(chunk.text) or type_definition_key(chunk.text)
    if key:
        return key
    vname = _declared_var_name(chunk)
    return f"var:{vname}" if vname else None


def _filter_redefinitions(parts: list[CellParts]) -> dict[str, list[SourceChunk]]:
    latest: dict[str, str] = {}
    for part in parts:
        for chunk in part.globals:
            key = _symbol_key(chunk)
            if key:
                latest[key] = part.cell.id
    result: dict[str, list[SourceChunk]] = {}
    for part in parts:
        result[part.cell.id] = [
            chunk for chunk in part.globals
            if not ((key := _symbol_key(chunk)) and latest.get(key) != part.cell.id)
        ]
    return result


TOP_LEVEL_RETURN_RE = re.compile(r"^\s*return\b")


def build_execution_source(cells: list[ExecutionCell], target_cell_id: str) -> GeneratedSource:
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
    filename_to_cell = {_safe_filename(cell.id): cell.id for cell in relevant_cells}

    includes = _dedupe(
        [
            "#include <stdio.h>",
            "#include <stdlib.h>",
            "#include <string.h>",
            "#include <stdbool.h>",
            "#include <stdint.h>",
        ]
        + [include for part in parts for include in part.includes]
    )

    lines: list[str] = []
    lines.extend(includes)
    _append_line(lines)
    
    # C Stream Redirection
    _append_line(lines, "#if defined(_WIN32)")
    _append_line(lines, "#include <io.h>")
    _append_line(lines, '#define CB_DEVNULL "NUL"')
    _append_line(lines, "#define cb_dup _dup")
    _append_line(lines, "#define cb_dup2 _dup2")
    _append_line(lines, "#define cb_close _close")
    _append_line(lines, "#else")
    _append_line(lines, "#include <unistd.h>")
    _append_line(lines, '#define CB_DEVNULL "/dev/null"')
    _append_line(lines, "#define cb_dup dup")
    _append_line(lines, "#define cb_dup2 dup2")
    _append_line(lines, "#define cb_close close")
    _append_line(lines, "#endif")
    _append_line(lines)
    
    _append_line(lines, "static int __orig_stdout_fd = -1;")
    _append_line(lines, "static int __orig_stderr_fd = -1;")
    _append_line(lines, "static int __null_fd = -1;")
    _append_line(lines, "/* 1 while earlier cells are being re-run before the target cell */")
    _append_line(lines, "static int __cb_replaying = 0;")
    _append_line(lines, "#define CODEBOOK_REPLAYING (__cb_replaying)")
    _append_line(lines)
    _append_line(lines, "static void __cb_silence_output() {")
    _append_line(lines, "    __cb_replaying = 1;")
    _append_line(lines, "    if (__orig_stdout_fd == -1) __orig_stdout_fd = cb_dup(1 /* stdout */);")
    _append_line(lines, "    if (__orig_stderr_fd == -1) __orig_stderr_fd = cb_dup(2 /* stderr */);")
    _append_line(lines, "    fflush(stdout);")
    _append_line(lines, "    fflush(stderr);")
    _append_line(lines, "    freopen(CB_DEVNULL, \"w\", stdout);")
    _append_line(lines, "    freopen(CB_DEVNULL, \"w\", stderr);")
    _append_line(lines, "}")
    _append_line(lines)
    _append_line(lines, "static void __cb_restore_output() {")
    _append_line(lines, "    __cb_replaying = 0;")
    _append_line(lines, "    fflush(stdout);")
    _append_line(lines, "    fflush(stderr);")
    _append_line(lines, "    if (__orig_stdout_fd != -1) {")
    _append_line(lines, "        cb_dup2(__orig_stdout_fd, 1 /* stdout */);")
    _append_line(lines, "    }")
    _append_line(lines, "    if (__orig_stderr_fd != -1) {")
    _append_line(lines, "        cb_dup2(__orig_stderr_fd, 2 /* stderr */);")
    _append_line(lines, "    }")
    _append_line(lines, "}")
    _append_line(lines)

    globals_by_cell = _filter_redefinitions(parts)

    for part in parts:
        filtered_globals = globals_by_cell.get(part.cell.id, [])
        if not filtered_globals:
            continue

        cell_num = cell_order.get(part.cell.id, part.cell_index + 1)
        _append_line(lines, f"// ===== Global declarations from Cell {cell_num} =====")
        filename = _safe_filename(part.cell.id)
        for chunk in filtered_globals:
            _append_chunk(lines, chunk, filename)
        _append_line(lines)

    _append_line(lines, "int main() {")
    _append_line(lines, "    setvbuf(stdout, NULL, _IONBF, 0);")
    _append_line(lines, "    setvbuf(stderr, NULL, _IONBF, 0);")
    _append_line(lines, "    if (__orig_stdout_fd == -1) __orig_stdout_fd = cb_dup(1 /* stdout */);")
    _append_line(lines, "    if (__orig_stderr_fd == -1) __orig_stderr_fd = cb_dup(2 /* stderr */);")
    _append_line(lines)

    for part in parts:
        is_target = part.cell.id == target_cell_id
        if is_target:
            _append_line(lines, "    __cb_restore_output();")
        else:
            _append_line(lines, "    __cb_silence_output();")
        cell_num = cell_order.get(part.cell.id, part.cell_index + 1)
        _append_line(lines, f"    // ===== Cell {cell_num} =====")
        _append_line(lines, "    {")
        filename = _safe_filename(part.cell.id)
        for chunk in part.statements:
            if not is_target and TOP_LEVEL_RETURN_RE.match(chunk.text):
                continue
            _append_chunk(lines, chunk, filename)  # no indent: compiler columns must match the cell
        if part.main_function:
            function_name = _existing_user_main_name(part.main_function.text) or _main_function_name(part.cell.id)
            param_count = _main_parameter_count(part.main_function.text)
            if param_count == 0:
                _append_line(lines, f"        {function_name}();")
            elif param_count == 2:
                _append_line(lines, "        char __cb_arg0[] = \"codebook\";")
                _append_line(lines, "        char* __cb_argv[] = { __cb_arg0, NULL };")
                _append_line(lines, f"        {function_name}(1, __cb_argv);")
            else:
                _append_line(
                    lines,
                    '        fprintf(stderr, "CodeBook can run user main() with no parameters or (int, char**) only.\\n");',
                )
                _append_line(lines, "        return 103;")
        _append_line(lines, "    }")

    _append_line(lines, "    __cb_restore_output();")
    _append_line(lines, "    return 0;")
    _append_line(lines, "}")
    _append_line(lines)

    return GeneratedSource("\n".join(lines), filename_to_cell, cell_order)

def build_export_source(cells: list[ExecutionCell]) -> str:
    code_cells = [cell for cell in cells if cell.type == "code" and cell.source.strip()]
    parts = [split_cell(cell, index) for index, cell in enumerate(code_cells)]
    parts_by_id = {part.cell.id: part for part in parts}
    globals_by_cell = _filter_redefinitions(parts)
    includes = _dedupe(["#include <stdio.h>"] + [include for part in parts for include in part.includes])

    lines: list[str] = []
    lines.extend(includes)
    _append_line(lines)

    main_parts = [part for part in parts if part.main_function]
    passthrough_main = len(main_parts) == 1 and not any(part.statements for part in parts)
    for cell_index, cell in enumerate(cells, start=1):
        if cell.type == "markdown" and cell.source.strip():
            _append_markdown_comment(lines, cell.source, cell_index)
            _append_line(lines)
            continue

        part = parts_by_id.get(cell.id)
        kept = globals_by_cell.get(cell.id, []) if part else []
        if not kept:
            continue
        _append_line(lines, f"// ===== Cell {cell_index} globals =====")
        for chunk in kept:
            if passthrough_main and part.main_function and chunk.start_line == part.main_function.start_line:
                lines.extend(part.main_function.text.splitlines())
            else:
                lines.extend(chunk.text.splitlines())
        _append_line(lines)

    if passthrough_main:
        return "\n".join(lines).rstrip() + "\n"

    needs_argv = any(_main_parameter_count(part.main_function.text) == 2 for part in main_parts)
    body: list[str] = []
    for cell_index, cell in enumerate(cells, start=1):
        part = parts_by_id.get(cell.id)
        if not part or (not part.statements and not part.main_function):
            continue
        body.append(f"    /* ===== Cell {cell_index} ===== */")
        body.append("    {")
        for chunk in part.statements:
            for raw in chunk.text.splitlines():
                body.append(f"        {raw}")
        if part.main_function:
            name = _existing_user_main_name(part.main_function.text) or _main_function_name(part.cell.id)
            call_args = "argc, argv" if _main_parameter_count(part.main_function.text) == 2 else ""
            body.append(f"        {name}({call_args});")
        body.append("    }")
    if body:
        _append_line(lines, "int main(int argc, char** argv) {" if needs_argv else "int main(void) {")
        lines.extend(body)
        _append_line(lines, "    return 0;")
        _append_line(lines, "}")

    return "\n".join(lines).rstrip() + "\n"
