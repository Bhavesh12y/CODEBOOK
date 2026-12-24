"""C compile-and-replay kernel."""
from __future__ import annotations

import os
import re
from pathlib import Path

from app.execution.c_source import GeneratedSource, build_execution_source
from app.execution.cfamily_diagnostics import diagnostic_regex, friendly_stderr, parse_diagnostics
from app.execution.compiled_kernel import CompiledKernelManager, flag_list
from app.models.execution import BuildOptions, ExecutionDiagnostic, ToolchainInfo

DIAGNOSTIC_RE = diagnostic_regex(r"cb_cell_[A-Za-z0-9_]+\.c")
STDIN_RE = re.compile(
    r"\bscanf\s*\(|\bgetchar\s*\(|\bgets\s*\(|\bfgets\s*\([^;]*\bstdin\b"
    r"|\bfscanf\s*\(\s*stdin\b|\bgetc\s*\(\s*stdin\b|\bfgetc\s*\(\s*stdin\b|\bgetline\s*\([^;]*\bstdin\b"
)


def _parse_diagnostics(stderr: str, generated: GeneratedSource) -> list[ExecutionDiagnostic]:
    return parse_diagnostics(DIAGNOSTIC_RE, stderr, generated)


def _friendly_stderr(stderr: str, generated: GeneratedSource, title: str) -> str:
    return friendly_stderr(DIAGNOSTIC_RE, stderr, generated, title)


def _binary_name() -> str:
    return "notebook.exe" if os.name == "nt" else "notebook"


class CKernelManager(CompiledKernelManager):
    language = "c"
    display_name = "C"
    source_name = "main.c"
    stdin_pattern = STDIN_RE

    def build_source(self, cells, target_cell_id):
        return build_execution_source(cells, target_cell_id)

    def cache_salt(self) -> str:
        return self.settings.c_standard

    def compile_command(self, toolchain: ToolchainInfo, source_path: Path, out_dir: Path, options: BuildOptions | None = None) -> list[str]:
        standard = (options.standard if options and options.standard else None) or self.settings.c_standard
        optimization = (options.optimization if options and options.optimization else None) or "O0"
        return [
            toolchain.path or "gcc",
            f"-std={standard}",
            f"-{optimization}",
            *flag_list(options.extraFlags if options else None),
            str(source_path),
            "-o",
            str(out_dir / _binary_name()),
            *flag_list(options.linkFlags if options else None),
        ]

    def run_command(self, toolchain: ToolchainInfo, out_dir: Path, options: BuildOptions | None = None) -> list[str]:
        return [str(out_dir / _binary_name())]

    def parse_diagnostics(self, stderr, generated):
        return _parse_diagnostics(stderr, generated)

    def friendly_stderr(self, stderr, generated, title):
        return _friendly_stderr(stderr, generated, title)
