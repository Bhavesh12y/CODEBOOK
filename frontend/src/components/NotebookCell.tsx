import { useEffect, useRef, useState, type ReactNode } from 'react';
import Editor, { type Monaco, type OnMount } from '@monaco-editor/react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';

import type { CellStatus, ExecutionDiagnostic, InteractiveTerminalState, NotebookCell as NotebookCellType, NotebookLanguage } from '../types/notebook';
import { configureMonaco, languageToMonaco, monacoKeybinding, registerCellEditor, type CellEditor } from '../utils/monaco';
import { CellActionButton } from './CellActionButton';
import { OutputPanel } from './OutputPanel';
import { StatusPill } from './StatusPill';

/** Editor keyboard shortcuts, as written in the settings ("Shift+Enter"). */
export interface CellShortcuts {
  runCell: string;
  runCellInPlace: string;
  runAndInsert: string;
  commandPalette: string;
}

interface NotebookCellProps {
  cell: NotebookCellType;
  index: number;
  /** Position (1-based) of any cell in the notebook, for diagnostics. */
  cellNumber?: (cellId: string) => number | undefined;
  selected: boolean;
  minimap: boolean;
  theme: string;
  running: boolean;
  notebookLanguage?: NotebookLanguage;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  aiEnabled?: boolean;
  smoothCaret?: boolean;
  stdin: string;
  readsStdin?: boolean;
  inputPrompt?: string;
  terminal?: InteractiveTerminalState;
  terminalInput?: string;
  onSelect: () => void;
  onChange: (source: string) => void;
  onStdinChange: (value: string) => void;
  onSubmitStdin: () => void;
  onTerminalInputChange?: (value: string) => void;
  onTerminalInputSubmit?: () => void;
  onTerminalInterrupt?: () => void;
  onRun: () => void;
  /** Shift+Enter: run, then move to the next cell. */
  onRunAndAdvance?: () => void;
  /** Alt+Enter: run, then insert a cell below. */
  onRunAndInsert?: () => void;
  onOpenPalette?: () => void;
  shortcuts?: CellShortcuts;
  onAddCode: () => void;
  onAddMarkdown: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onClearOutput: () => void;
  onToggleType: () => void;
  onEnhanceWithAi: () => void;
  /** Error hints / AI suggestions rendered under the outputs. */
  assist?: ReactNode;
  onEditMarkdown: () => void;
  onDiagnosticClick: (diagnostic: ExecutionDiagnostic) => void;
}

function statusLabel(status: CellStatus): string {
  if (status === 'idle') return 'Idle';
  return status[0].toUpperCase() + status.slice(1);
}

function stopClick(event: React.MouseEvent) {
  event.stopPropagation();
}

export function NotebookCell(props: NotebookCellProps) {
  const isMarkdownRendered =
    props.cell.type === 'markdown' && props.cell.outputs.some((output) => output.type === 'markdown');
  const editorHeight = Math.min(
    520,
    Math.max(props.cell.type === 'markdown' ? 130 : 150, props.cell.source.split('\n').length * 22 + 48),
  );
  const monacoLanguage = props.cell.type === 'markdown' ? 'markdown' : languageToMonaco(props.notebookLanguage);

  // Handlers are read through refs: Monaco actions are registered once.
  const handlersRef = useRef(props);
  handlersRef.current = props;
  const onSelectRef = useRef(props.onSelect);
  onSelectRef.current = props.onSelect;
  const [editor, setEditor] = useState<{ editor: CellEditor; monaco: Monaco } | null>(null);
  const cellId = props.cell.id;

  useEffect(() => {
    if (!editor) return;
    return registerCellEditor(cellId, editor.editor);
  }, [cellId, editor]);

  const shortcuts = props.shortcuts;
  useEffect(() => {
    if (!editor) return;
    const { editor: instance, monaco } = editor;
    const bindings: Array<{ id: string; label: string; shortcut: string | undefined; run: () => void }> = [
      {
        id: 'codebook.run-and-advance',
        label: 'Run Cell and Select Next',
        shortcut: shortcuts?.runCell ?? 'Shift+Enter',
        run: () => (handlersRef.current.onRunAndAdvance ?? handlersRef.current.onRun)(),
      },
      {
        id: 'codebook.run-in-place',
        label: 'Run Cell',
        shortcut: shortcuts?.runCellInPlace ?? 'Ctrl+Enter',
        run: () => handlersRef.current.onRun(),
      },
      {
        id: 'codebook.run-and-insert',
        label: 'Run Cell and Insert Below',
        shortcut: shortcuts?.runAndInsert ?? 'Alt+Enter',
        run: () => (handlersRef.current.onRunAndInsert ?? handlersRef.current.onRun)(),
      },
      {
        id: 'codebook.command-palette',
        label: 'CodeBook: Command Palette',
        shortcut: shortcuts?.commandPalette ?? 'Ctrl+Shift+P',
        run: () => handlersRef.current.onOpenPalette?.(),
      },
    ];
    const disposables = bindings.map((binding) => {
      const keybinding = binding.shortcut ? monacoKeybinding(monaco, binding.shortcut) : null;
      return instance.addAction({
        id: binding.id,
        label: binding.label,
        keybindings: keybinding === null ? [] : [keybinding],
        run: () => {
          onSelectRef.current();
          binding.run();
        },
      });
    });
    return () => disposables.forEach((disposable) => disposable.dispose());
  }, [editor, shortcuts?.runCell, shortcuts?.runCellInPlace, shortcuts?.runAndInsert, shortcuts?.commandPalette]);

  const handleMount: OnMount = (instance, monaco) => {
    configureMonaco(monaco);
    setEditor({ editor: instance, monaco });
    const editor = instance;
    editor.onDidFocusEditorWidget(() => {
      onSelectRef.current();
    });
    editor.onDidFocusEditorText(() => {
      onSelectRef.current();
    });
    editor.onMouseDown(() => {
      onSelectRef.current();
    });
    editor.onDidChangeCursorPosition(() => {
      onSelectRef.current();
    });
  };

  return (
    <article
      className={`relative flex flex-col rounded-2xl transition-all duration-200 overflow-hidden ${
        props.selected
          ? 'border border-[var(--border-strong)] shadow-[0_8px_32px_rgba(0,0,0,0.36)] bg-[var(--bg-surface)] backdrop-blur-2xl z-10'
          : 'border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--bg-surface)] backdrop-blur-xl z-0'
      }`}
      onClick={props.onSelect}
      onMouseDown={props.onSelect}
      onFocus={props.onSelect}
    >
      {/* Seamless header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-transparent px-4 pt-3 pb-1.5">
        <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)]">
          <span className="inline-flex h-5 min-w-[22px] items-center justify-center rounded bg-white/[0.05] px-1.5 font-mono text-[11px] text-[var(--text-primary)] font-semibold">
            {props.index + 1}
          </span>
          {props.cell.type === 'code' && props.cell.executionCount ? (
            <span className="font-mono text-[10px] text-[var(--text-secondary)] opacity-70">
              [{props.cell.executionCount}]
            </span>
          ) : null}
          <span className="font-semibold uppercase text-[10px] tracking-wider text-[var(--text-secondary)]">
            {props.cell.type === 'code' ? 'Code Cell' : 'Markdown'}
          </span>
          <StatusPill status={props.cell.status} label={statusLabel(props.cell.status)} />
          <span className="text-[11px] font-mono text-[var(--text-secondary)] opacity-80">
            {props.cell.executionTime ? `${props.cell.executionTime.toFixed(3)}s` : statusLabel(props.cell.status)}
          </span>
        </div>

        <div className="flex items-center justify-end gap-1">
          <CellActionButton
            icon={props.cell.type === 'code' ? <Play className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
            label={props.cell.type === 'code' ? `Run cell (${props.shortcuts?.runCellInPlace ?? 'Ctrl+Enter'})` : 'Render markdown'}
            onClick={props.onRun}
            disabled={props.running}
          />
          {isMarkdownRendered ? (
            <CellActionButton icon={<Pencil className="h-3.5 w-3.5" />} label="Edit markdown" onClick={props.onEditMarkdown} />
          ) : null}
          <CellActionButton
            icon={<ArrowLeftRight className="h-3.5 w-3.5" />}
            label={props.cell.type === 'code' ? 'Convert to Markdown' : 'Convert to Code'}
            onClick={props.onToggleType}
          />
          <span className="mx-1 h-3.5 w-px bg-white/10" />
          <CellActionButton icon={<ChevronUp className="h-3.5 w-3.5" />} label="Move cell up" onClick={props.onMoveUp} disabled={!props.canMoveUp} />
          <CellActionButton icon={<ChevronDown className="h-3.5 w-3.5" />} label="Move cell down" onClick={props.onMoveDown} disabled={!props.canMoveDown} />
          <span className="mx-1 h-3.5 w-px bg-white/10" />
          <CellActionButton icon={<Copy className="h-3.5 w-3.5" />} label="Duplicate cell" onClick={props.onDuplicate} />
          <CellActionButton icon={<XCircle className="h-3.5 w-3.5" />} label="Clear output" onClick={props.onClearOutput} />
          <CellActionButton icon={<Trash2 className="h-3.5 w-3.5" />} label="Delete cell" onClick={props.onDelete} />
          <span className="mx-1 h-3.5 w-px bg-white/10" />
          <CellActionButton
            label="Enhance"
            variant="ai"
            onClick={props.onEnhanceWithAi}
            disabled={props.running || props.cell.type !== 'code'}
          />
        </div>
      </div>

      <div className="grid gap-0 bg-transparent">
        {!isMarkdownRendered ? (
          <Editor
            key={props.cell.id}
            height={editorHeight}
            language={monacoLanguage}
            theme={props.theme}
            value={props.cell.source}
            beforeMount={configureMonaco}
            onMount={handleMount}
            onChange={(value) => props.onChange(value ?? '')}
            options={{
              automaticLayout: true,
              bracketPairColorization: { enabled: true },
              folding: true,
              fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
              fontSize: 13,
              lineHeight: 22,
              lineNumbers: 'on',
              minimap: { enabled: props.minimap },
              padding: { top: 10, bottom: 10 },
              scrollBeyondLastLine: false,
              scrollbar: {
                alwaysConsumeMouseWheel: false,
              },
              tabSize: 4,
              wordWrap: 'on',
              renderLineHighlight: 'all',
              cursorSmoothCaretAnimation: props.smoothCaret ? 'on' : 'off',
            }}
          />
        ) : null}
      </div>

      <OutputPanel
        outputs={props.cell.outputs}
        stdin={props.stdin}
        readsStdin={props.readsStdin}
        inputPrompt={props.inputPrompt}
        terminal={props.terminal}
        terminalInput={props.terminalInput}
        onStdinChange={props.onStdinChange}
        onSubmitStdin={props.onSubmitStdin}
        onTerminalInputChange={props.onTerminalInputChange}
        onTerminalInputSubmit={props.onTerminalInputSubmit}
        onTerminalInterrupt={props.onTerminalInterrupt}
        onDiagnosticClick={props.onDiagnosticClick}
        cellNumber={props.cellNumber}
      />

      {props.assist}

      <div className="flex items-center justify-center gap-2 bg-transparent px-4 pb-2.5 pt-1 transition-opacity">
        <button
          type="button"
          className="flex items-center justify-center gap-1.5 px-3 py-1 text-[11px] font-medium tracking-wide text-slate-400 uppercase bg-white/[0.03] hover:bg-white/[0.08] hover:text-white rounded-md transition-all"
          onClick={(event) => {
            stopClick(event);
            props.onAddCode();
          }}
        >
          <Plus className="h-3 w-3" />
          Code
        </button>
        <button
          type="button"
          className="flex items-center justify-center gap-1.5 px-3 py-1 text-[11px] font-medium tracking-wide text-slate-400 uppercase bg-white/[0.03] hover:bg-white/[0.08] hover:text-white rounded-md transition-all"
          onClick={(event) => {
            stopClick(event);
            props.onAddMarkdown();
          }}
        >
          <Plus className="h-3 w-3" />
          Markdown
        </button>
      </div>
    </article>
  );
}
