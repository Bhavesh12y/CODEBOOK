import { Check, Copy, KeyRound, Lightbulb, Loader2, RefreshCw, Sparkles, Undo2, Wand2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';

import type { AIErrorKind, AITask, ErrorHint } from '../types/notebook';
import { collapseDiff, diffLines, diffStats } from '../utils/diff';

export interface AISuggestion {
  task: AITask;
  status: 'loading' | 'ok' | 'error';
  text: string;
  code?: string | null;
  errorKind?: AIErrorKind | null;
  provider?: string;
}

export interface CellUndo {
  /** Source before the change. */
  source: string;
  /** Source right after the change: undo is offered while the cell still matches it. */
  after: string;
  label: string;
}

interface CellAssistProps {
  /** Offline hints for the cell's last error (fixes only when the source is unchanged). */
  hints?: ErrorHint[];
  hintsCurrent: boolean;
  hasError: boolean;
  source: string;
  suggestion?: AISuggestion | null;
  undo?: CellUndo | null;
  running: boolean;
  onApplyHint: (hint: ErrorHint) => void;
  onAskAi: (task: AITask) => void;
  onApplySuggestion: (code: string) => void;
  onDismissSuggestion: () => void;
  onUndo: () => void;
  onOpenSetup: () => void;
}

const TASK_LABELS: Record<AITask, string> = {
  fix: 'Fix',
  explain: 'Explanation',
  optimize: 'Optimization',
  enhance: 'Improvement',
};

const FENCE_RE = /```[^\n]*\n[\s\S]*?```/;

function InlineMarkdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      components={{
        p: ({ children }) => <span>{children}</span>,
        code: ({ children }) => <code className="rounded bg-black/20 px-1 font-mono text-[12px]">{children}</code>,
      }}
    >
      {text}
    </ReactMarkdown>
  );
}

function DiffView({ before, after }: { before: string; after: string }) {
  const lines = useMemo(() => diffLines(before, after), [before, after]);
  const rows = useMemo(() => collapseDiff(lines, 2), [lines]);
  const stats = diffStats(lines);
  if (stats.added === 0 && stats.removed === 0) {
    return <p className="px-3 py-2 text-xs text-[var(--text-secondary)]">The suggested code is the same as the cell.</p>;
  }
  return (
    <div className="overflow-hidden rounded-md border border-[var(--border-subtle)]">
      <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] bg-black/10 px-3 py-1 text-[11px] text-[var(--text-secondary)]">
        <span className="text-emerald-400">+{stats.added}</span>
        <span className="text-rose-400">−{stats.removed}</span>
        <span>lines changed</span>
      </div>
      <pre className="max-h-80 overflow-auto py-1 font-mono text-[12px] leading-5">
        {rows.map((row, index) =>
          row.kind === 'skip' ? (
            <div key={index} className="px-3 text-[var(--text-secondary)] opacity-60">
              ⋯ {row.count} unchanged line{row.count > 1 ? 's' : ''}
            </div>
          ) : (
            <div
              key={index}
              className={
                row.kind === 'add'
                  ? 'bg-emerald-500/10 px-3 text-emerald-300'
                  : row.kind === 'del'
                  ? 'bg-rose-500/10 px-3 text-rose-300 line-through decoration-rose-400/40'
                  : 'px-3 text-[var(--text-primary)] opacity-80'
              }
            >
              {row.kind === 'add' ? '+ ' : row.kind === 'del' ? '− ' : '  '}
              {row.text || ' '}
            </div>
          ),
        )}
      </pre>
    </div>
  );
}

function SuggestionCard({
  suggestion,
  source,
  onApply,
  onDismiss,
  onRetry,
  onOpenSetup,
}: {
  suggestion: AISuggestion;
  source: string;
  onApply: (code: string) => void;
  onDismiss: () => void;
  onRetry: () => void;
  onOpenSetup: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const explanation = suggestion.code ? suggestion.text.replace(FENCE_RE, '').trim() : suggestion.text;
  const needsSetup = suggestion.errorKind === 'setup' || suggestion.errorKind === 'auth';

  return (
    <section className="rounded-xl border border-indigo-500/25 bg-indigo-500/[0.05] px-3 py-2.5">
      <header className="mb-2 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300">
          <Sparkles className="h-3.5 w-3.5" />
          AI · {TASK_LABELS[suggestion.task]}
          {suggestion.status === 'loading' ? (
            <span className="inline-flex items-center gap-1 font-normal text-[var(--text-secondary)]">
              <Loader2 className="h-3 w-3 animate-spin" /> thinking…
            </span>
          ) : null}
        </span>
        <button type="button" className="icon-plain" aria-label="Dismiss AI suggestion" onClick={onDismiss}>
          <X className="h-3.5 w-3.5" />
        </button>
      </header>

      {suggestion.status === 'error' ? (
        <div className="space-y-2 text-xs">
          <p className="text-rose-300">{suggestion.text}</p>
          <div className="flex gap-2">
            {needsSetup ? (
              <button type="button" className="assist-button assist-button-primary" onClick={onOpenSetup}>
                <KeyRound className="h-3.5 w-3.5" />
                Open AI setup
              </button>
            ) : (
              <button type="button" className="assist-button" onClick={onRetry}>
                <RefreshCw className="h-3.5 w-3.5" />
                Try again
              </button>
            )}
          </div>
        </div>
      ) : null}

      {suggestion.status === 'ok' ? (
        <div className="space-y-2.5">
          {explanation ? (
            <div className="markdown-preview max-h-72 overflow-auto text-[13px] leading-relaxed">
              <ReactMarkdown>{explanation}</ReactMarkdown>
            </div>
          ) : null}
          {suggestion.code ? (
            <>
              <DiffView before={source} after={suggestion.code} />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="assist-button assist-button-primary"
                  disabled={suggestion.code === source}
                  onClick={() => onApply(suggestion.code!)}
                >
                  <Check className="h-3.5 w-3.5" />
                  Apply to cell
                </button>
                <button
                  type="button"
                  className="assist-button"
                  onClick={() => {
                    void navigator.clipboard.writeText(suggestion.code!);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy code'}
                </button>
                <button type="button" className="assist-button" onClick={onDismiss}>
                  Discard
                </button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** Help shown under a cell: offline error hints, AI suggestions and undo. */
export function CellAssist(props: CellAssistProps) {
  const hints = props.hints ?? [];
  const showErrorBar = props.hasError && props.suggestion?.status !== 'loading';
  if (!hints.length && !props.suggestion && !props.undo && !props.hasError) return null;

  return (
    <div className="space-y-2 px-4 pb-2">
      {props.undo ? (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-500/[0.07] px-3 py-1.5 text-xs text-emerald-300">
          <span className="inline-flex items-center gap-1.5">
            <Check className="h-3.5 w-3.5" />
            Applied: {props.undo.label}
          </span>
          <button type="button" className="assist-button" onClick={props.onUndo}>
            <Undo2 className="h-3.5 w-3.5" />
            Undo
          </button>
        </div>
      ) : null}

      {hints.length ? (
        <section className="space-y-2 rounded-xl border border-amber-500/20 bg-amber-500/[0.04] px-3 py-2.5">
          {hints.map((hint) => (
            <div key={`${hint.id}-${hint.line ?? ''}`} className="flex items-start gap-2.5">
              <Lightbulb className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-400" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                  <InlineMarkdown text={hint.title} />
                  {hint.line ? (
                    <span className="ml-2 rounded bg-white/5 px-1.5 py-0.5 align-middle font-mono text-[10px] font-normal text-[var(--text-secondary)]">
                      line {hint.line}
                    </span>
                  ) : null}
                </p>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  <InlineMarkdown text={hint.detail} />
                </p>
                {hint.fix && (props.hintsCurrent || !hint.fix.source) ? (
                  <button
                    type="button"
                    className="assist-button assist-button-primary mt-1"
                    disabled={props.running}
                    onClick={() => props.onApplyHint(hint)}
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    {hint.fix.label}
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {showErrorBar ? (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="assist-button assist-button-ai" disabled={props.running} onClick={() => props.onAskAi('fix')}>
            <Sparkles className="h-3.5 w-3.5" />
            Fix with AI
          </button>
          <button type="button" className="assist-button" disabled={props.running} onClick={() => props.onAskAi('explain')}>
            Explain with AI
          </button>
        </div>
      ) : null}

      {props.suggestion ? (
        <SuggestionCard
          suggestion={props.suggestion}
          source={props.source}
          onApply={props.onApplySuggestion}
          onDismiss={props.onDismissSuggestion}
          onRetry={() => props.onAskAi(props.suggestion!.task)}
          onOpenSetup={props.onOpenSetup}
        />
      ) : null}
    </div>
  );
}
