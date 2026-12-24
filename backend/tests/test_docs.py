"""Offline docs: the pack builder, search, pages, the API, and Java's Javadoc helpers."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.docs.javadoc import java_inputs, render_javadoc
from app.docs.reference import ReferenceDocs, qualified_candidates, query_terms

REPO = Path(__file__).resolve().parents[2]


def _builder():
    spec = importlib.util.spec_from_file_location("build_reference", REPO / "tools" / "docs" / "build_reference.py")
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[spec.name] = module  # dataclasses look their module up while the file runs
    spec.loader.exec_module(module)
    return module


def _cpp_page(title: str, body: str) -> str:
    return (
        "<html><head><title>x</title><script>stealCookies()</script></head><body>"
        '<div class="t-navbar">nav junk</div>'
        f'<h1 id="firstHeading">{title}</h1><div id="mw-content-text">{body}</div>'
        '<div class="printfooter">footer junk</div></body></html>'
    )


def _python_page(title: str, body: str) -> str:
    return (
        '<html><body><div class="sphinxsidebar">sidebar</div><div role="main"><section>'
        f'<h1>{title}<a class="headerlink" href="#">¶</a></h1>{body}</section></div></body></html>'
    )


@pytest.fixture(scope="module")
def pack(tmp_path_factory) -> Path:
    """A tiny docs pack built by the real builder from synthetic cppreference and Python archives."""
    root = tmp_path_factory.mktemp("docs")
    cpp = root / "html-book" / "reference" / "en"
    files = {
        "cpp.html": _cpp_page("C++ reference", "<p>Welcome to the C++ reference, start here.</p>"),
        "cpp/container/vector.html": _cpp_page(
            "std::vector",
            '<p>A sequence container that encapsulates dynamic size arrays. See <a href="vector/push_back.html">push_back</a>'
            ' and <a href="https://isocpp.org/">the standard</a> and <a href="javascript:alert(1)">evil</a>.</p>'
            '<p onclick="alert(1)" style="color:red">Elements are stored contiguously.</p>'
            '<div class="t-example"><div class="cpp source-cpp"><pre class="de1">int main()\n{\n    std::vector&lt;int&gt; v;\n    return 0;\n}</pre></div></div>',
        ),
        "cpp/container/vector/push_back.html": _cpp_page(
            "std::vector<T,Allocator>::push_back",
            "<p>Appends the given element value to the end of the container, growing it when needed.</p>",
        ),
        "cpp/experimental/thing.html": _cpp_page("std::experimental::thing", "<p>A technical specification page that never shipped.</p>"),
        "c/io/fprintf.html": _cpp_page(
            "printf, fprintf, sprintf, snprintf",
            '<p>Loads the data from the given locations, converts them to character string equivalents and writes the results.</p>'
            '<div class="c source-c"><pre>printf("%d\\n", 42);</pre></div>',
        ),
    }
    for name, text in files.items():
        target = cpp / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")

    py = root / "python-3.13-docs-html"
    py_files = {
        "tutorial/index.html": _python_page("The Python Tutorial", "<p>Python is an easy to learn, powerful programming language.</p>"),
        "builtins/functions.html": _python_page(
            "Built-in Functions",
            '<p>The Python interpreter has a number of functions and types built into it that are always available.</p>'
            '<dl class="py function"><dt class="sig sig-object py" id="len"><span class="sig-name descname">len</span>(s)</dt>'
            "<dd><p>Return the length (the number of items) of an object.</p></dd></dl>"
            '<div class="highlight-python3 notranslate"><div class="highlight"><pre>for i in range(3):\n    print(len("ab" * i))</pre></div></div>',
        ),
        "library/functions.html": "<html><head><meta http-equiv=refresh content='0; url=../builtins/functions.html'></head></html>",
        "license.html": _python_page("History and License", "<p>Python is distributed under the PSF License Agreement, see below.</p>"),
        "whatsnew/3.13.html": _python_page("What's New In Python 3.13", "<p>This article explains the new features in Python 3.13.</p>"),
    }
    for name, text in py_files.items():
        target = py / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
    (py / "_rediraffe_redirected.json").write_text(json.dumps({"library/functions.rst": "builtins/functions.rst"}), encoding="utf-8")

    builder = _builder()
    out = root / "reference.sqlite"
    db = builder.create(out)
    counts = dict(builder.build_cpp(builder.Archive(root / "html-book", "en/cpp.html", "cpp.html"), db))
    counts["python"] = builder.build_python(builder.Archive(py, "tutorial/index.html", "tutorial/index.html"), db)
    builder.finish(db, out, counts)
    return out


@pytest.fixture(scope="module")
def docs(pack: Path) -> ReferenceDocs:
    return ReferenceDocs(pack)


# --------------------------------------------------------------------- builder


def test_pack_has_every_source_with_counts(docs: ReferenceDocs):
    sources = docs.sources()
    assert docs.available
    assert set(sources) == {"c", "cpp", "python"}
    assert sources["cpp"].pages == 3  # cpp.html, vector, push_back (experimental skipped)
    assert sources["c"].pages == 1
    assert sources["python"].pages == 3  # tutorial, functions, license (redirect stub and whatsnew skipped)
    assert "CC" in sources["cpp"].license and "PSF" in sources["python"].license


def test_pages_are_sanitised(docs: ReferenceDocs):
    page = docs.page("cpp", "cpp/container/vector")
    assert page is not None and page.title == "std::vector"
    markup = page.html
    for bad in ("<script", "stealCookies", "onclick", "style=", "javascript:", "nav junk", "footer junk"):
        assert bad not in markup
    assert 'href="doc:cpp/cpp/container/vector/push_back"' in markup
    assert 'href="https://isocpp.org/"' in markup
    assert ">evil<" not in markup or "<a" not in markup.split(">evil<")[0][-40:]
    # Code keeps its indentation and says what language it is (for "Try it").
    assert '<pre data-code="cpp">int main()\n{\n    std::vector&lt;int&gt; v;' in markup
    assert page.url == "https://en.cppreference.com/w/cpp/container/vector"


def test_skipped_and_missing_pages(docs: ReferenceDocs):
    assert docs.page("cpp", "cpp/experimental/thing") is None
    assert docs.page("python", "whatsnew/3.13") is None
    assert docs.page("python", "nope") is None
    assert docs.page("rust", "anything") is None
    assert docs.page("python", "license") is not None


def test_python_redirects_open_the_new_page(docs: ReferenceDocs):
    page = docs.page("python", "library/functions")
    assert page is not None and page.path == "builtins/functions"
    assert docs.page("python", "/library/functions.html").path == "builtins/functions"
    assert '<pre data-code="python">for i in range(3):\n    print(' in page.html


# ---------------------------------------------------------------------- search


def test_search_finds_symbols_first(docs: ReferenceDocs):
    hits = docs.search("cpp", "vector")
    assert hits and hits[0].path == "cpp/container/vector"
    assert hits[0].url.startswith("https://en.cppreference.com/")

    member = docs.search("cpp", "vector push_back")
    assert member[0].path == "cpp/container/vector/push_back"

    printf = docs.search("c", "printf")
    assert printf[0].path == "c/io/fprintf"
    assert "converts" in printf[0].snippet or "printf" in printf[0].snippet.lower()


def test_search_python_member_with_anchor(docs: ReferenceDocs):
    hits = docs.search("python", "len")
    assert hits[0].path == "builtins/functions"
    assert hits[0].anchor == "len"


def test_search_edge_cases(docs: ReferenceDocs):
    assert docs.search("cpp", "") == []
    assert docs.search("cpp", "   ?? ") == []
    assert docs.search("java", "vector") == []
    assert docs.search("cpp", 'vector" OR *') is not None  # FTS syntax in the query is not an error


def test_missing_pack_is_reported_not_raised(tmp_path: Path):
    missing = ReferenceDocs(tmp_path / "nope.sqlite")
    assert not missing.available
    assert missing.error
    assert missing.search("cpp", "vector") == []
    assert missing.page("cpp", "cpp/container/vector") is None


def test_query_helpers():
    assert "for" in query_terms("how does a for loop work")  # language keywords are kept
    terms = query_terms("vector push_back")
    assert "std::vector::push_back" in qualified_candidates("cpp", terms)


# ------------------------------------------------------------------------- API


def test_docs_api(pack: Path, monkeypatch):
    monkeypatch.setenv("CODEBOOK_REFERENCE_DB", str(pack))
    from app.main import app

    client = TestClient(app)
    status = client.get("/api/docs/status").json()
    assert status["available"] is True
    assert {source["lang"] for source in status["sources"]} == {"c", "cpp", "python"}

    hits = client.get("/api/docs/search", params={"lang": "cpp", "q": "vector"}).json()["hits"]
    assert hits[0]["path"] == "cpp/container/vector"

    page = client.get("/api/docs/page", params={"lang": "python", "path": "library/functions"}).json()
    assert page["path"] == "builtins/functions" and page["source"]["license"]

    assert client.get("/api/docs/page", params={"lang": "cpp", "path": "nope"}).status_code == 404


# ------------------------------------------------------------------------ Java


def test_java_inputs():
    assert "((String) null).substring(" in java_inputs("substring")
    assert java_inputs("String")[-1] == "String"
    assert "Math.max(" in java_inputs("Math max")
    assert "System.out.println(" in java_inputs("System.out.println")
    inputs = java_inputs("ArrayList add")
    assert "((ArrayList) null).add(" in inputs
    assert java_inputs("what is the") == []


def test_render_javadoc():
    raw = (
        "Returns a string that is a substring of this string. Uses {@code beginIndex}.\n"
        "<script>alert(1)</script>\n"
        "@param beginIndex the beginning index, inclusive.\n"
        "@return the specified substring.\n"
        "@throws IndexOutOfBoundsException if {@code beginIndex} is negative\n"
        "@implNote internal detail"
    )
    markup = render_javadoc(raw)
    assert "<code>beginIndex</code>" in markup
    assert "<h5>Parameters</h5>" in markup and "<h5>Returns</h5>" in markup and "<h5>Throws</h5>" in markup
    assert "IndexOutOfBoundsException" in markup
    assert "<script" not in markup and "internal detail" not in markup
    assert render_javadoc("   ") == ""


def test_render_javadoc_snippets():
    raw = (
        "For example:\n"
        "{@snippet :\n"
        "    var con = System.console();\n"
        "    if (con != null) {\n"
        "        // @link substring=\"reader()\" target=\"java.io.Console#reader()\" :\n"
        "        Scanner sc = new Scanner(con.reader()); // @highlight substring=\"sc\"\n"
        "    }\n"
        "}\n"
        "{@snippet lang=java :\nint i = 0;\n}"
    )
    markup = render_javadoc(raw)
    assert "<pre>var con = System.console();\nif (con != null) {\n    Scanner sc = new Scanner(con.reader());\n}</pre>" in markup.replace("&quot;", '"')
    assert "@link" not in markup and "@highlight" not in markup and "<pre>:" not in markup
    assert "<pre>int i = 0;</pre>" in markup
