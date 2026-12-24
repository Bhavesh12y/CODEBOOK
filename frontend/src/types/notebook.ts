export type CellType = 'code' | 'markdown';
export type CellStatus = 'idle' | 'running' | 'success' | 'error' | 'stopped';
export type OutputType = 'stdout' | 'stderr' | 'error' | 'markdown' | 'input' | 'display' | 'notice';

export interface ExecutionDiagnostic {
  cellId?: string | null;
  line?: number | null;
  column?: number | null;
  severity: string;
  message: string;
  raw?: string | null;
}

export interface CellOutput {
  type: OutputType;
  text: string;
  diagnostics?: ExecutionDiagnostic[];
  /** For ``display`` outputs: the MIME type of ``data`` (image/png, text/html, ...). */
  mime?: string | null;
  /** For ``display`` outputs: base64 for images, raw text for html/markdown/svg. */
  data?: string | null;
}

/** A rich value produced by a cell (an image, an HTML table, Markdown, ...). */
export interface DisplayOutput {
  mime: string;
  data: string;
  /** Plain-text fallback. */
  text?: string;
}

/** Per-notebook compiler / runtime options. Empty values fall back to the defaults. */
export interface BuildOptions {
  standard?: string;
  optimization?: 'O0' | 'O1' | 'O2' | 'O3' | 'Os' | '';
  extraFlags?: string;
  linkFlags?: string;
  runtimeFlags?: string;
}

export interface CompletionItem {
  label: string;
  kind: string;
  detail?: string | null;
  insertText?: string | null;
}

export interface CompletionResponse {
  items: CompletionItem[];
  source: string;
}

export interface TerminalLine {
  stream: 'stdout' | 'stderr' | 'stdin' | 'system';
  text: string;
}

export interface InteractiveTerminalState {
  status: 'compiling' | 'running' | 'exited' | 'error';
  /** Interleaved output lines for the terminal display */
  lines: TerminalLine[];
  /** Legacy flat strings kept for compatibility */
  stdout: string;
  stderr: string;
  exitCode?: number | null;
  elapsed?: number | null;
  /** Rich values (plots, tables) produced while the cell ran. */
  displays?: DisplayOutput[];
  notices?: string[];
}

export interface NotebookCell {
  id: string;
  type: CellType;
  source: string;
  outputs: CellOutput[];
  executionCount?: number | null;
  status: CellStatus;
  executionTime?: number | null;
}

export type NotebookLanguage = 'c' | 'cpp' | 'java' | 'python';

export interface NotebookMetadata {
  name: string;
  description?: string;
  language?: NotebookLanguage;
  buildOptions?: BuildOptions | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Notebook {
  version: number;
  id?: string | null;
  metadata: NotebookMetadata;
  cells: NotebookCell[];
}

export interface NotebookSummary {
  id: string;
  name: string;
  path: string;
  updatedAt?: string | null;
  cellCount: number;
  language?: NotebookLanguage;
}

export interface ToolchainInfo {
  language: string;
  available: boolean;
  name?: string | null;
  compiler?: string | null;
  path?: string | null;
  runtime?: string | null;
  version?: string | null;
  error?: string | null;
}

export interface VariableSnapshot {
  name: string;
  type: string;
  value: string;
}

export interface ExecutionResult {
  status: 'success' | 'error' | 'stopped';
  stdout: string;
  stderr: string;
  exitCode?: number | null;
  executionTime: number;
  diagnostics: ExecutionDiagnostic[];
  variables: VariableSnapshot[];
  message?: string | null;
  displays?: DisplayOutput[];
  /** Informational messages from the kernel (e.g. "re-ran 3 earlier cells"). */
  notices?: string[];
}

export interface ExecuteAllResponse {
  status: 'success' | 'error' | 'stopped';
  results: Array<{ cellId: string; result: ExecutionResult }>;
  executionTime: number;
}

export interface ProjectFile {
  name: string;
  path: string;
  type: 'file' | 'directory';
  children: ProjectFile[];
}

export type AIScope = 'cell' | 'notebook';
export type AITask = 'explain' | 'fix' | 'optimize' | 'enhance';

/** Why an AI request failed: decides which next step the UI offers. */
export type AIErrorKind = 'setup' | 'auth' | 'rate_limit' | 'network' | 'other';

export interface AIActionResponse {
  status: 'ok' | 'error';
  suggestion: string;
  /** Replacement code for the cell (fix / optimize / enhance answers). */
  code?: string | null;
  errorKind?: AIErrorKind | null;
}

export interface AIChatResponse {
  status: 'ok' | 'error';
  message: string;
  errorKind?: AIErrorKind | null;
}

export interface ErrorFix {
  label: string;
  /** The corrected cell source. */
  source?: string | null;
  action?: 'pip-install' | 'link-flags' | null;
  value?: string | null;
}

export interface ErrorHint {
  id: string;
  title: string;
  detail: string;
  line?: number | null;
  fix?: ErrorFix | null;
}

export interface KernelState {
  status: 'ready' | 'running' | 'error' | 'stopped';
  toolchain?: ToolchainInfo | null;
  /** Alias of ``toolchain`` kept for components written before multi-language support. */
  compiler?: ToolchainInfo | null;
  message?: string;
}

export type AppView = 'home' | 'notebook' | 'learn';

export type AppTheme =
  | 'midnight'
  | 'obsidian'
  | 'graphite'
  | 'dracula'
  | 'onedark'
  | 'tokyonight'
  | 'nord'
  | 'matrix'
  | 'mac'
  | 'daylight';

export interface AIClientSettings {
  enabled: boolean;
  provider: 'groq';
  groqModel: string;
  geminiModel: string;
  groqApiKey: string;
  geminiApiKey: string;
}

export interface UserSettings {
  theme: AppTheme;
  ai: AIClientSettings;
  smoothCaret: boolean;
  toolbarCaptions: boolean;
  autosave: boolean;
  continueOnError: boolean;
}

/** Values exposed by the Electron preload script (absent in the browser). */
export interface CodeBookBridge {
  apiBaseUrl?: string;
  authToken?: string;
  desktop?: boolean;
  platform?: string;
  version?: string;
  checkForUpdates?: () => Promise<UpdateCheckResult>;
  onUpdateStatus?: (callback: (status: UpdateStatus) => void) => () => void;
  openExternal?: (url: string) => Promise<void>;
  readClipboard?: () => Promise<string>;
  /** OS credential store for API keys (desktop only). */
  secrets?: {
    status: () => Promise<{ available: boolean; backend: 'os' | 'basic' | 'none' }>;
    get: (name: 'groqApiKey' | 'geminiApiKey') => Promise<string | null>;
    set: (name: 'groqApiKey' | 'geminiApiKey', value: string) => Promise<boolean>;
  };
}

export interface UpdateStatus {
  state: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'none' | 'error' | 'unsupported';
  version?: string | null;
  percent?: number | null;
  message?: string | null;
}

export interface UpdateCheckResult extends UpdateStatus {}

declare global {
  interface Window {
    codebook?: CodeBookBridge;
    cppbook?: CodeBookBridge;
  }
}

// ------------------------------------------------------------ official docs
export interface DocsSource {
  lang: string;
  name: string;
  license: string;
  licenseUrl: string;
  home: string;
  version: string;
  pages: number;
}

export interface DocsStatus {
  available: boolean;
  sources: DocsSource[];
  message?: string | null;
  /** Java docs come from the learner's JDK (through JShell). */
  java: boolean;
  javaMessage?: string | null;
}

export interface DocsHit {
  lang: string;
  path: string;
  title: string;
  snippet: string;
  anchor: string;
  url: string;
}

export interface DocsPage {
  lang: string;
  path: string;
  title: string;
  /** Sanitised when the docs pack was built. */
  html: string;
  url: string;
  source: DocsSource;
}

export interface JavaDocItem {
  signature: string;
  html: string;
}

export interface JavaDocResponse {
  query: string;
  items: JavaDocItem[];
  available: boolean;
  message?: string | null;
  classes: string[];
}
