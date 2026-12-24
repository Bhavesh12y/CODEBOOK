import { AlertTriangle, HelpCircle, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { answerDialog, subscribeDialogs, type DialogRequest } from '../utils/dialogs';

/** Renders the dialog requested through ``askText`` / ``askConfirm``. */
export function DialogHost() {
  const [request, setRequest] = useState<DialogRequest | null>(null);
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => subscribeDialogs(setRequest), []);

  useEffect(() => {
    if (!request) return;
    setValue(request.kind === 'text' ? request.defaultValue ?? '' : '');
    window.setTimeout(() => {
      if (request.kind === 'text') inputRef.current?.select();
      else confirmRef.current?.focus();
    }, 0);
  }, [request]);

  if (!request) return null;

  const cancel = () => answerDialog(request.id, request.kind === 'text' ? null : false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    answerDialog(request.id, request.kind === 'text' ? value : true);
  };
  const danger = request.kind === 'confirm' && request.danger;
  const Icon = danger ? AlertTriangle : HelpCircle;

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={cancel}>
      <form
        className="new-notebook-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="codebook-dialog-title"
        onSubmit={submit}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            cancel();
          }
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="dialog-icon">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <h2 id="codebook-dialog-title" className="text-base font-semibold text-[var(--text-primary)]">
                {request.title}
              </h2>
              {request.message ? (
                <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">{request.message}</p>
              ) : null}
            </div>
          </div>
          <button type="button" className="icon-plain" aria-label="Close dialog" onClick={cancel}>
            <X className="h-4 w-4" />
          </button>
        </div>

        {request.kind === 'text' ? (
          <label className="dialog-field">
            {request.label ? <span>{request.label}</span> : null}
            <input
              ref={inputRef}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={request.placeholder}
              spellCheck={false}
            />
          </label>
        ) : null}

        <div className="flex justify-end gap-2">
          <button type="button" className="home-secondary-button" onClick={cancel}>
            Cancel
          </button>
          <button
            ref={confirmRef}
            type="submit"
            className={danger ? 'home-primary-button !bg-rose-600 hover:!bg-rose-500' : 'home-primary-button'}
            disabled={request.kind === 'text' && !value.trim()}
          >
            {request.confirmLabel ?? 'OK'}
          </button>
        </div>
      </form>
    </div>
  );
}
