"""Backwards-compatible C++ compiler detection (delegates to ToolchainDetector)."""
from __future__ import annotations

from app.config import Settings, get_settings
from app.execution.toolchain import ToolchainDetector
from app.models.execution import CompilerInfo


class CompilerDetector:
    def __init__(self, settings: Settings | None = None) -> None:
        self._detector = ToolchainDetector(settings or get_settings())

    def detect(self) -> CompilerInfo:
        info = self._detector.detect("cpp")
        return CompilerInfo(available=info.available, compiler=info.name, path=info.path, version=info.version, error=info.error)


def detect_compiler() -> CompilerInfo:
    return CompilerDetector().detect()
