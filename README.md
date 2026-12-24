# CodeBook

CodeBook is an interactive, Jupyter-like notebook IDE designed for modern C, C++, Java, and Python. It combines a responsive React/TypeScript frontend with Monaco Editor and a local FastAPI backend, enabling you to write, compile, and execute code interactively in a multi-cell notebook environment—completely locally without any cloud dependencies.

Whether you are learning programming, prototyping algorithms, solving competitive programming problems, or preparing technical course material, CodeBook provides an interactive workflow with real-time execution feedback, persistent multi-cell state management, and an intuitive desktop interface.

For technical deep dives into the execution model and packaging architecture, refer to `docs/PROJECT_FLOW.md` or the documentation portal in `documentation/`.

---

## Key Features

### Core Notebook Experience
- Multi-Language Support: Create notebooks in C, C++, Java, or Python, and switch a notebook's language later from the toolbar badge.
- Multiple Cell Types: Code cells and Markdown documentation cells.
- Granular Execution: Run individual cells, run and advance, run and insert, or run all cells.
- Persistent Multi-Cell State: Variables, functions and types defined in one cell are available in the next.
- Comprehensive Cell Output: stdout, stderr, clickable compiler diagnostics, exit codes, and elapsed time.
- Rich Python Output: matplotlib figures, images, pandas tables (HTML), Markdown and SVG render inside the cell. The last expression of a cell is displayed automatically (end it with `;` to hide it). `display()` works with or without IPython installed.
- Notebook Magics (Python): `%pip install`, `!shell commands`, `%cd`, `%pwd`, `%env`.

### Code Editing & IntelliSense
- Monaco Editor Integration: syntax highlighting, bracket matching, folding, minimap.
- Kernel-Aware Completions: Python uses the live kernel (jedi when installed), Java asks JShell, and C/C++ use clangd when it is installed, falling back to symbols declared in the notebook.
- Keyboard Shortcuts: Jupyter-style run keys and a command palette, all rebindable in Settings.
- Per-Notebook Build Settings: language standard, optimization level, extra compiler / linker flags, and JVM flags, saved inside the notebook.

### Notebook Persistence & File Formats
- Native Document Model: `.cbnb` JSON files (backwards-compatible with legacy `.cppnb`).
- Jupyter Interop: import and export `.ipynb`, including image and HTML outputs.
- Autosave: background, atomic saves (a crash never leaves a half-written notebook).
- Import and Export: import source files into cells; export a notebook as a single source file in its language, as `.cbnb`, `.ipynb`, or as a PDF with outputs.

### Execution Kernel & Toolchain Control
- Local Execution: your native toolchains (GCC, Clang, Python, JDK), backend bound to 127.0.0.1 only.
- Toolchain Detection: searches PATH, the Windows registry PATH and common install folders (MSYS2, MinGW, LLVM, JDKs, Homebrew, /usr/lib/jvm). When a toolchain is missing, the notebook shows install steps for your OS and a Re-check button.
- Interrupt & Restart: stop runaway cells without losing the notebook's state.

### Error Help & AI Assistant
- Offline Error Explainer: when a cell fails, a hint card explains the error in plain words (missing semicolon or header, undeclared or misspelled name, missing `-lm`, segfault / stack overflow / divide by zero, Python `NameError`, missing modules, indentation, Java `cannot find symbol`, and more). Many hints come with a one-click fix. It is rule-based, works without a key or internet, and covers all four languages.
- Bring Your Own Key: the AI features use your own free Groq or Google Gemini key. The guided setup opens the provider's key page, detects which service a pasted key belongs to, tests it, and picks a working model. Add both keys to fall back automatically when one hits its free limit.
- Fix / Explain with AI: buttons under a failing cell; Optimize and Enhance from the cell toolbar or the command palette. Suggestions appear under the cell (the real output is never overwritten) with a line diff, **Apply** and **Undo**.
- Notebook Chat: the side panel sees every cell and its errors; code in replies can replace the selected cell or be inserted as a new one.
- Key Storage: the desktop app encrypts keys with the OS credential store (Windows DPAPI, macOS Keychain, Linux Secret Service); the browser build keeps them in local storage. Keys are only sent to the provider you choose.

### Learn Segment (with Alpha)
Open **Learn to code with Alpha** on the home screen (or *Open Learn* in the command palette).
- Side by side: the lesson (or the official docs) on the left, a practice notebook on the right. Every topic covers C, C++, Java and Python, so you can switch language and see the same idea in new words. A comparison table shows all four at once.
- 22 topics in 5 modules, each in all four languages, with runnable examples (**Try it** puts them in practice and runs them), common mistakes, a challenge, and links to the official docs:
  - *Basics*: output, variables, input, conditions, loops, functions, arrays and lists, strings.
  - *Next steps*: operators and maths, while / break / continue, nested loops and patterns, recursion.
  - *Organising data*: 2D arrays and grids, searching and sorting, structs and records, maps and dictionaries.
  - *Memory & errors*: pointers and references, dynamic memory, handling errors, reading and writing files.
  - *Objects*: classes and objects, inheritance.

  Where a language has no such feature (C has no classes, maps or exceptions), the lesson shows the C way to do the same job.
- **Official docs, offline.** The *Official docs* tab searches and shows the real documentation inside the app, without internet: cppreference for C and C++, and docs.python.org for Python (see *Official documentation and licences* below). Links in lessons open there. Code examples have **Try it**, which runs them in the practice notebook. For Java, CodeBook reads the Javadoc of the JDK installed on your computer (Oracle's licence does not allow shipping the Java docs); the Java tutorial links still open in the browser.
- Practice notebook: several code cells and Markdown notes per topic and language. The cells share variables like any notebook, can be moved and deleted, and are kept on this computer. **Save** stores it as a normal notebook in your workspace (*Learn: Loops (Python)*); **Open** saves it and opens it in the full notebook editor.
- Challenges: **Start challenge** gives a starter cell; **Check** runs it against hidden tests on the real compiler and shows expected vs. got. Some challenges also check that you used the topic's idea (e.g. a loop). Hints come one at a time; the solution is there if you are stuck. Progress and a daily streak are saved per language.
- Alpha, the guide: a small animated character that walks to what it is talking about. It introduces each topic, reacts to your runs and checks, notices unbalanced brackets and unclosed quotes while you type, praises you when you use the page's idea, and falls asleep if you leave. It speaks English or Hinglish.
- Ask Alpha: click Alpha to chat. Questions like *"what is a loop?"*, *"why the error?"*, *"explain my code"* or *"give me a hint"* are answered by an offline brain (lesson search, a glossary of 53 terms in English and Hinglish, the error explainer, and a code scanner). Questions about the language itself (*"what is std::map?"*, *"what does zip do?"*, *"Scanner nextInt"*) are looked up in the official docs, with a button to open the page. **No key and no internet are needed.**
- Your own AI in Alpha: without a key, the chat has a **Use my AI key** button that opens the same 1-minute key setup as the notebook. With a key, Alpha answers through your AI, giving it the lesson, the docs it found, your code, the last error and its own offline answer as context. The **AI on / off** switch in the chat header chooses: *on* sends every question to your AI; *off* answers offline first, asks your AI only when it is unsure, and offers an **Ask my AI** button. Hints, solutions and small talk always stay offline.

### Official documentation and licences
The offline docs pack (`docs-data/reference.sqlite`, about 26 MB) is built by `tools/docs/build_reference.py` from the published archives, with only the layout changed. Every page shows where it comes from and its licence.

| Language | Source | Licence |
|---|---|---|
| C, C++ | [cppreference.com](https://en.cppreference.com/) offline book ([archives](https://en.cppreference.com/w/Cppreference:Archives)) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) and GFDL ([about](https://en.cppreference.com/w/Cppreference:About)) |
| Python | [docs.python.org](https://docs.python.org/3/download.html) HTML archive (3.13) | [PSF License](https://docs.python.org/3/license.html) (shipped with the pack) |
| Java | Your own JDK, read through JShell | Nothing is shipped; Oracle's docs and tutorials may not be redistributed |

```bash
npm run docs:build      # downloads the archives into .tmp/docs-cache and builds the pack, unless it exists
npm run docs:rebuild    # always rebuilds
```

`npm run dev` finds the pack in `docs-data/`; installers bundle it (the `desktop:dist*` scripts build it first). Without the pack, the *Official docs* tab says how to build it, and everything else works.

### Desktop Application
- Installers for Windows (NSIS), macOS (.dmg) and Linux (AppImage) with the backend bundled.
- Automatic Updates: Windows and AppImage builds download new releases in the background and offer to restart; macOS builds announce the new version and open the download page.
- Zero Cloud Lock-in: no accounts and no telemetry. The only network calls are the update check (GitHub Releases) and AI requests you enable yourself.

---

## System Requirements

- Node.js: Version 20.0 or higher (for source development)
- Python: Version 3.10 or higher (for backend source development)
- Toolchains (install what you need):
  - C/C++: GCC (g++ / gcc) or Clang (clang++ / clang); on Windows, MinGW-w64 from MSYS2 or LLVM
  - Python: Python 3.10+
  - Java: Java JDK 17+ (the JShell kernel needs a full JDK, not just a JRE)
- Optional extras:
  - `jedi` in the Python you run cells with, for richer Python completions (`pip install jedi`)
  - `clangd` on PATH (or `CLANGD_PATH`), for full C/C++ completions
  - `matplotlib`, `pandas`, ... for plots and tables (`%pip install matplotlib` from a cell)

The backend automatically locates and verifies your toolchains at runtime.

---

## Quick Start (Development from Source)

### 1. Repository Setup

Clone the repository and install frontend and root dependencies:

```bash
git clone https://github.com/Bhavesh12y/CODEBOOK.git
cd CODEBOOK
npm install
```

### 2. Python Backend Virtual Environment

Initialize a virtual environment and install backend requirements:

```bash
# Create virtual environment
python -m venv .venv

# Install dependencies (Windows PowerShell)
.venv\Scripts\python -m pip install -r backend/requirements-dev.txt

# Install dependencies (macOS / Linux)
source .venv/bin/activate
pip install -r backend/requirements-dev.txt
```

`requirements.txt` holds runtime dependencies only; `requirements-dev.txt` adds pytest, httpx and PyInstaller. Optional settings are documented in `.env.example` (copy it to `.env`).

### 3. Verify Local Toolchains

Ensure your desired compilers and interpreters are accessible:

```bash
# Windows PowerShell
powershell -ExecutionPolicy Bypass -File tools/check-toolchain.ps1

# Linux / macOS
bash tools/check-toolchain.sh
```

### 4. Launch Development Servers

Start both the frontend and backend servers concurrently:

```bash
npm run dev
```

The services will start at:
- Frontend Web UI: `http://127.0.0.1:5173`
- Backend API Server: `http://127.0.0.1:8000`
- API Health Endpoint: `http://127.0.0.1:8000/api/health`
- Compiler Inspection: `http://127.0.0.1:8000/api/compiler`

---

## Project Architecture

CodeBook is structured into decoupled layers:

```text
CODEBOOK/
├── backend/                          # FastAPI Python backend server
│   ├── serve.py / dev.py             # Production / development entry points
│   ├── run_tests.py                  # Backend test runner
│   ├── requirements.txt              # Runtime dependencies
│   ├── requirements-dev.txt          # + pytest, httpx, PyInstaller
│   ├── tests/                        # Backend test suite (pytest)
│   └── app/
│       ├── main.py                   # App factory, CORS, lifespan
│       ├── config.py                 # Settings (+ minimal .env loader)
│       ├── security.py               # Origin / per-launch token checks (HTTP + WebSocket)
│       ├── api/routes.py             # REST + /api/execute/interactive WebSocket
│       ├── ai/service.py             # Groq / Gemini assistant with fallback, friendly error kinds
│       ├── ai/explainer.py           # Offline rule-based error explainer (all languages)
│       ├── execution/
│       │   ├── kernel_router.py      # Routes requests to the right language kernel
│       │   ├── compiled_kernel.py    # Shared compile-and-replay engine (C, C++, Java fallback)
│       │   ├── cpp_kernel.py / c_kernel.py / java_kernel.py
│       │   ├── persistent_kernel.py  # Shared persistent-worker kernel (Python, JShell)
│       │   ├── java_jshell_kernel.py # Java kernel on JShell (falls back to java_kernel.py)
│       │   ├── jshell_host.py        # Java source of the JShell host process
│       │   ├── cfamily_completion.py # clangd client + notebook-symbol completions
│       │   ├── cpp_source.py / c_source.py / java_source.py   # Source synthesis
│       │   ├── source_utils.py       # Comment/string-aware scanner, symbol keys
│       │   ├── cfamily_diagnostics.py# GCC/Clang diagnostic parsing
│       │   ├── python_kernel.py      # Python kernel (persistent worker per notebook)
│       │   ├── python_worker.py      # Worker source: rich display, magics, completions
│       │   ├── sessions.py           # Interactive (stdin) sessions
│       │   ├── process_utils.py      # Capped capture, timeouts, process-tree kill
│       │   └── toolchain.py          # Cached toolchain detection
│       ├── docs/                     # Offline official docs: search, pages, Javadoc from the JDK
│       ├── models/                   # Pydantic schemas
│       └── notebook/                 # Repository (atomic saves), exporters (.py/.c/.cpp/.java, .ipynb, PDF)
│
├── frontend/                         # React 19 + TypeScript + Vite + Tailwind CSS
│   ├── tests/                        # Vitest unit tests
│   └── src/
│       ├── pages/ components/        # App shell, cells, toolbar, panels (components/learn: Learn page, Alpha)
│       ├── learn/                    # Lessons (content/), glossary, Alpha's lines and offline brain, checks
│       ├── hooks/                    # Notebook state controller and reducer
│       ├── services/api.ts           # API client
│       └── utils/                    # language helpers, storage, Monaco setup
│
├── electron/                         # Desktop shell: spawns the backend, auto-update (updater.cjs), key vault (secrets.cjs)
├── examples/                         # Sample notebooks seeded into a new workspace
├── documentation/                    # Standalone documentation site
├── docs-data/                        # Built docs pack (git-ignored; npm run docs:build)
├── tools/                            # Toolchain checks, docs pack builder (tools/docs), Learn content checks
└── package.json                      # Scripts and electron-builder config
```

---

## Desktop Packaging & Distribution

CodeBook can be compiled into standalone desktop installers that bundle the Node runtime, Monaco frontend, and Python backend executable together into a single native binary.

### Build Steps

1. Build the offline docs pack (once; it is skipped when it exists):
   ```bash
   npm run docs:build
   ```

2. Package Backend Binary with PyInstaller:
   ```bash
   npm run desktop:backend
   ```
   This creates `desktop-dist/backend/codebook-backend.exe` (Windows) or `desktop-dist/backend/codebook-backend` (macOS/Linux).

3. Run Electron Desktop App in Development:
   ```bash
   npm run desktop:dev
   ```

4. Build Production Installer:
   ```bash
   # Windows (generates NSIS installer .exe)
   npm run desktop:dist:win

   # macOS (generates .dmg disk image)
   npm run desktop:dist:mac

   # Linux (generates standalone .AppImage)
   npm run desktop:dist:linux
   ```

Installers are written to `installer-release/`. Backend logs of the packaged app go to the app's user-data `logs/backend.log`.

### Releasing an Update

Installed apps check GitHub Releases 10 seconds after start and every 6 hours (Settings → About & updates also has a "Check for updates" button).

1. Bump `"version"` in `package.json` (for example `1.0.0` → `1.1.0`) and commit.
2. Tag the same version and push it: `git tag v1.1.0 && git push origin v1.1.0`.
3. The `build-win`, `build-mac` and `build-linux` workflows build the installers and upload them, together with `latest.yml` / `latest-mac.yml` / `latest-linux.yml`, to a **draft** release for that tag.
4. When all three workflows have finished, open the draft on GitHub and press **Publish release**. Installed apps only see published releases, so users never get a half-uploaded release.

Notes:
- The update feed is read from the public GitHub repository. A private repository needs a different feed (for example a generic HTTPS server) because installed apps have no GitHub token.
- Users still on a build without the updater (before this version) must download the new installer once by hand.
- Unsigned Windows installers show a SmartScreen warning; macOS updates can install themselves only once the app is signed and notarized.
- Set `CODEBOOK_DISABLE_UPDATES=1` to turn update checks off.

---

## Execution Engine & State Persistence

**Python** cells run in a persistent worker process per notebook, so state is kept naturally and nothing is re-run.

**Java** cells run in a persistent JShell session (the `jdk.jshell` API, JDK 9+), so variables of any type (including `var`), methods and classes persist and earlier cells are not re-executed. A pasted program with `public static void main` is run automatically. If the kernel restarts, CodeBook silently re-runs the cells that had succeeded and says so in the output. When JShell cannot start, CodeBook falls back to compile-and-replay.

**C and C++** are compiled with compile-and-replay:

1. When you run a target cell, the backend gathers the preceding committed cells.
2. A classifier separates includes, type definitions, functions and statements.
3. User `main()` functions are isolated into cell-scoped wrappers.
4. One translation unit is synthesized with `#line` directives, so errors point at the right cell and line.
5. It is compiled with your build settings; builds are cached by source and flags.
6. The program re-runs the prior cells with their output silenced, then shows output only for the target cell.

Because prior C/C++ cells really run again, side effects (file writes, random numbers, timing) repeat. CodeBook warns when an earlier cell looks like it has such effects. Guard them with the `CODEBOOK_REPLAYING` macro, which is true only while earlier cells are being replayed (and `0` in exported sources):

```cpp
if (!CODEBOOK_REPLAYING) {
    std::ofstream("log.txt", std::ios::app) << "run\n";
}
```

Top-level declarations become globals so later cells can see them. When a global's value depends on something computed at run time (`int best = nums[0];`, `int doubled = x * 2;`), the declaration stays global but the value is assigned in order inside `main()`, so it sees earlier input and statements; arrays with a run-time size (`int a[n];`) become locals. Several statements on one line (`int n; cin >> n;`) are placed separately.

Programs run with the notebooks folder as their working directory, so relative file paths behave the same on every run.

## Security Model

The backend listens on 127.0.0.1 only. In development it rejects requests whose `Origin` is not the local frontend. The desktop app generates a random token at every launch and the backend refuses any HTTP or WebSocket request that does not carry it, so other websites open in your browser cannot run code through CodeBook.

AI keys never touch CodeBook's servers (there are none): requests go from your machine straight to Groq or Google. In the desktop app the keys are stored with Electron `safeStorage` in `secrets.json` under the app's user-data folder, not in plain-text settings.

---

## Keyboard Shortcuts Reference

| Shortcut | Action |
|---|---|
| Shift + Enter | Run cell, then select the next cell (a new one is added at the end) |
| Ctrl / Cmd + Enter | Run cell in place |
| Alt + Enter | Run cell, then insert a code cell below |
| Ctrl / Cmd + Shift + P | Command palette (also Shift+K / Ctrl+K outside the editor) |
| Ctrl / Cmd + S | Save notebook |
| Ctrl / Cmd + Shift + S | Save as |
| Shift + N | New code cell (outside the editor) |
| Shift + M | New markdown cell (outside the editor) |

All shortcuts can be changed in Settings → Shortcuts.

---

## Testing & Quality Assurance

Run test suites across both the backend engine and frontend compilation:

```bash
npm run backend:test    # backend pytest suite
npm run frontend:test   # Vitest unit tests
npm run typecheck       # TypeScript
npm run learn:verify    # runs every Learn example, solution and starter on the real kernels, and opens every doc link offline
npm test                # all of the above + production build
```

---

## Documentation Website

The repository includes a dedicated documentation website located in the `documentation/` subfolder. It is completely decoupled from the desktop app and can be deployed directly to static hosting platforms such as Vercel, Netlify, or GitHub Pages.

To run the documentation site locally:
```bash
cd documentation
npm install
npm run dev
```

To build for production:
```bash
cd documentation
npm run build
```
Production output will be generated in `documentation/dist/`.

---

## Contributing

Contributions to CodeBook are welcome. Please open an issue on GitHub to discuss proposed architecture changes, bug reports, or feature requests before submitting a pull request.
