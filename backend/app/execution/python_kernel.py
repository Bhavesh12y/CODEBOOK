"""Persistent-process Python kernel (one worker interpreter per notebook)."""
from __future__ import annotations

import hashlib
import os
import sys
import tempfile
import threading
from pathlib import Path

from app.execution.persistent_kernel import (
    INTERRUPT_GRACE_SECONDS,
    PersistentInteractiveSession,
    PersistentKernelManager,
    WorkerDied,
    WorkerProcess,
)
from app.execution.python_worker import MPL_BACKEND_SOURCE, WORKER_SOURCE

__all__ = [
    "INTERRUPT_GRACE_SECONDS",
    "PythonInteractiveSession",
    "PythonKernelManager",
    "WorkerDied",
    "STARTUP_TIMEOUT_SECONDS",
]

STARTUP_TIMEOUT_SECONDS = 15.0
PythonInteractiveSession = PersistentInteractiveSession
_Worker = WorkerProcess
_script_lock = threading.Lock()


def _write_if_changed(path: Path, text: str) -> None:
    if path.exists():
        try:
            if path.read_text(encoding="utf-8") == text:
                return
        except OSError:
            pass
    tmp = path.with_name(f".{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def _worker_script() -> Path:
    """Write the worker into a private directory.  Python puts the script's
    folder first on ``sys.path``; a shared temp folder could let any file
    there shadow a stdlib module."""
    digest = hashlib.sha256((WORKER_SOURCE + MPL_BACKEND_SOURCE).encode("utf-8")).hexdigest()[:12]
    folder = Path(tempfile.gettempdir()) / f"codebook-python-{digest}"
    with _script_lock:
        folder.mkdir(parents=True, exist_ok=True)
        _write_if_changed(folder / "codebook_mpl_backend.py", MPL_BACKEND_SOURCE)
        script = folder / "codebook_python_worker.py"
        _write_if_changed(script, WORKER_SOURCE)
    return script


class PythonKernelManager(PersistentKernelManager):
    language = "python"
    display_name = "Python"
    startup_timeout = STARTUP_TIMEOUT_SECONDS
    replay_on_fresh = False  # Jupyter semantics: a restarted kernel starts empty

    def _python_executable(self) -> str:
        toolchain = self.toolchain_detector.detect("python")
        if toolchain.available and toolchain.path:
            return toolchain.path
        if not getattr(sys, "frozen", False) and sys.executable:
            return sys.executable
        raise WorkerDied(toolchain.error or "No Python interpreter found. Install Python 3.10+ or set PYTHON_PATH.")

    def worker_command(self, request=None) -> list[str]:
        return [self._python_executable(), "-u", str(_worker_script())]
