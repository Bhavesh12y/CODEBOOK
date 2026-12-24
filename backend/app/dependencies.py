from __future__ import annotations

from app.config import get_settings
from app.docs.service import DocsService
from app.execution.kernel_router import KernelRouter
from app.notebook.repository import NotebookRepository


settings = get_settings()
notebook_repository = NotebookRepository(settings)
notebook_repository.ensure_examples()
kernel_router = KernelRouter(settings)
docs_service = DocsService(settings, kernel_router.java_engine)
