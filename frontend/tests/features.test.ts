import { describe, expect, it } from 'vitest';

import { __testing, outputsFromResult } from '../src/hooks/useNotebookController';
import { answerDialog, askConfirm, askText, subscribeDialogs, type DialogRequest } from '../src/utils/dialogs';
import { IMPORT_ACCEPT, installSteps } from '../src/utils/language';
import { inLineComment, monacoKeybinding } from '../src/utils/monaco';
import { diagnosticLocation, frameDocument } from '../src/components/OutputPanel';
import type { ExecutionResult } from '../src/types/notebook';

const { reducer, initialState } = __testing;

const baseResult: ExecutionResult = {
  status: 'success',
  stdout: 'hello\n',
  stderr: '',
  exitCode: 0,
  executionTime: 0.1,
  diagnostics: [],
  variables: [],
};

describe('rich outputs', () => {
  it('orders notices, stdout and displays', () => {
    const outputs = outputsFromResult({
      ...baseResult,
      notices: ['Kernel started: re-ran 2 earlier cells'],
      displays: [{ mime: 'image/png', data: 'iVBORw0KGgo=', text: '<Figure 1>' }],
    });
    expect(outputs.map((output) => output.type)).toEqual(['notice', 'stdout', 'display']);
    expect(outputs[2]).toMatchObject({ mime: 'image/png', data: 'iVBORw0KGgo=', text: '<Figure 1>' });
  });

  it('keeps old results without displays working', () => {
    expect(outputsFromResult(baseResult)).toEqual([{ type: 'stdout', text: 'hello\n' }]);
  });
});

describe('notebook language and build options', () => {
  const ran = () => {
    const cellId = initialState.notebook.cells[0].id;
    const withCode = reducer(initialState, { type: 'SET_CELL_SOURCE', cellId, source: 'print(1)' });
    return reducer(withCode, {
      type: 'SET_CELL_OUTPUT',
      cellId,
      outputs: [{ type: 'stdout', text: '1\n' }],
      result: baseResult,
    });
  };

  it('switching language clears outputs and committed state', () => {
    const state = ran();
    expect(state.notebook.cells[0].status).toBe('success');
    const switched = reducer(state, { type: 'SET_LANGUAGE', language: 'python' });
    expect(switched.notebook.metadata.language).toBe('python');
    expect(switched.notebook.cells[0]).toMatchObject({ outputs: [], status: 'idle', executionCount: null });
    expect(switched.notebook.cells[0].source).toBe('print(1)');
    expect(switched.dirty).toBe(true);
  });

  it('switching to the same language is a no-op', () => {
    const state = ran();
    const language = state.notebook.metadata.language ?? 'cpp';
    expect(reducer(state, { type: 'SET_LANGUAGE', language })).toBe(state);
  });

  it('build options are stored and invalidate committed cells', () => {
    const state = ran();
    const next = reducer(state, { type: 'SET_BUILD_OPTIONS', options: { standard: 'c++17', optimization: 'O2' } });
    expect(next.notebook.metadata.buildOptions).toEqual({ standard: 'c++17', optimization: 'O2' });
    expect(next.notebook.cells[0].status).toBe('idle');
    // outputs stay visible; only the "committed" status changes
    expect(next.notebook.cells[0].outputs).toHaveLength(1);
  });

  it('empty build options are stored as null', () => {
    const next = reducer(initialState, { type: 'SET_BUILD_OPTIONS', options: { standard: '', extraFlags: '' } });
    expect(next.notebook.metadata.buildOptions).toBeNull();
  });
});

describe('editor helpers', () => {
  const fakeMonaco = {
    KeyMod: { CtrlCmd: 1 << 11, Shift: 1 << 10, Alt: 1 << 9 },
    KeyCode: {
      Enter: 3,
      Space: 10,
      Tab: 2,
      Escape: 9,
      Backspace: 1,
      Delete: 20,
      UpArrow: 16,
      DownArrow: 18,
      LeftArrow: 15,
      RightArrow: 17,
      KeyP: 46,
      KeyK: 41,
      Digit1: 22,
      F5: 63,
    },
  } as unknown as Parameters<typeof monacoKeybinding>[0];

  it('translates settings shortcuts to Monaco keybindings', () => {
    expect(monacoKeybinding(fakeMonaco, 'Shift+Enter')).toBe((1 << 10) | 3);
    expect(monacoKeybinding(fakeMonaco, 'Ctrl+Shift+P')).toBe((1 << 11) | (1 << 10) | 46);
    expect(monacoKeybinding(fakeMonaco, 'alt + enter')).toBe((1 << 9) | 3);
    expect(monacoKeybinding(fakeMonaco, 'Ctrl+1')).toBe((1 << 11) | 22);
    expect(monacoKeybinding(fakeMonaco, 'F5')).toBe(63);
  });

  it('rejects shortcuts it cannot express', () => {
    expect(monacoKeybinding(fakeMonaco, 'Ctrl+Shift')).toBeNull();
    expect(monacoKeybinding(fakeMonaco, 'Hyper+Q')).toBeNull();
  });

  it('detects line comments per language', () => {
    expect(inLineComment('int x = 1; // vec.', 'cpp')).toBe(true);
    expect(inLineComment('std::string url = "http://example.com/', 'cpp')).toBe(false);
    expect(inLineComment('total = a // b', 'python')).toBe(false);
    expect(inLineComment('x = 1  # note os.', 'python')).toBe(true);
    expect(inLineComment('s = "# not a comment".', 'python')).toBe(false);
  });
});

describe('in-app dialogs', () => {
  it('queues requests and resolves them in order', async () => {
    const seen: Array<DialogRequest | null> = [];
    const unsubscribe = subscribeDialogs((request) => seen.push(request));
    try {
      const name = askText({ title: 'Rename notebook', defaultValue: 'Untitled' });
      const confirm = askConfirm({ title: 'Switch language?' });
      const first = seen.at(-1)!;
      expect(first).toMatchObject({ kind: 'text', title: 'Rename notebook' });
      answerDialog(first.id, 'Graphs');
      expect(await name).toBe('Graphs');
      const second = seen.at(-1)!;
      expect(second).toMatchObject({ kind: 'confirm', title: 'Switch language?' });
      answerDialog(second.id, true);
      expect(await confirm).toBe(true);
      expect(seen.at(-1)).toBeNull();
    } finally {
      unsubscribe();
    }
  });

  it('cancelled text prompts resolve to null', async () => {
    const seen: Array<DialogRequest | null> = [];
    const unsubscribe = subscribeDialogs((request) => seen.push(request));
    try {
      const pending = askText({ title: 'Install Python package' });
      answerDialog(seen.at(-1)!.id, null);
      expect(await pending).toBeNull();
    } finally {
      unsubscribe();
    }
  });
});

describe('import and toolchain help', () => {
  it('accepts Jupyter notebooks', () => {
    expect(IMPORT_ACCEPT.split(',')).toContain('.ipynb');
  });

  it('gives install steps for every language and platform', () => {
    for (const language of ['cpp', 'c', 'java', 'python'] as const) {
      for (const platform of ['win32', 'darwin', 'linux']) {
        const steps = installSteps(language, platform);
        expect(steps.length).toBeGreaterThan(0);
        expect(steps.every((step) => step.command || step.url)).toBe(true);
      }
    }
  });
});

describe('HTML output frames', () => {
  it('declare the app color scheme so dark themes get no white box', () => {
    const dark = frameDocument('<table><tr><td>1</td></tr></table>', 'dark');
    expect(dark).toContain('<meta name="color-scheme" content="dark">');
    expect(dark).toContain(':root{color-scheme:dark;}');
    expect(dark).toContain('background:transparent');
    expect(dark).toContain('<td>1</td>');
    const light = frameDocument('<p>x</p>', 'light');
    expect(light).toContain('content="light"');
    expect(light).toContain('color:#0f172a');
  });
});

describe('diagnostic labels', () => {
  const numbers = new Map([['cell-3f9a', 2]]);
  const lookup = (id: string) => numbers.get(id);
  it('name the cell by its position, never by its id', () => {
    expect(diagnosticLocation({ cellId: 'cell-3f9a', line: 3 }, lookup)).toBe('Cell 2, line 3');
    expect(diagnosticLocation({ cellId: 'cell-gone', line: 7 }, lookup)).toBe('line 7');
    expect(diagnosticLocation({ cellId: null, line: 4 }, lookup)).toBe('Program, line 4');
    expect(diagnosticLocation({ cellId: 'cell-3f9a', line: null }, lookup)).toBe('Cell 2');
    expect(diagnosticLocation({ cellId: null, line: null })).toBe('Program');
  });
});
