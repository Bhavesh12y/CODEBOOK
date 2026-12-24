"""Offline error explainer, AI error kinds and AI action responses."""
from __future__ import annotations

import asyncio
import json
from urllib import error

import pytest
from fastapi.testclient import TestClient

from app.ai import service as ai
from app.ai.explainer import explain_error
from app.models.ai import ExplainErrorRequest
from app.models.execution import ExecutionDiagnostic as D


def _hint(language, source, *, stderr="", diagnostics=(), exit_code=None, others=()):
    hints = explain_error(
        ExplainErrorRequest(
            language=language,
            cellId="c",
            source=source,
            stderr=stderr,
            diagnostics=list(diagnostics),
            exitCode=exit_code,
            otherSources=list(others),
        )
    )
    assert hints, f"no hint for {source!r}"
    return hints[0]


def _diag(message, line=1, column=None, severity="error"):
    return D(cellId="c", line=line, column=column, severity=severity, message=message)


# ------------------------------------------------------------- explainer: C/C++
def test_cpp_missing_semicolon_fix_goes_on_previous_line():
    hint = _hint("cpp", "int x = 5\ncout << x;", diagnostics=[_diag("expected ',' or ';' before 'cout'", 2, 1)])
    assert hint.id == "missing-semicolon"
    assert hint.fix.source == "int x = 5;\ncout << x;"


def test_cpp_missing_semicolon_inside_line():
    hint = _hint("cpp", "int x = 5 int y = 2;", diagnostics=[_diag("expected ',' or ';' before 'int'", 1, 11)])
    assert hint.fix.source == "int x = 5; int y = 2;"


def test_cpp_missing_include_added_after_existing_includes():
    source = "#include <cmath>\nvector<int> v = {1, 2};"
    hint = _hint("cpp", source, diagnostics=[_diag("'vector' does not name a type", 2, 1)])
    assert hint.id == "missing-include"
    assert hint.fix.source == "#include <cmath>\n#include <vector>\nvector<int> v = {1, 2};"


def test_cpp_include_in_earlier_cell_is_not_suggested_again():
    hint = _hint(
        "cpp",
        "vector<int> v;",
        diagnostics=[_diag("'vector' does not name a type")],
        others=["#include <vector>"],
    )
    assert hint.id != "missing-include"


def test_cpp_typo_uses_names_from_other_cells():
    hint = _hint("cpp", "cout << totl;", diagnostics=[_diag("'totl' was not declared in this scope", 1, 9)], others=["int total = 3;"])
    assert hint.id == "undeclared-typo"
    assert hint.fix.source == "cout << total;"


def test_cpp_unknown_name_mentions_running_other_cells():
    hint = _hint("cpp", "cout << zzqqx;", diagnostics=[_diag("'zzqqx' was not declared in this scope")])
    assert hint.id == "undeclared"
    assert "run that cell first" in hint.detail


@pytest.mark.parametrize(
    "exit_code, expected",
    [(3221225477, "segfault"), (139, "segfault"), (3221225725, "stack-overflow"), (3221225620, "divide-by-zero")],
)
def test_runtime_crash_codes_are_named(exit_code, expected):
    hint = _hint("cpp", "x", stderr=f"Runtime Error (exit code {exit_code})")
    assert hint.id == expected


def test_crash_explained_from_exit_code_alone():
    assert _hint("cpp", "x", exit_code=-1073741819).id == "segfault"


def test_vector_at_out_of_range():
    stderr = "Unhandled C++ exception: vector::_M_range_check: __n (which is 5) >= this->size() (which is 2)\n"
    assert _hint("cpp", "x", stderr=stderr, exit_code=101).id == "out-of-range"


def test_c_printf_specifier_fix():
    hint = _hint(
        "c",
        'printf("%d\\n", 3.5);',
        diagnostics=[_diag("format '%d' expects argument of type 'int', but argument 2 has type 'double'", 1, 10, "warning")],
    )
    assert hint.fix.source == 'printf("%f\\n", 3.5);'


def test_c_math_link_error_offers_build_flag():
    hint = _hint("c", "double r = sqrt(2.0);", diagnostics=[D(severity="error", message="undefined reference to `sqrt'")])
    assert (hint.fix.action, hint.fix.value) == ("link-flags", "-lm")


def test_missing_closing_brace_is_appended():
    hint = _hint("cpp", "void f() {\n  int x = 1;", diagnostics=[_diag("expected '}' at end of input", 2)])
    assert hint.fix.source == "void f() {\n  int x = 1;\n}"


def test_smart_quotes_are_replaced():
    hint = _hint("cpp", "cout << “hi”;", diagnostics=[_diag("stray '\\342' in program")])
    assert hint.fix.source == 'cout << "hi";'


def test_timeout_hint():
    assert _hint("python", "while True: pass", stderr="Execution timed out after 10s.").id == "timeout"


# ---------------------------------------------------------------- explainer: Java
def test_java_semicolon_and_capitalisation():
    hint = _hint("java", "int x = 5\nSystem.out.println(x);", diagnostics=[_diag("';' expected")])
    assert hint.fix.source == "int x = 5;\nSystem.out.println(x);"
    hint = _hint("java", 'string s = "a";', diagnostics=[_diag("cannot find symbol\n  symbol:   class string")])
    assert hint.fix.source == 'String s = "a";'


def test_java_import_for_non_default_package():
    hint = _hint("java", "AtomicInteger a = new AtomicInteger();", diagnostics=[_diag("cannot find symbol\n  symbol:   class AtomicInteger")])
    assert hint.fix.source.startswith("import java.util.concurrent.atomic.AtomicInteger;\n")


def test_java_runtime_exception_with_numbers():
    message = "java.lang.ArrayIndexOutOfBoundsException: Index 5 out of bounds for length 3"
    hint = _hint("java", "a[5] = 1;", diagnostics=[_diag(message)])
    assert hint.id == "array-index"
    assert "`5`" in hint.title and "`3`" in hint.title


def test_java_checked_exception_detail_formats():
    hint = _hint("java", "x", diagnostics=[_diag("unreported exception java.io.IOException; must be caught or declared to be thrown")])
    assert "catch (java.io.IOException e)" in hint.detail


# -------------------------------------------------------------- explainer: Python
def test_python_did_you_mean_from_message():
    hint = _hint("python", "x = 1\nprint(totl)", diagnostics=[_diag("NameError: name 'totl' is not defined. Did you mean: 'total'?", 2)])
    assert hint.fix.source == "x = 1\nprint(total)"


@pytest.mark.parametrize(
    "name, statement",
    [("np", "import numpy as np"), ("math", "import math"), ("Counter", "from collections import Counter")],
)
def test_python_missing_imports(name, statement):
    hint = _hint("python", f"print({name})", diagnostics=[_diag(f"NameError: name '{name}' is not defined")])
    assert hint.fix.source == f"{statement}\nprint({name})"


def test_python_import_goes_below_existing_imports():
    source = "import os\nprint(np.zeros(2))"
    hint = _hint("python", source, diagnostics=[_diag("NameError: name 'np' is not defined", 2)])
    assert hint.fix.source == "import os\nimport numpy as np\nprint(np.zeros(2))"


def test_python_missing_module_offers_pip_with_package_name():
    hint = _hint("python", "import cv2", diagnostics=[_diag("ModuleNotFoundError: No module named 'cv2'")])
    assert (hint.fix.action, hint.fix.value) == ("pip-install", "opencv-python")
    hint = _hint("python", "import nump", diagnostics=[_diag("ModuleNotFoundError: No module named 'nump'")])
    assert hint.fix.source == "import numpy"


@pytest.mark.parametrize(
    "source, message, line, fixed",
    [
        ("if True\n    pass", "SyntaxError: expected ':' (<cell-c>, line 1)", 1, "if True:\n    pass"),
        ("print 'hi'", "SyntaxError: Missing parentheses in call to 'print'. Did you mean print(...)?", 1, "print('hi')"),
        ("def f():\nreturn 1", "IndentationError: expected an indented block after function definition on line 1", 2, "def f():\n    return 1"),
        ("x = 3\nif x = 3:\n    pass", "SyntaxError: invalid syntax. Maybe you meant '==' or ':=' instead of '='?", 2, "x = 3\nif x == 3:\n    pass"),
    ],
)
def test_python_syntax_fixes(source, message, line, fixed):
    assert _hint("python", source, diagnostics=[_diag(message, line)]).fix.source == fixed


def test_python_runtime_hints():
    assert _hint("python", "sum = 0\nsum([1])", diagnostics=[_diag("TypeError: 'int' object is not callable", 2)]).id == "shadowed-builtin"
    assert _hint("python", "d['k']", diagnostics=[_diag("KeyError: 'k'")]).id == "key-error"


def test_no_hint_for_unknown_messages():
    assert explain_error(ExplainErrorRequest(language="python", source="x", stderr="something odd happened")) == []


def test_broken_rule_never_raises(monkeypatch):
    from app.ai import explainer

    def boom(*args):
        raise ValueError("bug")

    monkeypatch.setitem(explainer.RULES, "python", [boom, *explainer.RULES["python"]])
    assert explain_error(ExplainErrorRequest(language="python", source="x", stderr="ZeroDivisionError: division by zero"))


# ------------------------------------------------------------------- AI service
def test_extract_code_prefers_the_cell_language():
    text = "Run this:\n```bash\npip install x\n```\nThen:\n```python\nprint(1)\n```"
    assert ai.extract_code(text, "python") == "print(1)"
    assert ai.extract_code("```\nint x;\n```", "cpp") == "int x;"
    assert ai.extract_code("No code here.", "cpp") is None


@pytest.mark.parametrize(
    "exc, kind",
    [
        (ai._HttpDetail(401, '{"error": {"message": "Invalid API Key"}}'), "auth"),
        (ai._HttpDetail(400, '{"error": {"message": "API key not valid. Please pass a valid API key."}}'), "auth"),
        (ai._HttpDetail(429, '{"error": {"details": [{"retryDelay": "23s"}]}}'), "rate_limit"),
        (error.URLError("getaddrinfo failed"), "network"),
        (TimeoutError(), "network"),
        (ai._HttpDetail(500, "oops"), "other"),
    ],
)
def test_provider_errors_have_kinds(exc, kind):
    assert ai.error_kind(ai._provider_error("Groq", exc)) == kind


def test_gemini_retry_delay_is_reported():
    message = str(ai._provider_error("Gemini", ai._HttpDetail(429, '{"error": {"details": [{"retryDelay": "23s"}]}}')))
    assert "23s" in message


def test_fallback_reports_most_actionable_kind():
    class Failing(ai.AIService):
        def __init__(self, exc):
            self.exc = exc

        async def explain_cell(self, context):
            raise self.exc

        fix_error = optimize_cell = enhance_cell = chat = explain_cell

    service = ai.FallbackAIService([Failing(ai.AIError("limit", "rate_limit")), Failing(ai.AIError("bad key", "auth"))])
    with pytest.raises(ai.AIError) as info:
        asyncio.run(service.explain_cell(None))
    assert info.value.kind == "auth"


def test_cell_action_sends_other_cells_as_context(monkeypatch):
    seen = {}

    def fake_open(req, *, timeout):
        seen["prompt"] = json.loads(req.data)["messages"][1]["content"]
        return {"choices": [{"message": {"content": "ok"}}]}

    monkeypatch.setattr(ai, "_open_json", fake_open)
    svc = ai.create_ai_service_from_request(enabled=True, groq_api_key="k", language="cpp")
    context = type("C", (), {"notebook_id": "n", "cell_id": "c", "source": "cout << x;", "notebook_source": "Cell 1\nint x = 4;"})()
    asyncio.run(svc.fix_error(context, "error"))
    assert "int x = 4;" in seen["prompt"] and "cout << x;" in seen["prompt"]


# ---------------------------------------------------------------------- routes
@pytest.fixture()
def client():
    from app.main import app

    return TestClient(app)


def test_explain_error_route(client):
    response = client.post(
        "/api/explain-error",
        json={
            "language": "python",
            "cellId": "c",
            "source": "print(np.ones(2))",
            "diagnostics": [{"cellId": "c", "line": 1, "severity": "error", "message": "NameError: name 'np' is not defined"}],
        },
    )
    assert response.status_code == 200
    hint = response.json()["hints"][0]
    assert hint["fix"]["source"] == "import numpy as np\nprint(np.ones(2))"


def test_ai_action_without_key_reports_setup(client):
    body = client.post("/api/ai/action", json={"notebookId": "n", "task": "fix", "source": "x", "language": "cpp"}).json()
    assert body["status"] == "error" and body["errorKind"] == "setup"


def test_ai_fix_returns_code_ready_to_apply(client, monkeypatch):
    answer = "The variable is misspelled.\n```cpp\nint total = 1;\ncout << total;\n```"
    monkeypatch.setattr(ai, "_open_json", lambda req, *, timeout: {"choices": [{"message": {"content": answer}}]})
    body = client.post(
        "/api/ai/action",
        json={"notebookId": "n", "task": "fix", "source": "cout << totl;", "language": "cpp", "aiEnabled": True, "groqApiKey": "k"},
    ).json()
    assert body["status"] == "ok"
    assert body["code"] == "int total = 1;\ncout << total;"
    explain = client.post(
        "/api/ai/action",
        json={"notebookId": "n", "task": "explain", "source": "x", "language": "cpp", "aiEnabled": True, "groqApiKey": "k"},
    ).json()
    assert explain["code"] is None
