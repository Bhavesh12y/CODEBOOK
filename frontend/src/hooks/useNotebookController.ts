import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';

import { api } from '../services/api';
import type {
  BuildOptions,
  CellOutput,
  ExecuteAllResponse,
  CellStatus,
  CellType,
  ExecutionResult,
  KernelState,
  Notebook,
  NotebookCell,
  NotebookLanguage,
  NotebookSummary,
  ProjectFile,
  VariableSnapshot,
  AppView,
  AppTheme,
} from '../types/notebook';
import { createCell, createNotebook, downloadText, ensureAtLeastOneCell, nextCellId, saveNotebookFile } from '../utils/notebook';
import { fileStem, normalizeLanguage, SOURCE_EXTENSIONS } from '../utils/language';
import { readStored, readStoredJson, writeStored, writeStoredJson } from '../utils/storage';
import { askText } from '../utils/dialogs';

interface NotebookState {
  notebook: Notebook;
  view: AppView;
  theme: AppTheme;
  selectedCellId: string;
  kernel: KernelState;
  notebooks: NotebookSummary[];
  projectFiles: ProjectFile[];
  sidebarOpen: boolean;
  inspectorOpen: boolean;
  paletteOpen: boolean;
  minimap: boolean;
  dirty: boolean;
  saving: boolean;
  runningCellId: string | null;
  runAllActive: boolean;
  continueOnError: boolean;
  stdin: string;
  statusText: string;
  recentNotebookIds: string[];
  variables: VariableSnapshot[];
  /** Incremented on every change to ``notebook``; lets saves detect edits made while in flight. */
  revision: number;
}

type Action =
  | { type: 'SET_NOTEBOOK'; notebook: Notebook; selectedCellId?: string; dirty?: boolean }
  | { type: 'SET_VIEW'; view: AppView }
  | { type: 'SET_THEME'; theme: AppTheme }
  | { type: 'SET_NOTEBOOK_NAME'; name: string; id?: string | null }
  | { type: 'SET_LANGUAGE'; language: NotebookLanguage }
  | { type: 'SET_BUILD_OPTIONS'; options: BuildOptions | null }
  | { type: 'SET_CELL_SOURCE'; cellId: string; source: string }
  | { type: 'SET_CELL_TYPE'; cellId: string; cellType: CellType }
  | { type: 'ADD_CELL'; cellType: CellType; afterId?: string; source?: string; cell?: NotebookCell }
  | { type: 'DELETE_CELL'; cellId: string; replacement?: NotebookCell }
  | { type: 'DUPLICATE_CELL'; cellId: string; newId?: string }
  | { type: 'SAVE_COMPLETED'; revision: number; saved: Notebook }
  | { type: 'MOVE_CELL'; cellId: string; direction: -1 | 1 }
  | { type: 'SELECT_CELL'; cellId: string }
  | { type: 'SET_CELL_STATUS'; cellId: string; status: CellStatus; executionTime?: number | null }
  | { type: 'SET_CELL_OUTPUT'; cellId: string; outputs: CellOutput[]; result?: ExecutionResult }
  | { type: 'CLEAR_OUTPUTS'; cellId?: string }
  | { type: 'SET_KERNEL'; kernel: Partial<KernelState> }
  | { type: 'SET_NOTEBOOKS'; notebooks: NotebookSummary[] }
  | { type: 'SET_PROJECT_FILES'; projectFiles: ProjectFile[] }
  | { type: 'SET_UI'; sidebarOpen?: boolean; inspectorOpen?: boolean; paletteOpen?: boolean; minimap?: boolean }
  | { type: 'SET_DIRTY'; dirty: boolean }
  | { type: 'SET_SAVING'; saving: boolean }
  | { type: 'SET_RUNNING'; cellId: string | null; runAllActive?: boolean }
  | { type: 'SET_CONTINUE_ON_ERROR'; value: boolean }
  | { type: 'SET_STDIN'; value: string }
  | { type: 'SET_STATUS_TEXT'; text: string }
  | { type: 'SET_RECENT'; ids: string[] }
  | { type: 'SET_VARIABLES'; variables: VariableSnapshot[] };

const initialNotebook = createNotebook();

const initialState: NotebookState = {
  notebook: initialNotebook,
  view: 'home',
  theme: 'midnight',
  selectedCellId: initialNotebook.cells[0].id,
  kernel: { status: 'ready', toolchain: null, compiler: null },
  notebooks: [],
  projectFiles: [],
  sidebarOpen: true,
  inspectorOpen: false,
  paletteOpen: false,
  minimap: false,
  dirty: true,
  saving: false,
  runningCellId: null,
  runAllActive: false,
  continueOnError: false,
  stdin: '',
  statusText: 'Ready',
  recentNotebookIds: [],
  variables: [],
  revision: 0,
};

function reducer(state: NotebookState, action: Action): NotebookState {
  const next = baseReducer(state, action);
  if (next !== state && next.notebook !== state.notebook && action.type !== 'SAVE_COMPLETED') {
    return { ...next, revision: state.revision + 1 };
  }
  return next;
}

function baseReducer(state: NotebookState, action: Action): NotebookState {
  switch (action.type) {
    case 'SET_NOTEBOOK': {
      const notebook = ensureAtLeastOneCell(action.notebook);
      return {
        ...state,
        notebook,
        view: 'notebook',
        selectedCellId: action.selectedCellId ?? notebook.cells[0].id,
        dirty: action.dirty ?? false,
        statusText: 'Ready',
      };
    }
    case 'SET_VIEW':
      return { ...state, view: action.view };
    case 'SET_THEME':
      return { ...state, theme: action.theme };
    case 'SET_NOTEBOOK_NAME':
      return {
        ...state,
        dirty: action.id === undefined ? true : false,
        notebook: {
          ...state.notebook,
          id: action.id === undefined ? state.notebook.id : action.id,
          metadata: { ...state.notebook.metadata, name: action.name },
        },
      };
    case 'SET_LANGUAGE':
      if (normalizeLanguage(state.notebook.metadata.language) === action.language) return state;
      // Outputs and committed state belong to the old language's kernel.
      return {
        ...state,
        dirty: true,
        variables: [],
        notebook: {
          ...state.notebook,
          metadata: { ...state.notebook.metadata, language: action.language },
          cells: state.notebook.cells.map((cell) =>
            cell.type === 'code'
              ? { ...cell, outputs: [], status: 'idle', executionTime: null, executionCount: null }
              : cell,
          ),
        },
      };
    case 'SET_BUILD_OPTIONS': {
      const options = action.options && Object.values(action.options).some((value) => value) ? action.options : null;
      return {
        ...state,
        dirty: true,
        notebook: {
          ...state.notebook,
          metadata: { ...state.notebook.metadata, buildOptions: options },
          // Different flags may change what the earlier cells do.
          cells: state.notebook.cells.map((cell) =>
            cell.type === 'code' && cell.status === 'success' ? { ...cell, status: 'idle' } : cell,
          ),
        },
      };
    }
    case 'SET_CELL_SOURCE':
      return {
        ...state,
        dirty: true,
        notebook: {
          ...state.notebook,
          cells: state.notebook.cells.map((cell) =>
            cell.id === action.cellId
              ? {
                  ...cell,
                  source: action.source,
                  // Editing invalidates committed notebook state for this cell.
                  status: cell.status === 'success' ? 'idle' : cell.status,
                  executionCount: cell.status === 'success' ? null : cell.executionCount,
                }
              : cell,
          ),
        },
      };
    case 'SET_CELL_TYPE':
      return {
        ...state,
        dirty: true,
        notebook: {
          ...state.notebook,
          cells: state.notebook.cells.map((cell) =>
            cell.id === action.cellId
              ? {
                  ...cell,
                  type: action.cellType,
                  outputs: [],
                  status: 'idle',
                  executionTime: null,
                }
              : cell,
          ),
        },
      };
    case 'ADD_CELL': {
      const cell = action.cell ?? createCell(action.cellType, action.source ?? '');
      const index = action.afterId
        ? state.notebook.cells.findIndex((item) => item.id === action.afterId)
        : state.notebook.cells.length - 1;
      const cells = [...state.notebook.cells];
      cells.splice(Math.max(index + 1, 0), 0, cell);
      return { ...state, notebook: { ...state.notebook, cells }, selectedCellId: cell.id, dirty: true };
    }
    case 'DELETE_CELL': {
      if (state.notebook.cells.length === 1) {
        const replacement = action.replacement ?? createCell('code');
        return {
          ...state,
          notebook: { ...state.notebook, cells: [replacement] },
          selectedCellId: replacement.id,
          dirty: true,
        };
      }
      const index = state.notebook.cells.findIndex((cell) => cell.id === action.cellId);
      const cells = state.notebook.cells.filter((cell) => cell.id !== action.cellId);
      const selectedCellId =
        state.selectedCellId === action.cellId ? cells[Math.max(0, index - 1)]?.id ?? cells[0].id : state.selectedCellId;
      return { ...state, notebook: { ...state.notebook, cells }, selectedCellId, dirty: true };
    }
    case 'DUPLICATE_CELL': {
      const index = state.notebook.cells.findIndex((cell) => cell.id === action.cellId);
      if (index < 0) return state;
      const source = state.notebook.cells[index];
      const duplicate: NotebookCell = {
        ...source,
        id: action.newId ?? `cell-${crypto.randomUUID()}`,
        outputs: [],
        executionCount: null,
        executionTime: null,
        status: 'idle',
      };
      const cells = [...state.notebook.cells];
      cells.splice(index + 1, 0, duplicate);
      return { ...state, notebook: { ...state.notebook, cells }, selectedCellId: duplicate.id, dirty: true };
    }
    case 'MOVE_CELL': {
      const index = state.notebook.cells.findIndex((cell) => cell.id === action.cellId);
      const target = index + action.direction;
      
      if (index < 0 || target < 0 || target >= state.notebook.cells.length) return state;
      
      const cells = [...state.notebook.cells];
      
      const temp = cells[index];
      cells[index] = cells[target];
      cells[target] = temp;
      // Reordering changes what gets replayed before each cell.
      for (const position of [index, target]) {
        const moved = cells[position];
        if (moved.type === 'code' && moved.status === 'success') {
          cells[position] = { ...moved, status: 'idle' };
        }
      }

      return { 
        ...state, 
        notebook: { ...state.notebook, cells }, 
        dirty: true 
      };
    }
    case 'SAVE_COMPLETED': {
      // Only adopt server-assigned identity/timestamps.  Never replace the
      // cells: the user may have typed while the request was in flight.
      const unchanged = state.revision === action.revision;
      return {
        ...state,
        dirty: unchanged ? false : state.dirty,
        notebook: {
          ...state.notebook,
          id: action.saved.id,
          version: action.saved.version,
          metadata: {
            ...state.notebook.metadata,
            createdAt: action.saved.metadata.createdAt,
            updatedAt: action.saved.metadata.updatedAt,
            ...(unchanged ? { name: action.saved.metadata.name } : {}),
          },
        },
      };
    }
    case 'SELECT_CELL':
      return { ...state, selectedCellId: action.cellId };
    case 'SET_CELL_STATUS':
      return {
        ...state,
        notebook: {
          ...state.notebook,
          cells: state.notebook.cells.map((cell) =>
            cell.id === action.cellId
              ? { ...cell, status: action.status, executionTime: action.executionTime ?? cell.executionTime }
              : cell,
          ),
        },
      };
    case 'SET_CELL_OUTPUT':
      return {
        ...state,
        variables: action.result?.variables ?? state.variables,
        notebook: {
          ...state.notebook,
          cells: state.notebook.cells.map((cell) =>
            cell.id === action.cellId
              ? {
                  ...cell,
                  outputs: action.outputs,
                  status: action.result?.status ?? cell.status,
                  executionTime: action.result?.executionTime ?? cell.executionTime,
                  executionCount:
                    action.result?.status === 'success' ? (cell.executionCount ?? 0) + 1 : cell.executionCount,
                }
              : cell,
          ),
        },
      };
    case 'CLEAR_OUTPUTS':
      return {
        ...state,
        dirty: true,
        notebook: {
          ...state.notebook,
          cells: state.notebook.cells.map((cell) =>
            !action.cellId || cell.id === action.cellId
              ? { ...cell, outputs: [], status: 'idle', executionTime: null }
              : cell,
          ),
        },
      };
    case 'SET_KERNEL':
      return { ...state, kernel: { ...state.kernel, ...action.kernel } };
    case 'SET_NOTEBOOKS':
      return { ...state, notebooks: action.notebooks };
    case 'SET_PROJECT_FILES':
      return { ...state, projectFiles: action.projectFiles };
    case 'SET_UI': {
      const { type: _type, ...ui } = action;
      return { ...state, ...ui };
    }
    case 'SET_DIRTY':
      return { ...state, dirty: action.dirty };
    case 'SET_SAVING':
      return { ...state, saving: action.saving };
    case 'SET_RUNNING':
      return {
        ...state,
        runningCellId: action.cellId,
        runAllActive: action.runAllActive ?? state.runAllActive,
        kernel: { ...state.kernel, status: action.cellId ? 'running' : 'ready' },
      };
    case 'SET_CONTINUE_ON_ERROR':
      return { ...state, continueOnError: action.value };
    case 'SET_STDIN':
      return { ...state, stdin: action.value };
    case 'SET_STATUS_TEXT':
      return { ...state, statusText: action.text };
    case 'SET_RECENT':
      return { ...state, recentNotebookIds: action.ids };
    case 'SET_VARIABLES':
      return { ...state, variables: action.variables };
    default:
      return state;
  }
}

export function outputsFromResult(result: ExecutionResult): CellOutput[] {
  const outputs: CellOutput[] = [];
  for (const notice of result.notices ?? []) {
    if (notice) outputs.push({ type: 'notice', text: notice });
  }
  if (result.stdout) outputs.push({ type: 'stdout', text: result.stdout });
  for (const display of result.displays ?? []) {
    outputs.push({ type: 'display', text: display.text ?? '', mime: display.mime, data: display.data });
  }
  if (result.stderr) {
    outputs.push({
      type: result.status === 'success' ? 'stderr' : 'error',
      text: result.stderr,
      diagnostics: result.diagnostics,
    });
  }
  if (!result.stdout && !result.stderr && result.message && result.status !== 'success') {
    outputs.push({ type: 'error', text: result.message, diagnostics: result.diagnostics });
  }
  return outputs;
}

function withGeneratedIds(action: Action): Action {
  // Keep the reducer pure/deterministic (it runs twice: eagerly for stateRef
  // and inside React), so random ids are created here, once.
  if (action.type === 'ADD_CELL' && !action.cell) {
    return { ...action, cell: createCell(action.cellType, action.source ?? '') };
  }
  if (action.type === 'DELETE_CELL' && !action.replacement) {
    return { ...action, replacement: createCell('code') };
  }
  if (action.type === 'SET_NOTEBOOK') {
    return { ...action, notebook: ensureAtLeastOneCell(action.notebook) };
  }
  if (action.type === 'DUPLICATE_CELL' && !action.newId) {
    return { ...action, newId: `cell-${crypto.randomUUID()}` };
  }
  return action;
}

const MARKDOWN_RESULT: ExecutionResult = {
  status: 'success',
  stdout: '',
  stderr: '',
  exitCode: 0,
  executionTime: 0.001,
  diagnostics: [],
  variables: [],
  message: null,
};

export interface RunAllOptions {
  /** Returns true when the cell reads stdin and must run interactively. */
  needsInteractive?: (cell: NotebookCell) => boolean;
  /** Runs a cell in the interactive terminal; resolves with success. */
  runInteractive?: (cellId: string) => Promise<boolean>;
}

export function useNotebookController() {
  const [state, rawDispatch] = useReducer(reducer, initialState);
  const abortRef = useRef<AbortController | null>(null);
  const runAllCancelledRef = useRef(false);
  const stateRef = useRef(state);

  // stateRef is updated synchronously on every dispatch, so async actions
  // (run all, autosave) never read a stale notebook between renders.
  const dispatch = useCallback((action: Action) => {
    const prepared = withGeneratedIds(action);
    stateRef.current = reducer(stateRef.current, prepared);
    rawDispatch(prepared);
  }, []);

  const language = () => normalizeLanguage(stateRef.current.notebook.metadata.language);

  const refreshProject = useCallback(async () => {
    const notebooks = await api.notebooks();
    dispatch({ type: 'SET_NOTEBOOKS', notebooks });
  }, [dispatch]);

  const loadToolchain = useCallback(
    async (lang: string, refresh = false) => {
      const toolchain = await api.toolchain(lang, refresh);
      dispatch({
        type: 'SET_KERNEL',
        kernel: {
          status: toolchain.available ? 'ready' : 'error',
          toolchain,
          compiler: toolchain,
          message: toolchain.available ? 'Ready' : toolchain.error ?? 'Toolchain unavailable',
        },
      });
    },
    [dispatch],
  );

  useEffect(() => {
    dispatch({ type: 'SET_RECENT', ids: readStoredJson<string[]>('recent', []) });
    const storedTheme = readStored('theme');
    if (storedTheme) {
      dispatch({ type: 'SET_THEME', theme: storedTheme as AppTheme });
    }
    refreshProject().catch((error: Error) => {
      dispatch({ type: 'SET_STATUS_TEXT', text: error.message });
      dispatch({ type: 'SET_KERNEL', kernel: { status: 'error', message: error.message } });
    });
  }, [dispatch, refreshProject]);

  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
    writeStored('theme', state.theme);
  }, [state.theme]);

  useEffect(() => {
    loadToolchain(state.notebook.metadata.language || 'cpp').catch((error: Error) => {
      dispatch({ type: 'SET_KERNEL', kernel: { status: 'error', message: error.message } });
    });
  }, [dispatch, loadToolchain, state.notebook.metadata.language]);

  const addRecent = useCallback(
    (id: string | null | undefined) => {
      if (!id) return;
      const ids = [id, ...stateRef.current.recentNotebookIds.filter((item) => item !== id)].slice(0, 8);
      writeStoredJson('recent', ids);
      dispatch({ type: 'SET_RECENT', ids });
    },
    [dispatch],
  );

  const saveNotebook = useCallback(async () => {
    const snapshot = stateRef.current.notebook;
    const revision = stateRef.current.revision;
    dispatch({ type: 'SET_SAVING', saving: true });
    try {
      const saved = snapshot.id ? await api.updateNotebook(snapshot.id, snapshot) : await api.createNotebook(snapshot);
      dispatch({ type: 'SAVE_COMPLETED', revision, saved });
      addRecent(saved.id);
      dispatch({ type: 'SET_STATUS_TEXT', text: 'Saved' });
      void refreshProject().catch(() => undefined);
      return { ...stateRef.current.notebook };
    } catch (error) {
      dispatch({ type: 'SET_STATUS_TEXT', text: `Save failed: ${(error as Error).message}` });
      throw error;
    } finally {
      dispatch({ type: 'SET_SAVING', saving: false });
    }
  }, [addRecent, dispatch, refreshProject]);

  useEffect(() => {
    if (!state.dirty || !state.notebook.id || state.saving || state.runningCellId) {
      return;
    }
    // Honour the "Autosave" toggle from the settings panel (default on).
    if (readStoredJson<{ autosave?: boolean }>('settings', {}).autosave === false) {
      return;
    }
    const handle = window.setTimeout(() => {
      void saveNotebook().catch(() => undefined);
    }, 1200);
    return () => window.clearTimeout(handle);
  }, [saveNotebook, state.dirty, state.notebook, state.saving, state.runningCellId]);

  const saveAsNotebook = useCallback(async () => {
    const name = (
      await askText({ title: 'Save notebook as', label: 'Name', defaultValue: stateRef.current.notebook.metadata.name, confirmLabel: 'Save' })
    )?.trim();
    if (!name) return;
    const notebook = {
      ...stateRef.current.notebook,
      id: null,
      metadata: { ...stateRef.current.notebook.metadata, name },
    };
    dispatch({ type: 'SET_SAVING', saving: true });
    try {
      const saved = await api.createNotebook(notebook);
      dispatch({ type: 'SET_NOTEBOOK', notebook: { ...stateRef.current.notebook, id: saved.id, metadata: saved.metadata }, selectedCellId: stateRef.current.selectedCellId, dirty: false });
      addRecent(saved.id);
      await refreshProject();
      dispatch({ type: 'SET_STATUS_TEXT', text: 'Saved' });
    } finally {
      dispatch({ type: 'SET_SAVING', saving: false });
    }
  }, [addRecent, dispatch, refreshProject]);

  const openNotebook = useCallback(
    async (id: string) => {
      const notebook = await api.notebook(id);
      dispatch({ type: 'SET_NOTEBOOK', notebook, dirty: false });
      addRecent(notebook.id);
      dispatch({ type: 'SET_STATUS_TEXT', text: `Opened ${notebook.metadata.name}` });
    },
    [addRecent, dispatch],
  );

  const newNotebook = useCallback(
    (options?: { name?: string; description?: string; language?: string }) => {
      const name = options?.name?.trim() || 'Untitled';
      const description = options?.description?.trim() ?? '';
      const notebook = createNotebook(name, normalizeLanguage(options?.language), description);
      dispatch({ type: 'SET_NOTEBOOK', notebook, selectedCellId: notebook.cells[0].id, dirty: true });
    },
    [dispatch],
  );

  const renameNotebook = useCallback(
    async (id?: string) => {
      const current = stateRef.current.notebook;
      const targetId = id ?? current.id ?? undefined;
      const currentName = id
        ? stateRef.current.notebooks.find((notebook) => notebook.id === id)?.name ?? current.metadata.name
        : current.metadata.name;
      const name = (await askText({ title: 'Rename notebook', label: 'Name', defaultValue: currentName, confirmLabel: 'Rename' }))?.trim();
      if (!name) return;

      if (targetId) {
        const renamed = await api.renameNotebook(targetId, name);
        if (stateRef.current.notebook.id === targetId) {
          dispatch({ type: 'SET_NOTEBOOK_NAME', name: renamed.metadata.name, id: renamed.id });
        }
        addRecent(renamed.id);
        await refreshProject();
        dispatch({ type: 'SET_STATUS_TEXT', text: `Renamed to ${renamed.metadata.name}` });
      } else {
        dispatch({ type: 'SET_NOTEBOOK_NAME', name });
        dispatch({ type: 'SET_STATUS_TEXT', text: `Renamed to ${name}` });
      }
    },
    [addRecent, dispatch, refreshProject],
  );

  const importFile = useCallback(
    async (file: File) => {
      const notebook = await api.importFile(file);
      dispatch({ type: 'SET_NOTEBOOK', notebook, dirty: false });
      addRecent(notebook.id);
      await refreshProject();
    },
    [addRecent, dispatch, refreshProject],
  );

  const ensureSaved = useCallback(async () => {
    const current = stateRef.current.notebook;
    if (current.id && !stateRef.current.dirty) return current;
    return saveNotebook();
  }, [saveNotebook]);

  const exportSource = useCallback(async () => {
    const saved = await ensureSaved();
    if (!saved?.id) return;
    const lang = normalizeLanguage(saved.metadata.language);
    const source = await api.exportSource(saved.id);
    const { ext, mime } = SOURCE_EXTENSIONS[lang];
    // A public Java class must live in a file of the same name.
    const filename = lang === 'java' ? 'Main.java' : `${fileStem(saved.metadata.name, saved.id)}.${ext}`;
    downloadText(filename, source, mime);
  }, [ensureSaved]);

  const exportIpynb = useCallback(async () => {
    const saved = await ensureSaved();
    if (!saved?.id) return;
    const source = await api.exportIpynb(saved.id);
    downloadText(`${fileStem(saved.metadata.name, saved.id)}.ipynb`, source, 'application/x-ipynb+json');
  }, [ensureSaved]);

  const exportPdf = useCallback(async () => {
    const saved = await ensureSaved();
    if (!saved?.id) return;
    const blob = await api.exportPdf(saved.id);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${fileStem(saved.metadata.name, saved.id)}.pdf`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [ensureSaved]);

  const exportNotebookFile = useCallback(async () => {
    const saved = await ensureSaved();
    if (!saved?.id) return;
    const source = await api.exportNotebookFile(saved.id);
    downloadText(`${fileStem(saved.metadata.name, saved.id)}.cbnb`, source, 'application/json');
  }, [ensureSaved]);

  const saveNotebookToLocal = useCallback(async () => {
    await saveNotebookFile(stateRef.current.notebook);
    dispatch({ type: 'SET_STATUS_TEXT', text: 'Notebook saved to local file' });
  }, [dispatch]);

  const renderMarkdownCell = useCallback(
    (cell: NotebookCell) => {
      dispatch({ type: 'SET_CELL_OUTPUT', cellId: cell.id, outputs: [{ type: 'markdown', text: cell.source }], result: MARKDOWN_RESULT });
    },
    [dispatch],
  );

  const runCell = useCallback(
    async (cellId: string, selectNext = false, insertBelow = false, stdinOverride?: string) => {
      const notebook = stateRef.current.notebook;
      const cell = notebook.cells.find((item) => item.id === cellId);
      if (!cell) return null;
      if (cell.type === 'markdown') {
        renderMarkdownCell(cell);
        if (selectNext) {
          const next = nextCellId(stateRef.current.notebook.cells, cellId);
          if (next) dispatch({ type: 'SELECT_CELL', cellId: next });
        }
        return MARKDOWN_RESULT;
      }
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      dispatch({ type: 'SET_RUNNING', cellId });
      dispatch({ type: 'SET_CELL_STATUS', cellId, status: 'running' });
      dispatch({ type: 'SET_STATUS_TEXT', text: `Running cell ${notebook.cells.findIndex((item) => item.id === cellId) + 1}` });
      try {
        const result = await api.execute(notebook, cellId, controller.signal, stdinOverride ?? stateRef.current.stdin);
        dispatch({ type: 'SET_CELL_OUTPUT', cellId, outputs: outputsFromResult(result), result });
        dispatch({ type: 'SET_STATUS_TEXT', text: result.status === 'success' ? 'Ready' : result.message ?? result.status });
        if (insertBelow) {
          dispatch({ type: 'ADD_CELL', cellType: 'code', afterId: cellId });
        } else if (selectNext) {
          const next = nextCellId(stateRef.current.notebook.cells, cellId);
          if (next) dispatch({ type: 'SELECT_CELL', cellId: next });
        }
        return result;
      } catch (error) {
        if ((error as Error).name === 'AbortError') {
          dispatch({ type: 'SET_CELL_STATUS', cellId, status: 'stopped' });
        } else {
          const result: ExecutionResult = {
            status: 'error',
            stdout: '',
            stderr: (error as Error).message,
            exitCode: null,
            executionTime: 0,
            diagnostics: [],
            variables: [],
            message: 'Backend Error',
          };
          dispatch({ type: 'SET_CELL_OUTPUT', cellId, outputs: outputsFromResult(result), result });
          dispatch({ type: 'SET_STATUS_TEXT', text: (error as Error).message });
        }
        return null;
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        if (!stateRef.current.runAllActive) {
          dispatch({ type: 'SET_RUNNING', cellId: null });
        }
      }
    },
    [dispatch, renderMarkdownCell],
  );

  const runAll = useCallback(
    async (stdinOverride?: string, options: RunAllOptions = {}) => {
      runAllCancelledRef.current = false;
      dispatch({ type: 'SET_RUNNING', cellId: 'all', runAllActive: true });
      dispatch({ type: 'SET_STATUS_TEXT', text: 'Running all cells' });
      const stdin = stdinOverride ?? stateRef.current.stdin;
      const continueOnError = stateRef.current.continueOnError;
      let failed = false;
      try {
        for (const cell of stateRef.current.notebook.cells) {
          if (cell.type === 'markdown') renderMarkdownCell(cell);
        }
        const codeCells = stateRef.current.notebook.cells.filter((cell) => cell.type === 'code');
        const interactive = options.needsInteractive && options.runInteractive ? codeCells.filter(options.needsInteractive) : [];

        if (interactive.length === 0) {
          // Fast path: the backend runs everything in one request.
          const controller = new AbortController();
          abortRef.current = controller;
          for (const cell of codeCells) dispatch({ type: 'SET_CELL_STATUS', cellId: cell.id, status: 'running' });
          let response: ExecuteAllResponse;
          try {
            response = await api.executeAll(stateRef.current.notebook, continueOnError, stdin, controller.signal);
          } finally {
            if (abortRef.current === controller) abortRef.current = null;
          }
          const finished = new Set<string>();
          for (const item of response.results) {
            finished.add(item.cellId);
            dispatch({ type: 'SET_CELL_OUTPUT', cellId: item.cellId, outputs: outputsFromResult(item.result), result: item.result });
          }
          for (const cell of codeCells) {
            if (!finished.has(cell.id)) dispatch({ type: 'SET_CELL_STATUS', cellId: cell.id, status: 'idle' });
          }
          failed = response.status !== 'success';
        } else {
          // Mixed notebook: run cell by cell so stdin cells use the terminal.
          for (const cell of codeCells) {
            if (runAllCancelledRef.current) break;
            dispatch({ type: 'SET_RUNNING', cellId: cell.id, runAllActive: true });
            let ok: boolean;
            if (options.needsInteractive!(cell)) {
              ok = await options.runInteractive!(cell.id);
            } else {
              const result = await runCell(cell.id, false, false, stdin);
              ok = result?.status === 'success';
            }
            if (!ok) {
              failed = true;
              if (!continueOnError) break;
            }
          }
        }
        dispatch({
          type: 'SET_STATUS_TEXT',
          text: runAllCancelledRef.current ? 'Run all stopped' : failed ? 'Run all stopped on error' : 'Run all complete',
        });
      } catch (error) {
        if ((error as Error).name !== 'AbortError') {
          dispatch({ type: 'SET_STATUS_TEXT', text: (error as Error).message });
        }
        for (const cell of stateRef.current.notebook.cells) {
          if (cell.status === 'running') dispatch({ type: 'SET_CELL_STATUS', cellId: cell.id, status: 'stopped' });
        }
      } finally {
        dispatch({ type: 'SET_RUNNING', cellId: null, runAllActive: false });
      }
    },
    [dispatch, renderMarkdownCell, runCell],
  );

  const interrupt = useCallback(async () => {
    runAllCancelledRef.current = true;
    const notebookId = stateRef.current.notebook.id ?? 'unsaved';
    try {
      await api.interruptKernel(language(), notebookId);
    } catch (error) {
      dispatch({ type: 'SET_STATUS_TEXT', text: (error as Error).message });
    }
    abortRef.current?.abort();
    const running = stateRef.current.runningCellId;
    if (running && running !== 'all') {
      dispatch({ type: 'SET_CELL_STATUS', cellId: running, status: 'stopped' });
    }
    dispatch({ type: 'SET_RUNNING', cellId: null, runAllActive: false });
    dispatch({ type: 'SET_STATUS_TEXT', text: 'Stopped' });
  }, [dispatch]);

  const restartKernel = useCallback(async () => {
    runAllCancelledRef.current = true;
    abortRef.current?.abort();
    await api.restartKernel(language(), stateRef.current.notebook.id ?? 'unsaved');
    dispatch({ type: 'CLEAR_OUTPUTS' });
    dispatch({ type: 'SET_VARIABLES', variables: [] });
    dispatch({ type: 'SET_RUNNING', cellId: null, runAllActive: false });
    dispatch({ type: 'SET_KERNEL', kernel: { status: 'ready', message: 'Kernel restarted' } });
    dispatch({ type: 'SET_STATUS_TEXT', text: 'Kernel restarted — notebook state cleared' });
  }, [dispatch]);

  /** Switch the notebook to another language.  The old kernel is restarted
   * so its state does not linger; outputs are cleared. */
  const changeLanguage = useCallback(
    async (next: NotebookLanguage) => {
      const previous = language();
      if (previous === next) return;
      runAllCancelledRef.current = true;
      abortRef.current?.abort();
      dispatch({ type: 'SET_LANGUAGE', language: next });
      dispatch({ type: 'SET_RUNNING', cellId: null, runAllActive: false });
      dispatch({ type: 'SET_STATUS_TEXT', text: `Language changed to ${next}` });
      try {
        await api.restartKernel(previous, stateRef.current.notebook.id ?? 'unsaved');
      } catch {
        // The old kernel may never have started; nothing to clean up.
      }
    },
    [dispatch],
  );

  const setBuildOptions = useCallback(
    (options: BuildOptions | null) => {
      dispatch({ type: 'SET_BUILD_OPTIONS', options });
      dispatch({ type: 'SET_STATUS_TEXT', text: 'Build settings updated' });
    },
    [dispatch],
  );

  /** Re-detect the toolchain (after the user installed a compiler). */
  const recheckToolchain = useCallback(async () => {
    dispatch({ type: 'SET_STATUS_TEXT', text: 'Checking toolchain…' });
    try {
      await loadToolchain(language(), true);
      const kernel = stateRef.current.kernel;
      dispatch({ type: 'SET_STATUS_TEXT', text: kernel.toolchain?.available ? 'Toolchain found' : 'Toolchain still missing' });
    } catch (error) {
      dispatch({ type: 'SET_KERNEL', kernel: { status: 'error', message: (error as Error).message } });
    }
  }, [dispatch, loadToolchain]);

  const toggleTheme = useCallback(() => {
    dispatch({ type: 'SET_THEME', theme: stateRef.current.theme === 'daylight' ? 'midnight' : 'daylight' });
  }, [dispatch]);

  const selectedCell = useMemo(
    () => state.notebook.cells.find((cell) => cell.id === state.selectedCellId) ?? state.notebook.cells[0],
    [state.notebook.cells, state.selectedCellId],
  );

  return {
    state,
    stateRef,
    selectedCell,
    dispatch,
    actions: {
      newNotebook,
      saveNotebook,
      saveAsNotebook,
      openNotebook,
      importFile,
      exportSource,
      exportCpp: exportSource,
      exportPdf,
      exportNotebookFile,
      exportIpynb,
      changeLanguage,
      setBuildOptions,
      recheckToolchain,
      refreshProject,
      runCell,
      runAll,
      interrupt,
      restartKernel,
      renameNotebook,
      saveNotebookToLocal,
      toggleTheme,
    },
  };
}

/** Exposed for unit tests only. */
export const __testing = { reducer, initialState };
