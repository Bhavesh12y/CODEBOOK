import { describe, expect, it } from 'vitest';
import { describeToolchain, normalizeLanguage, promptFromSource, sourceReadsStdin, stripCommentsAndStrings } from '../src/utils/language';

describe('sourceReadsStdin', () => {
  it('detects real stdin reads per language', () => {
    expect(sourceReadsStdin('int x; cin >> x;', 'cpp')).toBe(true);
    expect(sourceReadsStdin('std::getline(std::cin, line);', 'cpp')).toBe(true);
    expect(sourceReadsStdin('scanf("%d", &x);', 'c')).toBe(true);
    expect(sourceReadsStdin('Scanner s = new Scanner(System.in);', 'java')).toBe(true);
    expect(sourceReadsStdin('name = input("Name? ")', 'python')).toBe(true);
  });

  it('ignores comments, strings and look-alike identifiers', () => {
    expect(sourceReadsStdin('// cin >> x;\ncout << 1;', 'cpp')).toBe(false);
    expect(sourceReadsStdin('/* scanf("%d") */ printf("hi");', 'c')).toBe(false);
    expect(sourceReadsStdin('cout << "cin >> x";', 'cpp')).toBe(false);
    expect(sourceReadsStdin('# input()\nprint("input()")', 'python')).toBe(false);
    expect(sourceReadsStdin('int cinema = 1;', 'cpp')).toBe(false);
  });
});

describe('helpers', () => {
  it('normalizes languages', () => {
    expect(normalizeLanguage(undefined)).toBe('cpp');
    expect(normalizeLanguage('python')).toBe('python');
    expect(normalizeLanguage('nonsense')).toBe('cpp');
  });

  it('extracts an input prompt', () => {
    expect(promptFromSource('x = input("Your age: ")', 'python')).toContain('Your age');
  });

  it('strips comments without touching code', () => {
    const code = stripCommentsAndStrings('int a = 1; // note\n/* block */ int b;', 'cpp');
    expect(code).toContain('int a = 1;');
    expect(code).not.toContain('note');
    expect(code).not.toContain('block');
  });
});

describe('describeToolchain', () => {
  it('does not repeat the tool name when the version already has it', () => {
    expect(describeToolchain('Python', 'Python 3.12.5')).toBe('Python 3.12.5');
    expect(describeToolchain('JDK', 'javac 23')).toBe('JDK javac 23');
    expect(describeToolchain('GCC', 'g++ (MinGW.org GCC-6.3.0-1) 6.3.0')).toBe('g++ (MinGW.org GCC-6.3.0-1) 6.3.0');
    expect(describeToolchain('Clang', '')).toBe('Clang');
    expect(describeToolchain('Clang', null)).toBe('Clang');
  });
});
