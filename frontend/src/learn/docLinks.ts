import type { Lang } from './types';

/** A page of the official docs to show in Learn (also how Alpha opens one). For Java, `path` is a lookup query. */
export interface DocTarget {
  lang: Lang;
  path: string;
  anchor?: string;
}

/**
 * Turns a link to the official docs into a page of the offline pack, so lessons open
 * the docs inside the app. Links the pack does not hold (Oracle's Java tutorial) stay null.
 */
export function docTargetFromUrl(url: string): DocTarget | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const anchor = parsed.hash ? decodeURIComponent(parsed.hash.slice(1)) : undefined;
  const host = parsed.hostname.replace(/^www\./, '');

  if (host === 'en.cppreference.com' || host === 'cppreference.com') {
    const match = /^\/w\/((c|cpp)(?:\/.*)?)$/.exec(parsed.pathname.replace(/\.html$/, ''));
    if (!match) return null;
    return { lang: match[2] as Lang, path: match[1], anchor };
  }

  if (host === 'docs.python.org') {
    // /3/tutorial/controlflow.html, /3.13/library/functions.html
    const match = /^\/(?:\d+(?:\.\d+)?\/)?(.+?)(?:\.html)?$/.exec(parsed.pathname);
    if (!match || match[1].endsWith('/')) return null;
    return { lang: 'python', path: match[1], anchor };
  }

  if (host === 'docs.oracle.com') {
    // Javadoc pages (.../api/java.base/java/util/Scanner.html) become a lookup in the user's JDK.
    const match = /\/api\/[\w.]+\/(?:[a-z]\w*\/)+([A-Z]\w*)\.html$/.exec(parsed.pathname);
    if (!match) return null;
    return { lang: 'java', path: match[1] };
  }
  return null;
}

const FILLER = new Set(
  [
    // English
    'what', 'whats', 'is', 'are', 'a', 'an', 'the', 'how', 'do', 'does', 'did', 'i', 'you', 'we', 'to', 'in', 'of', 'use', 'using',
    'can', 'please', 'tell', 'me', 'about', 'explain', 'mean', 'means', 'meaning', 'work', 'works', 'why', 'when', 'which', 'and',
    'or', 'my', 'it', 'this', 'that', 'with', 'show', 'example', 'give', 'difference', 'between',
    // Hinglish
    'kya', 'hai', 'h', 'hota', 'hoti', 'hote', 'kaise', 'kese', 'karte', 'krte', 'karu', 'kru', 'kare', 'kar', 'kr', 'ka', 'ki', 'ke',
    'me', 'mein', 'se', 'ko', 'batao', 'bata', 'btao', 'samjhao', 'samjha', 'smjha', 'yaar', 'yrr', 'bhai', 'matlab', 'kyu', 'kyun',
    'kab', 'aur', 'ye', 'yeh', 'woh', 'vo', 'kuch', 'koi', 'liye', 'wala', 'wali', 'chahiye', 'krna', 'karna', 'deta', 'dete',
  ],
);

/** The words of a learner's question worth looking up in the docs ("printf kya hota hai?" -> "printf"). */
export function docsQuery(question: string): string {
  const words = question
    .replace(/[?!,"'`]/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !FILLER.has(word.toLowerCase()));
  return words.slice(0, 6).join(' ');
}

/** Docs HTML -> a short plain sentence or two for a chat bubble. */
export function plainText(html: string, max = 280): string {
  const text = html
    .replace(/<(h\d|dt)[^>]*>.*?<\/\1>/gis, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const stop = cut.lastIndexOf('. ');
  return stop > max * 0.5 ? cut.slice(0, stop + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
}

/** True when `text` has one of `words` as a whole word (case ignored). */
export function mentionsAny(text: string, words: string[]): boolean {
  return words.some((word) => new RegExp(`\\b${word.replace(/[.*+?^$|()[\]{}\\]/g, '\\$&')}\\b`, 'i').test(text));
}

/**
 * The first real sentence(s) of a docs page, for a chat answer: the entry an anchor points at
 * (Python's <dt id="len"> -> its <dd>), else the first paragraph that is not a declaration.
 */
export function summaryFromPage(html: string, anchor?: string, max = 320): string {
  if (typeof DOMParser === 'undefined') return '';
  const root = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body;
  const describe = (element: Element | null) => (element ? plainText(element.innerHTML, max) : '');
  if (anchor) {
    const target = [...root.querySelectorAll('[id]')].find((element) => element.id === anchor) ?? null;
    if (target?.tagName === 'DT') {
      const text = describe(target.nextElementSibling?.querySelector('p') ?? target.nextElementSibling ?? null);
      if (text) return text;
    }
  }
  root.querySelectorAll('table, pre, h1, h2, h3, h4, h5, h6, .note, .warning, .version, .admonition-title').forEach((element) => element.remove());
  const paragraph = [...root.querySelectorAll('p')].find((element) => (element.textContent ?? '').trim().length >= 40) ?? null;
  return describe(paragraph);
}
