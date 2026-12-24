"""Offline official documentation: the pack built by tools/docs/build_reference.py.

One SQLite file holds the C and C++ pages of cppreference.com and the Python
documentation: sanitised HTML (zlib), a contentless FTS5 index (rowid = page
id) and a symbol table.  Everything here is read-only.
"""
from __future__ import annotations

import html
import json
import re
import sqlite3
import threading
import zlib
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

LANGS = ("c", "cpp", "python")
SCHEMA_VERSION = "1"

# Words that carry no meaning in a learner's question ("how do I ... in python").
STOPWORDS = {
    # (No language keywords here: "for", "if", "while", "do" are what learners ask about.)
    "a", "an", "the", "is", "are", "was", "be", "to", "of", "in", "on", "and", "or", "it", "its", "this", "that",
    "how", "what", "why", "when", "where", "which", "who", "does", "did", "can", "could", "should", "would",
    "i", "me", "my", "we", "you", "your", "use", "using", "used", "with", "from", "by", "as", "at", "into", "about",
    "explain", "tell", "show", "give", "example", "examples", "please", "mean", "means", "meaning", "work", "works",
    "c", "cpp", "python", "java", "language", "code", "program", "function", "method",
    # Hinglish
    "kya", "hai", "hota", "hoti", "hote", "kaise", "kyun", "kyu", "ka", "ki", "ke", "ko", "se", "me", "mein", "batao",
    "samjhao", "bata", "kar", "karo", "karte", "karna", "ye", "yeh", "wo", "woh", "aur", "par", "pe", "ek",
}

# Learner words -> what the docs call them.
SYNONYMS = {
    "loop": ["loop", "iteration"],
    "loops": ["loop", "iteration"],
    "array": ["array"],
    "list": ["list"],
    "print": ["print", "printf", "cout", "output"],
    "input": ["input", "scanf", "cin", "read"],
    "string": ["string", "str"],
    "if": ["if", "conditional"],
    "else": ["if", "else"],
    "dictionary": ["dict", "dictionary", "mapping"],
    "dict": ["dict", "dictionary"],
    "map": ["map", "dict"],
    "pointer": ["pointer", "pointers"],
    "function": ["function"],
    "random": ["random", "rand"],
}

# Pages a beginner most likely wants get a gentle boost; header synopses and
# deep internals a gentle penalty.  First matching prefix wins.
PRIORS: dict[str, list[tuple[str, float]]] = {
    "python": [
        ("tutorial/", 1.7), ("builtins/", 1.6), ("reference/compound_stmts", 1.4), ("reference/simple_stmts", 1.4),
        ("reference/", 1.15), ("faq/", 1.1), ("glossary", 1.2), ("library/stdtypes", 1.4), ("library/functions", 1.4),
        ("library/ast", 0.3), ("library/dis", 0.35), ("library/token", 0.4), ("library/imaplib", 0.5),
        ("library/asyncio", 0.55), ("library/tkinter", 0.7), ("library/", 1.0), ("howto/", 0.9), ("using/", 0.8),
    ],
    "cpp": [
        ("cpp/language/", 1.55), ("cpp/io/", 1.25), ("cpp/string/", 1.3), ("cpp/container/", 1.3), ("cpp/algorithm/", 1.2),
        ("cpp/numeric/", 1.1), ("cpp/header/", 0.55), ("cpp/symbol_index", 0.4), ("cpp/compiler_support", 0.3),
        ("cpp/regex/", 0.9), ("cpp/", 1.0),
    ],
    "c": [
        ("c/language/", 1.55), ("c/io/", 1.35), ("c/string/", 1.25), ("c/numeric/", 1.1), ("c/header", 0.55),
        ("c/symbol_index", 0.4), ("c/", 1.0),
    ],
}


# Learner spellings of C++ names ("string length" -> std::basic_string::length).
CPP_ALIASES = {"string": "basic_string", "wstring": "basic_string", "string_view": "basic_string_view"}


def qualified_candidates(lang: str, terms: list[str]) -> list[str]:
    """Join neighbouring words into member names: "vector push_back" -> std::vector::push_back, "list append" -> list.append."""
    words = [term for term in terms if re.fullmatch(r"\w+", term)]
    found: list[str] = []
    for first, second in zip(words, words[1:]):
        if lang == "python":
            found.append(f"{first}.{second}")
        else:
            owner = CPP_ALIASES.get(first, first) if lang == "cpp" else first
            found.extend([f"std::{owner}::{second}", f"{owner}::{second}"])
    return found


@dataclass
class Source:
    lang: str
    name: str
    license: str
    license_url: str
    home: str
    version: str
    pages: int


@dataclass
class Hit:
    lang: str
    path: str
    title: str
    snippet: str
    anchor: str
    url: str


@dataclass
class Page:
    lang: str
    path: str
    title: str
    html: str
    url: str
    source: Source


def _plain(markup: str) -> str:
    text = re.sub(r"<(script|style)[\s\S]*?</\1>", " ", markup)
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def query_terms(query: str) -> list[str]:
    """Meaningful words and code names of a question ("how to use str.split" -> ["str.split", "str", "split"])."""
    terms: list[str] = []
    for token in re.findall(r"[A-Za-z_][\w]*(?:(?:::|\.)[A-Za-z_~][\w]*)*", query):
        lowered = token.lower()
        if lowered in STOPWORDS:
            continue
        terms.append(token)
        if "::" in token or "." in token:
            terms.extend(part for part in re.split(r"::|\.", token) if part and part.lower() not in STOPWORDS and part.lower() != "std")
    return list(dict.fromkeys(terms))


def _fts_expression(terms: list[str]) -> str:
    words: list[str] = []
    for term in terms:
        for word in re.split(r"::|\.", term):
            if not word or word.lower() == "std":
                continue
            words.append(word.lower())
            words.extend(SYNONYMS.get(word.lower(), []))
    words = [word for word in dict.fromkeys(words) if re.fullmatch(r"\w+", word)]
    # OR: questions are loose; bm25 ranks pages matching more words higher.
    return " OR ".join(f'"{word}"' for word in words[:12])


def _prior(lang: str, path: str) -> float:
    for prefix, weight in PRIORS.get(lang, []):
        if path.startswith(prefix):
            return weight
    return 1.0


class ReferenceDocs:
    def __init__(self, path: Path) -> None:
        self.path = path
        self._local = threading.local()
        self._sources: dict[str, Source] | None = None
        self._moved: dict[str, str] | None = None
        self.error: str | None = None
        if not path.is_file():
            self.error = "The offline docs pack is not installed."
            return
        try:
            meta = dict(self._db().execute("SELECT key, value FROM meta").fetchall())
            if meta.get("schema") != SCHEMA_VERSION:
                self.error = f"The offline docs pack has schema {meta.get('schema')}, expected {SCHEMA_VERSION}."
        except sqlite3.Error as exc:
            self.error = f"The offline docs pack could not be opened: {exc}"

    @property
    def available(self) -> bool:
        return self.error is None

    def _db(self) -> sqlite3.Connection:
        connection = getattr(self._local, "db", None)
        if connection is None:
            connection = sqlite3.connect(f"file:{self.path.as_posix()}?mode=ro", uri=True, check_same_thread=False)
            self._local.db = connection
        return connection

    def sources(self) -> dict[str, Source]:
        if not self.available:
            return {}
        if self._sources is None:
            rows = self._db().execute("SELECT lang, name, license, license_url, home, version, pages FROM sources").fetchall()
            self._sources = {row[0]: Source(*row) for row in rows}
        return self._sources

    def _redirects(self) -> dict[str, str]:
        if self._moved is None:
            row = self._db().execute("SELECT value FROM meta WHERE key = 'python_redirects'").fetchone()
            try:
                self._moved = json.loads(row[0]) if row else {}
            except ValueError:
                self._moved = {}
        return self._moved

    # ----------------------------------------------------------------- pages
    def page(self, lang: str, path: str) -> Page | None:
        if not self.available or lang not in LANGS:
            return None
        path = path.strip("/").removesuffix(".html")
        row = self._db().execute("SELECT title, url, html FROM pages WHERE lang = ? AND path = ?", (lang, path)).fetchone()
        if row is None and lang == "python":
            moved = self._redirects().get(path)
            if moved:
                path = moved
                row = self._db().execute("SELECT title, url, html FROM pages WHERE lang = ? AND path = ?", (lang, path)).fetchone()
        if row is None:
            return None
        title, url, blob = row
        return Page(lang, path, title, zlib.decompress(blob).decode("utf-8"), url, self.sources()[lang])

    def _snippet(self, page_id: int, terms: list[str], length: int = 220) -> str:
        row = self._db().execute("SELECT html FROM pages WHERE id = ?", (page_id,)).fetchone()
        if row is None:
            return ""
        text = _plain(zlib.decompress(row[0]).decode("utf-8"))
        lowered = text.lower()
        position = -1
        for term in terms:
            for word in (term, *re.split(r"::|\.", term)):
                if len(word) < 2:
                    continue
                match = re.search(rf"\b{re.escape(word.lower())}\b", lowered)
                if match:
                    position = match.start()
                    break
            if position >= 0:
                break
        if position < 0:
            return text[:length].rstrip() + ("…" if len(text) > length else "")
        start = max(0, position - 60)
        piece = text[start : start + length].strip()
        return ("…" if start else "") + piece + ("…" if start + length < len(text) else "")

    # ---------------------------------------------------------------- search
    def search(self, lang: str, query: str, limit: int = 8) -> list[Hit]:
        if not self.available or lang not in LANGS:
            return []
        terms = query_terms(query)
        if not terms:
            return []
        db = self._db()
        scored: dict[int, tuple[float, str]] = {}  # page id -> (score, anchor)

        # 0. Member names made of two words ("vector push_back") beat everything.
        for candidate in qualified_candidates(lang, terms):
            for page_id, anchor in db.execute(
                "SELECT page_id, anchor FROM symbols WHERE lang = ? AND symbol = ? LIMIT 5", (lang, candidate)
            ).fetchall():
                scored[page_id] = (max(scored.get(page_id, (0.0, ""))[0], 120.0), anchor)

        # 1. Exact names win: "printf", "std::vector::push_back", "str.split".
        for index, term in enumerate(terms[:6]):
            variants = {term, term.removeprefix("std::")}
            if lang == "cpp" and not term.startswith("std::"):
                variants.add(f"std::{term}")
            placeholders = ",".join("?" * len(variants))
            rows = db.execute(
                f"SELECT page_id, anchor, symbol FROM symbols WHERE lang = ? AND symbol IN ({placeholders}) LIMIT 40",
                (lang, *variants),
            ).fetchall()
            for page_id, anchor, symbol in rows:
                path = db.execute("SELECT path FROM pages WHERE id = ?", (page_id,)).fetchone()[0]
                full = "::" in symbol or "." in symbol
                same_case = symbol in variants  # "for" (the loop) over "For" (ast.For)
                score = (60.0 if full else 30.0) * (1.0 if same_case else 0.5) * _prior(lang, path) / (1 + index)
                if score > scored.get(page_id, (0.0, ""))[0]:
                    scored[page_id] = (score, anchor)

        # 2. Full-text, weighted by column, re-ranked with the beginner priors.
        expression = _fts_expression(terms)
        if expression:
            try:
                rows = db.execute(
                    """SELECT p.id, p.path, bm25(search, 10.0, 8.0, 4.0, 1.0) AS rank
                       FROM search JOIN pages p ON p.id = search.rowid
                       WHERE search MATCH ? AND p.lang = ?
                       ORDER BY rank LIMIT 60""",
                    (expression, lang),
                ).fetchall()
            except sqlite3.OperationalError:
                rows = []
            for page_id, path, rank in rows:
                score = -rank * _prior(lang, path)
                previous = scored.get(page_id)
                if previous is None:
                    scored[page_id] = (score, "")
                else:
                    scored[page_id] = (previous[0] + score, previous[1])

        # Pages whose title names every word of the question ("string length" ->
        # std::basic_string::length) are almost always the one meant.
        words = [w.lower() for term in terms for w in re.split(r"::|\.", term) if w and w.lower() != "std"]
        if len(set(words)) > 1:
            for page_id, (score, anchor) in list(scored.items()):
                title = db.execute("SELECT title FROM pages WHERE id = ?", (page_id,)).fetchone()[0].lower()
                if all(word in title for word in set(words)):
                    scored[page_id] = (score * 1.6, anchor)

        best = sorted(scored.items(), key=lambda item: item[1][0], reverse=True)[:limit]
        hits: list[Hit] = []
        for page_id, (_score, anchor) in best:
            path, title, url = db.execute("SELECT path, title, url FROM pages WHERE id = ?", (page_id,)).fetchone()
            hits.append(Hit(lang, path, title, self._snippet(page_id, terms), anchor, url + (f"#{anchor}" if anchor else "")))
        return hits


def default_reference_path(override: str | None, repo_root: Path) -> Path:
    return Path(override) if override else repo_root / "docs-data" / "reference.sqlite"


@lru_cache(maxsize=4)
def open_reference(path: str) -> ReferenceDocs:
    return ReferenceDocs(Path(path))
