"""Language-aware kernel dispatcher."""
from __future__ import annotations

from app.config import Settings, get_settings
from app.execution.c_kernel import CKernelManager
from app.execution.cpp_kernel import CppKernelManager
from app.execution.cfamily_completion import CFamilyCompleter
from app.execution.java_jshell_kernel import JShellKernelManager
from app.execution.python_kernel import PythonKernelManager
from app.execution.sessions import InteractiveSession
from app.execution.toolchain import ToolchainDetector
from app.models.execution import (
    CompletionRequest,
    CompletionResponse,
    ExecuteAllRequest,
    ExecuteAllResponse,
    ExecuteRequest,
    ExecutionResult,
    ToolchainInfo,
)


class KernelRouter:
    """Thin dispatcher routing requests to the appropriate language kernel."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.toolchain_detector = ToolchainDetector(self.settings)
        self._engines = {
            "cpp": CppKernelManager(self.settings, self.toolchain_detector),
            "c": CKernelManager(self.settings, self.toolchain_detector),
            "python": PythonKernelManager(self.settings, self.toolchain_detector),
            "java": JShellKernelManager(self.settings, self.toolchain_detector),
        }
        self._cfamily_completer = CFamilyCompleter(self.settings, self.toolchain_detector)

    def _engine(self, language: str):
        return self._engines.get(language)

    @property
    def java_engine(self):
        """The JShell kernel (also used to read Javadoc from the learner's JDK)."""
        return self._engines["java"]

    def _unsupported(self, language: str) -> dict[str, str]:
        return {"status": "error", "message": f"Unsupported language: {language}"}

    def start(self, language: str = "cpp") -> dict[str, str]:
        engine = self._engine(language)
        return engine.start() if engine else self._unsupported(language)

    def restart(self, language: str = "cpp", notebook_id: str | None = None) -> dict[str, str]:
        engine = self._engine(language)
        if engine is None:
            return self._unsupported(language)
        result = engine.restart(notebook_id)
        if notebook_id:
            result = {**result, "message": f"Kernel state cleared for notebook {notebook_id}."}
        return result

    def stop(self, language: str = "cpp", notebook_id: str | None = None) -> dict[str, str]:
        engine = self._engine(language)
        return engine.stop(notebook_id) if engine else self._unsupported(language)

    def interrupt(self, language: str = "cpp", notebook_id: str | None = None) -> dict[str, str]:
        engine = self._engine(language)
        return engine.interrupt(notebook_id) if engine else {"status": "idle"}

    def execute(self, request: ExecuteRequest) -> ExecutionResult:
        engine = self._engine(request.language)
        if engine is None:
            return ExecutionResult(
                status="error",
                stderr=f"Language '{request.language}' is not yet supported.",
                message=f"Unsupported language: {request.language}",
            )
        return engine.execute(request)

    def execute_all(self, request: ExecuteAllRequest) -> ExecuteAllResponse:
        engine = self._engine(request.language)
        if engine is None:
            return ExecuteAllResponse(status="error", results=[], executionTime=0.0)
        return engine.execute_all(request)

    def start_interactive(self, request: ExecuteRequest) -> InteractiveSession:
        engine = self._engine(request.language)
        if engine is None:
            session = InteractiveSession()
            session.fail(f"Unsupported language: {request.language}")
            return session
        return engine.start_interactive(request)

    def complete(self, request: CompletionRequest) -> CompletionResponse:
        if request.language in ("c", "cpp"):
            return self._cfamily_completer.complete(request.language, request)
        engine = self._engine(request.language)
        complete = getattr(engine, "complete", None)
        return complete(request) if complete else CompletionResponse()

    def detect_toolchain(self, language: str, refresh: bool = False) -> ToolchainInfo:
        return self.toolchain_detector.detect(language, refresh=refresh)

    def detect_all_toolchains(self, refresh: bool = False) -> dict[str, ToolchainInfo]:
        return self.toolchain_detector.detect_all(refresh=refresh)

    def shutdown(self) -> None:
        for engine in self._engines.values():
            engine.shutdown()
        self._cfamily_completer.shutdown()
