"""Java compile-and-replay kernel."""
from __future__ import annotations

import re
import shutil
from pathlib import Path

from app.execution.compiled_kernel import CompiledKernelManager, flag_list
from app.execution.java_source import JavaGeneratedSource, build_execution_source
from app.models.execution import BuildOptions, ExecutionDiagnostic, ToolchainInfo

DIAGNOSTIC_RE = re.compile(r"(?P<file>Main\.java):(?P<line>\d+):\s*(?P<severity>error|warning):\s*(?P<message>.*)")
STDIN_RE = re.compile(r"\bSystem\s*\.\s*in\b|\bSystem\s*\.\s*console\s*\(")


def _parse_diagnostics(stderr: str, generated: JavaGeneratedSource) -> list[ExecutionDiagnostic]:
    diagnostics: list[ExecutionDiagnostic] = []
    for raw in stderr.splitlines():
        match = DIAGNOSTIC_RE.search(raw)
        if not match:
            continue
        line_num = int(match.group("line"))
        mapped = generated.line_map.get(line_num)
        diagnostics.append(
            ExecutionDiagnostic(
                cellId=mapped[0] if mapped else None,
                line=mapped[1] if mapped else line_num,
                severity=match.group("severity"),
                message=match.group("message"),
                raw=raw,
            )
        )
    return diagnostics


def _friendly_stderr(stderr: str, generated: JavaGeneratedSource, title: str) -> str:
    rewritten: list[str] = [title, ""]
    for raw in stderr.splitlines():
        match = DIAGNOSTIC_RE.search(raw)
        if not match:
            if raw.strip() and not raw.strip().startswith("^"):
                rewritten.append(raw)
            continue
        line_num = int(match.group("line"))
        mapped = generated.line_map.get(line_num)
        if mapped:
            cell_id, orig_line = mapped
            cell_number = generated.cell_order.get(cell_id)
            location = f"{'Cell ' + str(cell_number) if cell_number else cell_id}, line {orig_line}"
        else:
            location = f"Main.java, line {line_num}"
        rewritten.append(f"{location}: {match.group('severity')}: {match.group('message')}")
    return "\n".join(rewritten).strip() + "\n"


class JavaKernelManager(CompiledKernelManager):
    language = "java"
    display_name = "Java"
    source_name = "Main.java"
    stdin_pattern = STDIN_RE

    def build_source(self, cells, target_cell_id):
        return build_execution_source(cells, target_cell_id)

    def compile_command(self, toolchain: ToolchainInfo, source_path: Path, out_dir: Path, options: BuildOptions | None = None) -> list[str]:
        release = ["--release", options.standard] if options and options.standard and options.standard.isdigit() else []
        return [
            toolchain.path or "javac",
            "-encoding",
            "UTF-8",
            *release,
            *flag_list(options.extraFlags if options else None),
            "-d",
            str(out_dir),
            str(source_path),
        ]

    def run_command(self, toolchain: ToolchainInfo, out_dir: Path, options: BuildOptions | None = None) -> list[str]:
        java = toolchain.runtime or shutil.which("java") or "java"
        return [
            java,
            "-Dfile.encoding=UTF-8",
            "-Dstdout.encoding=UTF-8",
            "-Dstderr.encoding=UTF-8",
            *flag_list(options.runtimeFlags if options else None),
            "-cp",
            str(out_dir),
            "Main",
        ]

    def parse_diagnostics(self, stderr, generated):
        return _parse_diagnostics(stderr, generated)

    def friendly_stderr(self, stderr, generated, title):
        return _friendly_stderr(stderr, generated, title)
