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
    "if", "for", "while", "switch", "catch", "try", "do", "else",
    "return", "throw", "goto", "break", "continue", "case", "default",
)
MAIN_FUNCTION_RE = re.compile(r"\bmain\s*\(")


@dataclass
class CellParts:
    cell: ExecutionCell
    cell_index: int
    includes: list[str] = field(default_factory=list)
    using_directives: list[str] = field(default_factory=list)
    globals: list[SourceChunk] = field(default_factory=list)
    statements: list[SourceChunk] = field(default_factory=list)
    main_function: SourceChunk | None = None


@dataclass
class GeneratedSource:
    source: str
    filename_to_cell: dict[str, str]
    cell_order: dict[str, int]


def _safe_filename(cell_id: str) -> str:
    return f"cppnb_cell_{safe_identifier(cell_id)}.cpp"


BUILTIN_TYPES = {
    "int", "char", "bool", "float", "double", "void", "short", "long", "unsigned", "signed",
    "int8_t", "int16_t", "int32_t", "int64_t", "uint8_t", "uint16_t", "uint32_t", "uint64_t",
    "size_t", "ptrdiff_t", "auto", "wchar_t", "char16_t", "char32_t",
}

DECLARATION_PREFIXES = {
    "template", "class", "struct", "union", "enum", "namespace",
    "typedef", "using", "extern", "static", "constexpr", "const",
    "inline", "thread_local", "friend", "consteval", "constinit",
}

STATEMENT_STARTERS = {
    "cin", "std::cin", "cout", "std::cout", "cerr", "std::cerr", "clog", "std::clog",
    "printf", "scanf", "puts", "free", "delete", "getline", "std::getline",
}


def _looks_like_function_definition(text: str) -> bool:
    """Return True if *text* (possibly multi-line) looks like a free function definition."""
    stripped = text.lstrip()
    word = _first_word(stripped)
    if word in CONTROL_PREFIXES:
        return False
    if "{" not in text or "(" not in text or ")" not in text:
        return False
    # The prefix is everything before the first opening brace
    prefix = text.split("{", 1)[0]
    # Must not look like a variable declaration with initialiser
    if ";" in prefix:
        return False
    if "=" in prefix and "operator=" not in prefix:
        return False
    # The last ')' in the prefix must come after the last '('
    return prefix.rfind(")") > prefix.rfind("(")


CPPBOOK_USER_MAIN_RE = re.compile(r"\b__cppbook_user_main_[A-Za-z0-9_]+\s*\(")


def _is_main_function_definition(text: str) -> bool:
    """Return True if *text* contains a definition of ``main(...)`` or notebook entry point."""
    if not _looks_like_function_definition(text):
        return False
    prefix = text.split("{", 1)[0]
    return MAIN_FUNCTION_RE.search(prefix) is not None or CPPBOOK_USER_MAIN_RE.search(prefix) is not None


def _main_function_name(cell_id: str) -> str:
    safe = re.sub(r"[^A-Za-z0-9_]+", "_", cell_id).strip("_") or "cell"
    return f"__cppbook_user_main_{safe}"


def _rewrite_main_function(text: str, replacement_name: str) -> str:
    if MAIN_FUNCTION_RE.search(text.split("{", 1)[0]):
        return MAIN_FUNCTION_RE.sub(f"{replacement_name}(", text, count=1)
    # Already a notebook helper entry point — keep the existing name.
    return text


def _existing_user_main_name(text: str) -> str | None:
    prefix = text.split("{", 1)[0]
    match = CPPBOOK_USER_MAIN_RE.search(prefix)
    if not match:
        return None
    return match.group(0).rsplit("(", 1)[0].strip()


def _main_parameter_count(text: str) -> int | None:
    prefix = text.split("{", 1)[0]
    match = re.search(
        r"\b(?:main|__cppbook_user_main_[A-Za-z0-9_]+)\s*\((?P<params>[^)]*)\)",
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

    first_token_match = re.match(r"^([A-Za-z_][A-Za-z0-9_:]*)", stripped)
    if not first_token_match:
        return False

    first_token = first_token_match.group(1)
    if first_token in CONTROL_PREFIXES:
        return False
    if first_token in STATEMENT_STARTERS:
        return False

    # Object member call or pointer call: e.g. v.push_back() or ptr->func()
    if re.match(r"^[A-Za-z_][A-Za-z0-9_]*(\.|->)", stripped):
        return False

    # Standalone assignment to existing variable: e.g. x = 5; or arr[0] = 1;
    if re.match(r"^[A-Za-z_][A-Za-z0-9_]*(\[[^\]]*\])*\s*(\+=|-=|\*=|/=|%=|&=|\|=|\^=|<<=|>>=|=)\s*", stripped):
        if first_token not in BUILTIN_TYPES and first_token not in DECLARATION_PREFIXES:
            return False

    # Standalone increment/decrement: ++x; or x++;
    if re.match(r"^(\+\+|--)[A-Za-z_][A-Za-z0-9_]*\s*;", stripped) or re.match(r"^[A-Za-z_][A-Za-z0-9_]*(\+\+|--)\s*;", stripped):
        return False

    # Standalone function call: foo(a, b); (single identifier before '(')
    if re.match(r"^[A-Za-z_][A-Za-z0-9_:]*\s*\([^)]*\)\s*;", stripped):
        if first_token not in BUILTIN_TYPES:
            return False

    # Declaration keywords: template, struct, class, using, const, etc.
    if first_token in DECLARATION_PREFIXES:
        return True
    if any(
        stripped.startswith(prefix + " ")
        or stripped.startswith(prefix + "<")
        or stripped.startswith(prefix + "\n")
        or stripped.startswith(prefix + "\t")
        for prefix in DECLARATION_PREFIXES
    ):
        return True

    # Builtin types: int, double, float, char, bool, auto, size_t, etc.
    if first_token in BUILTIN_TYPES:
        return True

    # Free function definitions with a body
    if _looks_like_function_definition(stripped):
        return True

    # Template types e.g. vector<int> v = ...; std::map<string, int> m;
    if re.match(r"^([A-Za-z_][A-Za-z0-9_:]*<.+?>)\s+[A-Za-z_]", stripped):
        return True

    # General Type Variable declaration: e.g. string s = "hi"; Point p{1, 2};
    if re.match(r"^[A-Za-z_][A-Za-z0-9_:]*(\s*<[^>]+>)?\s+[*&]*\s*[A-Za-z_][A-Za-z0-9_]*(\s*\[[^\]]*\])*\s*(=|\{|;|\()", stripped):
        return True

    # Out-of-line member definitions (e.g. int Class::count = 42; or void Class::f() { ... })
    if "::" in stripped and not stripped.startswith("std::"):
        if "{" in stripped and "(" in stripped and _looks_like_function_definition(stripped):
            return True
        match_scoped_var = re.match(r"^[A-Za-z_][A-Za-z0-9_:<>\s*&]+::[A-Za-z_][A-Za-z0-9_]*\s*=", stripped)
        if match_scoped_var:
            return True

    return False


def _declared_var_name(chunk: SourceChunk) -> str | None:
    stripped = blank_comments(chunk.text).strip()
    if _looks_like_function_definition(stripped) or _is_main_function_definition(stripped):
        return None
    if (
        stripped.startswith("#")
        or stripped.startswith("using")
        or stripped.startswith("namespace")
        or stripped.startswith("template")
        or stripped.startswith("class")
        or stripped.startswith("struct")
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
            _place_global_chunk(parts, chunk, "cpp")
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
    _append_line(lines, '#line 1 "main.cpp"')


def _append_markdown_comment(lines: list[str], source: str, cell_number: int, indent: str = "") -> None:
    _append_line(lines, f"{indent}// ===== Markdown Cell {cell_number} =====")
    for raw in source.splitlines() or [""]:
        _append_line(lines, f"{indent}// {raw}")


def _symbol_key(chunk: SourceChunk) -> str | None:
    """Key identifying the global symbol a chunk defines (latest cell wins)."""
    text = chunk.text
    if _is_main_function_definition(text):
        return None
    key = function_signature_key(text) or type_definition_key(text)
    if key:
        return key
    vname = _declared_var_name(chunk)
    return f"var:{vname}" if vname else None


def _filter_redefinitions(parts: list[CellParts]) -> dict[str, list[SourceChunk]]:
    """Drop global chunks that a later cell redefines (variables, functions, types)."""
    latest: dict[str, str] = {}
    for part in parts:
        for chunk in part.globals:
            key = _symbol_key(chunk)
            if key:
                latest[key] = part.cell.id
    result: dict[str, list[SourceChunk]] = {}
    for part in parts:
        kept: list[SourceChunk] = []
        for chunk in part.globals:
            key = _symbol_key(chunk)
            if key and latest.get(key) != part.cell.id:
                continue
            kept.append(chunk)
        result[part.cell.id] = kept
    return result


TOP_LEVEL_RETURN_RE = re.compile(r"^\s*return\b")

RUNTIME_PRELUDE = r"""// ===== CodeBook runtime: output silencing for replayed cells =====
#if defined(_WIN32)
#include <io.h>
#include <fcntl.h>
#define CB_DEVNULL "NUL"
#define cb_dup _dup
#define cb_dup2 _dup2
#define cb_open _open
#define CB_O_WRONLY _O_WRONLY
#else
#include <unistd.h>
#include <fcntl.h>
#define CB_DEVNULL "/dev/null"
#define cb_dup dup
#define cb_dup2 dup2
#define cb_open open
#define CB_O_WRONLY O_WRONLY
#endif

namespace __cppbook_runtime {
    struct __NullBuf : std::streambuf {
        int overflow(int c) override { return c; }
    };
    static __NullBuf __null_buf;
    static std::streambuf* __orig_cout = nullptr;
    static std::streambuf* __orig_cerr = nullptr;
    static int __orig_out_fd = -1;
    static int __orig_err_fd = -1;
    static int __null_fd = -1;
    // True while earlier cells are being re-run before the target cell.
    static bool replaying = false;

    static void flush_all() {
        std::cout.flush();
        std::cerr.flush();
        std::fflush(stdout);
        std::fflush(stderr);
    }

    static void silence() {
        replaying = true;
        flush_all();
        if (!__orig_cout) __orig_cout = std::cout.rdbuf();
        if (!__orig_cerr) __orig_cerr = std::cerr.rdbuf();
        std::cout.rdbuf(&__null_buf);
        std::cerr.rdbuf(&__null_buf);
        if (__orig_out_fd == -1) __orig_out_fd = cb_dup(1);
        if (__orig_err_fd == -1) __orig_err_fd = cb_dup(2);
        if (__null_fd == -1) __null_fd = cb_open(CB_DEVNULL, CB_O_WRONLY);
        if (__null_fd != -1) {
            cb_dup2(__null_fd, 1);
            cb_dup2(__null_fd, 2);
        }
    }

    static void restore() {
        replaying = false;
        flush_all();
        if (__orig_cout) std::cout.rdbuf(__orig_cout);
        if (__orig_cerr) std::cerr.rdbuf(__orig_cerr);
        if (__orig_out_fd != -1) cb_dup2(__orig_out_fd, 1);
        if (__orig_err_fd != -1) cb_dup2(__orig_err_fd, 2);
    }

    struct __Silencer { __Silencer() { silence(); } };
    struct __Restorer { __Restorer() { restore(); } };
}
#define CODEBOOK_REPLAYING (::__cppbook_runtime::replaying)
"""


def build_execution_source(cells: list[ExecutionCell], target_cell_id: str) -> GeneratedSource:
    code_cells = [cell for cell in cells if cell.type == "code"]
    if not any(cell.id == target_cell_id for cell in code_cells):
        code_cells.append(ExecutionCell(id=target_cell_id, type="code", source="", committed=False))

    target_index = next(i for i, cell in enumerate(code_cells) if cell.id == target_cell_id)
    # Cell-local isolation: only replay earlier cells that were successfully
    # committed. Always include the target cell being executed now.
    relevant_cells = [
        cell
        for index, cell in enumerate(code_cells)
        if (index < target_index and cell.committed) or cell.id == target_cell_id
    ]
    # Preserve notebook display order (including markdown cells) for diagnostics
    cell_order = {cell.id: i + 1 for i, cell in enumerate(cells)}
    parts = [split_cell(cell, cell_order.get(cell.id, index + 1) - 1) for index, cell in enumerate(relevant_cells)]
    filename_to_cell = {_safe_filename(cell.id): cell.id for cell in relevant_cells}

    includes = _dedupe(
        ["#include <iostream>", "#include <sstream>", "#include <exception>", "#include <cstdio>"]
        + [include for part in parts for include in part.includes]
    )

    lines: list[str] = []
    lines.extend(includes)
    _append_line(lines)
    _append_line(lines, "using namespace std;")
    _append_line(lines)
    lines.extend(RUNTIME_PRELUDE.splitlines())
    _append_line(lines)

    has_prior_cells = any(part.cell.id != target_cell_id for part in parts)
    if has_prior_cells:
        _append_line(lines, "// Silence static initialization for replayed prior cells")
        _append_line(lines, "static __cppbook_runtime::__Silencer __cppnb_pre_silencer;")
        _append_line(lines)

    globals_by_cell = _filter_redefinitions(parts)

    for part in parts:
        is_target = part.cell.id == target_cell_id
        if is_target and has_prior_cells:
            _append_line(lines, "// Restore standard output for target cell static initialization")
            _append_line(lines, "static __cppbook_runtime::__Restorer __cppnb_target_restorer;")
            _append_line(lines)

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
    _append_line(lines, "    // Disable output buffering so cout prompts appear immediately in the terminal")
    _append_line(lines, "    std::setvbuf(stdout, nullptr, _IONBF, 0);")
    _append_line(lines, "    std::setvbuf(stderr, nullptr, _IONBF, 0);")
    _append_line(lines, "    try {")

    for part in parts:
        is_target = part.cell.id == target_cell_id
        if is_target:
            _append_line(lines, "        __cppbook_runtime::restore();")
        else:
            _append_line(lines, "        __cppbook_runtime::silence();")
        cell_num = cell_order.get(part.cell.id, part.cell_index + 1)
        _append_line(lines, f"        // ===== Cell {cell_num} =====")
        _append_line(lines, "        {")
        filename = _safe_filename(part.cell.id)
        for chunk in part.statements:
            # A top-level `return` in a replayed cell would end the program
            # before the target cell runs.
            if not is_target and TOP_LEVEL_RETURN_RE.match(chunk.text):
                continue
            _append_chunk(lines, chunk, filename)  # no indent: compiler columns must match the cell
        if part.main_function:
            function_name = _existing_user_main_name(part.main_function.text) or _main_function_name(part.cell.id)
            param_count = _main_parameter_count(part.main_function.text)
            if param_count == 0:
                _append_line(lines, f"            {function_name}();")
            elif param_count == 2:
                _append_line(lines, "            char __cppnb_arg0[] = \"codebook\";")
                _append_line(lines, "            char* __cppnb_argv[] = { __cppnb_arg0, nullptr };")
                _append_line(lines, f"            {function_name}(1, __cppnb_argv);")
            else:
                _append_line(
                    lines,
                    '            std::cerr << "CodeBook can run user main() with no parameters or (int, char**) only." << std::endl;',
                )
                _append_line(lines, "            return 103;")
        _append_line(lines, "        }")

    _append_line(lines, "        __cppbook_runtime::restore();")
    _append_line(lines, "    } catch (const std::exception& ex) {")
    _append_line(lines, "        __cppbook_runtime::restore();")
    _append_line(lines, '        std::cerr << "Unhandled C++ exception: " << ex.what() << std::endl;')
    _append_line(lines, "        return 101;")
    _append_line(lines, "    } catch (...) {")
    _append_line(lines, "        __cppbook_runtime::restore();")
    _append_line(lines, '        std::cerr << "Unhandled non-standard C++ exception" << std::endl;')
    _append_line(lines, "        return 102;")
    _append_line(lines, "    }")
    _append_line(lines, "    std::cout.flush();")
    _append_line(lines, "    return 0;")
    _append_line(lines, "}")
    _append_line(lines)

    return GeneratedSource("\n".join(lines), filename_to_cell, cell_order)


def build_export_source(cells: list[ExecutionCell]) -> str:
    code_cells = [cell for cell in cells if cell.type == "code" and cell.source.strip()]
    parts = [split_cell(cell, index) for index, cell in enumerate(code_cells)]
    parts_by_id = {part.cell.id: part for part in parts}
    globals_by_cell = _filter_redefinitions(parts)
    includes = _dedupe(["#include <iostream>"] + [include for part in parts for include in part.includes])

    lines: list[str] = []
    lines.extend(includes)
    _append_line(lines)
    _append_line(lines, "using namespace std;")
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
        body.append(f"    // ===== Cell {cell_index} =====")
        body.append("    {")
        for chunk in part.statements:
            for raw in chunk.text.splitlines():
                body.append(f"        {raw}")
        if part.main_function:
            name = _existing_user_main_name(part.main_function.text) or _main_function_name(part.cell.id)
            if _main_parameter_count(part.main_function.text) == 2:
                body.append(f"        {name}(argc, argv);")
            else:
                body.append(f"        {name}();")
        body.append("    }")
        body.append("")

    if body:
        _append_line(lines, "int main(int argc, char** argv) {" if needs_argv else "int main() {")
        lines.extend(body)
        _append_line(lines, "    return 0;")
        _append_line(lines, "}")

    return "\n".join(lines).rstrip() + "\n"
