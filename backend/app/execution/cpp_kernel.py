"""C++ compile-and-replay kernel."""
from __future__ import annotations

import os
import re
from pathlib import Path

from app.execution.cfamily_diagnostics import diagnostic_regex, friendly_stderr, parse_diagnostics
from app.execution.compiled_kernel import CompiledKernelManager, flag_list
from app.execution.cpp_source import GeneratedSource, build_execution_source
from app.models.execution import BuildOptions, ExecutionDiagnostic, ToolchainInfo

DIAGNOSTIC_RE = diagnostic_regex(r"cppnb_cell_[A-Za-z0-9_]+\.cpp")
STDIN_RE = re.compile(
    r"\bcin\s*>>|\bstd::cin\s*>>|\b(?:std::)?cin\s*\.\s*(?:get|getline|read|ignore|peek)\b"
    r"|\bgetline\s*\(\s*(?:std::)?cin\b|\bscanf\s*\(|\bgetchar\s*\(|\bgets\s*\("
    r"|\bfgets\s*\([^;]*\bstdin\b|\bfscanf\s*\(\s*stdin\b|\bgetc\s*\(\s*stdin\b"
)


def _parse_diagnostics(stderr: str, generated: GeneratedSource) -> list[ExecutionDiagnostic]:
    return parse_diagnostics(DIAGNOSTIC_RE, stderr, generated)


def _friendly_stderr(stderr: str, generated: GeneratedSource, title: str) -> str:
    return friendly_stderr(DIAGNOSTIC_RE, stderr, generated, title)


def _binary_name() -> str:
    return "notebook.exe" if os.name == "nt" else "notebook"


class CppKernelManager(CompiledKernelManager):
    language = "cpp"
    display_name = "C++"
    source_name = "main.cpp"
    stdin_pattern = STDIN_RE

    def build_source(self, cells, target_cell_id):
        return build_execution_source(cells, target_cell_id)

    def cache_salt(self) -> str:
        return self.settings.cpp_standard

    def compile_command(self, toolchain: ToolchainInfo, source_path: Path, out_dir: Path, options: BuildOptions | None = None) -> list[str]:
        standard = (options.standard if options and options.standard else None) or self.settings.cpp_standard
        optimization = (options.optimization if options and options.optimization else None) or "O0"
        return [
            toolchain.path or "g++",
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
