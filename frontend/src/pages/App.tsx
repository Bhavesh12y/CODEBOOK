/// <reference types="vite/client" />
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';

import { CommandPalette, type PaletteCommand } from '../components/CommandPalette';
import { HomePage } from '../components/HomePage';
import type { LearnAiQuestion } from '../components/learn/LearnPage';
import { NewNotebookDialog } from '../components/NewNotebookDialog';
import { DEFAULT_SHORTCUTS, SettingsPanel, type CppBookSettings } from '../components/SettingsPanel';
import { BuildSettingsDialog } from '../components/BuildSettingsDialog';
import { DialogHost } from '../components/DialogHost';
import { ToolchainNotice } from '../components/ToolchainNotice';
import { AISetupDialog } from '../components/AISetupDialog';
import { CellAssist, type AISuggestion, type CellUndo } from '../components/CellAssist';
import { AIChatPanel, type ChatMessage } from '../components/AIChatPanel';
import { NotebookCell } from '../components/NotebookCell';
import { Toolbar } from '../components/Toolbar';
import { VariableInspector } from '../components/VariableInspector';
import type {
  AITask,
  AppTheme,
  CellOutput,
  CellType,
  ErrorHint,
  NotebookCell as NotebookCellModel,
  ExecutionDiagnostic,
  InteractiveTerminalState,
  NotebookLanguage,
  TerminalLine,
} from '../types/notebook';
import { useNotebookController } from '../hooks/useNotebookController';
import { api, executionCells, interactiveExecutionUrl } from '../services/api';
import {
  ALL_LANGUAGES,
  IMPORT_ACCEPT,
  LANGUAGE_LABELS,
  isCompiledLanguage,
  normalizeLanguage,
  promptFromSource,
  sourceReadsStdin,
} from '../utils/language';
import { readStored, readStoredJson, writeStored, writeStoredJson } from '../utils/storage';
import { askConfirm, askText } from '../utils/dialogs';
import { focusCellEditor, setCompletionHost } from '../utils/monaco';
import { nextCellId } from '../utils/notebook';
import {
  keyStorageKind,
  loadVaultKeys,
  saveVaultKeys,
  setCachedAiKeys,
  type AIProvider,
} from '../utils/aiKeys';

const AI_TASK_NAMES: Record<AITask, string> = {
  fix: 'Fix with AI',
  explain: 'Explain with AI',
  optimize: 'Optimize with AI',
  enhance: 'Enhance with AI',
};

/** Text of a cell's error / stderr outputs (what the AI and the explainer read). */
function errorTextOf(cell: NotebookCellModel): string {
  return cell.outputs
    .filter((output) => output.type === 'error' || output.type === 'stderr')
    .map((output) => output.text)
    .join('\n');
}

function hasErrorOutput(cell: NotebookCellModel): boolean {
  return cell.type === 'code' && cell.outputs.some((output) => output.type === 'error');
}

/** Package specs accepted by "Install Python package" (no shell syntax). */
const PIP_SPEC = /^[A-Za-z0-9][A-Za-z0-9._\-\[\],<>=!~ ]*$/;

const variableInspectorEnabled = import.meta.env.VITE_ENABLE_VARIABLE_INSPECTOR === 'true';

const defaultSettings: CppBookSettings = {
  theme: 'midnight',
  aiEnabled: false,
  aiProvider: 'groq',
  groqModel: '',
  geminiModel: '',
  groqApiKey: '',
  geminiApiKey: '',
  smoothCaret: true,
  toolbarCaptions: true,
  autosave: true,
  continueOnError: false,
  shortcuts: { ...DEFAULT_SHORTCUTS },
};

function loadSettings(): CppBookSettings {
  const parsed = readStoredJson<Partial<CppBookSettings> & { aiModel?: string; geminiApiKeys?: string[] }>('settings', {});
  const legacyGeminiKey = parsed.geminiApiKey || parsed.geminiApiKeys?.find((key) => key?.trim()) || '';
  return {
    ...defaultSettings,
    ...parsed,
    aiProvider: 'groq',
    groqModel: parsed.groqModel ?? '',
    geminiModel: parsed.geminiModel ?? '',
    groqApiKey: parsed.groqApiKey ?? '',
    geminiApiKey: legacyGeminiKey,
    shortcuts: { ...defaultSettings.shortcuts, ...(parsed.shortcuts ?? {}) },
  };
}

// The Learn segment (lessons + Alpha) loads only when opened.
const LearnPage = lazy(() => import('../components/learn/LearnPage').then((module) => ({ default: module.LearnPage })));

function monacoTheme(theme: AppTheme): string {
  return theme === 'daylight' ? 'codebook-daylight' : `codebook-${theme}`;
}

function normalizeShortcut(value: string): string {
  return value
    .split('+')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .map((part) => (part === 'control' ? 'ctrl' : part === 'return' ? 'enter' : part))
    .sort((a, b) => {
      const order = ['ctrl', 'shift', 'alt', 'meta'];
      const ai = order.indexOf(a);
      const bi = order.indexOf(b);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    })
    .join('+');
}

function eventShortcut(event: KeyboardEvent): string {
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push('ctrl');
  if (event.shiftKey) parts.push('shift');
  if (event.altKey) parts.push('alt');
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key.toLowerCase();
  if (!['control', 'shift', 'alt', 'meta'].includes(key)) parts.push(key === 'return' ? 'enter' : key);
  return normalizeShortcut(parts.join('+'));
}

export function App() {
  const { state, stateRef, selectedCell, dispatch, actions } = useNotebookController();
  const notebookLanguage = normalizeLanguage(state.notebook.metadata.language);
  const selectedIndex = Math.max(0, state.notebook.cells.findIndex((cell) => cell.id === selectedCell?.id));
  const cellNumbers = useMemo(
    () => new Map(state.notebook.cells.map((cell, index) => [cell.id, index + 1] as const)),
    [state.notebook.cells],
  );
  const cellNumber = (cellId: string) => cellNumbers.get(cellId);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const actionsRef = useRef(actions);
  const selectedCellIdRef = useRef(state.selectedCellId);
  const paletteOpenRef = useRef(state.paletteOpen);
  const cellInputsRef = useRef<Record<string, string>>({});
  const notebookCellsRef = useRef(state.notebook.cells);
  const [newNotebookOpen, setNewNotebookOpen] = useState(false);
  const [buildSettingsOpen, setBuildSettingsOpen] = useState(false);
  const [checkingToolchain, setCheckingToolchain] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettingsState] = useState<CppBookSettings>(() => loadSettings());
  const [cellInputs, setCellInputs] = useState<Record<string, string>>({});
  const [aiOpen, setAiOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMessages, setAiMessages] = useState<ChatMessage[]>([]);
  const aiMessagesRef = useRef<ChatMessage[]>([]);
  aiMessagesRef.current = aiMessages;
  const [aiDraft, setAiDraft] = useState('');
  const [aiPanelWidth, setAiPanelWidth] = useState<number>(() => {
    try {
      const saved = Number(readStored('ai_panel_width'));
      if (saved && saved >= 280 && saved <= 1200) return saved;
    } catch {
      // ignore
    }
    return 380;
  });
  const [terminalInputs, setTerminalInputs] = useState<Record<string, string>>({});
  const [terminals, setTerminals] = useState<Record<string, InteractiveTerminalState>>({});
  const terminalSocketsRef = useRef<Record<string, WebSocket>>({});
  const terminalBuffersRef = useRef<Record<string, { lines: TerminalLine[]; timer: number | null }>>({});

  const selectedCellId = state.selectedCellId;
  const running = Boolean(state.runningCellId);

  // ---- AI state: setup wizard, per-cell suggestions / error hints / undo
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [aiSetup, setAiSetup] = useState<{ open: boolean; reason?: string | null }>({ open: false });
  const pendingAiRef = useRef<(() => void) | null>(null);
  const [keyStorage, setKeyStorage] = useState<'os' | 'basic' | 'none'>('none');
  const keyStorageRef = useRef<'os' | 'basic' | 'none'>('none');
  const [aiSuggestions, setAiSuggestions] = useState<Record<string, AISuggestion>>({});
  const aiRequestIdsRef = useRef<Record<string, number>>({});
  const [cellUndo, setCellUndo] = useState<Record<string, CellUndo>>({});
  const [errorHints, setErrorHints] = useState<Record<string, { source: string; hints: ErrorHint[] }>>({});
  const hintedOutputsRef = useRef(new Map<string, CellOutput[]>());

  /** Save settings; in the desktop app API keys go to the OS credential store, not localStorage. */
  const persistSettings = (next: CppBookSettings) => {
    const keys = { groq: next.groqApiKey.trim(), gemini: next.geminiApiKey.trim() };
    setCachedAiKeys(keys);
    if (keyStorageRef.current !== 'none') {
      const stored: Record<string, unknown> = { ...next, groqApiKey: '', geminiApiKey: '' };
      delete stored.geminiApiKeys; // legacy plaintext list
      writeStoredJson('settings', stored);
      void saveVaultKeys(keys);
    } else {
      writeStoredJson('settings', next);
    }
  };

  const setSettings = (next: CppBookSettings) => {
    setSettingsState(next);
    settingsRef.current = next;
    persistSettings(next);
    dispatch({ type: 'SET_THEME', theme: next.theme });
    dispatch({ type: 'SET_CONTINUE_ON_ERROR', value: next.continueOnError });
    document.documentElement.dataset.smoothCaret = next.smoothCaret ? 'true' : 'false';
    document.documentElement.dataset.theme = next.theme;
  };

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    if (settings.theme === 'daylight') {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    } else {
      document.documentElement.classList.remove('light');
      document.documentElement.classList.add('dark');
    }
  }, [settings.theme]);

  const requestInputForCell = (cellId: string) => {
    dispatch({
      type: 'SET_CELL_OUTPUT',
      cellId,
      outputs: [
        {
          type: 'input',
          text: promptFromSource(
            stateRef.current.notebook.cells.find((cell) => cell.id === cellId)?.source ?? '',
            stateRef.current.notebook.metadata.language,
          ),
        },
      ],
    });
    dispatch({ type: 'SET_CELL_STATUS', cellId, status: 'idle', executionTime: null });
    dispatch({ type: 'SELECT_CELL', cellId });
    dispatch({ type: 'SET_STATUS_TEXT', text: 'Waiting for input' });
  };

  const appendTerminalText = (cellId: string, stream: 'stdout' | 'stderr' | 'stdin', text: string) => {
    const buffer = terminalBuffersRef.current[cellId] ?? { lines: [], timer: null };
    buffer.lines.push({ stream, text });
    terminalBuffersRef.current[cellId] = buffer;
    if (buffer.timer !== null) return;
    buffer.timer = window.setTimeout(() => {
      const pending = terminalBuffersRef.current[cellId];
      if (!pending) return;
      const newLines = pending.lines.slice();
      pending.lines = [];
      pending.timer = null;
      if (newLines.length === 0) return;
      setTerminals((current) => {
        const previous = current[cellId] ?? { status: 'running', lines: [], stdout: '', stderr: '' };
        // Cap to last 2000 lines to prevent memory issues
        const combined = [...previous.lines, ...newLines];
        const capped = combined.length > 2000 ? combined.slice(-2000) : combined;
        return {
          ...current,
          [cellId]: {
            ...previous,
            status: previous.status === 'compiling' ? 'running' : previous.status,
            lines: capped,
          },
        };
      });
    }, 30);
  };

  const flushTerminalText = (cellId: string) => {
    const pending = terminalBuffersRef.current[cellId];
    if (!pending) return;
    if (pending.timer !== null) {
      window.clearTimeout(pending.timer);
      pending.timer = null;
    }
    const newLines = pending.lines.slice();
    pending.lines = [];
    if (newLines.length === 0) return;
    setTerminals((current) => {
      const previous = current[cellId] ?? { status: 'running', lines: [], stdout: '', stderr: '' };
      const combined = [...previous.lines, ...newLines];
      const capped = combined.length > 2000 ? combined.slice(-2000) : combined;
      return {
        ...current,
        [cellId]: {
          ...previous,
          status: previous.status === 'compiling' ? 'running' : previous.status,
          lines: capped,
        },
      };
    });
  };

  /** Run a cell in the interactive terminal.  Resolves with ``true`` when the
   * program exits with code 0.  Reads the *current* notebook from stateRef so
   * it is safe to call from keyboard handlers and the Run All loop. */
  const startInteractiveCell = (cellId: string): Promise<boolean> => {
    const notebook = stateRef.current.notebook;
    const cell = notebook.cells.find((item) => item.id === cellId);
    if (!cell) return Promise.resolve(false);
    terminalSocketsRef.current[cellId]?.close();
    const runAllActive = stateRef.current.runAllActive;
    dispatch({ type: 'SELECT_CELL', cellId });
    dispatch({ type: 'SET_CELL_STATUS', cellId, status: 'running' });
    dispatch({ type: 'SET_RUNNING', cellId, runAllActive });
    dispatch({ type: 'SET_STATUS_TEXT', text: `Running interactive cell ${notebook.cells.findIndex((item) => item.id === cellId) + 1}` });
    dispatch({ type: 'CLEAR_OUTPUTS', cellId });
    dispatch({ type: 'SET_CELL_STATUS', cellId, status: 'running' });
    setTerminals((current) => ({
      ...current,
      [cellId]: {
        status: isCompiledLanguage(notebook.metadata.language) ? 'compiling' : 'running',
        lines: [],
        stdout: '',
        stderr: '',
        exitCode: null,
        elapsed: null,
      },
    }));
    terminalBuffersRef.current[cellId] = { lines: [], timer: null };

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const settle = (ok: boolean, status: 'success' | 'error' | 'stopped', text: string, elapsed: number | null = null) => {
        if (settled) return;
        settled = true;
        flushTerminalText(cellId);
        dispatch({ type: 'SET_CELL_STATUS', cellId, status, executionTime: elapsed });
        if (!stateRef.current.runAllActive) {
          dispatch({ type: 'SET_RUNNING', cellId: null, runAllActive: false });
        }
        dispatch({ type: 'SET_STATUS_TEXT', text });
        delete terminalSocketsRef.current[cellId];
        delete terminalBuffersRef.current[cellId];
        resolve(ok);
      };

      const socket = new WebSocket(interactiveExecutionUrl());
      terminalSocketsRef.current[cellId] = socket;
      const openTimeout = window.setTimeout(() => {
        if (socket.readyState === WebSocket.CONNECTING) {
          appendTerminalText(cellId, 'stderr', 'Interactive terminal could not connect to the backend.\n');
          socket.close();
          setTerminals((current) => ({ ...current, [cellId]: { ...(current[cellId] ?? { lines: [], stdout: '', stderr: '' }), status: 'error' } }));
          settle(false, 'error', 'Interactive terminal could not connect');
        }
      }, 4000);

      socket.addEventListener('open', () => {
        window.clearTimeout(openTimeout);
        const latest = stateRef.current.notebook;
        const latestCell = latest.cells.find((item) => item.id === cellId) ?? cell;
        socket.send(
          JSON.stringify({
            notebookId: latest.id ?? 'unsaved',
            cellId,
            code: latestCell.source,
            language: latest.metadata.language || 'cpp',
            cells: executionCells(latest, cellId),
            options: latest.metadata.buildOptions ?? undefined,
          }),
        );
      });
      socket.addEventListener('message', (event) => {
        let message: {
          type: 'status' | 'stdout' | 'stderr' | 'error' | 'exit' | 'display' | 'notice';
          status?: InteractiveTerminalState['status'];
          text?: string;
          mime?: string;
          data?: string;
          code?: number | null;
          elapsed?: number | null;
          diagnostics?: ExecutionDiagnostic[];
        };
        try {
          message = JSON.parse(event.data);
        } catch {
          return;
        }
        if (message.type === 'status') {
          setTerminals((current) => ({
            ...current,
            [cellId]: { ...(current[cellId] ?? { lines: [], stdout: '', stderr: '' }), status: message.status ?? 'running' },
          }));
        } else if (message.type === 'stdout' || message.type === 'stderr') {
          if (message.text) appendTerminalText(cellId, message.type, message.text);
          if (message.diagnostics?.length) {
            dispatch({
              type: 'SET_CELL_OUTPUT',
              cellId,
              outputs: [{ type: 'error', text: message.text || message.diagnostics.map((d) => d.message).join('\n'), diagnostics: message.diagnostics }],
            });
          }
        } else if (message.type === 'display' && message.mime) {
          flushTerminalText(cellId);
          const display = { mime: message.mime, data: message.data ?? '', text: message.text ?? '' };
          setTerminals((current) => {
            const previous = current[cellId] ?? { status: 'running' as const, lines: [], stdout: '', stderr: '' };
            return { ...current, [cellId]: { ...previous, displays: [...(previous.displays ?? []), display] } };
          });
        } else if (message.type === 'notice' && message.text) {
          const notice = message.text;
          setTerminals((current) => {
            const previous = current[cellId] ?? { status: 'running' as const, lines: [], stdout: '', stderr: '' };
            return { ...current, [cellId]: { ...previous, notices: [...(previous.notices ?? []), notice] } };
          });
        } else if (message.type === 'error') {
          appendTerminalText(cellId, 'stderr', `${message.text ?? 'Interactive execution failed.'}\n`);
          setTerminals((current) => ({
            ...current,
            [cellId]: { ...(current[cellId] ?? { lines: [], stdout: '', stderr: '' }), status: 'error' },
          }));
        } else if (message.type === 'exit') {
          const ok = message.code === 0;
          setTerminals((current) => ({
            ...current,
            [cellId]: {
              ...(current[cellId] ?? { lines: [], stdout: '', stderr: '' }),
              status: ok ? 'exited' : 'error',
              exitCode: message.code ?? null,
              elapsed: message.elapsed ?? null,
            },
          }));
          socket.close();
          settle(ok, ok ? 'success' : 'error', ok ? 'Ready' : `Interactive cell exited with ${message.code ?? 'error'}`, message.elapsed ?? null);
        }
      });
      socket.addEventListener('error', () => {
        window.clearTimeout(openTimeout);
        appendTerminalText(cellId, 'stderr', 'Interactive terminal connection failed.\n');
        setTerminals((current) => ({ ...current, [cellId]: { ...(current[cellId] ?? { lines: [], stdout: '', stderr: '' }), status: 'error' } }));
        settle(false, 'error', 'Interactive terminal connection failed');
      });
      socket.addEventListener('close', () => {
        window.clearTimeout(openTimeout);
        settle(false, 'stopped', 'Interactive cell stopped');
      });
    });
  };

  const interruptCell = (cellId: string) => {
    const socket = terminalSocketsRef.current[cellId];
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'interrupt' }));
    }
  };

  const sendTerminalInput = (cellId: string, value?: string) => {
    const text = (value ?? terminalInputs[cellId] ?? '').trimEnd();
    const socket = terminalSocketsRef.current[cellId];
    if (!text || !socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: 'stdin', text }));
    // Echo what the user typed so it's visible in the terminal with distinct stdin styling
    appendTerminalText(cellId, 'stdin', text + '\n');
    setTerminalInputs((current) => ({ ...current, [cellId]: '' }));
  };

  const cellNeedsTerminal = (cell: { type: string; source: string }) =>
    cell.type === 'code' && sourceReadsStdin(cell.source, stateRef.current.notebook.metadata.language);

  /** Run a cell.  ``then`` says where the caret goes, like Jupyter:
   * 'stay' (Ctrl+Enter), 'next' (Shift+Enter; adds a cell at the end) or
   * 'insert' (Alt+Enter).  Focus moves right away, not after the run. */
  const runCellFromUi = (cellId: string, then: 'stay' | 'next' | 'insert' = 'stay') => {
    const cell = stateRef.current.notebook.cells.find((item) => item.id === cellId);
    if (!cell) return;
    const interactive = cellNeedsTerminal(cell);
    if (interactive) {
      // The caret stays here: the terminal below needs the user's input.
      void startInteractiveCell(cellId);
      return;
    }
    if (then === 'insert') {
      dispatch({ type: 'ADD_CELL', cellType: 'code', afterId: cellId });
      focusCellEditor(stateRef.current.selectedCellId);
    } else if (then === 'next') {
      const next = nextCellId(stateRef.current.notebook.cells, cellId);
      if (next) {
        dispatch({ type: 'SELECT_CELL', cellId: next });
      } else {
        dispatch({ type: 'ADD_CELL', cellType: 'code', afterId: cellId });
      }
      focusCellEditor(stateRef.current.selectedCellId);
    }
    void actions.runCell(cellId, false, false, cellInputsRef.current[cellId] ?? '');
  };

  const runAllFromUi = () => {
    void actions.runAll(stdinForAll(), { needsInteractive: cellNeedsTerminal, runInteractive: startInteractiveCell });
  };

  // The global keydown handler is registered once per shortcut change; it
  // calls through this ref so it always uses the latest closures.
  const runCellFromUiRef = useRef(runCellFromUi);
  runCellFromUiRef.current = runCellFromUi;

  const stopExecution = () => {
    Object.values(terminalSocketsRef.current).forEach((socket) => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'interrupt' }));
      }
      socket.close();
    });
    terminalSocketsRef.current = {};
    void actions.interrupt();
  };

  useEffect(() => {
    actionsRef.current = actions;
    selectedCellIdRef.current = state.selectedCellId;
    paletteOpenRef.current = state.paletteOpen;
    cellInputsRef.current = cellInputs;
    notebookCellsRef.current = state.notebook.cells;
  });

  useEffect(() => {
    setCachedAiKeys({ groq: settingsRef.current.groqApiKey, gemini: settingsRef.current.geminiApiKey });
    let cancelled = false;
    void (async () => {
      const kind = await keyStorageKind();
      if (cancelled || kind === 'none') return;
      const vault = (await loadVaultKeys()) ?? { groq: '', gemini: '' };
      const local = { groq: settingsRef.current.groqApiKey.trim(), gemini: settingsRef.current.geminiApiKey.trim() };
      const merged = { groq: vault.groq || local.groq, gemini: vault.gemini || local.gemini };
      // Move keys saved by older versions out of localStorage.
      if ((local.groq && !vault.groq) || (local.gemini && !vault.gemini)) {
        if (!(await saveVaultKeys(merged))) return; // keep them where they are
      }
      if (cancelled) return;
      keyStorageRef.current = kind;
      setKeyStorage(kind);
      const next = { ...settingsRef.current, groqApiKey: merged.groq, geminiApiKey: merged.gemini };
      setSettingsState(next);
      settingsRef.current = next;
      persistSettings(next);
    })();
    return () => {
      cancelled = true;
    };
    // Runs once at start-up.
  }, []);

  useEffect(() => {
    setCompletionHost({ notebook: () => stateRef.current.notebook });
    return () => setCompletionHost(null);
  }, [stateRef]);

  useEffect(() => {
    dispatch({ type: 'SET_THEME', theme: settings.theme });
    dispatch({ type: 'SET_CONTINUE_ON_ERROR', value: settings.continueOnError });
    document.documentElement.dataset.smoothCaret = settings.smoothCaret ? 'true' : 'false';
    document.documentElement.dataset.platform = window.codebook?.platform || window.cppbook?.platform || 'web';
  }, []);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTextInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable === true;
      // Inside a cell editor, Monaco handles the run shortcuts itself.
      const inEditor = Boolean(target?.closest?.('.monaco-editor'));
      const shortcut = eventShortcut(event);
      if (shortcut === normalizeShortcut(settings.shortcuts.commandPalette)) {
        event.preventDefault();
        dispatch({ type: 'SET_UI', paletteOpen: !paletteOpenRef.current });
        return;
      }
      // Notebook shortcuts act on a notebook that is not on screen in Learn: keep them there.
      const view = stateRef.current.view;
      if (view === 'learn') {
        if (shortcut === normalizeShortcut(settings.shortcuts.save) || shortcut === normalizeShortcut(settings.shortcuts.saveAs)) {
          event.preventDefault(); // practice is saved automatically; don't open the browser's "save page"
        }
        if (!isTextInput && !inEditor && (shortcut === 'shift+k' || shortcut === 'ctrl+k')) {
          event.preventDefault();
          dispatch({ type: 'SET_UI', paletteOpen: !paletteOpenRef.current });
        } else if (event.key === 'Escape' && paletteOpenRef.current) {
          dispatch({ type: 'SET_UI', paletteOpen: false });
        }
        return;
      }
      if (shortcut === normalizeShortcut(settings.shortcuts.saveAs)) {
        event.preventDefault();
        void actionsRef.current.saveAsNotebook();
        return;
      }
      if (shortcut === normalizeShortcut(settings.shortcuts.save)) {
        event.preventDefault();
        void actionsRef.current.saveNotebook();
        return;
      }
      const runShortcuts: Array<[string, 'stay' | 'next' | 'insert']> = [
        [settings.shortcuts.runCell, 'next'],
        [settings.shortcuts.runCellInPlace, 'stay'],
        [settings.shortcuts.runAndInsert, 'insert'],
      ];
      for (const [binding, then] of runShortcuts) {
        if (!binding || shortcut !== normalizeShortcut(binding)) continue;
        // Monaco runs these itself; plain text fields (stdin box, terminal) keep their own keys.
        if (inEditor || isTextInput || view !== 'notebook') return;
        event.preventDefault();
        const cellId = selectedCellIdRef.current;
        if (cellId) runCellFromUiRef.current(cellId, then);
        return;
      }
      if (!isTextInput && view === 'notebook' && shortcut === normalizeShortcut(settings.shortcuts.newCodeCell)) {
        event.preventDefault();
        dispatch({ type: 'ADD_CELL', cellType: 'code', afterId: selectedCellIdRef.current });
        return;
      }
      if (!isTextInput && view === 'notebook' && shortcut === normalizeShortcut(settings.shortcuts.newMarkdownCell)) {
        event.preventDefault();
        dispatch({ type: 'ADD_CELL', cellType: 'markdown', afterId: selectedCellIdRef.current });
        return;
      }
      if (!isTextInput && (shortcut === 'shift+k' || shortcut === 'ctrl+k')) {
        event.preventDefault();
        dispatch({ type: 'SET_UI', paletteOpen: !paletteOpenRef.current });
        return;
      }
      if (event.key === 'Escape' && paletteOpenRef.current) {
        dispatch({ type: 'SET_UI', paletteOpen: false });
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [dispatch, settings.shortcuts]);

  useEffect(() => {
    const handler = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const addCell = (cellType: CellType, afterId = selectedCellId, source = '') => {
    dispatch({ type: 'ADD_CELL', cellType, afterId, source });
  };

  const learnAiReady = settings.aiEnabled && Boolean(settings.groqApiKey.trim() || settings.geminiApiKey.trim());

  /** Alpha's fallback for questions the offline brain cannot answer (only with the user's own key). */
  const askLearnAi = async ({ lang, question, context }: LearnAiQuestion): Promise<string | null> => {
    if (!aiReady()) return null;
    const response = await api.aiChat({
      ...aiPayload(),
      language: lang,
      notebookId: `learn-${lang}`,
      messages: [
        { role: 'system', content: context },
        { role: 'user', content: question },
      ],
    });
    return response.status === 'ok' && response.message.trim() ? response.message : null;
  };

  const aiReady = () => {
    const current = settingsRef.current;
    return current.aiEnabled && Boolean(current.groqApiKey.trim() || current.geminiApiKey.trim());
  };

  /** Run an AI action now, or open the guided key setup and run it afterwards. */
  const requireAi = (reason: string, action: () => void) => {
    if (aiReady()) {
      action();
      return;
    }
    pendingAiRef.current = action;
    setAiSetup({ open: true, reason });
  };

  const completeAiSetup = (provider: AIProvider, key: string) => {
    const next: CppBookSettings = {
      ...settingsRef.current,
      aiEnabled: true,
      ...(provider === 'groq' ? { groqApiKey: key } : { geminiApiKey: key }),
    };
    setSettings(next);
    setAiSetup({ open: false });
    dispatch({ type: 'SET_STATUS_TEXT', text: 'AI is ready' });
    const pending = pendingAiRef.current;
    pendingAiRef.current = null;
    if (pending) window.setTimeout(pending, 0);
  };

  const aiPayload = () => {
    const current = settingsRef.current;
    return {
      aiEnabled: current.aiEnabled,
      aiProvider: 'groq' as const,
      groqModel: current.groqModel,
      geminiModel: current.geminiModel,
      groqApiKey: current.groqApiKey.trim(),
      geminiApiKey: current.geminiApiKey.trim(),
      language: normalizeLanguage(stateRef.current.notebook.metadata.language),
    };
  };

  /** Earlier cells, sent as context with a cell action (their state is what the cell sees). */
  const earlierCellsContext = (cellId: string) => {
    const cells = stateRef.current.notebook.cells;
    const index = cells.findIndex((cell) => cell.id === cellId);
    return cells
      .slice(0, Math.max(index, 0))
      .map((cell, position) => ({ cell, position }))
      .filter(({ cell }) => cell.type === 'code' && cell.source.trim())
      .map(({ cell, position }) => `Cell ${position + 1}${cell.status === 'success' ? ' (ran)' : ''}:\n${cell.source}`)
      .join('\n\n');
  };

  /** The whole notebook for the chat: sources plus each cell's error output. */
  const notebookContextForChat = () => {
    const selected = stateRef.current.selectedCellId;
    const text = stateRef.current.notebook.cells
      .map((cell, index) => {
        let block = `Cell ${index + 1} [${cell.type}]${cell.id === selected ? ' (selected)' : ''}\n${cell.source}`;
        const errors = errorTextOf(cell);
        if (errors) block += `\nError output:\n${errors.slice(0, 1500)}`;
        return block;
      })
      .join('\n\n');
    return text.length > 24000 ? text.slice(0, 24000) + '\n…(truncated)' : text;
  };

  const doSendAiChat = async (message: string) => {
    const userMessage: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: message };
    const nextMessages = [...aiMessagesRef.current, userMessage];
    setAiMessages(nextMessages);
    setAiOpen(true);
    setAiBusy(true);
    try {
      const response = await api.aiChat({
        notebookId: stateRef.current.notebook.id ?? 'unsaved',
        cellId: stateRef.current.selectedCellId,
        messages: nextMessages.filter((item) => !item.errorKind).map(({ role, content }) => ({ role, content })),
        notebookSource: notebookContextForChat(),
        ...aiPayload(),
      });
      setAiMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: response.message,
          errorKind: response.status === 'ok' ? null : response.errorKind ?? 'other',
        },
      ]);
      dispatch({ type: 'SET_STATUS_TEXT', text: response.status === 'ok' ? 'AI reply ready' : 'AI request failed' });
    } catch (error) {
      setAiMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: 'assistant', content: (error as Error).message, errorKind: 'network' },
      ]);
      dispatch({ type: 'SET_STATUS_TEXT', text: (error as Error).message });
    } finally {
      setAiBusy(false);
    }
  };

  const sendAiChat = (message: string) => {
    requireAi('The AI assistant needs a key.', () => void doSendAiChat(message));
  };

  const openEnhanceChat = (cellId: string) => {
    const cell = stateRef.current.notebook.cells.find((item) => item.id === cellId);
    requireAi('The AI assistant needs a key.', () => {
      setAiOpen(true);
      setAiDraft(cell?.source ? `\`\`\`${notebookLanguage}\n${cell.source}\n\`\`\`\n` : '');
    });
  };

  const doRunCellAi = async (cellId: string, task: AITask) => {
    const cell = stateRef.current.notebook.cells.find((item) => item.id === cellId);
    if (!cell) return;
    const requestId = (aiRequestIdsRef.current[cellId] ?? 0) + 1;
    aiRequestIdsRef.current[cellId] = requestId;
    setAiSuggestions((current) => ({ ...current, [cellId]: { task, status: 'loading', text: '' } }));
    dispatch({ type: 'SET_STATUS_TEXT', text: `${AI_TASK_NAMES[task]}…` });
    let next: AISuggestion;
    try {
      const response = await api.aiAction({
        notebookId: stateRef.current.notebook.id ?? 'unsaved',
        scope: 'cell',
        task,
        cellId,
        source: cell.source,
        notebookSource: earlierCellsContext(cellId),
        stderr: errorTextOf(cell),
        ...aiPayload(),
      });
      next = {
        task,
        status: response.status === 'ok' ? 'ok' : 'error',
        text: response.suggestion,
        code: response.code ?? null,
        errorKind: response.status === 'ok' ? null : response.errorKind ?? 'other',
      };
    } catch (error) {
      next = { task, status: 'error', text: (error as Error).message, errorKind: 'network' };
    }
    if (aiRequestIdsRef.current[cellId] !== requestId) return; // dismissed or superseded
    setAiSuggestions((current) => ({ ...current, [cellId]: next }));
    dispatch({ type: 'SET_STATUS_TEXT', text: next.status === 'ok' ? 'AI suggestion ready' : 'AI request failed' });
  };

  const runCellAi = (cellId: string, task: AITask) => {
    const cell = stateRef.current.notebook.cells.find((item) => item.id === cellId);
    if (!cell || cell.type !== 'code') return;
    requireAi(`${AI_TASK_NAMES[task]} needs a key.`, () => void doRunCellAi(cellId, task));
  };

  const dismissSuggestion = (cellId: string) => {
    aiRequestIdsRef.current[cellId] = (aiRequestIdsRef.current[cellId] ?? 0) + 1;
    setAiSuggestions((current) => {
      const { [cellId]: _removed, ...rest } = current;
      return rest;
    });
  };

  /** Replace a cell's code, remembering the old code for Undo. */
  const replaceCellSource = (cellId: string, source: string, label: string) => {
    const cell = stateRef.current.notebook.cells.find((item) => item.id === cellId);
    if (!cell || cell.source === source) return false;
    setCellUndo((current) => ({ ...current, [cellId]: { source: cell.source, after: source, label } }));
    dispatch({ type: 'SET_CELL_SOURCE', cellId, source });
    return true;
  };

  const undoCellChange = (cellId: string) => {
    const undo = cellUndo[cellId];
    if (!undo) return;
    dispatch({ type: 'SET_CELL_SOURCE', cellId, source: undo.source });
    setCellUndo((current) => {
      const { [cellId]: _removed, ...rest } = current;
      return rest;
    });
  };

  const applySuggestion = (cellId: string, code: string) => {
    if (replaceCellSource(cellId, code, 'AI suggestion')) {
      dismissSuggestion(cellId);
      dispatch({ type: 'SET_STATUS_TEXT', text: 'AI suggestion applied — run the cell to try it' });
    }
  };

  const applyHint = (cellId: string, hint: ErrorHint) => {
    const fix = hint.fix;
    if (!fix) return;
    if (fix.source != null) {
      if (replaceCellSource(cellId, fix.source, fix.label)) runCellFromUi(cellId);
    } else if (fix.action === 'pip-install' && fix.value) {
      void installPythonPackage(fix.value);
    } else if (fix.action === 'link-flags' && fix.value) {
      const options = stateRef.current.notebook.metadata.buildOptions ?? {};
      const flags = (options.linkFlags ?? '').split(/\s+/).filter(Boolean);
      if (!flags.includes(fix.value)) flags.push(fix.value);
      actions.setBuildOptions({ ...options, linkFlags: flags.join(' ') });
      runCellFromUi(cellId);
    }
  };

  const reviewNotebookWithAi = () => {
    requireAi('Reviewing the notebook needs a key.', () =>
      void doSendAiChat('Review this whole notebook: point out bugs, errors and risky code, cell by cell, with fixes.'),
    );
  };

  // Offline error explainer: when a cell's outputs change and contain an error, ask the
  // backend's rule-based explainer for hints (no AI key, no network beyond localhost).
  const hintLanguageRef = useRef(notebookLanguage);
  useEffect(() => {
    const seen = hintedOutputsRef.current;
    if (hintLanguageRef.current !== notebookLanguage) {
      hintLanguageRef.current = notebookLanguage;
      seen.clear();
      setErrorHints({});
    }
    const cells = state.notebook.cells;
    const liveIds = new Set(cells.map((cell) => cell.id));
    for (const id of [...seen.keys()]) if (!liveIds.has(id)) seen.delete(id);

    const cleared: string[] = [];
    for (const cell of cells) {
      if (cell.type !== 'code' || seen.get(cell.id) === cell.outputs) continue;
      seen.set(cell.id, cell.outputs);
      const failing = cell.outputs.filter(
        (output) => output.type === 'error' || (output.type === 'stderr' && (output.diagnostics?.length ?? 0) > 0),
      );
      if (!failing.length) {
        cleared.push(cell.id);
        continue;
      }
      const outputsAtRequest = cell.outputs;
      const sourceAtRequest = cell.source;
      void api
        .explainError({
          language: notebookLanguage,
          cellId: cell.id,
          source: cell.source,
          stderr: failing.map((output) => output.text).join('\n'),
          diagnostics: failing.flatMap((output) => output.diagnostics ?? []),
          otherSources: cells.filter((other) => other.id !== cell.id && other.type === 'code').map((other) => other.source),
        })
        .then((hints) => {
          if (hintedOutputsRef.current.get(cell.id) !== outputsAtRequest) return; // a newer run replaced them
          setErrorHints((current) => {
            if (hints.length) return { ...current, [cell.id]: { source: sourceAtRequest, hints } };
            if (!(cell.id in current)) return current;
            const { [cell.id]: _removed, ...rest } = current;
            return rest;
          });
        });
    }
    if (cleared.length) {
      setErrorHints((current) => {
        if (!cleared.some((id) => id in current)) return current;
        const next = { ...current };
        for (const id of cleared) delete next[id];
        return next;
      });
    }
  }, [state.notebook.cells, notebookLanguage]);

  const chatSuggestions = [
    'Why does the selected cell fail?',
    'Explain what this notebook does',
    `Write a ${LANGUAGE_LABELS[notebookLanguage]} cell that reads a list of numbers and prints the average`,
  ];

  const onDiagnosticClick = (diagnostic: ExecutionDiagnostic) => {
    if (diagnostic.cellId) {
      dispatch({ type: 'SELECT_CELL', cellId: diagnostic.cellId });
      window.setTimeout(() => document.getElementById(diagnostic.cellId ?? '')?.scrollIntoView({ block: 'center' }), 0);
    }
  };

  const stdinForAll = () =>
    stateRef.current.notebook.cells
      .filter((cell) => cell.type === 'code')
      .map((cell) => cellInputsRef.current[cell.id] ?? '')
      .filter((value) => value.length > 0)
      .join('\n');

  const changeLanguage = async (next: NotebookLanguage) => {
    const current = normalizeLanguage(stateRef.current.notebook.metadata.language);
    if (next === current) return;
    const hasCode = stateRef.current.notebook.cells.some((cell) => cell.type === 'code' && cell.source.trim());
    if (hasCode) {
      const ok = await askConfirm({
        title: `Switch this notebook to ${LANGUAGE_LABELS[next]}?`,
        message:
          `The code in its cells is not translated: ${LANGUAGE_LABELS[current]} code will not run as ${LANGUAGE_LABELS[next]}. ` +
          'Outputs are cleared and the current kernel is restarted.',
        confirmLabel: `Switch to ${LANGUAGE_LABELS[next]}`,
      });
      if (!ok) return;
    }
    Object.values(terminalSocketsRef.current).forEach((socket) => socket.close());
    terminalSocketsRef.current = {};
    setTerminals({});
    await actions.changeLanguage(next);
  };

  const installPythonPackage = async (preset?: string) => {
    const spec = (
      preset ??
      await askText({
        title: 'Install Python package',
        message: 'Adds a %pip install cell below the selected cell and runs it in this notebook\'s Python.',
        label: 'Package(s)',
        placeholder: 'numpy pandas matplotlib',
        confirmLabel: 'Install',
      })
    )?.trim();
    if (!spec) return;
    if (!PIP_SPEC.test(spec)) {
      dispatch({ type: 'SET_STATUS_TEXT', text: 'Package names may only use letters, digits and . _ - [ ] , < > = ! ~' });
      return;
    }
    dispatch({ type: 'ADD_CELL', cellType: 'code', afterId: stateRef.current.selectedCellId, source: `%pip install ${spec}` });
    const cellId = stateRef.current.selectedCellId;
    void actions.runCell(cellId, false, false, '');
  };

  const recheckToolchain = async () => {
    setCheckingToolchain(true);
    try {
      await actions.recheckToolchain();
    } finally {
      setCheckingToolchain(false);
    }
  };

  const bridge = window.codebook ?? window.cppbook;
  const checkForUpdates = async () => {
    if (!bridge?.checkForUpdates) return;
    dispatch({ type: 'SET_STATUS_TEXT', text: 'Checking for updates…' });
    try {
      const result = await bridge.checkForUpdates();
      const text =
        result.state === 'none'
          ? 'CodeBook is up to date'
          : result.state === 'ready'
          ? `Update ${result.version ?? ''} ready — restart to install`
          : result.state === 'available' || result.state === 'downloading'
          ? `Downloading update ${result.version ?? ''}`
          : result.message ?? 'Update check finished';
      dispatch({ type: 'SET_STATUS_TEXT', text });
    } catch (error) {
      dispatch({ type: 'SET_STATUS_TEXT', text: `Update check failed: ${(error as Error).message}` });
    }
  };

  const commands: PaletteCommand[] = useMemo(
    () => [
      { id: 'run-cell', label: 'Run Cell', group: 'Run', run: () => runCellFromUi(selectedCellId), disabled: running },
      { id: 'run-cell-next', label: 'Run Cell and Select Next', group: 'Run', run: () => runCellFromUi(selectedCellId, 'next'), disabled: running },
      { id: 'run-cell-insert', label: 'Run Cell and Insert Below', group: 'Run', run: () => runCellFromUi(selectedCellId, 'insert'), disabled: running },
      { id: 'run-all', label: 'Run All', group: 'Run', run: runAllFromUi, disabled: running },
      { id: 'stop', label: 'Stop Execution', group: 'Kernel', run: () => void actions.interrupt(), disabled: !running },
      { id: 'restart', label: 'Restart Kernel', group: 'Kernel', run: () => void actions.restartKernel() },
      { id: 'home', label: 'Go Home', group: 'View', run: () => dispatch({ type: 'SET_VIEW', view: 'home' }) },
      { id: 'learn', label: 'Open Learn (lessons with Alpha)', group: 'View', run: () => dispatch({ type: 'SET_VIEW', view: 'learn' }) },
      { id: 'new-notebook', label: 'New Notebook', group: 'File', run: () => setNewNotebookOpen(true) },
      { id: 'settings', label: 'Open Settings', group: 'View', run: () => setSettingsOpen(true) },
      { id: 'add-code', label: 'Add Code Cell', group: 'Edit', run: () => addCell('code') },
      { id: 'add-markdown', label: 'Add Markdown Cell', group: 'Edit', run: () => addCell('markdown') },
      { id: 'delete', label: 'Delete Cell', group: 'Edit', run: () => dispatch({ type: 'DELETE_CELL', cellId: selectedCellId }) },
      { id: 'move-up', label: 'Move Cell Up', group: 'Edit', run: () => dispatch({ type: 'MOVE_CELL', cellId: selectedCellId, direction: -1 }) },
      { id: 'move-down', label: 'Move Cell Down', group: 'Edit', run: () => dispatch({ type: 'MOVE_CELL', cellId: selectedCellId, direction: 1 }) },
      { id: 'save', label: 'Save Notebook', group: 'File', run: () => void actions.saveNotebook() },
      { id: 'save-as', label: 'Save As', group: 'File', run: () => void actions.saveAsNotebook() },
      { id: 'save-local', label: 'Save Notebook To Local File', group: 'File', run: () => void actions.saveNotebookToLocal() },
      { id: 'open-local', label: 'Open Local File', group: 'File', run: () => localFileInputRef.current?.click() },
      { id: 'rename', label: 'Rename Notebook', group: 'File', run: () => void actions.renameNotebook() },
      { id: 'export', label: `Export ${LANGUAGE_LABELS[notebookLanguage]} Source`, group: 'File', run: () => void actions.exportSource() },
      { id: 'export-pdf', label: 'Export PDF', group: 'File', run: () => void actions.exportPdf() },
      { id: 'export-cbnb', label: 'Export Notebook (.cbnb)', group: 'File', run: () => void actions.exportNotebookFile() },
      { id: 'export-ipynb', label: 'Export Jupyter Notebook (.ipynb)', group: 'File', run: () => void actions.exportIpynb() },
      ...ALL_LANGUAGES.filter((item) => item !== notebookLanguage).map((item) => ({
        id: `language-${item}`,
        label: `Change Notebook Language to ${LANGUAGE_LABELS[item]}`,
        group: 'Kernel',
        run: () => void changeLanguage(item),
        disabled: running,
      })),
      {
        id: 'build-settings',
        label: 'Build Settings (compiler flags)',
        group: 'Kernel',
        run: () => setBuildSettingsOpen(true),
        disabled: notebookLanguage === 'python',
      },
      {
        id: 'pip-install',
        label: 'Install Python Package…',
        group: 'Kernel',
        run: () => void installPythonPackage(),
        disabled: notebookLanguage !== 'python' || running,
      },
      { id: 'recheck-toolchain', label: 'Re-check Toolchain', group: 'Kernel', run: () => void recheckToolchain() },
      ...(bridge?.checkForUpdates
        ? [{ id: 'check-updates', label: 'Check for Updates', group: 'View', run: () => void checkForUpdates() }]
        : []),
      { id: 'clear', label: 'Clear Outputs', group: 'Edit', run: () => dispatch({ type: 'CLEAR_OUTPUTS' }) },
      { id: 'cell-to-code', label: 'Convert Cell To Code', group: 'Edit', run: () => dispatch({ type: 'SET_CELL_TYPE', cellId: selectedCellId, cellType: 'code' }) },
      { id: 'cell-to-markdown', label: 'Convert Cell To Markdown', group: 'Edit', run: () => dispatch({ type: 'SET_CELL_TYPE', cellId: selectedCellId, cellType: 'markdown' }) },
      { id: 'ai-fix-cell', label: 'AI: Fix Cell Error', group: 'AI', run: () => runCellAi(selectedCellId, 'fix') },
      { id: 'ai-explain-cell', label: 'AI: Explain Cell', group: 'AI', run: () => runCellAi(selectedCellId, 'explain') },
      { id: 'ai-optimize-cell', label: 'AI: Optimize Cell', group: 'AI', run: () => runCellAi(selectedCellId, 'optimize') },
      { id: 'ai-enhance-cell', label: 'AI: Improve Cell Style', group: 'AI', run: () => runCellAi(selectedCellId, 'enhance') },
      { id: 'ai-ask-cell', label: 'AI: Ask About This Cell in Chat', group: 'AI', run: () => openEnhanceChat(selectedCellId) },
      { id: 'ai-chat', label: 'AI: Open Chat', group: 'AI', run: () => setAiOpen(true) },
      { id: 'ai-scan-notebook', label: 'AI: Review Whole Notebook', group: 'AI', run: reviewNotebookWithAi },
      { id: 'ai-setup', label: 'AI: Set Up Key (guided)', group: 'AI', run: () => setAiSetup({ open: true, reason: null }) },
      {
        id: 'inspector',
        label: 'Toggle Variable Inspector',
        group: 'View',
        run: () => dispatch({ type: 'SET_UI', inspectorOpen: !state.inspectorOpen }),
        disabled: !variableInspectorEnabled,
      },
      ...state.notebooks.map((notebook) => ({
        id: `open-${notebook.id}`,
        label: `Open ${notebook.name}`,
        group: 'File',
        run: () => void actions.openNotebook(notebook.id),
      })),
    ],
    [actions, cellInputs, notebookLanguage, running, selectedCellId, settings.aiEnabled, settings.groqApiKey, settings.geminiApiKey, state.inspectorOpen, state.notebook.cells, state.notebooks],
  );

  const shellColumns =
    state.view === 'notebook'
      ? `minmax(0, 1fr)${aiOpen ? ` ${aiPanelWidth}px` : ''}${state.inspectorOpen && variableInspectorEnabled ? ' 280px' : ''}`
      : 'minmax(0, 1fr)';
  const autosaveLabel = state.saving ? 'Autosaving...' : state.dirty ? 'Autosave pending' : 'Autosaved';
  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void document.documentElement.requestFullscreen();
    }
  };
  const openNewNotebookDialog = () => setNewNotebookOpen(true);

  return (
    <div className="app-root">
      {state.view === 'notebook' ? (
        <Toolbar
          notebookName={state.notebook.metadata.name}
          notebookLanguage={state.notebook.metadata.language}
          kernel={state.kernel}
          dirty={state.dirty}
          saving={state.saving}
          running={running}
          minimap={state.minimap}
          theme={state.theme}
          variableInspectorEnabled={variableInspectorEnabled}
          inspectorOpen={state.inspectorOpen}
          expanded
          fullscreen={fullscreen}
          onNew={openNewNotebookDialog}
          onHome={() => dispatch({ type: 'SET_VIEW', view: 'home' })}
          onOpenPalette={() => dispatch({ type: 'SET_UI', paletteOpen: true })}
          onSave={() => void actions.saveNotebook()}
          onSaveAs={() => void actions.saveAsNotebook()}
          onSaveLocal={() => void actions.saveNotebookToLocal()}
          onRename={() => void actions.renameNotebook()}
          onImport={(file) => void actions.importFile(file)}
          onExportSource={() => void actions.exportSource()}
          onExportPdf={() => void actions.exportPdf()}
          onExportNotebook={() => void actions.exportNotebookFile()}
          onExportIpynb={() => void actions.exportIpynb()}
          onChangeLanguage={(language) => void changeLanguage(language)}
          onOpenBuildSettings={() => setBuildSettingsOpen(true)}
          onInstallPackage={() => void installPythonPackage()}
          paletteShortcut={settings.shortcuts.commandPalette}
          onRunCell={() => runCellFromUi(selectedCellId)}
          onRunAll={runAllFromUi}
          onStop={stopExecution}
          onRestart={() => void actions.restartKernel()}
          onClearOutputs={() => dispatch({ type: 'CLEAR_OUTPUTS' })}
          onToggleMinimap={() => dispatch({ type: 'SET_UI', minimap: !state.minimap })}
          onToggleInspector={() => dispatch({ type: 'SET_UI', inspectorOpen: !state.inspectorOpen })}
          onToggleFullscreen={toggleFullscreen}
          onOpenSettings={() => setSettingsOpen(true)}
          aiOpen={aiOpen}
          onToggleAi={() => (aiOpen ? setAiOpen(false) : requireAi('The AI assistant needs a key.', () => setAiOpen(true)))}
        />
      ) : null}

      <div className="min-h-0 flex-1" style={{ display: 'grid', gridTemplateColumns: shellColumns }}>
        {state.view === 'home' ? (
          <HomePage
            notebooks={state.notebooks}
            recentNotebookIds={state.recentNotebookIds}
            currentNotebook={state.notebook}
            compiler={state.kernel.compiler}
            onNew={openNewNotebookDialog}
            onOpenLocal={() => localFileInputRef.current?.click()}
            onOpenNotebook={(id) => void actions.openNotebook(id)}
            onRenameNotebook={(id) => void actions.renameNotebook(id)}
            onSaveCurrentLocal={() => void actions.saveNotebookToLocal()}
            onContinueCurrent={() => dispatch({ type: 'SET_VIEW', view: 'notebook' })}
            onOpenPalette={() => dispatch({ type: 'SET_UI', paletteOpen: true })}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenLearn={() => dispatch({ type: 'SET_VIEW', view: 'learn' })}
          />
        ) : state.view === 'learn' ? (
          <Suspense fallback={<div className="grid place-items-center text-sm text-[var(--text-secondary)]">Loading lessons…</div>}>
            <LearnPage
              theme={monacoTheme(state.theme)}
              onHome={() => dispatch({ type: 'SET_VIEW', view: 'home' })}
              askAi={learnAiReady ? askLearnAi : undefined}
              aiLabel={learnAiReady ? 'Your AI key + lessons + docs' : undefined}
              onSetupAi={() => setAiSetup({ open: true, reason: 'Add your own AI key and Alpha can answer any question, using the lesson, the official docs and your code.' })}
              onOpenNotebook={(id) => void actions.openNotebook(id)}
              onNotebooksChanged={() => void actions.refreshProject()}
            />
          </Suspense>
        ) : (
          <main className="min-w-0 overflow-auto bg-[var(--bg-base)] text-[var(--text-primary)]">
            <div className="mx-auto flex max-w-[1360px] flex-col gap-4 px-6 py-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 group">
                    <h1 className="truncate text-base font-semibold text-[var(--text-primary)]">{state.notebook.metadata.name}</h1>
                    <button
                      type="button"
                      onClick={() => void actions.renameNotebook()}
                      className="inline-flex items-center justify-center h-6 w-6 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition"
                      title="Rename notebook"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="truncate text-xs text-[var(--text-secondary)]">
                    {state.notebook.metadata.description || state.statusText}
                  </p>
                </div>
                
                <div className="flex flex-col items-end gap-0.5">
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer select-none transition-colors">
                    <input
                      type="checkbox"
                      className="accent-indigo-500 rounded cursor-pointer"
                      checked={state.continueOnError}
                      onChange={(event) => dispatch({ type: 'SET_CONTINUE_ON_ERROR', value: event.target.checked })}
                    />
                    Continue on error
                  </label>
                  <span className="text-[11px] text-[var(--text-secondary)] opacity-80 font-medium select-none">
                    {autosaveLabel}
                  </span>
                </div>
              </div>

              <ToolchainNotice
                language={notebookLanguage}
                toolchain={state.kernel.toolchain}
                checking={checkingToolchain}
                onRecheck={() => void recheckToolchain()}
              />

              {state.notebook.cells.map((cell, index) => (
                <div id={cell.id} key={`${cell.id}-${index}`}>
                  <NotebookCell
                    cell={cell}
                    index={index}
                    cellNumber={cellNumber}
                    selected={cell.id === selectedCell?.id}
                    minimap={state.minimap}
                    theme={monacoTheme(state.theme)}
                    running={running}
                    notebookLanguage={state.notebook.metadata.language}
                    onSelect={() => dispatch({ type: 'SELECT_CELL', cellId: cell.id })}
                    onChange={(source) => dispatch({ type: 'SET_CELL_SOURCE', cellId: cell.id, source })}
                    stdin={cellInputs[cell.id] ?? ''}
                    readsStdin={cell.type === 'code' && sourceReadsStdin(cell.source, state.notebook.metadata.language)}
                    inputPrompt={promptFromSource(cell.source, state.notebook.metadata.language)}
                    terminal={terminals[cell.id]}
                    terminalInput={terminalInputs[cell.id] ?? ''}
                    onStdinChange={(value) => setCellInputs((current) => ({ ...current, [cell.id]: value }))}
                    onRun={() => runCellFromUi(cell.id)}
                    onRunAndAdvance={() => runCellFromUi(cell.id, 'next')}
                    onRunAndInsert={() => runCellFromUi(cell.id, 'insert')}
                    onOpenPalette={() => dispatch({ type: 'SET_UI', paletteOpen: true })}
                    shortcuts={settings.shortcuts}
                    onSubmitStdin={() => void actions.runCell(cell.id, false, false, cellInputs[cell.id] ?? '')}
                    onTerminalInputChange={(value) => setTerminalInputs((current) => ({ ...current, [cell.id]: value }))}
                    onTerminalInputSubmit={() => sendTerminalInput(cell.id)}
                    onTerminalInterrupt={() => interruptCell(cell.id)}
                    onAddCode={() => addCell('code', cell.id)}
                    onAddMarkdown={() => addCell('markdown', cell.id)}
                    onDelete={() => dispatch({ type: 'DELETE_CELL', cellId: cell.id })}
                    onDuplicate={() => dispatch({ type: 'DUPLICATE_CELL', cellId: cell.id })}
                    onMoveUp={() => dispatch({ type: 'MOVE_CELL', cellId: cell.id, direction: -1 })}
                    canMoveUp={index > 0}
                    onMoveDown={() => dispatch({ type: 'MOVE_CELL', cellId: cell.id, direction: 1 })}
                    canMoveDown={index < state.notebook.cells.length - 1}
                    onClearOutput={() => dispatch({ type: 'CLEAR_OUTPUTS', cellId: cell.id })}
                    onToggleType={() =>
                      dispatch({
                        type: 'SET_CELL_TYPE',
                        cellId: cell.id,
                        cellType: cell.type === 'code' ? 'markdown' : 'code',
                      })
                    }
                    onEnhanceWithAi={() => runCellAi(cell.id, 'enhance')}
                    aiEnabled
                    assist={
                      cell.type === 'code' ? (
                        <CellAssist
                          hints={errorHints[cell.id]?.hints}
                          hintsCurrent={errorHints[cell.id]?.source === cell.source}
                          hasError={hasErrorOutput(cell)}
                          source={cell.source}
                          suggestion={aiSuggestions[cell.id]}
                          undo={cellUndo[cell.id]?.after === cell.source ? cellUndo[cell.id] : null}
                          running={running}
                          onApplyHint={(hint) => applyHint(cell.id, hint)}
                          onAskAi={(task) => runCellAi(cell.id, task)}
                          onApplySuggestion={(code) => applySuggestion(cell.id, code)}
                          onDismissSuggestion={() => dismissSuggestion(cell.id)}
                          onUndo={() => undoCellChange(cell.id)}
                          onOpenSetup={() => setAiSetup({ open: true, reason: null })}
                        />
                      ) : null
                    }
                    smoothCaret={settings.smoothCaret}
                    onEditMarkdown={() => dispatch({ type: 'SET_CELL_TYPE', cellId: cell.id, cellType: 'code' })}
                    onDiagnosticClick={onDiagnosticClick}
                  />
                </div>
              ))}
            </div>
          </main>
        )}

        {state.view === 'notebook' && aiOpen ? (
          <AIChatPanel
            open={aiOpen}
            busy={aiBusy}
            messages={aiMessages}
            draft={aiDraft}
            onDraftChange={setAiDraft}
            width={aiPanelWidth}
            onWidthChange={setAiPanelWidth}
            onClose={() => setAiOpen(false)}
            onSend={(message) => {
              setAiDraft('');
              sendAiChat(message);
            }}
            onApplyCode={
              selectedCell?.type === 'code'
                ? (code) => {
                    if (replaceCellSource(selectedCell.id, code, 'AI chat code')) {
                      dispatch({ type: 'SET_STATUS_TEXT', text: `Cell ${selectedIndex + 1} replaced — Undo is under the cell` });
                    }
                  }
                : undefined
            }
            applyLabel={`Replace cell ${selectedIndex + 1}`}
            onInsertCode={(code) => addCell('code', selectedCellId, code)}
            onOpenSetup={() => setAiSetup({ open: true, reason: null })}
            suggestions={chatSuggestions}
          />
        ) : null}

        {state.view === 'notebook' && state.inspectorOpen && variableInspectorEnabled ? (
          <VariableInspector variables={state.variables} />
        ) : null}
      </div>

      <input
        ref={localFileInputRef}
        className="hidden"
        type="file"
        accept={IMPORT_ACCEPT}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void actions.importFile(file);
          event.target.value = '';
        }}
      />

      <CommandPalette
        open={state.paletteOpen}
        commands={commands}
        onClose={() => dispatch({ type: 'SET_UI', paletteOpen: false })}
      />

      <SettingsPanel
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onChange={setSettings}
        keyStorage={keyStorage}
        onOpenAISetup={() => {
          setSettingsOpen(false);
          setAiSetup({ open: true, reason: null });
        }}
      />

      <AISetupDialog
        open={aiSetup.open}
        reason={aiSetup.reason}
        keys={{ groq: settings.groqApiKey, gemini: settings.geminiApiKey }}
        keyStorage={keyStorage}
        onClose={() => {
          pendingAiRef.current = null;
          setAiSetup({ open: false });
        }}
        onComplete={completeAiSetup}
      />

      <BuildSettingsDialog
        open={buildSettingsOpen}
        language={notebookLanguage}
        options={state.notebook.metadata.buildOptions}
        onClose={() => setBuildSettingsOpen(false)}
        onSave={(options) => {
          actions.setBuildOptions(options);
          setBuildSettingsOpen(false);
        }}
      />

      <DialogHost />

      <NewNotebookDialog
        open={newNotebookOpen}
        onClose={() => setNewNotebookOpen(false)}
        onCreate={(values) => {
          actions.newNotebook(values);
          setNewNotebookOpen(false);
        }}
      />
    </div>
  );
}
