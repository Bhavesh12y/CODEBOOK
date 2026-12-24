"""Persistent Java kernel built on JShell.

Each notebook gets one JShell session, so a cell runs exactly once: earlier
cells are not re-executed (no repeated side effects), ``var`` works, and
methods/classes can be redefined.  If JShell is unavailable (JRE only, or a
JDK older than 9) the kernel falls back to compile-and-replay.
"""
from __future__ import annotations

import hashlib
import os
import shlex
import shutil
import subprocess
import tempfile
import threading
import uuid
from pathlib import Path

from app.config import Settings
from app.execution.java_kernel import JavaKernelManager
from app.execution.jshell_host import HOST_CLASS, HOST_SOURCE
from app.execution.persistent_kernel import PersistentKernelManager, WorkerDied
from app.execution.process_utils import child_environment
from app.execution.toolchain import ToolchainDetector
from app.models.execution import (
    CompletionRequest,
    CompletionResponse,
    ExecuteAllRequest,
    ExecuteAllResponse,
    ExecuteRequest,
    ExecutionResult,
)

HOST_COMPILE_TIMEOUT = 90.0
MAX_HOST_FAILURES = 2


class JShellUnavailable(WorkerDied):
    pass


class JShellKernelManager(PersistentKernelManager):
    mode = "jshell"
    language = "java"
    display_name = "Java"
    startup_timeout = 60.0
    replay_on_fresh = True  # restore state after an app/kernel restart

    def __init__(self, settings: Settings | None = None, toolchain_detector: ToolchainDetector | None = None) -> None:
        super().__init__(settings, toolchain_detector)
        self.fallback = JavaKernelManager(self.settings, self.toolchain_detector)
        self._host_lock = threading.Lock()
        self._host_dirs: dict[str, Path] = {}
        self._failures = 0
        self.unavailable_reason: str | None = None

    # ---------------------------------------------------------------- hooks
    def execution_timeout(self) -> float | None:
        return self.settings.execution_timeout or None

    def worker_env(self) -> dict[str, str]:
        return child_environment()

    def worker_config_key(self, request=None) -> str:
        options = getattr(request, "options", None)
        return (options.runtimeFlags or "").strip() if options else ""

    def worker_command(self, request=None) -> list[str]:
        toolchain = self.toolchain_detector.detect("java")
        if not toolchain.available or not toolchain.path or not toolchain.runtime:
            raise WorkerDied(toolchain.error or "Java (JDK 17+) is not available.")
        host_dir = self._compiled_host(toolchain.path, toolchain.version or "")
        remote_flags: list[str] = []
        flags = self.worker_config_key(request)
        if flags:
            remote_flags = shlex.split(flags, posix=os.name != "nt")
        return [
            toolchain.runtime,
            "-Dfile.encoding=UTF-8",
            "-Dstdout.encoding=UTF-8",
            "-Dstderr.encoding=UTF-8",
            "-XX:TieredStopAtLevel=1",
            "-cp",
            str(host_dir),
            HOST_CLASS,
            *remote_flags,
        ]

    def _compiled_host(self, javac: str, version: str) -> Path:
        key = hashlib.sha256((HOST_SOURCE + javac + version).encode("utf-8")).hexdigest()[:16]
        with self._host_lock:
            cached = self._host_dirs.get(key)
            if cached and (cached / f"{HOST_CLASS}.class").exists():
                return cached
            root = Path(tempfile.gettempdir()) / "codebook-cache" / "jshell-host"
            target = root / key
            if (target / f"{HOST_CLASS}.class").exists():
                self._host_dirs[key] = target
                return target
            staging = root / f"{key}.tmp-{uuid.uuid4().hex[:8]}"
            staging.mkdir(parents=True, exist_ok=True)
            try:
                source = staging / f"{HOST_CLASS}.java"
                source.write_text(HOST_SOURCE, encoding="utf-8")
                result = subprocess.run(
                    [javac, "-encoding", "UTF-8", "-nowarn", "-d", str(staging), str(source)],
                    capture_output=True,
                    text=True,
                    timeout=HOST_COMPILE_TIMEOUT,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0,
                )
                if result.returncode != 0:
                    raise JShellUnavailable(
                        "JShell is not available in this JDK; using compile-and-run mode.\n"
                        + (result.stderr or result.stdout).strip()[-1500:]
                    )
                try:
                    staging.rename(target)
                except OSError:
                    if not (target / f"{HOST_CLASS}.class").exists():
                        raise
                self._host_dirs[key] = target
                return target
            except subprocess.TimeoutExpired as exc:
                raise WorkerDied("Compiling the JShell host timed out.") from exc
            finally:
                if staging.exists():
                    shutil.rmtree(staging, ignore_errors=True)

    # ------------------------------------------------------------- fallback
    def _use_fallback(self) -> bool:
        return self.unavailable_reason is not None

    def _ensure_worker(self, request: ExecuteRequest) -> str | None:
        """Start the JShell session; returns a fallback reason on failure."""
        if self._use_fallback():
            return self.unavailable_reason
        try:
            self._worker(request.notebookId, request)
            self._failures = 0
            return None
        except JShellUnavailable as exc:
            self.unavailable_reason = str(exc).splitlines()[0]
            return self.unavailable_reason
        except (WorkerDied, OSError) as exc:
            self._failures += 1
            reason = str(exc).splitlines()[0] if str(exc) else "JShell failed to start"
            if self._failures >= MAX_HOST_FAILURES:
                self.unavailable_reason = f"{reason} Using compile-and-run mode."
            return reason

    def _fallback_execute(self, request: ExecuteRequest, reason: str) -> ExecutionResult:
        result = self.fallback.execute(request)
        result.notices = [*result.notices, f"Persistent Java kernel unavailable ({reason}); earlier cells were re-run."]
        return result

    def execute(self, request: ExecuteRequest) -> ExecutionResult:
        target = next((c for c in request.cells if c.id == request.cellId), None)
        if target and target.type == "markdown":
            return ExecutionResult(status="success", executionTime=0.0)
        toolchain = self.toolchain_detector.detect("java")
        if not toolchain.available:
            return ExecutionResult(status="error", stderr=toolchain.error or "Java toolchain is not available.", message="Toolchain unavailable")
        reason = self._ensure_worker(request)
        if reason is not None:
            return self._fallback_execute(request, reason)
        return super().execute(request)

    def execute_all(self, request: ExecuteAllRequest) -> ExecuteAllResponse:
        if self._use_fallback():
            return self.fallback.execute_all(request)
        return super().execute_all(request)

    def start_interactive(self, request: ExecuteRequest):
        reason = self._ensure_worker(request)
        if reason is not None:
            return self.fallback.start_interactive(request)
        return super().start_interactive(request)

    def complete(self, request: CompletionRequest) -> CompletionResponse:
        if self._use_fallback():
            return CompletionResponse()
        return super().complete(request)

    def documentation(self, code: str, notebook_id: str = "codebook-java-docs", timeout: float = 20.0) -> list[dict[str, str]]:
        """Javadoc (signature + raw comment) for the expression ``code`` ends with, from the learner's JDK.

        Uses its own JShell session, so it never waits for (or disturbs) user code.
        Empty when JShell is unavailable or the JDK ships without sources.
        """
        if self._use_fallback():
            return []
        request = CompletionRequest(notebookId=notebook_id, cellId="docs", language="java", code=code)
        try:
            worker = self._worker(notebook_id, request)
        except (WorkerDied, OSError):
            return []
        reply = worker.complete({"code": code}, timeout=timeout, action="doc")
        items = []
        for raw in (reply or {}).get("items", [])[:24]:
            if isinstance(raw, dict) and raw.get("signature"):
                items.append({"signature": str(raw["signature"]), "javadoc": str(raw.get("javadoc") or "")})
        return items

    def interrupt(self, notebook_id: str | None = None) -> dict[str, str]:
        result = super().interrupt(notebook_id)
        self.fallback.interrupt(notebook_id)
        return result

    def restart(self, notebook_id: str | None = None) -> dict[str, str]:
        self.fallback.restart(notebook_id)
        return super().restart(notebook_id)

    def shutdown(self) -> None:
        super().shutdown()
        self.fallback.shutdown()

    def source_reads_stdin(self, source: str) -> bool:
        return self.fallback.source_reads_stdin(source)
