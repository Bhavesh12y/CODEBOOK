"""Code completion for C and C++ cells.

Two engines:

* **clangd** (when installed): the notebook is synthesized into one source
  file exactly as for execution, the cursor is mapped through the ``#line``
  directives, and clangd answers over LSP.  Results know about headers,
  overloads and members.
* **notebook symbols** (always available): functions, variables, types and
  struct members declared anywhere in the notebook, plus keywords and common
  standard-library names, with member completion after ``.`` / ``->``.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path
from typing import Any, Callable

from app.config import Settings
from app.execution import c_source, cpp_source
from app.execution.process_utils import new_process_group_kwargs, terminate_process_tree
from app.execution.source_utils import strip_comments
from app.execution.toolchain import ToolchainDetector
from app.models.execution import CompletionItem, CompletionRequest, CompletionResponse, ExecutionCell

MAX_ITEMS = 300
LSP_TIMEOUT = 6.0

C_KEYWORDS = (
    "auto break case char const continue default do double else enum extern float for goto if inline int long "
    "register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while "
    "bool true false NULL"
).split()
CPP_KEYWORDS = C_KEYWORDS + (
    "alignas alignof catch class constexpr const_cast decltype delete dynamic_cast explicit export friend mutable "
    "namespace new noexcept nullptr operator private protected public reinterpret_cast static_assert static_cast "
    "template this throw try typeid typename using virtual override final"
).split()
C_LIBRARY = (
    "printf scanf puts putchar getchar fgets fputs fprintf fscanf sprintf snprintf sscanf fopen fclose fread fwrite "
    "malloc calloc realloc free memset memcpy memmove memcmp strlen strcpy strncpy strcat strncat strcmp strncmp "
    "strchr strrchr strstr strtok atoi atof atol strtol strtod abs labs rand srand time clock exit qsort bsearch "
    "sqrt pow fabs floor ceil round sin cos tan log log10 exp isdigit isalpha isspace isupper islower toupper tolower "
    "size_t FILE stdin stdout stderr EOF INT_MAX INT_MIN"
).split()
CPP_LIBRARY = C_LIBRARY + (
    "std cout cin cerr endl string vector map unordered_map set unordered_set multiset multimap pair make_pair tuple "
    "make_tuple deque queue priority_queue stack list array bitset optional variant function shared_ptr unique_ptr "
    "make_shared make_unique sort stable_sort reverse max min swap accumulate find find_if count count_if "
    "lower_bound upper_bound binary_search fill iota unique next_permutation prev_permutation min_element "
    "max_element transform for_each all_of any_of none_of getline to_string stoi stol stoll stod numeric_limits "
    "begin end size_t int64_t uint64_t greater less hash ios_base ostringstream istringstream stringstream "
    "fixed setprecision setw"
).split()
CONTAINER_MEMBERS = {
    "vector": "push_back pop_back emplace_back size empty clear begin end rbegin rend front back at insert erase reserve resize capacity data assign swap".split(),
    "string": "size length empty clear substr find rfind append push_back pop_back insert erase replace compare c_str data begin end front back at find_first_of find_last_of".split(),
    "map": "insert emplace find count erase begin end size empty clear at lower_bound upper_bound contains".split(),
    "set": "insert emplace find count erase begin end size empty clear lower_bound upper_bound contains".split(),
    "deque": "push_back push_front pop_back pop_front emplace_back emplace_front size empty clear front back at begin end".split(),
    "queue": "push pop front back size empty emplace".split(),
    "stack": "push pop top size empty emplace".split(),
    "priority_queue": "push pop top size empty emplace".split(),
    "list": "push_back push_front pop_back pop_front size empty clear front back begin end insert erase sort reverse".split(),
    "pair": "first second".split(),
    "array": "size empty front back at begin end fill data".split(),
}
for _alias, _base in (("unordered_map", "map"), ("multimap", "map"), ("unordered_set", "set"), ("multiset", "set")):
    CONTAINER_MEMBERS[_alias] = CONTAINER_MEMBERS[_base]
CONTROL_WORDS = {"if", "for", "while", "switch", "return", "sizeof", "catch", "else", "do", "case", "new", "delete"}

TYPE_DECL_RE = re.compile(r"\b(?:struct|class|union|enum(?:\s+class)?)\s+([A-Za-z_]\w*)")
TYPEDEF_RE = re.compile(r"\btypedef\b[^;{]*?\b([A-Za-z_]\w*)\s*;|\busing\s+([A-Za-z_]\w*)\s*=")
FUNCTION_RE = re.compile(r"^[ \t]*(?:template\s*<[^>]*>\s*)?(?:[\w:<>,]+[\s*&]+)+([A-Za-z_]\w*)\s*\(([^;{}]*)\)\s*(?:const\s*)?(?:noexcept\s*)?\{", re.MULTILINE)
VARIABLE_RE = re.compile(
    r"\b((?:const\s+|static\s+|unsigned\s+|signed\s+|long\s+)*(?:std::)?[A-Za-z_]\w*(?:\s*<[^;=(){}]*>)?)\s*[*&]*\s*"
    r"([A-Za-z_]\w*)\s*(?=[=;\[({,)])"
)
MEMBER_CONTEXT_RE = re.compile(r"([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*(?:\.|->)\s*(\w*)$")
STRUCT_BODY_RE = re.compile(r"\b(?:struct|class|union)\s+([A-Za-z_]\w*)[^{;]*\{")


# ---------------------------------------------------------------- symbols
def _struct_members(code: str) -> dict[str, list[tuple[str, str]]]:
    members: dict[str, list[tuple[str, str]]] = {}
    for match in STRUCT_BODY_RE.finditer(code):
        name = match.group(1)
        depth, index, start = 1, match.end(), match.end()
        while index < len(code) and depth:
            if code[index] == "{":
                depth += 1
            elif code[index] == "}":
                depth -= 1
            index += 1
        body = code[start : index - 1]
        # Only the struct's own level, not nested function bodies.
        flat, depth = [], 0
        for ch in body:
            if ch == "{":
                depth += 1
                continue
            if ch == "}":
                depth -= 1
                flat.append(";")
                continue
            if depth == 0:
                flat.append(ch)
        flat_text = "".join(flat)
        found: list[tuple[str, str]] = []
        for fn in re.finditer(r"([A-Za-z_]\w*)\s*\([^;]*\)", flat_text):
            if fn.group(1) not in CONTROL_WORDS and fn.group(1) != name:
                found.append((fn.group(1), "function"))
        for var in VARIABLE_RE.finditer(flat_text):
            if var.group(2) not in CONTROL_WORDS and var.group(1) not in ("public", "private", "protected", "return"):
                found.append((var.group(2), "field"))
        members[name] = found
    return members


def _declared_type(code: str, name: str) -> str | None:
    pattern = re.compile(r"\b((?:std::)?[A-Za-z_]\w*)\s*(?:<[^;=(){}]*>)?\s*[*&]*\s*\b" + re.escape(name) + r"\b\s*(?=[=;\[({,)])")
    found = None
    for match in pattern.finditer(code):
        candidate = match.group(1).replace("std::", "")
        if candidate not in CONTROL_WORDS and candidate not in ("return", "const", "static"):
            found = candidate
    return found


def notebook_symbol_completion(request: CompletionRequest, language: str) -> list[CompletionItem]:
    prior = [c.source for c in request.cells if c.type == "code" and c.id != request.cellId]
    code = strip_comments("\n".join(prior + [request.code]))
    lines = request.code.split("\n")
    current = lines[request.line - 1] if 0 < request.line <= len(lines) else ""
    before = current[: max(0, request.column - 1)]
    word = re.search(r"\w*$", before).group(0)

    items: dict[str, CompletionItem] = {}

    def add(label: str, kind: str, detail: str | None = None) -> None:
        if label and label not in items and label.lower().startswith(word.lower()) and len(items) < MAX_ITEMS:
            items[label] = CompletionItem(label=label, kind=kind, detail=detail)

    struct_members = _struct_members(code)
    member = MEMBER_CONTEXT_RE.search(before)
    if member:
        type_name = _declared_type(code, member.group(1))
        if type_name in struct_members:
            for label, kind in struct_members[type_name]:
                add(label, kind, type_name)
        elif type_name in CONTAINER_MEMBERS:
            for label in CONTAINER_MEMBERS[type_name]:
                add(label, "function", f"std::{type_name}")
        else:
            for type_members in struct_members.values():
                for label, kind in type_members:
                    add(label, kind)
            for names in CONTAINER_MEMBERS.values():
                for label in names:
                    add(label, "function")
        return list(items.values())

    if re.search(r"std::\w*$", before):
        for label in CPP_LIBRARY:
            add(label, "function" if label.islower() else "class", "std")
        return list(items.values())

    for match in TYPE_DECL_RE.finditer(code):
        add(match.group(1), "class")
    for match in TYPEDEF_RE.finditer(code):
        add(match.group(1) or match.group(2), "class")
    for match in FUNCTION_RE.finditer(code):
        if match.group(1) not in CONTROL_WORDS and not match.group(1).startswith("__"):
            add(match.group(1), "function", f"{match.group(1)}({match.group(2).strip()})")
    for match in VARIABLE_RE.finditer(code):
        name, type_text = match.group(2), match.group(1)
        if name in CONTROL_WORDS or type_text in CONTROL_WORDS or type_text in ("return", "else", "case", "goto"):
            continue
        add(name, "variable", type_text.strip())
    for label in CPP_KEYWORDS if language == "cpp" else C_KEYWORDS:
        add(label, "keyword")
    for label in CPP_LIBRARY if language == "cpp" else C_LIBRARY:
        add(label, "function" if label.islower() else "constant")
    return list(items.values())


# -------------------------------------------------------------------- LSP
class LspClient:
    """Minimal JSON-RPC-over-stdio client (enough for completion)."""

    def __init__(self, command: list[str], root: Path, timeout: float = 20.0) -> None:
        self.process = subprocess.Popen(
            command,
            cwd=str(root),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            **new_process_group_kwargs(),  # type: ignore[arg-type]
        )
        self._next_id = 0
        self._pending: dict[int, "queue_t"] = {}
        self._lock = threading.Lock()
        self._write_lock = threading.Lock()
        threading.Thread(target=self._reader, daemon=True).start()
        result = self.request(
            "initialize",
            {
                "processId": os.getpid(),
                "rootUri": root.as_uri(),
                "capabilities": {"textDocument": {"completion": {"completionItem": {"snippetSupport": False}}}},
            },
            timeout=timeout,
        )
        if result is None:
            self.close()
            raise RuntimeError("Language server did not initialize.")
        self.notify("initialized", {})

    @property
    def alive(self) -> bool:
        return self.process.poll() is None

    def _reader(self) -> None:
        stream = self.process.stdout
        assert stream is not None
        while True:
            headers: dict[str, str] = {}
            while True:
                line = stream.readline()
                if not line:
                    self._fail_all()
                    return
                line = line.decode("ascii", errors="replace").strip()
                if not line:
                    break
                key, _, value = line.partition(":")
                headers[key.strip().lower()] = value.strip()
            try:
                length = int(headers.get("content-length", "0"))
            except ValueError:
                continue
            body = stream.read(length)
            try:
                message = json.loads(body.decode("utf-8", errors="replace"))
            except ValueError:
                continue
            if "id" in message and ("result" in message or "error" in message):
                with self._lock:
                    waiter = self._pending.pop(message["id"], None)
                if waiter is not None:
                    waiter.put(message)

    def _fail_all(self) -> None:
        with self._lock:
            waiters = list(self._pending.values())
            self._pending.clear()
        for waiter in waiters:
            waiter.put({"error": {"message": "language server exited"}})

    def _write(self, payload: dict[str, Any]) -> None:
        data = json.dumps(payload).encode("utf-8")
        header = f"Content-Length: {len(data)}\r\n\r\n".encode("ascii")
        with self._write_lock:
            assert self.process.stdin is not None
            self.process.stdin.write(header + data)
            self.process.stdin.flush()

    def notify(self, method: str, params: dict[str, Any]) -> None:
        try:
            self._write({"jsonrpc": "2.0", "method": method, "params": params})
        except OSError:
            pass

    def request(self, method: str, params: dict[str, Any], timeout: float = LSP_TIMEOUT) -> Any:
        import queue

        waiter: "queue.Queue[dict[str, Any]]" = queue.Queue(maxsize=1)
        with self._lock:
            self._next_id += 1
            request_id = self._next_id
            self._pending[request_id] = waiter
        try:
            self._write({"jsonrpc": "2.0", "id": request_id, "method": method, "params": params})
            reply = waiter.get(timeout=timeout)
        except (OSError, Exception):
            with self._lock:
                self._pending.pop(request_id, None)
            return None
        if "error" in reply:
            return None
        return reply.get("result")

    def close(self) -> None:
        terminate_process_tree(self.process)


queue_t = Any  # typing alias for the pending-request queues

LSP_KINDS = {
    2: "function", 3: "function", 4: "function", 5: "field", 6: "variable", 7: "class", 8: "class",
    9: "module", 10: "field", 13: "class", 14: "keyword", 20: "constant", 21: "constant", 22: "class", 25: "class",
}


def map_cell_position(generated: str, cell_filename: str, cell_source: str, line: int, column: int) -> tuple[int, int] | None:
    """Translate a 1-based (line, column) in a cell to a 0-based LSP position
    in the synthesized source, using its ``#line`` directives."""
    cell_lines = cell_source.split("\n")
    original = cell_lines[line - 1] if 0 < line <= len(cell_lines) else ""
    current_file, current_line = "", 1
    for index, text in enumerate(generated.split("\n")):
        directive = re.match(r'\s*#line\s+(\d+)\s+"([^"]+)"', text)
        if directive:
            current_line, current_file = int(directive.group(1)), directive.group(2)
            continue
        if current_file == cell_filename and current_line == line:
            offset = len(text) - len(original) if original and text.endswith(original) else max(0, text.find(original.strip()))
            return index, offset + max(0, column - 1)
        current_line += 1
    return None


def find_clangd() -> str | None:
    explicit = os.environ.get("CLANGD_PATH")
    if explicit and Path(explicit).exists():
        return explicit
    found = shutil.which("clangd")
    if found:
        return found
    candidates = [
        r"C:\Program Files\LLVM\bin\clangd.exe",
        r"C:\msys64\ucrt64\bin\clangd.exe",
        r"C:\msys64\clang64\bin\clangd.exe",
        "/opt/homebrew/opt/llvm/bin/clangd",
        "/usr/local/opt/llvm/bin/clangd",
        "/usr/bin/clangd",
    ]
    return next((c for c in candidates if Path(c).exists()), None)


class CFamilyCompleter:
    def __init__(self, settings: Settings, toolchain_detector: ToolchainDetector, clangd_finder: Callable[[], str | None] = find_clangd) -> None:
        self.settings = settings
        self.toolchain_detector = toolchain_detector
        self._find_clangd = clangd_finder
        self._clients: dict[str, tuple[LspClient, Path, dict[str, int]]] = {}
        self._lock = threading.Lock()
        self._disabled: set[str] = set()

    def clangd_command(self, clangd: str, driver: str | None) -> list[str]:
        command = [clangd, "--log=error", "--background-index=false", "--header-insertion=never", "--pch-storage=memory", "--limit-results=200"]
        if driver:
            # Lets clangd ask GCC/MinGW for its system include folders.
            command.append(f"--query-driver={Path(driver).as_posix()}")
        return command

    def _client(self, language: str, request: CompletionRequest) -> tuple[LspClient, Path, dict[str, int]] | None:
        if language in self._disabled:
            return None
        with self._lock:
            existing = self._clients.get(language)
            if existing and existing[0].alive:
                return existing
            clangd = self._find_clangd()
            if not clangd:
                self._disabled.add(language)
                return None
            root = Path(tempfile.gettempdir()) / "codebook-clangd" / language
            root.mkdir(parents=True, exist_ok=True)
            toolchain = self.toolchain_detector.detect(language)
            driver = toolchain.path or ("g++" if language == "cpp" else "gcc")
            options = request.options
            standard = (options.standard if options and options.standard else None) or (
                self.settings.cpp_standard if language == "cpp" else self.settings.c_standard
            )
            source_name = "main.cpp" if language == "cpp" else "main.c"
            flags = (options.extraFlags if options else "") or ""
            command_text = f'"{driver}" -std={standard} {flags} -c {source_name}'
            (root / "compile_commands.json").write_text(
                json.dumps([{"directory": str(root), "command": command_text, "file": str(root / source_name)}]), encoding="utf-8"
            )
            (root / source_name).write_text("", encoding="utf-8")
            command = self.clangd_command(clangd, toolchain.path)
            try:
                client = LspClient(command, root)
            except (OSError, RuntimeError):
                self._disabled.add(language)
                return None
            entry = (client, root / source_name, {"version": 0})
            self._clients[language] = entry
            return entry

    def _clangd_complete(self, language: str, request: CompletionRequest) -> list[CompletionItem] | None:
        entry = self._client(language, request)
        if entry is None:
            return None
        client, path, state = entry
        cells = [
            ExecutionCell(id=c.id, type=c.type, source=c.source, committed=True)
            for c in request.cells
            if c.id != request.cellId
        ]
        target = ExecutionCell(id=request.cellId, source=request.code, committed=False)
        ordered: list[ExecutionCell] = []
        inserted = False
        for cell in request.cells:
            if cell.id == request.cellId:
                ordered.append(target)
                inserted = True
            else:
                ordered.append(next(c for c in cells if c.id == cell.id))
        if not inserted:
            ordered.append(target)
        try:
            if language == "cpp":
                generated = cpp_source.build_execution_source(ordered, request.cellId).source
                filename = cpp_source._safe_filename(request.cellId)
            else:
                generated = c_source.build_execution_source(ordered, request.cellId).source
                filename = c_source._safe_filename(request.cellId)
        except Exception:
            return None
        position = map_cell_position(generated, filename, request.code, request.line, request.column)
        if position is None:
            return None
        uri = path.as_uri()
        with self._lock:
            state["version"] += 1
            version = state["version"]
            if version == 1:
                client.notify("textDocument/didOpen", {"textDocument": {"uri": uri, "languageId": language, "version": 1, "text": generated}})
            else:
                client.notify("textDocument/didChange", {"textDocument": {"uri": uri, "version": version}, "contentChanges": [{"text": generated}]})
        result = client.request("textDocument/completion", {"textDocument": {"uri": uri}, "position": {"line": position[0], "character": position[1]}})
        if result is None:
            return None
        raw_items = result.get("items", []) if isinstance(result, dict) else result
        items: list[CompletionItem] = []
        seen: set[str] = set()
        for raw in raw_items[:MAX_ITEMS]:
            text_edit = raw.get("textEdit") or {}
            insert = text_edit.get("newText") or raw.get("insertText") or raw.get("filterText") or raw.get("label", "")
            label = (raw.get("filterText") or insert or raw.get("label", "")).strip()
            if not label or label.startswith("__cppbook") or label.startswith("__cb_") or label in seen:
                continue
            seen.add(label)
            detail = " ".join(part for part in (raw.get("detail"), raw.get("label", "").strip()) if part) or None
            items.append(CompletionItem(label=label, kind=LSP_KINDS.get(int(raw.get("kind") or 1), "text"), detail=detail, insertText=insert.strip() or None))
        return items

    def complete(self, language: str, request: CompletionRequest) -> CompletionResponse:
        try:
            items = self._clangd_complete(language, request)
        except Exception:
            items = None
        if items:
            return CompletionResponse(items=items, source="clangd")
        return CompletionResponse(items=notebook_symbol_completion(request, language), source="notebook")

    def shutdown(self) -> None:
        with self._lock:
            clients = list(self._clients.values())
            self._clients.clear()
        for client, _, _ in clients:
            client.close()
