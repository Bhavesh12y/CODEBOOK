import type { PerLang } from '../types';

// Code is written with String.raw so "\n" inside printf strings stays as typed.
export const r = String.raw;

export const CPPREF = 'https://en.cppreference.com/w';
export const ORACLE = 'https://docs.oracle.com/javase/tutorial/java';
export const ORACLE_ESSENTIAL = 'https://docs.oracle.com/javase/tutorial/essential';
/** Javadoc pages open as a lookup in the user's own JDK (see learn/docLinks.ts). */
export const JAVADOC = 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base';
export const PYDOCS = 'https://docs.python.org/3';

/** The same regex for every language. */
export function same(pattern: string): PerLang {
  return { c: pattern, cpp: pattern, java: pattern, python: pattern };
}

/** C, C++ and Java share one pattern; Python has its own. */
export function cLike(pattern: string, python: string): PerLang {
  return { c: pattern, cpp: pattern, java: pattern, python };
}
