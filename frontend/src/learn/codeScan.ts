import type { Lang, Topic } from './types';

export type CodeProblem =
  | { kind: 'unclosed'; open: string; line: number }
  | { kind: 'extra-closer'; close: string; line: number }
  | { kind: 'unterminated-string'; line: number };

const PAIRS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

/**
 * Cheap live check while the learner types: unbalanced brackets and unclosed
 * quotes, skipping comments and string contents.  No false alarms for code that
 * merely isn't finished yet — callers only run it after a typing pause.
 */
export function scanCode(code: string, lang: Lang): CodeProblem | null {
  const stack: Array<{ ch: string; line: number }> = [];
  let line = 1;
  let i = 0;
  const n = code.length;
  const python = lang === 'python';
  while (i < n) {
    const ch = code[i];
    const next = code[i + 1] ?? '';
    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }
    // comments
    if (python ? ch === '#' : ch === '/' && next === '/') {
      while (i < n && code[i] !== '\n') i += 1;
      continue;
    }
    if (!python && ch === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2);
      if (end === -1) return null; // unfinished comment: let the compiler say it
      line += (code.slice(i, end).match(/\n/g) ?? []).length;
      i = end + 2;
      continue;
    }
    // strings
    if (ch === '"' || ch === "'") {
      if (python && code.startsWith(ch.repeat(3), i)) {
        const end = code.indexOf(ch.repeat(3), i + 3);
        if (end === -1) return { kind: 'unterminated-string', line };
        line += (code.slice(i, end).match(/\n/g) ?? []).length;
        i = end + 3;
        continue;
      }
      // C++14 digit separators: 1'000'000
      if (ch === "'" && !python && /[0-9A-Fa-f]/.test(code[i - 1] ?? '') && /[0-9A-Fa-f]/.test(next)) {
        i += 1;
        continue;
      }
      let j = i + 1;
      while (j < n && code[j] !== ch && code[j] !== '\n') j += code[j] === '\\' ? 2 : 1;
      if (j >= n || code[j] === '\n') {
        if (ch === '"') return { kind: 'unterminated-string', line };
        i = j;
        continue;
      }
      i = j + 1;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') {
      stack.push({ ch, line });
    } else if (ch === ')' || ch === ']' || ch === '}') {
      const top = stack.pop();
      if (!top) return { kind: 'extra-closer', close: ch, line };
      if (top.ch !== PAIRS[ch]) return { kind: 'unclosed', open: top.ch, line: top.line };
    }
    i += 1;
  }
  const open = stack.pop();
  return open ? { kind: 'unclosed', open: open.ch, line: open.line } : null;
}

/** Code without its comments (strings kept, so `"# x"` or `"http://"` survive). Line breaks stay. */
export function stripComments(code: string, lang: Lang): string {
  const python = lang === 'python';
  let out = '';
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    const next = code[i + 1] ?? '';
    if (python ? ch === '#' : ch === '/' && next === '/') {
      while (i < n && code[i] !== '\n') i += 1;
      continue;
    }
    if (!python && ch === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      out += code.slice(i, stop).replace(/[^\n]/g, '');
      i = stop;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (python && code.startsWith(ch.repeat(3), i)) {
        const end = code.indexOf(ch.repeat(3), i + 3);
        const stop = end === -1 ? n : end + 3;
        out += code.slice(i, stop);
        i = stop;
        continue;
      }
      if (ch === "'" && !python && /[0-9A-Fa-f]/.test(code[i - 1] ?? '') && /[0-9A-Fa-f]/.test(next)) {
        out += ch;
        i += 1;
        continue;
      }
      let j = i + 1;
      while (j < n && code[j] !== ch && code[j] !== '\n') j += code[j] === '\\' ? 2 : 1;
      const stop = Math.min(n, j < n && code[j] === ch ? j + 1 : j);
      out += code.slice(i, stop);
      i = stop;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/** Did the learner use this topic's idea (e.g. a loop on the loops page)? */
export function usesConcept(topic: Topic, lang: Lang, code: string): boolean {
  const pattern = topic.concept?.[lang];
  if (!pattern) return false;
  try {
    return new RegExp(pattern, 'm').test(stripComments(code, lang));
  } catch {
    return false;
  }
}

/** Plain-words summary of what a piece of code does (offline "explain my code"). */
export function describeCode(code: string, lang: Lang, speech: 'en' | 'hi'): string[] {
  const src = stripComments(code, lang);
  const hi = speech === 'hi';
  const facts: string[] = [];
  const count = (re: RegExp) => (src.match(re) ?? []).length;

  const prints =
    lang === 'c'
      ? count(/\b(printf|puts|putchar)\s*\(/g)
      : lang === 'cpp'
        ? count(/\bcout\s*<</g) + count(/\bprintf\s*\(/g)
        : lang === 'java'
          ? count(/System\.out\.print/g)
          : count(/\bprint\s*\(/g);
  const reads =
    lang === 'c'
      ? count(/\bscanf\s*\(/g)
      : lang === 'cpp'
        ? count(/\bcin\s*>>/g) + count(/\bgetline\s*\(/g)
        : lang === 'java'
          ? count(/\.next(Int|Line|Double|Long)?\s*\(/g)
          : count(/\binput\s*\(/g);

  const functions: string[] = [];
  const fnRe =
    lang === 'python'
      ? /\bdef\s+([A-Za-z_]\w*)\s*\(/g
      : /\b(?:int|void|double|float|char|bool|boolean|long|String|string|auto)\s+([A-Za-z_]\w*)\s*\([^;{)]*\)\s*\{/g;
  for (const match of src.matchAll(fnRe)) if (match[1] !== 'main') functions.push(match[1]);
  if (functions.length) {
    facts.push(
      hi
        ? `Isme ${functions.length} function ${functions.length > 1 ? 'hain' : 'hai'}: ${functions.map((f) => `\`${f}\``).join(', ')}.`
        : `It defines ${functions.length} function${functions.length > 1 ? 's' : ''}: ${functions.map((f) => `\`${f}\``).join(', ')}.`,
    );
  }

  const vars: string[] = [];
  const varRe =
    lang === 'python'
      ? /^\s*([A-Za-z_]\w*)\s*=(?!=)/gm
      : /\b(?:int|double|float|char|bool|boolean|long|String|string|auto)\s+([A-Za-z_]\w*)\s*(?:=|;|\[)/g;
  for (const match of src.matchAll(varRe)) if (!vars.includes(match[1]) && !functions.includes(match[1])) vars.push(match[1]);
  if (vars.length) {
    const shown = vars.slice(0, 6).map((v) => `\`${v}\``).join(', ');
    facts.push(hi ? `Variables: ${shown}${vars.length > 6 ? '…' : ''}.` : `Variables: ${shown}${vars.length > 6 ? '…' : ''}.`);
  }

  if (reads) facts.push(hi ? `Ye ${reads} jagah input padhta hai.` : `It reads input in ${reads} place${reads > 1 ? 's' : ''}.`);

  const forRange =
    lang === 'python'
      ? /for\s+(\w+)\s+in\s+range\(\s*([^,)]+)(?:\s*,\s*([^,)]+))?/.exec(src)
      : /for\s*\(\s*(?:int\s+)?(\w+)\s*=\s*([^;]+);\s*\w+\s*(<=|<)\s*([^;]+);/.exec(src);
  const loops = count(/\bfor\b/g) + count(/\bwhile\b/g);
  if (forRange) {
    let variable: string;
    let from: string;
    let to: string;
    if (lang === 'python') {
      variable = forRange[1];
      from = forRange[3] ? forRange[2].trim() : '0';
      to = `${(forRange[3] ?? forRange[2]).trim()} - 1`;
    } else {
      variable = forRange[1];
      from = forRange[2].trim();
      to = forRange[3] === '<=' ? forRange[4].trim() : `${forRange[4].trim()} - 1`;
    }
    facts.push(
      hi
        ? `Ek loop \`${variable}\` ko ${from} se ${to} tak chalata hai.`
        : `A loop runs \`${variable}\` from ${from} to ${to}.`,
    );
    if (loops > 1) facts.push(hi ? `Kul ${loops} loops hain.` : `There are ${loops} loops in total.`);
  } else if (loops) {
    facts.push(hi ? `Isme ${loops} loop ${loops > 1 ? 'hain' : 'hai'}.` : `It has ${loops} loop${loops > 1 ? 's' : ''}.`);
  }

  const ifs = count(/\bif\b/g);
  if (ifs) facts.push(hi ? `${ifs} \`if\` condition${ifs > 1 ? 's' : ''} se decision leta hai.` : `It makes ${ifs} decision${ifs > 1 ? 's' : ''} with \`if\`.`);
  if (prints) facts.push(hi ? `Aur ${prints} jagah output print karta hai.` : `It prints output in ${prints} place${prints > 1 ? 's' : ''}.`);

  if (!facts.length) {
    facts.push(hi ? 'Abhi isme koi chalne wala code nahi dikh raha — kuch likh ke dekh!' : "I don't see any runnable code yet — write something and run it!");
  }
  return facts;
}
