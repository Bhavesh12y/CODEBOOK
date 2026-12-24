import { describe, expect, it } from 'vitest';

import { codeFromPrompt } from '../src/components/learn/ReferenceView';
import { ALL_TOPICS } from '../src/learn/content/basics';
import { docTargetFromUrl, docsQuery, mentionsAny, plainText } from '../src/learn/docLinks';

describe('docTargetFromUrl', () => {
  it('maps cppreference links to pages of the pack', () => {
    expect(docTargetFromUrl('https://en.cppreference.com/w/cpp/io/cout')).toEqual({ lang: 'cpp', path: 'cpp/io/cout', anchor: undefined });
    expect(docTargetFromUrl('https://en.cppreference.com/w/c/io/fprintf.html#Example')).toEqual({ lang: 'c', path: 'c/io/fprintf', anchor: 'Example' });
    expect(docTargetFromUrl('https://en.cppreference.com/w/Main_Page')).toBeNull();
  });

  it('maps docs.python.org links, with or without a version', () => {
    expect(docTargetFromUrl('https://docs.python.org/3/tutorial/controlflow.html#for-statements')).toEqual({
      lang: 'python',
      path: 'tutorial/controlflow',
      anchor: 'for-statements',
    });
    expect(docTargetFromUrl('https://docs.python.org/3.13/library/functions.html')?.path).toBe('library/functions');
    expect(docTargetFromUrl('https://docs.python.org/3/')).toBeNull();
  });

  it('turns Javadoc pages into a JDK lookup and leaves the Java tutorial online', () => {
    expect(docTargetFromUrl('https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Scanner.html')).toEqual({ lang: 'java', path: 'Scanner' });
    expect(docTargetFromUrl('https://docs.oracle.com/javase/tutorial/java/nutsandbolts/for.html')).toBeNull();
    expect(docTargetFromUrl('not a url')).toBeNull();
  });

  it('opens every cppreference / python lesson link in the app', () => {
    for (const topic of ALL_TOPICS) {
      for (const [lang, links] of Object.entries(topic.links)) {
        for (const link of links ?? []) {
          if (/cppreference|docs\.python/.test(link.url)) expect(docTargetFromUrl(link.url)?.lang, `${topic.id} ${lang} ${link.url}`).toBeTruthy();
        }
      }
    }
  });
});

describe('docsQuery', () => {
  it('keeps the words worth looking up', () => {
    expect(docsQuery('printf kya hota hai?')).toBe('printf');
    expect(docsQuery('What is std::vector used for')).toBe('std::vector used for');
    expect(docsQuery('how do I use Scanner')).toBe('Scanner');
    expect(docsQuery('kya hai?')).toBe('');
  });
});

describe('mentionsAny', () => {
  it('matches whole words only', () => {
    expect(mentionsAny('Built-in function len(s) returns', ['len'])).toBe(true);
    expect(mentionsAny('the length of', ['len'])).toBe(false);
    expect(mentionsAny('x = a+b', ['a+b'])).toBe(true); // regex characters are escaped
    expect(mentionsAny('aab', ['a+b'])).toBe(false);
    expect(mentionsAny('x', [])).toBe(false);
  });
});

describe('plainText', () => {
  it('strips tags and entities and cuts at a sentence', () => {
    expect(plainText('<p>Returns <code>x &lt; y</code>.</p>')).toBe('Returns x < y .');
    const long = `<p>${'One two three four five. '.repeat(30)}</p>`;
    const short = plainText(long, 100);
    expect(short.length).toBeLessThanOrEqual(100);
    expect(short.endsWith('.')).toBe(true);
  });
});

describe('codeFromPrompt', () => {
  it('keeps only the typed lines of a >>> session', () => {
    expect(codeFromPrompt('>>> x = 1\n>>> for i in range(2):\n...     print(i)\n...\n0\n1')).toBe('x = 1\nfor i in range(2):\n    print(i)\n');
    expect(codeFromPrompt('print(1)')).toBe('print(1)');
  });
});
