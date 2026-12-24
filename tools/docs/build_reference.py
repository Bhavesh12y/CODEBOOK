"""Build CodeBook's offline "Official docs" pack from the projects' own archives.

Sources (both licences allow redistribution with attribution):

* cppreference.com offline HTML book (C and C++), CC BY-SA 3.0 / GFDL.
  https://en.cppreference.com/w/Cppreference:Archives
* The Python documentation HTML archive, PSF License Version 2.
  https://docs.python.org/3/download.html

Java is *not* bundled: Oracle's documentation licence does not allow it.  The
app reads Java documentation from the learner's own JDK instead (JShell).

The pack is one SQLite file: sanitised page HTML (zlib), an FTS5 search index
and a symbol table (``std::vector::push_back``, ``str.split`` ...).

Usage:
    python tools/docs/build_reference.py --download            # fetch pinned archives
    python tools/docs/build_reference.py --cppreference X.zip --python Y.zip
Output: docs-data/reference.sqlite (override with --out).
"""
from __future__ import annotations

import argparse
import html
import io
import json
import posixpath
import re
import sqlite3
import sys
import time
import urllib.request
import zipfile
import zlib
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".tmp" / "docs-cache"
DEFAULT_OUT = ROOT / "docs-data" / "reference.sqlite"
SCHEMA_VERSION = 1

CPPREFERENCE_URL = "https://github.com/PeterFeicht/cppreference-doc/releases/download/v20250209/html-book-20250209.zip"
PYTHON_VERSION = "3.13"
PYTHON_URL = f"https://docs.python.org/{PYTHON_VERSION}/archives/python-{PYTHON_VERSION}-docs-html.zip"

SOURCES = {
    "c": {
        "name": "cppreference.com (C)",
        "license": "CC BY-SA 3.0 and GFDL",
        "license_url": "https://creativecommons.org/licenses/by-sa/3.0/",
        "home": "https://en.cppreference.com/w/c",
        "version": "offline book 2025-02-09",
    },
    "cpp": {
        "name": "cppreference.com (C++)",
        "license": "CC BY-SA 3.0 and GFDL",
        "license_url": "https://creativecommons.org/licenses/by-sa/3.0/",
        "home": "https://en.cppreference.com/w/cpp",
        "version": "offline book 2025-02-09",
    },
    "python": {
        "name": f"Python {PYTHON_VERSION} documentation",
        "license": "PSF License Version 2",
        "license_url": "https://docs.python.org/3/license.html",
        "home": f"https://docs.python.org/{PYTHON_VERSION}/",
        "version": PYTHON_VERSION,
    },
}

# Python sections a learner never needs (C API, changelogs, indexes).
PYTHON_SKIP = re.compile(r"^(c-api|extending|whatsnew|deprecations|distributing|installing|_|genindex|py-modindex|search|contents|download|bugs|about|404)")

# ----------------------------------------------------------------- HTML tree

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
DROP = {"script", "style", "noscript", "form", "input", "button", "iframe", "img", "svg", "select", "textarea", "head", "object", "video", "audio", "map"}
KEEP = {
    "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "dl", "dt", "dd",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "pre", "code", "b", "strong", "i", "em",
    "a", "span", "div", "section", "blockquote", "sub", "sup", "kbd", "small", "var", "samp", "s", "del", "ins",
}
RENAME = {"tt": "code", "big": "span", "center": "div", "font": "span", "u": "span"}
# Classes worth keeping (mapped to short CodeBook names).
CLASS_MAP = {
    "t-mark-rev": "rev",
    "t-mark": "mark",
    "t-example": "example",
    "note": "note",
    "warning": "warning",
    "seealso": "note",
    "admonition-title": "admonition-title",
    "versionadded": "version",
    "versionchanged": "version",
    "deprecated": "warning",
    "versionmodified": "version-label",
    "t-dcl-begin": "decl",
    "t-dsc-begin": "members",
    "sig": "sig",
}
DROP_CLASSES = {
    "t-navbar", "t-example-live-link", "headerlink", "printfooter", "catlinks", "editsection", "mw-editsection",
    "toc", "t-page-template", "noprint", "related", "sphinxsidebar", "footer", "t-plot", "t-inheritance-diagram",
    "copybutton",
}
DROP_IDS = {"siteSub", "contentSub", "jump-to-nav", "toc"}


@dataclass
class Node:
    tag: str
    attrs: dict[str, str] = field(default_factory=dict)
    children: list["Node | str"] = field(default_factory=list)


class TreeBuilder(HTMLParser):
    """Tolerant HTML -> Node tree (unclosed <p>/<li>/<td> are fine)."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.root = Node("#root")
        self.stack = [self.root]

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        node = Node(tag, {key: value or "" for key, value in attrs})
        self.stack[-1].children.append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.stack[-1].children.append(Node(tag, {key: value or "" for key, value in attrs}))

    def handle_endtag(self, tag: str) -> None:
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                return

    def handle_data(self, data: str) -> None:
        self.stack[-1].children.append(data)


def parse(text: str) -> Node:
    builder = TreeBuilder()
    builder.feed(text)
    builder.close()
    return builder.root


def find(node: Node, predicate) -> Node | None:
    todo: list[Node] = [node]
    while todo:
        current = todo.pop(0)
        if predicate(current):
            return current
        todo[0:0] = [child for child in current.children if isinstance(child, Node)]
    return None


def classes(node: Node) -> set[str]:
    return set(node.attrs.get("class", "").split())


def text_of(node: Node | str) -> str:
    if isinstance(node, str):
        return node
    return "".join(text_of(child) for child in node.children)


def squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


# -------------------------------------------------------------- sanitising


@dataclass
class PageContext:
    lang: str
    path: str  # e.g. "cpp/container/vector/push_back" or "builtins/functions"
    resolve_link: object  # (href) -> str | None
    headings: list[str] = field(default_factory=list)
    symbols: list[tuple[str, str]] = field(default_factory=list)  # (symbol, anchor)


def safe_id(value: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.:\-]", "_", value)[:120]


# Wrapper classes that say what a code block is: runnable code, a Python
# prompt session, or program output / plain text (no "Try it" for those).
CODE_WRAPPERS = {
    "source-cpp": "cpp", "source-c": "c", "source-text": "text",
    "highlight-python3": "python", "highlight-python": "python", "highlight-pycon": "pycon",
    "highlight-c": "c", "highlight-cpp": "cpp", "highlight-none": "text", "highlight-text": "text",
    "highlight-default": "python", "highlight-shell": "text", "highlight-sh": "text", "highlight-bash": "text",
    "highlight-console": "text", "highlight-pytb": "text",
}


def render(node: Node | str, ctx: PageContext, code: str = "") -> str:
    if isinstance(node, str):
        return html.escape(node, quote=False)
    tag = RENAME.get(node.tag, node.tag)
    if tag in DROP or tag.startswith("#comment"):
        return ""
    node_classes = classes(node)
    if node_classes & DROP_CLASSES or node.attrs.get("id") in DROP_IDS:
        return ""
    if node.attrs.get("style", "").replace(" ", "").find("display:none") >= 0:
        return ""

    for name in node_classes:
        if name in CODE_WRAPPERS:
            code = CODE_WRAPPERS[name]

    # Code blocks: plain text inside <pre>; data-code says runnable code (c/cpp/python/pycon) or "text".
    if tag == "pre":
        source = text_of(node).strip("\n")
        kind = f' data-code="{code}"' if code else ""
        return f"<pre{kind}>{html.escape(source, quote=False)}</pre>"

    inner = "".join(render(child, ctx, code) for child in node.children)

    # Python API entries: <dt class="sig ..." id="str.split"> (also findable as plain "split").
    if tag == "dt" and "sig" in node_classes and node.attrs.get("id"):
        ident = node.attrs["id"]
        ctx.symbols.append((ident, ident))
        leaf = ident.rsplit(".", 1)[-1]
        if leaf != ident and re.fullmatch(r"[A-Za-z_]\w*", leaf):
            ctx.symbols.append((leaf, ident))

    if tag not in KEEP and tag != "#root":
        return inner  # unwrap unknown tags (keep their text)
    if tag == "#root":
        return inner

    attrs: list[str] = []
    mapped = sorted({CLASS_MAP[name] for name in node_classes if name in CLASS_MAP})
    if any(name.startswith("t-since-") or name.startswith("t-until-") for name in node_classes):
        mapped.append("rev")
    if mapped:
        attrs.append(f'class="{" ".join(sorted(set(mapped)))}"')
    element_id = node.attrs.get("id")
    if tag in {"h1", "h2", "h3", "h4", "h5", "h6", "section", "dt", "span", "div"} and element_id:
        attrs.append(f'id="{safe_id(element_id)}"')
    if tag in {"td", "th"}:
        for name in ("colspan", "rowspan"):
            if node.attrs.get(name, "").isdigit():
                attrs.append(f'{name}="{node.attrs[name]}"')
    if tag in {"h1", "h2", "h3", "h4"}:
        heading = squash(text_of(node))
        if heading:
            ctx.headings.append(heading)
    if tag == "a":
        href = node.attrs.get("href", "")
        target = ctx.resolve_link(href) if href else None
        if not target:
            return inner
        attrs.append(f'href="{html.escape(target, quote=True)}"')
    if tag in {"span", "div", "section"} and not attrs:
        return inner  # bare wrappers carry nothing
    if not inner.strip() and tag not in {"br", "hr", "td", "th"}:
        return ""
    if tag in {"br", "hr"}:
        return f"<{tag}>"
    attr_text = (" " + " ".join(attrs)) if attrs else ""
    return f"<{tag}{attr_text}>{inner}</{tag}>"


def tidy(markup: str) -> str:
    """Collapse layout whitespace, but never inside <pre> (code indentation matters)."""
    parts = re.split(r"(<pre[^>]*>[\s\S]*?</pre>)", markup)
    for index in range(0, len(parts), 2):
        parts[index] = re.sub(r"[ \t]{2,}", " ", re.sub(r"\n\s*\n+", "\n", parts[index]))
    return "".join(parts).strip()


# ------------------------------------------------------------------ sources


class Archive:
    """A zip file or a folder, addressed with posix paths below a root."""

    def __init__(self, location: Path, marker: str, root_file: str) -> None:
        """``marker`` finds the archive's root (``.../en/cpp.html``); ``root_file`` is its name below the root."""
        self.location = location
        self.zip: zipfile.ZipFile | None = zipfile.ZipFile(location) if location.suffix == ".zip" else None
        names = self.zip.namelist() if self.zip else [p.relative_to(location).as_posix() for p in location.rglob("*") if p.is_file()]
        hits = [name for name in names if name.endswith(marker)]
        if not hits:
            raise SystemExit(f"{location}: does not look right (no {marker})")
        self.prefix = hits[0][: -len(root_file)]
        self.names = [name[len(self.prefix):] for name in names if name.startswith(self.prefix)]

    def read(self, name: str) -> str:
        full = self.prefix + name
        data = self.zip.read(full) if self.zip else (self.location / full).read_bytes()
        # Windows line ends would leave "\r" in every code example.
        return data.decode("utf-8", errors="replace").replace("\r\n", "\n")


def cppreference_pages(archive: Archive):
    # Paths below reference/en/: "cpp/container/vector/push_back.html"
    for name in archive.names:
        if not name.endswith(".html"):
            continue
        if not (name.startswith("c/") or name.startswith("cpp/") or name in {"c.html", "cpp.html"}):
            continue
        if name.startswith("cpp/experimental/"):
            continue  # Technical Specifications that never became standard C++
        yield name


def build_cpp(archive: Archive, db: sqlite3.Connection) -> dict[str, int]:
    counts = {"c": 0, "cpp": 0}
    known = set(archive.names)

    for name in cppreference_pages(archive):
        path = name[:-5]
        lang = "c" if path == "c" or path.startswith("c/") else "cpp"
        page_dir = posixpath.dirname(name)

        def resolve(href: str, page_dir: str = page_dir) -> str | None:
            if href.startswith(("http://", "https://")):
                return href
            if href.startswith("#"):
                return href
            if href.startswith(("mailto:", "javascript:")):
                return None
            target, _, fragment = href.partition("#")
            if not target:
                return None
            joined = posixpath.normpath(posixpath.join(page_dir, target))
            if joined not in known or not joined.endswith(".html"):
                return None
            if joined.startswith("cpp/experimental/"):
                return f"https://en.cppreference.com/w/{joined[:-5]}"
            target_lang = "c" if joined == "c.html" or joined.startswith("c/") else "cpp"
            return f"doc:{target_lang}/{joined[:-5]}" + (f"#{fragment}" if fragment else "")

        tree = parse(archive.read(name))
        heading = find(tree, lambda n: n.attrs.get("id") == "firstHeading")
        content = find(tree, lambda n: n.attrs.get("id") == "mw-content-text")
        if content is None:
            continue
        title = squash(text_of(heading)) if heading else path
        ctx = PageContext(lang, path, resolve)
        body = tidy(render(content, ctx))
        if len(body) < 40:
            continue
        symbols = cpp_symbols(title, path)
        url = f"https://en.cppreference.com/w/{path}"
        store(db, lang, path, title, body, ctx, symbols, url)
        counts[lang] += 1
    return counts


def split_outside_brackets(text: str) -> list[str]:
    """Split "std::map<K,V>::at, std::map<K,V>::operator[]" at top-level commas only."""
    parts, depth, current = [], 0, ""
    for ch in text:
        if ch in "<(":
            depth += 1
        elif ch in ">)" and depth:
            depth -= 1
        if ch == "," and depth == 0:
            parts.append(current.strip())
            current = ""
        else:
            current += ch
    parts.append(current.strip())
    return [part for part in parts if part]


def cpp_symbols(title: str, path: str) -> list[tuple[str, str]]:
    found: list[tuple[str, str]] = []
    for part in split_outside_brackets(title):
        clean = re.sub(r"<[^<>]*(<[^<>]*>[^<>]*)*>", "", part)  # drop template args
        clean = re.sub(r"\(.*?\)", "", clean).strip()
        if clean and re.fullmatch(r"[A-Za-z_~][\w:~]*(?:operator\S*)?", clean):
            found.append((clean, ""))
            tail = clean.split("::")[-1]
            if tail != clean:
                found.append((tail, ""))
    leaf = path.rsplit("/", 1)[-1]
    if re.fullmatch(r"[A-Za-z_]\w*", leaf):
        found.append((leaf, ""))
    return found


def build_python(archive: Archive, db: sqlite3.Connection) -> int:
    known = set(archive.names)
    redirects: dict[str, str] = {}
    if "_rediraffe_redirected.json" in known:
        for old, new in json.loads(archive.read("_rediraffe_redirected.json")).items():
            redirects[old.replace(".rst", ".html")] = new.replace(".rst", ".html")
    count = 0
    for name in archive.names:
        if not name.endswith(".html") or PYTHON_SKIP.match(name) or name in redirects:
            continue
        path = name[:-5]
        page_dir = posixpath.dirname(name)

        def resolve(href: str, page_dir: str = page_dir) -> str | None:
            if href.startswith(("http://", "https://")):
                return href
            if href.startswith("#"):
                return href
            if href.startswith(("mailto:", "javascript:")):
                return None
            target, _, fragment = href.partition("#")
            if not target:
                return None
            joined = posixpath.normpath(posixpath.join(page_dir, target))
            joined = redirects.get(joined, joined)
            if joined not in known or not joined.endswith(".html") or PYTHON_SKIP.match(joined):
                if joined.endswith(".html"):
                    return f"https://docs.python.org/{PYTHON_VERSION}/{joined}" + (f"#{fragment}" if fragment else "")
                return None
            return f"doc:python/{joined[:-5]}" + (f"#{fragment}" if fragment else "")

        tree = parse(archive.read(name))
        content = find(tree, lambda n: n.tag == "div" and n.attrs.get("role") == "main")
        if content is None:
            continue
        title_node = find(content, lambda n: n.tag == "h1")
        title = squash(text_of(title_node)).rstrip("¶").strip() if title_node else path
        ctx = PageContext("python", path, resolve)
        body = tidy(render(content, ctx))
        if len(body) < 40:
            continue
        url = f"https://docs.python.org/{PYTHON_VERSION}/{name}"
        store(db, "python", path, title, body, ctx, [], url)
        count += 1
    # Old page names (library/functions -> builtins/functions), so links from elsewhere still open.
    moved = {old[:-5]: new[:-5] for old, new in redirects.items() if old.endswith(".html") and new.endswith(".html")}
    db.execute("INSERT INTO meta VALUES ('python_redirects', ?)", (json.dumps(moved, sort_keys=True),))
    return count


# ------------------------------------------------------------------ storage


def create(out: Path) -> sqlite3.Connection:
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".building")
    if tmp.exists():
        tmp.unlink()
    db = sqlite3.connect(tmp)
    db.executescript(
        """
        PRAGMA journal_mode = OFF;
        PRAGMA synchronous = OFF;
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE sources (lang TEXT PRIMARY KEY, name TEXT, license TEXT, license_url TEXT, home TEXT, version TEXT, pages INTEGER);
        CREATE TABLE pages (id INTEGER PRIMARY KEY, lang TEXT NOT NULL, path TEXT NOT NULL, title TEXT NOT NULL,
                            url TEXT NOT NULL, html BLOB NOT NULL, UNIQUE (lang, path));
        CREATE TABLE symbols (lang TEXT NOT NULL, symbol TEXT NOT NULL COLLATE NOCASE, page_id INTEGER NOT NULL, anchor TEXT NOT NULL);
        -- Contentless index (the text already lives, compressed, in pages.html): rowid = pages.id.
        CREATE VIRTUAL TABLE search USING fts5(title, symbols, headings, body, content = '',
                                               tokenize = "unicode61 tokenchars '_'");
        """
    )
    return db


def store(db: sqlite3.Connection, lang: str, path: str, title: str, body: str, ctx: PageContext, symbols, url: str) -> None:
    cursor = db.execute(
        "INSERT INTO pages (lang, path, title, url, html) VALUES (?, ?, ?, ?, ?)",
        (lang, path, title, url, zlib.compress(body.encode("utf-8"), 9)),
    )
    page_id = cursor.lastrowid
    all_symbols = list(dict.fromkeys([*symbols, *ctx.symbols]))
    db.executemany(
        "INSERT INTO symbols (lang, symbol, page_id, anchor) VALUES (?, ?, ?, ?)",
        [(lang, symbol, page_id, anchor) for symbol, anchor in all_symbols],
    )
    plain = squash(html.unescape(re.sub(r"<[^>]+>", " ", body)))
    # "std::basic_string::length" is also found by "basic string length".
    symbol_text = " ".join(f"{symbol} {re.sub(r'[:._]+', ' ', symbol)}" for symbol, _ in all_symbols)
    db.execute(
        "INSERT INTO search (rowid, title, symbols, headings, body) VALUES (?, ?, ?, ?, ?)",
        (page_id, title, symbol_text, " | ".join(ctx.headings[:40]), plain[:12000]),
    )


def finish(db: sqlite3.Connection, out: Path, counts: dict[str, int]) -> None:
    for lang, pages in counts.items():
        source = SOURCES[lang]
        db.execute(
            "INSERT INTO sources VALUES (?, ?, ?, ?, ?, ?, ?)",
            (lang, source["name"], source["license"], source["license_url"], source["home"], source["version"], pages),
        )
    db.execute("CREATE INDEX symbols_lookup ON symbols (lang, symbol)")
    db.executemany(
        "INSERT INTO meta VALUES (?, ?)",
        [("schema", str(SCHEMA_VERSION)), ("built", time.strftime("%Y-%m-%d")), ("generator", "tools/docs/build_reference.py")],
    )
    db.execute("INSERT INTO search(search) VALUES ('optimize')")
    db.commit()
    db.execute("VACUUM")
    db.close()
    tmp = out.with_suffix(".building")
    if out.exists():
        out.unlink()
    tmp.rename(out)


def download(url: str, target: Path) -> Path:
    if target.exists() and target.stat().st_size > 0:
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    print(f"downloading {url}")
    request = urllib.request.Request(url, headers={"User-Agent": "codebook-docs-builder"})
    with urllib.request.urlopen(request, timeout=300) as response, open(target.with_suffix(".part"), "wb") as handle:
        while chunk := response.read(1 << 20):
            handle.write(chunk)
    target.with_suffix(".part").rename(target)
    return target


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--cppreference", type=Path, help="html-book zip or unpacked folder")
    parser.add_argument("--python", type=Path, help="python-X.Y-docs-html zip or unpacked folder")
    parser.add_argument("--download", action="store_true", help="download the pinned archives into .tmp/docs-cache")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--if-missing", action="store_true", help="do nothing when the output already exists")
    args = parser.parse_args()
    if args.if_missing and args.out.exists():
        print(f"{args.out} already exists; skipping (delete it to rebuild)")
        return 0

    cpp_source = args.cppreference
    py_source = args.python
    if args.download:
        cpp_source = cpp_source or download(CPPREFERENCE_URL, CACHE / Path(CPPREFERENCE_URL).name)
        py_source = py_source or download(PYTHON_URL, CACHE / Path(PYTHON_URL).name)
    if not cpp_source and not py_source:
        parser.error("give --download, or --cppreference / --python")

    started = time.perf_counter()
    db = create(args.out)
    counts: dict[str, int] = {}
    if cpp_source:
        counts.update(build_cpp(Archive(cpp_source, "en/cpp.html", "cpp.html"), db))
        print(f"cppreference: {counts['c']} C pages, {counts['cpp']} C++ pages")
    if py_source:
        counts["python"] = build_python(Archive(py_source, "tutorial/index.html", "tutorial/index.html"), db)
        print(f"python: {counts['python']} pages")
    finish(db, args.out, counts)
    size = args.out.stat().st_size / (1 << 20)
    print(f"wrote {args.out} ({size:.1f} MB) in {time.perf_counter() - started:.0f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
