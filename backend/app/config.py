from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel, Field


def _repo_root() -> Path:
    return Path(__file__).resolve().parents[2]


def load_dotenv(path: Path) -> None:
    """Minimal ``.env`` loader (KEY=VALUE lines).  Real environment variables
    always win over the file."""
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return
    for raw in lines:
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip().removeprefix("export ").strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
            value = value[1:-1]
        if key and key not in os.environ:
            os.environ[key] = value


def _bool_env(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _float_env(name: str, default: float) -> float:
    raw = (os.getenv(name) or "").strip()
    try:
        return float(raw) if raw else default
    except ValueError:
        return default


def _int_env(name: str, default: int) -> int:
    raw = (os.getenv(name) or "").strip()
    try:
        return int(raw) if raw else default
    except ValueError:
        return default


class Settings(BaseModel):
    backend_port: int = 8000
    frontend_port: int = 5173
    cpp_compiler: str | None = None
    execution_timeout: float = 8.0
    # Python cells run in a persistent kernel and are often longer-running
    # (data processing), so they get their own limit.  0 disables it.
    python_execution_timeout: float = 60.0
    workspace_dir: Path = Field(default_factory=_repo_root)
    cpp_standard: str = "c++17"
    enable_variable_inspector: bool = False
    c_compiler: str | None = None
    c_standard: str = "c11"
    java_home: str | None = None
    python_path: str | None = None
    default_language: str = "cpp"
    # When set, every API call (except /api/health) must carry this token in
    # the X-CodeBook-Token header or ?token= query parameter.  The desktop app
    # generates a random token per launch.
    auth_token: str | None = None
    extra_allowed_origins: list[str] = Field(default_factory=list)

    @property
    def notebooks_dir(self) -> Path:
        return self.workspace_dir / "notebooks"

    @property
    def examples_dir(self) -> Path:
        return self.workspace_dir / "examples"

    @property
    def bundled_examples_dir(self) -> Path:
        override = os.getenv("CODEBOOK_EXAMPLES_DIR")
        return Path(override) if override else _repo_root() / "examples"

    @property
    def reference_db_path(self) -> Path:
        """The offline docs pack (tools/docs/build_reference.py); the desktop app passes its own path."""
        override = os.getenv("CODEBOOK_REFERENCE_DB")
        return Path(override) if override else _repo_root() / "docs-data" / "reference.sqlite"

    @property
    def allowed_origins(self) -> list[str]:
        origins = [
            f"http://127.0.0.1:{self.frontend_port}",
            f"http://localhost:{self.frontend_port}",
            *self.extra_allowed_origins,
        ]
        return list(dict.fromkeys(origins))


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    load_dotenv(_repo_root() / ".env")
    workspace = os.getenv("WORKSPACE_DIR")
    extra_origins = [o.strip() for o in (os.getenv("CODEBOOK_ALLOWED_ORIGINS") or "").split(",") if o.strip()]
    return Settings(
        backend_port=_int_env("BACKEND_PORT", 8000),
        frontend_port=_int_env("FRONTEND_PORT", 5173),
        cpp_compiler=os.getenv("CPP_COMPILER") or None,
        execution_timeout=_float_env("EXECUTION_TIMEOUT", 8.0),
        python_execution_timeout=_float_env("PYTHON_EXECUTION_TIMEOUT", 60.0),
        workspace_dir=Path(workspace).expanduser().resolve() if workspace else _repo_root(),
        cpp_standard=os.getenv("CPP_STANDARD") or "c++17",
        enable_variable_inspector=_bool_env("ENABLE_VARIABLE_INSPECTOR", False),
        c_compiler=os.getenv("C_COMPILER") or None,
        c_standard=os.getenv("C_STANDARD") or "c11",
        java_home=os.getenv("JAVA_HOME") or None,
        python_path=os.getenv("PYTHON_PATH") or None,
        default_language=os.getenv("DEFAULT_LANGUAGE") or "cpp",
        auth_token=os.getenv("CODEBOOK_AUTH_TOKEN") or None,
        extra_allowed_origins=extra_origins,
    )
