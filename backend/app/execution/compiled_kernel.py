"""Shared engine for compile-and-replay kernels (C, C++, Java).

Concrete kernels only describe *how* to build the source, compile and run it;
this base class owns everything else:

* compile caching keyed by a hash of the generated source + toolchain, so
  re-running an unchanged cell (or Run All twice) skips the compiler;
* per-notebook process tracking, so interrupting one notebook never kills a
  program started by another;
* capped output capture and timeouts;
* interactive (websocket) sessions with the same build pipeline.
"""
from __future__ import annotations

import hashlib
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.config import Settings, get_settings
from app.execution.process_utils import (
    ProcessOutcome,
    elapsed_time,
    minimal_environment,
    new_process_group_kwargs,
    run_captured,
    terminate_process_tree,
)
from app.execution.sessions import ProcessSession
from app.execution.source_utils import strip_comments
from app.execution.toolchain import ToolchainDetector
from app.models.execution import (
    BuildOptions,
    ExecuteAllCellResult,
    ExecuteAllRequest,
    ExecuteAllResponse,
    ExecuteRequest,
    ExecutionCell,
    ExecutionDiagnostic,
    ExecutionResult,
    ToolchainInfo,
)

CACHE_LIMIT = 64
# Earlier cells are re-run before the target cell; these calls have effects
# that then happen again (files, randomness, wall-clock time, shell commands).
SIDE_EFFECT_RE = re.compile(
    r"\b(?:fopen|freopen|fwrite|fputs|fprintf\s*\(\s*(?!stdout|stderr)\w|ofstream|fstream|remove|rename|system|"
    r"rand|srand|random_device|mt19937|time\s*\(|chrono::system_clock|FileWriter|Files\.write|Math\.random|new\s+Random)\b"
)


def flag_list(text: str | None) -> list[str]:
    """Split user-supplied compiler flags (no shell is involved)."""
    import shlex

    if not text or not text.strip():
        return []
    return shlex.split(text, posix=os.name != "nt")
COMPILE_TIMEOUT = 30.0
STALE_DIR_SECONDS = 60.0


@dataclass
class BuildResult:
    ok: bool
    generated: Any
    out_dir: Path | None = None
    stderr: str = ""
    stdout: str = ""
    exit_code: int | None = None
    stopped: bool = False
    cached: bool = False


def normalize_cells(request: ExecuteRequest) -> list[ExecutionCell]:
    cells = list(request.cells)
    if not cells:
        return [ExecutionCell(id=request.cellId, type="code", source=request.code, committed=False)]
    for index, cell in enumerate(cells):
        if cell.id == request.cellId:
            # The target is being re-executed: use the submitted source and only
            # commit it after a successful run.
            cells[index] = ExecutionCell(id=cell.id, type=cell.type, source=request.code or cell.source, committed=False)
            return cells
    cells.append(ExecutionCell(id=request.cellId, type="code", source=request.code, committed=False))
    return cells


class CompiledKernelManager:
    language = ""
    display_name = ""
    source_name = "main.src"
    stdin_pattern: re.Pattern[str] = re.compile(r"(?!x)x")
    mode = "compile-replay"

    def __init__(self, settings: Settings | None = None, toolchain_detector: ToolchainDetector | None = None) -> None:
        self.settings = settings or get_settings()
        self.toolchain_detector = toolchain_detector or ToolchainDetector(self.settings)
        self._lock = threading.Lock()
        self._processes: dict[str, set[subprocess.Popen[bytes]]] = {}
        self._interrupted: set[int] = set()
        self._cache_root = Path(tempfile.gettempdir()) / "codebook-cache" / self.language
        self._compile_locks: dict[str, threading.Lock] = {}

    # ------------------------------------------------------------------ hooks
    def build_source(self, cells: list[ExecutionCell], target_cell_id: str) -> Any:
        raise NotImplementedError

    def compile_command(self, toolchain: ToolchainInfo, source_path: Path, out_dir: Path, options: BuildOptions | None = None) -> list[str]:
        raise NotImplementedError

    def run_command(self, toolchain: ToolchainInfo, out_dir: Path, options: BuildOptions | None = None) -> list[str]:
        raise NotImplementedError

    def parse_diagnostics(self, stderr: str, generated: Any) -> list[ExecutionDiagnostic]:
        return []

    def friendly_stderr(self, stderr: str, generated: Any, title: str) -> str:
        return f"{title}\n\n{stderr}"

    def cache_salt(self) -> str:
        return ""

    # -------------------------------------------------------------- lifecycle
    def start(self) -> dict[str, str]:
        return {"status": "ready", "mode": self.mode}

    def restart(self, notebook_id: str | None = None) -> dict[str, str]:
        self.interrupt(notebook_id)
        return {"status": "ready", "mode": self.mode, "message": "Kernel state cleared."}

    def restart_notebook(self, notebook_id: str) -> dict[str, str]:
        return self.restart(notebook_id)

    def stop(self, notebook_id: str | None = None) -> dict[str, str]:
        self.interrupt(notebook_id)
        return {"status": "stopped"}

    def interrupt(self, notebook_id: str | None = None) -> dict[str, str]:
        with self._lock:
            if notebook_id is None:
                targets = [p for group in self._processes.values() for p in group]
            else:
                targets = list(self._processes.get(notebook_id, ()))
            targets = [p for p in targets if p.poll() is None]
            for process in targets:
                self._interrupted.add(process.pid)
        for process in targets:
            terminate_process_tree(process)
        return {"status": "stopping" if targets else "idle"}

    def shutdown(self) -> None:
        self.interrupt(None)

    # ------------------------------------------------------------- execution
    def source_reads_stdin(self, source: str) -> bool:
        return self.stdin_pattern.search(strip_comments(source)) is not None

    def toolchain(self) -> ToolchainInfo:
        return self.toolchain_detector.detect(self.language)

    def execute(self, request: ExecuteRequest) -> ExecutionResult:
        start = time.perf_counter()
        cells = normalize_cells(request)
        target = next((cell for cell in cells if cell.id == request.cellId), None)
        if target and target.type == "markdown":
            return ExecutionResult(status="success", executionTime=elapsed_time(start))
        if target and self.source_reads_stdin(target.source) and not request.stdin.strip():
            return ExecutionResult(
                status="error",
                stderr="Interactive input required. Run this cell in the interactive console and send stdin while the program is running.",
                executionTime=elapsed_time(start),
                message="Interactive input required",
            )
        toolchain = self.toolchain()
        if not toolchain.available or not toolchain.path:
            return ExecutionResult(
                status="error",
                stderr=toolchain.error or f"{self.display_name} toolchain is not available.",
                executionTime=elapsed_time(start),
                message="Toolchain unavailable",
            )

        build = self._build(cells, request.cellId, toolchain, request.notebookId, request.options)
        if build.stopped:
            return ExecutionResult(
                status="stopped",
                stdout=build.stdout,
                stderr=build.stderr or "Compilation was stopped.",
                exitCode=build.exit_code,
                executionTime=elapsed_time(start),
                message="Compilation stopped",
            )
        if not build.ok:
            return ExecutionResult(
                status="error",
                stdout=build.stdout,
                stderr=self.friendly_stderr(build.stderr, build.generated, "Compilation Error"),
                exitCode=build.exit_code,
                executionTime=elapsed_time(start),
                diagnostics=self.parse_diagnostics(build.stderr, build.generated),
                message="Compilation Error",
            )

        assert build.out_dir is not None
        notices = self.replay_notices(cells, request.cellId)
        work_dir = self._work_dir()
        with tempfile.TemporaryDirectory(prefix=f"codebook-{self.language}-run-", ignore_cleanup_errors=True) as run_root:
            outcome = self._run(
                self.run_command(toolchain, build.out_dir, request.options),
                work_dir,
                self.settings.execution_timeout,
                request.stdin,
                request.notebookId,
                temp_dir=Path(run_root),
                toolchain=toolchain,
            )

        if outcome.timed_out or outcome.interrupted:
            reason = (
                f"Execution timed out after {self.settings.execution_timeout:g}s."
                if outcome.timed_out
                else "Execution interrupted."
            )
            return ExecutionResult(
                status="stopped",
                stdout=outcome.stdout,
                stderr=outcome.stderr or reason,
                exitCode=outcome.exit_code,
                executionTime=elapsed_time(start),
                message="Execution stopped",
                notices=notices,
            )
        status = "success" if outcome.exit_code == 0 else "error"
        return ExecutionResult(
            status=status,
            stdout=outcome.stdout,
            stderr=outcome.stderr,
            exitCode=outcome.exit_code,
            executionTime=elapsed_time(start),
            message=None if status == "success" else f"Runtime Error (exit code {outcome.exit_code})",
            notices=notices,
        )

    def _work_dir(self) -> Path:
        """Programs run next to the notebooks (like Python cells), so they can
        read data files placed there."""
        work_dir = self.settings.notebooks_dir
        try:
            work_dir.mkdir(parents=True, exist_ok=True)
        except OSError:
            return Path(tempfile.gettempdir())
        return work_dir

    def replay_notices(self, cells: list[ExecutionCell], target_cell_id: str) -> list[str]:
        order = {c.id: i + 1 for i, c in enumerate(cells)}
        flagged: list[str] = []
        for cell in cells:
            if cell.id == target_cell_id:
                break
            if cell.type != "code" or not cell.committed or "CODEBOOK_REPLAYING" in cell.source:
                continue
            if SIDE_EFFECT_RE.search(strip_comments(cell.source)):
                flagged.append(str(order.get(cell.id, "?")))
        if not flagged:
            return []
        label = "Cell " + flagged[0] if len(flagged) == 1 else "Cells " + ", ".join(flagged)
        return [
            f"{label} re-ran (silently) before this cell, and {'it uses' if len(flagged) == 1 else 'they use'} files, random numbers, "
            "the clock or shell commands, so those effects happened again. "
            "Guard such code with `if (!CODEBOOK_REPLAYING) { ... }` to run it only when its own cell runs."
        ]

    def execute_all(self, request: ExecuteAllRequest) -> ExecuteAllResponse:
        started = time.perf_counter()
        results: list[ExecuteAllCellResult] = []
        cells = [ExecutionCell(id=c.id, type=c.type, source=c.source, committed=c.committed) for c in request.cells]
        final_status = "success"
        for cell in [c for c in cells if c.type == "code"]:
            result = self.execute(
                ExecuteRequest(
                    notebookId=request.notebookId,
                    cellId=cell.id,
                    code=cell.source,
                    cells=cells,
                    stdin=request.stdin,
                    language=self.language,
                    options=request.options,
                )
            )
            results.append(ExecuteAllCellResult(cellId=cell.id, result=result))
            # Commit only successful cells; failures stay out of replay state.
            for index, item in enumerate(cells):
                if item.id == cell.id:
                    cells[index] = ExecutionCell(id=item.id, type=item.type, source=item.source, committed=result.status == "success")
                    break
            if result.status != "success":
                final_status = result.status
                if not request.continueOnError:
                    break
        return ExecuteAllResponse(status=final_status, results=results, executionTime=elapsed_time(started))

    # ----------------------------------------------------------- interactive
    def start_interactive(self, request: ExecuteRequest) -> ProcessSession:
        session = ProcessSession()
        cells = normalize_cells(request)

        def worker() -> None:
            try:
                toolchain = self.toolchain()
                if not toolchain.available or not toolchain.path:
                    session.fail(toolchain.error or f"{self.display_name} toolchain is not available.")
                    return
                session.emit("status", status="compiling")
                build = self._build(cells, request.cellId, toolchain, request.notebookId, request.options)
                if session.cancelled or build.stopped:
                    session.emit("stderr", text="Compilation was stopped.\n")
                    session.finish(None)
                    return
                if not build.ok:
                    diagnostics = self.parse_diagnostics(build.stderr, build.generated)
                    session.emit(
                        "stderr",
                        text=self.friendly_stderr(build.stderr, build.generated, "Compilation Error"),
                        diagnostics=[d.model_dump() for d in diagnostics],
                    )
                    session.finish(build.exit_code)
                    return
                assert build.out_dir is not None
                run_dir = Path(tempfile.mkdtemp(prefix=f"codebook-{self.language}-live-"))
                for notice in self.replay_notices(cells, request.cellId):
                    session.emit("notice", text=notice)
                session.emit("status", status="running")
                try:
                    process = subprocess.Popen(
                        self.run_command(toolchain, build.out_dir, request.options),
                        cwd=str(self._work_dir()),
                        stdin=subprocess.PIPE,
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                        bufsize=0,
                        env=self._environment(run_dir, toolchain),
                        **new_process_group_kwargs(),  # type: ignore[arg-type]
                    )
                except OSError as exc:
                    shutil.rmtree(run_dir, ignore_errors=True)
                    session.fail(f"Unable to start program: {exc}")
                    return
                self._register(request.notebookId, process)

                def cleanup() -> None:
                    self._unregister(request.notebookId, process)
                    shutil.rmtree(run_dir, ignore_errors=True)

                session.attach(process, on_exit=cleanup)
            except Exception as exc:  # pragma: no cover - defensive
                session.fail(f"Interactive execution failed: {exc}")

        threading.Thread(target=worker, daemon=True).start()
        return session

    # -------------------------------------------------------------- internals
    def _register(self, notebook_id: str, process: subprocess.Popen[bytes]) -> None:
        with self._lock:
            self._processes.setdefault(notebook_id, set()).add(process)

    def _unregister(self, notebook_id: str, process: subprocess.Popen[bytes]) -> None:
        with self._lock:
            group = self._processes.get(notebook_id)
            if group is not None:
                group.discard(process)
                if not group:
                    self._processes.pop(notebook_id, None)

    def _was_interrupted(self, process: subprocess.Popen[bytes]) -> bool:
        with self._lock:
            if process.pid in self._interrupted:
                self._interrupted.discard(process.pid)
                return True
        return False

    @staticmethod
    def _environment(temp_dir: Path, toolchain: ToolchainInfo | None) -> dict[str, str]:
        env = minimal_environment(temp_dir)
        # A compiler found outside PATH (e.g. C:\msys64\ucrt64\bin) needs its
        # folder on PATH for its own helpers and the runtime DLLs it links.
        if toolchain and toolchain.path:
            tool_dir = str(Path(toolchain.path).parent)
            current = env.get("PATH", "")
            if tool_dir.lower() not in current.lower().split(os.pathsep):
                env["PATH"] = tool_dir + (os.pathsep + current if current else "")
        return env

    def _run(
        self,
        cmd: list[str],
        cwd: Path,
        timeout: float,
        stdin: str,
        notebook_id: str,
        temp_dir: Path | None = None,
        toolchain: ToolchainInfo | None = None,
    ) -> ProcessOutcome:
        return run_captured(
            cmd,
            cwd=cwd,
            timeout=timeout,
            env=self._environment(temp_dir or cwd, toolchain),
            stdin=stdin,
            on_start=lambda p: self._register(notebook_id, p),
            on_exit=lambda p: self._unregister(notebook_id, p),
            was_interrupted=self._was_interrupted,
        )

    def _cache_key(self, generated_source: str, toolchain: ToolchainInfo, options: BuildOptions | None = None) -> str:
        digest = hashlib.sha256()
        option_text = options.model_dump_json() if options else ""
        for part in (self.language, toolchain.path or "", toolchain.version or "", self.cache_salt(), option_text, generated_source):
            digest.update(part.encode("utf-8", errors="replace"))
            digest.update(b"\0")
        return digest.hexdigest()[:32]

    def _build(
        self,
        cells: list[ExecutionCell],
        target_cell_id: str,
        toolchain: ToolchainInfo,
        notebook_id: str,
        options: BuildOptions | None = None,
    ) -> BuildResult:
        generated = self.build_source(cells, target_cell_id)
        key = self._cache_key(generated.source, toolchain, options)
        out_dir = self._cache_root / key
        marker = out_dir / ".ok"

        with self._lock:
            compile_lock = self._compile_locks.setdefault(key, threading.Lock())
        with compile_lock:
            if marker.exists():
                try:
                    os.utime(marker)
                except OSError:
                    pass
                return BuildResult(ok=True, generated=generated, out_dir=out_dir, cached=True)

            self._cache_root.mkdir(parents=True, exist_ok=True)
            staging = self._cache_root / f"{key}.tmp-{uuid.uuid4().hex[:8]}"
            staging.mkdir(parents=True)
            keep_staging = False
            try:
                source_path = staging / self.source_name
                source_path.write_text(generated.source, encoding="utf-8")
                outcome = self._run(
                    self.compile_command(toolchain, source_path, staging, options),
                    staging,
                    max(COMPILE_TIMEOUT, self.settings.execution_timeout),
                    "",
                    notebook_id,
                    toolchain=toolchain,
                )
                if outcome.timed_out or outcome.interrupted:
                    return BuildResult(ok=False, generated=generated, stdout=outcome.stdout, stderr=outcome.stderr, exit_code=outcome.exit_code, stopped=True)
                if outcome.exit_code != 0:
                    return BuildResult(ok=False, generated=generated, stdout=outcome.stdout, stderr=outcome.stderr, exit_code=outcome.exit_code)
                (staging / ".ok").write_text(str(time.time()), encoding="utf-8")
                final_dir = self._publish_build(staging, out_dir)
                if final_dir == staging:
                    keep_staging = True
                self._prune_cache(protect={final_dir})
                return BuildResult(ok=True, generated=generated, out_dir=final_dir, stdout=outcome.stdout, stderr=outcome.stderr)
            finally:
                if not keep_staging and staging.exists():
                    shutil.rmtree(staging, ignore_errors=True)
                with self._lock:
                    self._compile_locks.pop(key, None)

    @staticmethod
    def _publish_build(staging: Path, out_dir: Path) -> Path:
        """Move a finished build into place and return the directory to use.

        On Windows a directory holding a running executable cannot be removed,
        so a half-deleted stale entry may block the rename.  In that case the
        staging directory itself is used; pruning cleans it up later.
        """
        try:
            staging.rename(out_dir)
            return out_dir
        except OSError:
            pass
        if (out_dir / ".ok").exists():
            return out_dir  # another process published the same build
        shutil.rmtree(out_dir, ignore_errors=True)
        try:
            staging.rename(out_dir)
            return out_dir
        except OSError:
            return staging

    def _prune_cache(self, protect: set[Path] | None = None) -> None:
        protect = protect or set()
        try:
            candidates = [p for p in self._cache_root.iterdir() if p.is_dir()]
        except OSError:
            return
        now = time.time()
        entries: list[tuple[float, Path]] = []
        for path in candidates:
            marker = path / ".ok"
            try:
                stamp = marker.stat().st_mtime
            except OSError:
                # Leftover staging dir or half-deleted entry: drop it once old.
                try:
                    if now - path.stat().st_mtime > STALE_DIR_SECONDS:
                        shutil.rmtree(path, ignore_errors=True)
                except OSError:
                    pass
                continue
            entries.append((stamp, path))
        if len(entries) <= CACHE_LIMIT:
            return
        entries.sort(key=lambda item: item[0])
        for stamp, stale in entries[: len(entries) - CACHE_LIMIT]:
            # Never delete something used in the last minute: it may be running.
            if stale in protect or now - stamp < STALE_DIR_SECONDS:
                continue
            shutil.rmtree(stale, ignore_errors=True)
