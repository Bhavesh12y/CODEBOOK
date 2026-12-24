from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.models.execution import ExecutionDiagnostic


AIScope = Literal["cell", "notebook"]
AITask = Literal["explain", "fix", "optimize", "enhance"]
# Why an AI request failed, so the UI can offer the right next step.
AIErrorKind = Literal["setup", "auth", "rate_limit", "network", "other"]


class AIActionRequest(BaseModel):
    notebookId: str
    scope: AIScope = "cell"
    task: AITask = "explain"
    cellId: str | None = None
    source: str = ""
    notebookSource: str = ""
    stderr: str = ""
    language: str = "cpp"
    aiEnabled: bool = False
    aiProvider: Literal["groq", "gemini", "openai-compatible"] = "groq"
    groqModel: str = ""
    geminiModel: str = ""
    groqApiKey: str = ""
    geminiApiKey: str = ""
    # Legacy fields are accepted only for safe migration from older settings.
    aiModel: str = ""
    apiKeys: list[str] = Field(default_factory=list)



class AIActionResponse(BaseModel):
    status: Literal["ok", "error"]
    suggestion: str
    # The code block of the answer, ready to replace the cell (fix / optimize / enhance).
    code: str | None = None
    errorKind: AIErrorKind | None = None


class AIChatMessage(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str


class AIChatRequest(BaseModel):
    notebookId: str
    messages: list[AIChatMessage]
    notebookSource: str = ""
    cellId: str | None = None
    language: str = "cpp"
    aiEnabled: bool = False
    aiProvider: Literal["groq", "gemini", "openai-compatible"] = "groq"
    groqModel: str = ""
    geminiModel: str = ""
    groqApiKey: str = ""
    geminiApiKey: str = ""
    # Legacy fields are accepted only for safe migration from older settings.
    aiModel: str = ""
    apiKeys: list[str] = Field(default_factory=list)



class AIChatResponse(BaseModel):
    status: Literal["ok", "error"]
    message: str
    errorKind: AIErrorKind | None = None

class AIConnectionTestRequest(BaseModel):
    provider: Literal["groq", "gemini"]
    apiKey: str
    model: str = ""


class AIConnectionTestResponse(BaseModel):
    status: Literal["connected", "limited", "invalid"]
    provider: Literal["groq", "gemini"]
    message: str


class ErrorFix(BaseModel):
    """A one-click fix: either the corrected cell ``source`` or an app action."""

    label: str
    source: str | None = None
    action: Literal["pip-install", "link-flags"] | None = None
    value: str | None = None


class ErrorHint(BaseModel):
    id: str
    title: str
    detail: str
    line: int | None = None
    fix: ErrorFix | None = None


class ExplainErrorRequest(BaseModel):
    language: str = "cpp"
    cellId: str | None = None
    source: str = ""
    stderr: str = ""
    diagnostics: list[ExecutionDiagnostic] = Field(default_factory=list)
    exitCode: int | None = None
    # Sources of the other cells, used for "did you mean" suggestions.
    otherSources: list[str] = Field(default_factory=list)


class ExplainErrorResponse(BaseModel):
    hints: list[ErrorHint] = Field(default_factory=list)
