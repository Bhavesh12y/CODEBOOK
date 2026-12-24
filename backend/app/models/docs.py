from __future__ import annotations

from pydantic import BaseModel, Field


class DocsSource(BaseModel):
    lang: str
    name: str
    license: str
    licenseUrl: str
    home: str
    version: str
    pages: int = 0


class DocsStatus(BaseModel):
    available: bool
    sources: list[DocsSource] = Field(default_factory=list)
    message: str | None = None
    # Java documentation is read from the learner's JDK (never shipped).
    java: bool = False
    javaMessage: str | None = None


class DocsHit(BaseModel):
    lang: str
    path: str
    title: str
    snippet: str
    anchor: str = ""
    url: str


class DocsSearchResponse(BaseModel):
    hits: list[DocsHit] = Field(default_factory=list)


class DocsPage(BaseModel):
    lang: str
    path: str
    title: str
    html: str
    url: str
    source: DocsSource


class JavaDocItem(BaseModel):
    signature: str
    html: str


class JavaDocResponse(BaseModel):
    query: str
    items: list[JavaDocItem] = Field(default_factory=list)
    available: bool = True
    message: str | None = None
    classes: list[str] = Field(default_factory=list)
