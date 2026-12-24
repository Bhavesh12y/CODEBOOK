import { api } from '../services/api';
import type { ExecutionResult, Notebook } from '../types/notebook';
import { stripComments } from './codeScan';
import type { ChallengeSection, Lang } from './types';

export interface TestOutcome {
  stdin?: string;
  expected: string;
  got: string;
  passed: boolean;
  error?: string;
}

export interface CheckResult {
  passed: boolean;
  tests: TestOutcome[];
  /** Set when the code ran fine but skipped the required idea (e.g. no loop). */
  conceptMessage?: string;
}

/** A one-cell notebook: practice cells run on their own, without replaying others. */
export function practiceNotebook(lang: Lang, cellId: string, source: string, id = `learn-${lang}`): Notebook {
  return {
    version: 1,
    id,
    metadata: { name: 'Learn', language: lang },
    cells: [{ id: cellId, type: 'code', source, outputs: [], status: 'idle' }],
  };
}

export function normalizeOutput(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/, ''))
    .join('\n')
    .replace(/^\n+|\n+$/g, '');
}

function errorOf(result: ExecutionResult): string {
  return (result.stderr || result.message || '').trim();
}

/** Kernels that keep variables between runs: a check starts them fresh, so old attempts cannot help. */
const PERSISTENT: ReadonlySet<Lang> = new Set<Lang>(['python', 'java']);

export function checkNotebookId(lang: Lang): string {
  return `learn-check-${lang}`;
}

export async function checkChallenge(challenge: ChallengeSection, lang: Lang, code: string, signal?: AbortSignal): Promise<CheckResult> {
  const tests: TestOutcome[] = [];
  const notebookId = checkNotebookId(lang);
  if (PERSISTENT.has(lang)) await api.restartKernel(lang, notebookId).catch(() => undefined);
  for (const test of challenge.tests) {
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    const result = await api.execute(practiceNotebook(lang, `check-${challenge.id}`, code, notebookId), `check-${challenge.id}`, signal, test.stdin ?? '');
    const got = normalizeOutput(result.stdout ?? '');
    const expected = normalizeOutput(test.expected);
    const ok = result.status === 'success' && got === expected;
    tests.push({ stdin: test.stdin, expected, got, passed: ok, error: result.status === 'success' ? undefined : errorOf(result) || result.status });
    if (result.status !== 'success') break; // the same error would repeat for every test
  }
  let passed = tests.length === challenge.tests.length && tests.every((test) => test.passed);
  let conceptMessage: string | undefined;
  if (passed && challenge.mustUse) {
    const pattern = challenge.mustUse.pattern[lang];
    if (pattern && !new RegExp(pattern, 'm').test(stripComments(code, lang))) {
      passed = false;
      conceptMessage = challenge.mustUse.message;
    }
  }
  return { passed, tests, conceptMessage };
}
