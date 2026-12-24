import { Check, Copy, ExternalLink, RefreshCw, Wrench } from 'lucide-react';
import { useState } from 'react';

import type { NotebookLanguage, ToolchainInfo } from '../types/notebook';
import { LANGUAGE_LABELS, TOOLCHAIN_KIND, installSteps } from '../utils/language';

interface ToolchainNoticeProps {
  language: NotebookLanguage;
  toolchain?: ToolchainInfo | null;
  checking?: boolean;
  onRecheck: () => void;
}

function platformName(): string {
  if (typeof window === 'undefined') return 'linux';
  const bridged = window.codebook?.platform;
  if (bridged) return bridged;
  const agent = navigator.userAgent.toLowerCase();
  if (agent.includes('windows')) return 'win32';
  if (agent.includes('mac')) return 'darwin';
  return 'linux';
}

function openLink(url: string) {
  const bridge = window.codebook;
  if (bridge?.openExternal) void bridge.openExternal(url);
  else window.open(url, '_blank', 'noopener,noreferrer');
}

/** Shown above the cells when the notebook's language cannot run here. */
export function ToolchainNotice({ language, toolchain, checking = false, onRecheck }: ToolchainNoticeProps) {
  const [copied, setCopied] = useState<string | null>(null);
  if (!toolchain || toolchain.available) return null;
  const steps = installSteps(language, platformName());

  const copy = async (command: string) => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(command);
      window.setTimeout(() => setCopied((value) => (value === command ? null : value)), 1500);
    } catch {
      // Clipboard may be unavailable; the command is still visible to select.
    }
  };

  return (
    <section
      role="status"
      className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-4 py-3 text-sm text-[var(--text-primary)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Wrench className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-500" />
          <div>
            <p className="font-semibold">
              {LANGUAGE_LABELS[language]} {TOOLCHAIN_KIND[language].toLowerCase()} not found
            </p>
            {toolchain.error ? (
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{toolchain.error}</p>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={onRecheck}
          disabled={checking}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
          Re-check
        </button>
      </div>

      <ol className="mt-3 space-y-2 pl-6 text-xs">
        {steps.map((step) => (
          <li key={`${step.label}-${step.command ?? step.url}`} className="list-decimal">
            <span className="text-[var(--text-secondary)]">{step.label}</span>
            {step.command ? (
              <div className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded bg-black/20 px-2 py-1 font-mono text-[12px]">{step.command}</code>
                <button
                  type="button"
                  className="icon-plain"
                  aria-label="Copy command"
                  title="Copy command"
                  onClick={() => void copy(step.command!)}
                >
                  {copied === step.command ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
            ) : null}
            {step.url ? (
              <button
                type="button"
                onClick={() => openLink(step.url!)}
                className="ml-1 inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300"
              >
                {step.url.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                <ExternalLink className="h-3 w-3" />
              </button>
            ) : null}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[11px] text-[var(--text-secondary)]">
        After installing, press Re-check. If it is installed somewhere unusual, set its folder on PATH and restart CodeBook.
      </p>
    </section>
  );
}
