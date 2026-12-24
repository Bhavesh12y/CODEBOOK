"""Regression tests for the issues found in the December 2026 audit."""
from __future__ import annotations

import json
import queue
import shutil
import subprocess
import threading
import time
from pathlib import Path

import pytest
from fastapi import FastAPI, WebSocket
from fastapi.testclient import TestClient

from app.config import Settings
from app.execution.c_kernel import CKernelManager
from app.execution.cpp_kernel import CppKernelManager
from app.execution.java_kernel import JavaKernelManager
from app.execution.java_source import build_export_source as build_java_export
from app.execution.kernel_router import KernelRouter
from app.execution.python_kernel import PythonKernelManager
from app.models.execution import ExecuteRequest, ExecutionCell
from app.notebook.exporter import export_notebook_c
from app.notebook.repository import NotebookRepository
from app.security import LocalAccessMiddleware

needs_gpp = pytest.mark.skipif(shutil.which("g++") is None, reason="g++ required")
needs_gcc = pytest.mark.skipif(shutil.which("gcc") is None, reason="gcc required")
needs_java = pytest.mark.skipif(shutil.which("javac") is None, reason="JDK required")


def _request(language: str, cells: list[tuple[str, str]], target: str, notebook: str = "nb", stdin: str = "") -> ExecuteRequest:
    return ExecuteRequest(
        notebookId=notebook,
        cellId=target,
        language=language,
        stdin=stdin,
        code=dict(cells)[target],
        cells=[ExecutionCell(id=cell_id, source=source, committed=cell_id != target) for cell_id, source in cells],
    )


def _drain(session, timeout: float = 20.0, on_event=None) -> list[dict]:
    events: list[dict] = []
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            event = session.events.get(timeout=0.1)
        except queue.Empty:
            continue
        events.append(event)
        if on_event:
            on_event(event)
        if event["type"] == "exit":
            return events
    raise AssertionError(f"session did not finish: {events}")


# --------------------------------------------------------------------- security
def _secured_app(token: str | None) -> TestClient:
    inner = FastAPI()

    @inner.get("/api/health")
    def health():
        return {"status": "ok"}

    @inner.get("/api/thing")
    def thing():
        return {"ok": True}

    @inner.websocket("/api/ws")
    async def ws(websocket: WebSocket):
        await websocket.accept()
        await websocket.send_json({"hello": True})
        await websocket.close()

    inner.add_middleware(LocalAccessMiddleware, token=token, allowed_origins=["http://127.0.0.1:5173"])
    return TestClient(inner)


def test_foreign_origin_cannot_use_http_or_websocket():
    client = _secured_app(None)
    assert client.get("/api/thing", headers={"Origin": "http://evil.example"}).status_code == 403
    assert client.get("/api/thing", headers={"Origin": "http://127.0.0.1:5173"}).status_code == 200
    with pytest.raises(Exception):
        with client.websocket_connect("/api/ws", headers={"Origin": "http://evil.example"}) as ws:
            ws.receive_json()
    with client.websocket_connect("/api/ws", headers={"Origin": "http://127.0.0.1:5173"}) as ws:
        assert ws.receive_json() == {"hello": True}


def test_token_mode_requires_token_even_for_null_origin():
    client = _secured_app("s3cret")
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/thing", headers={"Origin": "null"}).status_code == 403
    assert client.get("/api/thing", headers={"X-CodeBook-Token": "wrong"}).status_code == 403
    assert client.get("/api/thing", headers={"X-CodeBook-Token": "s3cret", "Origin": "null"}).status_code == 200
    with pytest.raises(Exception):
        with client.websocket_connect("/api/ws") as ws:
            ws.receive_json()
    with client.websocket_connect("/api/ws?token=s3cret") as ws:
        assert ws.receive_json() == {"hello": True}


# ----------------------------------------------------------------------- python
@pytest.fixture
def py_kernel(tmp_path):
    kernel = PythonKernelManager(Settings(workspace_dir=tmp_path, python_execution_timeout=3.0))
    yield kernel
    kernel.shutdown()


def test_python_interactive_input_streams_and_keeps_state(py_kernel):
    py_kernel.execute(_request("python", [("a", "base = 10")], "a"))
    session = py_kernel.start_interactive(_request("python", [("b", "n = int(input('n? '))\nprint(base + n)\nresult = n")], "b"))

    def respond(event):
        if event["type"] == "stdout" and "n?" in event["text"]:
            session.send_stdin("5")

    events = _drain(session, on_event=respond)
    out = "".join(e.get("text", "") for e in events if e["type"] == "stdout")
    assert "n? " in out and "15" in out
    assert events[-1]["code"] == 0
    follow_up = py_kernel.execute(_request("python", [("c", "print(result * 2)")], "c"))
    assert follow_up.stdout.strip() == "10"


def test_python_infinite_loop_times_out_and_keeps_state(py_kernel):
    py_kernel.execute(_request("python", [("a", "keep = 7")], "a"))
    started = time.monotonic()
    result = py_kernel.execute(_request("python", [("b", "while True: pass")], "b"))
    assert result.status == "stopped"
    assert time.monotonic() - started < 10
    assert "timed out" in result.stderr
    # KeyboardInterrupt unwound the loop; globals survive.
    assert py_kernel.execute(_request("python", [("c", "print(keep)")], "c")).stdout.strip() == "7"


def _wait_for(predicate, timeout: float = 20.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(0.05)
    raise AssertionError("condition not reached in time")


def _running_binary(kernel, notebook_id: str) -> bool:
    with kernel._lock:
        processes = list(kernel._processes.get(notebook_id, ()))
    compilers = ("g++", "gcc", "clang", "javac", "c++")
    return any(
        p.poll() is None and not any(c in Path(str(p.args[0] if isinstance(p.args, (list, tuple)) else p.args)).name.lower() for c in compilers)
        for p in processes
    )


def test_python_interrupt_stops_running_cell(py_kernel):
    holder: dict = {}
    thread = threading.Thread(target=lambda: holder.setdefault("r", py_kernel.execute(_request("python", [("a", "import time\nwhile True: time.sleep(0.01)")], "a"))))
    thread.start()
    _wait_for(lambda: any(w.busy for w in py_kernel._workers.values()))
    time.sleep(0.3)
    py_kernel.interrupt("nb")
    thread.join(5)
    assert not thread.is_alive()
    assert holder["r"].status == "stopped"


def test_python_sys_exit_does_not_kill_kernel(py_kernel):
    py_kernel.execute(_request("python", [("a", "alive = 'yes'")], "a"))
    res = py_kernel.execute(_request("python", [("b", "import sys\nsys.exit(0)")], "b"))
    assert res.status == "success"
    assert py_kernel.execute(_request("python", [("c", "print(alive)")], "c")).stdout.strip() == "yes"


def test_python_os_level_output_does_not_corrupt_protocol(py_kernel):
    res = py_kernel.execute(_request("python", [("a", "import os\nos.write(1, b'raw-fd-output\\n')\nprint('after')")], "a"))
    assert res.status == "success"
    assert "after" in res.stdout
    assert py_kernel.execute(_request("python", [("b", "print(1 + 1)")], "b")).stdout.strip() == "2"


def test_router_restart_targets_language_and_notebook(tmp_path):
    router = KernelRouter(Settings(workspace_dir=tmp_path))
    try:
        router.execute(_request("python", [("a", "secret = 42")], "a", notebook="nbR"))
        router.execute(_request("python", [("a", "other = 1")], "a", notebook="nbKeep"))
        router.restart("python", "nbR")
        assert router.execute(_request("python", [("b", "print(secret)")], "b", notebook="nbR")).status == "error"
        assert router.execute(_request("python", [("b", "print(other)")], "b", notebook="nbKeep")).stdout.strip() == "1"
    finally:
        router.shutdown()


# -------------------------------------------------------------------------- c++
@needs_gpp
def test_cpp_printf_in_replayed_cell_is_silenced(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    res = kernel.execute(_request("cpp", [("a", 'printf("PRIOR\\n");'), ("b", 'cout << "TARGET" << endl;')], "b"))
    assert res.status == "success", res.stderr
    assert res.stdout == "TARGET\n"


@needs_gpp
def test_cpp_function_and_struct_redefinition_latest_wins(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    cells = [
        ("a", "struct P { int x; };\nint f() { return 1; }"),
        ("b", "struct P { int x, y; };\nint f() { return 2; }\nP p{3, 4};\ncout << f() << p.y;"),
    ]
    res = kernel.execute(_request("cpp", cells, "b"))
    assert res.status == "success", res.stderr
    assert res.stdout.strip() == "24"


@needs_gpp
def test_cpp_overloads_are_not_deduplicated(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    res = kernel.execute(_request("cpp", [("a", "int g(int x) { return x; }"), ("b", "double g(double x) { return x * 2; }\ncout << g(3) << ' ' << g(1.5);")], "b"))
    assert res.status == "success", res.stderr
    assert res.stdout.strip() == "3 3"


@needs_gpp
def test_cpp_block_comments_and_else_on_next_line(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    source = "/* { not a brace */\nint v = 3;\nif (v > 2) {\n  cout << \"big\";\n}\nelse {\n  cout << \"small\";\n}"
    res = kernel.execute(_request("cpp", [("a", source)], "a"))
    assert res.status == "success", res.stderr
    assert res.stdout.strip() == "big"


@needs_gpp
def test_cpp_top_level_return_in_prior_cell_does_not_end_replay(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    res = kernel.execute(_request("cpp", [("a", "int z = 1;\nreturn 0;"), ("b", "cout << z + 1;")], "b"))
    assert res.status == "success", res.stderr
    assert res.stdout.strip() == "2"


@needs_gpp
def test_cpp_stringstream_getline_is_not_treated_as_stdin(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    source = '#include <sstream>\nstringstream ss("a,b");\nstring tok;\nwhile (getline(ss, tok, \',\')) cout << tok;'
    assert not kernel.source_reads_stdin(source)
    assert kernel.source_reads_stdin("int n; cin >> n;")
    assert not kernel.source_reads_stdin('// cin >> n;\ncout << "cin >> x";')


@needs_gpp
def test_cpp_compile_cache_reuses_binary(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    req = _request("cpp", [("a", f'cout << "cache-{time.time_ns()}";')], "a")
    first = kernel.execute(req)
    started = time.perf_counter()
    second = kernel.execute(req)
    assert first.stdout == second.stdout
    assert time.perf_counter() - started < first.executionTime


@needs_gpp
def test_cpp_interactive_session_reads_stdin(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    session = kernel.start_interactive(_request("cpp", [("a", "int n;\ncout << \"n?\" << endl;\ncin >> n;\ncout << n * 3;")], "a"))

    def respond(event):
        if event["type"] == "stdout" and "n?" in event["text"]:
            session.send_stdin("7")

    events = _drain(session, timeout=60, on_event=respond)
    assert "21" in "".join(e.get("text", "") for e in events if e["type"] == "stdout")
    assert events[-1]["code"] == 0


@needs_gpp
def test_cpp_interrupt_only_affects_its_notebook(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path, execution_timeout=6))
    results: dict[str, object] = {}

    def run(nb: str) -> None:
        results[nb] = kernel.execute(_request("cpp", [("a", f"// {nb}\nwhile (true) {{}}")], "a", notebook=nb))

    threads = [threading.Thread(target=run, args=(nb,)) for nb in ("one", "two")]
    for t in threads:
        t.start()
    # Wait until both programs are actually running (not still compiling).
    _wait_for(lambda: all(_running_binary(kernel, nb) for nb in ("one", "two")), timeout=30)
    kernel.interrupt("one")
    threads[0].join(10)
    assert not threads[0].is_alive()
    assert threads[1].is_alive()
    threads[1].join(15)
    assert results["one"].message == "Execution stopped" and "interrupted" in results["one"].stderr.lower()
    assert "timed out" in results["two"].stderr.lower()


# ---------------------------------------------------------------------- c/java
@needs_gcc
def test_c_export_is_valid_c(tmp_path):
    source = export_notebook_c([ExecutionCell(id="a", source='#include <stdio.h>\nprintf("hi\\n");')])
    assert "iostream" not in source and "namespace" not in source
    (tmp_path / "out.c").write_text(source)
    result = subprocess.run(["gcc", "-std=c11", "out.c", "-o", "out"], cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr


@needs_java
def test_java_locals_can_be_redeclared_and_seen_by_methods(tmp_path):
    kernel = JavaKernelManager(Settings(workspace_dir=tmp_path))
    cells = [
        ("a", "int x = 1;\nint[] arr = {1, 2, 3};"),
        ("b", "int twice() { return x * 2; }"),
        ("c", "int x = 5;\nx++;\nSystem.out.println(twice() + arr.length);"),
    ]
    res = kernel.execute(_request("java", cells, "c"))
    assert res.status == "success", res.stderr
    assert res.stdout.strip() == "15"


@needs_java
def test_java_export_compiles_and_runs(tmp_path):
    source = build_java_export([
        ExecutionCell(id="m", type="markdown", source="# Title"),
        ExecutionCell(id="a", source="int add(int a, int b) { return a + b; }"),
        ExecutionCell(id="b", source="int base = 40;\nSystem.out.println(add(base, 2));"),
    ])
    (tmp_path / "Main.java").write_text(source)
    compiled = subprocess.run(["javac", "Main.java"], cwd=tmp_path, capture_output=True, text=True)
    assert compiled.returncode == 0, compiled.stderr
    ran = subprocess.run(["java", "-cp", ".", "Main"], cwd=tmp_path, capture_output=True, text=True)
    assert ran.stdout.strip() == "42"


# ----------------------------------------------------------------- persistence
def test_cppnb_keeps_recorded_language(tmp_path):
    repo = NotebookRepository(Settings(workspace_dir=tmp_path))
    (repo.notebooks_dir / "old.cppnb").write_text(json.dumps({"metadata": {"name": "x", "language": "python"}, "cells": []}))
    assert repo.load("old").metadata.language == "python"


def test_save_is_atomic_and_versioned(tmp_path):
    from app.models.notebook import NotebookDocument, NotebookMetadata

    repo = NotebookRepository(Settings(workspace_dir=tmp_path))
    saved = repo.save(NotebookDocument(metadata=NotebookMetadata(name="Atomic")))
    assert saved.version == 2
    leftovers = [p.name for p in repo.notebooks_dir.iterdir() if p.name.endswith(".tmp")]
    assert leftovers == []


def test_examples_are_seeded_once(tmp_path):
    bundled = tmp_path / "bundle"
    bundled.mkdir()
    (bundled / "sample.cbnb").write_text(json.dumps({"metadata": {"name": "Sample", "language": "cpp"}, "cells": []}))
    import os

    os.environ["CODEBOOK_EXAMPLES_DIR"] = str(bundled)
    try:
        repo = NotebookRepository(Settings(workspace_dir=tmp_path / "ws"))
        repo.ensure_examples()
        assert (repo.notebooks_dir / "sample.cbnb").exists()
        (repo.notebooks_dir / "sample.cbnb").unlink()
        repo.ensure_examples()
        assert not (repo.notebooks_dir / "sample.cbnb").exists()
    finally:
        os.environ.pop("CODEBOOK_EXAMPLES_DIR", None)


# --------------------------------------------------------------------------- ai
def test_ai_groq_http_error_is_reported_not_crash(monkeypatch):
    import asyncio

    from app.ai import service as ai

    calls = []

    def fake_open(req, *, timeout):
        calls.append(json.loads(req.data)["model"] if req.data else req.full_url)
        raise ai._HttpDetail(429, '{"error": {"message": "Rate limit reached. Please try again in 7.5s."}}')

    monkeypatch.setattr(ai, "_open_json", fake_open)
    svc = ai.create_ai_service_from_request(enabled=True, groq_api_key="k", groq_model="my-model", language="python")
    with pytest.raises(RuntimeError) as info:
        asyncio.run(svc.chat([{"role": "user", "content": "hi"}], ""))
    # Reported in plain words, with the wait the provider asked for.
    assert "limit reached" in str(info.value) and "7s" in str(info.value)
    assert ai.error_kind(info.value) == "rate_limit"
    assert calls[:2] == ["my-model", ai.FALLBACK_GROQ_MODEL]


def test_ai_uses_selected_model_and_language(monkeypatch):
    import asyncio

    from app.ai import service as ai

    seen = {}

    def fake_open(req, *, timeout):
        body = json.loads(req.data)
        seen["model"] = body["model"]
        seen["system"] = body["messages"][0]["content"]
        return {"choices": [{"message": {"content": "ok"}}]}

    monkeypatch.setattr(ai, "_open_json", fake_open)
    svc = ai.create_ai_service_from_request(enabled=True, groq_api_key="k", groq_model="chosen", language="python")
    assert asyncio.run(svc.explain_cell(type("C", (), {"notebook_id": "n", "cell_id": "c", "source": "x=1"})())) == "ok"
    assert seen["model"] == "chosen"
    assert "Python" in seen["system"] and "ChatGPT" not in seen["system"]


@needs_java
def test_java_full_program_cell_runs_its_main(tmp_path):
    kernel = JavaKernelManager(Settings(workspace_dir=tmp_path))
    program = (
        "public class Solution {\n"
        "    static int sq(int x) { return x * x; }\n"
        "    public static void main(String[] args) {\n"
        '        System.out.println("sq=" + sq(4));\n'
        "    }\n"
        "}\n"
    )
    res = kernel.execute(_request("java", [("a", program)], "a"))
    assert res.status == "success", res.stderr
    assert res.stdout.strip() == "sq=16"
    # A later cell can use the class without re-running the earlier main.
    res = kernel.execute(_request("java", [("a", program), ("b", "System.out.println(Solution.sq(5));")], "b"))
    assert res.status == "success", res.stderr
    assert res.stdout.strip() == "25"


@needs_java
def test_java_class_named_main_does_not_clash(tmp_path):
    kernel = JavaKernelManager(Settings(workspace_dir=tmp_path))
    program = (
        "public class Main {\n"
        '    static String hi() { return "hi"; }\n'
        "    public static void main(String[] args) {\n"
        "        System.out.println(Main.hi());\n"
        "    }\n"
        "}\n"
    )
    res = kernel.execute(_request("java", [("a", program)], "a"))
    assert res.status == "success", res.stderr
    assert res.stdout.strip() == "hi"
