import { readStoredJson, writeStoredJson } from '../utils/storage';
import type { Lang, Speech } from './types';

export interface SavedCell {
  type?: 'code' | 'markdown';
  code: string;
  stdin: string;
  challengeId?: string;
}

/** One practice notebook per topic and language: `${topicId}:${lang}`. */
export function practiceKey(topicId: string, lang: Lang): string {
  return `${topicId}:${lang}`;
}

export interface LearnProgress {
  lang: Lang;
  speech: Speech;
  topicId: string;
  /** `${challengeId}:${lang}` → true */
  completed: Record<string, true>;
  /** `${challengeId}:${lang}` → hints shown so far */
  hintsUsed: Record<string, number>;
  /** Practice notebooks (`practiceKey`) kept between visits. */
  practice: Record<string, SavedCell[]>;
  /** Practice notebooks saved to the workspace: `practiceKey` -> notebook id. */
  savedNotebooks: Record<string, string>;
  /** Which side of the doc pane is open. */
  docTab: 'lessons' | 'reference';
  alphaOn: boolean;
  /** With the user's own AI key: send questions to the AI first (hints and solutions stay offline). */
  aiFirst: boolean;
  /** Last day (YYYY-MM-DD) the learner practised, and the streak of days. */
  lastDay: string | null;
  streak: number;
}

const KEY = 'learn';

export const DEFAULT_PROGRESS: LearnProgress = {
  lang: 'python',
  speech: 'en',
  topicId: 'output',
  completed: {},
  hintsUsed: {},
  practice: {},
  savedNotebooks: {},
  docTab: 'lessons',
  alphaOn: true,
  aiFirst: true,
  lastDay: null,
  streak: 0,
};

export function loadProgress(): LearnProgress {
  const stored = readStoredJson<Partial<LearnProgress>>(KEY, {});
  const practice: Record<string, SavedCell[]> = {};
  // Earlier builds kept one practice list per language: drop those keys.
  for (const [key, cells] of Object.entries(stored.practice ?? {})) if (key.includes(':') && Array.isArray(cells)) practice[key] = cells;
  return { ...DEFAULT_PROGRESS, ...stored, practice, savedNotebooks: stored.savedNotebooks ?? {} };
}

export function saveProgress(progress: LearnProgress): void {
  writeStoredJson(KEY, progress);
}

export function challengeKey(challengeId: string, lang: Lang): string {
  return `${challengeId}:${lang}`;
}

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Count today as a practice day (call when the learner runs code). */
export function touchStreak(progress: LearnProgress): LearnProgress {
  const day = today();
  if (progress.lastDay === day) return progress;
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const y = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  return { ...progress, lastDay: day, streak: progress.lastDay === y ? progress.streak + 1 : 1 };
}
