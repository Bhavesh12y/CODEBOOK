"""Shared, language-agnostic helpers for the C-family source synthesizers.

The C, C++ and Java notebook kernels all split cell source into top-level
"chunks" (a declaration, a function, a statement...) using brace depth.  This
module owns that scanner so the three synthesizers stay consistent:

* string / char literals and ``//`` + ``/* */`` comments never affect depth,
  even when a block comment spans several lines;
* ``} else {`` style continuations written on the next line (``else``,
  ``catch``, ``finally``, ``while`` after ``do``) stay in the same chunk.
"""
from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass
class SourceChunk:
    cell_id: str
    cell_index: int
    start_line: int
    text: str


def safe_identifier(value: str, fallback: str = "cell") -> str:
    return re.sub(r"[^A-Za-z0-9_]+", "_", value).strip("_") or fallback


def dedupe_lines(items: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for item in items:
        key = item.strip()
        if key and key not in seen:
            seen.add(key)
            result.append(item.rstrip())
    return result


def first_word(text: str) -> str:
    match = re.match(r"\s*([A-Za-z_][A-Za-z0-9_]*)", text)
    return match.group(1) if match else ""


class _CodeScanner:
    """Turns raw lines into "code only" lines: comments removed, literal
    contents blanked.  Keeps block-comment state across lines."""

    def __init__(self) -> None:
        self.in_block_comment = False

    def code_only(self, line: str) -> str:
        out: list[str] = []
        i = 0
        n = len(line)
        in_string: str | None = None
        while i < n:
            ch = line[i]
            nxt = line[i + 1] if i + 1 < n else ""
            if self.in_block_comment:
                if ch == "*" and nxt == "/":
                    self.in_block_comment = False
                    i += 2
                    out.append(" ")
                    continue
                i += 1
                continue
            if in_string:
                if ch == "\\":
                    i += 2
                    continue
                if ch == in_string:
                    in_string = None
                    out.append(ch)
                i += 1
                continue
            if ch == "/" and nxt == "/":
                break
            if ch == "/" and nxt == "*":
                self.in_block_comment = True
                i += 2
                continue
            if ch in {'"', "'"}:
                in_string = ch
                out.append(ch)
                i += 1
                continue
            out.append(ch)
            i += 1
        return "".join(out)


def strip_comments(source: str) -> str:
    """Remove comments and blank out string contents (keeps line structure)."""
    scanner = _CodeScanner()
    return "\n".join(scanner.code_only(line) for line in source.splitlines())


def strip_line_comment(line: str) -> str:
    return _CodeScanner().code_only(line)


def brace_delta(line: str) -> int:
    code = strip_line_comment(line)
    return code.count("{") - code.count("}")


CONTINUATION_RE = re.compile(r"^\s*(else\b|catch\b|finally\b)")
DO_WHILE_RE = re.compile(r"^\s*while\s*\(")


_MERGE_BACK_RE = re.compile(r"^\s*(else\b|catch\b|finally\b)")


def _top_level_split_points(raw: str) -> list[int]:
    """Offsets just after each top-level ``;`` in one line that is followed by more code.

    Strings, char literals and comments are skipped; ``;`` inside ``()``, ``[]`` or
    ``{}`` (``for (;;)``, lambdas, initialisers) is not a split point.  Returns ``[]``
    when the line cannot be split safely (raw strings, unbalanced brackets)."""
    if 'R"' in raw:
        return []
    points: list[int] = []
    paren = brace = bracket = 0
    in_string: str | None = None
    i = 0
    n = len(raw)
    while i < n:
        ch = raw[i]
        nxt = raw[i + 1] if i + 1 < n else ""
        if in_string:
            if ch == "\\":
                i += 2
                continue
            if ch == in_string:
                in_string = None
            i += 1
            continue
        if ch == "/" and nxt == "/":
            break
        if ch == "/" and nxt == "*":
            end = raw.find("*/", i + 2)
            if end == -1:
                break
            i = end + 2
            continue
        if ch in {'"', "'"}:
            in_string = ch
        elif ch == "(":
            paren += 1
        elif ch == ")":
            paren -= 1
        elif ch == "{":
            brace += 1
        elif ch == "}":
            brace -= 1
        elif ch == "[":
            bracket += 1
        elif ch == "]":
            bracket -= 1
        elif ch == ";" and paren == 0 and brace == 0 and bracket == 0:
            points.append(i + 1)
        if paren < 0 or brace < 0 or bracket < 0:
            return []
        i += 1
    if in_string:
        return []
    return [point for point in points if _CodeScanner().code_only(raw[point:]).strip()]


def _split_line(raw: str) -> list[str]:
    """Split one line into statements at top-level ``;``.  Each later piece is
    left-padded with spaces so compiler columns still match the original line."""
    points = _top_level_split_points(raw)
    if not points:
        return [raw]
    ranges: list[list[int]] = []  # [start, end) of each statement in ``raw``
    start = 0
    for point in [*points, len(raw)]:
        body = raw[start:point]
        if not body.strip():
            start = point
            continue
        if ranges:
            previous = raw[ranges[-1][0]:ranges[-1][1]]
            # Keep "if (a) x(); else y();" and "do x++; while (c);" in one piece.
            if _MERGE_BACK_RE.match(body) or (first_word(previous) == "do" and DO_WHILE_RE.match(body)):
                ranges[-1][1] = point
                start = point
                continue
        ranges.append([start, point])
        start = point
    pieces = []
    for begin, end in ranges:
        segment = raw[begin:end]
        body = segment.lstrip()
        column = begin + len(segment) - len(body)  # where the statement starts in the line
        pieces.append(" " * column + body)
    return pieces


def split_code_chunks(lines: list[tuple[int, str]], *, preprocessor: bool = True) -> list[SourceChunk]:
    """Split ``(line_no, text)`` pairs into top-level chunks.

    A chunk normally ends at a line ending in ``;`` or ``}`` at brace depth 0.  A line
    that starts a chunk and holds several statements (``int n; cin >> n;``) is split
    into one chunk per statement, so each is placed (global vs. main) on its own."""
    scanner = _CodeScanner()
    code_lines = []
    for line_no, raw in lines:
        starts_in_comment = scanner.in_block_comment
        code_lines.append((line_no, raw, scanner.code_only(raw), starts_in_comment))

    chunks: list[SourceChunk] = []
    buffer: list[str] = []
    start_line: int | None = None
    depth = 0
    chunk_first_word = ""

    def next_code(index: int) -> str:
        for _, _, code, _ in code_lines[index + 1:]:
            if code.strip():
                return code
        return ""

    for index, (line_no, raw, code, starts_in_comment) in enumerate(code_lines):
        if start_line is None and not raw.strip():
            continue
        if start_line is None and not starts_in_comment and not (preprocessor and code.lstrip().startswith("#")):
            pieces = _split_line(raw.rstrip())
            if len(pieces) > 1:
                for piece in pieces[:-1]:
                    chunks.append(SourceChunk("", 0, line_no, piece))
                raw = pieces[-1]
                code = _CodeScanner().code_only(raw)
        if start_line is None:
            start_line = line_no
            chunk_first_word = first_word(code)

        buffer.append(raw.rstrip())
        depth += code.count("{") - code.count("}")
        stripped = code.strip()
        is_last = index == len(code_lines) - 1
        complete = depth <= 0 and (
            stripped.endswith(";")
            or stripped.endswith("}")
            or (preprocessor and stripped.startswith("#"))
            or is_last
        )
        if complete and not is_last and stripped.endswith("}"):
            upcoming = next_code(index)
            if CONTINUATION_RE.match(upcoming) or (chunk_first_word == "do" and DO_WHILE_RE.match(upcoming)):
                complete = False
        if complete:
            text = "\n".join(buffer).strip("\n")
            if text.strip():
                chunks.append(SourceChunk("", 0, start_line, text))
            buffer = []
            start_line = None
            depth = 0

    if buffer and start_line is not None:
        text = "\n".join(buffer).strip("\n")
        if text.strip():
            chunks.append(SourceChunk("", 0, start_line, text))
    return chunks


_FUNC_PREFIX_RE = re.compile(
    r"(?P<name>~?[A-Za-z_][A-Za-z0-9_]*(?:\s*::\s*~?[A-Za-z_][A-Za-z0-9_]*)*|operator\s*[^\s(]+)\s*"
    r"\((?P<params>[^()]*(?:\([^()]*\)[^()]*)*)\)\s*(?P<quals>[^{]*)$",
    re.DOTALL,
)


def function_signature_key(text: str) -> str | None:
    """Return ``fn:name(params)`` for a free/member function *definition*, else None.

    Two definitions with the same key cannot coexist in one translation unit,
    so the later cell's definition wins.  Overloads (different parameter
    lists) get different keys and are kept.
    """
    code = strip_comments(text).strip()
    if "{" not in code:
        return None
    prefix = code.split("{", 1)[0].strip()
    if not prefix or ";" in prefix or "(" not in prefix or ")" not in prefix:
        return None
    if re.search(r"\b(class|struct|union|enum|namespace)\b", prefix.split("(", 1)[0]):
        return None
    if "=" in prefix.split("(", 1)[0] and "operator" not in prefix:
        return None
    if prefix.lstrip().startswith("template"):
        # Keep template header in the key so specialisations stay distinct.
        header_end = prefix.find(">")
        template_header = re.sub(r"\s+", " ", prefix[: header_end + 1]) if header_end != -1 else ""
    else:
        template_header = ""
    match = _FUNC_PREFIX_RE.search(prefix)
    if not match:
        return None
    name = re.sub(r"\s+", "", match.group("name"))
    if name in {"if", "for", "while", "switch", "catch", "return", "sizeof"}:
        return None
    params = re.sub(r"\s+", " ", match.group("params")).strip()
    quals = re.sub(r"\s+", " ", match.group("quals")).strip()
    quals = re.sub(r"->.*$", "", quals).strip()
    return f"fn:{template_header}{name}({params}){quals}"


_TYPE_DEF_RE = re.compile(r"^\s*(?:typedef\s+)?(?:class|struct|union|enum(?:\s+class|\s+struct)?)\s+([A-Za-z_][A-Za-z0-9_]*)[^;{]*\{")


def type_definition_key(text: str) -> str | None:
    """Return ``type:Name`` for a non-template class/struct/union/enum definition."""
    code = strip_comments(text).strip()
    if code.startswith("template"):
        return None
    match = _TYPE_DEF_RE.match(code)
    if not match:
        return None
    return f"type:{match.group(1)}"


# ---------------------------------------------------------------------------
# Top-level declarations whose value is only known at run time.
#
# Top-level declarations become globals, and a global's initializer runs before
# main(): in ``int n; cin >> n; int twice = n * 2;`` it would read ``n`` before
# the input arrives (C rejects it outright).  Such declarations are split into a
# global declaration plus an assignment that runs in order with the statements.

_SCALAR_TYPE = (
    r"(?:(?:unsigned|signed|long|short)\s+)*"
    r"(?:int|char|bool|float|double|long|short|unsigned|signed|size_t|ptrdiff_t|wchar_t|u?int(?:8|16|32|64)_t)"
)
_STRING_TYPE = r"(?:std::)?string"
_CONTAINER_START = r"(?:std::)?(?:vector|map|set|unordered_map|unordered_set|deque|list|pair|array|multiset|multimap|stack|queue|priority_queue)\s*<"
_QUALIFIER_RE = re.compile(r"^\s*(?:const|constexpr|consteval|constinit|static|extern|volatile|register|thread_local|inline|typedef|using|auto|struct|class|enum|union|template)\b")
_LITERAL_WORDS = {"true", "false", "nullptr", "NULL"}
_DECLARATOR_RE = re.compile(
    r"^(?P<lead>\s*)(?P<ptr>\**)\s*(?P<name>[A-Za-z_]\w*)\s*(?P<arr>(?:\[[^\]]*\]\s*)*)(?P<init>=.*|\(.*\)|\{.*\})?\s*$",
    re.DOTALL,
)


def _type_prefix(text: str, language: str) -> str | None:
    """The type at the start of ``text`` (with trailing spaces), or None."""
    match = re.match(rf"\s*{_SCALAR_TYPE}\b\s*", text)
    if match:
        return match.group(0)
    if language != "cpp":
        return None
    match = re.match(rf"\s*{_STRING_TYPE}\b\s*", text)
    if match:
        return match.group(0)
    match = re.match(rf"\s*{_CONTAINER_START}", text)
    if not match:
        return None
    depth = 1
    index = match.end()
    while index < len(text) and depth:
        if text[index] == "<":
            depth += 1
        elif text[index] == ">":
            depth -= 1
        index += 1
    if depth:
        return None
    spaces = re.match(r"\s*", text[index:])
    return text[: index + (spaces.end() if spaces else 0)]


def _split_top_level(text: str, separator: str = ",") -> list[str] | None:
    parts: list[str] = []
    depth = 0
    in_string: str | None = None
    start = 0
    index = 0
    while index < len(text):
        ch = text[index]
        if in_string:
            if ch == "\\":
                index += 2
                continue
            if ch == in_string:
                in_string = None
        elif ch in {'"', "'"}:
            in_string = ch
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
            if depth < 0:
                return None
        elif ch == separator and depth == 0:
            parts.append(text[start:index])
            start = index + 1
        index += 1
    if depth or in_string:
        return None
    parts.append(text[start:])
    return parts


def _uses_names(expression: str) -> bool:
    """True when ``expression`` refers to variables/functions (not just literals)."""
    without_literals = re.sub(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'', " ", expression)
    without_numbers = re.sub(r"\b\d[\w.']*", " ", without_literals)
    return any(word not in _LITERAL_WORDS for word in re.findall(r"[A-Za-z_]\w*", without_numbers))


_NOT_A_TYPE = {
    "return", "else", "delete", "new", "throw", "case", "goto", "co_return", "co_yield", "typedef", "using",
    "namespace", "template", "enum", "union", "friend", "operator", "static_assert", "const", "constexpr",
    "consteval", "constinit", "static", "extern", "volatile", "register", "thread_local", "inline", "sizeof",
}
_OTHER_TYPE_RE = re.compile(
    r"^(?P<type>\s*(?:(?:struct|class)\s+)?(?P<name>[A-Za-z_][\w:]*)(?:\s*<[^;{}]*>)?\s*?(?=[\s*&]))(?P<rest>[^;]*;)\s*$",
    re.DOTALL,
)


def _plan_other_type(text: str, language: str) -> str | tuple[str, str] | None:
    """A declaration of a type the scanner does not know (``Account a(name, 100);``,
    ``struct Rect r = {w, h};``, ``FILE *f = fopen(path, "r");``, ``auto x = f(n);``).

    With an initialiser that uses run-time values it cannot stay a global (it would run
    before main(), or not compile in C). Pointers get declared first and assigned in
    order; other objects are made in order inside main(), because a class may have no
    constructor that takes nothing.
    """
    match = _OTHER_TYPE_RE.match(text)
    if not match or match.group("name") in _NOT_A_TYPE:
        return None
    if match.group("name") == "auto" and language != "cpp":
        return None
    prefix = match.group("type")
    declarators = _split_top_level(match.group("rest").rstrip()[:-1])
    if not declarators or len(declarators) != 1:
        return None
    declarator = _DECLARATOR_RE.match(declarators[0])
    if not declarator or not declarator.group("init"):
        return None
    init = declarator.group("init")
    expression = init[1:] if init.startswith("=") else init
    if not _uses_names(expression):
        return None
    name = declarator.group("name")
    pointer = declarator.group("ptr")
    if declarator.group("arr"):
        return "local"
    if pointer and init.startswith("=") and match.group("name") != "auto":
        column = len(prefix) + declarator.start("name")
        return f"{prefix.rstrip()} {pointer}{name};", " " * column + text[column:].rstrip()
    if language == "c":
        if not init.startswith("="):
            return None
        value = init[1:].strip()
        type_text = prefix.strip()
        if value.startswith("{"):
            return f"{type_text} {name};", f"{name} = ({type_text}){value};"  # compound literal
        column = len(prefix) + declarator.start("name")
        return f"{type_text} {name};", " " * column + text[column:].rstrip()
    return "local"


def blank_comments(text: str) -> str:
    """Replace comments with spaces, keeping strings, line breaks and columns."""
    out: list[str] = []
    i, n = 0, len(text)
    quote: str | None = None
    while i < n:
        ch = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if quote:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(nxt)
                i += 2
                continue
            if ch == quote or ch == "\n":
                quote = None
            i += 1
            continue
        if ch == "/" and nxt == "/":
            end = text.find("\n", i)
            end = n if end == -1 else end
            out.append(" " * (end - i))
            i = end
            continue
        if ch == "/" and nxt == "*":
            end = text.find("*/", i + 2)
            end = n if end == -1 else end + 2
            out.append("".join("\n" if c == "\n" else " " for c in text[i:end]))
            i = end
            continue
        if ch in {'"', "'"}:
            quote = ch
        out.append(ch)
        i += 1
    return "".join(out)


def plan_runtime_declaration(text: str, language: str) -> str | tuple[str, str] | None:
    """How to place a top-level declaration chunk.

    Returns ``None`` to keep it a global as written, ``"local"`` when it must live
    inside main() (an array whose size is only known at run time), or a
    ``(declaration, assignment)`` pair: the global declaration without its value,
    and a statement that assigns the value in program order.  The assignment keeps
    the original columns where it can, so compiler errors still point at the cell.
    """
    # "int *p = malloc(n);  // note" must be planned like the same line without the note.
    text = blank_comments(text)
    stripped = text.strip()
    if not stripped.endswith(";") or "\n#" in text:
        return None
    prefix = _type_prefix(text, language)
    if prefix is None:
        # Types the scanner does not know: user classes and structs, FILE *, auto ...
        return _plan_other_type(text, language)
    if _QUALIFIER_RE.match(text):
        return None
    body = text[len(prefix):].rstrip()
    if not body.endswith(";"):
        return None
    declarators = _split_top_level(body[:-1])
    if not declarators:
        return None
    type_text = prefix.strip()
    is_scalar = re.fullmatch(_SCALAR_TYPE, type_text) is not None

    parsed = []
    offset = len(prefix)
    for raw in declarators:
        match = _DECLARATOR_RE.match(raw)
        if not match:
            return None
        parsed.append((match, offset))
        offset += len(raw) + 1

    runtime = False
    for match, _ in parsed:
        array, init = match.group("arr"), match.group("init")
        if array:
            sizes = re.findall(r"\[([^\]]*)\]", array)
            # ALL_CAPS names are taken to be #define'd constants.
            if any(re.search(r"\b(?![A-Z0-9_]+\b)[A-Za-z_]\w*", size) for size in sizes):
                return "local" if not init else None
            if init:
                # Array initialisers cannot be assigned later; with run-time values the
                # array is made in order inside main() instead.
                return "local" if _uses_names(init) else None
            continue
        if init is None:
            continue
        if init.startswith("(") and (is_scalar or match.group("ptr")):
            return None  # could be a function declaration: int f(int x);
        if init.startswith("{") and language == "c":
            return None
        expression = init[1:] if init.startswith("=") else init
        if _uses_names(expression):
            runtime = True
    if not runtime:
        return None

    names = [f"{m.group('ptr')}{m.group('name')}{m.group('arr').rstrip()}" for m, _ in parsed]
    declaration = text[: len(prefix)] + ", ".join(names) + ";"

    assignments: list[str] = []
    for match, start in parsed:
        init = match.group("init")
        if init is None:
            continue
        name = match.group("name")
        if init.startswith("="):
            assignments.append(f"{name} {init}")
        elif init.startswith("("):
            assignments.append(f"{name} = {type_text}{init}")
        else:
            assignments.append(f"{name} = {type_text}{init}")
    first_match, first_start = parsed[0]
    if len(parsed) == 1 and (first_match.group("init") or "").startswith("="):
        name_column = first_start + first_match.start("name")
        assignment = " " * name_column + text[name_column:].rstrip()
    else:
        assignment = " " * len(prefix) + ", ".join(assignments) + ";"
    return declaration, assignment
