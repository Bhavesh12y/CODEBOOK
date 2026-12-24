import { SearchResultItem } from '../types/docs';
import { LINUX_FILE, MAC_ARM_FILE, MAC_INTEL_FILE, WINDOWS_FILE } from './downloadsData';

type Entry = Omit<SearchResultItem, 'url'> & { anchor: string };

const ENTRIES: Entry[] = [
  // Getting Started
  { id: 'rename', sectionId: 'get-started', anchor: 'moving-from-cppbook', title: 'CppBook is now CodeBook', category: 'Getting Started',
    excerpt: 'CodeBook 2.0.0 replaces CppBook 1.0.0. Install it once by hand and open your .cppnb notebooks from the CppBook data folder.',
    keywords: ['cppbook', 'rename', 'new name', 'migrate', 'cppnb', 'old version', 'upgrade'] },
  { id: 'requirements', sectionId: 'get-started', anchor: 'system-requirements', title: 'System Requirements', category: 'Getting Started',
    excerpt: 'Windows 10/11, macOS 12+ or Linux x64, plus the toolchain of each language you use: GCC/Clang, a JDK 17+, Python 3.',
    keywords: ['requirements', 'prerequisites', 'gcc', 'clang', 'jdk', 'python', 'node'] },
  { id: 'install-win', sectionId: 'get-started', anchor: 'installation-steps', title: 'Windows Installation', category: 'Getting Started',
    excerpt: `Run ${WINDOWS_FILE}; if SmartScreen appears choose More info, Run anyway. Install MSYS2 GCC, a JDK and Python with winget.`,
    keywords: ['windows', 'installer', 'exe', 'nsis', 'setup', 'mingw', 'msys2', 'winget', 'smartscreen'] },
  { id: 'install-mac', sectionId: 'get-started', anchor: 'installation-steps', title: 'macOS Installation', category: 'Getting Started',
    excerpt: `${MAC_ARM_FILE} for Apple Silicon, ${MAC_INTEL_FILE} for Intel. Drag to Applications, then xattr -cr /Applications/CodeBook.app.`,
    keywords: ['mac', 'macos', 'dmg', 'apple silicon', 'arm64', 'intel', 'xcode-select', 'clang', 'gatekeeper'] },
  { id: 'install-linux', sectionId: 'get-started', anchor: 'installation-steps', title: 'Linux Installation', category: 'Getting Started',
    excerpt: `chmod +x ${LINUX_FILE} and run it. Install build-essential, openjdk and python3 with your package manager.`,
    keywords: ['linux', 'appimage', 'chmod', 'ubuntu', 'debian', 'fedora', 'apt'] },
  { id: 'first-cell', sectionId: 'get-started', anchor: 'write-first-cell', title: 'Your First Cell', category: 'Getting Started',
    excerpt: 'Create a notebook, pick a language, type code and press Shift+Enter. Variables carry over to the next cell.',
    keywords: ['first cell', 'shift enter', 'hello world', 'run', 'new notebook'] },

  // Installation
  { id: 'toolchain-override', sectionId: 'installation', anchor: 'custom-compiler-override', title: 'Choosing a Specific Compiler, JDK or Python', category: 'Getting Started',
    excerpt: 'Set CPP_COMPILER, C_COMPILER, JAVA_HOME or PYTHON_PATH, and CPP_STANDARD / EXECUTION_TIMEOUT, before starting CodeBook.',
    keywords: ['cpp_compiler', 'java_home', 'python_path', 'env', 'override', 'timeout', 'venv'] },
  { id: 'updates', sectionId: 'installation', anchor: 'updates', title: 'Automatic Updates', category: 'Getting Started',
    excerpt: 'Windows and Linux download updates in the background and install on restart; macOS opens the download page.',
    keywords: ['update', 'auto update', 'upgrade', 'new version', 'electron-updater'] },

  // User Guide
  { id: 'python-data', sectionId: 'user-guide', anchor: 'python-data', title: 'Python: CSV, pandas and Charts', category: 'Core Guides',
    excerpt: '%pip install pandas matplotlib, pd.read_csv("data.csv"), DataFrames as tables and plt.show() charts under the cell.',
    keywords: ['csv', 'pandas', 'matplotlib', 'data', 'analysis', 'chart', 'plot', 'dataframe', 'pip', 'numpy', 'data science'] },
  { id: 'shortcuts', sectionId: 'user-guide', anchor: 'monaco-editing', title: 'Keyboard Shortcuts', category: 'Core Guides',
    excerpt: 'Shift+Enter run & advance, Ctrl+Enter run in place, Alt+Enter run & insert, Ctrl+Shift+P command palette, Ctrl+S save.',
    keywords: ['shortcuts', 'keybindings', 'shift enter', 'ctrl enter', 'command palette', 'hotkeys'] },
  { id: 'state', sectionId: 'user-guide', anchor: 'persistent-state-guide', title: 'State Between Cells', category: 'Core Guides',
    excerpt: 'Variables, functions and classes persist across cells in all four languages. C/C++ replay earlier cells; guard side effects with CODEBOOK_REPLAYING.',
    keywords: ['persistent state', 'variables', 'replay', 'codebook_replaying', 'side effects'] },
  { id: 'stdin', sectionId: 'user-guide', anchor: 'interactive-terminal-guide', title: 'Programs That Read Input', category: 'Core Guides',
    excerpt: 'cin, scanf, Scanner and input() open a terminal under the cell where you type while the program runs.',
    keywords: ['stdin', 'input', 'cin', 'scanf', 'scanner', 'interactive', 'terminal'] },
  { id: 'build-settings', sectionId: 'user-guide', anchor: 'build-settings', title: 'Build Settings', category: 'Core Guides',
    excerpt: 'Per notebook: language standard (c++17 default), optimisation (-O0), compiler flags, linker flags like -lm, JVM flags.',
    keywords: ['standard', 'c++20', 'flags', '-lm', '-O2', 'jvm', 'compiler options'] },
  { id: 'import-export', sectionId: 'user-guide', anchor: 'import-export', title: 'Saving, Importing & Exporting', category: 'Core Guides',
    excerpt: 'Open .cbnb, .cppnb, .ipynb and source files; export source in the notebook language, .cbnb, .ipynb or PDF.',
    keywords: ['export', 'import', 'ipynb', 'jupyter', 'pdf', 'cbnb', 'cppnb', 'source'] },

  // Learn
  { id: 'learn', sectionId: 'learn', anchor: 'learn-overview', title: 'Learn with Alpha', category: 'Core Guides',
    excerpt: 'Lessons in C, C++, Java and Python next to a practice notebook. Try it runs examples; switch language to see the same idea.',
    keywords: ['learn', 'lesson', 'tutorial', 'beginner', 'course', 'practice'] },
  { id: 'learn-modules', sectionId: 'learn', anchor: 'learn-modules', title: 'Learn Modules and Topics', category: 'Core Guides',
    excerpt: '22 topics in 5 modules: Basics, Next steps, Organising data, Memory & errors, Objects.',
    keywords: ['modules', 'topics', 'loops', 'recursion', 'pointers', 'classes', 'inheritance', 'sorting', 'files'] },
  { id: 'challenges', sectionId: 'learn', anchor: 'challenges', title: 'Challenges and Progress', category: 'Core Guides',
    excerpt: 'Check runs your code against hidden tests on the real compiler; hints one at a time; progress and streak per language.',
    keywords: ['challenge', 'check', 'tests', 'hint', 'solution', 'streak', 'progress'] },
  { id: 'alpha', sectionId: 'learn', anchor: 'alpha', title: 'Alpha, Your Guide', category: 'Core Guides',
    excerpt: 'Alpha reacts to your code and answers questions offline in English or Hinglish; with a key it can use your own AI.',
    keywords: ['alpha', 'character', 'mascot', 'chat', 'hinglish', 'ask', 'guide'] },
  { id: 'official-docs', sectionId: 'learn', anchor: 'official-docs', title: 'Official Docs, Offline', category: 'Core Guides',
    excerpt: 'cppreference for C/C++ and docs.python.org for Python inside the app without internet; Javadoc from your JDK.',
    keywords: ['docs', 'documentation', 'cppreference', 'python docs', 'javadoc', 'offline', 'reference'] },

  // Features
  { id: 'kernels', sectionId: 'features', anchor: 'feature-languages', title: 'Four Language Kernels', category: 'Core Guides',
    excerpt: 'Python worker and Java JShell keep live state; C and C++ use compile-and-replay with cached builds.',
    keywords: ['kernel', 'jshell', 'java', 'python', 'c', 'c++', 'languages'] },
  { id: 'error-help', sectionId: 'features', anchor: 'feature-error-help', title: 'Offline Error Explainer', category: 'Core Guides',
    excerpt: 'Plain-word hints for compiler and runtime errors in all four languages, many with a one-click fix. No key needed.',
    keywords: ['error', 'hint', 'explain', 'semicolon', 'segfault', 'nameerror', 'cannot find symbol', 'fix'] },
  { id: 'ai', sectionId: 'features', anchor: 'feature-ai', title: 'AI with Your Own Key', category: 'Core Guides',
    excerpt: 'Free Groq or Gemini key, 1-minute setup. Fix / Explain / Optimize with diff, Apply and Undo; notebook chat.',
    keywords: ['ai', 'groq', 'gemini', 'api key', 'chat', 'assistant', 'llm'] },

  // Architecture
  { id: 'compile-replay', sectionId: 'architecture', anchor: 'compile-and-replay', title: 'Compile-and-Replay (C / C++)', category: 'Architecture',
    excerpt: 'Cells are split into includes, types, functions, globals and statements, joined with #line directives, compiled and replayed.',
    keywords: ['compile and replay', 'translation unit', 'main', 'line directives', 'architecture'] },
  { id: 'api', sectionId: 'architecture', anchor: 'backend-api-table', title: 'Backend API', category: 'Architecture',
    excerpt: '/api/execute, /api/execute/interactive (WebSocket), /api/notebooks, /api/docs, /api/ai on 127.0.0.1 with a launch token.',
    keywords: ['api', 'fastapi', 'endpoint', 'websocket', 'rest'] },
  { id: 'format', sectionId: 'architecture', anchor: 'file-format-spec', title: '.cbnb Notebook Format', category: 'Architecture',
    excerpt: 'JSON with metadata (name, language, buildOptions) and cells (id, type, source, outputs, status).',
    keywords: ['cbnb', 'format', 'json', 'schema', 'cppnb'] },

  // Development
  { id: 'dev-setup', sectionId: 'developer-guide', anchor: 'dev-environment-setup', title: 'Development Setup', category: 'Development',
    excerpt: 'git clone, npm install, python -m venv .venv, pip install -r backend/requirements-dev.txt, npm run dev.',
    keywords: ['source', 'clone', 'develop', 'venv', 'npm run dev'] },
  { id: 'release', sectionId: 'developer-guide', anchor: 'ci-cd-workflow', title: 'Publishing a Release', category: 'Development',
    excerpt: 'Bump the version, push a v* tag, let the three workflows fill the draft release, then publish it.',
    keywords: ['release', 'ci', 'github actions', 'tag', 'publish'] },

  // Operations
  { id: 'toolchain-missing', sectionId: 'troubleshooting', anchor: 'compiler-not-found', title: 'Toolchain Not Found', category: 'Operations',
    excerpt: 'Install the toolchain with the steps the notebook shows and press Re-check, or point to it with an environment variable.',
    keywords: ['compiler not found', 'jdk not found', 'python not found', 'path', 're-check'] },
  { id: 'module-missing', sectionId: 'troubleshooting', anchor: 'python-packages', title: 'Python Package Missing', category: 'Operations',
    excerpt: 'ModuleNotFoundError: run %pip install <package> in a cell; it installs into the notebook\'s Python.',
    keywords: ['modulenotfounderror', 'pip', 'package', 'pandas', 'module'] },
  { id: 'gatekeeper', sectionId: 'troubleshooting', anchor: 'macos-gatekeeper', title: 'macOS "App Is Damaged"', category: 'Operations',
    excerpt: 'The app is not signed yet: run xattr -cr /Applications/CodeBook.app.',
    keywords: ['damaged', 'gatekeeper', 'xattr', 'quarantine', 'mac'] },
  { id: 'logs', sectionId: 'troubleshooting', anchor: 'backend-logs', title: 'Logs', category: 'Operations',
    excerpt: 'logs/backend.log in %APPDATA%\\CodeBook, ~/Library/Application Support/CodeBook or ~/.config/CodeBook.',
    keywords: ['logs', 'backend.log', 'debug', 'crash'] },
  { id: 'security', sectionId: 'security', anchor: 'auth-token', title: 'Protecting the Local Backend', category: 'Operations',
    excerpt: 'Localhost only and a random token per launch, so websites cannot run code through CodeBook. No telemetry.',
    keywords: ['security', 'privacy', 'token', 'telemetry', 'localhost'] },
  { id: 'keys', sectionId: 'security', anchor: 'ai-api-keys', title: 'AI Keys', category: 'Operations',
    excerpt: 'Encrypted with the OS credential store (DPAPI, Keychain, Secret Service) and sent only to their provider.',
    keywords: ['api key', 'keychain', 'safestorage', 'encrypted', 'credentials'] },
  { id: 'licenses', sectionId: 'license', anchor: 'docs-licenses', title: 'Bundled Documentation Licences', category: 'Operations',
    excerpt: 'cppreference under CC BY-SA 3.0, Python docs under the PSF License; Java docs are read from your JDK.',
    keywords: ['license', 'licence', 'cc by-sa', 'psf', 'third party'] },
];

export const SEARCH_INDEX: SearchResultItem[] = ENTRIES.map(({ anchor, ...entry }) => ({
  ...entry,
  url: `#/docs/${entry.sectionId}#${anchor}`,
}));
