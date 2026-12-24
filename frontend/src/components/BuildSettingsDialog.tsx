import { SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

import type { BuildOptions, NotebookLanguage } from '../types/notebook';
import { LANGUAGE_LABELS, STANDARD_CHOICES } from '../utils/language';

interface BuildSettingsDialogProps {
  open: boolean;
  language: NotebookLanguage;
  options: BuildOptions | null | undefined;
  onClose: () => void;
  onSave: (options: BuildOptions | null) => void;
}

const OPTIMIZATION_CHOICES: Array<{ value: NonNullable<BuildOptions['optimization']>; label: string }> = [
  { value: '', label: 'Default (-O0, fastest compile)' },
  { value: 'O1', label: '-O1' },
  { value: 'O2', label: '-O2 (recommended for benchmarks)' },
  { value: 'O3', label: '-O3' },
  { value: 'Os', label: '-Os (small code)' },
];

/** Per-notebook compiler and runtime flags, stored in the notebook file. */
export function BuildSettingsDialog({ open, language, options, onClose, onSave }: BuildSettingsDialogProps) {
  const [draft, setDraft] = useState<BuildOptions>({});

  useEffect(() => {
    if (open) setDraft({ ...(options ?? {}) });
  }, [open, options]);

  if (!open) return null;

  const java = language === 'java';
  const set = (patch: Partial<BuildOptions>) => setDraft((current) => ({ ...current, ...patch }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const cleaned: BuildOptions = {
      standard: draft.standard?.trim() || '',
      optimization: java ? '' : draft.optimization || '',
      extraFlags: draft.extraFlags?.trim() || '',
      linkFlags: java ? '' : draft.linkFlags?.trim() || '',
      runtimeFlags: java ? draft.runtimeFlags?.trim() || '' : '',
    };
    onSave(Object.values(cleaned).some(Boolean) ? cleaned : null);
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <form
        className="new-notebook-dialog"
        onSubmit={submit}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="dialog-icon">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Build settings</h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {LANGUAGE_LABELS[language]} options for this notebook only. Saved with the notebook.
              </p>
            </div>
          </div>
          <button type="button" className="icon-plain" aria-label="Close dialog" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="dialog-field">
          <span>{java ? 'Java release (--release)' : 'Language standard (-std)'}</span>
          <select value={draft.standard ?? ''} onChange={(event) => set({ standard: event.target.value })}>
            {STANDARD_CHOICES[language].map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
            {draft.standard && !STANDARD_CHOICES[language].some((choice) => choice.value === draft.standard) ? (
              <option value={draft.standard}>{draft.standard}</option>
            ) : null}
          </select>
        </label>

        {!java ? (
          <label className="dialog-field">
            <span>Optimization</span>
            <select
              value={draft.optimization ?? ''}
              onChange={(event) => set({ optimization: event.target.value as BuildOptions['optimization'] })}
            >
              {OPTIMIZATION_CHOICES.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className="dialog-field">
          <span>{java ? 'Extra javac flags' : 'Extra compiler flags'}</span>
          <input
            value={draft.extraFlags ?? ''}
            onChange={(event) => set({ extraFlags: event.target.value })}
            placeholder={java ? '-Xlint:all' : '-Wall -Wextra -DDEBUG'}
            spellCheck={false}
          />
        </label>

        {java ? (
          <label className="dialog-field">
            <span>JVM flags</span>
            <input
              value={draft.runtimeFlags ?? ''}
              onChange={(event) => set({ runtimeFlags: event.target.value })}
              placeholder="-Xmx1g -ea"
              spellCheck={false}
            />
          </label>
        ) : (
          <label className="dialog-field">
            <span>Linker flags / libraries</span>
            <input
              value={draft.linkFlags ?? ''}
              onChange={(event) => set({ linkFlags: event.target.value })}
              placeholder={language === 'c' ? '-lm' : '-lpthread'}
              spellCheck={false}
            />
          </label>
        )}

        <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
          Changing these marks earlier cells as not yet run, because they will be rebuilt with the new flags.
          {language === 'cpp' || language === 'c'
            ? ' Older compilers may not know the newest standards; the cell error will say so.'
            : ''}
        </p>

        <div className="flex justify-between gap-2">
          <button type="button" className="home-secondary-button" onClick={() => setDraft({})}>
            Reset to defaults
          </button>
          <div className="flex gap-2">
            <button type="button" className="home-secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="home-primary-button">
              Save
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
