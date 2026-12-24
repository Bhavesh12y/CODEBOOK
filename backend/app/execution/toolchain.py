"""Unified, cached toolchain detection for all supported languages."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

from app.config import Settings, get_settings
from app.models.execution import ToolchainInfo

SUPPORTED_LANGUAGES = ("c", "cpp", "java", "python")
CACHE_TTL_SECONDS = 60.0


def _registry_path_entries() -> list[str]:
    """PATH as currently stored in the Windows registry.  A toolchain
    installed while CodeBook is running is found without restarting it."""
    if os.name != "nt":
        return []
    try:
        import winreg
    except ImportError:  # pragma: no cover
        return []
    entries: list[str] = []
    keys = (
        (winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"),
        (winreg.HKEY_CURRENT_USER, "Environment"),
    )
    for root, sub_key in keys:
        try:
            with winreg.OpenKey(root, sub_key) as key:
                value, _ = winreg.QueryValueEx(key, "Path")
        except OSError:
            continue
        entries.extend(os.path.expandvars(part) for part in str(value).split(";") if part.strip())
    return entries


def _globbed(patterns: list[str]) -> list[str]:
    found: list[str] = []
    for pattern in patterns:
        expanded = os.path.expandvars(os.path.expanduser(pattern))
        anchor = Path(expanded).anchor or "/"
        relative = expanded[len(anchor):] if expanded.startswith(anchor) else expanded
        try:
            matches = sorted((str(p) for p in Path(anchor).glob(relative)), reverse=True)  # newest version first
        except (OSError, ValueError):
            matches = []
        found.extend(matches)
    return found


def well_known_dirs(language: str) -> list[str]:
    """Typical install folders, for toolchains that are not on PATH (and for
    macOS apps started from Finder, which get a minimal PATH)."""
    if os.name == "nt":
        if language in ("c", "cpp"):
            return [
                r"C:\msys64\ucrt64\bin", r"C:\msys64\mingw64\bin", r"C:\msys64\clang64\bin", r"C:\MinGW\bin",
                r"C:\mingw64\bin", r"C:\TDM-GCC-64\bin", r"C:\Program Files\LLVM\bin", r"C:\ProgramData\chocolatey\bin",
                r"C:\ProgramData\mingw64\mingw64\bin",
                *_globbed([r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\BrechtSanders.WinLibs*\mingw64\bin"]),
            ]
        if language == "java":
            return _globbed([
                r"C:\Program Files\Java\jdk*\bin", r"C:\Program Files\Eclipse Adoptium\jdk*\bin",
                r"C:\Program Files\Microsoft\jdk*\bin", r"C:\Program Files\Zulu\zulu*\bin",
                r"C:\Program Files\Amazon Corretto\jdk*\bin",
            ])
        if language == "python":
            return _globbed([r"%LOCALAPPDATA%\Programs\Python\Python3*", r"C:\Python3*", r"C:\Program Files\Python3*"])
        return []
    common = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", os.path.expanduser("~/.local/bin")]
    if language == "java":
        return [
            "/opt/homebrew/opt/openjdk/bin", "/usr/local/opt/openjdk/bin",
            *_globbed(["/Library/Java/JavaVirtualMachines/*/Contents/Home/bin", "/usr/lib/jvm/*/bin"]),
            *common,
        ]
    if language in ("c", "cpp"):
        return [*common, "/opt/homebrew/opt/llvm/bin", "/usr/local/opt/llvm/bin"]
    return common


def search_path(language: str) -> str:
    seen: set[str] = set()
    parts: list[str] = []
    for entry in [*os.environ.get("PATH", "").split(os.pathsep), *_registry_path_entries(), *well_known_dirs(language)]:
        key = entry.strip().rstrip("\\/").lower()
        if key and key not in seen:
            seen.add(key)
            parts.append(entry.strip())
    return os.pathsep.join(parts)


def _resolve(candidate: str, path: str | None = None) -> str | None:
    if any(sep in candidate for sep in ("/", "\\")):
        return candidate if Path(candidate).exists() else shutil.which(candidate, path=path)
    return shutil.which(candidate, path=path)


def _run_version(path: str, flag: str = "--version") -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [path, flag],
        text=True,
        capture_output=True,
        timeout=6,
        check=False,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0,
    )


def _compiler_name(path: str, version_line: str) -> str:
    haystack = f"{path} {version_line}".lower()
    if "clang" in haystack:
        return "Clang"
    if "gcc" in haystack or "g++" in haystack or "mingw" in haystack or "free software foundation" in haystack:
        return "GCC"
    return Path(path).stem


class ToolchainDetector:
    """Detects compilers / interpreters.  Results are cached for a minute so a
    cell run does not spawn ``g++ --version`` every time."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self._cache: dict[str, tuple[float, ToolchainInfo]] = {}
        self._lock = threading.Lock()

    def detect(self, language: str, refresh: bool = False) -> ToolchainInfo:
        now = time.monotonic()
        with self._lock:
            cached = self._cache.get(language)
            if cached and not refresh and now - cached[0] < CACHE_TTL_SECONDS:
                return cached[1]
        info = self._detect_uncached(language)
        with self._lock:
            self._cache[language] = (time.monotonic(), info)
        return info

    def detect_all(self, refresh: bool = False) -> dict[str, ToolchainInfo]:
        return {lang: self.detect(lang, refresh=refresh) for lang in SUPPORTED_LANGUAGES}

    def clear_cache(self) -> None:
        with self._lock:
            self._cache.clear()

    def _detect_uncached(self, language: str) -> ToolchainInfo:
        if language == "cpp":
            candidates = [c for c in [self.settings.cpp_compiler, "g++", "clang++", "c++"] if c]
            return self._probe_compiler("cpp", candidates, "No C++ compiler found. Install GCC (g++) or Clang, then press Re-check.")
        if language == "c":
            candidates = [c for c in [self.settings.c_compiler, "gcc", "clang", "cc"] if c]
            return self._probe_compiler("c", candidates, "No C compiler found. Install GCC or Clang, then press Re-check.")
        if language == "java":
            return self._detect_java()
        if language == "python":
            return self._detect_python()
        return ToolchainInfo(language=language, available=False, error=f"Unsupported language: {language}")

    def _probe_compiler(self, language: str, candidates: list[str], fallback_error: str) -> ToolchainInfo:
        lookup = search_path(language)
        seen: set[str] = set()
        last_error: ToolchainInfo | None = None
        for candidate in candidates:
            if candidate in seen:
                continue
            seen.add(candidate)
            path = _resolve(candidate, lookup)
            if not path:
                continue
            try:
                result = _run_version(path)
            except (OSError, subprocess.SubprocessError) as exc:
                last_error = ToolchainInfo(language=language, available=False, name=candidate, path=path, error=f"Unable to run compiler: {exc}")
                continue
            lines = (result.stdout or result.stderr).strip().splitlines()
            version = lines[0] if lines else None
            if result.returncode != 0:
                last_error = ToolchainInfo(language=language, available=False, name=candidate, path=path, version=version, error=result.stderr.strip())
                continue
            return ToolchainInfo(language=language, available=True, name=_compiler_name(path, version or ""), path=path, version=version)
        return last_error or ToolchainInfo(language=language, available=False, error=fallback_error)

    def _detect_java(self) -> ToolchainInfo:
        java_home = self.settings.java_home or os.environ.get("JAVA_HOME")
        exe = ".exe" if os.name == "nt" else ""
        javac_candidates: list[str] = []
        if java_home:
            javac_candidates.append(str(Path(java_home) / "bin" / f"javac{exe}"))
        javac_candidates.append("javac")
        lookup = search_path("java")

        for candidate in javac_candidates:
            path = _resolve(candidate, lookup)
            if not path:
                continue
            try:
                result = _run_version(path, "-version")
            except (OSError, subprocess.SubprocessError):
                continue
            if result.returncode != 0:
                continue
            lines = (result.stdout or result.stderr).strip().splitlines()
            sibling = Path(path).with_name(f"java{exe}")
            runtime = str(sibling) if sibling.exists() else shutil.which("java", path=lookup)
            if not runtime and java_home:
                home_java = Path(java_home) / "bin" / f"java{exe}"
                runtime = str(home_java) if home_java.exists() else None
            if not runtime:
                return ToolchainInfo(language="java", available=False, path=path, error="javac found but the java runtime is not on PATH.")
            return ToolchainInfo(language="java", available=True, name="JDK", path=path, runtime=runtime, version=lines[0] if lines else None)
        return ToolchainInfo(language="java", available=False, error="No Java JDK found. Install JDK 17 or newer, then press Re-check.")

    def _detect_python(self) -> ToolchainInfo:
        frozen = getattr(sys, "frozen", False)
        candidates: list[str] = []
        if self.settings.python_path:
            candidates.append(self.settings.python_path)
        if sys.executable and not frozen:
            candidates.append(sys.executable)
        candidates.extend(["python3", "python", "py"])
        lookup = search_path("python")
        for candidate in candidates:
            path = _resolve(candidate, lookup)
            # The Microsoft Store "python" stub opens the Store instead of running.
            if not path or "WindowsApps" in path:
                continue
            if frozen and Path(path).resolve() == Path(sys.executable).resolve():
                continue
            try:
                result = _run_version(path)
            except (OSError, subprocess.SubprocessError):
                continue
            if result.returncode != 0:
                continue
            version = (result.stdout or result.stderr).strip()
            return ToolchainInfo(language="python", available=True, name="Python", path=path, version=version or None)
        return ToolchainInfo(language="python", available=False, error="No Python interpreter found. Install Python 3.10 or newer, then press Re-check.")


ToolchainService = ToolchainDetector
