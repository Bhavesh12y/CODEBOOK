"""Request authentication for the local API.

The backend executes arbitrary code, so it must only be reachable by the
CodeBook frontend -- never by some web page the user happens to have open.
Browsers cannot forge the ``Origin`` header and CORS does not protect
WebSockets, so this pure-ASGI middleware checks both HTTP and WebSocket
requests:

* token mode (``CODEBOOK_AUTH_TOKEN`` set, e.g. the desktop app): every
  ``/api`` request except ``/api/health`` must present the token via the
  ``X-CodeBook-Token`` header or a ``token`` query parameter;
* dev mode (no token): requests carrying an ``Origin`` header must come from
  an allowed origin (the Vite dev server).  Requests without ``Origin``
  (curl, tests, server-side tools) are allowed.
"""
from __future__ import annotations

import hmac
import json
from typing import Any, Awaitable, Callable
from urllib.parse import parse_qs

Scope = dict[str, Any]
Receive = Callable[[], Awaitable[dict[str, Any]]]
Send = Callable[[dict[str, Any]], Awaitable[None]]

TOKEN_HEADER = b"x-codebook-token"
PUBLIC_PATHS = {"/api/health"}


def _header(scope: Scope, name: bytes) -> str | None:
    for key, value in scope.get("headers") or []:
        if key.lower() == name:
            return value.decode("latin-1")
    return None


class LocalAccessMiddleware:
    def __init__(self, app: Callable, *, token: str | None, allowed_origins: list[str]) -> None:
        self.app = app
        self.token = token
        self.allowed_origins = set(allowed_origins)

    def _authorized(self, scope: Scope) -> bool:
        path = scope.get("path", "")
        if not path.startswith("/api") or path in PUBLIC_PATHS:
            return True
        if scope["type"] == "http" and scope.get("method") == "OPTIONS":
            return True  # CORS preflight; the actual request is checked.
        if self.token:
            supplied = _header(scope, TOKEN_HEADER)
            if supplied is None:
                query = parse_qs((scope.get("query_string") or b"").decode("latin-1"))
                supplied = (query.get("token") or [None])[0]
            return supplied is not None and hmac.compare_digest(supplied, self.token)
        origin = _header(scope, b"origin")
        return origin is None or origin in self.allowed_origins

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] not in ("http", "websocket") or self._authorized(scope):
            await self.app(scope, receive, send)
            return
        if scope["type"] == "websocket":
            await send({"type": "websocket.close", "code": 4403, "reason": "Forbidden"})
            return
        body = json.dumps({"detail": "Forbidden: this API only accepts requests from the CodeBook app."}).encode()
        await send({
            "type": "http.response.start",
            "status": 403,
            "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())],
        })
        await send({"type": "http.response.body", "body": body})
