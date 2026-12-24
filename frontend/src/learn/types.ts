import type { NotebookLanguage } from '../types/notebook';

export type Lang = NotebookLanguage;
export type PerLang<T = string> = Record<Lang, T>;

/** Something Alpha says, in English and in Hinglish. */
export interface Line {
  en: string;
  hi: string;
}

export type Speech = 'en' | 'hi';

export interface DocLink {
  label: string;
  url: string;
}

export interface TextSection {
  kind: 'text';
  title?: string;
  /** Markdown, the same for every language. */
  body: string;
  /** Extra markdown shown only for some languages. */
  byLang?: Partial<PerLang>;
}

export interface CodeSection {
  kind: 'code';
  title: string;
  body?: string;
  code: PerLang;
  /** Short note under the example, per language (e.g. "printf needs \n"). */
  notes?: Partial<PerLang>;
  /** Input to feed the example when it is run. */
  stdin?: string;
}

export interface ChallengeTest {
  stdin?: string;
  expected: string;
}

export interface ChallengeSection {
  kind: 'challenge';
  id: string;
  title: string;
  prompt: string;
  starter: PerLang;
  tests: ChallengeTest[];
  /** The code must contain this (regex source, per language), e.g. a loop. */
  mustUse?: { pattern: PerLang; message: string };
  hints: Line[];
  solution: PerLang;
}

export interface MistakesSection {
  kind: 'mistakes';
  items: Array<{ title: string; body: string; langs?: Lang[] }>;
}

export interface CompareSection {
  kind: 'compare';
  title: string;
  rows: Array<{ label: string; values: PerLang }>;
}

export type Section = TextSection | CodeSection | ChallengeSection | MistakesSection | CompareSection;

export interface Topic {
  id: string;
  module: string;
  title: string;
  summary: string;
  minutes: number;
  keywords: string[];
  /** Regexes that mean "the learner used this topic's idea" (per language). */
  concept?: PerLang;
  alpha: { intro: Line; done: Line };
  sections: Section[];
  links: Partial<Record<Lang, DocLink[]>>;
}

export interface GlossaryEntry {
  term: string;
  aliases: string[];
  en: string;
  hi: string;
  example?: Partial<PerLang>;
  topic?: string;
}
