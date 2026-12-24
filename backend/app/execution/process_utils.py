"""Shared subprocess execution and process management utilities."""
from __future__ import annotations

import os
import shutil
import signal
import subprocess
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

# Per-stream cap for captured program output.  A runaway ``while(1) cout << x``
# must not be able to exhaust backend memory before the timeout fires.
MAX_CAPTURED_OUTPUT = 2 * 1024 * 1024
TRUNCATION_NOTICE = "\n[CodeBook: output truncated after {limit} MB]\n"


@dataclass
class ProcessOutcome:
    stdout: str
    stderr: str
    exit_code: int | None
    timed_out: bool = False
    interrupted: bool = False


def _restore_frozen_library_path(env: dict[str, str]) -> None:
    """PyInstaller rewrites LD_LIBRARY_PATH for the frozen backend; child
    toolchains must see the user's original value."""
    if not getattr(sys, "frozen", False):
        return
    for name in ("LD_LIBRARY_PATH", "DYLD_LIBRARY_PATH"):
        original = env.pop(f"{name}_ORIG", None)
        if original is not None:
            env[name] = original
        else:
            env.pop(name, None)


def minimal_environment(temp_dir: Path) -> dict[str, str]:
    keep = [
        "PATH", "SystemRoot", "SYSTEMROOT", "WINDIR", "ComSpec", "PATHEXT", "SystemDrive",
        "LIBRARY_PATH", "CPATH", "C_INCLUDE_PATH", "CPLUS_INCLUDE_PATH", "JAVA_HOME",
        "HOME", "USERPROFILE", "USER", "USERNAME", "LOGNAME", "SHELL", "LANG", "LC_ALL",
        "DISPLAY", "XDG_RUNTIME_DIR",
    ]
    env = {key: value for key in keep if (value := os.environ.get(key))}
    env["TMP"] = str(temp_dir)
    env["TEMP"] = str(temp_dir)
    env["TMPDIR"] = str(temp_dir)
    return env


def child_environment(extra: dict[str, str] | None = None) -> dict[str, str]:
    """Full environment for long-lived helpers (e.g. the Python worker)."""
    env = dict(os.environ)
    _restore_frozen_library_path(env)
    for name in ("_MEIPASS2", "_PYI_APPLICATION_HOME_DIR", "_PYI_ARCHIVE_FILE", "_PYI_PARENT_PROCESS_LEVEL"):
        env.pop(name, None)
    if extra:
        env.update(extra)
    return env


def new_process_group_kwargs() -> dict[str, object]:
    if os.name == "nt":
        return {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP | getattr(subprocess, "CREATE_NO_WINDOW", 0)}
    return {"start_new_session": True}


def terminate_process_tree(process: subprocess.Popen[str] | subprocess.Popen[bytes]) -> None:
    if process.poll() is not None:
        return
    if os.name == "nt":
        taskkill = shutil.which("taskkill")
        if taskkill:
            try:
                subprocess.run(
                    [taskkill, "/F", "/T", "/PID", str(process.pid)],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    check=False,
                    timeout=3,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
            except (subprocess.SubprocessError, OSError):
                pass
        if process.poll() is None:
            try:
                process.kill()
            except OSError:
                pass
        try:
            process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            pass
    else:
        try:
            os.killpg(os.getpgid(process.pid), signal.SIGTERM)
        except (ProcessLookupError, PermissionError):
            return
        try:
            process.wait(timeout=1)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(os.getpgid(process.pid), signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                pass
            try:
                process.wait(timeout=1)
            except subprocess.TimeoutExpired:
                pass


def decode_output(data: bytes) -> str:
    """Decode program output; normalise Windows CRLF line endings."""
    return data.decode("utf-8", errors="replace").replace("\r\n", "\n")


def _drain(stream, sink: list[bytes], limit: int) -> None:
    size = 0
    truncated = False
    try:
        while True:
            chunk = stream.read(65536)
            if not chunk:
                break
            if size < limit:
                keep = chunk[: limit - size]
                sink.append(keep)
                size += len(keep)
                if len(keep) < len(chunk):
                    truncated = True
            else:
                truncated = True
    except (OSError, ValueError):
        pass
    finally:
        if truncated:
            sink.append(TRUNCATION_NOTICE.format(limit=limit // (1024 * 1024)).encode())


def run_captured(
    cmd: list[str],
    *,
    cwd: Path,
    timeout: float,
    env: dict[str, str],
    stdin: str = "",
    max_output: int = MAX_CAPTURED_OUTPUT,
    on_start: Callable[[subprocess.Popen[bytes]], None] | None = None,
    on_exit: Callable[[subprocess.Popen[bytes]], None] | None = None,
    was_interrupted: Callable[[subprocess.Popen[bytes]], bool] | None = None,
) -> ProcessOutcome:
    """Run *cmd*, capture (capped) output, enforce *timeout*."""
    try:
        process = subprocess.Popen(
            cmd,
            cwd=str(cwd),
            stdin=subprocess.PIPE if stdin else subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env=env,
            **new_process_group_kwargs(),  # type: ignore[arg-type]
        )
    except OSError as exc:
        return ProcessOutcome("", str(exc), None)

    if on_start:
        on_start(process)
    out: list[bytes] = []
    err: list[bytes] = []
    readers = [
        threading.Thread(target=_drain, args=(process.stdout, out, max_output), daemon=True),
        threading.Thread(target=_drain, args=(process.stderr, err, max_output), daemon=True),
    ]
    for reader in readers:
        reader.start()

    timed_out = False
    try:
        if stdin and process.stdin:
            try:
                process.stdin.write(stdin.encode("utf-8", errors="replace"))
            except OSError:
                pass
            finally:
                try:
                    process.stdin.close()
                except OSError:
                    pass
        try:
            process.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            timed_out = True
            terminate_process_tree(process)
        for reader in readers:
            reader.join(timeout=2)
    finally:
        if on_exit:
            on_exit(process)

    interrupted = bool(was_interrupted and was_interrupted(process))
    return ProcessOutcome(
        decode_output(b"".join(out)),
        decode_output(b"".join(err)),
        process.returncode,
        timed_out=timed_out,
        interrupted=interrupted and not timed_out,
    )


def elapsed_time(start: float) -> float:
    return round(time.perf_counter() - start, 4)
