from __future__ import annotations

import asyncio
import json
import queue
import re
from typing import Any

from fastapi import APIRouter, File, HTTPException, Response, UploadFile, WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel, ValidationError

from app.ai.explainer import explain_error
from app.ai.service import (
    error_kind,
    extract_code,
    build_runtime_context,
    create_ai_service_for_provider,
    create_ai_service_from_request,
    probe_ai_provider_key,
)
from app.dependencies import docs_service, kernel_router, notebook_repository
from app.execution.sessions import InteractiveSession
from app.models.ai import (
    AIActionRequest,
    AIActionResponse,
    AIChatRequest,
    AIChatResponse,
    AIConnectionTestRequest,
    AIConnectionTestResponse,
    ExplainErrorRequest,
    ExplainErrorResponse,
)
from app.models.execution import (
    BuildOptions,
    CompletionRequest,
    CompletionResponse,
    ExecuteAllRequest,
    ExecuteAllResponse,
    ExecuteRequest,
    ExecutionCell,
    ExecutionResult,
)
from app.models.docs import DocsPage, DocsSearchResponse, DocsStatus, JavaDocResponse
from app.models.notebook import NotebookDocument, NotebookSummary, ProjectFile
from app.notebook.exporter import export_notebook_cbnb, export_notebook_ipynb, export_notebook_source, notebook_from_ipynb
from app.notebook.repository import NotebookFormatError, _dump_model

router = APIRouter(prefix="/api")

MAX_IMPORT_BYTES = 5 * 1024 * 1024


class RenameNotebookRequest(BaseModel):
    name: str


def _download_name(name: str, fallback: str, ext: str) -> str:
    stem = re.sub(r"[^A-Za-z0-9_.-]+", "-", name).strip("-.") or fallback
    return f"{stem}.{ext}"


def _attachment(content: str | bytes, media_type: str, filename: str) -> Response:
    return Response(content=content, media_type=media_type, headers={"Content-Disposition": f'attachment; filename="{filename}"'})


def _load_or_404(notebook_id: str) -> NotebookDocument:
    try:
        return notebook_repository.load(notebook_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notebook not found") from exc
    except NotebookFormatError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc


# ---------------------------------------------------------------- health/tools
@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/toolchain")
def get_toolchain(language: str = "cpp", refresh: bool = False) -> object:
    return kernel_router.detect_toolchain(language, refresh=refresh)


@router.get("/toolchains")
def get_all_toolchains(refresh: bool = False) -> object:
    return kernel_router.detect_all_toolchains(refresh=refresh)


@router.get("/compiler")
def compiler() -> object:
    return kernel_router.detect_toolchain("cpp")


# --------------------------------------------------------------------- kernels
@router.post("/kernel/start")
def kernel_start(language: str = "cpp") -> dict[str, str]:
    return kernel_router.start(language)


@router.post("/kernel/restart")
def kernel_restart(language: str = "cpp", notebookId: str | None = None) -> dict[str, str]:
    return kernel_router.restart(language, notebookId)


@router.post("/kernel/stop")
def kernel_stop(language: str = "cpp", notebookId: str | None = None) -> dict[str, str]:
    return kernel_router.stop(language, notebookId)


@router.post("/kernel/interrupt")
def kernel_interrupt(language: str = "cpp", notebookId: str | None = None) -> dict[str, str]:
    return kernel_router.interrupt(language, notebookId)


@router.post("/execute", response_model=ExecutionResult)
def execute(request: ExecuteRequest) -> ExecutionResult:
    return kernel_router.execute(request)


@router.post("/complete", response_model=CompletionResponse)
def complete(request: CompletionRequest) -> CompletionResponse:
    """Code completion for the cell being edited (kernel- or clangd-backed)."""
    try:
        return kernel_router.complete(request)
    except Exception:  # completion must never break editing
        return CompletionResponse()


@router.post("/execute/all", response_model=ExecuteAllResponse)
def execute_all(request: ExecuteAllRequest) -> ExecuteAllResponse:
    return kernel_router.execute_all(request)


@router.websocket("/execute/interactive")
async def execute_interactive(websocket: WebSocket) -> None:
    """Run one cell with live stdin/stdout.

    Client -> server: first message is the execute request
    (``notebookId, cellId, code, language, cells``); afterwards
    ``{"type": "stdin", "text": ...}`` or ``{"type": "interrupt"}``.
    Server -> client: session events (see ``app.execution.sessions``).
    """
    await websocket.accept()
    session: InteractiveSession | None = None
    receiver: asyncio.Task | None = None
    try:
        initial = await websocket.receive_json()
        try:
            request = ExecuteRequest(
                notebookId=str(initial.get("notebookId") or "unsaved"),
                cellId=str(initial.get("cellId") or ""),
                code=str(initial.get("code") or ""),
                language=str(initial.get("language") or "cpp"),
                cells=[ExecutionCell(**cell) for cell in initial.get("cells", [])],
                options=BuildOptions(**initial["options"]) if isinstance(initial.get("options"), dict) else None,
            )
        except (ValidationError, TypeError) as exc:
            await websocket.send_json({"type": "error", "text": f"Invalid request: {exc}"})
            await websocket.send_json({"type": "exit", "code": None, "elapsed": 0})
            return

        session = kernel_router.start_interactive(request)

        async def receive_input() -> None:
            assert session is not None
            while True:
                try:
                    message = await websocket.receive_json()
                except (WebSocketDisconnect, RuntimeError, json.JSONDecodeError):
                    session.interrupt()
                    return
                kind = message.get("type") if isinstance(message, dict) else None
                if kind == "stdin":
                    session.send_stdin(str(message.get("text", "")))
                elif kind == "interrupt":
                    session.interrupt()

        receiver = asyncio.create_task(receive_input())
        while True:
            batch: list[dict[str, Any]] = []
            try:
                while len(batch) < 64:
                    batch.append(session.events.get_nowait())
            except queue.Empty:
                pass
            if not batch:
                await asyncio.sleep(0.01)
                continue
            for event in batch:
                await websocket.send_json(event)
                if event.get("type") == "exit":
                    return
    except WebSocketDisconnect:
        pass
    except Exception as exc:  # pragma: no cover - defensive
        try:
            await websocket.send_json({"type": "error", "text": str(exc)})
            await websocket.send_json({"type": "exit", "code": None, "elapsed": 0})
        except (WebSocketDisconnect, RuntimeError):
            pass
    finally:
        if receiver and not receiver.done():
            receiver.cancel()
        if session is not None and not session.finished:
            session.interrupt()
        try:
            await websocket.close()
        except RuntimeError:
            pass


# ------------------------------------------------------------------- notebooks
@router.get("/notebooks", response_model=list[NotebookSummary])
def list_notebooks() -> list[NotebookSummary]:
    return notebook_repository.list()


@router.get("/notebooks/{notebook_id}", response_model=NotebookDocument)
def get_notebook(notebook_id: str) -> NotebookDocument:
    return _load_or_404(notebook_id)


@router.post("/notebooks", response_model=NotebookDocument, status_code=status.HTTP_201_CREATED)
def create_notebook(notebook: NotebookDocument) -> NotebookDocument:
    return notebook_repository.save(notebook, notebook_id=None)


@router.put("/notebooks/{notebook_id}", response_model=NotebookDocument)
def update_notebook(notebook_id: str, notebook: NotebookDocument) -> NotebookDocument:
    return notebook_repository.save(notebook, notebook_id=notebook_id)


@router.delete("/notebooks/{notebook_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_notebook(notebook_id: str) -> Response:
    try:
        notebook_repository.delete(notebook_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notebook not found") from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/notebooks/{notebook_id}/rename", response_model=NotebookDocument)
def rename_notebook(notebook_id: str, request: RenameNotebookRequest) -> NotebookDocument:
    name = request.name.strip()
    if not name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Notebook name is required.")
    try:
        return notebook_repository.rename(notebook_id, name)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notebook not found") from exc


@router.post("/notebooks/import", response_model=NotebookDocument, status_code=status.HTTP_201_CREATED)
async def import_file(file: UploadFile = File(...)) -> NotebookDocument:
    allowed_exts = (".cpp", ".cc", ".cxx", ".hpp", ".h", ".c", ".py", ".java", ".cppnb", ".cbnb", ".ipynb")
    if not file.filename or not file.filename.lower().endswith(allowed_exts):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Upload a supported source or notebook file.")
    raw = await file.read(MAX_IMPORT_BYTES + 1)
    if len(raw) > MAX_IMPORT_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="File is larger than 5 MB.")
    content = raw.decode("utf-8", errors="replace")
    if file.filename.lower().endswith(".ipynb"):
        try:
            notebook = notebook_from_ipynb(file.filename, content)
        except (ValueError, ValidationError) as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
        return notebook_repository.save(notebook)
    if file.filename.lower().endswith((".cppnb", ".cbnb")):
        try:
            payload = json.loads(content)
            metadata = payload.setdefault("metadata", {})
            if not metadata.get("language"):
                metadata["language"] = "cpp"
            payload["id"] = None
            notebook = NotebookDocument(**payload)
        except Exception as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Malformed notebook file.") from exc
        return notebook_repository.save(notebook)
    return notebook_repository.import_source(file.filename, content)


@router.get("/notebooks/{notebook_id}/export")
def export_notebook(notebook_id: str) -> Response:
    notebook = _load_or_404(notebook_id)
    cells = [ExecutionCell(id=cell.id, type=cell.type, source=cell.source) for cell in notebook.cells]
    source, ext, media = export_notebook_source(cells, notebook.metadata.language)
    if ext == "java":
        filename = "Main.java"  # public class Main must live in Main.java
    else:
        filename = _download_name(notebook.metadata.name, notebook_id, ext)
    return _attachment(source, media, filename)


@router.get("/notebooks/{notebook_id}/export/cbnb")
def export_cbnb(notebook_id: str) -> Response:
    notebook = _load_or_404(notebook_id)
    return _attachment(export_notebook_cbnb(_dump_model(notebook)), "application/json", _download_name(notebook.metadata.name, notebook_id, "cbnb"))


@router.get("/notebooks/{notebook_id}/export/ipynb")
def export_ipynb(notebook_id: str) -> Response:
    notebook = _load_or_404(notebook_id)
    return _attachment(export_notebook_ipynb(notebook), "application/x-ipynb+json", _download_name(notebook.metadata.name, notebook_id, "ipynb"))


@router.get("/notebooks/{notebook_id}/export/cppnb")
def export_cppnb(notebook_id: str) -> Response:
    """Legacy alias of the .cbnb export."""
    notebook = _load_or_404(notebook_id)
    return _attachment(export_notebook_cbnb(_dump_model(notebook)), "application/json", _download_name(notebook.metadata.name, notebook_id, "cppnb"))


@router.get("/notebooks/{notebook_id}/export/pdf")
def export_pdf(notebook_id: str) -> Response:
    notebook = _load_or_404(notebook_id)
    try:
        pdf_bytes = notebook_repository.export_pdf(notebook_id)
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail=str(exc)) from exc
    return _attachment(pdf_bytes, "application/pdf", _download_name(notebook.metadata.name, notebook_id, "pdf"))


# -------------------------------------------------------------------------- AI
class _CellContext:
    def __init__(self, notebook_id: str, cell_id: str, source: str, notebook_source: str = "") -> None:
        self.notebook_id = notebook_id
        self.cell_id = cell_id
        self.source = source
        self.notebook_source = notebook_source


def _ai_runtime_context(language: str) -> str:
    info = kernel_router.detect_toolchain(language)
    return build_runtime_context(language=language, toolchain_name=info.name or info.compiler or "", toolchain_version=info.version or "")


def _service_for(request: AIActionRequest | AIChatRequest, runtime_context: str):
    return create_ai_service_from_request(
        language=request.language,
        enabled=request.aiEnabled,
        provider=request.aiProvider,
        groq_api_key=request.groqApiKey,
        gemini_api_key=request.geminiApiKey,
        groq_model=request.groqModel,
        gemini_model=request.geminiModel,
        legacy_model=request.aiModel,
        legacy_api_keys=request.apiKeys,
        runtime_context=runtime_context,
    )


@router.post("/ai/action", response_model=AIActionResponse)
async def ai_action(request: AIActionRequest) -> AIActionResponse:
    if request.scope == "notebook":
        context = _CellContext(request.notebookId, "notebook", request.notebookSource)
    else:
        context = _CellContext(request.notebookId, request.cellId or "cell", request.source, request.notebookSource)
    runtime_context = await asyncio.to_thread(_ai_runtime_context, request.language)
    service = _service_for(request, runtime_context)
    try:
        if request.task == "fix":
            suggestion = await service.fix_error(context, request.stderr)
        elif request.task == "optimize":
            suggestion = await service.optimize_cell(context)
        elif request.task == "enhance":
            suggestion = await service.enhance_cell(context)
        else:
            suggestion = await service.explain_cell(context)
        wants_code = request.scope == "cell" and request.task in ("fix", "optimize", "enhance")
        code = extract_code(suggestion, request.language) if wants_code else None
        return AIActionResponse(status="ok", suggestion=suggestion, code=code)
    except Exception as exc:  # noqa: BLE001 - always answer with a readable error
        return AIActionResponse(status="error", suggestion=str(exc), errorKind=error_kind(exc))


@router.post("/ai/chat", response_model=AIChatResponse)
async def ai_chat(request: AIChatRequest) -> AIChatResponse:
    try:
        runtime_context = await asyncio.to_thread(_ai_runtime_context, request.language)
        service = _service_for(request, runtime_context)
        messages = [{"role": item.role, "content": item.content} for item in request.messages if item.role != "system"]
        reply = await service.chat(messages, request.notebookSource)
        return AIChatResponse(status="ok", message=reply)
    except Exception as exc:  # noqa: BLE001
        return AIChatResponse(status="error", message=str(exc), errorKind=error_kind(exc))


# ------------------------------------------------------------ official docs
@router.get("/docs/status", response_model=DocsStatus)
def docs_status() -> DocsStatus:
    return docs_service.status()


@router.get("/docs/search", response_model=DocsSearchResponse)
def docs_search(lang: str, q: str, limit: int = 8) -> DocsSearchResponse:
    return DocsSearchResponse(hits=docs_service.search(lang, q[:200], limit))


@router.get("/docs/page", response_model=DocsPage)
def docs_page(lang: str, path: str) -> DocsPage:
    page = docs_service.page(lang, path)
    if page is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found in the offline docs.")
    return page


@router.get("/docs/java", response_model=JavaDocResponse)
def docs_java(q: str = "") -> JavaDocResponse:
    """Javadoc read from the learner's own JDK through JShell (Java docs cannot be shipped)."""
    return docs_service.java(q[:200])


@router.post("/explain-error", response_model=ExplainErrorResponse)
def explain_cell_error(request: ExplainErrorRequest) -> ExplainErrorResponse:
    """Offline, rule-based explanation of a cell's error (no AI, no network)."""
    return ExplainErrorResponse(hints=explain_error(request))


@router.post("/ai/test", response_model=AIConnectionTestResponse)
async def ai_test_connection(request: AIConnectionTestRequest) -> AIConnectionTestResponse:
    try:
        await asyncio.to_thread(probe_ai_provider_key, provider=request.provider, api_key=request.apiKey)
    except Exception as exc:  # noqa: BLE001
        return AIConnectionTestResponse(status="invalid", provider=request.provider, message=str(exc))
    try:
        service = create_ai_service_for_provider(
            provider=request.provider,
            api_key=request.apiKey,
            model=request.model,
            runtime_context=await asyncio.to_thread(_ai_runtime_context, "cpp"),
        )
        await service.chat([{"role": "user", "content": "Reply with OK only."}], "")
        return AIConnectionTestResponse(status="connected", provider=request.provider, message=f"{request.provider.title()} connection works.")
    except Exception as exc:  # noqa: BLE001
        return AIConnectionTestResponse(
            status="limited",
            provider=request.provider,
            message=f"{request.provider.title()} key is valid, but the model request failed: {exc}",
        )


@router.get("/project/files", response_model=list[ProjectFile])
def project_files() -> list[ProjectFile]:
    return notebook_repository.list_project_files()
