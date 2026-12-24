"""Several statements on one line ("int n; cin >> n;") and compiler output mapping."""
from __future__ import annotations

import shutil
from types import SimpleNamespace

import pytest

from app.config import Settings
from app.execution.c_kernel import CKernelManager
from app.execution.cfamily_diagnostics import diagnostic_regex, friendly_stderr
from app.execution.cpp_kernel import CppKernelManager
from app.execution.java_kernel import JavaKernelManager
from app.execution.source_utils import _split_line, split_code_chunks
from app.models.execution import ExecuteRequest, ExecutionCell

needs_gpp = pytest.mark.skipif(shutil.which("g++") is None, reason="g++ required")
needs_gcc = pytest.mark.skipif(shutil.which("gcc") is None, reason="gcc required")
needs_java = pytest.mark.skipif(shutil.which("javac") is None, reason="JDK required")


def _run(kernel, language: str, source: str, stdin: str = "", cell_id: str = "c1"):
    return kernel.execute(
        ExecuteRequest(
            notebookId=f"line-{language}",
            cellId=cell_id,
            language=language,
            stdin=stdin,
            code=source,
            cells=[ExecutionCell(id=cell_id, source=source)],
        )
    )


# ---------------------------------------------------------------- splitter
@pytest.mark.parametrize(
    ("line", "expected"),
    [
        ("int n; cin >> n;", ["int n;", "       cin >> n;"]),
        ("for (int i = 0; i < 3; i++) x++; y++;", ["for (int i = 0; i < 3; i++) x++;", " " * 33 + "y++;"]),
        ('cout << "a;b"; x = 1;', ['cout << "a;b";', " " * 15 + "x = 1;"]),
        ("char c = ';'; c++;", ["char c = ';';", " " * 14 + "c++;"]),
        ("if (a) x = 1; else x = 2;", ["if (a) x = 1; else x = 2;"]),
        ("do x++; while (x < 3); y = 1;", ["do x++; while (x < 3);", " " * 23 + "y = 1;"]),
        ("struct P { int x; }; P p;", ["struct P { int x; };", " " * 21 + "P p;"]),
        ("auto f = [](int a) { return a; }; f(1);", ["auto f = [](int a) { return a; };", " " * 34 + "f(1);"]),
        ("int x = 5; // later; maybe", ["int x = 5; // later; maybe"]),
        ('auto s = R"(a;b)"; s += "";', ['auto s = R"(a;b)"; s += "";']),  # raw strings: left alone
        ("x = 1;", ["x = 1;"]),
    ],
)
def test_split_line(line, expected):
    assert _split_line(line) == expected


def test_split_keeps_multiline_blocks_and_line_numbers():
    chunks = split_code_chunks(
        [(1, "int n; for (int i = 0; i < n; i++) {"), (2, "  cout << i;"), (3, "}"), (4, "int a; a++;")]
    )
    assert [(chunk.start_line, chunk.text.strip()) for chunk in chunks] == [
        (1, "int n;"),
        (1, "for (int i = 0; i < n; i++) {\n  cout << i;\n}"),
        (4, "int a;"),
        (4, "a++;"),
    ]


def test_split_skips_lines_inside_block_comments():
    chunks = split_code_chunks([(1, "/* note"), (2, "int a; a++; */ int b;")])
    assert len(chunks) == 1


# ------------------------------------------------------------------ kernels
@needs_gpp
def test_cpp_declaration_and_statements_on_one_line(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    result = _run(kernel, "cpp", "int n; cin >> n; cout << n * 2;", stdin="21")
    assert result.status == "success", result.stderr
    assert result.stdout.strip() == "42"
    result = _run(kernel, "cpp", "int x = 5; x++; cout << x;")
    assert result.stdout.strip() == "6"


@needs_gcc
def test_c_declaration_and_statements_on_one_line(tmp_path):
    kernel = CKernelManager(Settings(workspace_dir=tmp_path))
    result = _run(kernel, "c", 'int n; scanf("%d", &n); printf("%d", n + 1);', stdin="41")
    assert result.status == "success", result.stderr
    assert result.stdout.strip() == "42"


@needs_java
def test_java_fallback_declaration_and_statement_on_one_line(tmp_path):
    kernel = JavaKernelManager(Settings(workspace_dir=tmp_path))
    result = _run(kernel, "java", "int n = 20; n += 22; System.out.println(n);")
    assert result.status == "success", result.stderr
    assert result.stdout.strip() == "42"


@needs_gpp
def test_cpp_statement_columns_match_the_cell(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    result = _run(kernel, "cpp", "int a = 1;\n    a = missing_value;")
    assert result.status == "error"
    diagnostic = next(d for d in result.diagnostics if d.severity == "error")
    assert (diagnostic.line, diagnostic.column) == (2, 9)
    # CodeBook's generated main() is not mentioned to the user.
    assert "int main()" not in result.stderr
    assert "cppnb_cell_" not in result.stderr


@needs_gcc
def test_c_compile_error_has_no_runtime_prelude_noise(tmp_path):
    kernel = CKernelManager(Settings(workspace_dir=tmp_path))
    result = _run(kernel, "c", "int x = ;")
    assert result.status == "error"
    assert "_fileno" not in result.stderr
    assert "main.c" not in result.stderr


def test_friendly_stderr_rewrites_context_lines():
    generated = SimpleNamespace(filename_to_cell={"cell_a.cpp": "a"}, cell_order={"a": 2})
    stderr = "\n".join(
        [
            "cell_a.cpp: In function 'int main()':",
            "cell_a.cpp:3:5: error: 'y' was not declared in this scope",
            "cell_a.cpp: In function 'void helper(int)':",
            "C:\\tmp\\main.cpp: In function 'void __cb_silence_output()':",
            "cell_a.cpp: In function 'int __cppbook_user_main_a()':",
        ]
    )
    text = friendly_stderr(diagnostic_regex(r"cell_a\.cpp"), stderr, generated, "Compilation Error")
    assert text.splitlines() == [
        "Compilation Error",
        "",
        "Cell 2, line 3, column 5: error: 'y' was not declared in this scope",
        "Cell 2: In function 'void helper(int)':",
        "Cell 2: In function 'int main()':",
    ]


# ------------------------------------------- run-time values in top-level code
from app.execution.java_jshell_kernel import JShellKernelManager  # noqa: E402
from app.execution.source_utils import plan_runtime_declaration  # noqa: E402


@pytest.mark.parametrize(
    ("text", "language", "expected"),
    [
        ("int best = nums[0];", "cpp", ("int best;", "    best = nums[0];")),
        ("int total = 0;", "cpp", None),
        ("int a = 1, b = a * 2;", "cpp", ("int a, b;", "    a = 1, b = a * 2;")),
        ("vector<int> v(n);", "cpp", ("vector<int> v;", "            v = vector<int>(n);")),
        ("vector<int> v = {1, 2};", "cpp", None),
        ("string s = name + \"!\";", "cpp", ("string s;", "       s = name + \"!\";")),
        ("int arr[n];", "cpp", "local"),
        ("int arr[N];", "cpp", None),
        ("const int k = n;", "cpp", None),
        ("int &r = x;", "cpp", None),
        ("auto y = n * 2;", "cpp", "local"),  # made in order inside main()
        ("int f(int x);", "cpp", None),
        ("int best = nums[0];", "c", ("int best;", "    best = nums[0];")),
        ("int arr[n];", "c", "local"),
        ("long long big = 1'000'000;", "cpp", None),
    ],
)
def test_plan_runtime_declaration(text, language, expected):
    assert plan_runtime_declaration(text, language) == expected


@needs_gpp
def test_cpp_top_level_value_computed_after_input(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    source = "#include <vector>\nint n;\ncin >> n;\nint twice = n * 2;\nvector<int> v(n);\nint arr[n];\narr[0] = 7;\ncout << twice << ' ' << v.size() << ' ' << arr[0];"
    result = _run(kernel, "cpp", source, stdin="21")
    assert result.status == "success", result.stderr
    assert result.stdout.strip() == "42 21 7"


@needs_gpp
def test_cpp_largest_of_negative_numbers(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    source = "int nums[3];\nfor (int i = 0; i < 3; i++) cin >> nums[i];\nint best = nums[0];\nfor (int i = 1; i < 3; i++) if (nums[i] > best) best = nums[i];\ncout << best;"
    result = _run(kernel, "cpp", source, stdin="-4 -2 -9")
    assert result.stdout.strip() == "-2", result.stderr


@needs_gcc
def test_c_top_level_value_computed_after_input(tmp_path):
    kernel = CKernelManager(Settings(workspace_dir=tmp_path))
    source = 'int n;\nscanf("%d", &n);\nint twice = n * 2;\nint arr[n];\narr[0] = 5;\nprintf("%d %d", twice, arr[0]);'
    result = _run(kernel, "c", source, stdin="21")
    assert result.status == "success", result.stderr
    assert result.stdout.strip() == "42 5"


@needs_gpp
def test_cpp_runtime_value_used_by_a_later_cell(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    cells = [("a", "int n = 4;\nint sq = n * n;"), ("b", "cout << sq + 1;")]
    request = ExecuteRequest(
        notebookId="later",
        cellId="b",
        language="cpp",
        code=cells[1][1],
        cells=[ExecutionCell(id=cid, source=src, committed=cid == "a") for cid, src in cells],
    )
    result = kernel.execute(request)
    assert result.status == "success", result.stderr
    assert result.stdout.strip() == "17"


@needs_java
def test_java_jshell_reads_input_in_every_run(tmp_path):
    kernel = JShellKernelManager(Settings(workspace_dir=tmp_path))
    try:
        source = "Scanner sc = new Scanner(System.in);\nint n = sc.nextInt();\nSystem.out.println(n * 2);"
        for value, expected in (("21", "42"), ("5", "10"), ("-3", "-6")):
            result = _run(kernel, "java", source, stdin=value)
            assert result.status == "success", result.stderr
            assert result.stdout.strip() == expected
    finally:
        kernel.shutdown()


# ------------------------------------------- objects made from run-time values
@pytest.mark.parametrize(
    ("text", "language", "expected"),
    [
        ("Account acc(start);", "cpp", "local"),
        ("auto total = sum(v);", "cpp", "local"),
        ("int marks[3] = {a, b, c};", "cpp", "local"),
        ("Node *p = new Node(x);", "cpp", ("Node *p;", "      p = new Node(x);")),
        ("struct Rect r = {w, h};", "c", ("struct Rect r;", "r = (struct Rect){w, h};")),
        ('FILE *out = fopen(name, "w");', "c", ("FILE *out;", '      out = fopen(name, "w");')),
        ('Account acc("Asha", 100);', "cpp", None),  # constants: fine as a global
        ("struct Rect r = {3, 4};", "c", None),
        ("const int k = n;", "cpp", None),
        ("return total;", "cpp", None),
    ],
)
def test_plan_for_types_the_scanner_does_not_know(text, language, expected):
    from app.execution.source_utils import plan_runtime_declaration

    assert plan_runtime_declaration(text, language) == expected


@needs_gpp
def test_cpp_object_built_from_input_sees_the_input(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    source = (
        "class Account {\n    int balance;\npublic:\n    Account(int start) : balance(start) {}\n"
        "    int get() const { return balance; }\n};\n"
        "int start;\ncin >> start;\nAccount acc(start);\ncout << acc.get() << endl;"
    )
    result = _run(kernel, "cpp", source, stdin="41")
    assert result.status == "success", result.stderr
    assert result.stdout.strip() == "41"


@needs_gcc
def test_c_struct_and_file_pointer_from_run_time_values(tmp_path):
    kernel = CKernelManager(Settings(workspace_dir=tmp_path))
    source = (
        "struct P { int x, y; };\nint w;\nscanf(\"%d\", &w);\nstruct P p = {w, 4};\n"
        "FILE *out = fopen(\"learn_probe.txt\", \"w\");\nfprintf(out, \"%d\\n\", p.x + p.y);\nfclose(out);\n"
        "remove(\"learn_probe.txt\");\nprintf(\"%d %d\\n\", p.x, p.y);"
    )
    result = _run(kernel, "c", source, stdin="3")
    assert result.status == "success", result.stderr
    assert result.stdout.strip() == "3 4"


@pytest.mark.parametrize(
    "text, language, expected",
    [
        ("int *m = malloc(n * sizeof(int));  // room for n ints", "c", ("int *m;", "     m = malloc(n * sizeof(int));")),
        ("vector<int> marks(n);  // n zeros", "cpp", ("vector<int> marks;", "            marks = vector<int>(n);")),
        ("int total = n * 2; /* doubled */", "cpp", ("int total;", "    total = n * 2;")),
        ('char *s = "a // b";  // keep the string', "c", None),
        ("int x = 5;  // a constant", "c", None),
    ],
)
def test_plan_ignores_trailing_comments(text, language, expected):
    from app.execution.source_utils import plan_runtime_declaration

    assert plan_runtime_declaration(text, language) == expected


@needs_gcc
def test_c_malloc_with_a_comment_after_it(tmp_path):
    kernel = CKernelManager(Settings(workspace_dir=tmp_path))
    source = (
        "#include <stdlib.h>\nint n;\nscanf(\"%d\", &n);\n"
        "int *marks = malloc(n * sizeof(int));   // room for n ints\n"
        "for (int i = 0; i < n; i++) marks[i] = i * i;\nprintf(\"%d\\n\", marks[n - 1]);\nfree(marks);"
    )
    result = _run(kernel, "c", source, stdin="4")
    assert result.status == "success", result.stderr
    assert result.stdout.strip() == "9"


@needs_gpp
def test_cpp_vector_sized_from_input_with_a_comment(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    source = "#include <vector>\nint n;\ncin >> n;\nvector<int> v(n);   // n zeros\nv[n - 1] = 7;\ncout << v.size() << v[n - 1] << endl;"
    result = _run(kernel, "cpp", source, stdin="3")
    assert result.status == "success", result.stderr
    assert result.stdout.strip() == "37"


@needs_gcc
def test_c_struct_with_a_comment_line_above_it(tmp_path):
    kernel = CKernelManager(Settings(workspace_dir=tmp_path))
    source = (
        "// C has no classes: a struct plus functions\nstruct Counter {\n    int value;\n};\n\n"
        "void increment(struct Counter *c) {\n    c->value++;\n}\n\n"
        "struct Counter clicks = {0};\nincrement(&clicks);\nincrement(&clicks);\nprintf(\"%d\\n\", clicks.value);"
    )
    result = _run(kernel, "c", source)
    assert result.status == "success", result.stderr
    assert result.stdout.strip() == "2"


@needs_gpp
def test_cpp_commented_declaration_is_seen_by_a_later_function(tmp_path):
    kernel = CppKernelManager(Settings(workspace_dir=tmp_path))
    source = (
        "// how many lives the player has\nint lives = 3;\n\n"
        "/* a struct with a note */\nstruct P { int x; };\n"
        "int twice() { return lives * 2; }\ncout << twice() << endl;"
    )
    result = _run(kernel, "cpp", source)
    assert result.status == "success", result.stderr
    assert result.stdout.strip() == "6"
