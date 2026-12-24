"""Run every Learn lesson on the real kernels.

Checks, for each language: every example runs, every challenge solution passes
all of its tests, and every starter compiles and runs. Structure (all four
languages present, hints, mustUse vs. starter/solution) is covered by
frontend/tests/learn.test.ts.

Usage:  npm run learn:verify                    (everything)
        npm run learn:verify -- java            (only some languages)
        npm run learn:verify -- recursion c     (only some topics, by id)
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

LANGS = ["c", "cpp", "java", "python"]


def norm(text: str) -> str:
    lines = text.replace("\r\n", "\n").strip("\n").split("\n")
    return "\n".join(line.rstrip() for line in lines).strip()


def doc_target(url: str) -> tuple[str, str, str | None] | None:
    """Python twin of docTargetFromUrl (frontend/src/learn/docLinks.ts)."""
    parsed = urlparse(url)
    host = parsed.hostname or ""
    anchor = unquote(parsed.fragment) or None
    if host.endswith("cppreference.com"):
        match = re.fullmatch(r"/w/((c|cpp)(?:/.*)?)", re.sub(r"\.html$", "", parsed.path))
        return (match.group(2), match.group(1), anchor) if match else None
    if host == "docs.python.org":
        match = re.fullmatch(r"/(?:\d+(?:\.\d+)?/)?(.+?)(?:\.html)?", parsed.path)
        return ("python", match.group(1), anchor) if match and not match.group(1).endswith("/") else None
    if host == "docs.oracle.com":
        match = re.search(r"/api/[\w.]+/(?:[a-z]\w*/)+([A-Z]\w*)\.html$", parsed.path)
        return ("java", match.group(1), None) if match else None
    return None


def check_links(client, topics: list[dict], only: list[str]) -> tuple[int, int]:
    """Every in-app doc link must open a page (and its #anchor) in the offline docs."""
    status = client.get("/api/docs/status").json()
    if not status.get("available"):
        print("skip doc links: the offline docs pack is not built (npm run docs:build)")
        return 0, 0
    checked = failures = 0
    for topic in topics:
        for lang in only:
            for link in topic.get("links", {}).get(lang, []):
                target = doc_target(link["url"])
                if target is None:
                    continue  # opens in the browser
                kind, path, anchor = target
                checked += 1
                if kind == "java":
                    if not status.get("java"):
                        checked -= 1
                        continue
                    found = client.get("/api/docs/java", params={"q": path}).json()
                    if not found.get("items") and path not in found.get("classes", []):
                        failures += 1
                        print(f"FAIL {topic['id']} link [{lang}] {link['url']}: {path} not found in the JDK")
                    continue
                response = client.get("/api/docs/page", params={"lang": kind, "path": path})
                if response.status_code != 200:
                    failures += 1
                    print(f"FAIL {topic['id']} link [{lang}] {link['url']}: no page {kind}/{path}")
                elif anchor and f'id="{anchor}"' not in response.json()["html"]:
                    failures += 1
                    print(f"FAIL {topic['id']} link [{lang}] {link['url']}: page has no #{anchor}")
    return checked, failures


def main() -> int:
    content = Path(sys.argv[1])
    args = sys.argv[2:]
    only = [arg for arg in args if arg in LANGS] or LANGS
    wanted = {arg for arg in args if arg not in LANGS}
    topics = json.loads(content.read_text(encoding="utf-8"))
    if wanted:
        topics = [topic for topic in topics if topic["id"] in wanted]
    client = TestClient(app)

    def run(lang: str, code: str, stdin: str = "") -> dict:
        response = client.post(
            "/api/execute",
            json={
                "notebookId": f"learn-verify-{lang}",
                "cellId": "verify",
                "code": code,
                "stdin": stdin,
                "language": lang,
                "cells": [{"id": "verify", "type": "code", "source": code}],
            },
        )
        response.raise_for_status()
        return response.json()

    def error_of(result: dict) -> str:
        return (result.get("stderr") or result.get("message") or "")[:500]

    failures = 0
    checked = 0
    warnings = 0

    def warn_if_noisy(label: str, lang: str, result: dict) -> None:
        # A lesson that runs but prints compiler warnings looks broken to a beginner.
        nonlocal warnings
        noise = (result.get("stderr") or "").strip()
        if result["status"] == "success" and noise:
            warnings += 1
            print(f"WARN {label} [{lang}] wrote to stderr\n     {noise[:300]}")
    for topic in topics:
        for section in topic["sections"]:
            for lang in only:
                if section["kind"] == "code":
                    checked += 1
                    result = run(lang, section["code"][lang], section.get("stdin", ""))
                    warn_if_noisy(f"{topic['id']} example {section['title']!r}", lang, result)
                    if result["status"] != "success":
                        failures += 1
                        print(f"FAIL {topic['id']} example {section['title']!r} [{lang}]\n     {error_of(result)}")
                elif section["kind"] == "challenge":
                    for test in section["tests"]:
                        checked += 1
                        result = run(lang, section["solution"][lang], test.get("stdin", ""))
                        warn_if_noisy(f"{section['id']} solution", lang, result)
                        if result["status"] != "success" or norm(result["stdout"]) != norm(test["expected"]):
                            failures += 1
                            print(
                                f"FAIL {section['id']} solution [{lang}] stdin={test.get('stdin')!r}\n"
                                f"     expected {norm(test['expected'])!r}, got {norm(result['stdout'])!r} {error_of(result)}"
                            )
                    checked += 1
                    result = run(lang, section["starter"][lang], section["tests"][0].get("stdin", ""))
                    if result["status"] != "success":
                        failures += 1
                        print(f"FAIL {section['id']} starter does not run [{lang}]\n     {error_of(result)}")
        print(f"ok   {topic['id']}")

    link_checks, link_failures = check_links(client, topics, only)
    checked += link_checks
    failures += link_failures

    for lang in only:
        if lang in ("python", "java"):
            client.post(f"/api/kernel/stop?language={lang}&notebookId=learn-verify-{lang}")
    print(
        f"\n{checked - failures}/{checked} checks passed"
        + (f", {failures} FAILED" if failures else "")
        + (f", {warnings} with stderr output" if warnings else "")
    )
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
