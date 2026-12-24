import Editor, { type OnMount } from '@monaco-editor/react';
import { ArrowDown, ArrowUp, Check, CheckCircle2, Loader2, Pencil, Play, Square, Target, Trash2, XCircle } from 'lucide-react';
import { useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';

import type { CheckResult } from '../../learn/checks';
import type { Lang } from '../../learn/types';
import type { CellOutput, ExecutionDiagnostic } from '../../types/notebook';
import { sourceReadsStdin } from '../../utils/language';
import { configureMonaco, languageToMonaco } from '../../utils/monaco';
import { OutputPanel } from '../OutputPanel';

export interface PracticeCellState {
  id: string;
  /** 'markdown' cells are the learner's own notes. */
  type: 'code' | 'markdown';
  code: string;
  stdin: string;
  outputs: CellOutput[];
  status: 'idle' | 'running' | 'success' | 'error' | 'stopped';
  challengeId?: string;
  checking?: boolean;
  check?: CheckResult | null;
  /** A note cell being edited (otherwise shown rendered). */
  editing?: boolean;
}

interface CellFrameProps {
  index: number;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onDelete?: () => void;
}

function MoveButtons({ onMoveUp, onMoveDown, onDelete }: CellFrameProps) {
  return (
    <>
      {onMoveUp ? (
        <button type="button" className="learn-btn px-1.5" onClick={onMoveUp} aria-label="Move cell up" title="Move up">
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
      ) : null}
      {onMoveDown ? (
        <button type="button" className="learn-btn px-1.5" onClick={onMoveDown} aria-label="Move cell down" title="Move down">
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
      ) : null}
      {onDelete ? (
        <button type="button" className="learn-btn px-1.5" onClick={onDelete} aria-label="Delete cell" title="Delete cell">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </>
  );
}

interface NoteCellProps extends CellFrameProps {
  cell: PracticeCellState;
  theme: string;
  active: boolean;
  onFocus: () => void;
  onChange: (text: string) => void;
  onEditing: (editing: boolean) => void;
}

/** The learner's own notes (Markdown), like a text cell in a notebook. */
export function NoteCell(props: NoteCellProps) {
  const { cell } = props;
  const editing = cell.editing || !cell.code.trim();
  const lines = Math.max(3, cell.code.split('\n').length + 1);
  return (
    <div className={`learn-cell learn-note ${props.active ? 'active' : ''}`} data-alpha={`cell-${cell.id}`} onMouseDown={props.onFocus}>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">[{props.index}] Note</span>
        <div className="flex items-center gap-1">
          {editing ? (
            <button type="button" className="learn-btn" onClick={() => props.onEditing(false)} disabled={!cell.code.trim()}>
              <Check className="h-3.5 w-3.5" />
              Done
            </button>
          ) : (
            <button type="button" className="learn-btn" onClick={() => props.onEditing(true)}>
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
          )}
          <MoveButtons {...props} />
        </div>
      </div>
      {editing ? (
        <Editor
          height={Math.min(320, lines * 20 + 16)}
          language="markdown"
          theme={props.theme}
          value={cell.code}
          onChange={(value) => props.onChange(value ?? '')}
          onMount={(editor) => {
            editor.focus();
            editor.onDidFocusEditorText(() => props.onFocus());
          }}
          options={{
            automaticLayout: true,
            fontSize: 13,
            lineHeight: 20,
            lineNumbers: 'off',
            minimap: { enabled: false },
            padding: { top: 8, bottom: 8 },
            scrollBeyondLastLine: false,
            scrollbar: { alwaysConsumeMouseWheel: false },
            wordWrap: 'on',
            renderLineHighlight: 'none',
            placeholder: 'Write notes in Markdown: # heading, **bold**, `code`, - lists',
          }}
        />
      ) : (
        <div className="learn-prose px-4 py-3 text-[13.5px]" onDoubleClick={() => props.onEditing(true)} title="Double-click to edit">
          <ReactMarkdown>{cell.code}</ReactMarkdown>
        </div>
      )}
    </div>
  );
}

interface PracticeCellProps extends CellFrameProps {
  cell: PracticeCellState;
  lang: Lang;
  theme: string;
  active: boolean;
  challengeTitle?: string;
  onFocus: () => void;
  onChange: (code: string) => void;
  onStdinChange: (value: string) => void;
  onRun: () => void;
  onStop: () => void;
  onCheck?: () => void;
  onDiagnosticClick?: (diagnostic: ExecutionDiagnostic) => void;
}

function CheckView({ check }: { check: CheckResult }) {
  if (check.passed) {
    return (
      <div className="mx-3 mb-3 flex items-center gap-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-[13px] text-emerald-300">
        <CheckCircle2 className="h-4 w-4" />
        All {check.tests.length} tests passed!
      </div>
    );
  }
  const failed = check.tests.find((test) => !test.passed);
  return (
    <div className="mx-3 mb-3 space-y-2 rounded-lg bg-rose-500/[0.08] px-3 py-2 text-[13px]">
      <div className="flex flex-wrap gap-2">
        {check.tests.map((test, index) => (
          <span key={index} className={`inline-flex items-center gap-1 text-xs ${test.passed ? 'text-emerald-300' : 'text-rose-300'}`}>
            {test.passed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
            Test {index + 1}
          </span>
        ))}
      </div>
      {check.conceptMessage ? <p className="text-amber-300">{check.conceptMessage}</p> : null}
      {failed ? (
        failed.error ? (
          <p className="text-rose-300">Your code stopped with an error — see the output above.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {failed.stdin !== undefined ? (
              <div className="sm:col-span-2 text-xs text-[var(--text-secondary)]">
                Input: <code className="font-mono">{failed.stdin}</code>
              </div>
            ) : null}
            <div>
              <div className="mb-1 text-[11px] uppercase tracking-wide text-[var(--text-secondary)]">Expected</div>
              <pre className="learn-code max-h-40">{failed.expected || ' '}</pre>
            </div>
            <div>
              <div className="mb-1 text-[11px] uppercase tracking-wide text-[var(--text-secondary)]">Your output</div>
              <pre className="learn-code max-h-40">{failed.got || '(nothing printed)'}</pre>
            </div>
          </div>
        )
      ) : null}
    </div>
  );
}

export function PracticeCell(props: PracticeCellProps) {
  const { cell, lang } = props;
  const runRef = useRef(props.onRun);
  runRef.current = props.onRun;
  const focusRef = useRef(props.onFocus);
  focusRef.current = props.onFocus;
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);

  const lines = Math.max(4, cell.code.split('\n').length + 1);
  const height = Math.min(380, lines * 20 + 16);
  const running = cell.status === 'running';
  const readsInput = sourceReadsStdin(cell.code, lang) || cell.stdin.length > 0;

  const handleMount: OnMount = (editor, monaco) => {
    configureMonaco(monaco);
    editorRef.current = editor;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current());
    editor.onDidFocusEditorText(() => focusRef.current());
  };

  useEffect(() => {
    if (props.active && cell.code === '' && editorRef.current) editorRef.current.focus();
  }, [props.active, cell.code]);

  return (
    <div className={`learn-cell ${props.active ? 'active' : ''}`} data-alpha={`cell-${cell.id}`} onMouseDown={props.onFocus}>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs font-semibold text-[var(--text-secondary)]">
          <span className="font-mono opacity-70">[{props.index}]</span>
          {props.challengeTitle ? (
            <>
              <Target className="h-3.5 w-3.5 text-amber-300" />
              <span className="truncate" title="Challenge cells run on their own">Challenge: {props.challengeTitle}</span>
            </>
          ) : (
            'Code'
          )}
        </span>
        <div className="flex items-center gap-1.5">
          {running || cell.checking ? (
            <button type="button" className="learn-btn" onClick={props.onStop}>
              <Square className="h-3.5 w-3.5" />
              Stop
            </button>
          ) : (
            <button type="button" className="learn-btn" onClick={props.onRun} title="Run (Ctrl+Enter)" data-alpha={`run-${cell.id}`}>
              <Play className="h-3.5 w-3.5" />
              Run
            </button>
          )}
          {props.onCheck ? (
            <button type="button" className="learn-btn learn-btn-go" onClick={props.onCheck} disabled={running || cell.checking}>
              {cell.checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              Check
            </button>
          ) : null}
          <MoveButtons {...props} />
        </div>
      </div>
      <Editor
        height={height}
        language={languageToMonaco(lang)}
        theme={props.theme}
        value={cell.code}
        beforeMount={configureMonaco}
        onMount={handleMount}
        onChange={(value) => props.onChange(value ?? '')}
        options={{
          automaticLayout: true,
          fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
          fontSize: 13,
          lineHeight: 20,
          lineNumbers: 'on',
          minimap: { enabled: false },
          padding: { top: 8, bottom: 8 },
          scrollBeyondLastLine: false,
          scrollbar: { alwaysConsumeMouseWheel: false },
          tabSize: 4,
          wordWrap: 'on',
          renderLineHighlight: 'line',
        }}
      />
      {readsInput ? (
        <div className="flex items-center gap-2 border-t border-[var(--border-subtle)] px-3 py-2">
          <label className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]" htmlFor={`stdin-${cell.id}`}>
            Input
          </label>
          <input
            id={`stdin-${cell.id}`}
            value={cell.stdin}
            onChange={(event) => props.onStdinChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') props.onRun();
            }}
            placeholder="Values your program reads, e.g. 3 4"
            className="min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-base)] px-2 py-1 font-mono text-xs outline-none focus:border-indigo-500/60"
          />
        </div>
      ) : null}
      {cell.outputs.length ? (
        <div className="border-t border-[var(--border-subtle)]">
          <OutputPanel outputs={cell.outputs} onDiagnosticClick={props.onDiagnosticClick ?? (() => undefined)} />
        </div>
      ) : null}
      {cell.check && !cell.checking ? <CheckView check={cell.check} /> : null}
    </div>
  );
}
