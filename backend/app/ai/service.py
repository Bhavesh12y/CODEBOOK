"""Optional AI assistant (Groq / Gemini).

The notebook never depends on AI.  Providers are called with blocking urllib
requests, so every public coroutine pushes the network call onto a worker
thread -- a 45 s AI call must never stall the event loop (and with it the
interactive terminal websocket).
"""
from __future__ import annotations

import asyncio
import json
import os
import re
from abc import ABC, abstractmethod
from typing import Protocol
from urllib import error, parse, request

DEFAULT_USER_AGENT = "CodeBook/1.1 (local desktop app)"
DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile"
FALLBACK_GROQ_MODEL = "llama-3.1-8b-instant"
DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"
GROQ_ENDPOINT = "https://api.groq.com/openai/v1"
GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta"
REQUEST_TIMEOUT = 45
DISCOVERY_TIMEOUT = 8
# Other cells sent as context with a cell action (keeps prompts small and fast).
MAX_CONTEXT_CHARS = 8000

LANGUAGE_NAMES = {"cpp": "C++", "c": "C", "java": "Java", "python": "Python"}

# How state flows between cells, per language -- the assistant needs this to
# give advice that actually works in CodeBook.
SCOPING_NOTES = {
    "cpp": (
        "Cells are compiled together into one program and earlier successful cells are replayed (with their output "
        "silenced) before the cell being run. <iostream>, <sstream>, <cstdio> and `using namespace std;` are "
        "already present; other headers must be included. Top-level declarations (variables, functions, structs, "
        "classes, templates) become globals visible to later cells; a later cell may redefine them. Plain statements "
        "run inside main() in cell order. A cell may also define its own main(). The macro CODEBOOK_REPLAYING is "
        "true while earlier cells are being replayed, to guard side effects."
    ),
    "c": (
        "Cells are compiled together into one C program and earlier successful cells are replayed (output silenced) "
        "before the cell being run. stdio.h, stdlib.h, string.h, stdbool.h and stdint.h are already included. "
        "Top-level declarations become globals visible to later cells; statements run inside main() in cell order. "
        "The macro CODEBOOK_REPLAYING is true while earlier cells are replayed."
    ),
    "java": (
        "Cells run in a persistent JShell session (like a Java REPL): variables (including `var`), methods, classes "
        "and imports from one cell stay available in later cells; earlier cells are not re-run. Top-level statements "
        "and declarations are allowed without a class or main(). java.util, java.io, java.math, java.nio.file, "
        "java.time, java.util.function, java.util.regex and java.util.stream are imported by default. A pasted class "
        "with `public static void main` is run automatically."
    ),
    "python": (
        "Cells run in a persistent Python interpreter (like Jupyter): variables, functions, classes and imports "
        "defined in one cell are available in later cells until the kernel is restarted. The value of a cell's last "
        "expression is displayed; matplotlib figures and objects with _repr_html_ render inline. `%pip install`, "
        "`!shell` and `%cd` magics work."
    ),
}


class CellContext(Protocol):
    notebook_id: str
    cell_id: str
    source: str
    # The other cells of the notebook (may be empty).
    notebook_source: str


def _http_headers(*, authorization: str | None = None, extra: dict[str, str] | None = None, json_body: bool = True) -> dict[str, str]:
    headers = {"User-Agent": DEFAULT_USER_AGENT, "Accept": "application/json"}
    if json_body:
        headers["Content-Type"] = "application/json"
    if authorization:
        headers["Authorization"] = authorization
    if extra:
        headers.update(extra)
    return headers


class AIError(RuntimeError):
    """A provider failure with a ``kind`` the UI can act on:
    setup (no key), auth (key rejected), rate_limit, network or other."""

    def __init__(self, message: str, kind: str = "other") -> None:
        super().__init__(message)
        self.kind = kind


class _HttpDetail(Exception):
    def __init__(self, code: int, detail: str, retry_after: str | None = None) -> None:
        super().__init__(detail)
        self.code = code
        self.detail = detail
        self.retry_after = retry_after


def _open_json(req: request.Request, *, timeout: float) -> dict:
    try:
        with request.urlopen(req, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8", errors="replace"))
    except error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        retry_after = exc.headers.get("retry-after") if exc.headers else None
        raise _HttpDetail(exc.code, detail, retry_after) from exc


def _safe_provider_error(detail: str) -> str:
    """Return useful provider failure detail without leaking credentials."""
    raw = detail.strip()
    if "error code: 1010" in raw.lower():
        return "Cloudflare blocked the request (error code 1010)."
    try:
        payload = json.loads(detail)
        error_payload = payload.get("error", payload)
        if isinstance(error_payload, list) and error_payload:
            error_payload = error_payload[0].get("error", error_payload[0])
        message = error_payload.get("message") if isinstance(error_payload, dict) else None
        status = error_payload.get("status") if isinstance(error_payload, dict) else None
        if message and status:
            return f"{status}: {message}"[:400]
        if message:
            return str(message)[:400]
    except Exception:
        pass
    return detail.replace("\n", " ")[:400]


def _retry_wait(exc: _HttpDetail) -> str | None:
    """How long the provider asks us to wait, as short text ("8s", "1m3s")."""
    if exc.retry_after and exc.retry_after.strip().replace(".", "", 1).isdigit():
        seconds = max(1, round(float(exc.retry_after)))
        return f"{seconds}s" if seconds < 90 else f"{round(seconds / 60)} min"
    match = re.search(r"try again in ((?:\d+h)?(?:\d+m)?[\d.]+s)", exc.detail) or re.search(r'"retryDelay":\s*"([\d.]+s)"', exc.detail)
    if match:
        return re.sub(r"\.\d+s$", "s", match.group(1))
    return None


def _provider_error(provider: str, exc: BaseException) -> AIError:
    if isinstance(exc, _HttpDetail):
        if exc.code in (401, 403):
            return AIError(
                f"{provider} rejected the API key (HTTP {exc.code}). It may be mistyped, revoked or expired — "
                "open AI setup and paste a new key.",
                "auth",
            )
        if exc.code == 429:
            wait = _retry_wait(exc)
            when = f"in about {wait}" if wait else "in a minute"
            return AIError(f"{provider} free usage limit reached. Try again {when}.", "rate_limit")
        if exc.code == 400 and "api key" in exc.detail.lower():
            return AIError(f"{provider} says the API key is not valid. Open AI setup and paste a new key.", "auth")
        return AIError(f"{provider} HTTP {exc.code}: {_safe_provider_error(exc.detail)}")
    if isinstance(exc, error.URLError):
        reason = str(getattr(exc, "reason", exc))
        if "10013" in reason or "forbidden by its access permissions" in reason.lower():
            return AIError(
                f"{provider} is blocked by local network security (WinError 10013). Allow CodeBook through the "
                "firewall/security software, then retry.",
                "network",
            )
        return AIError(f"{provider} unreachable: {reason}. Check your internet connection.", "network")
    if isinstance(exc, TimeoutError):
        return AIError(f"{provider} timed out. Check your internet connection, then try again.", "network")
    return AIError(f"{provider}: {exc}")


def error_kind(exc: BaseException) -> str:
    return exc.kind if isinstance(exc, AIError) else "other"


CODE_FENCE_RE = re.compile(r"```[ \t]*([\w+#-]*)[^\n]*\n(.*?)```", re.S)
LANGUAGE_TAGS = {
    "cpp": {"cpp", "c++", "cc", "cxx", "hpp"},
    "c": {"c", "h"},
    "java": {"java"},
    "python": {"python", "py", "python3"},
}


def extract_code(text: str, language: str) -> str | None:
    """The answer's code block for ``language`` (the first fenced block when
    none is tagged with it), or ``None`` when the answer has no code."""
    blocks = [(tag.lower(), body.strip("\n")) for tag, body in CODE_FENCE_RE.findall(text or "")]
    blocks = [(tag, body) for tag, body in blocks if body.strip()]
    if not blocks:
        return None
    tags = LANGUAGE_TAGS.get(language, set())
    for tag, body in blocks:
        if tag in tags:
            return body
    for tag, body in blocks:
        if not tag or tag not in {"bash", "sh", "shell", "console", "text", "output", "json"}:
            return body
    return None


def _is_model_error(exc: BaseException) -> bool:
    if not isinstance(exc, _HttpDetail):
        return False
    text = exc.detail.lower()
    return exc.code in (400, 404) and "model" in text


def discover_best_groq_model(api_key: str) -> str:
    key = api_key.strip()
    if not key:
        return DEFAULT_GROQ_MODEL
    req = request.Request(f"{GROQ_ENDPOINT}/models", method="GET", headers=_http_headers(authorization=f"Bearer {key}", json_body=False))
    try:
        data = _open_json(req, timeout=DISCOVERY_TIMEOUT)
    except Exception:
        return DEFAULT_GROQ_MODEL
    models = {item.get("id") for item in data.get("data", []) if isinstance(item, dict) and item.get("id")}
    for preferred in ("llama-3.3-70b-versatile", "openai/gpt-oss-120b", "openai/gpt-oss-20b", FALLBACK_GROQ_MODEL):
        if preferred in models:
            return preferred
    for model in sorted(models):
        if not any(skip in model for skip in ("whisper", "guard", "tts", "orpheus")):
            return model
    return DEFAULT_GROQ_MODEL


def discover_best_gemini_model(api_key: str) -> str:
    key = api_key.strip()
    if not key:
        return DEFAULT_GEMINI_MODEL
    req = request.Request(f"{GEMINI_ENDPOINT}/models", method="GET", headers=_http_headers(json_body=False, extra={"x-goog-api-key": key}))
    try:
        data = _open_json(req, timeout=DISCOVERY_TIMEOUT)
    except Exception:
        return DEFAULT_GEMINI_MODEL
    models = {
        item.get("name", "").replace("models/", "")
        for item in data.get("models", [])
        if isinstance(item, dict) and "generateContent" in item.get("supportedGenerationMethods", [])
    }
    for preferred in ("gemini-2.5-flash", "gemini-flash-latest", "gemini-2.5-pro", "gemini-2.0-flash"):
        if preferred in models:
            return preferred
    flash = sorted(m for m in models if "flash" in m)
    return flash[-1] if flash else DEFAULT_GEMINI_MODEL


def build_runtime_context(*, language: str = "cpp", toolchain_name: str = "", toolchain_version: str = "") -> str:
    name = (toolchain_name or "unknown").strip()
    version = (toolchain_version or "").strip()
    lang = language if language in LANGUAGE_NAMES else "cpp"
    return "\n".join(
        [
            f"- Language: {LANGUAGE_NAMES[lang]}",
            f"- Toolchain: {name} {version}".rstrip(),
            "- Environment: CodeBook, a local cell-based notebook.",
            f"- Cell model: {SCOPING_NOTES[lang]}",
            "- Only suggest features supported by the reported toolchain version.",
        ]
    )


class AIService(ABC):
    @abstractmethod
    async def explain_cell(self, context: CellContext) -> str: ...

    @abstractmethod
    async def fix_error(self, context: CellContext, stderr: str) -> str: ...

    @abstractmethod
    async def optimize_cell(self, context: CellContext) -> str: ...

    @abstractmethod
    async def enhance_cell(self, context: CellContext) -> str: ...

    @abstractmethod
    async def chat(self, messages: list[dict[str, str]], notebook_source: str) -> str: ...


class DisabledAIService(AIService):
    MESSAGE = "AI is not set up yet. Open AI setup to add a free Groq or Gemini key (about one minute)."

    async def explain_cell(self, context: CellContext) -> str:
        raise AIError(self.MESSAGE, "setup")

    async def fix_error(self, context: CellContext, stderr: str) -> str:
        raise AIError(self.MESSAGE, "setup")

    async def optimize_cell(self, context: CellContext) -> str:
        raise AIError(self.MESSAGE, "setup")

    async def enhance_cell(self, context: CellContext) -> str:
        raise AIError(self.MESSAGE, "setup")

    async def chat(self, messages: list[dict[str, str]], notebook_source: str) -> str:
        raise AIError(self.MESSAGE, "setup")


class _PromptingService(AIService):
    """Builds prompts; subclasses implement the blocking ``_complete_messages``."""

    provider_name = "AI provider"

    def __init__(self, *, runtime_context: str = "", language: str = "cpp") -> None:
        self.runtime_context = runtime_context.strip()
        self.language = language if language in LANGUAGE_NAMES else "cpp"

    @property
    def lang_name(self) -> str:
        return LANGUAGE_NAMES[self.language]

    def _system_prompt(self) -> str:
        rules = (
            f"You are the coding assistant built into CodeBook, helping with {self.lang_name}.\n"
            "- Be concise, direct and practical.\n"
            "- Respect the user's intent and coding style; do not lecture.\n"
            f"- When you give code, give complete, runnable {self.lang_name} in a fenced ```{self.language}``` block "
            "that works as a CodeBook cell."
        )
        return f"Environment:\n{self.runtime_context}\n\n{rules}" if self.runtime_context else rules

    def _complete_messages(self, messages: list[dict[str, str]]) -> str:  # pragma: no cover - interface
        raise NotImplementedError

    async def _ask(self, prompt: str) -> str:
        messages = [{"role": "system", "content": self._system_prompt()}, {"role": "user", "content": prompt}]
        return await asyncio.to_thread(self._complete_messages, messages)

    @staticmethod
    def _context_block(context: CellContext) -> str:
        notebook = (getattr(context, "notebook_source", "") or "").strip()
        if not notebook:
            return ""
        if len(notebook) > MAX_CONTEXT_CHARS:
            notebook = "...\n" + notebook[-MAX_CONTEXT_CHARS:]
        return f"\n\nOther cells of the notebook, for context only (do not repeat them):\n{notebook}"

    def _code_rule(self) -> str:
        return (
            f"Return the complete replacement for this one cell in a single ```{self.language}``` block; it must work "
            "as a CodeBook cell alongside the other cells."
        )

    async def explain_cell(self, context: CellContext) -> str:
        return await self._ask(
            f"Explain this {self.lang_name} notebook cell clearly and concisely: what it does, the key data structures "
            f"and any pitfalls. Do not rewrite the code.{self._context_block(context)}\n\nCell:\n{context.source}"
        )

    async def fix_error(self, context: CellContext, stderr: str) -> str:
        return await self._ask(
            f"This {self.lang_name} cell failed. Give the root cause in one or two short sentences, then the fixed "
            f"cell. {self._code_rule()} Keep the user's code and style; change only what the fix needs."
            f"{self._context_block(context)}\n\nCell:\n{context.source}\n\nError output:\n{stderr}"
        )

    async def optimize_cell(self, context: CellContext) -> str:
        return await self._ask(
            f"Optimize this {self.lang_name} cell for time/space complexity and readability, keeping its behaviour and "
            f"output. {self._code_rule()} After the code, give the time and space complexity and up to three short "
            f"bullet points on what changed.{self._context_block(context)}\n\nCell:\n{context.source}"
        )

    async def enhance_cell(self, context: CellContext) -> str:
        return await self._ask(
            f"Improve this {self.lang_name} cell: formatting, idiomatic style and best practices, without changing its "
            f"behaviour. {self._code_rule()} Then list up to three short bullet points on what changed."
            f"{self._context_block(context)}\n\nCell:\n{context.source}"
        )

    async def chat(self, messages: list[dict[str, str]], notebook_source: str) -> str:
        system = self._system_prompt()
        if notebook_source.strip():
            system += f"\n\nActive notebook:\n{notebook_source}"
        return await asyncio.to_thread(self._complete_messages, [{"role": "system", "content": system}, *messages])


class OpenAICompatibleService(_PromptingService):
    def __init__(
        self,
        api_key: str,
        endpoint: str,
        model: str,
        provider_name: str = "AI provider",
        runtime_context: str = "",
        language: str = "cpp",
        fallback_model: str | None = None,
    ) -> None:
        super().__init__(runtime_context=runtime_context, language=language)
        self.api_key = api_key.strip()
        self.endpoint = endpoint.rstrip("/")
        self.model = model
        self.provider_name = provider_name
        self.fallback_model = fallback_model

    def _request(self, messages: list[dict[str, str]], model: str) -> str:
        payload = {"model": model, "messages": messages, "temperature": 0.2, "max_completion_tokens": 2048}
        req = request.Request(
            f"{self.endpoint}/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            method="POST",
            headers=_http_headers(authorization=f"Bearer {self.api_key}"),
        )
        body = _open_json(req, timeout=REQUEST_TIMEOUT)
        choices = body.get("choices") or []
        if not choices:
            raise RuntimeError(f"{self.provider_name} returned no choices.")
        message = choices[0].get("message") or {}
        content = message.get("content")
        if isinstance(content, str) and content.strip():
            return content.strip()
        reasoning = message.get("reasoning")
        if isinstance(reasoning, str) and reasoning.strip():
            return reasoning.strip()
        raise RuntimeError(f"{self.provider_name} returned an empty response.")

    def _complete_messages(self, messages: list[dict[str, str]]) -> str:
        try:
            return self._request(messages, self.model)
        except RuntimeError:
            raise
        except Exception as exc:  # noqa: BLE001 - mapped below
            retry_model = None
            if _is_model_error(exc) and self.provider_name == "Groq":
                retry_model = discover_best_groq_model(self.api_key)
            elif isinstance(exc, _HttpDetail) and exc.code in (429, 500, 502, 503) and self.fallback_model:
                retry_model = self.fallback_model
            if retry_model and retry_model != self.model:
                try:
                    return self._request(messages, retry_model)
                except RuntimeError:
                    raise
                except Exception as retry_exc:  # noqa: BLE001
                    raise _provider_error(self.provider_name, retry_exc) from retry_exc
            raise _provider_error(self.provider_name, exc) from exc


class GeminiNativeService(_PromptingService):
    provider_name = "Gemini"

    def __init__(self, api_key: str, model: str = "", runtime_context: str = "", language: str = "cpp") -> None:
        super().__init__(runtime_context=runtime_context, language=language)
        self.api_key = api_key.strip()
        self.model = model.strip() or DEFAULT_GEMINI_MODEL

    def _request(self, messages: list[dict[str, str]], model: str) -> str:
        system_parts: list[dict[str, str]] = []
        contents: list[dict[str, object]] = []
        for message in messages:
            content = str(message.get("content") or "")
            if not content.strip():
                continue
            if message.get("role") == "system":
                system_parts.append({"text": content})
            else:
                contents.append({"role": "model" if message.get("role") == "assistant" else "user", "parts": [{"text": content}]})
        payload: dict[str, object] = {
            "contents": contents or [{"role": "user", "parts": [{"text": "Hello"}]}],
            "generationConfig": {"temperature": 0.2, "maxOutputTokens": 2048},
        }
        if system_parts:
            payload["system_instruction"] = {"parts": system_parts}
        req = request.Request(
            f"{GEMINI_ENDPOINT}/models/{parse.quote(model, safe='')}:generateContent",
            data=json.dumps(payload).encode("utf-8"),
            method="POST",
            headers=_http_headers(extra={"x-goog-api-key": self.api_key}),
        )
        body = _open_json(req, timeout=REQUEST_TIMEOUT)
        candidates = body.get("candidates") or []
        if not candidates:
            block_reason = (body.get("promptFeedback") or {}).get("blockReason")
            raise RuntimeError(f"Gemini blocked the request: {block_reason}" if block_reason else "Gemini returned no candidates.")
        parts = (candidates[0].get("content") or {}).get("parts") or []
        text = "".join(part.get("text", "") for part in parts if isinstance(part, dict)).strip()
        if not text:
            raise RuntimeError("Gemini returned an empty response.")
        return text

    def _complete_messages(self, messages: list[dict[str, str]]) -> str:
        try:
            return self._request(messages, self.model)
        except RuntimeError:
            raise
        except Exception as exc:  # noqa: BLE001
            if _is_model_error(exc):
                discovered = discover_best_gemini_model(self.api_key)
                if discovered != self.model:
                    try:
                        return self._request(messages, discovered)
                    except RuntimeError:
                        raise
                    except Exception as retry_exc:  # noqa: BLE001
                        raise _provider_error("Gemini", retry_exc) from retry_exc
            raise _provider_error("Gemini", exc) from exc


class FallbackAIService(AIService):
    """Try each configured provider in order (Groq first, then Gemini)."""

    def __init__(self, services: list[AIService]) -> None:
        self.services = services

    async def _try(self, operation) -> str:
        errors: list[BaseException] = []
        for service in self.services:
            try:
                return await operation(service)
            except Exception as exc:  # noqa: BLE001 - surface every provider error
                errors.append(exc)
        if len(errors) == 1:
            raise errors[0]
        kinds = [error_kind(exc) for exc in errors]
        # The most actionable reason wins: a bad key, then limits, then the network.
        kind = next((k for k in ("auth", "rate_limit", "network") if k in kinds), "other")
        raise AIError(" ".join(str(exc) for exc in errors[-2:]), kind)

    async def explain_cell(self, context: CellContext) -> str:
        return await self._try(lambda s: s.explain_cell(context))

    async def fix_error(self, context: CellContext, stderr: str) -> str:
        return await self._try(lambda s: s.fix_error(context, stderr))

    async def optimize_cell(self, context: CellContext) -> str:
        return await self._try(lambda s: s.optimize_cell(context))

    async def enhance_cell(self, context: CellContext) -> str:
        return await self._try(lambda s: s.enhance_cell(context))

    async def chat(self, messages: list[dict[str, str]], notebook_source: str) -> str:
        return await self._try(lambda s: s.chat(messages, notebook_source))


def _groq_service(key: str, model: str, runtime_context: str, language: str) -> OpenAICompatibleService:
    return OpenAICompatibleService(
        api_key=key,
        endpoint=GROQ_ENDPOINT,
        model=model.strip() or DEFAULT_GROQ_MODEL,
        provider_name="Groq",
        runtime_context=runtime_context,
        language=language,
        fallback_model=FALLBACK_GROQ_MODEL,
    )


def create_ai_service() -> AIService:
    """Service configured from environment variables (optional)."""
    api_key = (os.getenv("CODEBOOK_AI_API_KEY") or os.getenv("CPPBOOK_AI_API_KEY") or "").strip()
    if not api_key:
        return DisabledAIService()
    endpoint = (os.getenv("CODEBOOK_AI_BASE_URL") or os.getenv("CPPBOOK_AI_BASE_URL") or "https://api.openai.com/v1").strip()
    model = (os.getenv("CODEBOOK_AI_MODEL") or os.getenv("CPPBOOK_AI_MODEL") or "gpt-4o-mini").strip()
    return OpenAICompatibleService(api_key=api_key, endpoint=endpoint, model=model)


def create_ai_service_from_request(
    *,
    enabled: bool,
    provider: str = "groq",
    groq_api_key: str = "",
    gemini_api_key: str = "",
    groq_model: str = "",
    gemini_model: str = "",
    legacy_model: str = "",
    legacy_api_keys: list[str] | None = None,
    runtime_context: str = "",
    language: str = "cpp",
) -> AIService:
    groq_key = groq_api_key.strip()
    gemini_key = gemini_api_key.strip()
    legacy_keys = [key.strip() for key in (legacy_api_keys or []) if key.strip()]
    if not gemini_key and legacy_keys:
        gemini_key = legacy_keys[0]
    if not enabled or (not groq_key and not gemini_key):
        return DisabledAIService()

    groq = _groq_service(groq_key, groq_model, runtime_context, language) if groq_key else None
    gemini = GeminiNativeService(gemini_key, gemini_model or legacy_model, runtime_context, language) if gemini_key else None
    ordered = [gemini, groq] if provider == "gemini" else [groq, gemini]
    return FallbackAIService([service for service in ordered if service is not None])


def create_ai_service_for_provider(*, provider: str, api_key: str, model: str = "", runtime_context: str = "", language: str = "cpp") -> AIService:
    key = api_key.strip()
    if not key:
        return DisabledAIService()
    if provider == "gemini":
        return GeminiNativeService(key, model, runtime_context, language)
    return _groq_service(key, model, runtime_context, language)


def probe_ai_provider_key(*, provider: str, api_key: str) -> str:
    """Cheap authenticated call that validates a key (blocking)."""
    key = api_key.strip()
    if not key:
        raise RuntimeError("Paste an API key first.")
    if provider == "gemini":
        req = request.Request(f"{GEMINI_ENDPOINT}/models", method="GET", headers=_http_headers(json_body=False, extra={"x-goog-api-key": key}))
    else:
        req = request.Request(f"{GROQ_ENDPOINT}/models", method="GET", headers=_http_headers(authorization=f"Bearer {key}", json_body=False))
    try:
        _open_json(req, timeout=20)
    except Exception as exc:  # noqa: BLE001
        raise _provider_error(provider.title(), exc) from exc
    return f"{provider.title()} key is valid."
