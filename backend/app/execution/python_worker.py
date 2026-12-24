"""Source of the persistent Python worker process.

The worker runs in the *user's* Python interpreter (not the backend's, which
may be a frozen PyInstaller binary), so it is shipped as a string and written
to a private temp directory by :mod:`app.execution.python_kernel`.

Protocol (one JSON object per line)
-----------------------------------
backend -> worker (worker stdin):
    {"action": "execute", "cellId": str, "code": str, "stdin": str, "interactive": bool}
    {"action": "stdin", "text": str}        # reply to an input request
    {"action": "eof"}                       # end of interactive input
    {"action": "interrupt"}                 # KeyboardInterrupt in running code
    {"action": "complete", "id": str, "code": str, "line": int, "column": int}
    {"action": "reset"}                     # fresh globals
    {"action": "ping"}

worker -> backend (a private dup of the original stdout):
    {"type": "ready"}
    {"type": "stream", "name": "stdout" | "stderr", "text": str}
    {"type": "display", "mime": str, "data": str, "text": str | None}
    {"type": "input_request"}
    {"type": "completion", "id": str, "items": [...], "source": str}
    {"type": "result", "status": ..., "exitCode": int, "diagnostics": [...], "message": str | None}
    {"type": "reset_done"} / {"type": "pong"}

File descriptor 1 is redirected to stderr inside the worker, so output from
C extensions or ``os.system`` can never corrupt the protocol stream.

Notebook conveniences (Jupyter compatible):
* the value of a trailing expression is shown (``df`` renders as a table);
* ``display(obj)`` shows rich output; matplotlib figures appear inline;
* ``%pip install pkg`` / ``!command`` lines, ``%cd``, ``%pwd``, ``%matplotlib``.
"""

WORKER_SOURCE = r'''
import ast
import base64
import builtins
import io
import json
import keyword
import os
import pprint
import queue
import re
import shlex
import subprocess
import sys
import threading
import time
import traceback
import types
import _thread

PROTO_VERSION = 3
MAX_DISPLAY_BYTES = 8 * 1024 * 1024
MAGIC_RE = re.compile(r"^(\s*)([%!])(.*)$")


def _make_globals():
    return {"__name__": "__main__", "__doc__": None, "__builtins__": builtins}


def _strip_magics(source):
    """Turn ``%magic`` / ``!cmd`` lines into function calls (one line each, so
    line numbers in tracebacks stay correct)."""
    out = []
    in_triple = None
    for line in source.split("\n"):
        if in_triple is None:
            match = MAGIC_RE.match(line)
            if match:
                indent, kind, rest = match.groups()
                if kind == "!":
                    out.append("%s__codebook_magic__(%r, %r)" % (indent, "!", rest.strip()))
                else:
                    name, _, args = rest.strip().partition(" ")
                    out.append("%s__codebook_magic__(%r, %r)" % (indent, name, args.strip()))
                continue
        out.append(line)
        # crude triple-quote tracking so magic-looking lines inside strings survive
        for quote in ('"""', "\'\'\'"):
            count = line.count(quote)
            if count % 2 == 1:
                if in_triple is None:
                    in_triple = quote
                elif in_triple == quote:
                    in_triple = None
    return "\n".join(out)


class Worker:
    def __init__(self):
        proto_fd = os.dup(1)
        try:
            os.dup2(2, 1)
        except OSError:
            pass
        self.proto = os.fdopen(proto_fd, "w", encoding="utf-8", buffering=1, newline="\n")
        # Read requests from a private copy of the stdin pipe and point fd 0
        # at the null device.  On Windows a blocking read on a pipe makes any
        # other thread that queries the same handle (numpy's DLL loader does)
        # hang until the read returns.
        control_fd = os.dup(0)
        try:
            null_fd = os.open(os.devnull, os.O_RDONLY)
            os.dup2(null_fd, 0)
            os.close(null_fd)
        except OSError:
            pass
        self.control = os.fdopen(control_fd, "r", encoding="utf-8", newline="\n")
        self.send_lock = threading.Lock()
        self.requests = queue.Queue()
        self.stdin_lines = queue.Queue()
        self.busy = False
        self.waiting_input = False
        self.globals = _make_globals()
        self.current_out = None
        self.current_err = None
        builtins.display = self.display
        builtins.__codebook_magic__ = self.run_magic
        builtins.__codebook_flush_figures__ = self.flush_figures
        os.environ.setdefault("MPLBACKEND", "module://codebook_mpl_backend")
        try:
            sys.path.insert(1, os.getcwd())
        except OSError:
            pass
        self._install_ipython_shim()

    # ------------------------------------------------------------ transport
    def send(self, message):
        data = json.dumps(message)
        with self.send_lock:
            self.proto.write(data + "\n")
            self.proto.flush()

    def control_loop(self):
        for line in self.control:
            line = line.strip()
            if not line:
                continue
            try:
                message = json.loads(line)
            except ValueError:
                continue
            action = message.get("action")
            if action in ("stdin", "eof"):
                self.stdin_lines.put(message)
            elif action == "interrupt":
                if self.waiting_input:
                    self.stdin_lines.put(message)
                elif self.busy:
                    _thread.interrupt_main()
            elif action == "complete":
                threading.Thread(target=self.complete, args=(message,), daemon=True).start()
            else:
                self.requests.put(message)
        self.requests.put({"action": "shutdown"})

    # -------------------------------------------------------------- streams
    def make_stream(self, name):
        worker = self

        class Stream(io.TextIOBase):
            encoding = "utf-8"
            errors = "replace"

            def __init__(self):
                self._parts = []
                self._size = 0
                self._last = time.monotonic()

            def writable(self):
                return True

            def isatty(self):
                return False

            def write(self, text):
                if not isinstance(text, str):
                    raise TypeError("write() argument must be str, not %s" % type(text).__name__)
                if text:
                    self._parts.append(text)
                    self._size += len(text)
                    now = time.monotonic()
                    if self._size >= 8192 or now - self._last > 0.05:
                        self.flush()
                return len(text)

            def flush(self):
                if self._parts:
                    text = "".join(self._parts)
                    self._parts = []
                    self._size = 0
                    worker.send({"type": "stream", "name": name, "text": text})
                self._last = time.monotonic()

        return Stream()

    def make_stdin(self, preset, interactive, out, err):
        worker = self

        class Stdin(io.TextIOBase):
            encoding = "utf-8"

            def __init__(self):
                self._preset = io.StringIO(preset)
                self._eof = False

            def readable(self):
                return True

            def isatty(self):
                return False

            def readline(self, size=-1):
                line = self._preset.readline()
                if line or not interactive or self._eof:
                    return line
                out.flush()
                err.flush()
                worker.waiting_input = True
                worker.send({"type": "input_request"})
                try:
                    while True:
                        try:
                            message = worker.stdin_lines.get(timeout=0.1)
                            break
                        except queue.Empty:
                            continue
                finally:
                    worker.waiting_input = False
                action = message.get("action")
                if action == "interrupt":
                    raise KeyboardInterrupt
                if action == "eof":
                    self._eof = True
                    return ""
                return str(message.get("text", "")) + "\n"

            def read(self, size=-1):
                chunks = []
                while True:
                    line = self.readline()
                    if not line:
                        break
                    chunks.append(line)
                return "".join(chunks)

            def __iter__(self):
                return self

            def __next__(self):
                line = self.readline()
                if not line:
                    raise StopIteration
                return line

        return Stdin()

    def _flush_streams(self):
        for stream in (self.current_out, self.current_err):
            if stream is not None:
                try:
                    stream.flush()
                except Exception:
                    pass

    # -------------------------------------------------------------- display
    def _send_display(self, mime, data, text=None):
        if len(data) > MAX_DISPLAY_BYTES:
            self._flush_streams()
            sys.stderr.write("[CodeBook] Output too large to display (%d MB limit).\n" % (MAX_DISPLAY_BYTES // (1024 * 1024)))
            return
        self._flush_streams()
        self.send({"type": "display", "mime": mime, "data": data, "text": text})

    def _rich_repr(self, obj):
        """Best (mime, data) for an object, or None for plain text."""
        figure_cls = None
        mpl = sys.modules.get("matplotlib.figure")
        if mpl is not None:
            figure_cls = getattr(mpl, "Figure", None)
        if figure_cls is not None and isinstance(obj, figure_cls):
            buffer = io.BytesIO()
            obj.savefig(buffer, format="png", bbox_inches="tight", dpi=100)
            plt = sys.modules.get("matplotlib.pyplot")
            if plt is not None:
                try:
                    plt.close(obj)  # shown now; do not show it again at cell end
                except Exception:
                    pass
            return "image/png", base64.b64encode(buffer.getvalue()).decode("ascii")
        if isinstance(obj, type):
            return None
        for method, mime in (
            ("_repr_png_", "image/png"),
            ("_repr_jpeg_", "image/jpeg"),
            ("_repr_svg_", "image/svg+xml"),
            ("_repr_html_", "text/html"),
            ("_repr_markdown_", "text/markdown"),
        ):
            fn = getattr(obj, method, None)
            if not callable(fn):
                continue
            try:
                value = fn()
            except Exception:
                continue
            if isinstance(value, tuple):
                value = value[0]
            if value is None:
                continue
            if mime.startswith("image/") and mime != "image/svg+xml":
                if isinstance(value, str):
                    value = value.encode("latin-1", errors="ignore") if not re.fullmatch(r"[A-Za-z0-9+/=\s]+", value) else base64.b64decode(value)
                return mime, base64.b64encode(value).decode("ascii")
            if mime == "image/svg+xml":
                raw = value.encode("utf-8") if isinstance(value, str) else value
                return mime, base64.b64encode(raw).decode("ascii")
            return mime, str(value)
        return None

    def display(self, *objs, **kwargs):
        for obj in objs:
            rich = None
            try:
                rich = self._rich_repr(obj)
            except Exception as exc:  # broken _repr_*_ should not kill the cell
                sys.stderr.write("display() failed: %s\n" % exc)
            if rich is None:
                text = obj if isinstance(obj, str) else pprint.pformat(obj)
                sys.stdout.write(str(text) + "\n")
            else:
                try:
                    text = repr(obj)
                except Exception:
                    text = None
                self._send_display(rich[0], rich[1], text)

    def flush_figures(self):
        plt = sys.modules.get("matplotlib.pyplot")
        if plt is None:
            return
        try:
            numbers = list(plt.get_fignums())
        except Exception:
            return
        for number in numbers:
            try:
                figure = plt.figure(number)
                buffer = io.BytesIO()
                figure.savefig(buffer, format="png", bbox_inches="tight", dpi=100)
                self._send_display("image/png", base64.b64encode(buffer.getvalue()).decode("ascii"), "<Figure %d>" % number)
            except Exception as exc:
                sys.stderr.write("Could not render figure %s: %s\n" % (number, exc))
        try:
            plt.close("all")
        except Exception:
            pass

    def _install_ipython_shim(self):
        """``from IPython.display import display, HTML`` works without IPython."""
        try:
            import importlib.util

            if importlib.util.find_spec("IPython") is not None:
                return
        except Exception:
            return
        worker = self

        class _Rich:
            mime = "text/plain"

            def __init__(self, data=None, url=None, filename=None, **kwargs):
                if filename and data is None:
                    with open(filename, "rb" if self.binary else "r") as handle:
                        data = handle.read()
                self.data = data

        class HTML(_Rich):
            binary = False

            def _repr_html_(self):
                return self.data

        class Markdown(_Rich):
            binary = False

            def _repr_markdown_(self):
                return self.data

        class SVG(_Rich):
            binary = False

            def _repr_svg_(self):
                return self.data

        class Image(_Rich):
            binary = True

            def __init__(self, data=None, url=None, filename=None, format=None, **kwargs):
                super().__init__(data, url, filename)
                self.format = (format or (filename or "").rsplit(".", 1)[-1] or "png").lower()

            def _repr_png_(self):
                return self.data if self.format == "png" else None

            def _repr_jpeg_(self):
                return self.data if self.format in ("jpg", "jpeg") else None

        ipython = types.ModuleType("IPython")
        display_mod = types.ModuleType("IPython.display")
        for name, value in (("display", worker.display), ("HTML", HTML), ("Markdown", Markdown), ("SVG", SVG), ("Image", Image)):
            setattr(display_mod, name, value)
        display_mod.clear_output = lambda *a, **k: None
        ipython.display = display_mod
        ipython.get_ipython = lambda: None
        # matplotlib reads IPython.version_info whenever it makes a figure; claiming a
        # modern IPython makes it skip its old-IPython GUI hooks (there is no shell).
        ipython.version_info = (8, 99, 0, "")
        ipython.__version__ = "8.99.0"
        # importlib.util.find_spec("IPython") raises for a module without a spec.
        import importlib.machinery

        ipython.__spec__ = importlib.machinery.ModuleSpec("IPython", None, is_package=True)
        ipython.__path__ = []
        display_mod.__spec__ = importlib.machinery.ModuleSpec("IPython.display", None)
        sys.modules["IPython"] = ipython
        sys.modules["IPython.display"] = display_mod

    # --------------------------------------------------------------- magics
    def _stream_command(self, argv, shell=False):
        sys.stdout.flush()
        try:
            process = subprocess.Popen(
                argv,
                shell=shell,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                stdin=subprocess.DEVNULL,
                cwd=os.getcwd(),
            )
        except OSError as exc:
            sys.stderr.write("Could not run command: %s\n" % exc)
            return 1
        assert process.stdout is not None
        try:
            for raw in iter(process.stdout.readline, b""):
                sys.stdout.write(raw.decode("utf-8", errors="replace").replace("\r\n", "\n"))
            return process.wait()
        except KeyboardInterrupt:
            process.kill()
            raise

    def run_magic(self, name, args):
        if name == "!":
            code = self._stream_command(args, shell=True)
            if code:
                sys.stderr.write("Command exited with code %s\n" % code)
            return None
        if name == "pip":
            code = self._stream_command([sys.executable, "-m", "pip"] + shlex.split(args, posix=os.name != "nt"))
            if code == 0 and args.split()[:1] in (["install"], ["uninstall"]):
                import importlib

                importlib.invalidate_caches()
                sys.stdout.write("Note: restart the kernel if an upgraded package was already imported.\n")
            elif code != 0:
                raise RuntimeError("pip exited with code %s" % code)
            return None
        if name == "cd":
            target = os.path.expanduser(args.strip().strip("\"'") or "~")
            os.chdir(target)
            sys.stdout.write(os.getcwd() + "\n")
            return None
        if name == "pwd":
            sys.stdout.write(os.getcwd() + "\n")
            return None
        if name in ("matplotlib", "config", "load_ext", "autoreload"):
            return None  # figures are always shown inline
        if name == "env":
            key, sep, value = args.partition("=")
            if sep:
                os.environ[key.strip()] = value.strip()
            elif key.strip():
                sys.stdout.write(os.environ.get(key.strip(), "") + "\n")
            return None
        raise NameError("Unknown magic command %%%s (supported: %%pip, %%cd, %%pwd, %%env, !command)" % name)

    # ----------------------------------------------------------- completion
    def complete(self, message):
        request_id = message.get("id")
        code = str(message.get("code", ""))
        line = max(1, int(message.get("line", 1)))
        column = max(1, int(message.get("column", 1)))
        items, source = [], "none"
        try:
            items, source = self._complete_jedi(code, line, column)
        except Exception:
            items = []
        if not items:
            try:
                items, source = self._complete_basic(code, line, column), "rlcompleter"
            except Exception:
                items = []
        self.send({"type": "completion", "id": request_id, "items": items[:200], "source": source})

    def _complete_jedi(self, code, line, column):
        import jedi  # optional dependency

        script = jedi.Interpreter(code, [self.globals])
        kinds = {"function": "function", "class": "class", "module": "module", "instance": "variable",
                 "statement": "variable", "param": "variable", "keyword": "keyword", "property": "field"}
        items = []
        for completion in script.complete(line, column - 1)[:200]:
            items.append({"label": completion.name, "kind": kinds.get(completion.type, "text"),
                          "detail": completion.description or None})
        return items, "jedi"

    def _complete_basic(self, code, line, column):
        import rlcompleter

        lines = code.split("\n")
        current = lines[line - 1] if line - 1 < len(lines) else ""
        prefix_match = re.search(r"[A-Za-z_][\w.]*$|$", current[: column - 1])
        text = prefix_match.group(0) if prefix_match else ""
        completer = rlcompleter.Completer(self.globals)
        seen, items = set(), []
        if "." not in text:
            for word in keyword.kwlist:
                if word.startswith(text) and word not in seen:
                    seen.add(word)
                    items.append({"label": word, "kind": "keyword"})
        state = 0
        while state < 500:
            try:
                match = completer.complete(text, state)
            except Exception:
                break
            if match is None:
                break
            state += 1
            label = match.rsplit(".", 1)[-1]
            kind = "function" if label.endswith("(") else "variable"
            label = label.rstrip("(")
            if label and label not in seen:
                seen.add(label)
                items.append({"label": label, "kind": kind})
        return items

    # ------------------------------------------------------------ execution
    def _compile_cell(self, source, filename):
        """Compile a cell; a trailing expression is evaluated separately so
        its value can be displayed (unless the line ends with ``;``)."""
        tree = ast.parse(source, filename, "exec")
        last_expr = None
        if tree.body and isinstance(tree.body[-1], ast.Expr):
            lines = source.split("\n")
            end_line = getattr(tree.body[-1], "end_lineno", tree.body[-1].lineno)
            tail = lines[end_line - 1].split("#", 1)[0].rstrip() if end_line - 1 < len(lines) else ""
            if not tail.endswith(";"):
                last_expr = tree.body.pop()
        body = compile(tree, filename, "exec")
        expr = compile(ast.Expression(last_expr.value), filename, "eval") if last_expr is not None else None
        return body, expr

    def execute(self, request):
        cell_id = str(request.get("cellId", "cell"))
        filename = "<cell-%s>" % cell_id
        out = self.make_stream("stdout")
        err = self.make_stream("stderr")
        stdin = self.make_stdin(request.get("stdin") or "", bool(request.get("interactive")), out, err)
        saved = (sys.stdout, sys.stderr, sys.stdin)
        status, exit_code, message, diagnostics = "success", 0, None, []
        sys.stdout, sys.stderr, sys.stdin = out, err, stdin
        self.current_out, self.current_err = out, err
        self.busy = True
        try:
            try:
                body, expr = self._compile_cell(_strip_magics(request.get("code", "")), filename)
                exec(body, self.globals)
                if expr is not None:
                    value = eval(expr, self.globals)
                    if value is not None:
                        self.globals["_"] = value
                        self.display(value)
                self.flush_figures()
            finally:
                self.busy = False
        except SystemExit as exc:
            code_value = exc.code
            if code_value in (None, 0):
                status, exit_code = "success", 0
            else:
                status = "error"
                exit_code = code_value if isinstance(code_value, int) else 1
                if not isinstance(code_value, int):
                    err.write(str(code_value) + "\n")
                message = "SystemExit: %s" % code_value
        except KeyboardInterrupt:
            status, exit_code, message = "stopped", 130, "Execution interrupted"
            err.write("KeyboardInterrupt\n")
        except BaseException as exc:  # noqa: BLE001 - report every user error
            status, exit_code = "error", 1
            tb = traceback.extract_tb(exc.__traceback__)
            line = None
            for frame in tb:
                if frame.filename == filename:
                    line = frame.lineno
            if line is None:
                line = getattr(exc, "lineno", None) or 1
            text = "%s: %s" % (type(exc).__name__, exc)
            diagnostics.append({"cellId": cell_id, "line": line, "message": text, "severity": "error"})
            user_frames = [frame for frame in tb if frame.filename.startswith("<cell-")]
            formatted = "".join(traceback.StackSummary.from_list(user_frames).format())
            if isinstance(exc, SyntaxError):
                formatted += "".join(traceback.format_exception_only(type(exc), exc))
                err.write("Traceback (most recent call last):\n" + formatted if user_frames else formatted)
            else:
                err.write("Traceback (most recent call last):\n" + formatted + text + "\n")
        finally:
            try:
                out.flush()
                err.flush()
            finally:
                sys.stdout, sys.stderr, sys.stdin = saved
                self.current_out, self.current_err = None, None
        self.send({"type": "result", "status": status, "exitCode": exit_code, "diagnostics": diagnostics, "message": message})

    def _warm_up(self):
        try:
            import jedi  # noqa: F401  (optional; makes the first completion fast)
        except Exception:
            pass

    def serve(self):
        threading.Thread(target=self.control_loop, daemon=True).start()
        threading.Thread(target=self._warm_up, daemon=True).start()
        self.send({"type": "ready", "version": PROTO_VERSION})
        while True:
            try:
                request = self.requests.get()
                action = request.get("action", "execute")
                if action == "shutdown":
                    return
                if action == "ping":
                    self.send({"type": "pong"})
                elif action == "reset":
                    self.globals = _make_globals()
                    self.send({"type": "reset_done"})
                elif action == "execute":
                    self.execute(request)
            except KeyboardInterrupt:
                # An interrupt that arrived just after the cell finished.
                continue


if __name__ == "__main__":
    Worker().serve()
'''

# A matplotlib backend that renders with Agg and turns ``plt.show()`` into an
# inline image instead of opening a window.
MPL_BACKEND_SOURCE = r'''
import builtins

from matplotlib.backends.backend_agg import FigureCanvasAgg as FigureCanvas  # noqa: F401
from matplotlib.backend_bases import FigureManagerBase as FigureManager  # noqa: F401


def show(*args, **kwargs):
    hook = getattr(builtins, "__codebook_flush_figures__", None)
    if hook is not None:
        hook()
'''


if __name__ == "__main__":
    exec(compile(WORKER_SOURCE, "codebook_python_worker", "exec"), {"__name__": "__main__"})
