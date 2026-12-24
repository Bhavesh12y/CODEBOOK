"""Offline explanations for common compiler and runtime errors.

No network and no AI: a set of rules turns the messages GCC/Clang, javac /
JShell and CPython print into a short plain-language explanation and, when the
fix is mechanical (a missing ``;``, ``#include`` or ``import``), the corrected
cell source so the user can apply it with one click.
"""
from __future__ import annotations

import difflib
import re
from typing import Callable, Iterable

from app.models.ai import ErrorFix, ErrorHint, ExplainErrorRequest
from app.models.execution import ExecutionDiagnostic

MAX_HINTS = 3

# --------------------------------------------------------------------------
# Knowledge tables
# --------------------------------------------------------------------------

CPP_HEADERS: dict[str, str] = {
    **dict.fromkeys(["vector"], "vector"),
    **dict.fromkeys(["string", "to_string", "stoi", "stol", "stoll", "stod", "getline"], "string"),
    **dict.fromkeys(["map", "multimap"], "map"),
    **dict.fromkeys(["set", "multiset"], "set"),
    "unordered_map": "unordered_map",
    "unordered_set": "unordered_set",
    **dict.fromkeys(["queue", "priority_queue"], "queue"),
    "stack": "stack",
    "deque": "deque",
    "list": "list",
    "array": "array",
    "bitset": "bitset",
    **dict.fromkeys(["pair", "make_pair", "swap", "move"], "utility"),
    **dict.fromkeys(["tuple", "make_tuple", "get", "tie"], "tuple"),
    **dict.fromkeys(
        [
            "sort", "stable_sort", "reverse", "max_element", "min_element", "find", "find_if", "count", "count_if",
            "lower_bound", "upper_bound", "binary_search", "next_permutation", "prev_permutation", "unique", "fill",
            "min", "max", "transform", "remove", "remove_if", "all_of", "any_of", "none_of", "copy", "shuffle",
        ],
        "algorithm",
    ),
    **dict.fromkeys(["accumulate", "iota", "gcd", "lcm", "partial_sum", "inner_product"], "numeric"),
    **dict.fromkeys(
        ["sqrt", "pow", "abs", "fabs", "floor", "ceil", "round", "log", "log2", "log10", "exp", "sin", "cos", "tan",
         "atan2", "hypot", "cbrt", "fmod"],
        "cmath",
    ),
    **dict.fromkeys(["INT_MAX", "INT_MIN", "LLONG_MAX", "LLONG_MIN", "UINT_MAX", "CHAR_MAX"], "climits"),
    "numeric_limits": "limits",
    **dict.fromkeys(["setw", "setprecision", "setfill", "put_time"], "iomanip"),
    **dict.fromkeys(["memset", "memcpy", "strlen", "strcpy", "strcmp", "strcat", "strncpy"], "cstring"),
    **dict.fromkeys(["rand", "srand", "malloc", "calloc", "free", "exit", "atoi", "qsort"], "cstdlib"),
    **dict.fromkeys(["time", "clock"], "ctime"),
    **dict.fromkeys(["function", "greater", "less", "hash", "plus"], "functional"),
    **dict.fromkeys(["unique_ptr", "shared_ptr", "make_unique", "make_shared", "weak_ptr"], "memory"),
    "thread": "thread",
    **dict.fromkeys(["mutex", "lock_guard", "unique_lock"], "mutex"),
    "chrono": "chrono",
    "optional": "optional",
    "variant": "variant",
    "string_view": "string_view",
    **dict.fromkeys(["regex", "regex_match", "regex_search", "smatch"], "regex"),
    **dict.fromkeys(["ifstream", "ofstream", "fstream"], "fstream"),
    **dict.fromkeys(["isdigit", "isalpha", "isalnum", "isspace", "isupper", "islower", "toupper", "tolower"], "cctype"),
    **dict.fromkeys(["mt19937", "uniform_int_distribution", "random_device"], "random"),
    "assert": "cassert",
}

C_HEADERS: dict[str, str] = {
    **dict.fromkeys(
        ["sqrt", "pow", "fabs", "floor", "ceil", "round", "log", "log2", "log10", "exp", "sin", "cos", "tan", "atan2",
         "hypot", "cbrt", "fmod"],
        "math.h",
    ),
    **dict.fromkeys(["isdigit", "isalpha", "isalnum", "isspace", "isupper", "islower", "toupper", "tolower"], "ctype.h"),
    **dict.fromkeys(["time", "clock", "difftime"], "time.h"),
    **dict.fromkeys(["INT_MAX", "INT_MIN", "LONG_MAX", "LLONG_MAX", "UINT_MAX", "CHAR_BIT", "CHAR_MAX"], "limits.h"),
    "assert": "assert.h",
    **dict.fromkeys(["va_list", "va_start", "va_end", "va_arg"], "stdarg.h"),
    "errno": "errno.h",
    **dict.fromkeys(["DBL_MAX", "FLT_MAX", "DBL_EPSILON"], "float.h"),
}

# Functions that live in libm: on Linux a C program needs -lm to link them.
C_MATH_FUNCTIONS = {name for name, header in C_HEADERS.items() if header == "math.h"}

PRINTF_SPECIFIERS = {
    "int": "%d",
    "unsigned int": "%u",
    "long int": "%ld",
    "long": "%ld",
    "long long int": "%lld",
    "long long": "%lld",
    "long unsigned int": "%lu",
    "long long unsigned int": "%llu",
    "size_t": "%zu",
    "double": "%f",
    "float": "%f",
    "long double": "%Lf",
    "char": "%c",
    "char *": "%s",
    "const char *": "%s",
    "int *": "%p",
    "void *": "%p",
}

JAVA_IMPORTS: dict[str, str] = {
    **dict.fromkeys(["AtomicInteger", "AtomicLong", "AtomicBoolean", "AtomicReference"], "java.util.concurrent.atomic"),
    **dict.fromkeys(["DecimalFormat", "NumberFormat", "SimpleDateFormat", "MessageFormat"], "java.text"),
    **dict.fromkeys(["ReentrantLock", "ReadWriteLock", "ReentrantReadWriteLock"], "java.util.concurrent.locks"),
    **dict.fromkeys(["JFrame", "JButton", "JLabel", "JPanel"], "javax.swing"),
}

JAVA_COMMON_NAMES = [
    "String", "System", "Integer", "Long", "Double", "Boolean", "Character", "Math", "Object", "StringBuilder",
    "ArrayList", "LinkedList", "HashMap", "TreeMap", "HashSet", "TreeSet", "List", "Map", "Set", "Arrays",
    "Collections", "Scanner", "Random", "Optional", "Stream", "Collectors", "PriorityQueue", "ArrayDeque",
    "Deque", "Queue", "Iterator", "LocalDate", "BigInteger", "BigDecimal", "println", "print", "printf",
    "length", "size", "charAt", "substring", "equals", "toString", "parseInt", "valueOf", "add", "get", "put",
]

PY_MODULES = {
    "math", "os", "sys", "random", "json", "re", "time", "datetime", "collections", "itertools", "functools",
    "string", "statistics", "heapq", "bisect", "copy", "pathlib", "subprocess", "typing", "csv", "pickle",
    "decimal", "fractions", "operator", "threading", "asyncio", "shutil", "glob", "uuid", "hashlib", "base64",
    "textwrap", "pprint", "timeit", "dataclasses", "enum", "io", "struct", "secrets", "urllib", "logging",
}

PY_ALIASES = {
    "np": "import numpy as np",
    "pd": "import pandas as pd",
    "plt": "import matplotlib.pyplot as plt",
    "sns": "import seaborn as sns",
    "tf": "import tensorflow as tf",
    "sp": "import scipy as sp",
    "nx": "import networkx as nx",
}

PY_FROM_IMPORTS = {
    **{name: "collections" for name in ("Counter", "defaultdict", "deque", "OrderedDict", "namedtuple", "ChainMap")},
    **{name: "itertools" for name in ("permutations", "combinations", "product", "accumulate", "chain", "groupby",
                                      "combinations_with_replacement", "zip_longest", "count", "cycle")},
    **{name: "functools" for name in ("lru_cache", "cache", "reduce", "partial", "wraps", "cmp_to_key")},
    **{name: "typing" for name in ("List", "Dict", "Tuple", "Set", "Optional", "Union", "Any", "Callable", "Iterable")},
    **{name: "heapq" for name in ("heappush", "heappop", "heapify", "nlargest", "nsmallest")},
    **{name: "random" for name in ("randint", "choice", "shuffle", "sample", "uniform")},
    **{name: "math" for name in ("sqrt", "pi", "floor", "ceil", "gcd", "inf", "factorial", "log", "isqrt")},
    **{name: "bisect" for name in ("bisect_left", "bisect_right", "insort")},
    "Path": "pathlib",
    "dataclass": "dataclasses",
    "field": "dataclasses",
    "Enum": "enum",
    "deepcopy": "copy",
    "pprint": "pprint",
    "Decimal": "decimal",
    "Fraction": "fractions",
}

# import name -> pip package name, when they differ
PIP_NAMES = {
    "cv2": "opencv-python",
    "sklearn": "scikit-learn",
    "PIL": "pillow",
    "yaml": "pyyaml",
    "bs4": "beautifulsoup4",
    "skimage": "scikit-image",
    "dateutil": "python-dateutil",
    "dotenv": "python-dotenv",
    "Crypto": "pycryptodome",
    "attr": "attrs",
    "serial": "pyserial",
    "docx": "python-docx",
    "fitz": "pymupdf",
    "OpenGL": "PyOpenGL",
}

POPULAR_PY_PACKAGES = [
    "numpy", "pandas", "matplotlib", "scipy", "seaborn", "sklearn", "requests", "torch", "tensorflow", "sympy",
    "networkx", "plotly", "PIL", "cv2", "bs4", "yaml", "tqdm", "pytest", "flask", "fastapi", "pydantic",
]

PY_BUILTINS = {
    "sum", "max", "min", "len", "list", "dict", "set", "str", "int", "float", "input", "print", "type", "id",
    "map", "filter", "range", "sorted", "abs", "round", "next", "iter", "any", "all", "format", "open", "tuple",
}

# --------------------------------------------------------------------------
# Source editing helpers
# --------------------------------------------------------------------------


def _lines(source: str) -> list[str]:
    return source.split("\n")


def _join(lines: list[str]) -> str:
    return "\n".join(lines)


def _line_at(source: str, line: int | None) -> str:
    lines = _lines(source)
    return lines[line - 1] if line and 0 < line <= len(lines) else ""


def _replace_line(source: str, line: int, text: str) -> str | None:
    lines = _lines(source)
    if not 0 < line <= len(lines) or lines[line - 1] == text:
        return None
    lines[line - 1] = text
    return _join(lines)


def _insert_top(source: str, text: str, after: re.Pattern[str]) -> str:
    """Insert ``text`` after the last leading line matching ``after``
    (includes / imports), or at the very top."""
    lines = _lines(source)
    index = 0
    for position, line in enumerate(lines):
        stripped = line.strip()
        if after.match(stripped):
            index = position + 1
        elif stripped and not stripped.startswith(("//", "#", "/*", "*", "%")):
            break
    lines.insert(index, text)
    return _join(lines)


INCLUDE_RE = re.compile(r"#\s*include\b")
IMPORT_RE = re.compile(r"(import|from)\s+\w")
JAVA_IMPORT_RE = re.compile(r"import\s+[\w.]+")


def _has_include(sources: Iterable[str], header: str) -> bool:
    pattern = re.compile(r"#\s*include\s*[<\"]" + re.escape(header) + r"[>\"]")
    return any(pattern.search(source) for source in sources)


def _add_include(source: str, header: str) -> str:
    return _insert_top(source, f"#include <{header}>", INCLUDE_RE)


def _add_python_import(source: str, statement: str) -> str:
    return _insert_top(source, statement, IMPORT_RE)


def _replace_word_on_line(source: str, line: int | None, old: str, new: str) -> str | None:
    if not line:
        return None
    text = _line_at(source, line)
    updated, count = re.subn(r"(?<![\w.])" + re.escape(old) + r"\b", new, text, count=1)
    if not count:
        updated, count = re.subn(r"\b" + re.escape(old) + r"\b", new, text, count=1)
    return _replace_line(source, line, updated) if count else None


def _identifiers(sources: Iterable[str]) -> set[str]:
    names: set[str] = set()
    for source in sources:
        names.update(re.findall(r"\b[A-Za-z_][A-Za-z0-9_]*\b", source))
    return names


def _closest(name: str, candidates: Iterable[str]) -> str | None:
    pool = sorted({candidate for candidate in candidates if candidate != name and len(candidate) > 1})
    lowered = {candidate.lower(): candidate for candidate in pool}
    if name.lower() in lowered:  # same word, different capitalisation
        return lowered[name.lower()]
    matches = difflib.get_close_matches(name, pool, n=1, cutoff=0.75 if len(name) > 3 else 0.84)
    return matches[0] if matches else None


def _strip_code(source: str, hash_comments: bool = False) -> str:
    """Source without comments and string/char literals (for brace counting)."""
    out: list[str] = []
    i, n = 0, len(source)
    while i < n:
        ch, nxt = source[i], source[i + 1] if i + 1 < n else ""
        if not hash_comments and ch == "/" and nxt == "/":
            while i < n and source[i] != "\n":
                i += 1
            continue
        if not hash_comments and ch == "/" and nxt == "*":
            end = source.find("*/", i + 2)
            i = n if end < 0 else end + 2
            continue
        if hash_comments and ch == "#":
            while i < n and source[i] != "\n":
                i += 1
            continue
        if ch in "\"'":
            quote = ch
            i += 1
            while i < n and source[i] != quote and source[i] != "\n":
                i += 2 if source[i] == "\\" else 1
            i += 1
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _code(text: str) -> str:
    return f"`{text}`"


# --------------------------------------------------------------------------
# Context passed to every rule
# --------------------------------------------------------------------------


class _Context:
    def __init__(self, request: ExplainErrorRequest) -> None:
        self.request = request
        self.language = request.language if request.language in {"c", "cpp", "java", "python"} else "cpp"
        self.source = request.source.replace("\r\n", "\n")
        self.all_sources = [self.source, *request.otherSources]
        self.stderr = request.stderr or ""
        own = [d for d in request.diagnostics if not d.cellId or not request.cellId or d.cellId == request.cellId]
        self.diagnostics = sorted(own, key=lambda d: (d.severity != "error", d.line or 0))
        self.exit_code = request.exitCode
        if self.exit_code is None:
            match = re.search(r"exit code (-?\d+)", self.stderr)
            if match:
                self.exit_code = int(match.group(1))

    def messages(self) -> list[tuple[str, int | None, int | None]]:
        """(message, line, column) for every diagnostic, then stderr lines."""
        items: list[tuple[str, int | None, int | None]] = []
        for diagnostic in self.diagnostics:
            text = diagnostic.message
            if diagnostic.raw and diagnostic.raw not in text:
                text = f"{text}\n{diagnostic.raw}"
            items.append((text, diagnostic.line, diagnostic.column))
        if self.stderr or self.exit_code not in (None, 0):
            items.append((self.stderr, self.diagnostics[0].line if self.diagnostics else None, None))
        return items


Rule = Callable[[_Context, str, int | None, int | None], ErrorHint | None]

# --------------------------------------------------------------------------
# C and C++ rules
# --------------------------------------------------------------------------


def _missing_semicolon_fix(ctx: _Context, message: str, line: int | None, column: int | None) -> str | None:
    if not line:
        return None
    lines = _lines(ctx.source)
    if not 0 < line <= len(lines):
        return None
    if re.search(r"before\b", message) and column:
        current = lines[line - 1]
        prefix = current[: max(column - 1, 0)]
        if prefix.strip():
            fixed = prefix.rstrip() + "; " + current[len(prefix):].lstrip()
            return _replace_line(ctx.source, line, fixed)
        for previous in range(line - 1, 0, -1):
            candidate = lines[previous - 1]
            if candidate.strip() and not candidate.strip().startswith(("//", "#")):
                if candidate.rstrip().endswith((";", "{", "}")):
                    return None
                return _replace_line(ctx.source, previous, candidate.rstrip() + ";")
        return None
    current = lines[line - 1]
    if not current.strip() or current.rstrip().endswith((";", "{", "}", ",")):
        return None
    return _replace_line(ctx.source, line, current.rstrip() + ";")


def c_missing_semicolon(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    if not re.search(r"expected (?:',' or )?';'|expected ';' (?:after|at end)", message):
        return None
    fixed = _missing_semicolon_fix(ctx, message, line, column)
    return ErrorHint(
        id="missing-semicolon",
        title="Missing semicolon",
        detail="Every statement and declaration must end with `;`. The compiler noticed it at the *next* token, "
        "so the missing `;` is usually at the end of the line before the one it points to.",
        line=line,
        fix=ErrorFix(label="Add the missing ;", source=fixed) if fixed else None,
    )


UNDECLARED_PATTERNS = [
    re.compile(r"'(?P<name>[\w:]+)' was not declared in this scope"),
    re.compile(r"use of undeclared identifier '(?P<name>[\w:]+)'"),
    re.compile(r"'(?P<name>\w+)' (?:in namespace 'std' )?does not name a (?:template )?type"),
    re.compile(r"'(?P<name>\w+)' is not a member of 'std'"),
    re.compile(r"no member named '(?P<name>\w+)' in namespace 'std'"),
    re.compile(r"unknown type name '(?P<name>\w+)'"),
    re.compile(r"implicit declaration of function '(?P<name>\w+)'"),
    re.compile(r"call to undeclared function '(?P<name>\w+)'"),
    re.compile(r"'(?P<name>\w+)' undeclared"),
    re.compile(r"'(?P<name>\w+)' has not been declared"),
]


def c_undeclared(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    name = None
    for pattern in UNDECLARED_PATTERNS:
        match = pattern.search(message)
        if match:
            name = match.group("name").split("::")[-1]
            break
    if not name:
        return None
    headers = CPP_HEADERS if ctx.language == "cpp" else C_HEADERS
    header = headers.get(name)
    if header and not _has_include(ctx.all_sources, header):
        return ErrorHint(
            id="missing-include",
            title=f"{_code(name)} needs {_code(f'#include <{header}>')}",
            detail=f"{_code(name)} is part of the standard library, but its header is not included. Add the include "
            "at the top of this cell (an include in any earlier cell also works).",
            line=line,
            fix=ErrorFix(label=f"Add #include <{header}>", source=_add_include(ctx.source, header)),
        )
    suggestion = None
    note = re.search(r"did you mean '([\w:]+)'", message) or re.search(r"did you mean '([\w:]+)'", ctx.stderr)
    if note:
        suggestion = note.group(1).split("::")[-1]
    if not suggestion:
        suggestion = _closest(name, _identifiers(ctx.all_sources) - {name})
    if suggestion and suggestion != name:
        fixed = _replace_word_on_line(ctx.source, line, name, suggestion)
        return ErrorHint(
            id="undeclared-typo",
            title=f"Unknown name {_code(name)}. Did you mean {_code(suggestion)}?",
            detail="Names are case-sensitive and must be declared before they are used.",
            line=line,
            fix=ErrorFix(label=f"Use {suggestion}", source=fixed) if fixed else None,
        )
    return ErrorHint(
        id="undeclared",
        title=f"{_code(name)} is not declared",
        detail=f"Declare {_code(name)} before using it. If it is defined in another cell, run that cell first: "
        "only cells that ran successfully are shared with later cells.",
        line=line,
    )


def c_missing_brace(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    if not re.search(r"expected '\}' at end of input|expected declaration or statement at end of input|"
                     r"expected '\}'$|reached end of file while parsing", message):
        return None
    stripped = _strip_code(ctx.source)
    missing = stripped.count("{") - stripped.count("}")
    fixed = (ctx.source.rstrip("\n") + "\n" + "\n".join("}" * 1 for _ in range(missing))) if 0 < missing <= 5 else None
    return ErrorHint(
        id="missing-brace",
        title="A `{` is never closed",
        detail="The cell ends while a block is still open. Check that every `{` has a matching `}`; the editor "
        "highlights matching brackets when the caret is next to one.",
        line=line,
        fix=ErrorFix(label=f"Add {missing} closing brace{'s' if missing > 1 else ''} at the end", source=fixed) if fixed else None,
    )


def c_operator_stream(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    if "no match for 'operator<<'" not in message and "invalid operands to binary expression" not in message:
        return None
    if "operator<<" not in message and "ostream" not in message:
        return None
    return ErrorHint(
        id="cannot-print-type",
        title="`cout` cannot print this type directly",
        detail="Containers such as `vector` and your own structs have no `<<` operator. Print the elements in a "
        "loop, e.g. `for (auto &x : v) cout << x << ' ';`, or define `operator<<` for your type.",
        line=line,
    )


def c_type_mismatch(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    match = re.search(r"(?:invalid conversion|cannot convert) from '([^']+)' to '([^']+)'", message)
    if not match:
        match = re.search(r"cannot initialize a variable of type '([^']+)' with an \w+ of type '([^']+)'", message)
        if match:
            match_groups = (match.group(2), match.group(1))
        else:
            return None
    else:
        match_groups = (match.group(1), match.group(2))
    source_type, target_type = match_groups
    return ErrorHint(
        id="type-mismatch",
        title=f"Type mismatch: {_code(source_type)} used where {_code(target_type)} is expected",
        detail="Check the variable's declared type and the value assigned to it, or convert explicitly "
        "(for example `static_cast<int>(x)` or `stoi(text)` for strings).",
        line=line,
    )


def c_redefinition(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    match = re.search(r"(?:redefinition of|conflicting declaration of|redeclaration of) '?([^'\n]+?)'?(?:\n|$)", message)
    if not match:
        return None
    return ErrorHint(
        id="redefinition",
        title="Defined twice in this cell",
        detail="The same name is declared twice in one cell. Rename one of them or remove the duplicate. "
        "(Redefining something from an *earlier* cell is fine in CodeBook: the newer definition wins.)",
        line=line,
    )


def c_missing_return(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    if "control reaches end of non-void function" not in message and "non-void function does not return" not in message:
        return None
    return ErrorHint(
        id="missing-return",
        title="Function can finish without returning a value",
        detail="A function with a non-`void` return type must `return` a value on every path, including after "
        "loops and in the `else` branch.",
        line=line,
    )


def c_signedness(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    if "comparison of integer expressions of different signedness" not in message and "comparison of integers of different signs" not in message:
        return None
    return ErrorHint(
        id="signed-unsigned",
        title="Comparing a signed and an unsigned number",
        detail="`v.size()` is unsigned. Use `size_t i` for the loop counter, or compare with `(int)v.size()`.",
        line=line,
    )


def c_printf_format(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    match = re.search(r"format '(%\w+)' expects argument of type '([^']+)', but argument \d+ has type '([^']+)'", message)
    if not match:
        match = re.search(r"format specifies type '([^']+)' but the argument has type '([^']+)'", message)
        if not match:
            return None
        spec, actual = None, match.group(2)
    else:
        spec, actual = match.group(1), match.group(3)
    wanted = PRINTF_SPECIFIERS.get(actual.strip())
    fixed = None
    if spec and wanted and line:
        text = _line_at(ctx.source, line)
        if text.count(spec) == 1:
            fixed = _replace_line(ctx.source, line, text.replace(spec, wanted, 1))
    detail = "The `%` code in the format string must match the argument's type: `%d` int, `%ld` long, `%lld` long long, " \
             "`%zu` size_t, `%f` double (`%lf` in scanf), `%c` char, `%s` string."
    return ErrorHint(
        id="printf-format",
        title=f"Wrong format code for a {_code(actual)}" + (f": use {_code(wanted)}" if wanted else ""),
        detail=detail,
        line=line,
        fix=ErrorFix(label=f"Use {wanted}", source=fixed) if fixed else None,
    )


SMART_CHARACTERS = {"“": '"', "”": '"', "‘": "'", "’": "'", "–": "-", "—": "-", "\u00a0": " ", "\u200b": ""}


def c_stray_character(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    if not re.search(r"stray '\\\d+'|stray '[^']+' in program|non-ASCII characters are not allowed|illegal character", message):
        return None
    fixed = ctx.source
    for bad, good in SMART_CHARACTERS.items():
        fixed = fixed.replace(bad, good)
    return ErrorHint(
        id="smart-quotes",
        title="Unusual characters in the code",
        detail="This usually comes from copying code from a web page or document: curly quotes (“ ”), long dashes "
        "or invisible spaces. Retype them as plain `\"`, `'` and `-`.",
        line=line,
        fix=ErrorFix(label="Replace curly quotes and dashes", source=fixed) if fixed != ctx.source else None,
    )


def c_unterminated_string(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    if "missing terminating" not in message and "unclosed string literal" not in message and "unterminated string" not in message:
        return None
    return ErrorHint(
        id="unterminated-string",
        title="A string or character literal is not closed",
        detail="Close the text with a matching `\"` (or `'` for a single char) on the same line. Use `\\n` for a "
        "line break inside a string.",
        line=line,
    )


def c_else_without_if(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    clang_style = "expected expression" in message and _line_at(ctx.source, line).strip().startswith("else")
    if "'else' without a previous 'if'" not in message and not clang_style:
        return None
    return ErrorHint(
        id="else-without-if",
        title="`else` without a matching `if`",
        detail="Usually a stray `;` right after `if (...)`, or a missing `{ }` around an `if` body with several "
        "statements.",
        line=line,
    )


def c_undefined_reference(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    match = re.search(r"undefined reference to [`'](\w+)", message)
    if not match:
        return None
    name = match.group(1)
    if ctx.language == "c" and name in C_MATH_FUNCTIONS:
        return ErrorHint(
            id="link-math",
            title=f"{_code(name)} needs the math library (`-lm`)",
            detail="On Linux the C math functions live in a separate library. Add `-lm` to the linker flags in "
            "Build settings.",
            fix=ErrorFix(label="Add -lm to linker flags", action="link-flags", value="-lm"),
        )
    return ErrorHint(
        id="undefined-reference",
        title=f"{_code(name)} is declared but never defined",
        detail="The compiler found a declaration (prototype) but no body. Write the function's body, or run the "
        "cell that defines it first.",
    )


WINDOWS_STATUS = {
    3221225477: "segfault",  # 0xC0000005 access violation
    3221225725: "stack",  # 0xC00000FD stack overflow
    3221225620: "divzero",  # 0xC0000094 integer divide by zero
}
WINDOWS_STATUS.update({code - 2**32: kind for code, kind in list(WINDOWS_STATUS.items())})
POSIX_STATUS = {139: "segfault", -11: "segfault", 136: "divzero", -8: "divzero", 134: "abort", -6: "abort"}


def c_runtime_crash(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    if message != ctx.stderr:  # judge the whole program output, not single diagnostics
        return None
    text = ctx.stderr
    exception = re.search(r"(?:Unhandled C\+\+ exception|terminate called after throwing an instance of '[^']+'\)?\s*(?:what\(\))?):?\s*(.*)", text)
    if "_M_range_check" in text or "out_of_range" in text:
        return ErrorHint(
            id="out-of-range",
            title="Index out of range",
            detail="`.at(i)` or `substr` was called with a position past the end. Valid indexes are `0` to "
            "`size() - 1`; check loop bounds (`<` rather than `<=`).",
        )
    if "bad_alloc" in text:
        return ErrorHint(id="bad-alloc", title="Out of memory",
                         detail="The program tried to allocate more memory than is available, often from a huge "
                         "vector size or an endless `push_back` loop.")
    if "invalid_argument" in text and ("stoi" in text or "stol" in text or "stod" in text):
        return ErrorHint(id="stoi-invalid", title="`stoi` got text that is not a number",
                         detail="Check the string before converting, or catch `std::invalid_argument`.")
    kind = WINDOWS_STATUS.get(ctx.exit_code or 0) or POSIX_STATUS.get(ctx.exit_code or 0)
    if re.search(r"segmentation fault|access violation", text, re.I):
        kind = "segfault"
    if kind == "segfault":
        return ErrorHint(
            id="segfault",
            title="Crashed: invalid memory access (segmentation fault)",
            detail="Common causes: an array index outside its size, using a pointer that is `nullptr` or "
            "uninitialised, or reading past the end of a string. Print the indexes just before the crash to find it.",
        )
    if kind == "stack":
        return ErrorHint(
            id="stack-overflow",
            title="Crashed: stack overflow",
            detail="Almost always recursion without a working base case, so the function keeps calling itself. "
            "Very large local arrays can also do it; make them global or use `vector`.",
        )
    if kind == "divzero":
        return ErrorHint(id="divide-by-zero", title="Crashed: integer division by zero",
                         detail="A `/` or `%` had `0` on the right. Check the divisor before dividing.")
    if exception:
        return ErrorHint(id="uncaught-exception", title="An exception was thrown and not caught",
                         detail=f"Message: {_code(exception.group(1).strip()[:160] or 'unknown')}. Wrap the code in "
                         "`try { ... } catch (const exception &e) { cerr << e.what(); }` to handle it.")
    return None


# --------------------------------------------------------------------------
# Java rules
# --------------------------------------------------------------------------


def java_missing_semicolon(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    if not message.startswith("';' expected") and "error: ';' expected" not in message:
        return None
    fixed = None
    text = _line_at(ctx.source, line)
    if line and text.strip() and not text.rstrip().endswith((";", "{", "}", ",")):
        fixed = _replace_line(ctx.source, line, text.rstrip() + ";")
    return ErrorHint(
        id="missing-semicolon",
        title="Missing semicolon",
        detail="Every Java statement ends with `;`.",
        line=line,
        fix=ErrorFix(label="Add the missing ;", source=fixed) if fixed else None,
    )


def java_cannot_find_symbol(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    if "cannot find symbol" not in message and "does not exist" not in message:
        return None
    match = re.search(r"symbol:\s+(variable|method|class)\s+(\w+)", message)
    package = re.search(r"package (\w+) does not exist", message)
    if not match and not package:
        return None
    kind, name = (match.group(1), match.group(2)) if match else ("package", package.group(1))
    if kind == "class" and name in JAVA_IMPORTS:
        statement = f"import {JAVA_IMPORTS[name]}.{name};"
        return ErrorHint(
            id="missing-import",
            title=f"{_code(name)} needs {_code(statement)}",
            detail=f"{_code(name)} is in a package that is not imported by default.",
            line=line,
            fix=ErrorFix(label=f"Add {statement}", source=_insert_top(ctx.source, statement, JAVA_IMPORT_RE)),
        )
    candidates = _identifiers(ctx.all_sources) | set(JAVA_COMMON_NAMES)
    suggestion = _closest(name, candidates - {name})
    if suggestion:
        fixed = _replace_word_on_line(ctx.source, line, name, suggestion)
        return ErrorHint(
            id="undeclared-typo",
            title=f"Unknown {kind} {_code(name)}. Did you mean {_code(suggestion)}?",
            detail="Java names are case-sensitive: `String`, `System` and class names start with a capital letter.",
            line=line,
            fix=ErrorFix(label=f"Use {suggestion}", source=fixed) if fixed else None,
        )
    what = {"variable": "variable", "method": "method", "class": "class", "package": "name"}[kind]
    return ErrorHint(
        id="undeclared",
        title=f"Unknown {what} {_code(name)}",
        detail=f"Declare {_code(name)} before using it. If it is defined in another cell, run that cell first; "
        "check spelling and capitalisation.",
        line=line,
    )


JAVA_COMPILE_RULES: list[tuple[str, str, str, str]] = [
    (r"possible lossy conversion from (\w+) to (\w+)", "lossy-conversion", "Converting {0} to {1} can lose data",
     "Java will not narrow numbers silently. Cast explicitly, e.g. `(int) x`, or use `Math.round(x)` to round."),
    (r"incompatible types: String cannot be converted to (int|long|double)", "string-to-number",
     "Text cannot be used as a number", "Convert it first: `Integer.parseInt(s)`, `Long.parseLong(s)` or "
     "`Double.parseDouble(s)`."),
    (r"incompatible types: (\w+) cannot be converted to String", "number-to-string", "A {0} is not a String",
     "Convert it with `String.valueOf(x)` or `\"\" + x`."),
    (r"incompatible types: ([\w<>\[\]]+) cannot be converted to ([\w<>\[\]]+)", "incompatible-types",
     "Type mismatch: {0} used where {1} is expected", "Check the declared type of the variable or the value you "
     "assign/return."),
    (r"missing return statement", "missing-return", "Method can finish without returning a value",
     "Every path of a non-`void` method must `return` a value, including after loops."),
    (r"variable (\w+) might not have been initialized", "uninitialized", "{0} may be used before it has a value",
     "Give it an initial value where it is declared, e.g. `int {0} = 0;`."),
    (r"unreported exception ([\w.]+); must be caught or declared to be thrown", "checked-exception",
     "{0} must be handled", "Wrap the call in `try {{ ... }} catch ({0} e) {{ ... }}`, or add `throws {0}` to the "
     "method."),
    (r"non-static (?:method|variable) (\w+).* cannot be referenced from a static context", "static-context",
     "{0} needs an object", "Create an instance first (`new MyClass().{0}`) or declare it `static`."),
    (r"class, interface, enum, or record expected", "stray-brace", "Code outside a class",
     "There is probably an extra `}` that closes a class too early."),
    (r"bad operand types for binary operator '(.+?)'", "bad-operands", "Operator {0} cannot be used with these types",
     "Check both sides' types. Compare strings with `a.equals(b)`, not `==`."),
    (r"unclosed string literal", "unterminated-string", "A string is not closed",
     "Close it with `\"` on the same line."),
]

JAVA_RUNTIME_RULES: list[tuple[str, str, str, str]] = [
    (r"ArrayIndexOutOfBoundsException: Index (-?\d+) out of bounds for length (\d+)", "array-index",
     "Index {0} is outside the array (length {1})", "Valid indexes are `0` to `length - 1`. Check loop bounds: use "
     "`i < arr.length`, not `<=`."),
    (r"StringIndexOutOfBoundsException", "string-index", "Position outside the string",
     "`charAt`/`substring` positions must be between `0` and `length() - 1`."),
    (r"IndexOutOfBoundsException: Index (-?\d+) out of bounds for length (\d+)", "list-index",
     "Index {0} is outside the list (size {1})", "Valid indexes are `0` to `size() - 1`."),
    (r"NullPointerException", "null-pointer", "Used something that is null",
     "A variable or field holds `null` (it was never assigned an object). Initialise it, e.g. "
     "`list = new ArrayList<>()`, or check `if (x != null)`."),
    (r"ArithmeticException: / by zero", "divide-by-zero", "Division by zero",
     "Check that the divisor is not `0` before dividing."),
    (r"NumberFormatException: For input string: \"(.*?)\"", "number-format", "\"{0}\" is not a number",
     "Validate the text before `Integer.parseInt`, or catch `NumberFormatException`."),
    (r"InputMismatchException", "input-mismatch", "Input has the wrong type",
     "`Scanner.nextInt()` read something that is not an int. Check the input you typed."),
    (r"NoSuchElementException", "no-input", "No more input to read",
     "The cell asked `Scanner` for more input than was given. Type the input in the cell's terminal or input box."),
    (r"StackOverflowError", "stack-overflow", "Stack overflow",
     "Almost always recursion without a working base case."),
    (r"OutOfMemoryError", "out-of-memory", "Out of memory", "A collection or array grew too large; check loops "
     "that keep adding elements."),
    (r"ConcurrentModificationException", "concurrent-modification", "List changed while looping over it",
     "Use an `Iterator` and `it.remove()`, or `list.removeIf(...)`, instead of removing inside a for-each loop."),
    (r"ClassCastException: class ([\w.$]+) cannot be cast to class ([\w.$]+)", "class-cast",
     "Cannot cast {0} to {1}", "The object is not of the type you cast it to. Check with `instanceof` first."),
]


def _table_rule(rules: list[tuple[str, str, str, str]]) -> Rule:
    def rule(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
        for pattern, rule_id, title, detail in rules:
            match = re.search(pattern, message)
            if match:
                groups = [_code(group) for group in match.groups()]
                plain = list(match.groups())
                return ErrorHint(
                    id=rule_id,
                    title=title.format(*groups) if groups else title,
                    detail=detail.format(*plain) if plain else detail,
                    line=line,
                )
        return None

    return rule


# --------------------------------------------------------------------------
# Python rules
# --------------------------------------------------------------------------


def py_name_error(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    match = re.search(r"NameError: name '(\w+)' is not defined(?:\. Did you mean: '(\w+)'\?)?", message)
    if not match:
        return None
    name, suggested = match.group(1), match.group(2)
    statement = None
    if name in PY_ALIASES:
        statement = PY_ALIASES[name]
    elif name in PY_MODULES:
        statement = f"import {name}"
    elif name in PY_FROM_IMPORTS:
        statement = f"from {PY_FROM_IMPORTS[name]} import {name}"
    if statement:
        return ErrorHint(
            id="missing-import",
            title=f"{_code(name)} needs {_code(statement)}",
            detail="Import it in this cell or any earlier cell; imports stay available until the kernel restarts.",
            line=line,
            fix=ErrorFix(label=f"Add {statement}", source=_add_python_import(ctx.source, statement)),
        )
    suggestion = suggested or _closest(name, _identifiers(ctx.all_sources) - {name})
    if suggestion:
        fixed = _replace_word_on_line(ctx.source, line, name, suggestion)
        return ErrorHint(
            id="undeclared-typo",
            title=f"{_code(name)} is not defined. Did you mean {_code(suggestion)}?",
            detail="Python names are case-sensitive.",
            line=line,
            fix=ErrorFix(label=f"Use {suggestion}", source=fixed) if fixed else None,
        )
    return ErrorHint(
        id="undeclared",
        title=f"{_code(name)} is not defined",
        detail=f"Assign {_code(name)} before using it. If another cell defines it, run that cell first (all cells "
        "share one kernel, and restarting the kernel clears everything).",
        line=line,
    )


def py_module_not_found(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    match = re.search(r"ModuleNotFoundError: No module named '([\w.]+)'", message)
    if not match:
        return None
    module = match.group(1).split(".")[0]
    known = PY_MODULES | set(POPULAR_PY_PACKAGES)
    if module not in known and module not in PIP_NAMES:
        suggestion = _closest(module, known)
        if suggestion:
            fixed = _replace_word_on_line(ctx.source, line, module, suggestion)
            return ErrorHint(
                id="module-typo",
                title=f"No module {_code(module)}. Did you mean {_code(suggestion)}?",
                detail="Module names must be spelled exactly.",
                line=line,
                fix=ErrorFix(label=f"Use {suggestion}", source=fixed) if fixed else None,
            )
    package = PIP_NAMES.get(module, module)
    return ErrorHint(
        id="pip-install",
        title=f"{_code(module)} is not installed",
        detail=f"Install it into this notebook's Python with {_code(f'%pip install {package}')}, then run the cell "
        "again." + (f" (The package is called {_code(package)}, not {_code(module)}.)" if package != module else ""),
        line=line,
        fix=ErrorFix(label=f"Install {package}", action="pip-install", value=package),
    )


def py_syntax(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    if "SyntaxError" not in message and "IndentationError" not in message and "TabError" not in message:
        return None
    text = _line_at(ctx.source, line)
    if "expected ':'" in message:
        fixed = _replace_line(ctx.source, line, text.rstrip() + ":") if line and not text.rstrip().endswith(":") else None
        return ErrorHint(id="missing-colon", title="Missing `:`",
                         detail="Lines that start a block (`if`, `for`, `while`, `def`, `class`, `else`) end with `:`.",
                         line=line, fix=ErrorFix(label="Add the missing :", source=fixed) if fixed else None)
    if "Missing parentheses in call to 'print'" in message:
        match = re.match(r"^(\s*)print\s+(.+?)\s*$", text)
        fixed = _replace_line(ctx.source, line, f"{match.group(1)}print({match.group(2)})") if match and line else None
        return ErrorHint(id="print-parentheses", title="`print` needs parentheses in Python 3",
                         detail="Write `print(x)` instead of `print x`.", line=line,
                         fix=ErrorFix(label="Add parentheses", source=fixed) if fixed else None)
    if "expected an indented block" in message:
        fixed = _replace_line(ctx.source, line, "    " + text) if line and text.strip() else None
        return ErrorHint(id="expected-indent", title="This line must be indented",
                         detail="The body of `if`, `for`, `def` and similar blocks is indented (4 spaces) under the "
                         "line ending with `:`.", line=line,
                         fix=ErrorFix(label="Indent this line", source=fixed) if fixed else None)
    if "unexpected indent" in message:
        fixed = _replace_line(ctx.source, line, text.lstrip()) if line else None
        return ErrorHint(id="unexpected-indent", title="Unexpected indentation",
                         detail="This line is indented but is not inside a block. Remove the leading spaces, or "
                         "check that the line above ends with `:`.", line=line,
                         fix=ErrorFix(label="Remove the indentation", source=fixed) if fixed else None)
    if "TabError" in message or "unindent does not match" in message:
        fixed = ctx.source.replace("\t", "    ")
        return ErrorHint(id="mixed-indentation", title="Indentation is inconsistent",
                         detail="Tabs and spaces are mixed, or a line is indented by a different amount than the "
                         "block it belongs to. Use 4 spaces everywhere.", line=line,
                         fix=ErrorFix(label="Replace tabs with spaces", source=fixed) if fixed != ctx.source else None)
    if re.search(r"'\(' was never closed|'\[' was never closed|'\{' was never closed", message):
        return ErrorHint(id="unclosed-bracket", title="A bracket is never closed",
                         detail="Every `(`, `[` and `{` needs a matching closing bracket.", line=line)
    if "unterminated string literal" in message or "EOL while scanning string literal" in message or "unterminated triple-quoted" in message:
        return ErrorHint(id="unterminated-string", title="A string is not closed",
                         detail="Close the text with the same quote it starts with.", line=line)
    comparison = re.match(r"^(\s*(?:if|elif|while)\s+.*?[^=!<>])=([^=].*)$", text)
    if "Maybe you meant '=='" in message or ("cannot assign to" in message and comparison):
        fixed = _replace_line(ctx.source, line, f"{comparison.group(1)}=={comparison.group(2)}") if comparison and line else None
        return ErrorHint(id="assign-vs-compare", title="`=` used where `==` was meant",
                         detail="`=` assigns a value; `==` compares two values.", line=line,
                         fix=ErrorFix(label="Use ==", source=fixed) if fixed else None)
    return ErrorHint(id="syntax", title="Python could not parse this line",
                     detail="Check the line it points to and the line before it for a missing bracket, quote, comma "
                     "or colon.", line=line)


PY_RUNTIME_RULES: list[tuple[str, str, str, str]] = [
    (r"can only concatenate str \(not \"(\w+)\"\) to str", "str-concat", "Text joined with a value of type {0}",
     "Convert it first: `\"Total: \" + str(n)`, or use an f-string: `f\"Total: {{n}}\"`."),
    (r"unsupported operand type\(s\) for [^:]+: '(\w+)' and '(\w+)'", "operand-types", "Cannot combine a {0} and a {1}",
     "If one of them came from `input()`, it is text: convert it with `int(...)` or `float(...)`."),
    (r"'(<|>|<=|>=)' not supported between instances of '(\w+)' and '(\w+)'", "compare-types",
     "Cannot compare a {1} with a {2}", "Values read with `input()` are strings; convert them with `int(...)`."),
    (r"'NoneType' object is not (subscriptable|iterable)", "none-value", "Used `None` as a value",
     "A function returned `None` (e.g. `list.sort()` sorts in place and returns `None`; use `sorted(...)`), or a "
     "function is missing a `return`."),
    (r"'NoneType' object has no attribute '(\w+)'", "none-attribute", "`None` has no {0}",
     "The variable is `None`, often because a function did not `return` anything."),
    (r"(\w+)\(\) takes (\d+) positional arguments? but (\d+) (?:were|was) given", "argument-count",
     "{0}() got the wrong number of arguments", "Check the call. For methods, the first parameter must be `self`."),
    (r"'(int|float|str|list|dict)' object is not callable", "shadowed-builtin", "A value of type {0} is called like a function",
     "A variable probably reuses a built-in name (e.g. `sum = 0` then `sum(...)`). Notebook state persists, so "
     "rename the variable and restart the kernel."),
    (r"'str' object does not support item assignment", "immutable-str", "Strings cannot be changed in place",
     "Build a new string instead, e.g. `s = s[:i] + c + s[i + 1:]`, or use a list of characters."),
    (r"IndexError: (list|string|tuple) index out of range", "index-range", "Index past the end of the {0}",
     "Valid indexes are `0` to `len(x) - 1`. Check loop bounds and empty lists."),
    (r"KeyError: (.+)", "key-error", "Key {0} is not in the dictionary",
     "Use `d.get(key)` (returns `None` when missing), check `if key in d`, or use `collections.defaultdict`."),
    (r"ZeroDivisionError", "divide-by-zero", "Division by zero", "Check the divisor before dividing."),
    (r"invalid literal for int\(\) with base 10: '(.*?)'", "int-parse", "'{0}' is not a whole number",
     "Strip spaces with `.strip()`, use `float(...)` for decimals, or validate the text before converting."),
    (r"could not convert string to float: '(.*?)'", "float-parse", "'{0}' is not a number",
     "Validate the text before converting."),
    (r"AttributeError: '(\w+)' object has no attribute '(\w+)'", "no-attribute", "A {0} has no {1}",
     "Check the spelling. Common mix-ups: lists use `append` (not `push`), strings use `in` (not `contains`), and "
     "dicts use `in` (not `has_key`)."),
    (r"RecursionError", "recursion", "Too much recursion",
     "The function keeps calling itself. Check the base case."),
    (r"FileNotFoundError: \[Errno 2\] No such file or directory: '(.*?)'", "file-not-found", "File {0} not found",
     "Relative paths start from the notebooks folder (run `%pwd` to see it). Use a full path or move the file there."),
    (r"EOFError: EOF when reading a line", "no-input", "`input()` got no input",
     "Type the input into the cell's terminal or input box before running."),
    (r"UnboundLocalError: (?:local variable|cannot access local variable) '(\w+)'", "unbound-local",
     "{0} is assigned inside the function", "Assigning to a name makes it local. Add `global {0}` (or `nonlocal`) "
     "at the top of the function, or pass it as an argument."),
    (r"ImportError: cannot import name '(\w+)' from '([\w.]+)'", "import-name", "{1} has no {0}",
     "Check the spelling and the package version."),
]


# --------------------------------------------------------------------------
# Shared rules
# --------------------------------------------------------------------------


def timeout_rule(ctx: _Context, message: str, line: int | None, column: int | None) -> ErrorHint | None:
    if not re.search(r"timed out after|Execution timed out|time limit", message, re.I):
        return None
    return ErrorHint(
        id="timeout",
        title="The cell ran too long and was stopped",
        detail="Usually an infinite loop: check that the loop condition eventually becomes false (the counter "
        "changes in the right direction). Very slow algorithms on big inputs can also hit the limit.",
    )


RULES: dict[str, list[Rule]] = {
    "cpp": [c_missing_semicolon, c_undeclared, c_missing_brace, c_operator_stream, c_type_mismatch, c_redefinition,
            c_printf_format, c_stray_character, c_unterminated_string, c_else_without_if, c_undefined_reference,
            c_missing_return, c_signedness, c_runtime_crash, timeout_rule],
    "c": [c_missing_semicolon, c_undeclared, c_missing_brace, c_type_mismatch, c_redefinition, c_printf_format,
          c_stray_character, c_unterminated_string, c_else_without_if, c_undefined_reference, c_missing_return,
          c_runtime_crash, timeout_rule],
    "java": [java_missing_semicolon, java_cannot_find_symbol, c_missing_brace, _table_rule(JAVA_COMPILE_RULES),
             _table_rule(JAVA_RUNTIME_RULES), c_stray_character, timeout_rule],
    "python": [py_module_not_found, py_name_error, py_syntax, _table_rule(PY_RUNTIME_RULES), timeout_rule],
}


def explain_error(request: ExplainErrorRequest) -> list[ErrorHint]:
    ctx = _Context(request)
    hints: list[ErrorHint] = []
    seen: set[tuple[str, int | None]] = set()
    for message, line, column in ctx.messages():
        for rule in RULES[ctx.language]:
            try:
                hint = rule(ctx, message, line, column)
            except Exception:  # noqa: BLE001 - a broken rule must never break the cell
                hint = None
            if hint is None:
                continue
            key = (hint.id, hint.line)
            if key in seen or any(existing.id == hint.id for existing in hints):
                continue
            seen.add(key)
            hints.append(hint)
            break  # one hint per message: the first matching rule is the most specific
        if len(hints) >= MAX_HINTS:
            break
    return hints


__all__ = ["explain_error"]
