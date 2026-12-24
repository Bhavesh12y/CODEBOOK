import type { Monaco } from '@monaco-editor/react';
import type { editor as MonacoEditor, languages as MonacoLanguages } from 'monaco-editor';

import { api } from '../services/api';
import type { Notebook } from '../types/notebook';

let configured = false;

/* ------------------------------------------------------------------ */
/* Cell editor registry: lets completions know which cell a model is,  */
/* and lets the app move keyboard focus between cells.                 */
/* ------------------------------------------------------------------ */

interface CompletionHost {
  /** The notebook as it is right now (cells, language, build options). */
  notebook: () => Notebook;
  /** Completions are skipped while this returns false (e.g. markdown cells). */
  enabled?: () => boolean;
}

let completionHost: CompletionHost | null = null;
const modelCells = new Map<string, string>();
const cellEditors = new Map<string, MonacoEditor.IStandaloneCodeEditor>();
/** A cell to focus once its editor mounts (e.g. a cell just inserted). */
let pendingFocus: { cellId: string; until: number } | null = null;

export function setCompletionHost(host: CompletionHost | null): void {
  completionHost = host;
}

/** Register a cell's editor; returns the function that unregisters it. */
export function registerCellEditor(cellId: string, editor: MonacoEditor.IStandaloneCodeEditor): () => void {
  const bind = () => {
    for (const [uri, id] of modelCells) if (id === cellId) modelCells.delete(uri);
    const model = editor.getModel();
    if (model) modelCells.set(model.uri.toString(), cellId);
  };
  bind();
  const subscription = editor.onDidChangeModel(bind);
  cellEditors.set(cellId, editor);
  if (pendingFocus?.cellId === cellId) {
    const fresh = Date.now() <= pendingFocus.until;
    pendingFocus = null;
    if (fresh) window.setTimeout(() => editor.focus(), 0);
  }
  return () => {
    subscription.dispose();
    if (cellEditors.get(cellId) === editor) cellEditors.delete(cellId);
    for (const [uri, id] of modelCells) if (id === cellId) modelCells.delete(uri);
  };
}

/** Put the caret in a cell's editor (now, or as soon as it mounts). */
export function focusCellEditor(cellId: string): void {
  const editor = cellEditors.get(cellId);
  if (editor) {
    pendingFocus = null;
    window.setTimeout(() => editor.focus(), 0);
  } else {
    pendingFocus = { cellId, until: Date.now() + 1500 };
  }
}

/** Translate a shortcut such as "Ctrl+Shift+P" to a Monaco keybinding. */
export function monacoKeybinding(monaco: Monaco, shortcut: string): number | null {
  const named: Record<string, number> = {
    enter: monaco.KeyCode.Enter,
    return: monaco.KeyCode.Enter,
    space: monaco.KeyCode.Space,
    tab: monaco.KeyCode.Tab,
    escape: monaco.KeyCode.Escape,
    esc: monaco.KeyCode.Escape,
    backspace: monaco.KeyCode.Backspace,
    delete: monaco.KeyCode.Delete,
    arrowup: monaco.KeyCode.UpArrow,
    up: monaco.KeyCode.UpArrow,
    arrowdown: monaco.KeyCode.DownArrow,
    down: monaco.KeyCode.DownArrow,
    arrowleft: monaco.KeyCode.LeftArrow,
    arrowright: monaco.KeyCode.RightArrow,
  };
  let modifiers = 0;
  let key: number | null = null;
  for (const raw of shortcut.split('+')) {
    const part = raw.trim().toLowerCase();
    if (!part) continue;
    if (part === 'ctrl' || part === 'control' || part === 'cmd' || part === 'meta') modifiers |= monaco.KeyMod.CtrlCmd;
    else if (part === 'shift') modifiers |= monaco.KeyMod.Shift;
    else if (part === 'alt' || part === 'option') modifiers |= monaco.KeyMod.Alt;
    else if (named[part] !== undefined) key = named[part];
    else if (/^[a-z]$/.test(part)) key = (monaco.KeyCode as unknown as Record<string, number>)[`Key${part.toUpperCase()}`];
    else if (/^[0-9]$/.test(part)) key = (monaco.KeyCode as unknown as Record<string, number>)[`Digit${part}`];
    else if (/^f([1-9]|1[0-2])$/.test(part)) key = (monaco.KeyCode as unknown as Record<string, number>)[part.toUpperCase()];
    else return null;
  }
  return key === null || key === undefined ? null : modifiers | key;
}

function completionKind(monaco: Monaco, kind: string): MonacoLanguages.CompletionItemKind {
  const kinds = monaco.languages.CompletionItemKind;
  switch (kind) {
    case 'function':
    case 'method':
      return kinds.Function;
    case 'class':
    case 'type':
    case 'struct':
      return kinds.Class;
    case 'module':
    case 'namespace':
      return kinds.Module;
    case 'keyword':
      return kinds.Keyword;
    case 'field':
    case 'property':
      return kinds.Field;
    case 'constant':
      return kinds.Constant;
    case 'snippet':
      return kinds.Snippet;
    case 'variable':
    case 'param':
      return kinds.Variable;
    default:
      return kinds.Text;
  }
}

/** True when ``before`` (the text left of the caret) ends inside a line comment. */
export function inLineComment(before: string, language: string): boolean {
  const marker = language === 'python' ? '#' : '//';
  let quote: string | null = null;
  for (let i = 0; i < before.length; i += 1) {
    const ch = before[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (before.startsWith(marker, i)) return true;
  }
  return false;
}

function registerKernelCompletions(monaco: Monaco): void {
  const triggers: Record<string, string[]> = {
    cpp: ['.', ':', '>'],
    c: ['.', '>'],
    java: ['.'],
    python: ['.'],
  };
  for (const [language, triggerCharacters] of Object.entries(triggers)) {
    monaco.languages.registerCompletionItemProvider(language, {
      triggerCharacters,
      async provideCompletionItems(model, position, context, token) {
        const cellId = modelCells.get(model.uri.toString());
        const host = completionHost;
        if (!cellId || !host || (host.enabled && !host.enabled())) return { suggestions: [] };
        const before = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
        // ':' and '>' only matter as '::' and '->'.
        if (context.triggerCharacter === ':' && !before.endsWith('::')) return { suggestions: [] };
        if (context.triggerCharacter === '>' && !before.endsWith('->')) return { suggestions: [] };
        // Nothing to complete inside a line comment.
        if (inLineComment(before, language)) return { suggestions: [] };
        const controller = new AbortController();
        const subscription = token.onCancellationRequested(() => controller.abort());
        try {
          const notebook = host.notebook();
          if (!notebook.cells.some((cell) => cell.id === cellId && cell.type === 'code')) return { suggestions: [] };
          const response = await api.complete(
            notebook,
            cellId,
            model.getValue(),
            position.lineNumber,
            position.column,
            controller.signal,
          );
          if (token.isCancellationRequested) return { suggestions: [] };
          const word = model.getWordUntilPosition(position);
          const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          };
          const seen = new Set<string>();
          const suggestions: MonacoLanguages.CompletionItem[] = [];
          response.items.forEach((item, index) => {
            if (!item.label || seen.has(item.label)) return;
            seen.add(item.label);
            suggestions.push({
              label: item.label,
              kind: completionKind(monaco, item.kind),
              detail: item.detail ?? undefined,
              insertText: item.insertText || item.label,
              sortText: String(index).padStart(4, '0'),
              range,
            });
          });
          return { suggestions };
        } finally {
          subscription.dispose();
        }
      },
    });
  }
}

/** Monaco types used by components, re-exported so they import from one place. */
export type CellEditor = MonacoEditor.IStandaloneCodeEditor;

export function languageToMonaco(language?: string): string {
  switch (language) {
    case 'c':
      return 'c';
    case 'java':
      return 'java';
    case 'python':
      return 'python';
    case 'cpp':
    default:
      return 'cpp';
  }
}

export function configureMonaco(monaco: Monaco): void {
  if (configured) return;
  configured = true;
  registerKernelCompletions(monaco);

  monaco.editor.defineTheme('codebook-midnight', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '7d8794' },
      { token: 'keyword', foreground: '8bd5ff' },
      { token: 'number', foreground: 'f0c674' },
      { token: 'string', foreground: 'b5e8a5' },
    ],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'editorLineNumber.foreground': '#56616e',
      'editorCursor.foreground': '#38bdf8',
      'editor.selectionBackground': '#264456',
      'editor.lineHighlightBackground': '#ffffff06',
    },
  });

  monaco.editor.defineTheme('codebook-obsidian', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6b7280' },
      { token: 'keyword', foreground: 'a78bfa' },
      { token: 'number', foreground: 'fbbf24' },
      { token: 'string', foreground: '34d399' },
    ],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'editorLineNumber.foreground': '#4b5563',
      'editorCursor.foreground': '#a78bfa',
      'editor.selectionBackground': '#312e81',
      'editor.lineHighlightBackground': '#ffffff06',
    },
  });

  monaco.editor.defineTheme('codebook-graphite', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '8a8f98' },
      { token: 'keyword', foreground: '93c5fd' },
      { token: 'number', foreground: 'fde68a' },
      { token: 'string', foreground: '86efac' },
    ],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'editorLineNumber.foreground': '#6b7280',
      'editorCursor.foreground': '#e5e7eb',
      'editor.selectionBackground': '#334155',
      'editor.lineHighlightBackground': '#ffffff06',
    },
  });

  monaco.editor.defineTheme('codebook-matrix', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '4ade80' },
      { token: 'keyword', foreground: '22c55e' },
      { token: 'number', foreground: 'bef264' },
      { token: 'string', foreground: '86efac' },
    ],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'editorLineNumber.foreground': '#166534',
      'editorCursor.foreground': '#22c55e',
      'editor.selectionBackground': '#14532d',
      'editor.lineHighlightBackground': '#22c55e08',
    },
  });

  monaco.editor.defineTheme('codebook-dracula', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6272a4' },
      { token: 'keyword', foreground: 'ff79c6' },
      { token: 'number', foreground: 'bd93f9' },
      { token: 'string', foreground: 'f1fa8c' },
    ],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'editorLineNumber.foreground': '#6272a4',
      'editorCursor.foreground': '#f8f8f2',
      'editor.selectionBackground': '#44475a',
      'editor.lineHighlightBackground': '#ffffff06',
    },
  });

  monaco.editor.defineTheme('codebook-onedark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '5c6370' },
      { token: 'keyword', foreground: 'c678dd' },
      { token: 'number', foreground: 'd19a66' },
      { token: 'string', foreground: '98c379' },
    ],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'editorLineNumber.foreground': '#5c6370',
      'editorCursor.foreground': '#528bff',
      'editor.selectionBackground': '#3e4451',
      'editor.lineHighlightBackground': '#ffffff06',
    },
  });

  monaco.editor.defineTheme('codebook-tokyonight', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '565f89' },
      { token: 'keyword', foreground: 'bb9af7' },
      { token: 'number', foreground: 'ff9e64' },
      { token: 'string', foreground: '9ece6a' },
    ],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'editorLineNumber.foreground': '#565f89',
      'editorCursor.foreground': '#7aa2f7',
      'editor.selectionBackground': '#283457',
      'editor.lineHighlightBackground': '#ffffff06',
    },
  });

  monaco.editor.defineTheme('codebook-nord', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '616e88' },
      { token: 'keyword', foreground: '81a1c1' },
      { token: 'number', foreground: 'b48ead' },
      { token: 'string', foreground: 'a3be8c' },
    ],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'editorLineNumber.foreground': '#4c566a',
      'editorCursor.foreground': '#88c0d0',
      'editor.selectionBackground': '#434c5e',
      'editor.lineHighlightBackground': '#ffffff06',
    },
  });

  monaco.editor.defineTheme('codebook-mac', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '86868b' },
      { token: 'keyword', foreground: 'fc5a8d' },
      { token: 'number', foreground: '38bdf8' },
      { token: 'string', foreground: '34d399' },
    ],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'editorLineNumber.foreground': '#86868b',
      'editorCursor.foreground': '#007aff',
      'editor.selectionBackground': '#2d2d2d',
      'editor.lineHighlightBackground': '#ffffff06',
    },
  });

  monaco.editor.defineTheme('codebook-daylight', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '667085' },
      { token: 'keyword', foreground: '075985' },
      { token: 'number', foreground: '9a3412' },
      { token: 'string', foreground: '166534' },
    ],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'editorLineNumber.foreground': '#98a2b3',
      'editorCursor.foreground': '#0284c7',
      'editor.selectionBackground': '#bae6fd',
      'editor.lineHighlightBackground': '#00000006',
    },
  });

  const snippets: Record<string, Array<[string, string]>> = {
    cpp: [
      ['cout', 'std::cout << $1;'],
      ['cin', 'std::cin >> $1;'],
      ['vector', 'std::vector<$1> $2;'],
      ['fori', 'for (int i = 0; i < $1; ++i) {\n    $0\n}'],
      ['main', 'int main() {\n    $0\n    return 0;\n}'],
      ['class', 'class $1 {\npublic:\n    $1() = default;\n};'],
    ],
    c: [
      ['printf', 'printf("$1\\n"$2);'],
      ['scanf', 'scanf("%$1", &$2);'],
      ['main', 'int main() {\n    $0\n    return 0;\n}'],
      ['struct', 'struct $1 {\n    $0\n};'],
      ['fori', 'for (int i = 0; i < $1; ++i) {\n    $0\n}'],
    ],
    python: [
      ['print', 'print($1)'],
      ['def', 'def $1($2):\n    $0'],
      ['class', 'class $1:\n    def __init__(self):\n        $0'],
      ['fori', 'for i in range($1):\n    $0'],
      ['import', 'import $1'],
    ],
    java: [
      ['sout', 'System.out.println($1);'],
      ['psvm', 'public static void main(String[] args) {\n    $0\n}'],
      ['class', 'public class $1 {\n    $0\n}'],
      ['fori', 'for (int i = 0; i < $1; i++) {\n    $0\n}'],
      ['Scanner', 'Scanner scanner = new Scanner(System.in);'],
    ],
  };

  for (const [language, items] of Object.entries(snippets)) {
    monaco.languages.registerCompletionItemProvider(language, {
      provideCompletionItems(model, position) {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        return {
          suggestions: items.map(([label, insertText]) => ({
            label,
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range,
          })),
        };
      },
    });
  }
}
