/**
 * Promise-based replacements for ``window.prompt`` / ``window.confirm``.
 * Electron does not implement ``prompt()`` at all, so every text question the
 * app asks goes through the in-app dialog rendered by ``<DialogHost />``.
 */

export interface TextRequest {
  kind: 'text';
  title: string;
  message?: string;
  label?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
}

export interface ConfirmRequest {
  kind: 'confirm';
  title: string;
  message?: string;
  confirmLabel?: string;
  danger?: boolean;
}

export type DialogRequest = (TextRequest | ConfirmRequest) & { id: number };

type Listener = (request: DialogRequest | null) => void;

interface PendingDialog {
  request: DialogRequest;
  resolve: (value: string | boolean | null) => void;
}

let current: PendingDialog | null = null;
const queue: PendingDialog[] = [];
const listeners = new Set<Listener>();
let nextId = 1;

function publish() {
  for (const listener of listeners) listener(current?.request ?? null);
}

function enqueue(request: TextRequest | ConfirmRequest): Promise<string | boolean | null> {
  return new Promise((resolve) => {
    const entry: PendingDialog = { request: { ...request, id: nextId++ }, resolve };
    if (current) {
      queue.push(entry);
    } else {
      current = entry;
      publish();
    }
  });
}

/** Ask for a line of text.  Resolves with ``null`` when cancelled. */
export async function askText(request: Omit<TextRequest, 'kind'>): Promise<string | null> {
  if (listeners.size === 0) {
    // No host mounted (unit tests): fall back to the browser prompt.
    return typeof window !== 'undefined' && typeof window.prompt === 'function'
      ? window.prompt(request.title, request.defaultValue ?? '')
      : null;
  }
  const value = await enqueue({ kind: 'text', ...request });
  return typeof value === 'string' ? value : null;
}

/** Ask a yes/no question.  Resolves with ``false`` when cancelled. */
export async function askConfirm(request: Omit<ConfirmRequest, 'kind'>): Promise<boolean> {
  if (listeners.size === 0) {
    return typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(request.title) : false;
  }
  return (await enqueue({ kind: 'confirm', ...request })) === true;
}

/** Called by the dialog host when the user answers the open request. */
export function answerDialog(id: number, value: string | boolean | null): void {
  if (!current || current.request.id !== id) return;
  const { resolve } = current;
  current = queue.shift() ?? null;
  resolve(value);
  publish();
}

export function subscribeDialogs(listener: Listener): () => void {
  listeners.add(listener);
  listener(current?.request ?? null);
  return () => {
    listeners.delete(listener);
  };
}
