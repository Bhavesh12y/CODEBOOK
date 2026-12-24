"""Shared engine for kernels that keep one long-lived worker process per
notebook (Python, and Java through JShell).

Workers speak a JSON-lines protocol (see :mod:`app.execution.python_worker`):
the backend writes requests to the worker's stdin and reads results, output
streams, rich displays and completion replies from its stdout.
"""
from __future__ import annotations

import hashlib
import json
import queue
import subprocess
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Callable

from app.config import Settings, get_settings
from app.execution.process_utils import MAX_CAPTURED_OUTPUT, TRUNCATION_NOTICE, child_environment, new_process_group_kwargs, terminate_process_tree
from app.execution.sessions import InteractiveSession
from app.execution.toolchain import ToolchainDetector
from app.models.execution import (
    CompletionItem,
    CompletionRequest,
    CompletionResponse,
    DisplayOutput,
    ExecuteAllCellResult,
    ExecuteAllRequest,
    ExecuteAllResponse,
    ExecuteRequest,
    ExecutionDiagnostic,
    ExecutionResult,
)

INTERRUPT_GRACE_SECONDS = 2.0
MAX_TOTAL_DISPLAY_BYTES = 24 * 1024 * 1024
COMPLETION_TIMEOUT_SECONDS = 8.0


class WorkerDied(RuntimeError):
    pass


class WorkerProcess:
    """One worker process plus the threads that read its pipes."""

    def __init__(self, command: list[str], cwd: Path, env: dict[str, str], startup_timeout: float, label: str, config_key: str = "") -> None:
        self.label = label
        self.config_key = config_key
        self.process = subprocess.Popen(
            command,
            cwd=str(cwd),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env=env,
            **new_process_group_kwargs(),  # type: ignore[arg-type]
        )
        self.messages: queue.Queue[dict[str, Any] | None] = queue.Queue()
        self.exec_lock = threading.Lock()
        self.busy = False
        # cell id -> hash of the source it last ran with (in this process)
        self.executed: dict[str, str] = {}
        self._write_lock = threading.Lock()
        self._completions: dict[str, queue.Queue[dict[str, Any]]] = {}
        self._completions_lock = threading.Lock()
        self._startup_stderr: list[str] = []
        self._ready = False
        threading.Thread(target=self._read_protocol, daemon=True).start()
        threading.Thread(target=self._read_stray_stderr, daemon=True).start()
        try:
            ready = self.next_message(startup_timeout)
        except TimeoutError:
            ready = None
        if ready is None or ready.get("type") != "ready":
            self.kill()
            time.sleep(0.05)
            detail = "".join(self._startup_stderr).strip()
            raise WorkerDied(f"{label} failed to start." + (f"\n{detail[-2000:]}" if detail else ""))
        self._ready = True

    def _read_protocol(self) -> None:
        assert self.process.stdout is not None
        for raw in iter(self.process.stdout.readline, b""):
            line = raw.decode("utf-8", errors="replace").strip()
            if not line:
                continue
            try:
                message = json.loads(line)
            except ValueError:
                self.messages.put({"type": "stream", "name": "stderr", "text": line + "\n"})
                continue
            if message.get("type") == "completion":
                with self._completions_lock:
                    waiter = self._completions.pop(str(message.get("id")), None)
                if waiter is not None:
                    waiter.put(message)
                continue
            self.messages.put(message)
        self.messages.put(None)

    def _read_stray_stderr(self) -> None:
        # Output written straight to fd 1/2 (os.system, C extensions, crashes).
        assert self.process.stderr is not None
        while True:
            chunk = self.process.stderr.read1(4096) if hasattr(self.process.stderr, "read1") else self.process.stderr.read(4096)
            if not chunk:
                break
            text = chunk.decode("utf-8", errors="replace")
            if not self._ready:
                self._startup_stderr.append(text)
                continue
            self.messages.put({"type": "stream", "name": "stderr", "text": text})

    @property
    def alive(self) -> bool:
        return self.process.poll() is None

    def send(self, message: dict[str, Any]) -> None:
        if not self.alive or self.process.stdin is None:
            raise WorkerDied(f"{self.label} is not running.")
        data = (json.dumps(message) + "\n").encode("utf-8")
        with self._write_lock:
            try:
                self.process.stdin.write(data)
                self.process.stdin.flush()
            except OSError as exc:
                raise WorkerDied(str(exc)) from exc

    def next_message(self, timeout: float | None) -> dict[str, Any] | None:
        """Next protocol message; ``None`` means the worker exited."""
        try:
            return self.messages.get(timeout=timeout)
        except queue.Empty:
            raise TimeoutError from None

    def complete(
        self, payload: dict[str, Any], timeout: float = COMPLETION_TIMEOUT_SECONDS, action: str = "complete"
    ) -> dict[str, Any] | None:
        """Ask the worker something on the side channel (completion, docs) and wait for its reply."""
        request_id = uuid.uuid4().hex
        waiter: queue.Queue[dict[str, Any]] = queue.Queue(maxsize=1)
        with self._completions_lock:
            self._completions[request_id] = waiter
        try:
            self.send({**payload, "action": action, "id": request_id})
            return waiter.get(timeout=timeout)
        except (queue.Empty, WorkerDied):
            return None
        finally:
            with self._completions_lock:
                self._completions.pop(request_id, None)

    def kill(self) -> None:
        terminate_process_tree(self.process)


class PersistentInteractiveSession(InteractiveSession):
    def __init__(self, kernel: "PersistentKernelManager", notebook_id: str) -> None:
        super().__init__()
        self._kernel = kernel
        self._notebook_id = notebook_id
        self.worker: WorkerProcess | None = None

    def send_stdin(self, text: str) -> None:
        if self.worker and not self.finished:
            try:
                self.worker.send({"action": "stdin", "text": text})
            except WorkerDied:
                pass

    def interrupt(self) -> None:
        if not self.finished:
            self._kernel.interrupt(self._notebook_id)


def _source_hash(source: str) -> str:
    return hashlib.sha1(source.encode("utf-8", errors="replace")).hexdigest()


class _Collector:
    """Accumulates streams and displays with size caps."""

    def __init__(self) -> None:
        self.buffers: dict[str, list[str]] = {"stdout": [], "stderr": []}
        self.sizes = {"stdout": 0, "stderr": 0}
        self.truncated = {"stdout": False, "stderr": False}
        self.displays: list[DisplayOutput] = []
        self.display_bytes = 0
        self.display_dropped = False

    def on_stream(self, name: str, text: str) -> None:
        name = name if name in self.buffers else "stderr"
        if self.sizes[name] >= MAX_CAPTURED_OUTPUT:
            self.truncated[name] = True
            return
        keep = text[: MAX_CAPTURED_OUTPUT - self.sizes[name]]
        self.buffers[name].append(keep)
        self.sizes[name] += len(keep)
        if len(keep) < len(text):
            self.truncated[name] = True

    def on_display(self, mime: str, data: str, text: str | None) -> None:
        if self.display_bytes + len(data) > MAX_TOTAL_DISPLAY_BYTES:
            self.display_dropped = True
            return
        self.display_bytes += len(data)
        self.displays.append(DisplayOutput(mime=mime, data=data, text=text))

    def text(self, name: str) -> str:
        parts = list(self.buffers[name])
        if self.truncated[name]:
            parts.append(TRUNCATION_NOTICE.format(limit=MAX_CAPTURED_OUTPUT // (1024 * 1024)))
        if name == "stderr" and self.display_dropped:
            parts.append("\n[CodeBook] Some rich output was dropped (too large).\n")
        return "".join(parts)


class PersistentKernelManager:
    mode = "persistent-process"
    language = "python"
    display_name = "Python"
    startup_timeout = 15.0
    # Re-run earlier successful cells (silently) the first time a notebook's
    # worker sees them, so state survives a backend or app restart.
    replay_on_fresh = False

    def __init__(self, settings: Settings | None = None, toolchain_detector: ToolchainDetector | None = None) -> None:
        self.settings = settings or get_settings()
        self.toolchain_detector = toolchain_detector or ToolchainDetector(self.settings)
        self._workers: dict[str, WorkerProcess] = {}
        self._lock = threading.Lock()

    # ----------------------------------------------------------------- hooks
    def worker_command(self, request: ExecuteRequest | CompletionRequest | None) -> list[str]:
        raise NotImplementedError

    def worker_env(self) -> dict[str, str]:
        return child_environment({"PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1", "PYTHONUTF8": "1"})

    def worker_config_key(self, request: ExecuteRequest | CompletionRequest | None) -> str:
        """Workers are recreated when this changes (e.g. new JVM flags)."""
        return ""

    def execution_timeout(self) -> float | None:
        return self.settings.python_execution_timeout or None

    # -------------------------------------------------------------- workers
    @property
    def kernel_label(self) -> str:
        return f"{self.display_name} kernel"

    def _worker(self, notebook_id: str, request: ExecuteRequest | CompletionRequest | None = None) -> WorkerProcess:
        config_key = self.worker_config_key(request)
        with self._lock:
            worker = self._workers.get(notebook_id)
            if worker and worker.alive and worker.config_key == config_key:
                return worker
            if worker:
                worker.kill()
                self._workers.pop(notebook_id, None)
        command = self.worker_command(request)
        cwd = self.settings.notebooks_dir
        cwd.mkdir(parents=True, exist_ok=True)
        worker = WorkerProcess(command, cwd, self.worker_env(), self.startup_timeout, self.kernel_label, config_key)
        with self._lock:
            existing = self._workers.get(notebook_id)
            if existing and existing.alive and existing.config_key == config_key:
                worker.kill()  # lost a race with another request
                return existing
            self._workers[notebook_id] = worker
        return worker

    def _drop_worker(self, notebook_id: str, worker: WorkerProcess | None = None) -> None:
        with self._lock:
            current = self._workers.get(notebook_id)
            if current is not None and (worker is None or current is worker):
                del self._workers[notebook_id]
            else:
                current = worker
        if current is not None:
            current.kill()

    # ------------------------------------------------------------ lifecycle
    def start(self) -> dict[str, str]:
        return {"status": "ready", "mode": self.mode}

    def restart(self, notebook_id: str | None = None) -> dict[str, str]:
        with self._lock:
            targets = list(self._workers) if notebook_id is None else [notebook_id]
        for nb in targets:
            self._drop_worker(nb)
        return {"status": "ready", "mode": self.mode, "message": "Kernel state cleared."}

    def restart_notebook(self, notebook_id: str) -> dict[str, str]:
        return self.restart(notebook_id)

    def stop(self, notebook_id: str | None = None) -> dict[str, str]:
        self.restart(notebook_id)
        return {"status": "stopped"}

    def shutdown(self) -> None:
        self.restart(None)

    def interrupt(self, notebook_id: str | None = None) -> dict[str, str]:
        with self._lock:
            targets = [(nb, w) for nb, w in self._workers.items() if notebook_id is None or nb == notebook_id]
        interrupted = False
        for nb, worker in targets:
            if not worker.busy:
                continue
            interrupted = True
            try:
                worker.send({"action": "interrupt"})
            except WorkerDied:
                self._drop_worker(nb, worker)
                continue
            threading.Thread(target=self._escalate, args=(nb, worker), daemon=True).start()
        return {"status": "stopping" if interrupted else "idle"}

    def _escalate(self, notebook_id: str, worker: WorkerProcess) -> None:
        """Kill a worker that ignores the interrupt (e.g. stuck in native code)."""
        deadline = time.monotonic() + INTERRUPT_GRACE_SECONDS
        while time.monotonic() < deadline:
            if not worker.busy:
                return
            time.sleep(0.05)
        if worker.busy:
            self._drop_worker(notebook_id, worker)

    # ------------------------------------------------------------ execution
    def _run(
        self,
        worker: WorkerProcess,
        notebook_id: str,
        request: dict[str, Any],
        *,
        timeout: float | None,
        on_stream: Callable[[str, str], None] | None = None,
        on_display: Callable[[str, str, str | None], None] | None = None,
        on_input_request: Callable[[], None] | None = None,
    ) -> dict[str, Any]:
        """Send an execute request and pump messages until the result arrives."""
        with worker.exec_lock:
            worker.busy = True
            try:
                worker.send(request)
                deadline = None if timeout is None else time.monotonic() + timeout
                interrupted_for_timeout = False
                while True:
                    remaining = None if deadline is None else max(0.0, deadline - time.monotonic())
                    try:
                        message = worker.next_message(0.25 if remaining is None else min(0.25, remaining))
                    except TimeoutError:
                        if deadline is not None and time.monotonic() >= deadline:
                            if not interrupted_for_timeout:
                                interrupted_for_timeout = True
                                try:
                                    worker.send({"action": "interrupt"})
                                except WorkerDied:
                                    pass
                                deadline = time.monotonic() + INTERRUPT_GRACE_SECONDS
                                continue
                            self._drop_worker(notebook_id, worker)
                            return {"type": "result", "status": "stopped", "exitCode": None, "timedOut": True, "killed": True}
                        if not worker.alive and worker.messages.empty():
                            raise WorkerDied(f"{self.kernel_label} exited unexpectedly.")
                        continue
                    if message is None:
                        raise WorkerDied(f"{self.kernel_label} exited unexpectedly.")
                    kind = message.get("type")
                    if kind == "stream":
                        if on_stream:
                            on_stream(message.get("name", "stdout"), message.get("text", ""))
                    elif kind == "display":
                        if on_display:
                            on_display(str(message.get("mime", "text/plain")), str(message.get("data", "")), message.get("text"))
                    elif kind == "input_request":
                        if on_input_request:
                            on_input_request()
                    elif kind == "result":
                        if interrupted_for_timeout:
                            message["timedOut"] = True
                        return message
            finally:
                worker.busy = False

    def _target_code(self, request: ExecuteRequest) -> tuple[str, Any]:
        target = next((c for c in request.cells if c.id == request.cellId), None)
        return (request.code or (target.source if target else "")), target

    def _restore_state(self, worker: WorkerProcess, request: ExecuteRequest) -> list[str]:
        """Silently run earlier successful cells this worker has never seen."""
        if not self.replay_on_fresh:
            return []
        notices: list[str] = []
        code_cells = [c for c in request.cells if c.type == "code"]
        order = {c.id: i + 1 for i, c in enumerate(request.cells)}
        restored = 0
        for cell in code_cells:
            if cell.id == request.cellId:
                break
            if not cell.committed or not cell.source.strip() or cell.id in worker.executed:
                continue
            result = self._run(
                worker,
                request.notebookId,
                {"action": "execute", "cellId": cell.id, "code": cell.source, "stdin": "", "interactive": False},
                timeout=self.execution_timeout(),
            )
            worker.executed[cell.id] = _source_hash(cell.source)
            if result.get("status") == "success":
                restored += 1
            else:
                notices.append(f"Cell {order.get(cell.id, '?')} could not be restored after the kernel started: {result.get('message') or result.get('status')}.")
        if restored:
            notices.append(f"Kernel started: re-ran {restored} earlier cell{'s' if restored != 1 else ''} to restore notebook state.")
        return notices

    def _worker_or_error(self, request: ExecuteRequest, started: float) -> tuple[WorkerProcess | None, ExecutionResult | None]:
        try:
            return self._worker(request.notebookId, request), None
        except (WorkerDied, OSError) as exc:
            return None, ExecutionResult(
                status="error",
                stderr=f"{exc}\n",
                executionTime=round(time.perf_counter() - started, 4),
                message=f"{self.kernel_label} unavailable",
            )

    def execute(self, request: ExecuteRequest) -> ExecutionResult:
        start = time.perf_counter()
        code, target = self._target_code(request)
        if target and target.type == "markdown":
            return ExecutionResult(status="success", executionTime=0.0)

        worker, failure = self._worker_or_error(request, start)
        if failure is not None:
            return failure
        assert worker is not None
        collector = _Collector()
        timeout = self.execution_timeout()
        notices: list[str] = []
        try:
            notices = self._restore_state(worker, request)
            result = self._run(
                worker,
                request.notebookId,
                {"action": "execute", "cellId": request.cellId, "code": code, "stdin": request.stdin or "", "interactive": False},
                timeout=timeout,
                on_stream=collector.on_stream,
                on_display=collector.on_display,
            )
            worker.executed[request.cellId] = _source_hash(code)
        except WorkerDied as exc:
            self._drop_worker(request.notebookId)
            return ExecutionResult(
                status="error",
                stdout=collector.text("stdout"),
                stderr=collector.text("stderr") + f"{exc}\nThe {self.kernel_label} was restarted; notebook state was cleared.\n",
                exitCode=None,
                executionTime=round(time.perf_counter() - start, 4),
                displays=collector.displays,
                message=f"{self.kernel_label} died",
            )

        stdout = collector.text("stdout")
        stderr = collector.text("stderr")
        message = result.get("message")
        if result.get("timedOut"):
            note = f"Execution timed out after {timeout:g}s."
            if result.get("killed"):
                note += f" The {self.kernel_label} did not respond to the interrupt and was restarted; notebook state was cleared."
            stderr = (stderr + "\n" if stderr and not stderr.endswith("\n") else stderr) + note + "\n"
            message = "Execution stopped"
            status = "stopped"
        else:
            status = result.get("status", "error")
        notices.extend(str(n) for n in result.get("notices", []) or [])
        return ExecutionResult(
            status=status,
            stdout=stdout,
            stderr=stderr,
            exitCode=result.get("exitCode"),
            executionTime=round(time.perf_counter() - start, 4),
            diagnostics=[ExecutionDiagnostic(**d) for d in result.get("diagnostics", [])],
            message=message,
            displays=collector.displays,
            notices=notices,
        )

    def execute_all(self, request: ExecuteAllRequest) -> ExecuteAllResponse:
        started = time.perf_counter()
        results: list[ExecuteAllCellResult] = []
        final_status = "success"
        for cell in [c for c in request.cells if c.type == "code"]:
            res = self.execute(
                ExecuteRequest(
                    notebookId=request.notebookId,
                    cellId=cell.id,
                    code=cell.source,
                    language=self.language,
                    stdin=request.stdin,
                    cells=request.cells,
                    options=request.options,
                )
            )
            results.append(ExecuteAllCellResult(cellId=cell.id, result=res))
            if res.status != "success":
                final_status = res.status
                if not request.continueOnError:
                    break
        return ExecuteAllResponse(status=final_status, results=results, executionTime=round(time.perf_counter() - started, 4))

    def start_interactive(self, request: ExecuteRequest) -> PersistentInteractiveSession:
        session = PersistentInteractiveSession(self, request.notebookId)
        code, _ = self._target_code(request)

        def run() -> None:
            try:
                session.emit("status", status="running")
                worker = self._worker(request.notebookId, request)
                session.worker = worker
                for notice in self._restore_state(worker, request):
                    session.emit("notice", text=notice)
                result = self._run(
                    worker,
                    request.notebookId,
                    {"action": "execute", "cellId": request.cellId, "code": code, "stdin": "", "interactive": True},
                    timeout=None,
                    on_stream=lambda name, text: session.emit("stderr" if name == "stderr" else "stdout", text=text),
                    on_display=lambda mime, data, text: session.emit("display", mime=mime, data=data, text=text),
                )
                worker.executed[request.cellId] = _source_hash(code)
                diagnostics = result.get("diagnostics") or []
                if diagnostics:
                    session.emit("stderr", text="", diagnostics=diagnostics)
                status = result.get("status")
                session.finish(0 if status == "success" else (result.get("exitCode") or 1))
            except WorkerDied as exc:
                self._drop_worker(request.notebookId)
                session.emit("stderr", text=f"{exc}\nThe {self.kernel_label} was restarted; notebook state was cleared.\n")
                session.finish(None)
            except Exception as exc:  # pragma: no cover - defensive
                session.fail(f"Interactive execution failed: {exc}")

        threading.Thread(target=run, daemon=True).start()
        return session

    # ----------------------------------------------------------- completion
    def complete(self, request: CompletionRequest) -> CompletionResponse:
        try:
            worker = self._worker(request.notebookId, request)
        except (WorkerDied, OSError):
            return CompletionResponse()
        reply = worker.complete({"code": request.code, "line": request.line, "column": request.column})
        if not reply:
            return CompletionResponse()
        items = []
        for raw in reply.get("items", [])[:200]:
            try:
                items.append(CompletionItem(**raw))
            except (TypeError, ValueError):
                continue
        return CompletionResponse(items=items, source=str(reply.get("source", "kernel")))
