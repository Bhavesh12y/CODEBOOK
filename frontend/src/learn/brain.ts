/**
 * Alpha's offline brain: answers questions from the lesson content, the
 * glossary, the learner's code and the last run — no AI key, no network.
 */
import type { ErrorHint } from '../types/notebook';
import { ALL_TOPICS } from './content/basics';
import { describeCode, scanCode } from './codeScan';
import { GLOSSARY } from './glossary';
import { LINES, bracketLine, extraCloserLine, pick, say, stringLine, type Mood } from './lines';
import type { ChallengeSection, CodeSection, Lang, Section, Speech, Topic } from './types';

export interface LastRun {
  status: 'success' | 'error' | 'stopped';
  stdout: string;
  errorText: string;
  hints: ErrorHint[];
}

export interface BrainContext {
  lang: Lang;
  speech: Speech;
  topic: Topic;
  code: string;
  lastRun: LastRun | null;
  challenge: ChallengeSection | null;
  hintsUsed: number;
}

export type BrainAction =
  | { kind: 'open-topic'; topicId: string; label: string }
  | { kind: 'insert-code'; code: string; label: string }
  | { kind: 'hint'; label: string }
  | { kind: 'solution'; label: string }
  | { kind: 'next-topic'; label: string };

export interface BrainReply {
  text: string;
  mood: Mood;
  code?: string;
  actions?: BrainAction[];
  /** How sure the offline brain is; low means "an AI could do better". */
  confident: boolean;
  /** Set when the reply used a hint (the caller counts it). */
  usedHint?: boolean;
  /** Greetings, hints, solutions, "next": answered offline even when an AI is connected. */
  offlineOnly?: boolean;
}

// ------------------------------------------------------------------ text prep
const HINGLISH: Record<string, string> = {
  kya: 'what', kyaa: 'what', kaise: 'how', kese: 'how', kaisa: 'how', kaisi: 'how',
  kyun: 'why', kyu: 'why', kyon: 'why', kyo: 'why', matlab: 'meaning', mtlb: 'meaning', arth: 'meaning',
  samjhao: 'explain', samjha: 'explain', smjha: 'explain', smjhao: 'explain', samjhado: 'explain', samjhaiye: 'explain',
  batao: 'explain', bta: 'explain', btao: 'explain', bata: 'explain', bataiye: 'explain',
  nahi: 'not', nhi: 'not', nahin: 'not', galti: 'error', glti: 'error', gadbad: 'error', dikkat: 'error',
  fark: 'difference', farak: 'difference', antar: 'difference', agla: 'next', aage: 'next', agle: 'next',
  madad: 'help', atak: 'stuck', atka: 'stuck', phas: 'stuck', phans: 'stuck', jawab: 'solution', hal: 'solution',
  mera: 'my', meri: 'my', mere: 'my', likhu: 'write', likhna: 'write', likhe: 'write', dikhao: 'show', dikha: 'show',
  chal: 'run', chala: 'run', chalra: 'run', chalta: 'run', shukriya: 'thanks', dhanyavad: 'thanks', dhanyawad: 'thanks',
  namaste: 'hello', namaskar: 'hello',
};

const STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'am', 'to', 'of', 'in', 'on', 'for', 'and', 'or', 'it', 'this', 'that', 'do', 'does',
  'i', 'me', 'you', 'can', 'please', 'with', 'be', 'what', 'how', 'why', 'explain', 'meaning', 'tell', 'about', 'use',
  'hai', 'h', 'he', 'hota', 'hoti', 'hote', 'ka', 'ki', 'ke', 'ko', 'se', 'ye', 'yeh', 'is', 'mein', 'me', 'main',
  'kar', 'karo', 'karu', 'karte', 'karna', 'hum', 'tum', 'aap', 'bhai', 'yaar', 'yrr', 'na', 'ek', 'koi', 'kuch',
  'iska', 'uska', 'wala', 'wali', 'my', 'show', 'give', 'example', 'do', 'mujhe', 'muje', 'hoga', 'raha', 'rha', 'rhi',
]);

function normalize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_+#%&*<>=!:.\s-]/g, ' ')
    .split(/\s+/)
    .map((word) => word.replace(/^[.:!-]+|[.:!-]+$/g, ''))
    .filter(Boolean)
    // Own keys only: a plain object also "has" constructor, toString, ...
    .map((word) => (Object.prototype.hasOwnProperty.call(HINGLISH, word) ? HINGLISH[word] : word));
}

function stem(word: string): string {
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith('es')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function contentWords(words: string[]): string[] {
  return words.filter((word) => !STOPWORDS.has(word)).map(stem);
}

const has = (words: string[], ...wanted: string[]) => wanted.some((word) => words.includes(word));

// --------------------------------------------------------------- doc search
interface IndexedSection {
  topic: Topic;
  section: Section;
  title: string[];
  keywords: string[];
  body: string[];
}

let index: IndexedSection[] | null = null;
let documentFrequency: Map<string, number> | null = null;

function sectionText(section: Section, lang: Lang): string {
  switch (section.kind) {
    case 'text':
      return `${section.title ?? ''} ${section.body} ${section.byLang?.[lang] ?? ''}`;
    case 'code':
      return `${section.title} ${section.body ?? ''} ${section.notes?.[lang] ?? ''} ${section.code[lang]}`;
    case 'challenge':
      return `${section.title} ${section.prompt}`;
    case 'mistakes':
      return section.items.map((item) => `${item.title} ${item.body}`).join(' ');
    case 'compare':
      return `${section.title} ${section.rows.map((row) => `${row.label} ${row.values[lang]}`).join(' ')}`;
  }
}

function buildIndex(lang: Lang): IndexedSection[] {
  const tokens = (text: string) => contentWords(normalize(text));
  index = ALL_TOPICS.flatMap((topic) =>
    topic.sections.map((section) => ({
      topic,
      section,
      title: tokens(`${topic.title} ${'title' in section ? section.title ?? '' : ''}`),
      keywords: topic.keywords.flatMap((keyword) => tokens(keyword)),
      body: tokens(sectionText(section, lang)),
    })),
  );
  documentFrequency = new Map();
  for (const entry of index) {
    for (const word of new Set([...entry.title, ...entry.keywords, ...entry.body])) {
      documentFrequency.set(word, (documentFrequency.get(word) ?? 0) + 1);
    }
  }
  return index;
}

let indexedLang: Lang | null = null;

export function searchDocs(query: string, lang: Lang): { topic: Topic; section: Section; score: number } | null {
  if (!index || indexedLang !== lang) {
    buildIndex(lang);
    indexedLang = lang;
  }
  const words = contentWords(normalize(query));
  if (!words.length || !index || !documentFrequency) return null;
  const total = index.length;
  let best: { topic: Topic; section: Section; score: number } | null = null;
  for (const entry of index) {
    let score = 0;
    for (const word of words) {
      const df = documentFrequency.get(word);
      if (!df) continue;
      const idf = Math.log(1 + total / df);
      if (entry.keywords.includes(word)) score += 3 * idf;
      if (entry.title.includes(word)) score += 2.5 * idf;
      if (entry.body.includes(word)) score += idf;
    }
    // Prefer examples and explanations over challenges.
    if (entry.section.kind === 'code') score *= 1.15;
    if (entry.section.kind === 'challenge') score *= 0.7;
    if (!best || score > best.score) best = { topic: entry.topic, section: entry.section, score };
  }
  return best && best.score >= 1.5 ? best : null;
}

// ----------------------------------------------------------------- glossary
function findTerm(words: string[], raw: string): (typeof GLOSSARY)[number] | null {
  const text = ` ${words.join(' ')} `;
  const lowered = ` ${raw.toLowerCase()} `;
  let best: { entry: (typeof GLOSSARY)[number]; length: number } | null = null;
  for (const entry of GLOSSARY) {
    for (const name of [entry.term, ...entry.aliases]) {
      const needle = name.toLowerCase();
      const symbol = /[^a-z0-9 ]/.test(needle);
      const found = symbol ? lowered.includes(needle) && needle.length > 1 : text.includes(` ${needle} `) || text.includes(` ${stem(needle)} `);
      if (found && (!best || needle.length > best.length)) best = { entry, length: needle.length };
    }
  }
  return best?.entry ?? null;
}

// --------------------------------------------------------------- the replies
function firstSentences(markdown: string, count = 2): string {
  const parts = markdown.replace(/\n+/g, ' ').split(/(?<=[.!?])\s+/);
  return parts.slice(0, count).join(' ');
}

function explainSection(topic: Topic, section: Section, ctx: BrainContext): BrainReply {
  const { lang, speech } = ctx;
  const lead = speech === 'hi' ? `**${topic.title}** se:` : `From **${topic.title}**:`;
  const actions: BrainAction[] = [];
  if (topic.id !== ctx.topic.id) actions.push({ kind: 'open-topic', topicId: topic.id, label: speech === 'hi' ? `${topic.title} kholo` : `Open ${topic.title}` });
  if (section.kind === 'code') {
    const code = (section as CodeSection).code[lang];
    actions.unshift({ kind: 'insert-code', code, label: speech === 'hi' ? 'Practice mein daalo' : 'Try it in practice' });
    const note = section.notes?.[lang];
    return {
      text: `${lead} *${section.title}*${section.body ? ` — ${firstSentences(section.body)}` : ''}${note ? `\n\n${note}` : ''}`,
      code,
      mood: 'talking',
      actions,
      confident: true,
    };
  }
  if (section.kind === 'compare') {
    const rows = section.rows.map((row) => `- ${row.label}: \`${row.values[lang]}\``).join('\n');
    return { text: `${lead} *${section.title}*\n\n${rows}`, mood: 'talking', actions, confident: true };
  }
  if (section.kind === 'mistakes') {
    const items = section.items.filter((item) => !item.langs || item.langs.includes(lang)).slice(0, 3);
    return { text: `${lead}\n\n${items.map((item) => `- **${item.title}** — ${item.body}`).join('\n')}`, mood: 'talking', actions, confident: true };
  }
  if (section.kind === 'text') {
    return { text: `${lead} ${firstSentences(section.body, 3)}${section.byLang?.[lang] ? `\n\n${section.byLang[lang]}` : ''}`, mood: 'talking', actions, confident: true };
  }
  return { text: `${lead} *${section.title}* — ${firstSentences(section.prompt)}`, mood: 'talking', actions, confident: true };
}

function explainRun(ctx: BrainContext): BrainReply {
  const { speech, lastRun, code, lang } = ctx;
  const problem = scanCode(code, lang);
  if (problem) {
    const text =
      problem.kind === 'unclosed'
        ? bracketLine(problem.open, problem.line, speech)
        : problem.kind === 'extra-closer'
          ? extraCloserLine(problem.close, problem.line, speech)
          : stringLine(problem.line, speech);
    return { text, mood: 'worried', confident: true };
  }
  if (!lastRun) return { text: say(LINES.askRunFirst, speech), mood: 'thinking', confident: true };
  if (lastRun.status === 'success') {
    const preview = lastRun.stdout.trim().split('\n').slice(0, 4).join('\n');
    return {
      text:
        speech === 'hi'
          ? `Last run to sahi chala!${preview ? ` Output:\n\n\`\`\`\n${preview}\n\`\`\`` : ''}\nAgar output expected se alag hai, to bata kya aana chahiye tha.`
          : `Your last run worked!${preview ? ` Output:\n\n\`\`\`\n${preview}\n\`\`\`` : ''}\nIf the output is not what you expected, tell me what it should be.`,
      mood: 'happy',
      confident: true,
    };
  }
  if (lastRun.status === 'stopped') {
    return {
      text:
        speech === 'hi'
          ? 'Program ko rokna pada — shayad loop kabhi khatam nahi ho raha tha. Check kar ki loop variable har round badal raha hai.'
          : 'The program had to be stopped — maybe a loop never ended. Check that the loop variable changes every round.',
      mood: 'worried',
      confident: true,
    };
  }
  const hint = lastRun.hints[0];
  if (hint) {
    const extra = lastRun.hints.length > 1 ? `\n\n${speech === 'hi' ? 'Aur bhi:' : 'Also:'} ${lastRun.hints.slice(1).map((item) => item.title).join('; ')}` : '';
    return {
      text: `${pick(LINES.runError, speech)}\n\n**${hint.title}**${hint.line ? ` (line ${hint.line})` : ''}\n\n${hint.detail}${extra}`,
      mood: 'confused',
      confident: true,
    };
  }
  const first = lastRun.errorText.split('\n').find((line) => /error|exception|traceback/i.test(line)) ?? lastRun.errorText.split('\n')[0] ?? '';
  return {
    text:
      speech === 'hi'
        ? `Error ye kehta hai:\n\n\`${first.trim().slice(0, 200)}\`\n\nLine number dekh aur us line ko dhyaan se padh.`
        : `The error says:\n\n\`${first.trim().slice(0, 200)}\`\n\nLook at the line number it mentions and read that line carefully.`,
    mood: 'confused',
    confident: false,
  };
}

export function hintReply(ctx: BrainContext): BrainReply {
  const { challenge, speech, hintsUsed } = ctx;
  if (!challenge) return { text: say(LINES.noChallenge, speech), mood: 'thinking', confident: true };
  if (hintsUsed >= challenge.hints.length) {
    return {
      text: say(LINES.noMoreHints, speech),
      mood: 'thinking',
      actions: [{ kind: 'solution', label: speech === 'hi' ? 'Solution dikhao' : 'Show solution' }],
      confident: true,
    };
  }
  const hint = challenge.hints[hintsUsed];
  const left = challenge.hints.length - hintsUsed - 1;
  return {
    text: `💡 ${say(hint, speech)}`,
    mood: 'talking',
    actions: left > 0 ? [{ kind: 'hint', label: speech === 'hi' ? 'Ek aur hint' : 'Another hint' }] : [{ kind: 'solution', label: speech === 'hi' ? 'Solution dikhao' : 'Show solution' }],
    confident: true,
    usedHint: true,
  };
}

export function solutionReply(ctx: BrainContext): BrainReply {
  const { challenge, speech, lang } = ctx;
  if (!challenge) return { text: say(LINES.noChallenge, speech), mood: 'thinking', confident: true };
  const code = challenge.solution[lang];
  return {
    text: say(LINES.solution, speech),
    code,
    mood: 'talking',
    actions: [{ kind: 'insert-code', code, label: speech === 'hi' ? 'Practice mein daalo' : 'Put it in practice' }],
    confident: true,
  };
}

export function answer(question: string, ctx: BrainContext): BrainReply {
  const { speech, lang } = ctx;
  const words = normalize(question);
  const raw = question.toLowerCase();
  if (!words.length) return { text: say(LINES.greet, speech), mood: 'talking', confident: true, offlineOnly: true };

  if (words.length <= 3 && has(words, 'hi', 'hello', 'hey', 'hii', 'yo', 'hlo', 'helo')) {
    return { text: say(LINES.greet, speech), mood: 'happy', confident: true, offlineOnly: true };
  }
  if (has(words, 'thanks', 'thank', 'thx', 'ty', 'thanku')) return { text: say(LINES.thanks, speech), mood: 'happy', confident: true, offlineOnly: true };

  if (has(words, 'solution', 'answer') && !has(words, 'what', 'meaning')) return { ...solutionReply(ctx), offlineOnly: true };
  if (has(words, 'hint', 'stuck', 'clue') || (has(words, 'help') && ctx.challenge && words.length <= 4)) return { ...hintReply(ctx), offlineOnly: true };
  if (words.length <= 4 && has(words, 'next') && !findTerm(words, raw)) {
    return {
      text: speech === 'hi' ? 'Chal agle topic pe chalte hain!' : "Let's move to the next topic!",
      mood: 'happy',
      actions: [{ kind: 'next-topic', label: speech === 'hi' ? 'Agla topic' : 'Next topic' }],
      confident: true,
      offlineOnly: true,
    };
  }

  const aboutRun =
    has(words, 'error', 'wrong', 'fail', 'failed', 'failing', 'crash', 'bug', 'broken') ||
    (has(words, 'not') && has(words, 'run', 'work', 'working', 'compile', 'output')) ||
    /\bwhy\b.*\b(run|work|output)\b/.test(words.join(' '));
  if (aboutRun) return explainRun(ctx);

  const aboutMyCode = (has(words, 'my') && has(words, 'code', 'program')) || /\b(this|ye|yeh|mera|my)\s+code\b/.test(raw) || raw.includes('explain my code');
  if (aboutMyCode) {
    const facts = describeCode(ctx.code, lang, speech);
    return {
      text: `${speech === 'hi' ? 'Tera code:' : 'Your code:'}\n\n${facts.map((fact) => `- ${fact}`).join('\n')}`,
      mood: 'talking',
      confident: true,
    };
  }

  const term = findTerm(words, raw);
  const wantsDefinition = has(words, 'what', 'meaning', 'define', 'definition', 'explain') || words.length <= 2;
  if (term && wantsDefinition) {
    const example = term.example?.[lang];
    const actions: BrainAction[] = [];
    if (example) actions.push({ kind: 'insert-code', code: example, label: speech === 'hi' ? 'Practice mein daalo' : 'Try it in practice' });
    if (term.topic && term.topic !== ctx.topic.id) {
      const topic = ALL_TOPICS.find((item) => item.id === term.topic);
      if (topic) actions.push({ kind: 'open-topic', topicId: topic.id, label: speech === 'hi' ? `${topic.title} kholo` : `Open ${topic.title}` });
    }
    return { text: `**${term.term}** — ${term[speech]}`, code: example, mood: 'talking', actions, confident: true };
  }

  const found = searchDocs(question, lang);
  if (found) return explainSection(found.topic, found.section, ctx);
  if (term) return { text: `**${term.term}** — ${term[speech]}`, code: term.example?.[lang], mood: 'talking', confident: true };
  return { text: say(LINES.unknown, speech), mood: 'confused', confident: false };
}

/** Quick questions shown as chips under the chat. */
export function suggestedQuestions(ctx: Pick<BrainContext, 'speech' | 'topic' | 'challenge' | 'lastRun'>): string[] {
  const hi = ctx.speech === 'hi';
  const list: string[] = [];
  if (ctx.lastRun?.status === 'error') list.push(hi ? 'Error kyun aaya?' : 'Why the error?');
  if (ctx.challenge) list.push(hi ? 'Hint do' : 'Give me a hint');
  list.push(hi ? 'Mera code samjhao' : 'Explain my code');
  const term = ctx.topic.keywords[0];
  list.push(hi ? `${term} kya hai?` : `What is ${term}?`);
  return list.slice(0, 4);
}
