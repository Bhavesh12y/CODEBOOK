import type { NotebookLanguage } from '../types/notebook';

/**
 * Detection of cells that read standard input.  Such cells run in the
 * interactive terminal instead of the batch executor.  Keep these patterns in
 * sync with ``STDIN_RE`` in ``backend/app/execution/*_kernel.py``.
 */
const STDIN_PATTERNS: Record<NotebookLanguage, RegExp> = {
  cpp: new RegExp(
    String.raw`\bcin\s*>>|\bstd::cin\s*>>|\b(?:std::)?cin\s*\.\s*(?:get|getline|read|ignore|peek)\b` +
      String.raw`|\bgetline\s*\(\s*(?:std::)?cin\b|\bscanf\s*\(|\bgetchar\s*\(|\bgets\s*\(` +
      String.raw`|\bfgets\s*\([^;]*\bstdin\b|\bfscanf\s*\(\s*stdin\b|\bgetc\s*\(\s*stdin\b`,
  ),
  c: new RegExp(
    String.raw`\bscanf\s*\(|\bgetchar\s*\(|\bgets\s*\(|\bfgets\s*\([^;]*\bstdin\b` +
      String.raw`|\bfscanf\s*\(\s*stdin\b|\bgetc\s*\(\s*stdin\b|\bfgetc\s*\(\s*stdin\b|\bgetline\s*\([^;]*\bstdin\b`,
  ),
  java: /\bSystem\s*\.\s*in\b|\bSystem\s*\.\s*console\s*\(/,
  python: /\binput\s*\(|\bsys\s*\.\s*stdin\b/,
};

/** Remove comments and blank string/char literal contents. */
export function stripCommentsAndStrings(source: string, language: NotebookLanguage): string {
  let out = '';
  let i = 0;
  const n = source.length;
  const hashComments = language === 'python';
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];
    if (!hashComments && ch === '/' && next === '/') {
      while (i < n && source[i] !== '\n') i += 1;
      continue;
    }
    if (!hashComments && ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    if (hashComments && ch === '#') {
      while (i < n && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      out += quote;
      i += 1;
      while (i < n && source[i] !== quote && source[i] !== '\n') {
        if (source[i] === '\\') i += 1;
        i += 1;
      }
      out += quote;
      i += 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

export function normalizeLanguage(language?: string | null): NotebookLanguage {
  return language === 'c' || language === 'java' || language === 'python' ? language : 'cpp';
}

export function sourceReadsStdin(source: string, language?: string | null): boolean {
  const lang = normalizeLanguage(language);
  return STDIN_PATTERNS[lang].test(stripCommentsAndStrings(source, lang));
}

const PROMPT_PATTERNS: Record<NotebookLanguage, RegExp> = {
  python: /input\s*\(\s*["'`]([^"'`]{1,120})["'`]\s*\)/,
  c: /printf\s*\(\s*["'`]([^"'`]{1,120})["'`]/,
  java: /System\.out\.print(?:ln)?\s*\(\s*["'`]([^"'`]{1,120})["'`]/,
  cpp: /(?:std::)?cout\s*<<\s*["'`]([^"'`]{1,120})["'`]/,
};

export function promptFromSource(source: string, language?: string | null): string {
  const match = source.match(PROMPT_PATTERNS[normalizeLanguage(language)]);
  return match?.[1]?.trim() || 'stdin>';
}

export const SOURCE_EXTENSIONS: Record<NotebookLanguage, { ext: string; mime: string }> = {
  cpp: { ext: 'cpp', mime: 'text/x-c++src' },
  c: { ext: 'c', mime: 'text/x-csrc' },
  java: { ext: 'java', mime: 'text/x-java-source' },
  python: { ext: 'py', mime: 'text/x-python' },
};

export const LANGUAGE_LABELS: Record<NotebookLanguage, string> = {
  cpp: 'C++',
  c: 'C',
  java: 'Java',
  python: 'Python',
};

/** File types the "Open" pickers accept (notebooks + every supported source). */
export const IMPORT_ACCEPT = '.cbnb,.cppnb,.ipynb,.cpp,.cc,.cxx,.hpp,.h,.c,.java,.py';

/** What to call the tool that runs code in a given language. */
export const TOOLCHAIN_KIND: Record<NotebookLanguage, string> = {
  cpp: 'Compiler',
  c: 'Compiler',
  java: 'JDK',
  python: 'Interpreter',
};

/** "Python 3.12.5", "GCC g++ (Rev1) 14.2.0": the version alone when it already
 * names the tool, so the toolbar never says "Python Python 3.12.5". */
export function describeToolchain(name: string, version?: string | null): string {
  const v = (version ?? '').trim();
  if (!v) return name;
  return v.toLowerCase().includes(name.toLowerCase()) ? v : `${name} ${v}`;
}

/** Languages whose cells are compiled before they run. */
export function isCompiledLanguage(language?: string | null): boolean {
  return normalizeLanguage(language) !== 'python';
}

/** Safe file stem from a notebook name. */
export function fileStem(name: string, fallback: string): string {
  return name.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || fallback;
}

export const ALL_LANGUAGES: NotebookLanguage[] = ['cpp', 'c', 'java', 'python'];

/** Language standards offered in the build settings dialog ('' = default). */
export const STANDARD_CHOICES: Record<NotebookLanguage, Array<{ value: string; label: string }>> = {
  cpp: [
    { value: '', label: 'Default' },
    { value: 'c++11', label: 'C++11' },
    { value: 'c++14', label: 'C++14' },
    { value: 'c++17', label: 'C++17' },
    { value: 'c++20', label: 'C++20' },
    { value: 'c++23', label: 'C++23' },
    { value: 'gnu++17', label: 'GNU C++17' },
  ],
  c: [
    { value: '', label: 'Default' },
    { value: 'c99', label: 'C99' },
    { value: 'c11', label: 'C11' },
    { value: 'c17', label: 'C17' },
    { value: 'c2x', label: 'C23 (c2x)' },
    { value: 'gnu11', label: 'GNU C11' },
  ],
  java: [
    { value: '', label: 'Default (installed JDK)' },
    { value: '8', label: 'Java 8' },
    { value: '11', label: 'Java 11' },
    { value: '17', label: 'Java 17' },
    { value: '21', label: 'Java 21' },
  ],
  python: [{ value: '', label: 'Default' }],
};

export interface InstallStep {
  label: string;
  command?: string;
  url?: string;
}

/** Install instructions shown when a language's toolchain is missing. */
export function installSteps(language: NotebookLanguage, platform: string): InstallStep[] {
  const os = platform.startsWith('win') ? 'windows' : platform === 'darwin' || platform.startsWith('mac') ? 'mac' : 'linux';
  const steps: Record<NotebookLanguage, Record<'windows' | 'mac' | 'linux', InstallStep[]>> = {
    cpp: {
      windows: [
        { label: 'Install MSYS2, then the GCC toolchain from its terminal', url: 'https://www.msys2.org/' },
        { label: 'MSYS2 command', command: 'pacman -S --needed mingw-w64-ucrt-x86_64-gcc' },
        { label: 'Or with winget (LLVM / clang)', command: 'winget install -e --id LLVM.LLVM' },
      ],
      mac: [{ label: 'Install the Xcode command line tools', command: 'xcode-select --install' }],
      linux: [
        { label: 'Debian / Ubuntu', command: 'sudo apt install build-essential' },
        { label: 'Fedora', command: 'sudo dnf install gcc-c++' },
      ],
    },
    c: {
      windows: [
        { label: 'Install MSYS2, then GCC from its terminal', url: 'https://www.msys2.org/' },
        { label: 'MSYS2 command', command: 'pacman -S --needed mingw-w64-ucrt-x86_64-gcc' },
      ],
      mac: [{ label: 'Install the Xcode command line tools', command: 'xcode-select --install' }],
      linux: [
        { label: 'Debian / Ubuntu', command: 'sudo apt install build-essential' },
        { label: 'Fedora', command: 'sudo dnf install gcc' },
      ],
    },
    java: {
      windows: [
        { label: 'Install a JDK (17 or newer)', command: 'winget install -e --id EclipseAdoptium.Temurin.21.JDK' },
        { label: 'Or download it', url: 'https://adoptium.net/' },
      ],
      mac: [
        { label: 'Install a JDK with Homebrew', command: 'brew install --cask temurin' },
        { label: 'Or download it', url: 'https://adoptium.net/' },
      ],
      linux: [
        { label: 'Debian / Ubuntu', command: 'sudo apt install openjdk-21-jdk' },
        { label: 'Fedora', command: 'sudo dnf install java-21-openjdk-devel' },
      ],
    },
    python: {
      windows: [
        { label: 'Install Python 3', command: 'winget install -e --id Python.Python.3.12' },
        { label: 'Or download it', url: 'https://www.python.org/downloads/' },
      ],
      mac: [{ label: 'Install Python 3 with Homebrew', command: 'brew install python' }],
      linux: [{ label: 'Debian / Ubuntu', command: 'sudo apt install python3' }],
    },
  };
  return steps[language][os];
}
