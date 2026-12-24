import { AlertTriangle, ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Columns2, ExternalLink, Lightbulb, Play, Target } from 'lucide-react';
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';

import { LANGUAGE_LABELS } from '../../utils/language';
import { docTargetFromUrl, type DocTarget } from '../../learn/docLinks';
import { openExternal } from '../../utils/aiKeys';
import type { ChallengeSection, CodeSection, Lang, Section, Topic } from '../../learn/types';

const ORDER: Lang[] = ['c', 'cpp', 'java', 'python'];

function Prose({ text }: { text: string }) {
  return (
    <div className="learn-prose">
      <ReactMarkdown>{text}</ReactMarkdown>
    </div>
  );
}

function CodeCard({ section, index, lang, onTry }: { section: CodeSection; index: number; lang: Lang; onTry: () => void }) {
  const [all, setAll] = useState(false);
  return (
    <section className="learn-card space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{section.title}</h3>
        <div className="flex gap-2">
          <button type="button" className="learn-btn" onClick={() => setAll((value) => !value)} title="Show this example in all four languages">
            <Columns2 className="h-3.5 w-3.5" />
            {all ? 'Only ' + LANGUAGE_LABELS[lang] : 'All 4'}
          </button>
          <button type="button" className="learn-btn learn-btn-primary" data-alpha={`try-${index}`} onClick={onTry}>
            <Play className="h-3.5 w-3.5" />
            Try it
          </button>
        </div>
      </header>
      {section.body ? <Prose text={section.body} /> : null}
      {all ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {ORDER.map((item) => (
            <div key={item} className={item === lang ? 'rounded-xl ring-1 ring-indigo-400/40' : ''}>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{LANGUAGE_LABELS[item]}</div>
              <pre className="learn-code">{section.code[item]}</pre>
            </div>
          ))}
        </div>
      ) : (
        <pre className="learn-code">{section.code[lang]}</pre>
      )}
      {section.stdin ? (
        <p className="text-xs text-[var(--text-secondary)]">
          Input used: <code className="rounded bg-black/20 px-1 font-mono">{section.stdin}</code>
        </p>
      ) : null}
      {section.notes?.[lang] ? (
        <div className="flex gap-2 rounded-lg bg-indigo-500/[0.07] px-3 py-2 text-[13px]">
          <Lightbulb className="mt-0.5 h-4 w-4 flex-shrink-0 text-indigo-300" />
          <Prose text={section.notes[lang]!} />
        </div>
      ) : null}
    </section>
  );
}

function ChallengeCard({
  section,
  lang,
  done,
  hintsUsed,
  onStart,
  onHint,
  onSolution,
}: {
  section: ChallengeSection;
  lang: Lang;
  done: boolean;
  hintsUsed: number;
  onStart: () => void;
  onHint: () => void;
  onSolution: () => void;
}) {
  const hintsLeft = section.hints.length - hintsUsed;
  return (
    <section className={`learn-card space-y-3 ${done ? 'border-emerald-500/40' : 'border-amber-400/30'}`} data-alpha={`challenge-${section.id}`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-2 text-sm font-semibold">
          <Target className="h-4 w-4 text-amber-300" />
          Your turn: {section.title}
          {done ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
              <CheckCircle2 className="h-3 w-3" /> Done in {LANGUAGE_LABELS[lang]}
            </span>
          ) : null}
        </h3>
        <span className="text-[11px] text-[var(--text-secondary)]">{section.tests.length} test{section.tests.length > 1 ? 's' : ''}</span>
      </header>
      <Prose text={section.prompt} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="learn-btn learn-btn-go" onClick={onStart}>
          <Play className="h-3.5 w-3.5" />
          {done ? 'Try again' : 'Start challenge'}
        </button>
        <button type="button" className="learn-btn" onClick={onHint} disabled={hintsLeft <= 0}>
          <Lightbulb className="h-3.5 w-3.5" />
          Hint{hintsLeft > 0 ? ` (${hintsLeft} left)` : ''}
        </button>
        {hintsLeft <= 0 || done ? (
          <button type="button" className="learn-btn" onClick={onSolution}>
            Show solution
          </button>
        ) : null}
      </div>
    </section>
  );
}

function SectionView(props: {
  section: Section;
  index: number;
  lang: Lang;
  completed: (challengeId: string) => boolean;
  hintsUsed: (challengeId: string) => number;
  onTry: (section: CodeSection) => void;
  onStartChallenge: (section: ChallengeSection) => void;
  onHint: (section: ChallengeSection) => void;
  onSolution: (section: ChallengeSection) => void;
}) {
  const { section, lang } = props;
  switch (section.kind) {
    case 'text':
      return (
        <section className="space-y-2">
          {section.title ? <h3 className="text-sm font-semibold">{section.title}</h3> : null}
          <Prose text={section.body} />
          {section.byLang?.[lang] ? <Prose text={section.byLang[lang]!} /> : null}
        </section>
      );
    case 'code':
      return <CodeCard section={section} index={props.index} lang={lang} onTry={() => props.onTry(section)} />;
    case 'compare':
      return (
        <section className="learn-card space-y-2">
          <h3 className="inline-flex items-center gap-2 text-sm font-semibold">
            <Columns2 className="h-4 w-4 text-indigo-300" />
            {section.title}
          </h3>
          <div className="overflow-x-auto">
            <table className="learn-compare">
              <thead>
                <tr>
                  <th />
                  {ORDER.map((item) => (
                    <th key={item} className={item === lang ? 'current' : ''}>
                      {LANGUAGE_LABELS[item]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {section.rows.map((row) => (
                  <tr key={row.label}>
                    <td className="text-[var(--text-secondary)]">{row.label}</td>
                    {ORDER.map((item) => (
                      <td key={item} className={item === lang ? 'current' : ''}>
                        <code>{row.values[item]}</code>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      );
    case 'mistakes': {
      const items = section.items.filter((item) => !item.langs || item.langs.includes(lang));
      if (!items.length) return null;
      return (
        <section className="learn-card space-y-2 border-rose-400/20">
          <h3 className="inline-flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle className="h-4 w-4 text-rose-300" />
            Common mistakes
          </h3>
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.title} className="text-[13px]">
                <strong>{item.title}.</strong> <span className="learn-prose inline">{<ReactMarkdown components={{ p: ({ children }) => <span>{children}</span> }}>{item.body}</ReactMarkdown>}</span>
              </li>
            ))}
          </ul>
        </section>
      );
    }
    case 'challenge':
      return (
        <ChallengeCard
          section={section}
          lang={lang}
          done={props.completed(section.id)}
          hintsUsed={props.hintsUsed(section.id)}
          onStart={() => props.onStartChallenge(section)}
          onHint={() => props.onHint(section)}
          onSolution={() => props.onSolution(section)}
        />
      );
  }
}

interface DocViewProps {
  topic: Topic;
  lang: Lang;
  previous?: Topic;
  next?: Topic;
  completed: (challengeId: string) => boolean;
  hintsUsed: (challengeId: string) => number;
  onTry: (section: CodeSection) => void;
  onStartChallenge: (section: ChallengeSection) => void;
  onHint: (section: ChallengeSection) => void;
  onSolution: (section: ChallengeSection) => void;
  onOpenTopic: (topicId: string) => void;
  /** Opens a page of the official docs inside Learn. */
  onOpenDoc?: (target: DocTarget) => void;
}

export function DocView(props: DocViewProps) {
  const { topic, lang } = props;
  let codeIndex = 0;
  return (
    <div className="learn-doc-inner">
      <header className="space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
          {topic.module} · {topic.minutes} min
        </p>
        <h1 className="text-2xl font-bold">{topic.title}</h1>
        <p className="text-sm text-[var(--text-secondary)]">{topic.summary}</p>
      </header>

      {topic.sections.map((section, index) => (
        <SectionView
          key={`${topic.id}-${index}`}
          section={section}
          index={section.kind === 'code' ? codeIndex++ : index}
          lang={lang}
          completed={props.completed}
          hintsUsed={props.hintsUsed}
          onTry={props.onTry}
          onStartChallenge={props.onStartChallenge}
          onHint={props.onHint}
          onSolution={props.onSolution}
        />
      ))}

      {topic.links[lang]?.length ? (
        <section className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
          <BookOpen className="h-3.5 w-3.5" />
          Official docs:
          {topic.links[lang]!.map((link) => {
            const inApp = props.onOpenDoc ? docTargetFromUrl(link.url) : null;
            return (
              <button
                key={link.url}
                type="button"
                className="inline-flex items-center gap-1 text-indigo-300 hover:underline"
                onClick={() => (inApp ? props.onOpenDoc!(inApp) : openExternal(link.url))}
                title={inApp ? 'Open the official docs here, offline' : 'Open in your browser'}
              >
                {link.label}
                {inApp ? null : <ExternalLink className="h-3 w-3" />}
              </button>
            );
          })}
        </section>
      ) : null}

      <nav className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
        {props.previous ? (
          <button type="button" className="learn-btn" onClick={() => props.onOpenTopic(props.previous!.id)}>
            <ArrowLeft className="h-3.5 w-3.5" />
            {props.previous.title}
          </button>
        ) : (
          <span />
        )}
        {props.next ? (
          <button type="button" className="learn-btn learn-btn-primary" onClick={() => props.onOpenTopic(props.next!.id)}>
            {props.next.title}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </nav>
    </div>
  );
}
