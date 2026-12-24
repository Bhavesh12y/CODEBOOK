"""Tests for notebook features: rich Python output, magics, the JShell Java
kernel, build options, replay guard, Jupyter import/export and completion."""
from __future__ import annotations

import base64
import os
import json
import shutil
import subprocess
import sys
import textwrap
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.execution.cfamily_completion import CFamilyCompleter, LspClient, map_cell_position, notebook_symbol_completion
from app.execution.cpp_kernel import CppKernelManager
from app.execution.java_jshell_kernel import JShellKernelManager
from app.execution.python_kernel import PythonKernelManager
from app.execution.toolchain import search_path, well_known_dirs
from app.models.execution import BuildOptions, CompletionRequest, ExecuteRequest, ExecutionCell
from app.models.notebook import CellOutput, NotebookCell, NotebookDocument, NotebookMetadata
from app.notebook.exporter import export_notebook_c, export_notebook_ipynb, notebook_from_ipynb

needs_gcc = pytest.mark.skipif(shutil.which("g++") is None or shutil.which("gcc") is None, reason="GCC not installed")
needs_java = pytest.mark.skipif(shutil.which("javac") is None, reason="JDK not installed")


def _request(language, cells, target, notebook="nb", stdin="", options=None):
    return ExecuteRequest(
        notebookId=notebook,
        cellId=target,
        language=language,
        stdin=stdin,
        code=dict(cells)[target],
        cells=[ExecutionCell(id=cell_id, source=source, committed=cell_id != target) for cell_id, source in cells],
        options=options,
    )


@pytest.fixture()
def py_kernel(tmp_path):
    # PYTHON_PATH picks the kernel's interpreter, e.g. one with matplotlib for the chart test.
    kernel = PythonKernelManager(Settings(workspace_dir=tmp_path, python_path=os.getenv("PYTHON_PATH") or None))
    yield kernel
    kernel.shutdown()


# ------------------------------------------------------------------ python
def test_python_shows_trailing_expression_unless_semicolon(py_kernel):
    assert py_kernel.execute(_request("python", [("a", "x = 41\nx + 1")], "a")).stdout == "42\n"
    assert py_kernel.execute(_request("python", [("b", "x + 1;")], "b")).stdout == ""


def test_python_rich_display_and_ipython_shim(py_kernel):
    res = py_kernel.execute(_request("python", [("a", "class T:\n    def _repr_html_(self):\n        return '<b>hi</b>'\nT()")], "a"))
    assert res.status == "success"
    assert [(d.mime, d.data) for d in res.displays] == [("text/html", "<b>hi</b>")]
    res = py_kernel.execute(_request("python", [("b", "from IPython.display import HTML, display\ndisplay(HTML('<i>x</i>'))")], "b"))
    assert res.status == "success", res.stderr
    assert res.displays[0].data == "<i>x</i>"


def test_ipython_shim_looks_like_a_modern_ipython(py_kernel):
    # matplotlib reads IPython.version_info on every new figure; without it charts crashed.
    code = "import importlib.util, IPython\nprint(importlib.util.find_spec('IPython') is not None, IPython.version_info[:2] >= (8, 24))"
    res = py_kernel.execute(_request("python", [("a", code)], "a"))
    assert res.status == "success", res.stderr
    assert res.stdout.strip() == "True True"


def test_python_matplotlib_chart_is_shown(py_kernel):
    probe = py_kernel.execute(_request("python", [("p", "import importlib.util\nprint(importlib.util.find_spec('matplotlib') is not None)")], "p"))
    if probe.stdout.strip() != "True":
        pytest.skip("the kernel's Python has no matplotlib (set PYTHON_PATH to one that has)")
    code = "import matplotlib.pyplot as plt\nplt.plot([1, 2, 3], [2, 4, 1])\nplt.title('t')\nplt.show()"
    res = py_kernel.execute(_request("python", [("a", code)], "a"))
    assert res.status == "success", res.stderr
    assert [d.mime for d in res.displays] == ["image/png"]


def test_python_png_display(py_kernel):
    png = base64.b64encode(b"\x89PNG\r\n\x1a\nfake").decode()
    code = f"import base64\nclass P:\n    def _repr_png_(self):\n        return base64.b64decode('{png}')\nP()"
    res = py_kernel.execute(_request("python", [("a", code)], "a"))
    assert res.displays and res.displays[0].mime == "image/png" and res.displays[0].data == png


def test_python_magics(py_kernel):
    res = py_kernel.execute(_request("python", [("a", "!echo shell-works\n%matplotlib inline\nprint('done')")], "a"))
    assert res.status == "success", res.stderr
    assert "shell-works" in res.stdout and res.stdout.strip().endswith("done")
    res = py_kernel.execute(_request("python", [("b", "s = '''\n!not a command\n'''\nprint(s.strip())")], "b"))
    assert res.stdout.strip() == "!not a command"
    res = py_kernel.execute(_request("python", [("c", "%nosuchmagic")], "c"))
    assert res.status == "error" and "Unknown magic" in res.stderr


def test_python_completion_uses_live_state(py_kernel):
    py_kernel.execute(_request("python", [("a", "import os\nmy_value = 3")], "a"))
    labels = {i.label for i in py_kernel.complete(CompletionRequest(notebookId="nb", cellId="b", language="python", code="os.pa", line=1, column=6)).items}
    assert "path" in labels
    labels = {i.label for i in py_kernel.complete(CompletionRequest(notebookId="nb", cellId="b", language="python", code="my_", line=1, column=4)).items}
    assert "my_value" in labels


def test_python_input_still_works_interactively(py_kernel):
    session = py_kernel.start_interactive(_request("python", [("a", "name = input('who? ')\nprint('hi', name)")], "a"))
    output = []
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        event = session.events.get(timeout=20)
        if event["type"] == "stdout":
            output.append(event["text"])
            if "who?" in event["text"]:
                session.send_stdin("Ana")
        if event["type"] == "exit":
            break
    assert "hi Ana" in "".join(output)


# -------------------------------------------------------------------- java
@pytest.fixture()
def jshell(tmp_path):
    kernel = JShellKernelManager(Settings(workspace_dir=tmp_path, execution_timeout=15))
    yield kernel
    kernel.shutdown()


@needs_java
def test_jshell_keeps_state_without_rerunning_cells(jshell):
    res = jshell.execute(_request("java", [("a", 'int x = 5;\nvar items = new ArrayList<String>();\nSystem.out.println("cell a ran");')], "a"))
    assert res.status == "success", res.stderr
    assert res.stdout == "cell a ran\n"
    cells = [("a", "ignored"), ("b", 'x++;\nitems.add("p");\nSystem.out.println(x + " " + items);')]
    res = jshell.execute(_request("java", cells, "b"))
    assert res.status == "success", res.stderr
    assert res.stdout == "6 [p]\n"  # cell a was not re-run (no second "cell a ran", x not reset)
    assert jshell.execute(_request("java", [("c", "x * 10")], "c")).stdout == "60\n"


@needs_java
def test_jshell_redefinition_errors_and_programs(jshell):
    jshell.execute(_request("java", [("a", 'String greet() { return "v1"; }')], "a"))
    jshell.execute(_request("java", [("b", 'String greet() { return "v2"; }')], "b"))
    assert jshell.execute(_request("java", [("c", "System.out.println(greet());")], "c")).stdout == "v2\n"
    res = jshell.execute(_request("java", [("d", "int y = 1;\nint z = missing + 1;")], "d"))
    assert res.status == "error" and res.diagnostics[0].line == 2
    program = "public class Solution {\n    public static void main(String[] args) {\n        System.out.println(\"program ran\");\n    }\n}"
    assert jshell.execute(_request("java", [("e", program)], "e")).stdout == "program ran\n"


@needs_java
def test_jshell_interrupt_keeps_state(jshell):
    jshell.execute(_request("java", [("a", "int kept = 42;")], "a"))
    holder: dict = {}
    thread = threading.Thread(target=lambda: holder.setdefault("r", jshell.execute(_request("java", [("b", "while (true) {}")], "b"))))
    thread.start()
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline and not any(w.busy for w in jshell._workers.values()):
        time.sleep(0.05)
    time.sleep(0.5)
    jshell.interrupt("nb")
    thread.join(15)
    assert holder["r"].status == "stopped"
    assert jshell.execute(_request("java", [("c", "System.out.println(kept);")], "c")).stdout == "42\n"


@needs_java
def test_jshell_restores_state_after_restart(jshell):
    cells = [("a", 'int base = 7;\nSystem.out.println("hidden");'), ("b", "System.out.println(base * 2);")]
    jshell.execute(_request("java", cells, "a"))
    jshell.restart("nb")
    res = jshell.execute(_request("java", cells, "b"))
    assert res.status == "success", res.stderr
    assert res.stdout == "14\n"  # replayed silently
    assert any("re-ran 1 earlier cell" in notice for notice in res.notices)


@needs_java
def test_jshell_completion(jshell):
    jshell.execute(_request("java", [("a", "int counterValue = 1;")], "a"))
    labels = {i.label for i in jshell.complete(CompletionRequest(notebookId="nb", cellId="b", language="java", code="System.out.pri", line=1, column=15)).items}
    assert "println" in labels
    labels = {i.label for i in jshell.complete(CompletionRequest(notebookId="nb", cellId="b", language="java", code="counterV", line=1, column=9)).items}
    assert "counterValue" in labels


# -------------------------------------------------------- c/c++ features
@needs_gcc
def test_build_options_are_applied(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    options = BuildOptions(standard="c++14", optimization="O2", extraFlags="-DMAGIC=7")
    res = kernel.execute(_request("cpp", [("a", 'printf("%d %ld\\n", MAGIC, __cplusplus);')], "a", options=options))
    assert res.status == "success", res.stderr
    assert res.stdout.strip() == "7 201402"
    bad = kernel.execute(_request("cpp", [("a", "int x;")], "a", options=BuildOptions(extraFlags="-fno-such-flag-xyz")))
    assert bad.status == "error"


@needs_gcc
def test_replay_guard_runs_side_effects_once(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    writer = '#include <fstream>\nif (!CODEBOOK_REPLAYING) { std::ofstream f("log.txt", std::ios::app); f << "line\\n"; }'
    assert kernel.execute(_request("cpp", [("a", writer)], "a")).status == "success"
    cells = [("a", writer), ("b", 'printf("b\\n");')]
    for _ in range(2):
        res = kernel.execute(_request("cpp", cells, "b"))
        assert res.status == "success", res.stderr
        assert not res.notices  # guarded cell: no warning
    log = Path(Settings(workspace_dir=tmp_path).notebooks_dir) / "log.txt"
    assert log.read_text().count("line") == 1


@needs_gcc
def test_unguarded_side_effects_produce_notice(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    cells = [("a", "srand(1);\nint r = rand();"), ("b", 'printf("%d\\n", r >= 0);')]
    res = kernel.execute(_request("cpp", cells, "b"))
    assert res.status == "success", res.stderr
    assert res.notices and "Cell 1" in res.notices[0] and "CODEBOOK_REPLAYING" in res.notices[0]


@needs_gcc
def test_exported_c_with_replay_guard_compiles(tmp_path):
    source = export_notebook_c([ExecutionCell(id="a", source='#include <stdio.h>\nif (!CODEBOOK_REPLAYING) printf("once\\n");')])
    (tmp_path / "out.c").write_text(source)
    result = subprocess.run(["gcc", "out.c", "-o", "out"], cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr


# ------------------------------------------------------------- jupyter
def test_ipynb_round_trip_keeps_cells_language_and_images():
    png = base64.b64encode(b"\x89PNGdata").decode()
    notebook = NotebookDocument(
        metadata=NotebookMetadata(name="Plots", language="python"),
        cells=[
            NotebookCell(id="m1", type="markdown", source="# Title\ntext"),
            NotebookCell(
                id="c1",
                type="code",
                source="print(1)\nplot()",
                executionCount=3,
                outputs=[CellOutput(type="stdout", text="1\n"), CellOutput(type="display", mime="image/png", data=png, text="<Figure>")],
            ),
        ],
    )
    text = export_notebook_ipynb(notebook)
    payload = json.loads(text)
    assert payload["nbformat"] == 4 and payload["metadata"]["kernelspec"]["name"] == "python3"
    assert payload["cells"][1]["outputs"][1]["data"]["image/png"] == png
    back = notebook_from_ipynb("Plots.ipynb", text)
    assert back.metadata.language == "python" and back.metadata.name == "Plots"
    assert [c.type for c in back.cells] == ["markdown", "code"]
    assert back.cells[1].source == "print(1)\nplot()"
    assert back.cells[1].outputs[1].mime == "image/png" and back.cells[1].outputs[1].data == png


def test_ipynb_import_from_jupyter_kernels():
    raw = {
        "nbformat": 4,
        "metadata": {"kernelspec": {"name": "xcpp17", "language": "C++17"}},
        "cells": [
            {"cell_type": "code", "source": ["int x = 1;\n", "x"], "outputs": [
                {"output_type": "execute_result", "data": {"text/plain": ["1"]}},
                {"output_type": "error", "ename": "E", "evalue": "v", "traceback": ["\x1b[31mBoom\x1b[0m"]},
            ]},
            {"cell_type": "raw", "source": "raw text"},
        ],
    }
    notebook = notebook_from_ipynb("cpp.ipynb", json.dumps(raw))
    assert notebook.metadata.language == "cpp"
    assert notebook.cells[0].outputs[0].text == "1\n"
    assert notebook.cells[0].outputs[1].type == "error" and notebook.cells[0].outputs[1].text == "Boom"
    assert notebook.cells[1].type == "markdown"
    with pytest.raises(ValueError):
        notebook_from_ipynb("bad.ipynb", "{not json")


def test_ipynb_routes(tmp_path, monkeypatch):
    from app.api import routes
    from app.main import app
    from app.notebook.repository import NotebookRepository

    monkeypatch.setattr(routes, "notebook_repository", NotebookRepository(Settings(workspace_dir=tmp_path)))
    client = TestClient(app)
    raw = {"nbformat": 4, "metadata": {"kernelspec": {"language": "python"}}, "cells": [{"cell_type": "code", "source": "1+1", "outputs": []}]}
    response = client.post("/api/notebooks/import", files={"file": ("demo.ipynb", json.dumps(raw), "application/json")})
    assert response.status_code == 201, response.text
    notebook_id = response.json()["id"]
    exported = client.get(f"/api/notebooks/{notebook_id}/export/ipynb")
    assert exported.status_code == 200 and json.loads(exported.text)["cells"][0]["source"] == ["1+1"]


# ---------------------------------------------------------- completion
def _completion(code, line, column, prior=(), language="cpp"):
    cells = [ExecutionCell(id=f"p{i}", source=src) for i, src in enumerate(prior)] + [ExecutionCell(id="t", source=code)]
    return CompletionRequest(notebookId="nb", cellId="t", language=language, code=code, line=line, column=column, cells=cells)


def test_notebook_symbol_completion_knows_cells_and_members():
    prior = ["struct Point { int x; int y; double norm() const { return 0; } };", "int addNumbers(int a, int b) { return a + b; }\nvector<int> values;"]
    labels = {i.label for i in notebook_symbol_completion(_completion("Point p;\np.", 2, 3, prior), "cpp")}
    assert {"x", "y", "norm"} <= labels
    labels = {i.label for i in notebook_symbol_completion(_completion("values.pu", 1, 10, prior), "cpp")}
    assert "push_back" in labels
    labels = {i.label for i in notebook_symbol_completion(_completion("addN", 1, 5, prior), "cpp")}
    assert labels == {"addNumbers"}
    labels = {i.label for i in notebook_symbol_completion(_completion("pri", 1, 4, language="c"), "c")}
    assert "printf" in labels


def test_map_cell_position_follows_line_directives():
    generated = 'int main() {\n#line 3 "cell_t.cpp"\n    int a = 1;\n    a.\n#line 1 "main.cpp"\n}'
    assert map_cell_position(generated, "cell_t.cpp", "\n\nint a = 1;\na.", 4, 3) == (3, 6)


FAKE_LSP = textwrap.dedent(
    r'''
    import json, sys
    def read():
        headers = {}
        while True:
            line = sys.stdin.buffer.readline()
            if not line:
                sys.exit(0)
            line = line.decode().strip()
            if not line:
                break
            k, _, v = line.partition(":")
            headers[k.lower()] = v.strip()
        return json.loads(sys.stdin.buffer.read(int(headers["content-length"])))
    def send(msg):
        data = json.dumps(msg).encode()
        sys.stdout.buffer.write(b"Content-Length: %d\r\n\r\n" % len(data) + data)
        sys.stdout.buffer.flush()
    last_text = ""
    while True:
        msg = read()
        method = msg.get("method")
        if method == "initialize":
            send({"jsonrpc": "2.0", "id": msg["id"], "result": {"capabilities": {}}})
        elif method in ("textDocument/didOpen",):
            last_text = msg["params"]["textDocument"]["text"]
        elif method == "textDocument/didChange":
            last_text = msg["params"]["contentChanges"][0]["text"]
        elif method == "textDocument/completion":
            pos = msg["params"]["position"]
            line = last_text.split("\n")[pos["line"]]
            send({"jsonrpc": "2.0", "id": msg["id"], "result": {"isIncomplete": False, "items": [
                {"label": " push_back(const int &)", "filterText": "push_back", "kind": 2, "detail": "void",
                 "textEdit": {"newText": "push_back", "range": {}}},
                {"label": "line:" + line.strip(), "kind": 6},
            ]}})
    '''
)


def test_clangd_completion_over_lsp(tmp_path):
    server = tmp_path / "fake_lsp.py"
    server.write_text(FAKE_LSP)

    class FakeClangd(CFamilyCompleter):
        def clangd_command(self, clangd, driver):
            return [sys.executable, str(server)]

    from app.execution.toolchain import ToolchainDetector

    settings = Settings(workspace_dir=tmp_path)
    completer = FakeClangd(settings, ToolchainDetector(settings), clangd_finder=lambda: "fake")
    try:
        response = completer.complete("cpp", _completion("vector<int> v;\nv.pu", 2, 5, prior=["int unused = 0;"]))
        assert response.source == "clangd"
        labels = [i.label for i in response.items]
        assert "push_back" in labels
        assert "line:v.pu" in labels  # the cursor line was mapped into the generated file
        second = completer.complete("cpp", _completion("v.em", 1, 5))
        assert second.source == "clangd"
    finally:
        completer.shutdown()


def test_lsp_client_handles_dead_server(tmp_path):
    with pytest.raises(RuntimeError):
        LspClient([sys.executable, "-c", "import sys; sys.exit(0)"], tmp_path, timeout=5)


def test_router_completion_for_each_language(tmp_path):
    from app.execution.kernel_router import KernelRouter

    router = KernelRouter(Settings(workspace_dir=tmp_path))
    try:
        cpp = router.complete(_completion("pri", 1, 4))
        assert cpp.source in ("clangd", "notebook") and any(i.label == "printf" for i in cpp.items)
        py = router.complete(CompletionRequest(notebookId="n", cellId="t", language="python", code="pri", line=1, column=4))
        assert any(i.label == "print" for i in py.items)
    finally:
        router.shutdown()


# ------------------------------------------------------------- toolchain
def test_search_path_includes_known_install_locations(monkeypatch):
    monkeypatch.setenv("PATH", "only-this")
    combined = search_path("cpp")
    assert combined.split(";" if sys.platform == "win32" else ":")[0] == "only-this"
    for folder in well_known_dirs("cpp"):
        assert folder in combined
