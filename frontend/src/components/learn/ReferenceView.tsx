import { ArrowLeft, BookOpen, ExternalLink, Loader2, Search } from 'lucide-react';
import { memo, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';

import type { DocTarget } from '../../learn/docLinks';
import type { Lang } from '../../learn/types';
import { api } from '../../services/api';
import type { DocsHit, DocsPage, DocsStatus, JavaDocResponse } from '../../types/notebook';
import { openExternal } from '../../utils/aiKeys';
import { LANGUAGE_LABELS } from '../../utils/language';

export type { DocTarget } from '../../learn/docLinks';

const START_HERE: Record<Exclude<Lang, 'java'>, Array<{ path: string; label: string }>> = {
  python: [
    { path: 'tutorial/index', label: 'The Python Tutorial' },
    { path: 'builtins/functions', label: 'Built-in functions (print, input, len, range…)' },
    { path: 'builtins/stdtypes', label: 'Built-in types (str, list, dict…)' },
    { path: 'reference/compound_stmts', label: 'if, while, for, def' },
    { path: 'library/index', label: 'The standard library' },
  ],
  cpp: [
    { path: 'cpp/language', label: 'The C++ language' },
    { path: 'cpp/io/cout', label: 'std::cout' },
    { path: 'cpp/string/basic_string', label: 'std::string' },
    { path: 'cpp/container/vector', label: 'std::vector' },
    { path: 'cpp/algorithm', label: 'Algorithms (sort, find, max…)' },
  ],
  c: [
    { path: 'c/language', label: 'The C language' },
    { path: 'c/io/fprintf', label: 'printf' },
    { path: 'c/io/fscanf', label: 'scanf' },
    { path: 'c/string/byte', label: 'Strings (string.h)' },
    { path: 'c/numeric/math', label: 'Maths (math.h)' },
  ],
};

/** ">>> x = 1" sessions -> the code alone. */
export function codeFromPrompt(text: string): string {
  const lines = text.split('\n');
  if (!lines.some((line) => line.startsWith('>>>'))) return text;
  return lines
    .filter((line) => line.startsWith('>>>') || line.startsWith('...'))
    .map((line) => line.replace(/^(>>>|\.\.\.) ?/, ''))
    .join('\n');
}

/**
 * The docs' own HTML. Memoised: a new {__html} object on every parent render would make React
 * write the HTML again and drop the "Try it" buttons added to it.
 */
const DocHtml = memo(function DocHtml({ html, className = 'ref-html' }: { html: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
});

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(handle);
  }, [value, ms]);
  return debounced;
}

interface ReferenceViewProps {
  lang: Lang;
  target: DocTarget | null;
  onNavigate: (target: DocTarget | null) => void;
  onTry: (code: string) => void;
}

export function ReferenceView({ lang, target, onNavigate, onTry }: ReferenceViewProps) {
  const [status, setStatus] = useState<DocsStatus | null>(null);
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim(), 250);
  const [hits, setHits] = useState<DocsHit[] | null>(null);
  const [java, setJava] = useState<JavaDocResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [page, setPage] = useState<DocsPage | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [history, setHistory] = useState<DocTarget[]>([]);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void api.docsStatus().then(setStatus).catch(() => setStatus({ available: false, sources: [], java: false, message: 'The docs service is not reachable.' }));
  }, []);

  // Search as you type.
  useEffect(() => {
    if (!debounced) {
      setHits(null);
      setJava(null);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const run =
      lang === 'java'
        ? api.javaDocs(debounced, controller.signal).then((result) => setJava(result))
        : api.docsSearch(lang, debounced, 10, controller.signal).then((result) => setHits(result));
    run.catch(() => undefined).finally(() => {
      if (!controller.signal.aborted) setSearching(false);
    });
    return () => controller.abort();
  }, [debounced, lang]);

  // Alpha can open a Java lookup: target.path is the query.
  useEffect(() => {
    if (target?.lang === 'java') setQuery(target.path);
  }, [target]);

  // Load the page to show.
  useEffect(() => {
    if (!target || target.lang === 'java') {
      setPage(null);
      return;
    }
    let cancelled = false;
    setPageError(null);
    api
      .docsPage(target.lang, target.path)
      .then((result) => {
        if (!cancelled) setPage(result);
      })
      .catch((error: Error) => {
        if (!cancelled) setPageError(error.message);
      });
    return () => {
      cancelled = true;
    };
  }, [target]);

  // Decorate the page: "Try it" on runnable examples, scroll to the anchor.
  useLayoutEffect(() => {
    const root = contentRef.current;
    if (!root || !page) return;
    root.scrollTop = 0;
    const runnable = page.lang === 'python' ? ['python', 'pycon'] : [page.lang];
    root.querySelectorAll<HTMLPreElement>('pre[data-code]').forEach((pre) => {
      if (!runnable.includes(pre.dataset.code ?? '') || pre.previousElementSibling?.classList.contains('ref-try')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ref-try learn-btn learn-btn-primary';
      button.textContent = '▶ Try it';
      button.addEventListener('click', () => onTry(codeFromPrompt(pre.textContent ?? '')));
      pre.before(button);
    });
    if (target?.anchor) {
      const anchor = root.querySelector(`[id="${CSS.escape(target.anchor)}"]`);
      anchor?.scrollIntoView({ block: 'start' });
    }
  }, [page, target?.anchor, onTry]);

  const go = (next: DocTarget) => {
    if (target) setHistory((stack) => [...stack.slice(-30), target]);
    onNavigate(next);
  };

  const back = () => {
    const previous = history[history.length - 1];
    setHistory((stack) => stack.slice(0, -1));
    onNavigate(previous ?? null);
  };

  const onContentClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const link = (event.target as HTMLElement).closest('a');
    if (!link) return;
    const href = link.getAttribute('href') ?? '';
    event.preventDefault();
    if (href.startsWith('doc:')) {
      const [where, anchor] = href.slice(4).split('#');
      const slash = where.indexOf('/');
      const docLang = where.slice(0, slash) as Lang;
      go({ lang: docLang, path: where.slice(slash + 1), anchor });
    } else if (href.startsWith('#')) {
      contentRef.current?.querySelector(`[id="${CSS.escape(href.slice(1))}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } else if (/^https?:/.test(href)) {
      openExternal(href);
    }
  };

  const source = status?.sources.find((item) => item.lang === lang);
  const unavailable = lang === 'java' ? status && !status.java : status && !status.available;

  // ------------------------------------------------------------------ page
  if (target && target.lang !== 'java') {
    return (
      <div className="ref-root">
        <div className="ref-bar">
          <button type="button" className="learn-btn" onClick={back}>
            <ArrowLeft className="h-3.5 w-3.5" />
            {history.length ? 'Back' : 'Search'}
          </button>
          <span className="min-w-0 flex-1 truncate text-xs font-semibold">{page?.title ?? '…'}</span>
          {page ? (
            <button type="button" className="learn-btn" onClick={() => openExternal(page.url)} title="Open the live page in your browser">
              <ExternalLink className="h-3.5 w-3.5" />
              Online
            </button>
          ) : null}
        </div>
        <div ref={contentRef} className="ref-content" onClick={onContentClick}>
          {pageError ? <p className="text-sm text-rose-300">{pageError}</p> : null}
          {!page && !pageError ? <Loader2 className="h-5 w-5 animate-spin text-[var(--text-secondary)]" /> : null}
          {page ? (
            <>
              {/* Python pages carry their own <h1>; cppreference pages do not. */}
              {page.html.slice(0, 400).includes('<h1') ? null : <h1 className="ref-title">{page.title}</h1>}
              <DocHtml html={page.html} />
              <p className="ref-license">
                From <button type="button" onClick={() => openExternal(page.url)}>{page.source.name}</button> ({page.source.version}), licensed under{' '}
                <button type="button" onClick={() => openExternal(page.source.licenseUrl)}>{page.source.license}</button>. Shown offline; only the
                layout was changed.
              </p>
            </>
          ) : null}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------- search
  return (
    <div className="ref-root">
      <div className="ref-bar">
        <Search className="h-4 w-4 flex-shrink-0 text-[var(--text-secondary)]" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={lang === 'java' ? 'Look up a class or method: String, substring, ArrayList add…' : `Search the official ${LANGUAGE_LABELS[lang]} docs…`}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          aria-label="Search the official docs"
        />
        {searching ? <Loader2 className="h-4 w-4 animate-spin text-[var(--text-secondary)]" /> : null}
      </div>
      <div ref={contentRef} className="ref-content">
        {unavailable ? (
          <div className="learn-card text-sm text-[var(--text-secondary)]">
            {lang === 'java'
              ? `Java docs are read from your JDK, which was not found. ${status?.javaMessage ?? ''}`
              : `The offline docs pack is not installed. ${status?.message ?? ''} (Developers: run npm run docs:build.)`}
          </div>
        ) : null}

        {lang !== 'java' && hits ? (
          hits.length ? (
            <ul className="space-y-2">
              {hits.map((hit) => (
                <li key={`${hit.path}#${hit.anchor}`}>
                  <button type="button" className="ref-hit" onClick={() => go({ lang, path: hit.path, anchor: hit.anchor || undefined })}>
                    <span className="block truncate text-sm font-semibold text-[var(--text-primary)]">{hit.title}</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-[var(--text-secondary)]">{hit.snippet}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">Nothing found. Try a name like {lang === 'python' ? 'len or str.split' : lang === 'c' ? 'printf or strlen' : 'vector or sort'}.</p>
          )
        ) : null}

        {lang === 'java' && java ? (
          java.items.length ? (
            <div className="space-y-3">
              {java.items.map((item, index) => (
                <article key={`${item.signature}-${index}`} className="learn-card">
                  <code className="ref-signature">{item.signature}</code>
                  <DocHtml className="ref-html mt-2" html={item.html || '<p>(No description in your JDK.)</p>'} />
                </article>
              ))}
              <p className="ref-license">Read from the Javadoc of the JDK installed on this computer.</p>
            </div>
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">{java.message ?? 'Nothing found. Try a class name (String, Scanner, ArrayList) or a method (substring, nextInt).'}</p>
          )
        ) : null}

        {!debounced ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <BookOpen className="h-4 w-4 text-indigo-300" />
              Official {LANGUAGE_LABELS[lang]} documentation
            </div>
            {lang === 'java' ? (
              <>
                <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  Oracle&apos;s licence does not allow shipping the Java docs, so CodeBook reads them from the JDK on your computer. Pick a class or search
                  for a method.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(java?.classes.length ? java.classes : ['String', 'Scanner', 'Math', 'ArrayList', 'HashMap', 'Arrays', 'Integer', 'StringBuilder', 'Random', 'System']).map((name) => (
                    <button key={name} type="button" className="ref-chip" onClick={() => setQuery(name)}>
                      {name}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <ul className="space-y-1.5">
                  {START_HERE[lang].map((item) => (
                    <li key={item.path}>
                      <button type="button" className="ref-hit" onClick={() => go({ lang, path: item.path })}>
                        <span className="text-sm text-[var(--text-primary)]">{item.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {source ? (
                  <p className="ref-license">
                    {source.pages.toLocaleString()} pages from{' '}
                    <button type="button" onClick={() => openExternal(source.home)}>{source.name}</button> ({source.version}), {source.license}. Works offline.
                  </p>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

