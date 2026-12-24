import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Keyboard, Loader2, Play, Square, Terminal, XCircle } from 'lucide-react';
import ReactMarkdown from 'react-markdown';

import type { CellOutput, DisplayOutput, ExecutionDiagnostic, InteractiveTerminalState, TerminalLine } from '../types/notebook';

interface OutputPanelProps {
  outputs: CellOutput[];
  stdin?: string;
  readsStdin?: boolean;
  inputPrompt?: string;
  terminal?: InteractiveTerminalState;
  terminalInput?: string;
  onStdinChange?: (value: string) => void;
  onSubmitStdin?: () => void;
  onTerminalInputChange?: (value: string) => void;
  onTerminalInputSubmit?: () => void;
  onTerminalInterrupt?: () => void;
  onDiagnosticClick: (diagnostic: ExecutionDiagnostic) => void;
  /** Position (1-based) of a notebook cell, to label diagnostics "Cell 2". */
  cellNumber?: (cellId: string) => number | undefined;
}

/** "Cell 2, line 3" for a diagnostic: never the cell's internal id. */
export function diagnosticLocation(
  diagnostic: Pick<ExecutionDiagnostic, 'cellId' | 'line'>,
  cellNumber?: (cellId: string) => number | undefined,
): string {
  const line = diagnostic.line != null ? `line ${diagnostic.line}` : '';
  const number = diagnostic.cellId ? cellNumber?.(diagnostic.cellId) : undefined;
  const cell = number != null ? `Cell ${number}` : diagnostic.cellId ? '' : 'Program';
  return [cell, line].filter(Boolean).join(', ') || 'Program';
}

const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/svg+xml']);

/** The app theme's color scheme ('dark' or 'light'). */
function themeColorScheme(): 'dark' | 'light' {
  if (typeof document === 'undefined') return 'dark';
  const scheme = getComputedStyle(document.documentElement).colorScheme || '';
  return scheme.includes('light') && !scheme.includes('dark') ? 'light' : 'dark';
}

/** Styles injected into HTML output frames so tables (pandas etc.) match the theme. */
function frameStyles(scheme: 'dark' | 'light'): string {
  const root = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement);
  const value = (name: string, fallback: string) => root?.getPropertyValue(name).trim() || fallback;
  const text = value('--text-primary', scheme === 'light' ? '#0f172a' : '#e5e7eb');
  const muted = value('--text-secondary', scheme === 'light' ? '#475569' : '#9ca3af');
  const border = value('--border-subtle', 'rgba(148,163,184,0.25)');
  // The frame must declare the same color scheme as the app: when the two
  // differ, Chromium paints the frame's canvas opaque (white for light), which
  // hid light table text on a white box in dark themes.
  return `
    :root{color-scheme:${scheme};}
    html,body{margin:0;padding:0;background:transparent;color:${text};
      font:13px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;}
    table{border-collapse:collapse;font-variant-numeric:tabular-nums;margin:2px 0;}
    th,td{border-bottom:1px solid ${border};padding:4px 10px;text-align:right;white-space:nowrap;}
    th{font-weight:600;} thead th{border-bottom-width:2px;}
    tbody tr:hover{background:rgba(127,127,127,0.08);}
    a{color:#60a5fa;} code,pre{font-family:ui-monospace,Consolas,monospace;}
    .dataframe caption,small,p{color:${muted};}
    img{max-width:100%;}
  `;
}

/** The document shown in an HTML output frame. */
export function frameDocument(html: string, scheme: 'dark' | 'light' = themeColorScheme()): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="color-scheme" content="${scheme}"><style>${frameStyles(scheme)}</style></head><body>${html}</body></html>`;
}

/** HTML from a cell, shown in a sandboxed frame: scripts never run and the
 * markup cannot touch the app.  The frame grows to fit its content. */
function HtmlFrame({ html }: { html: string }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(40);

  const measure = () => {
    const body = frameRef.current?.contentDocument?.body;
    if (body) setHeight(Math.min(Math.max(body.scrollHeight + 4, 24), 720));
  };

  useEffect(() => {
    const handle = window.setTimeout(measure, 60);
    return () => window.clearTimeout(handle);
  }, [html]);

  return (
    <iframe
      ref={frameRef}
      title="HTML output"
      // allow-same-origin only so the frame can be measured; without
      // allow-scripts nothing inside it executes.
      sandbox="allow-same-origin"
      srcDoc={frameDocument(html)}
      onLoad={measure}
      className="block w-full border-0 bg-transparent"
      style={{ height }}
    />
  );
}

export function RichDisplay({ display }: { display: DisplayOutput }) {
  const { mime, data, text } = display;
  if (IMAGE_MIMES.has(mime)) {
    return (
      <div className="px-3 py-2">
        <img
          src={`data:${mime};base64,${data}`}
          alt={text || 'Cell output'}
          className="max-h-[720px] max-w-full rounded-md bg-white/95 object-contain"
          draggable={false}
        />
      </div>
    );
  }
  if (mime === 'text/html') {
    return (
      <div className="max-h-[720px] overflow-auto px-3 py-1.5">
        <HtmlFrame html={data} />
      </div>
    );
  }
  if (mime === 'text/markdown') {
    return (
      <div className="markdown-preview max-h-[720px] overflow-auto px-4 py-2 text-sm">
        <ReactMarkdown>{data}</ReactMarkdown>
      </div>
    );
  }
  return (
    <pre className="max-h-72 overflow-auto whitespace-pre-wrap px-3 pb-2 font-mono text-[13px] leading-5 text-[var(--text-primary)]">
      {text || data}
    </pre>
  );
}

function NoticeLine({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2 px-3 py-1.5 text-xs text-[var(--text-secondary)]">
      <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-sky-500 dark:text-sky-400" />
      <span className="whitespace-pre-wrap">{text}</span>
    </div>
  );
}

function TerminalOutput({ lines }: { lines: TerminalLine[] }) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines]);

  if (lines.length === 0) return null;

  return (
    <div className="terminal-lines-container max-h-80 overflow-auto px-3 pb-2 font-mono text-[13px] leading-5">
      {lines.map((line, i) => {
        if (line.stream === 'system') {
          return (
            <span key={i} className="text-[var(--text-secondary)] italic">
              {line.text}
            </span>
          );
        }
        if (line.stream === 'stderr') {
          return (
            <span key={i} className="text-amber-500 dark:text-amber-400 whitespace-pre-wrap">
              {line.text}
            </span>
          );
        }
        if (line.stream === 'stdin') {
          return (
            <span key={i} className="text-sky-500 dark:text-sky-400 whitespace-pre-wrap font-medium">
              {'> '}{line.text}
            </span>
          );
        }
        // stdout
        return (
          <span key={i} className="text-[var(--text-primary)] whitespace-pre-wrap">
            {line.text}
          </span>
        );
      })}
      <div ref={endRef} />
    </div>
  );
}

export function OutputPanel({
  outputs,
  stdin = '',
  readsStdin = false,
  inputPrompt = 'stdin>',
  terminal,
  terminalInput = '',
  onStdinChange,
  onSubmitStdin,
  onTerminalInputChange,
  onTerminalInputSubmit,
  onTerminalInterrupt,
  onDiagnosticClick,
  cellNumber,
}: OutputPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-focus input when process starts running
  useEffect(() => {
    if (terminal?.status === 'running') {
      inputRef.current?.focus();
    }
  }, [terminal?.status]);

  if (outputs.length === 0 && !terminal) return null;

  const isCompiling = terminal?.status === 'compiling';
  const isRunning = terminal?.status === 'running';
  const isFinished = terminal?.status === 'exited' || terminal?.status === 'error';

  const statusColor =
    terminal?.status === 'exited'
      ? 'text-emerald-500 dark:text-emerald-400'
      : terminal?.status === 'error'
      ? 'text-red-500 dark:text-red-400'
      : terminal?.status === 'running'
      ? 'text-sky-500 dark:text-sky-400'
      : 'text-amber-500 dark:text-amber-400';

  const statusLabel =
    terminal?.status === 'compiling'
      ? 'Compiling...'
      : terminal?.status === 'running'
      ? 'Running'
      : terminal?.status === 'exited'
      ? 'Exited'
      : 'Error';

  const batchInputPrompt = (prompt: string) => (
    <div className="output-input-request px-3 pb-3">
      <label className="terminal-input-line">
        <code>{prompt}</code>
        <textarea
          value={stdin}
          onChange={(event) => onStdinChange?.(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && stdin.trim()) {
              event.preventDefault();
              onSubmitStdin?.();
            }
          }}
          placeholder={'type stdin here; loops can use: 10 20 30 x'}
          rows={Math.max(1, Math.min(5, stdin.split('\n').length))}
          autoFocus
        />
      </label>
      <button type="button" onClick={onSubmitStdin} disabled={!stdin.trim()}>
        <Play className="h-3.5 w-3.5" />
        Run with input
      </button>
    </div>
  );

  return (
    <div className="output-panel-cool bg-transparent px-1">
      {/* Interactive Terminal */}
      {terminal ? (
        <section className="last:border-b-0">
          {/* Header bar */}
          <div className="flex h-8 items-center gap-2 px-3 text-xs uppercase tracking-wide text-[var(--text-secondary)] select-none">
            <Terminal className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400 flex-shrink-0" />
            <span className="font-medium">Interactive Console</span>

            {/* Status pill */}
            <span className={`ml-1 flex items-center gap-1 font-mono normal-case ${statusColor}`}>
              {isCompiling && <Loader2 className="h-3 w-3 animate-spin" />}
              {isRunning && (
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-sky-400" />
                </span>
              )}
              {isFinished && terminal.exitCode === 0 && <CheckCircle2 className="h-3 w-3" />}
              {isFinished && terminal.exitCode !== 0 && <XCircle className="h-3 w-3" />}
              {statusLabel}
              {isFinished && terminal.exitCode !== null && terminal.exitCode !== undefined && (
                <span className="text-[var(--text-secondary)] normal-case">
                  &nbsp;(code {terminal.exitCode}
                  {terminal.elapsed ? `, ${terminal.elapsed.toFixed(2)}s` : ''})
                </span>
              )}
            </span>

            {/* Interrupt button - only when running */}
            {isRunning && (
              <button
                type="button"
                title="Send interrupt (Ctrl+C)"
                onClick={onTerminalInterrupt}
                className="ml-auto flex items-center gap-1 rounded bg-red-500/10 hover:bg-red-500/20 px-2 py-0.5 text-[10px] font-medium text-red-400 normal-case tracking-normal transition-colors"
              >
                <Square className="h-2.5 w-2.5" />
                Interrupt
              </button>
            )}
          </div>

          {terminal.notices?.map((notice, index) => <NoticeLine key={`notice-${index}`} text={notice} />)}

          {/* Output area - interleaved stdout + stderr + stdin echo */}
          <TerminalOutput lines={terminal.lines} />

          {terminal.displays?.map((display, index) => <RichDisplay key={`display-${index}`} display={display} />)}

          {/* Input bar - visible while running or compiling */}
          {(isRunning || isCompiling) && (
            <div className="flex items-center gap-2 px-3 py-2 bg-transparent">
              <span className="text-[var(--text-secondary)] font-mono text-[13px] select-none">$</span>
              <input
                ref={inputRef}
                type="text"
                value={terminalInput}
                onChange={(event) => onTerminalInputChange?.(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    onTerminalInputSubmit?.();
                  }
                }}
                disabled={isCompiling}
                placeholder={isCompiling ? 'Compiling, please wait...' : 'Type input and press Enter'}
                className="flex-1 bg-transparent font-mono text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)] disabled:opacity-40"
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                onClick={onTerminalInputSubmit}
                disabled={isCompiling || !terminalInput.trim()}
                className="rounded bg-white/[0.05] hover:bg-white/[0.1] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white disabled:opacity-30 transition-colors"
              >
                Send
              </button>
            </div>
          )}
        </section>
      ) : null}

      {/* Batch Outputs (non-interactive cells) */}
      {outputs.map((output, index) => {
        const Icon =
          output.type === 'stdout'
            ? Terminal
            : output.type === 'stderr' || output.type === 'error'
            ? AlertTriangle
            : output.type === 'input'
            ? Keyboard
            : CheckCircle2;
        const tone =
          output.type === 'stdout'
            ? 'text-[var(--text-secondary)]'
            : output.type === 'stderr'
            ? 'text-amber-500 dark:text-signal-amber'
            : output.type === 'input'
            ? 'text-indigo-500 dark:text-signal-blue'
            : output.type === 'markdown'
            ? 'text-indigo-500 dark:text-signal-blue'
            : 'text-red-500 dark:text-signal-red';
        if (output.type === 'notice') {
          return <NoticeLine key={`notice-${index}`} text={output.text} />;
        }
        if (output.type === 'display') {
          return (
            <section key={`display-${index}`} className="last:border-b-0">
              <RichDisplay display={{ mime: output.mime ?? 'text/plain', data: output.data ?? '', text: output.text }} />
            </section>
          );
        }
        if (output.type === 'markdown') {
          return (
            <section key={`${output.type}-${index}`} className="last:border-b-0">
              <div className="markdown-preview max-h-72 overflow-auto px-4 py-2.5 text-sm">
                <ReactMarkdown>{output.text}</ReactMarkdown>
              </div>
            </section>
          );
        }

        return (
          <section key={`${output.type}-${index}`} className="last:border-b-0">
            <div className="flex h-7 items-center gap-2 px-3 text-xs uppercase tracking-wide text-slate-500 font-medium">
              <Icon className={`h-3.5 w-3.5 ${tone}`} />
              {output.type}
            </div>
            {output.type === 'input' ? (
              batchInputPrompt(output.text)
            ) : (
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap px-3 pb-2 font-mono text-[13px] leading-5 text-[var(--text-primary)]">
                {output.text}
              </pre>
            )}
            {output.diagnostics && output.diagnostics.length > 0 ? (
              <div className="space-y-1 px-3 py-2">
                {output.diagnostics.map((diagnostic) => (
                  <button
                    key={`${diagnostic.cellId}-${diagnostic.line}-${diagnostic.column}-${diagnostic.message}`}
                    type="button"
                    className="block w-full truncate rounded bg-amber-500/10 hover:bg-amber-500/20 px-2.5 py-1 text-left text-xs text-amber-300 transition"
                    onClick={() => onDiagnosticClick(diagnostic)}
                  >
                    <span className="font-semibold">{diagnosticLocation(diagnostic, cellNumber)}</span> {diagnostic.message}
                  </button>
                ))}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}