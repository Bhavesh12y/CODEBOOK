/**
 * localStorage helpers.  Keys used to be prefixed ``cppbook.``; they are now
 * ``codebook.``.  Reads fall back to the legacy key once and migrate it.
 */
const PREFIX = 'codebook.';
const LEGACY_PREFIX = 'cppbook.';

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readStored(key: string): string | null {
  const storage = safeStorage();
  if (!storage) return null;
  const current = storage.getItem(PREFIX + key);
  if (current !== null) return current;
  const legacy = storage.getItem(LEGACY_PREFIX + key);
  if (legacy !== null) {
    storage.setItem(PREFIX + key, legacy);
    storage.removeItem(LEGACY_PREFIX + key);
  }
  return legacy;
}

export function writeStored(key: string, value: string): void {
  const storage = safeStorage();
  if (!storage) return;
  storage.setItem(PREFIX + key, value);
  storage.removeItem(LEGACY_PREFIX + key);
}

export function readStoredJson<T>(key: string, fallback: T): T {
  const raw = readStored(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStoredJson(key: string, value: unknown): void {
  writeStored(key, JSON.stringify(value));
}
