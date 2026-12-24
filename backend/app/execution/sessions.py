"""Interactive (streaming stdin/stdout) execution sessions.

A session is created by a kernel and consumed by the websocket route.  All
communication goes through ``events`` (a thread-safe queue of JSON-ready
dicts) so the route does not need to know anything language specific:

    {"type": "status", "status": "compiling" | "running"}
    {"type": "stdout" | "stderr", "text": "..."}
    {"type": "stderr", "text": "...", "diagnostics": [...]}
    {"type": "error", "text": "..."}
    {"type": "exit", "code": int | None, "elapsed": float}   # always last
"""
from __future__ import annotations

import queue
import subprocess
import threading
import time
from typing import Any, Callable

from app.execution.process_utils import decode_output, terminate_process_tree


class InteractiveSession:
    def __init__(self) -> None:
        self.events: queue.Queue[dict[str, Any]] = queue.Queue()
        self.started = time.perf_counter()
        self._finished = threading.Event()

    @property
    def finished(self) -> bool:
        return self._finished.is_set()

    def emit(self, event_type: str, **payload: Any) -> None:
        if self._finished.is_set():
            return
        self.events.put({"type": event_type, **payload})

    def finish(self, code: int | None) -> None:
        if self._finished.is_set():
            return
        self.events.put({"type": "exit", "code": code, "elapsed": round(time.perf_counter() - self.started, 4)})
        self._finished.set()

    def fail(self, text: str) -> None:
        self.emit("error", text=text)
        self.finish(None)

    # Overridden by concrete sessions -------------------------------------
    def send_stdin(self, text: str) -> None:  # pragma: no cover - interface
        raise NotImplementedError

    def interrupt(self) -> None:  # pragma: no cover - interface
        raise NotImplementedError

    def close(self) -> None:
        self.interrupt()


class ProcessSession(InteractiveSession):
    """Streams a subprocess; created first, process attached later (after
    compilation) via :meth:`attach`."""

    def __init__(self) -> None:
        super().__init__()
        self._process: subprocess.Popen[bytes] | None = None
        self._lock = threading.Lock()
        self._cancelled = False

    @property
    def cancelled(self) -> bool:
        return self._cancelled

    def attach(self, process: subprocess.Popen[bytes], on_exit: Callable[[], None] | None = None) -> None:
        with self._lock:
            self._process = process
            cancelled = self._cancelled
        if cancelled:
            terminate_process_tree(process)

        remaining = [2]
        done_lock = threading.Lock()

        def reader(name: str, stream) -> None:
            try:
                while True:
                    chunk = stream.read1(4096) if hasattr(stream, "read1") else stream.read(4096)
                    if not chunk:
                        break
                    self.emit(name, text=decode_output(chunk))
            except (OSError, ValueError):
                pass
            finally:
                with done_lock:
                    remaining[0] -= 1
                    last = remaining[0] == 0
                if last:
                    try:
                        process.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        terminate_process_tree(process)
                    try:
                        if on_exit:
                            on_exit()
                    finally:
                        self.finish(process.returncode)

        threading.Thread(target=reader, args=("stdout", process.stdout), daemon=True).start()
        threading.Thread(target=reader, args=("stderr", process.stderr), daemon=True).start()

    def send_stdin(self, text: str) -> None:
        process = self._process
        if not process or not process.stdin or process.poll() is not None:
            return
        try:
            process.stdin.write((text + "\n").encode("utf-8", errors="replace"))
            process.stdin.flush()
        except OSError:
            pass

    def interrupt(self) -> None:
        with self._lock:
            self._cancelled = True
            process = self._process
        if process is not None:
            terminate_process_tree(process)
