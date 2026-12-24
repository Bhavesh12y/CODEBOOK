import { describe, expect, it } from 'vitest';

import { answer, hintReply, searchDocs, solutionReply, suggestedQuestions, type BrainContext } from '../src/learn/brain';
import { normalizeOutput } from '../src/learn/checks';
import { describeCode, scanCode, stripComments, usesConcept } from '../src/learn/codeScan';
import { ALL_TOPICS, TOPIC_MODULES, topicById } from '../src/learn/content/basics';
import { GLOSSARY } from '../src/learn/glossary';
import { touchStreak, DEFAULT_PROGRESS } from '../src/learn/progress';
import type { ChallengeSection, Lang, Topic } from '../src/learn/types';

const LANGS: Lang[] = ['c', 'cpp', 'java', 'python'];

function challengeOf(topic: Topic): ChallengeSection {
  const challenge = topic.sections.find((section) => section.kind === 'challenge');
  if (!challenge || challenge.kind !== 'challenge') throw new Error(`${topic.id} has no challenge`);
  return challenge;
}

function context(overrides: Partial<BrainContext> = {}): BrainContext {
  const topic = topicById('loops')!;
  return {
    lang: 'python',
    speech: 'en',
    topic,
    code: '',
    lastRun: null,
    challenge: challengeOf(topic),
    hintsUsed: 0,
    ...overrides,
  };
}

describe('learn content', () => {
  it('has unique topic and challenge ids', () => {
    const topicIds = ALL_TOPICS.map((topic) => topic.id);
    expect(new Set(topicIds).size).toBe(topicIds.length);
    const challengeIds = ALL_TOPICS.map((topic) => challengeOf(topic).id);
    expect(new Set(challengeIds).size).toBe(challengeIds.length);
  });

  it.each(ALL_TOPICS.map((topic) => [topic.id, topic] as const))('%s is complete in all four languages', (_id, topic) => {
    expect(topic.alpha.intro.en && topic.alpha.intro.hi).toBeTruthy();
    expect(topic.alpha.done.en && topic.alpha.done.hi).toBeTruthy();
    for (const lang of LANGS) expect(topic.links[lang]?.length, `${topic.id} links ${lang}`).toBeGreaterThan(0);
    for (const section of topic.sections) {
      if (section.kind === 'code') for (const lang of LANGS) expect(section.code[lang]?.trim(), `${topic.id}/${section.title}/${lang}`).toBeTruthy();
      if (section.kind === 'compare') for (const row of section.rows) for (const lang of LANGS) expect(row.values[lang], `${topic.id}/${row.label}/${lang}`).toBeTruthy();
    }
    const challenge = challengeOf(topic);
    expect(challenge.tests.length).toBeGreaterThan(0);
    expect(challenge.hints.length).toBeGreaterThan(0);
    for (const hint of challenge.hints) expect(hint.en && hint.hi).toBeTruthy();
    for (const lang of LANGS) {
      expect(challenge.starter[lang]?.trim(), `${challenge.id} starter ${lang}`).toBeTruthy();
      expect(challenge.solution[lang]?.trim(), `${challenge.id} solution ${lang}`).toBeTruthy();
    }
  });

  it('only asks for ideas the solution uses and the starter does not', () => {
    for (const topic of ALL_TOPICS) {
      const challenge = challengeOf(topic);
      if (!challenge.mustUse) continue;
      for (const lang of LANGS) {
        const pattern = challenge.mustUse.pattern[lang];
        if (!pattern) continue;
        const regex = new RegExp(pattern, 'm');
        expect(regex.test(stripComments(challenge.solution[lang], lang)), `${challenge.id} solution ${lang}`).toBe(true);
        expect(regex.test(stripComments(challenge.starter[lang], lang)), `${challenge.id} starter ${lang}`).toBe(false);
      }
    }
  });

  it('recognises each topic idea in its own examples', () => {
    for (const topic of ALL_TOPICS) {
      if (!topic.concept) continue;
      const example = topic.sections.find((section) => section.kind === 'code');
      if (!example || example.kind !== 'code') continue;
      for (const lang of LANGS) expect(usesConcept(topic, lang, example.code[lang]), `${topic.id} ${lang}`).toBe(true);
    }
  });

  it('links glossary terms to topics that exist', () => {
    for (const entry of GLOSSARY) {
      expect(entry.en && entry.hi, entry.term).toBeTruthy();
      if (entry.topic) expect(topicById(entry.topic), entry.term).toBeTruthy();
    }
  });
});

describe('code scan', () => {
  it('finds an unclosed bracket and where it opened', () => {
    expect(scanCode('int main() {\n  printf("hi");\n', 'c')).toEqual({ kind: 'unclosed', open: '{', line: 1 });
  });

  it('finds an extra closer', () => {
    expect(scanCode('print("hi"))', 'python')).toMatchObject({ kind: 'extra-closer', close: ')', line: 1 });
  });

  it('finds an unterminated string', () => {
    expect(scanCode('cout << "hello;\n', 'cpp')).toMatchObject({ kind: 'unterminated-string', line: 1 });
  });

  it('ignores brackets inside strings and comments', () => {
    expect(scanCode('// {\nprintf("(");\n/* ] */\n', 'c')).toBeNull();
    expect(scanCode('# (\nprint("{")\n', 'python')).toBeNull();
    expect(scanCode("char c = '}';\n", 'c')).toBeNull();
  });

  it('allows Python triple-quoted strings and C++ digit separators', () => {
    expect(scanCode('text = """a (\nb"""\nprint(text)\n', 'python')).toBeNull();
    expect(scanCode("int big = 1'000'000;\n", 'cpp')).toBeNull();
  });

  it('strips comments without touching strings', () => {
    expect(stripComments('x = 1  # for loop\nprint("# not a comment")', 'python')).not.toContain('for loop');
    expect(stripComments('x = 1  # for loop\nprint("# not a comment")', 'python')).toContain('# not a comment');
    expect(stripComments('int a; /* while */ // for\n', 'c')).not.toMatch(/while|for/);
  });

  it('describes code in plain words', () => {
    const facts = describeCode('for i in range(3):\n    print(i)\n', 'python', 'en').join(' ');
    expect(facts.toLowerCase()).toContain('loop');
  });
});

describe('Alpha brain (offline)', () => {
  it('explains the last error with the explainer hint', () => {
    const reply = answer('why the error?', context({
      code: 'print(totl)',
      lastRun: {
        status: 'error',
        stdout: '',
        errorText: "NameError: name 'totl' is not defined",
        hints: [{ id: 'py-name', title: 'Unknown name', detail: 'Did you mean total?', line: 1 }],
      },
    }));
    expect(reply.confident).toBe(true);
    expect(reply.text).toContain('Unknown name');
  });

  it('understands Hinglish questions', () => {
    const reply = answer('error kyun aaya?', context({ speech: 'hi', code: 'print("hi")', lastRun: null }));
    expect(reply.text).toMatch(/run/i);
    const definition = answer('loop kya hai?', context({ speech: 'hi' }));
    expect(definition.confident).toBe(true);
    expect(definition.text.toLowerCase()).toContain('loop');
  });

  it('warns about a bracket problem before anything else', () => {
    const reply = answer('why is it not working', context({ lang: 'c', code: 'int main() {\n' }));
    expect(reply.mood).toBe('worried');
    expect(reply.text).toContain('{');
  });

  it('gives hints in order, then offers the solution', () => {
    const ctx = context();
    const hints = ctx.challenge!.hints;
    const first = hintReply(ctx);
    expect(first.usedHint).toBe(true);
    expect(first.text).toContain(hints[0].en);
    const last = hintReply({ ...ctx, hintsUsed: hints.length });
    expect(last.usedHint).toBeFalsy();
    expect(last.actions?.some((action) => action.kind === 'solution')).toBe(true);
    expect(solutionReply(ctx).code).toBe(ctx.challenge!.solution.python);
  });

  it('answers definitions from the glossary with a runnable example', () => {
    const reply = answer('what is a variable?', context({ lang: 'java' }));
    expect(reply.confident).toBe(true);
    expect(reply.actions?.some((action) => action.kind === 'insert-code')).toBe(true);
  });

  it('finds the right doc page for a how-to question', () => {
    const found = searchDocs('how do I read a number from the user', 'cpp');
    expect(found?.topic.id).toBe('input');
  });

  it('knows the words of the later modules and points to their pages', () => {
    const cases: Array<[string, Lang, string]> = [
      ['what is recursion?', 'python', 'recursion'],
      ['pointer kya hota hai', 'c', 'pointers'],
      ['what is a dictionary', 'python', 'maps'],
      ['explain inheritance', 'java', 'inheritance'],
      ['what is a constructor', 'cpp', 'classes'],
      ['malloc kya hai', 'c', 'memory'],
      ['what is try catch', 'java', 'errors'],
      ['what is a 2d array', 'cpp', 'grids'],
    ];
    for (const [question, lang, topicId] of cases) {
      const reply = answer(question, context({ lang }));
      expect(reply.confident, question).toBe(true);
      expect(reply.actions?.some((action) => action.kind === 'open-topic' && action.topicId === topicId), question).toBe(true);
    }
  });

  it('does not mistake everyday words for glossary terms', () => {
    const reply = answer('what is this?', context());
    expect(reply.text).not.toContain('this keyword');
    // "constructor" and "toString" are also names on every plain JS object.
    expect(answer('what is a constructor', context()).text).toContain('constructor');
    expect(answer('toString kya hai', context()).text).not.toContain('function');
  });

  it('finds the later pages for how-to questions', () => {
    expect(searchDocs('how do I write to a file', 'python')?.topic.id).toBe('files');
    expect(searchDocs('how to sort an array', 'java')?.topic.id).toBe('sorting');
    expect(searchDocs('count how many times each letter appears', 'cpp')?.topic.id).toBe('maps');
  });

  it('groups topics into modules in course order', () => {
    expect(TOPIC_MODULES.map((group) => group.name)).toEqual(['Basics', 'Next steps', 'Organising data', 'Memory & errors', 'Objects']);
    expect(TOPIC_MODULES.flatMap((group) => group.topics)).toEqual(ALL_TOPICS);
  });

  it('admits when it does not know, so the AI fallback can take over', () => {
    const reply = answer('quantum entanglement of the blockchain metaverse', context());
    expect(reply.confident).toBe(false);
  });

  it('suggests error questions only after an error', () => {
    const base = { speech: 'en' as const, topic: topicById('loops')!, challenge: null };
    expect(suggestedQuestions({ ...base, lastRun: null })).not.toContain('Why the error?');
    expect(suggestedQuestions({ ...base, lastRun: { status: 'error', stdout: '', errorText: 'x', hints: [] } })).toContain('Why the error?');
  });
});

describe('checks and progress', () => {
  it('compares output without caring about trailing spaces or line endings', () => {
    expect(normalizeOutput('1 2 3   \r\n4\r\n\r\n')).toBe(normalizeOutput('1 2 3\n4'));
    expect(normalizeOutput('a\n\nb')).toBe('a\n\nb');
  });

  it('counts a streak once per day', () => {
    const first = touchStreak({ ...DEFAULT_PROGRESS });
    expect(first.streak).toBe(1);
    expect(touchStreak(first)).toBe(first);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const y = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    expect(touchStreak({ ...DEFAULT_PROGRESS, lastDay: y, streak: 4 }).streak).toBe(5);
    expect(touchStreak({ ...DEFAULT_PROGRESS, lastDay: '2020-01-01', streak: 9 }).streak).toBe(1);
  });
});
