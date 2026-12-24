import type {
  AIActionResponse,
  AIChatResponse,
  AIScope,
  AITask,
  BuildOptions,
  ErrorHint,
  ExecutionDiagnostic,
  CompletionResponse,
  ToolchainInfo,
  ExecuteAllResponse,
  ExecutionResult,
  Notebook,
  NotebookSummary,
  ProjectFile,
  DocsHit,
  DocsPage,
  DocsStatus,
  JavaDocResponse,
} from '../types/notebook';

const bridge = typeof window === 'undefined' ? undefined : window.codebook ?? window.cppbook;
const API_BASE = bridge?.apiBaseUrl || import.meta.env.VITE_API_BASE_URL || '/api';
/** Per-launch secret from the desktop app; the backend rejects calls without it. */
const AUTH_TOKEN = bridge?.authToken || '';

function withAuth(init: RequestInit = {}): RequestInit {
  if (!AUTH_TOKEN) return init;
  const headers = new Headers(init.headers);
  headers.set('X-CodeBook-Token', AUTH_TOKEN);
  return { ...init, headers };
}

function request(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${API_BASE}${path}`, withAuth(init));
}

function query(params: Record<string, string | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

function jsonInit(method: string, body: unknown, signal?: AbortSignal): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal };
}

export function interactiveExecutionUrl(): string {
  const base = API_BASE.startsWith('http')
    ? API_BASE
    : `${window.location.origin}${API_BASE.startsWith('/') ? API_BASE : `/${API_BASE}`}`;
  return `${base.replace(/^http/, 'ws')}/execute/interactive${query({ token: AUTH_TOKEN })}`;
}

async function errorDetail(response: Response): Promise<string> {
  let rawText = '';
  try {
    rawText = await response.text();
  } catch {
    return `${response.status} ${response.statusText}`;
  }
  try {
    const payload = JSON.parse(rawText);
    const detail = payload.detail ?? payload.message ?? payload.error ?? rawText;
    return typeof detail === 'string' ? detail : JSON.stringify(detail);
  } catch {
    return rawText || `${response.status} ${response.statusText}`;
  }
}

async function parseResponse<T>(input: Response | Promise<Response>): Promise<T> {
  const response = await input;
  if (!response.ok) {
    throw new Error(await errorDetail(response));
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

async function parseText(input: Promise<Response>): Promise<string> {
  const response = await input;
  if (!response.ok) throw new Error(await errorDetail(response));
  return response.text();
}

function buildOptions(notebook: Notebook): BuildOptions | undefined {
  return notebook.metadata?.buildOptions ?? undefined;
}

/** Cells as sent to the backend.  ``committed`` marks cells whose last run
 * succeeded and whose state may be replayed before the target cell. */
export function executionCells(notebook: Notebook, targetCellId: string | null) {
  return notebook.cells.map((item) => ({
    id: item.id,
    type: item.type,
    source: item.source,
    committed: item.id !== targetCellId && item.status === 'success',
  }));
}

export interface AIRequestSettings {
  aiEnabled?: boolean;
  aiProvider?: 'groq' | 'gemini';
  groqModel?: string;
  geminiModel?: string;
  groqApiKey?: string;
  geminiApiKey?: string;
  language?: string;
}

export const api = {
  async health(): Promise<{ status: string }> {
    return parseResponse(request('/health'));
  },

  async toolchain(language = 'cpp', refresh = false): Promise<ToolchainInfo> {
    return parseResponse(request(`/toolchain${query({ language, refresh: refresh ? 'true' : null })}`));
  },

  async toolchains(refresh = false): Promise<Record<string, ToolchainInfo>> {
    return parseResponse(request(`/toolchains${query({ refresh: refresh ? 'true' : null })}`));
  },

  async startKernel(language = 'cpp'): Promise<{ status: string; mode?: string }> {
    return parseResponse(request(`/kernel/start${query({ language })}`, { method: 'POST' }));
  },

  async restartKernel(language: string, notebookId?: string | null): Promise<{ status: string; message?: string }> {
    return parseResponse(request(`/kernel/restart${query({ language, notebookId })}`, { method: 'POST' }));
  },

  async interruptKernel(language: string, notebookId?: string | null): Promise<{ status: string }> {
    return parseResponse(request(`/kernel/interrupt${query({ language, notebookId })}`, { method: 'POST' }));
  },

  async notebooks(): Promise<NotebookSummary[]> {
    return parseResponse(request('/notebooks'));
  },

  async notebook(id: string): Promise<Notebook> {
    return parseResponse(request(`/notebooks/${encodeURIComponent(id)}`));
  },

  // Official docs: the offline pack (C, C++, Python) and Javadoc from the learner's JDK.
  async docsStatus(): Promise<DocsStatus> {
    return parseResponse(request('/docs/status'));
  },

  async docsSearch(lang: string, q: string, limit = 8, signal?: AbortSignal): Promise<DocsHit[]> {
    const result = await parseResponse<{ hits: DocsHit[] }>(request(`/docs/search${query({ lang, q, limit: String(limit) })}`, { signal }));
    return result.hits;
  },

  async docsPage(lang: string, path: string): Promise<DocsPage> {
    return parseResponse(request(`/docs/page${query({ lang, path })}`));
  },

  async javaDocs(q: string, signal?: AbortSignal): Promise<JavaDocResponse> {
    return parseResponse(request(`/docs/java${query({ q })}`, { signal }));
  },

  async createNotebook(notebook: Notebook): Promise<Notebook> {
    return parseResponse(request('/notebooks', jsonInit('POST', notebook)));
  },

  async updateNotebook(id: string, notebook: Notebook): Promise<Notebook> {
    return parseResponse(request(`/notebooks/${encodeURIComponent(id)}`, jsonInit('PUT', notebook)));
  },

  async deleteNotebook(id: string): Promise<void> {
    return parseResponse(request(`/notebooks/${encodeURIComponent(id)}`, { method: 'DELETE' }));
  },

  async renameNotebook(id: string, name: string): Promise<Notebook> {
    return parseResponse(request(`/notebooks/${encodeURIComponent(id)}/rename`, jsonInit('PATCH', { name })));
  },

  async importFile(file: File): Promise<Notebook> {
    const formData = new FormData();
    formData.append('file', file);
    return parseResponse(request('/notebooks/import', { method: 'POST', body: formData }));
  },

  /** Notebook exported as a single source file in its own language. */
  async exportSource(id: string): Promise<string> {
    return parseText(request(`/notebooks/${encodeURIComponent(id)}/export`));
  },

  /** @deprecated use exportSource */
  async exportCpp(id: string): Promise<string> {
    return this.exportSource(id);
  },

  async exportPdf(id: string): Promise<Blob> {
    const response = await request(`/notebooks/${encodeURIComponent(id)}/export/pdf`);
    if (!response.ok) throw new Error(await errorDetail(response));
    return response.blob();
  },

  async exportNotebookFile(id: string): Promise<string> {
    return parseText(request(`/notebooks/${encodeURIComponent(id)}/export/cbnb`));
  },

  async execute(notebook: Notebook, cellId: string, signal?: AbortSignal, stdin = ''): Promise<ExecutionResult> {
    const cell = notebook.cells.find((item) => item.id === cellId);
    return parseResponse(
      request(
        '/execute',
        jsonInit(
          'POST',
          {
            notebookId: notebook.id ?? 'unsaved',
            cellId,
            code: cell?.source ?? '',
            stdin,
            language: notebook.metadata?.language || 'cpp',
            executionMode: 'cell',
            cells: executionCells(notebook, cellId),
            options: buildOptions(notebook),
          },
          signal,
        ),
      ),
    );
  },

  async executeAll(notebook: Notebook, continueOnError: boolean, stdin = '', signal?: AbortSignal): Promise<ExecuteAllResponse> {
    return parseResponse(
      request(
        '/execute/all',
        jsonInit(
          'POST',
          {
            notebookId: notebook.id ?? 'unsaved',
            continueOnError,
            stdin,
            language: notebook.metadata?.language || 'cpp',
            cells: executionCells(notebook, null),
            options: buildOptions(notebook),
          },
          signal,
        ),
      ),
    );
  },

  /** Notebook exported as a Jupyter notebook (``.ipynb``). */
  async exportIpynb(id: string): Promise<string> {
    return parseText(request(`/notebooks/${encodeURIComponent(id)}/export/ipynb`));
  },

  /** Code completions at ``line``/``column`` (1-based) of ``cellId``. Never throws. */
  async complete(
    notebook: Notebook,
    cellId: string,
    code: string,
    line: number,
    column: number,
    signal?: AbortSignal,
  ): Promise<CompletionResponse> {
    try {
      return await parseResponse<CompletionResponse>(
        request(
          '/complete',
          jsonInit(
            'POST',
            {
              notebookId: notebook.id ?? 'unsaved',
              cellId,
              language: notebook.metadata?.language || 'cpp',
              code,
              line,
              column,
              cells: executionCells(notebook, cellId),
              options: buildOptions(notebook),
            },
            signal,
          ),
        ),
      );
    } catch {
      return { items: [], source: 'none' };
    }
  },

  /** Offline, rule-based explanation of a cell's error. Never throws. */
  async explainError(payload: {
    language: string;
    cellId: string;
    source: string;
    stderr: string;
    diagnostics: ExecutionDiagnostic[];
    otherSources: string[];
  }): Promise<ErrorHint[]> {
    try {
      const response = await parseResponse<{ hints: ErrorHint[] }>(request('/explain-error', jsonInit('POST', payload)));
      return response.hints ?? [];
    } catch {
      return [];
    }
  },

  async projectFiles(): Promise<ProjectFile[]> {
    return parseResponse(request('/project/files'));
  },

  async aiAction(
    payload: {
      notebookId: string;
      scope: AIScope;
      task: AITask;
      cellId?: string;
      source?: string;
      notebookSource?: string;
      stderr?: string;
    } & AIRequestSettings,
  ): Promise<AIActionResponse> {
    return parseResponse(request('/ai/action', jsonInit('POST', payload)));
  },

  async aiChat(
    payload: {
      notebookId: string;
      messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
      notebookSource?: string;
      cellId?: string;
    } & AIRequestSettings,
  ): Promise<AIChatResponse> {
    return parseResponse(request('/ai/chat', jsonInit('POST', payload)));
  },

  async aiTestConnection(payload: {
    provider: 'groq' | 'gemini';
    apiKey: string;
    model?: string;
  }): Promise<{ status: 'connected' | 'limited' | 'invalid'; provider: 'groq' | 'gemini'; message: string }> {
    return parseResponse(request('/ai/test', jsonInit('POST', payload)));
  },
};
