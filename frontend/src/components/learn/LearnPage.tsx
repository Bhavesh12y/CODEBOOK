import { BookOpen, CheckCircle2, Circle, ExternalLink, Eye, EyeOff, FileText, Flame, Home, Loader2, Plus, Save, Send, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';

import { outputsFromResult } from '../../hooks/useNotebookController';
import { answer, hintReply, solutionReply, suggestedQuestions, type BrainAction, type BrainContext, type BrainReply, type LastRun } from '../../learn/brain';
import { checkChallenge, checkNotebookId, practiceNotebook } from '../../learn/checks';
import { describeCode, scanCode, usesConcept } from '../../learn/codeScan';
import { docsQuery, mentionsAny, plainText, summaryFromPage, type DocTarget } from '../../learn/docLinks';
import { ALL_TOPICS, TOPIC_MODULES as MODULES } from '../../learn/content/basics';
import { LINES, bracketLine, extraCloserLine, pick, say, stringLine, type Mood } from '../../learn/lines';
import { challengeKey, loadProgress, practiceKey, saveProgress, touchStreak, type LearnProgress, type SavedCell } from '../../learn/progress';
import type { ChallengeSection, CodeSection, Lang, Speech, Topic } from '../../learn/types';
import { api } from '../../services/api';
import type { ErrorHint, ExecutionResult, Notebook } from '../../types/notebook';
import { LANGUAGE_LABELS } from '../../utils/language';
import { Alpha, type Bubble, type BubbleAction } from './Alpha';
import { DocView } from './DocView';
import { NoteCell, PracticeCell, type PracticeCellState } from './PracticeCell';
import { ReferenceView } from './ReferenceView';

const LANGS: Lang[] = ['c', 'cpp', 'java', 'python'];
const ALPHA_SIZE = 84;

export interface LearnAiQuestion {
  lang: Lang;
  question: string;
  context: string;
  speech: Speech;
}

interface LearnPageProps {
  theme: string;
  onHome: () => void;
  /** Free-form answers from an AI, when one is available (no AI: undefined). */
  askAi?: (request: LearnAiQuestion) => Promise<string | null>;
  aiLabel?: string;
  /** Opens the guided "add your own AI key" setup. */
  onSetupAi?: () => void;
  /** Open a saved practice notebook in the full notebook editor. */
  onOpenNotebook?: (id: string) => void;
  /** A practice notebook was saved to the workspace (refresh the notebook list). */
  onNotebooksChanged?: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'alpha';
  text: string;
  code?: string;
  actions?: BubbleAction[];
  ai?: boolean;
}

function freshNote(): PracticeCellState {
  return { id: newId(), type: 'markdown', code: '', stdin: '', outputs: [], status: 'idle', editing: true };
}

/** Kernel session of a topic's practice notebook: its cells share variables, like any notebook. */
function practiceSession(topicId: string, lang: Lang): string {
  return `learn-${topicId}-${lang}`;
}

/** Challenge cells run alone (their tests expect a whole program). */
function challengeSession(lang: Lang): string {
  return `learn-challenge-${lang}`;
}

function newId(): string {
  return `p-${Math.random().toString(36).slice(2, 10)}`;
}

function blankCode(lang: Lang): string {
  return lang === 'python' ? '# Write code here and press Run (Ctrl+Enter)\n' : '// Write code here and press Run (Ctrl+Enter)\n';
}

function freshCell(lang: Lang, saved?: SavedCell): PracticeCellState {
  return {
    id: newId(),
    type: saved?.type ?? 'code',
    code: saved?.code ?? blankCode(lang),
    stdin: saved?.stdin ?? '',
    challengeId: saved?.challengeId,
    outputs: [],
    status: 'idle',
  };
}

function findChallenge(id?: string): ChallengeSection | null {
  if (!id) return null;
  for (const topic of ALL_TOPICS) {
    for (const section of topic.sections) if (section.kind === 'challenge' && section.id === id) return section;
  }
  return null;
}

function topicChallenge(topic: Topic): ChallengeSection | null {
  return (topic.sections.find((section) => section.kind === 'challenge') as ChallengeSection | undefined) ?? null;
}

function errorTextOf(result: ExecutionResult): string {
  return outputsFromResult(result)
    .filter((output) => output.type === 'error' || output.type === 'stderr')
    .map((output) => output.text)
    .join('\n');
}

export function LearnPage({ theme, onHome, askAi, aiLabel, onSetupAi, onOpenNotebook, onNotebooksChanged }: LearnPageProps) {
  const [progress, setProgressState] = useState<LearnProgress>(loadProgress);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const updateProgress = useCallback((change: (current: LearnProgress) => LearnProgress) => {
    setProgressState((current) => {
      const next = change(current);
      saveProgress(next);
      progressRef.current = next;
      return next;
    });
  }, []);

  const { lang, speech } = progress;
  const topicIndex = Math.max(0, ALL_TOPICS.findIndex((topic) => topic.id === progress.topicId));
  const topic = ALL_TOPICS[topicIndex];

  // ---------------------------------------------------------------- practice
  // One practice notebook per topic and language (key: practiceKey).
  const [cellsByKey, setCellsByKey] = useState<Record<string, PracticeCellState[]>>(() => {
    const initial: Record<string, PracticeCellState[]> = {};
    for (const [key, saved] of Object.entries(progress.practice)) {
      const keyLang = key.split(':')[1] as Lang;
      if (saved.length && LANGS.includes(keyLang)) initial[key] = saved.map((cell) => freshCell(keyLang, cell));
    }
    return initial;
  });
  const notebookKey = practiceKey(topic.id, lang);
  const currentKey = useCallback(() => practiceKey(progressRef.current.topicId, progressRef.current.lang), []);
  const cells = useMemo(() => cellsByKey[notebookKey] ?? [], [cellsByKey, notebookKey]);
  const [docTarget, setDocTarget] = useState<DocTarget | null>(null);
  const [saveState, setSaveState] = useState<{ key: string; status: 'saving' | 'saved' | 'error'; message?: string } | null>(null);
  const cellsRef = useRef(cells);
  cellsRef.current = cells;
  const [activeCellId, setActiveCellId] = useState<string | null>(null);
  const activeCell = cells.find((cell) => cell.id === activeCellId) ?? cells[0] ?? null;
  const [lastRun, setLastRun] = useState<LastRun | null>(null);
  // Bubble and chat actions run later than the render that made them: read live values from refs.
  const lastRunRef = useRef(lastRun);
  lastRunRef.current = lastRun;
  const activeCellIdRef = useRef(activeCellId);
  activeCellIdRef.current = activeCellId;
  const abortRef = useRef<AbortController | null>(null);
  const insertedRef = useRef(new Set<string>());

  useEffect(() => {
    if (!cellsByKey[notebookKey]?.length) setCellsByKey((current) => ({ ...current, [notebookKey]: [freshCell(lang)] }));
  }, [cellsByKey, notebookKey, lang]);

  // Keep practice notebooks between visits (code and notes; outputs are not kept).
  useEffect(() => {
    const handle = window.setTimeout(() => {
      updateProgress((current) => {
        const practice: LearnProgress['practice'] = {};
        for (const [key, list] of Object.entries(cellsByKey)) {
          const kept = list.filter((cell) => cell.type === 'markdown' || cell.code.trim());
          if (kept.length) {
            practice[key] = kept.slice(-40).map((cell) => ({ type: cell.type, code: cell.code, stdin: cell.stdin, challengeId: cell.challengeId }));
          }
        }
        return { ...current, practice };
      });
    }, 700);
    return () => window.clearTimeout(handle);
  }, [cellsByKey, updateProgress]);

  const patchCell = useCallback(
    (cellId: string, patch: Partial<PracticeCellState>, key: string = currentKey()) => {
      setCellsByKey((current) => ({
        ...current,
        [key]: (current[key] ?? []).map((cell) => (cell.id === cellId ? { ...cell, ...patch } : cell)),
      }));
    },
    [currentKey],
  );

  const removeCell = useCallback(
    (cellId: string) => {
      const key = currentKey();
      setCellsByKey((current) => ({ ...current, [key]: (current[key] ?? []).filter((cell) => cell.id !== cellId) }));
    },
    [currentKey],
  );

  const moveCell = useCallback(
    (cellId: string, direction: -1 | 1) => {
      const key = currentKey();
      setCellsByKey((current) => {
        const list = [...(current[key] ?? [])];
        const index = list.findIndex((cell) => cell.id === cellId);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= list.length) return current;
        [list[index], list[target]] = [list[target], list[index]];
        return { ...current, [key]: list };
      });
    },
    [currentKey],
  );

  const addCell = useCallback((cell: PracticeCellState) => {
    const key = currentKey();
    const language = progressRef.current.lang;
    // Replace a single untouched scratch cell instead of stacking empty ones.
    const withCell = (list: PracticeCellState[]) =>
      list.length === 1 && list[0].type === 'code' && !list[0].challengeId && list[0].code === blankCode(language) && !list[0].outputs.length
        ? [cell]
        : [...list, cell];
    // "Try it" runs the cell straight away, before React re-renders: the run must already see it.
    cellsRef.current = withCell(cellsRef.current);
    setCellsByKey((current) => ({ ...current, [key]: withCell(current[key] ?? []) }));
    setActiveCellId(cell.id);
    window.setTimeout(() => {
      document.querySelector(`[data-alpha="cell-${cell.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  }, []);

  // -------------------------------------------------------------------- Alpha
  const rootRef = useRef<HTMLDivElement | null>(null);
  const docRef = useRef<HTMLDivElement | null>(null);
  const [mood, setMoodState] = useState<Mood>('idle');
  const moodRef = useRef<Mood>('idle');
  const setMood = useCallback((next: Mood) => {
    moodRef.current = next;
    setMoodState(next);
  }, []);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [dock, setDock] = useState<{ left: number; top: number } | null>(null);
  const [home, setHome] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [look, setLook] = useState({ x: 0, y: 0 });
  const bubbleTimer = useRef<number | undefined>(undefined);
  const moodTimer = useRef<number | undefined>(undefined);
  const lastActivity = useRef(Date.now());
  const [chatOpen, setChatOpen] = useState(false);
  const chatOpenRef = useRef(false);
  chatOpenRef.current = chatOpen;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Alpha's resting place: bottom-right corner (measured before paint, so he doesn't fly in from 0,0).
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const update = () => setHome({ left: root.clientWidth - ALPHA_SIZE - 26, top: root.clientHeight - ALPHA_SIZE - 22 });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  const position = dock ?? home;

  const moveTo = useCallback((target: string | null) => {
    const root = rootRef.current;
    if (!target || !root) {
      setDock(null);
      return;
    }
    const element = root.querySelector(`[data-alpha="${target}"]`);
    if (!element) {
      setDock(null);
      return;
    }
    const rootBox = root.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    if (box.bottom < rootBox.top + 60 || box.top > rootBox.bottom - 60) {
      setDock(null);
      return;
    }
    let left = box.left - rootBox.left - ALPHA_SIZE - 10;
    if (left < 8) left = box.right - rootBox.left + 10;
    let top = box.top - rootBox.top + Math.min(box.height, 120) / 2 - ALPHA_SIZE / 2;
    left = Math.max(8, Math.min(root.clientWidth - ALPHA_SIZE - 8, left));
    top = Math.max(150, Math.min(root.clientHeight - ALPHA_SIZE - 8, top));
    setDock({ left, top });
  }, []);

  const pushChat = useCallback((message: Omit<ChatMessage, 'id'>) => {
    setMessages((current) => [...current.slice(-60), { ...message, id: newId() }]);
  }, []);

  /** Alpha says something: a bubble, or a chat message when the chat is open. */
  const speak = useCallback(
    (text: string, nextMood: Mood = 'talking', options: { actions?: BubbleAction[]; target?: string; code?: string } = {}) => {
      if (!progressRef.current.alphaOn) return;
      window.clearTimeout(bubbleTimer.current);
      window.clearTimeout(moodTimer.current);
      setMood(nextMood);
      if (chatOpenRef.current) {
        pushChat({ role: 'alpha', text, actions: options.actions, code: options.code });
      } else {
        setBubble({ text, actions: options.actions });
        moveTo(options.target ?? null);
        bubbleTimer.current = window.setTimeout(
          () => {
            setBubble(null);
            setDock(null);
          },
          Math.min(16000, 4500 + text.length * 45) + (options.actions?.length ? 4000 : 0),
        );
      }
      moodTimer.current = window.setTimeout(() => {
        if (moodRef.current !== 'sleepy') setMood('idle');
      }, 5000);
    },
    [moveTo, pushChat, setMood],
  );

  const flashMood = useCallback(
    (next: Mood, ms = 2600) => {
      window.clearTimeout(moodTimer.current);
      setMood(next);
      moodTimer.current = window.setTimeout(() => setMood('idle'), ms);
    },
    [setMood],
  );

  // Eyes follow the pointer; long idle → sleepy.
  useEffect(() => {
    let frame = 0;
    const onMove = (event: MouseEvent) => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const root = rootRef.current;
        if (!root) return;
        const box = root.getBoundingClientRect();
        const cx = box.left + position.left + ALPHA_SIZE / 2;
        const cy = box.top + position.top + ALPHA_SIZE / 2;
        setLook({ x: (event.clientX - cx) / 320, y: (event.clientY - cy) / 320 });
      });
    };
    const onActivity = () => {
      lastActivity.current = Date.now();
      if (moodRef.current === 'sleepy') {
        setMood('idle');
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mousemove', onActivity);
    window.addEventListener('keydown', onActivity);
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity.current > 90_000 && moodRef.current !== 'sleepy') setMood('sleepy');
    }, 10_000);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousemove', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.clearInterval(timer);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [position.left, position.top, setMood]);

  useEffect(() => () => {
    window.clearTimeout(bubbleTimer.current);
    window.clearTimeout(moodTimer.current);
    abortRef.current?.abort();
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, chatOpen]);

  // ------------------------------------------------------------- navigation
  const openTopic = useCallback(
    (topicId: string) => {
      updateProgress((current) => ({ ...current, topicId, docTab: 'lessons' }));
      docRef.current?.scrollTo({ top: 0 });
    },
    [updateProgress],
  );

  const goNext = useCallback(() => {
    const next = ALL_TOPICS[topicIndex + 1];
    if (next) openTopic(next.id);
  }, [openTopic, topicIndex]);

  // Introduce each topic (and say hello the first time).
  const greetedRef = useRef(false);
  useEffect(() => {
    const handle = window.setTimeout(() => {
      const intro = say(topic.alpha.intro, progressRef.current.speech);
      if (!greetedRef.current) {
        greetedRef.current = true;
        speak(`${say(LINES.welcome, progressRef.current.speech)}\n\n${intro}`, 'happy', { target: 'try-0' });
      } else {
        speak(intro, 'talking', { target: 'try-0' });
      }
    }, 350);
    return () => window.clearTimeout(handle);
    // Only when the topic changes.
  }, [topic.id]);

  // --------------------------------------------------------- brain context
  const brainContext = useCallback(
    (challengeOverride?: ChallengeSection | null): BrainContext => {
      const current = progressRef.current;
      const active = cellsRef.current.find((cell) => cell.id === activeCellIdRef.current) ?? cellsRef.current[0];
      const challenge = challengeOverride ?? findChallenge(active?.challengeId) ?? topicChallenge(ALL_TOPICS.find((item) => item.id === current.topicId) ?? topic);
      return {
        lang: current.lang,
        speech: current.speech,
        topic: ALL_TOPICS.find((item) => item.id === current.topicId) ?? topic,
        code: active?.code ?? '',
        lastRun: lastRunRef.current,
        challenge,
        hintsUsed: challenge ? current.hintsUsed[challengeKey(challenge.id, current.lang)] ?? 0 : 0,
      };
    },
    [topic],
  );

  // ---------------------------------------------------------------- actions
  const runCell = useCallback(
    async (cell: PracticeCellState) => {
      const language = progressRef.current.lang;
      const key = currentKey();
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      patchCell(cell.id, { status: 'running', outputs: [], check: null }, key);
      setMood('thinking');
      setBubble(null);
      updateProgress(touchStreak);
      // A challenge cell runs alone; the others share variables like the cells of a notebook.
      const notebook: Notebook = cell.challengeId
        ? practiceNotebook(language, cell.id, cell.code, challengeSession(language))
        : {
            version: 1,
            id: practiceSession(progressRef.current.topicId, language),
            metadata: { name: 'Learn practice', language },
            cells: cellsRef.current
              .filter((item) => !item.challengeId)
              .map((item) => ({
                id: item.id,
                type: item.type,
                source: item.id === cell.id ? cell.code : item.code,
                outputs: [],
                status: item.id === cell.id ? 'idle' : item.status,
              })),
          };
      let result: ExecutionResult;
      try {
        result = await api.execute(notebook, cell.id, controller.signal, cell.stdin);
      } catch (error) {
        if (controller.signal.aborted) {
          patchCell(cell.id, { status: 'stopped', outputs: [{ type: 'error', text: 'Stopped.' }] }, key);
          setMood('idle');
          return;
        }
        patchCell(cell.id, { status: 'error', outputs: [{ type: 'error', text: (error as Error).message }] }, key);
        speak((error as Error).message, 'confused');
        return;
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
      const outputs = outputsFromResult(result);
      const status: LastRun['status'] = result.status === 'success' ? 'success' : result.status === 'stopped' ? 'stopped' : 'error';
      patchCell(cell.id, { status, outputs }, key);
      let hints: ErrorHint[] = [];
      const errorText = errorTextOf(result);
      if (status === 'error') {
        hints = await api.explainError({
          language,
          cellId: cell.id,
          source: cell.code,
          stderr: errorText || result.message || '',
          diagnostics: result.diagnostics ?? [],
          otherSources: [],
        });
      }
      const previous = lastRunRef.current;
      const run: LastRun = { status, stdout: result.stdout ?? '', errorText, hints };
      lastRunRef.current = run;
      activeCellIdRef.current = cell.id;
      setActiveCellId(cell.id);
      setLastRun(run);
      const target = `cell-${cell.id}`;
      if (status === 'success') {
        if (previous?.status === 'error' || !insertedRef.current.has(cell.code) || Math.random() < 0.35) {
          speak(pick(LINES.runSuccess, progressRef.current.speech), 'happy', { target });
        } else {
          flashMood('happy');
        }
      } else if (status === 'stopped') {
        speak(
          progressRef.current.speech === 'hi'
            ? 'Program rokna pada. Kahin loop kabhi khatam to nahi ho raha?'
            : 'The program was stopped. Could a loop be running forever?',
          'worried',
          { target },
        );
      } else {
        const hint = hints[0];
        const lead = pick(LINES.runError, progressRef.current.speech);
        speak(hint ? `${lead}\n\n**${hint.title}**${hint.line ? ` (line ${hint.line})` : ''} — ${hint.detail}` : lead, 'confused', {
          target,
          actions: [
            {
              label: progressRef.current.speech === 'hi' ? 'Aur samjhao' : 'Tell me more',
              run: () => {
                setChatOpen(true);
                chatOpenRef.current = true;
                setBubble(null);
                askAlpha(progressRef.current.speech === 'hi' ? 'Error kyun aaya?' : 'Why the error?');
              },
            },
          ],
        });
      }
    },
    // askAlpha is defined below and stable enough through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentKey, flashMood, patchCell, setMood, speak, updateProgress],
  );

  const stopCell = useCallback(() => {
    const language = progressRef.current.lang;
    abortRef.current?.abort();
    for (const session of [practiceSession(progressRef.current.topicId, language), challengeSession(language), checkNotebookId(language)]) {
      void api.interruptKernel(language, session).catch(() => undefined);
    }
  }, []);

  /** Save this topic's practice as a real notebook (shown on Home, opens in the full editor). */
  const saveToNotebooks = useCallback(
    async (thenOpen = false) => {
      const key = currentKey();
      const language = progressRef.current.lang;
      const currentTopic = ALL_TOPICS.find((item) => item.id === progressRef.current.topicId) ?? topic;
      const list = cellsRef.current.filter((cell) => cell.type === 'markdown' || cell.code.trim());
      if (!list.length) return;
      setSaveState({ key, status: 'saving' });
      const notebook: Notebook = {
        version: 1,
        metadata: {
          name: `Learn: ${currentTopic.title} (${LANGUAGE_LABELS[language]})`,
          description: `Practice from the Learn segment: ${currentTopic.summary}`,
          language,
        },
        cells: list.map((cell) => ({
          id: cell.id,
          type: cell.type,
          source: cell.code,
          outputs: cell.type === 'code' ? cell.outputs : [],
          status: cell.status === 'running' ? 'idle' : cell.status,
        })),
      };
      try {
        const existing = progressRef.current.savedNotebooks[key];
        let saved: Notebook | null = null;
        if (existing) {
          saved = await api.updateNotebook(existing, { ...notebook, id: existing }).catch(() => null);
        }
        if (!saved) saved = await api.createNotebook(notebook);
        const id = saved.id ?? existing;
        if (id) updateProgress((current) => ({ ...current, savedNotebooks: { ...current.savedNotebooks, [key]: id } }));
        setSaveState({ key, status: 'saved' });
        onNotebooksChanged?.();
        if (thenOpen && id) onOpenNotebook?.(id);
      } catch (error) {
        setSaveState({ key, status: 'error', message: (error as Error).message });
      }
    },
    [currentKey, onNotebooksChanged, onOpenNotebook, topic, updateProgress],
  );

  const tryExample = useCallback(
    (section: CodeSection) => {
      const code = section.code[progressRef.current.lang];
      insertedRef.current.add(code);
      const cell = { ...freshCell(progressRef.current.lang), code, stdin: section.stdin ?? '' };
      addCell(cell);
      void runCell(cell);
    },
    [addCell, runCell],
  );

  /** "Try it" on an example of the official docs. */
  const tryDocCode = useCallback(
    (code: string) => {
      const cell = { ...freshCell(progressRef.current.lang), code: code.replace(/\s+$/, '') };
      insertedRef.current.add(cell.code);
      addCell(cell);
      void runCell(cell);
    },
    [addCell, runCell],
  );

  // Alpha goes back home when the doc pane changes (what it pointed at is gone).
  useEffect(() => {
    setDock(null);
  }, [progress.docTab]);

  const setDocTab = useCallback(
    (tab: LearnProgress['docTab']) => updateProgress((current) => (current.docTab === tab ? current : { ...current, docTab: tab })),
    [updateProgress],
  );

  const openDoc = useCallback(
    (target: DocTarget | null) => {
      setDocTarget(target);
      setDocTab('reference');
    },
    [setDocTab],
  );

  const startChallenge = useCallback(
    (section: ChallengeSection) => {
      const language = progressRef.current.lang;
      const cell = { ...freshCell(language), code: section.starter[language], stdin: section.tests[0]?.stdin ?? '', challengeId: section.id };
      addCell(cell);
      const count = section.tests.length;
      speak(
        progressRef.current.speech === 'hi'
          ? `Teri baari! Code likh, phir **Check** daba. Main ise ${count} test${count > 1 ? 's' : ''} pe chalaunga.`
          : `Your turn! Write the code, then press **Check**. I'll run it against ${count} test${count > 1 ? 's' : ''}.`,
        'happy',
      );
      window.setTimeout(() => moveTo(`cell-${cell.id}`), 120);
    },
    [addCell, moveTo, speak],
  );

  const failures = useRef<Record<string, number>>({});

  const mapActions = useCallback(
    (actions: BrainAction[] | undefined, challenge: ChallengeSection | null): BubbleAction[] | undefined =>
      actions?.map((action) => ({
        label: action.label,
        run: () => {
          if (action.kind === 'open-topic') openTopic(action.topicId);
          else if (action.kind === 'next-topic') goNext();
          else if (action.kind === 'insert-code') {
            insertedRef.current.add(action.code);
            addCell({ ...freshCell(progressRef.current.lang), code: action.code });
          } else if (action.kind === 'hint') showHint(challenge);
          else if (action.kind === 'solution') showSolution(challenge);
        },
      })),
    // showHint / showSolution are hoisted function declarations below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [addCell, goNext, openTopic],
  );

  function deliver(reply: BrainReply, challenge: ChallengeSection | null) {
    speak(reply.text, reply.mood, { actions: mapActions(reply.actions, challenge), code: reply.code });
  }

  function showHint(challenge: ChallengeSection | null) {
    const context = brainContext(challenge);
    const reply = hintReply(context);
    if (reply.usedHint && context.challenge) {
      const key = challengeKey(context.challenge.id, context.lang);
      updateProgress((current) => ({ ...current, hintsUsed: { ...current.hintsUsed, [key]: (current.hintsUsed[key] ?? 0) + 1 } }));
    }
    deliver(reply, context.challenge);
  }

  function showSolution(challenge: ChallengeSection | null) {
    const context = brainContext(challenge);
    deliver(solutionReply(context), context.challenge);
  }

  const checkCell = useCallback(
    async (cell: PracticeCellState) => {
      const challenge = findChallenge(cell.challengeId);
      if (!challenge) return;
      const language = progressRef.current.lang;
      const cellKey = currentKey();
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      patchCell(cell.id, { checking: true, check: null }, cellKey);
      setMood('thinking');
      setBubble(null);
      updateProgress(touchStreak);
      let result;
      try {
        result = await checkChallenge(challenge, language, cell.code, controller.signal);
      } catch (error) {
        if (controller.signal.aborted) {
          patchCell(cell.id, { checking: false }, cellKey);
          setMood('idle');
          return;
        }
        patchCell(cell.id, { checking: false, outputs: [{ type: 'error', text: (error as Error).message }] }, cellKey);
        speak((error as Error).message, 'confused');
        return;
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
      const crashed = result.tests.find((test) => test.error);
      patchCell(
        cell.id,
        { checking: false, check: result, ...(crashed ? { outputs: [{ type: 'error' as const, text: crashed.error ?? 'Error' }], status: 'error' as const } : {}) },
        cellKey,
      );
      const key = challengeKey(challenge.id, language);
      const sp = progressRef.current.speech;
      const owner = ALL_TOPICS.find((item) => item.sections.includes(challenge));
      if (result.passed) {
        failures.current[key] = 0;
        updateProgress((current) => ({ ...current, completed: { ...current.completed, [key]: true } }));
        const next = ALL_TOPICS[ALL_TOPICS.indexOf(owner ?? topic) + 1];
        speak(`${pick(LINES.challengePass, sp)}\n\n${owner ? say(owner.alpha.done, sp) : ''}`, 'excited', {
          target: `cell-${cell.id}`,
          actions: next ? [{ label: sp === 'hi' ? `Agla: ${next.title} →` : `Next: ${next.title} →`, run: () => openTopic(next.id) }] : undefined,
        });
      } else {
        failures.current[key] = (failures.current[key] ?? 0) + 1;
        const stuck = failures.current[key] >= 3;
        const text = [pick(LINES.challengeFail, sp), result.conceptMessage, stuck ? say(LINES.stuck, sp) : ''].filter(Boolean).join('\n\n');
        speak(text, stuck ? 'sad' : 'thinking', {
          target: `cell-${cell.id}`,
          actions: stuck ? [{ label: sp === 'hi' ? 'Hint do' : 'Give me a hint', run: () => showHint(challenge) }] : undefined,
        });
      }
    },
    // showHint is a hoisted function declaration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [openTopic, patchCell, setMood, speak, topic, updateProgress],
  );

  // ------------------------------------------------------- watching typing
  const watchTimer = useRef<number | undefined>(undefined);
  const warnedRef = useRef('');
  const praisedRef = useRef(new Set<string>());
  const onCodeChange = useCallback(
    (cell: PracticeCellState, code: string) => {
      patchCell(cell.id, { code });
      lastActivity.current = Date.now();
      if (moodRef.current === 'idle' || moodRef.current === 'sleepy' || moodRef.current === 'happy') setMood('watching');
      window.clearTimeout(watchTimer.current);
      watchTimer.current = window.setTimeout(() => {
        const current = progressRef.current;
        const currentTopic = ALL_TOPICS.find((item) => item.id === current.topicId) ?? topic;
        const problem = scanCode(code, current.lang);
        if (problem) {
          const signature = `${cell.id}:${problem.kind}:${problem.line}`;
          if (signature !== warnedRef.current) {
            warnedRef.current = signature;
            const text =
              problem.kind === 'unclosed'
                ? bracketLine(problem.open, problem.line, current.speech)
                : problem.kind === 'extra-closer'
                  ? extraCloserLine(problem.close, problem.line, current.speech)
                  : stringLine(problem.line, current.speech);
            speak(text, 'worried', { target: `cell-${cell.id}` });
            return;
          }
        } else {
          warnedRef.current = '';
        }
        const praiseKey = `${currentTopic.id}:${current.lang}`;
        if (!problem && !praisedRef.current.has(praiseKey) && !insertedRef.current.has(code) && usesConcept(currentTopic, current.lang, code)) {
          praisedRef.current.add(praiseKey);
          speak(
            current.speech === 'hi' ? 'Wah! Is page wali cheez khud likh di. 😎' : "Nice! You're writing what this page teaches. 😎",
            'proud',
            { target: `cell-${cell.id}` },
          );
          return;
        }
        if (moodRef.current === 'watching') setMood('idle');
      }, 2600);
    },
    [patchCell, setMood, speak, topic],
  );

  // ------------------------------------------------------------------ chat
  async function askAlpha(question: string) {
    const text = question.trim();
    if (!text) return;
    pushChat({ role: 'user', text });
    setChatInput('');
    const context = brainContext();
    const reply = answer(text, context);
    if (reply.usedHint && context.challenge) {
      const key = challengeKey(context.challenge.id, context.lang);
      updateProgress((current) => ({ ...current, hintsUsed: { ...current.hintsUsed, [key]: (current.hintsUsed[key] ?? 0) + 1 } }));
    }
    // With the user's own key and "AI answers" on, the AI answers first (hints and solutions stay offline).
    const aiFirst = Boolean(askAi) && progressRef.current.aiFirst && !reply.offlineOnly;
    if (!reply.confident || aiFirst) {
      setAiBusy(true);
      setMood('thinking');
      const docs = await lookUpDocs(text, context.lang, context.speech);
      if (askAi) {
        const offline = reply.confident ? reply.text : undefined;
        const aiText = await askAi({ lang: context.lang, question: text, context: aiContext(context, docs?.note, offline), speech: context.speech }).catch(() => null);
        if (aiText) {
          setAiBusy(false);
          pushChat({ role: 'alpha', text: aiText, ai: true, actions: docs?.actions });
          flashMood('talking', 3000);
          return;
        }
      }
      setAiBusy(false);
      if (docs && !reply.confident) {
        pushChat({ role: 'alpha', text: docs.text, actions: [...docs.actions, ...askAiActions(text)] });
        flashMood('happy', 3000);
        return;
      }
    }
    pushChat({
      role: 'alpha',
      text: reply.text,
      code: reply.code,
      actions: [...(mapActions(reply.actions, context.challenge) ?? []), ...(reply.offlineOnly ? [] : askAiActions(text))],
    });
    flashMood(reply.mood, 3000);
  }

  /** "Ask my AI" under an offline answer, when an AI is connected but "AI answers" is off. */
  function askAiActions(question: string): BubbleAction[] {
    const talk = progressRef.current.speech;
    if (askAi && !progressRef.current.aiFirst) {
      return [{ label: talk === 'hi' ? 'Apne AI se poocho' : 'Ask my AI', run: () => void askAiDirect(question) }];
    }
    return [];
  }

  async function askAiDirect(question: string) {
    if (!askAi) return;
    const context = brainContext();
    setAiBusy(true);
    setMood('thinking');
    const docs = await lookUpDocs(question, context.lang, context.speech);
    const aiText = await askAi({ lang: context.lang, question, context: aiContext(context, docs?.note), speech: context.speech }).catch(() => null);
    setAiBusy(false);
    if (aiText) {
      pushChat({ role: 'alpha', text: aiText, ai: true, actions: docs?.actions });
      flashMood('talking', 3000);
    } else {
      pushChat({ role: 'alpha', text: context.speech === 'hi' ? 'AI se jawab nahi aaya. Key ya internet check kar.' : 'Your AI did not answer. Check the key or the internet.' });
      flashMood('worried', 3000);
    }
  }

  /** Looks the question up in the official docs (offline pack, or the JDK for Java). */
  async function lookUpDocs(question: string, language: Lang, talk: Speech): Promise<{ text: string; actions: BubbleAction[]; note: string } | null> {
    const query = docsQuery(question);
    if (!query) return null;
    const words = query.toLowerCase().split(/\s+/).filter((word) => word.length >= 3);
    const openLabel = talk === 'hi' ? 'Docs mein kholo' : 'Open in docs';
    try {
      if (language === 'java') {
        const result = await api.javaDocs(query);
        const item = result.items[0];
        if (!item) return null;
        const summary = plainText(item.html, 280);
        return {
          text: `${talk === 'hi' ? 'Tere JDK ke Javadoc mein mila' : 'From the Javadoc in your JDK'}:\n\n\`${item.signature}\`\n\n${summary}`,
          actions: [{ label: openLabel, run: () => openDoc({ lang: 'java', path: query }) }],
          note: `${item.signature}: ${summary}`,
        };
      }
      const hits = await api.docsSearch(language, query, 4);
      // Only answer when a hit really mentions the question's words; otherwise the lesson brain's reply is better.
      const relevant = hits.filter((hit) => mentionsAny(hit.title, words) || mentionsAny(hit.snippet, words));
      if (!relevant.length) return null;
      const [top, ...rest] = relevant;
      const page = await api.docsPage(language, top.path).catch(() => null);
      const summary = (page && summaryFromPage(page.html, top.anchor || undefined)) || top.snippet;
      const source = top.url.includes('cppreference') ? 'cppreference' : 'docs.python.org';
      const intro = talk === 'hi' ? `Official docs (${source}) mein ye mila` : `Here's what the official docs (${source}) say`;
      return {
        text: `${intro}:\n\n**${top.title}**: ${summary}`,
        actions: [top, ...rest.slice(0, 1)].map((hit, index) => ({
          label: index === 0 ? openLabel : hit.title.length > 34 ? `${hit.title.slice(0, 32)}…` : hit.title,
          run: () => openDoc({ lang: language, path: hit.path, anchor: hit.anchor || undefined }),
        })),
        note: `${top.title}: ${summary}`,
      };
    } catch {
      return null;
    }
  }

  function aiContext(context: BrainContext, docsNote?: string, offlineAnswer?: string): string {
    const language = LANGUAGE_LABELS[context.lang];
    return [
      docsNote ? `From the official ${language} docs (use it if relevant): ${docsNote.slice(0, 600)}` : '',
      offlineAnswer ? `CodeBook's own short answer (build on it, do not contradict the lesson): ${offlineAnswer.slice(0, 500)}` : '',
      `You are Alpha, a friendly and encouraging coding buddy inside CodeBook, teaching a beginner ${language}.`,
      context.speech === 'hi'
        ? 'Reply in Hinglish: casual Hindi written in Latin letters, mixed with English technical words.'
        : 'Reply in simple English.',
      `Keep it short (under 120 words). If you show code, keep it small, in ${language}, in a fenced code block.`,
      'Do not give the full solution to the current challenge unless the learner asks for the solution.',
      `Current topic: ${context.topic.title} — ${context.topic.summary}`,
      context.challenge ? `Current challenge: ${context.challenge.prompt}` : '',
      `The learner's code:\n\`\`\`\n${context.code.slice(0, 3000)}\n\`\`\``,
      context.lastRun ? `Last run: ${context.lastRun.status}. ${context.lastRun.errorText.slice(0, 800)}` : 'Not run yet.',
      `What the code does (auto summary): ${describeCode(context.code, context.lang, 'en').join(' ')}`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  const openChat = () => {
    setChatOpen((open) => !open);
    setBubble(null);
    setDock(null);
    if (!messages.length) {
      pushChat({
        role: 'alpha',
        text:
          speech === 'hi'
            ? 'Pooch kuch bhi! Jaise *"loop kya hai?"*, *"error kyun aaya?"*, *"mera code samjhao"* ya *"hint do"*.'
            : 'Ask me anything! Try *"what is a loop?"*, *"why the error?"*, *"explain my code"* or *"give me a hint"*.',
      });
    }
  };

  // ------------------------------------------------------------------ render
  const isDone = (item: Topic) => {
    const challenge = topicChallenge(item);
    return Boolean(challenge && progress.completed[challengeKey(challenge.id, lang)]);
  };
  const completedCount = ALL_TOPICS.filter(isDone).length;

  const setLang = (next: Lang) => {
    if (next === lang) return;
    abortRef.current?.abort();
    setLastRun(null);
    setActiveCellId(null);
    setDocTarget(null);
    updateProgress((current) => ({ ...current, lang: next }));
    speak(
      speech === 'hi' ? `${LANGUAGE_LABELS[next]} pe aa gaye. Concepts wahi, bas words naye!` : `Switched to ${LANGUAGE_LABELS[next]}. Same ideas, new words!`,
      'happy',
    );
  };

  const chips = suggestedQuestions({ speech, topic, challenge: brainContext().challenge, lastRun });

  return (
    <div ref={rootRef} className="learn-root">
      <header className="learn-header">
        <button type="button" className="learn-btn" onClick={onHome}>
          <Home className="h-3.5 w-3.5" />
          Home
        </button>
        <h1 className="inline-flex items-center gap-2 text-sm font-bold">
          <Sparkles className="h-4 w-4 text-indigo-300" />
          Learn
        </h1>
        <div className="learn-segment" role="tablist" aria-label="Language">
          {LANGS.map((item) => (
            <button key={item} type="button" role="tab" aria-selected={item === lang} className={item === lang ? 'active' : ''} onClick={() => setLang(item)}>
              {LANGUAGE_LABELS[item]}
            </button>
          ))}
        </div>
        <div className="learn-segment" aria-label="Alpha's language">
          {(['en', 'hi'] as Speech[]).map((item) => (
            <button
              key={item}
              type="button"
              className={item === speech ? 'active' : ''}
              onClick={() => updateProgress((current) => ({ ...current, speech: item }))}
            >
              {item === 'en' ? 'English' : 'Hinglish'}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3 text-xs text-[var(--text-secondary)]">
          {progress.streak > 0 ? (
            <span className="inline-flex items-center gap-1 text-amber-300" title="Days in a row with practice">
              <Flame className="h-3.5 w-3.5" />
              {progress.streak} day{progress.streak > 1 ? 's' : ''}
            </span>
          ) : null}
          <span>
            {completedCount}/{ALL_TOPICS.length} done in {LANGUAGE_LABELS[lang]}
          </span>
          <button
            type="button"
            className="learn-btn"
            onClick={() => {
              updateProgress((current) => ({ ...current, alphaOn: !current.alphaOn }));
              setBubble(null);
              setChatOpen(false);
            }}
            title={progress.alphaOn ? 'Hide Alpha' : 'Show Alpha'}
          >
            {progress.alphaOn ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            Alpha
          </button>
        </div>
      </header>

      <div className="learn-body">
        <nav className="learn-sidebar" aria-label="Topics">
          <p className="mb-2 flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            <span>Your path</span>
            <span className="normal-case tracking-normal">
              {completedCount}/{ALL_TOPICS.length}
            </span>
          </p>
          <div className="mx-2 mb-2 h-1.5 overflow-hidden rounded-full bg-white/5">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(completedCount / ALL_TOPICS.length) * 100}%` }} />
          </div>
          {MODULES.map((group) => {
            const doneInModule = group.topics.filter(isDone).length;
            return (
              <section key={group.name} className="learn-module" aria-label={group.name}>
                <h3 className="learn-module-head">
                  <span className="truncate">{group.name}</span>
                  <span className={doneInModule === group.topics.length ? 'text-emerald-400' : ''}>
                    {doneInModule}/{group.topics.length}
                  </span>
                </h3>
                {group.topics.map((item) => (
                  <button key={item.id} type="button" title={item.title} className={`learn-topic ${item.id === topic.id ? 'active' : ''}`} onClick={() => openTopic(item.id)}>
                    {isDone(item) ? <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-400" /> : <Circle className="h-4 w-4 flex-shrink-0 opacity-40" />}
                    <span className="truncate">
                      {ALL_TOPICS.indexOf(item) + 1}. {item.title}
                    </span>
                  </button>
                ))}
              </section>
            );
          })}
        </nav>

        <main ref={docRef} className={`learn-doc ${progress.docTab === 'reference' ? 'is-reference' : ''}`}>
          <div className="learn-doc-tabs">
            <div className="learn-segment" role="tablist" aria-label="What to read">
              <button type="button" role="tab" aria-selected={progress.docTab === 'lessons'} className={progress.docTab === 'lessons' ? 'active' : ''} onClick={() => setDocTab('lessons')}>
                Lesson
              </button>
              <button type="button" role="tab" aria-selected={progress.docTab === 'reference'} className={progress.docTab === 'reference' ? 'active' : ''} onClick={() => setDocTab('reference')}>
                Official docs
              </button>
            </div>
          </div>
          {progress.docTab === 'reference' ? (
            <ReferenceView lang={lang} target={docTarget} onNavigate={setDocTarget} onTry={tryDocCode} />
          ) : (
          <DocView
            topic={topic}
            lang={lang}
            previous={ALL_TOPICS[topicIndex - 1]}
            next={ALL_TOPICS[topicIndex + 1]}
            completed={(id) => Boolean(progress.completed[challengeKey(id, lang)])}
            hintsUsed={(id) => progress.hintsUsed[challengeKey(id, lang)] ?? 0}
            onTry={tryExample}
            onStartChallenge={startChallenge}
            onHint={(section) => showHint(section)}
            onSolution={(section) => showSolution(section)}
            onOpenTopic={openTopic}
            onOpenDoc={openDoc}
          />
          )}
        </main>

        <section className="learn-practice" aria-label="Practice notebook">
          <div className="learn-practice-head">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold">
                Practice notebook · <span className="text-indigo-300">{topic.title}</span> · {LANGUAGE_LABELS[lang]}
              </div>
              <div className="truncate text-[11px] text-[var(--text-secondary)]">
                {saveState?.key === notebookKey && saveState.status === 'saving'
                  ? 'Saving…'
                  : saveState?.key === notebookKey && saveState.status === 'error'
                    ? `Could not save: ${saveState.message}`
                    : progress.savedNotebooks[notebookKey]
                      ? saveState?.key === notebookKey
                        ? 'Saved to Notebooks'
                        : 'In Notebooks · Save again to update'
                      : 'Cells share variables · kept on this computer'}
              </div>
            </div>
            <div className="flex flex-shrink-0 items-center gap-1.5">
              <button type="button" className="learn-btn" onClick={() => addCell(freshCell(lang))} title="Add a code cell">
                <Plus className="h-3.5 w-3.5" />
                Code
              </button>
              <button type="button" className="learn-btn" onClick={() => addCell(freshNote())} title="Add a note (Markdown)">
                <FileText className="h-3.5 w-3.5" />
                Note
              </button>
              <button
                type="button"
                className="learn-btn"
                onClick={() => void saveToNotebooks(false)}
                disabled={saveState?.key === notebookKey && saveState.status === 'saving'}
                title="Save as a notebook in your workspace"
              >
                <Save className="h-3.5 w-3.5" />
                Save
              </button>
              {onOpenNotebook ? (
                <button type="button" className="learn-btn" onClick={() => void saveToNotebooks(true)} title="Save and open in the full notebook editor">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open
                </button>
              ) : null}
            </div>
          </div>
          <div className="learn-practice-cells">
            {cells.map((cell, index) => {
              const frame = {
                index: index + 1,
                onMoveUp: index > 0 ? () => moveCell(cell.id, -1) : undefined,
                onMoveDown: index < cells.length - 1 ? () => moveCell(cell.id, 1) : undefined,
                onDelete: cells.length > 1 ? () => removeCell(cell.id) : undefined,
              };
              if (cell.type === 'markdown') {
                return (
                  <NoteCell
                    key={cell.id}
                    {...frame}
                    cell={cell}
                    theme={theme}
                    active={cell.id === activeCell?.id}
                    onFocus={() => setActiveCellId(cell.id)}
                    onChange={(text) => patchCell(cell.id, { code: text })}
                    onEditing={(editing) => patchCell(cell.id, { editing })}
                  />
                );
              }
              const challenge = findChallenge(cell.challengeId);
              return (
                <PracticeCell
                  key={cell.id}
                  {...frame}
                  cell={cell}
                  lang={lang}
                  theme={theme}
                  active={cell.id === activeCell?.id}
                  challengeTitle={challenge?.title}
                  onFocus={() => setActiveCellId(cell.id)}
                  onChange={(code) => onCodeChange(cell, code)}
                  onStdinChange={(value) => patchCell(cell.id, { stdin: value })}
                  onRun={() => void runCell(cellsRef.current.find((item) => item.id === cell.id) ?? cell)}
                  onStop={stopCell}
                  onCheck={challenge ? () => void checkCell(cellsRef.current.find((item) => item.id === cell.id) ?? cell) : undefined}
                />
              );
            })}
            <div className="flex justify-center gap-2 py-1">
              <button type="button" className="learn-btn" onClick={() => addCell(freshCell(lang))}>
                <Plus className="h-3.5 w-3.5" />
                Code cell
              </button>
              <button type="button" className="learn-btn" onClick={() => addCell(freshNote())}>
                <FileText className="h-3.5 w-3.5" />
                Note
              </button>
            </div>
          </div>
        </section>
      </div>

      {progress.alphaOn && chatOpen ? (
        <div className="learn-chat" role="dialog" aria-label="Chat with Alpha">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2">
            <div>
              <strong className="text-sm">Alpha</strong>
              <span className="ml-2 text-[11px] text-[var(--text-secondary)]">
                {askAi && progress.aiFirst ? aiLabel ?? 'Your AI key' : 'Lessons + official docs · no key needed'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {askAi ? (
                <button
                  type="button"
                  className={`learn-chip-toggle ${progress.aiFirst ? 'active' : ''}`}
                  aria-pressed={progress.aiFirst}
                  onClick={() => updateProgress((current) => ({ ...current, aiFirst: !current.aiFirst }))}
                  title={progress.aiFirst ? 'Alpha asks your AI first. Click to answer offline only.' : 'Alpha answers offline. Click to let your AI answer.'}
                >
                  <Sparkles className="h-3 w-3" />
                  AI {progress.aiFirst ? 'on' : 'off'}
                </button>
              ) : onSetupAi ? (
                <button type="button" className="learn-chip-toggle" onClick={onSetupAi} title="Add your own free AI key (Groq or Gemini), and Alpha can answer anything">
                  <Sparkles className="h-3 w-3" />
                  {speech === 'hi' ? 'Apna AI jodo' : 'Use my AI key'}
                </button>
              ) : null}
              <button type="button" className="icon-plain" aria-label="Close chat" onClick={() => setChatOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="learn-chat-messages">
            {messages.map((message) => (
              <div key={message.id} className={`learn-msg ${message.role === 'user' ? 'learn-msg-user' : 'learn-msg-alpha'}`}>
                <div className="learn-prose text-[13px]">
                  <ReactMarkdown>{message.text}</ReactMarkdown>
                </div>
                {message.code && !message.text.includes(message.code) ? <pre className="learn-code mt-2 max-h-48">{message.code}</pre> : null}
                {message.actions?.length ? (
                  <div className="alpha-bubble-actions">
                    {message.actions.map((action) => (
                      <button key={action.label} type="button" onClick={action.run}>
                        {action.label}
                      </button>
                    ))}
                  </div>
                ) : null}
                {message.ai ? <div className="mt-1 text-[10px] text-[var(--text-secondary)]">AI answer</div> : null}
              </div>
            ))}
            {aiBusy ? (
              <div className="learn-msg learn-msg-alpha inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {say(LINES.aiThinking, speech)}
              </div>
            ) : null}
            <div ref={chatEndRef} />
          </div>
          <div className="flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] px-3 pt-2">
            {chips.map((chip) => (
              <button key={chip} type="button" className="rounded-full bg-[var(--accent-bg)] px-2.5 py-1 text-[11px] hover:bg-[var(--accent-bg-hover)]" onClick={() => void askAlpha(chip)}>
                {chip}
              </button>
            ))}
          </div>
          <form
            className="flex items-center gap-2 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              void askAlpha(chatInput);
            }}
          >
            <input
              value={chatInput}
              onChange={(event) => setChatInput(event.target.value)}
              placeholder={speech === 'hi' ? 'Alpha se poocho…' : 'Ask Alpha…'}
              className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-base)] px-3 py-2 text-sm outline-none focus:border-indigo-500/60"
              autoFocus
            />
            <button type="submit" className="learn-btn learn-btn-primary" disabled={!chatInput.trim() || aiBusy} aria-label="Send">
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      ) : null}

      {progress.alphaOn ? (
        <div className="alpha-dock" style={{ left: position.left, top: position.top }}>
          <Alpha
            mood={mood}
            look={look}
            size={ALPHA_SIZE}
            bubble={chatOpen ? null : bubble}
            bubbleSide={position.left > (rootRef.current?.clientWidth ?? 0) / 2 ? 'left' : 'right'}
            onCloseBubble={() => {
              setBubble(null);
              setDock(null);
            }}
            onClick={openChat}
          />
        </div>
      ) : null}
    </div>
  );
}
