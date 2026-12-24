/**
 * The user's own AI keys (Groq / Gemini).
 *
 * In the desktop app keys live in the OS credential store (see
 * ``electron/secrets.cjs``) and never in localStorage; the browser build keeps
 * them in local settings.  Code that sends AI requests reads them from the
 * in-memory cache here, which the app fills at start-up.
 */

export type AIProvider = 'groq' | 'gemini';

export interface AIKeys {
  groq: string;
  gemini: string;
}

export const KEY_PAGES: Record<AIProvider, string> = {
  groq: 'https://console.groq.com/keys',
  gemini: 'https://aistudio.google.com/apikey',
};

export const PROVIDER_LABELS: Record<AIProvider, string> = { groq: 'Groq', gemini: 'Gemini' };

const KEY_PATTERNS: Array<[AIProvider | 'openai' | 'anthropic', RegExp]> = [
  ['groq', /gsk_[A-Za-z0-9]{20,}/],
  ['gemini', /AIza[0-9A-Za-z_-]{30,}/],
  ['anthropic', /sk-ant-[A-Za-z0-9_-]{20,}/],
  ['openai', /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/],
];

/** Which service a key belongs to, judged by its prefix. */
export function detectProvider(key: string): AIProvider | 'openai' | 'anthropic' | null {
  const text = key.trim();
  for (const [provider, pattern] of KEY_PATTERNS) {
    if (new RegExp(`^${pattern.source}$`).test(text)) return provider;
  }
  return null;
}

/** Pull a key out of pasted text (people often copy quotes, spaces or a
 * whole "GROQ_API_KEY=..." line). Falls back to the trimmed text. */
export function extractKey(text: string): string {
  for (const [, pattern] of KEY_PATTERNS) {
    const match = text.match(pattern);
    if (match) return match[0];
  }
  return text.trim().replace(/^["'`]+|["'`]+$/g, '');
}

let cache: AIKeys = { groq: '', gemini: '' };

export function cachedAiKeys(): AIKeys {
  return cache;
}

export function setCachedAiKeys(keys: AIKeys): void {
  cache = { groq: keys.groq.trim(), gemini: keys.gemini.trim() };
}

function bridge() {
  return typeof window === 'undefined' ? undefined : window.codebook;
}

/** 'os' (real credential store), 'basic' (Linux without a keyring) or 'none'. */
export async function keyStorageKind(): Promise<'os' | 'basic' | 'none'> {
  const secrets = bridge()?.secrets;
  if (!secrets) return 'none';
  try {
    const status = await secrets.status();
    return status.available ? status.backend : 'none';
  } catch {
    return 'none';
  }
}

export async function loadVaultKeys(): Promise<AIKeys | null> {
  const secrets = bridge()?.secrets;
  if (!secrets) return null;
  try {
    const [groq, gemini] = await Promise.all([secrets.get('groqApiKey'), secrets.get('geminiApiKey')]);
    return { groq: groq ?? '', gemini: gemini ?? '' };
  } catch {
    return null;
  }
}

export async function saveVaultKeys(keys: AIKeys): Promise<boolean> {
  const secrets = bridge()?.secrets;
  if (!secrets) return false;
  try {
    const results = await Promise.all([secrets.set('groqApiKey', keys.groq), secrets.set('geminiApiKey', keys.gemini)]);
    return results.every(Boolean);
  } catch {
    return false;
  }
}

/** Text on the clipboard, read only when the user presses "Paste". */
export async function readClipboardText(): Promise<string> {
  const read = bridge()?.readClipboard;
  if (read) {
    try {
      return await read();
    } catch {
      // fall through to the web API
    }
  }
  try {
    return (await navigator.clipboard.readText()) ?? '';
  } catch {
    return '';
  }
}

export function openExternal(url: string): void {
  const open = bridge()?.openExternal;
  if (open) void open(url);
  else window.open(url, '_blank', 'noopener,noreferrer');
}
