"""What the /api/docs routes call: the offline pack (C, C++, Python) and JDK Javadoc (Java)."""
from __future__ import annotations

from app.config import Settings
from app.docs.javadoc import JAVA_CLASSES, java_inputs, render_javadoc
from app.docs.reference import ReferenceDocs, Source, open_reference
from app.models.docs import DocsHit, DocsPage, DocsSource, DocsStatus, JavaDocItem, JavaDocResponse


def _source(source: Source) -> DocsSource:
    return DocsSource(
        lang=source.lang,
        name=source.name,
        license=source.license,
        licenseUrl=source.license_url,
        home=source.home,
        version=source.version,
        pages=source.pages,
    )


class DocsService:
    def __init__(self, settings: Settings, java_kernel) -> None:
        self.settings = settings
        self.java_kernel = java_kernel

    @property
    def reference(self) -> ReferenceDocs:
        return open_reference(str(self.settings.reference_db_path))

    def status(self) -> DocsStatus:
        reference = self.reference
        java_reason = getattr(self.java_kernel, "unavailable_reason", None)
        return DocsStatus(
            available=reference.available,
            sources=[_source(source) for source in reference.sources().values()],
            message=reference.error,
            java=java_reason is None,
            javaMessage=java_reason,
        )

    def search(self, lang: str, query: str, limit: int = 8) -> list[DocsHit]:
        return [
            DocsHit(lang=hit.lang, path=hit.path, title=hit.title, snippet=hit.snippet, anchor=hit.anchor, url=hit.url)
            for hit in self.reference.search(lang, query, max(1, min(limit, 25)))
        ]

    def page(self, lang: str, path: str) -> DocsPage | None:
        page = self.reference.page(lang, path)
        if page is None:
            return None
        return DocsPage(lang=page.lang, path=page.path, title=page.title, html=page.html, url=page.url, source=_source(page.source))

    def java(self, query: str) -> JavaDocResponse:
        reason = getattr(self.java_kernel, "unavailable_reason", None)
        if reason is not None:
            return JavaDocResponse(query=query, available=False, message=reason, classes=JAVA_CLASSES)
        items: list[JavaDocItem] = []
        for candidate in java_inputs(query):
            found = self.java_kernel.documentation(candidate)
            if found:
                items = [JavaDocItem(signature=item["signature"], html=render_javadoc(item["javadoc"])) for item in found]
                break
        message = None
        if not items and java_inputs(query):
            message = "Your JDK has no documentation for this. Some JDKs ship without sources (lib/src.zip)."
        return JavaDocResponse(query=query, items=items, message=message, classes=JAVA_CLASSES)
