import { ArrowLeft, Check, ClipboardPaste, ExternalLink, Eye, EyeOff, Loader2, ShieldCheck, Sparkles, X, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { api } from '../services/api';
import {
  KEY_PAGES,
  PROVIDER_LABELS,
  detectProvider,
  extractKey,
  openExternal,
  readClipboardText,
  type AIKeys,
  type AIProvider,
} from '../utils/aiKeys';

interface AISetupDialogProps {
  open: boolean;
  keys: AIKeys;
  /** Where keys end up: shown in the privacy note. */
  keyStorage: 'os' | 'basic' | 'none';
  /** Why the dialog opened, e.g. "Fix with AI needs a key". */
  reason?: string | null;
  onClose: () => void;
  onComplete: (provider: AIProvider, key: string) => void;
}

type TestState =
  | { state: 'idle' }
  | { state: 'testing' }
  | { state: 'ok'; message: string }
  | { state: 'limited'; message: string }
  | { state: 'error'; message: string };

const PROVIDERS: Array<{ id: AIProvider; tagline: string; points: string[] }> = [
  {
    id: 'groq',
    tagline: 'Recommended',
    points: ['Free tier, no card needed', 'Very fast answers', 'Sign in with Google, GitHub or email'],
  },
  {
    id: 'gemini',
    tagline: 'Google',
    points: ['Free tier with a Google account', 'Good at long notebooks', 'Works as a backup to Groq'],
  },
];

const STEPS: Record<AIProvider, string[]> = {
  groq: ['Sign in on the Groq console.', 'Click **Create API Key**, type any name, and confirm.', 'Copy the key (it starts with `gsk_`).'],
  gemini: ['Sign in with your Google account.', 'Click **Create API key** (pick or create any project).', 'Copy the key (it starts with `AIza`).'],
};

function Rich({ text }: { text: string }) {
  // Tiny formatter for **bold** and `code` in the step texts.
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith('**') ? (
          <strong key={index} className="text-[var(--text-primary)]">
            {part.slice(2, -2)}
          </strong>
        ) : part.startsWith('`') ? (
          <code key={index} className="rounded bg-black/20 px-1 font-mono text-[11px]">
            {part.slice(1, -1)}
          </code>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

/** One-minute guided setup for the user's own free AI key. */
export function AISetupDialog({ open, keys, keyStorage, reason, onClose, onComplete }: AISetupDialogProps) {
  const [step, setStep] = useState<'choose' | 'key'>('choose');
  const [provider, setProvider] = useState<AIProvider>('groq');
  const [key, setKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [test, setTest] = useState<TestState>({ state: 'idle' });
  const testIdRef = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const existing = keys.groq ? 'groq' : keys.gemini ? 'gemini' : null;
    setProvider(existing ?? 'groq');
    setKey(existing ? keys[existing] : '');
    setStep(existing ? 'key' : 'choose');
    setNote(null);
    setShowKey(false);
    setTest({ state: 'idle' });
    // Only on open: the dialog owns its draft afterwards.
  }, [open]);

  useEffect(() => {
    if (open && step === 'key') window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [open, step]);

  // Test the key automatically once it looks complete.
  useEffect(() => {
    if (!open || step !== 'key') return;
    const candidate = key.trim();
    const detected = detectProvider(candidate);
    if (!candidate || detected === 'openai' || detected === 'anthropic' || (detected === null && candidate.length < 20)) {
      setTest({ state: 'idle' });
      return;
    }
    const id = ++testIdRef.current;
    setTest({ state: 'testing' });
    const handle = window.setTimeout(async () => {
      try {
        const result = await api.aiTestConnection({ provider, apiKey: candidate });
        if (id !== testIdRef.current) return;
        if (result.status === 'connected') setTest({ state: 'ok', message: `Connected to ${PROVIDER_LABELS[provider]}.` });
        else if (result.status === 'limited') setTest({ state: 'limited', message: result.message });
        else setTest({ state: 'error', message: result.message });
      } catch (error) {
        if (id === testIdRef.current) setTest({ state: 'error', message: (error as Error).message });
      }
    }, 450);
    return () => window.clearTimeout(handle);
  }, [key, provider, open, step]);

  if (!open) return null;

  const acceptKey = (raw: string) => {
    const value = extractKey(raw);
    setKey(value);
    const detected = detectProvider(value);
    if (detected === 'groq' || detected === 'gemini') {
      if (detected !== provider) {
        setProvider(detected);
        setNote(`This is a ${PROVIDER_LABELS[detected]} key, so CodeBook switched to ${PROVIDER_LABELS[detected]}.`);
      } else {
        setNote(null);
      }
    } else if (detected === 'openai' || detected === 'anthropic') {
      setNote(`That looks like ${detected === 'openai' ? 'an OpenAI' : 'an Anthropic'} key. CodeBook currently works with Groq or Gemini keys.`);
    } else if (value.length >= 20) {
      setNote(`${PROVIDER_LABELS[provider]} keys usually start with ${provider === 'groq' ? 'gsk_' : 'AIza'}. Check that you copied the whole key.`);
    } else {
      setNote(null);
    }
  };

  const paste = async () => {
    const text = await readClipboardText();
    if (text.trim()) acceptKey(text);
    else setNote('The clipboard is empty. Copy the key first, or paste it with Ctrl+V.');
  };

  const canFinish = test.state === 'ok' || test.state === 'limited';
  const statusLine =
    test.state === 'testing' ? (
      <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking the key…
      </span>
    ) : test.state === 'ok' ? (
      <span className="inline-flex items-center gap-1.5 text-emerald-400">
        <Check className="h-3.5 w-3.5" /> {test.message}
      </span>
    ) : test.state === 'limited' ? (
      <span className="text-amber-400">Key accepted, but a test request failed: {test.message}</span>
    ) : test.state === 'error' ? (
      <span className="text-rose-400">{test.message}</span>
    ) : null;

  const storageText =
    keyStorage === 'os'
      ? 'Your key is saved in this computer’s secure credential store.'
      : keyStorage === 'basic'
      ? 'Your key is saved on this computer (no system keyring was found, so it is only lightly protected).'
      : 'Your key is saved in this browser’s local storage on this computer.';

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="new-notebook-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-setup-title"
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
        }}
        style={{ width: 'min(560px, calc(100vw - 32px))' }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="dialog-icon">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 id="ai-setup-title" className="text-base font-semibold text-[var(--text-primary)]">
                Set up AI in about a minute
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {reason ? `${reason} ` : ''}AI features use your own free key from Groq or Google.
              </p>
            </div>
          </div>
          <button type="button" className="icon-plain" aria-label="Close" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </div>

        {step === 'choose' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {PROVIDERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setProvider(item.id);
                  setKey(keys[item.id]);
                  setNote(null);
                  setStep('key');
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left transition hover:border-indigo-400/60 hover:bg-[var(--bg-surface-hover)]"
              >
                <div className="flex items-center justify-between">
                  <strong className="text-sm text-[var(--text-primary)]">{PROVIDER_LABELS[item.id]}</strong>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      item.id === 'groq' ? 'bg-indigo-500/20 text-indigo-300' : 'bg-white/5 text-[var(--text-secondary)]'
                    }`}
                  >
                    {item.tagline}
                  </span>
                </div>
                <ul className="mt-2 space-y-1 text-xs text-[var(--text-secondary)]">
                  {item.points.map((point) => (
                    <li key={point} className="flex items-start gap-1.5">
                      <Zap className="mt-0.5 h-3 w-3 flex-shrink-0 text-indigo-400" />
                      {point}
                    </li>
                  ))}
                </ul>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <ol className="space-y-3 text-xs text-[var(--text-secondary)]">
              <li className="flex gap-3">
                <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-[11px] font-semibold text-indigo-300">
                  1
                </span>
                <div className="flex-1 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => openExternal(KEY_PAGES[provider])}
                    className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    Open the {PROVIDER_LABELS[provider]} key page
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                  <p>
                    <Rich text={STEPS[provider][0]} />
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-[11px] font-semibold text-indigo-300">
                  2
                </span>
                <p className="flex-1">
                  <Rich text={STEPS[provider][1]} /> <Rich text={STEPS[provider][2]} />
                </p>
              </li>
              <li className="flex gap-3">
                <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-[11px] font-semibold text-indigo-300">
                  3
                </span>
                <div className="flex-1 space-y-2">
                  <p>Paste it here. CodeBook checks it right away.</p>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        ref={inputRef}
                        type={showKey ? 'text' : 'password'}
                        value={key}
                        onChange={(event) => acceptKey(event.target.value)}
                        placeholder={provider === 'groq' ? 'gsk_…' : 'AIza…'}
                        autoComplete="off"
                        spellCheck={false}
                        className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 pr-9 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-indigo-500/60"
                      />
                      <button
                        type="button"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        aria-label={showKey ? 'Hide key' : 'Show key'}
                        onClick={() => setShowKey((value) => !value)}
                      >
                        {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => void paste()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                    >
                      <ClipboardPaste className="h-3.5 w-3.5" />
                      Paste
                    </button>
                  </div>
                  {note ? <p className="text-[11px] text-amber-300">{note}</p> : null}
                  {statusLine ? <p className="text-[11px]">{statusLine}</p> : null}
                </div>
              </li>
            </ol>

            <p className="flex items-start gap-2 rounded-lg bg-white/[0.03] px-3 py-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-emerald-400" />
              <span>
                {storageText} CodeBook sends AI requests straight to {PROVIDER_LABELS[provider]}; only the code you ask
                about is shared with them. Free tiers have rate limits; add both keys to fall back automatically.
              </span>
            </p>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          {step === 'key' ? (
            <button type="button" className="home-secondary-button" onClick={() => setStep('choose')}>
              <ArrowLeft className="h-4 w-4" />
              Other provider
            </button>
          ) : (
            <span className="text-[11px] text-[var(--text-secondary)]">You can change this later in Settings.</span>
          )}
          <div className="flex gap-2">
            <button type="button" className="home-secondary-button" onClick={onClose}>
              Not now
            </button>
            {step === 'key' ? (
              <button
                type="button"
                className="home-primary-button"
                disabled={!canFinish}
                onClick={() => onComplete(provider, key.trim())}
              >
                <Sparkles className="h-4 w-4" />
                Start using AI
              </button>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
