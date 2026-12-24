import { describe, expect, it } from 'vitest';

import { cachedAiKeys, detectProvider, extractKey, setCachedAiKeys } from '../src/utils/aiKeys';
import { collapseDiff, diffLines, diffStats } from '../src/utils/diff';

const GROQ = 'gsk_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0';
const GEMINI = 'AIza' + 'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q';

describe('detectProvider', () => {
  it('recognises keys by their prefix', () => {
    expect(detectProvider(GROQ)).toBe('groq');
    expect(detectProvider(`  ${GEMINI}\n`)).toBe('gemini');
    expect(detectProvider('sk-ant-' + 'x'.repeat(30))).toBe('anthropic');
    expect(detectProvider('sk-proj-' + 'y'.repeat(30))).toBe('openai');
  });

  it('rejects partial or unknown keys', () => {
    expect(detectProvider('gsk_short')).toBeNull();
    expect(detectProvider('hello world')).toBeNull();
    expect(detectProvider(`${GROQ} extra`)).toBeNull();
  });
});

describe('extractKey', () => {
  it('pulls the key out of a pasted env line or quotes', () => {
    expect(extractKey(`GROQ_API_KEY="${GROQ}"`)).toBe(GROQ);
    expect(extractKey(`  '${GEMINI}'  `)).toBe(GEMINI);
  });

  it('falls back to trimmed text without quotes', () => {
    expect(extractKey('  "not-a-key"  ')).toBe('not-a-key');
  });
});

describe('key cache', () => {
  it('stores trimmed keys', () => {
    setCachedAiKeys({ groq: ` ${GROQ} `, gemini: '' });
    expect(cachedAiKeys()).toEqual({ groq: GROQ, gemini: '' });
    setCachedAiKeys({ groq: '', gemini: '' });
  });
});

describe('diffLines', () => {
  it('marks added and removed lines', () => {
    const lines = diffLines('a\nb\nc', 'a\nB\nc\nd');
    expect(lines).toEqual([
      { kind: 'same', text: 'a' },
      { kind: 'del', text: 'b' },
      { kind: 'add', text: 'B' },
      { kind: 'same', text: 'c' },
      { kind: 'add', text: 'd' },
    ]);
    expect(diffStats(lines)).toEqual({ added: 2, removed: 1 });
  });

  it('reports no changes for identical text', () => {
    const lines = diffLines('x\ny', 'x\ny');
    expect(lines.every((line) => line.kind === 'same')).toBe(true);
    expect(diffStats(lines)).toEqual({ added: 0, removed: 0 });
  });

  it('handles an insertion in the middle', () => {
    const lines = diffLines('int main() {\n  return 0;\n}', 'int main() {\n  cout << 1;\n  return 0;\n}');
    expect(lines.filter((line) => line.kind !== 'same')).toEqual([{ kind: 'add', text: '  cout << 1;' }]);
  });
});

describe('collapseDiff', () => {
  it('hides long unchanged runs but keeps context around changes', () => {
    const before = Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n');
    const after = before.replace('line 10', 'line ten');
    const rows = collapseDiff(diffLines(before, after), 2);
    expect(rows[0]).toEqual({ kind: 'skip', count: 8 });
    expect(rows.filter((row) => row.kind === 'del')).toHaveLength(1);
    expect(rows.filter((row) => row.kind === 'add')).toHaveLength(1);
    expect(rows[rows.length - 1]).toEqual({ kind: 'skip', count: 7 });
  });
});
