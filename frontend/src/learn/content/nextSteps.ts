import type { Topic } from '../types';
import { CPPREF, ORACLE, PYDOCS, cLike, r } from './shared';

const MODULE = 'Next steps';

export const NEXT_STEPS: Topic[] = [
  // ---------------------------------------------------------------- operators
  {
    id: 'operators',
    module: MODULE,
    title: 'Operators & maths',
    summary: 'Do maths, compare values and combine conditions.',
    minutes: 7,
    keywords: ['operator', 'operators', 'modulo', 'remainder', 'mod', 'division', 'integer division', 'plus equals', 'increment', 'and', 'or', 'not', 'precedence', 'maths', 'math', 'power'],
    concept: cLike(r`\w\s*%\s*\w|[+\-*/]=|&&|\|\|`, r`\w\s*%\s*\w|//|[+\-*/]=|\b(and|or|not)\b`),
    alpha: {
      intro: {
        en: 'Maths time! The star of this page is `%`, the remainder. It is far more useful than it looks.',
        hi: 'Maths time! Is page ka hero hai `%`, yaani remainder. Jitna dikhta hai usse kahin zyada kaam ka hai.',
      },
      done: { en: 'Operators mastered! You can do maths like a pro now.', hi: 'Operators aa gaye! Ab tu pro ki tarah maths kar sakta hai.' },
    },
    sections: [
      {
        kind: 'text',
        body: 'Operators are the symbols that work on values: `+ - * /` do maths, `%` gives the **remainder** of a division, `== != < > <= >=` compare, and **and / or / not** combine conditions. `x += 5` is short for `x = x + 5`.',
        byLang: {
          c: 'With two whole numbers, `/` throws the decimal part away: `7 / 2` is `3`. Write `7.0 / 2` to get `3.5`.',
          cpp: 'With two whole numbers, `/` throws the decimal part away: `7 / 2` is `3`. Write `7.0 / 2` to get `3.5`.',
          java: 'With two whole numbers, `/` throws the decimal part away: `7 / 2` is `3`. Write `7.0 / 2` to get `3.5`.',
          python: 'Python has two divisions: `7 / 2` is `3.5`, and `7 // 2` is `3` (the whole part). `**` is power: `2 ** 10` is `1024`.',
        },
      },
      {
        kind: 'code',
        title: 'Maths with whole numbers',
        code: {
          c: r`int a = 17, b = 5;

printf("%d + %d = %d\n", a, b, a + b);
printf("%d / %d = %d\n", a, b, a / b);
printf("%d %% %d = %d\n", a, b, a % b);
printf("17.0 / 5 = %.1f\n", 17.0 / 5);

int score = 10;
score += 5;
score++;
printf("score = %d\n", score);`,
          cpp: r`int a = 17, b = 5;

cout << a << " + " << b << " = " << a + b << endl;
cout << a << " / " << b << " = " << a / b << endl;
cout << a << " % " << b << " = " << a % b << endl;
cout << "17.0 / 5 = " << 17.0 / 5 << endl;

int score = 10;
score += 5;
score++;
cout << "score = " << score << endl;`,
          java: r`int a = 17, b = 5;

System.out.println(a + " + " + b + " = " + (a + b));
System.out.println(a + " / " + b + " = " + (a / b));
System.out.println(a + " % " + b + " = " + (a % b));
System.out.println("17.0 / 5 = " + 17.0 / 5);

int score = 10;
score += 5;
score++;
System.out.println("score = " + score);`,
          python: r`a, b = 17, 5

print(a, "+", b, "=", a + b)
print(a, "/", b, "=", a / b)
print(a, "//", b, "=", a // b)
print(a, "%", b, "=", a % b)
print("2 ** 10 =", 2 ** 10)

score = 10
score += 5
print("score =", score)`,
        },
        notes: {
          c: '`%%` inside `printf` prints one `%`. `score++` adds one. 17 = 3 × 5 + **2**, so `17 % 5` is `2`.',
          cpp: '17 = 3 × 5 + **2**, so `17 % 5` is `2`. `score++` adds one.',
          java: 'Put maths in brackets next to text: `"=" + a + b` would join the text and give `"=175"`.',
          python: 'Python has no `++`: write `score += 1`.',
        },
      },
      {
        kind: 'code',
        title: 'Comparing and combining',
        code: {
          c: r`int age = 16;
int hasTicket = 1;

printf("%d\n", age >= 18);
printf("%d\n", age >= 13 && age <= 19);
printf("%d\n", age < 12 || hasTicket);
printf("%d\n", !hasTicket);

if (age % 2 == 0) {
    printf("%d is even\n", age);
}`,
          cpp: r`int age = 16;
bool hasTicket = true;

cout << boolalpha;
cout << (age >= 18) << endl;
cout << (age >= 13 && age <= 19) << endl;
cout << (age < 12 || hasTicket) << endl;
cout << !hasTicket << endl;

if (age % 2 == 0) {
    cout << age << " is even" << endl;
}`,
          java: r`int age = 16;
boolean hasTicket = true;

System.out.println(age >= 18);
System.out.println(age >= 13 && age <= 19);
System.out.println(age < 12 || hasTicket);
System.out.println(!hasTicket);

if (age % 2 == 0) {
    System.out.println(age + " is even");
}`,
          python: r`age = 16
has_ticket = True

print(age >= 18)
print(13 <= age <= 19)
print(age < 12 or has_ticket)
print(not has_ticket)

if age % 2 == 0:
    print(age, "is even")`,
        },
        notes: {
          c: 'C prints true as `1` and false as `0`. `x % 2 == 0` is the classic "is it even?" test.',
          cpp: '`boolalpha` makes `cout` print `true`/`false` instead of `1`/`0`. Comparisons need brackets inside `cout <<`.',
          java: '`&&` is and, `||` is or, `!` is not.',
          python: 'Python can chain comparisons: `13 <= age <= 19`.',
        },
      },
      {
        kind: 'compare',
        title: 'Operators in four languages',
        rows: [
          { label: 'Whole-number division', values: { c: '7 / 2  → 3', cpp: '7 / 2  → 3', java: '7 / 2  → 3', python: '7 // 2  → 3' } },
          { label: 'Remainder', values: { c: '7 % 2  → 1', cpp: '7 % 2  → 1', java: '7 % 2  → 1', python: '7 % 2  → 1' } },
          { label: 'Power', values: { c: 'pow(2, 10)  (math.h)', cpp: 'pow(2, 10)  (<cmath>)', java: 'Math.pow(2, 10)', python: '2 ** 10' } },
          { label: 'And, or, not', values: { c: '&&  ||  !', cpp: '&&  ||  !', java: '&&  ||  !', python: 'and  or  not' } },
          { label: 'Add one', values: { c: 'x++;', cpp: 'x++;', java: 'x++;', python: 'x += 1' } },
        ],
      },
      {
        kind: 'mistakes',
        items: [
          { title: '`=` is not `==`', body: '`=` stores a value, `==` compares. In C and C++, `if (x = 5)` stores 5 and is always true.' },
          { title: 'Whole-number division', body: '`1 / 2` is `0` when both are whole numbers. Make one side a decimal: `1.0 / 2`.', langs: ['c', 'cpp', 'java'] },
          { title: '`^` is not power', body: '`2 ^ 3` is a bit operation (it gives `1`), not 8. Use `pow`, `Math.pow` or `**`.' },
          { title: 'Remainder of negatives', body: 'In C, C++ and Java `-7 % 2` is `-1`; in Python it is `1`. Check `x % 2 != 0` for "odd", not `== 1`.' },
        ],
      },
      {
        kind: 'challenge',
        id: 'operators-1',
        title: 'Minutes and seconds',
        prompt: 'Read a number of **seconds** and print it as minutes and seconds.\n\nInput `125` → output `2 min 5 sec`.',
        starter: {
          c: r`#include <stdio.h>

int seconds;
scanf("%d", &seconds);
// print the minutes and the seconds left over
`,
          cpp: r`#include <iostream>
using namespace std;

int seconds;
cin >> seconds;
// print the minutes and the seconds left over
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int seconds = sc.nextInt();
// print the minutes and the seconds left over
`,
          python: r`seconds = int(input())
# print the minutes and the seconds left over
`,
        },
        tests: [
          { stdin: '125', expected: '2 min 5 sec' },
          { stdin: '59', expected: '0 min 59 sec' },
          { stdin: '3600', expected: '60 min 0 sec' },
        ],
        mustUse: { pattern: cLike(r`\w\s*%\s*\w`, r`\w\s*%\s*\w|divmod\s*\(`), message: 'Use `%` (the remainder) to get the seconds left over.' },
        hints: [
          {
            en: 'Minutes: divide by 60 and drop the decimals (`/` with whole numbers, `//` in Python).',
            hi: 'Minutes: 60 se divide kar aur decimal chhod de (whole numbers ke saath `/`, Python mein `//`).',
          },
          { en: 'The seconds left over are the **remainder**: `seconds % 60`.', hi: 'Bache hue seconds **remainder** hain: `seconds % 60`.' },
        ],
        solution: {
          c: r`#include <stdio.h>

int seconds;
scanf("%d", &seconds);
printf("%d min %d sec\n", seconds / 60, seconds % 60);`,
          cpp: r`#include <iostream>
using namespace std;

int seconds;
cin >> seconds;
cout << seconds / 60 << " min " << seconds % 60 << " sec" << endl;`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int seconds = sc.nextInt();
System.out.println(seconds / 60 + " min " + seconds % 60 + " sec");`,
          python: r`seconds = int(input())
print(seconds // 60, "min", seconds % 60, "sec")`,
        },
      },
    ],
    links: {
      c: [{ label: 'Arithmetic operators (cppreference)', url: `${CPPREF}/c/language/operator_arithmetic` }],
      cpp: [{ label: 'Arithmetic operators (cppreference)', url: `${CPPREF}/cpp/language/operator_arithmetic` }],
      java: [{ label: 'Operators (Java tutorial)', url: `${ORACLE}/nutsandbolts/operators.html` }],
      python: [{ label: 'Numbers (Python tutorial)', url: `${PYDOCS}/tutorial/introduction.html#numbers` }],
    },
  },

  // ------------------------------------------------------------- while loops
  {
    id: 'while-loops',
    module: MODULE,
    title: 'While & break',
    summary: 'Repeat until something happens, and jump out of a loop early.',
    minutes: 8,
    keywords: ['while', 'while loop', 'do while', 'break', 'continue', 'until', 'sentinel', 'repeat until', 'stop loop', 'skip', 'digits', 'guess'],
    concept: cLike(r`\bwhile\s*\(|\bbreak\s*;|\bcontinue\s*;`, r`\bwhile\b|\bbreak\b|\bcontinue\b`),
    alpha: {
      intro: {
        en: 'Some loops do not know when they will end. `while` keeps going until you say stop!',
        hi: 'Kuch loops ko pata hi nahi hota kab rukna hai. `while` tab tak chalta hai jab tak tu stop na bole!',
      },
      done: { en: 'You can loop until anything happens now. Nice!', hi: 'Ab tu kisi bhi cheez ke hone tak loop chala sakta hai. Badhiya!' },
    },
    sections: [
      {
        kind: 'text',
        body: 'Use a **for** loop when you know how many times to repeat. Use a **while** loop when you repeat *until* something happens: until the user types 0, until a number has no digits left. Inside any loop, **break** leaves the loop at once and **continue** jumps to the next round.',
        byLang: {
          c: 'C also has `do { ... } while (condition);`, which always runs at least once.',
          cpp: 'C++ also has `do { ... } while (condition);`, which always runs at least once.',
          java: 'Java also has `do { ... } while (condition);`, which always runs at least once.',
          python: 'Python has no `do ... while`; write `while True:` and `break` when you are done.',
        },
      },
      {
        kind: 'code',
        title: 'Repeat until a condition',
        code: {
          c: r`int n = 4096;
int digits = 0;

while (n > 0) {
    n = n / 10;      // drop the last digit
    digits++;
}
printf("4096 has %d digits\n", digits);`,
          cpp: r`int n = 4096;
int digits = 0;

while (n > 0) {
    n = n / 10;      // drop the last digit
    digits++;
}
cout << "4096 has " << digits << " digits" << endl;`,
          java: r`int n = 4096;
int digits = 0;

while (n > 0) {
    n = n / 10;      // drop the last digit
    digits++;
}
System.out.println("4096 has " + digits + " digits");`,
          python: r`n = 4096
digits = 0

while n > 0:
    n = n // 10  # drop the last digit
    digits += 1
print("4096 has", digits, "digits")`,
        },
        notes: {
          c: 'Each round makes `n` smaller, so the loop is sure to end.',
          python: 'Each round makes `n` smaller, so the loop is sure to end.',
        },
      },
      {
        kind: 'code',
        title: 'break and continue',
        code: {
          c: r`for (int i = 1; i <= 10; i++) {
    if (i % 2 == 0) {
        continue;    // skip even numbers
    }
    if (i > 7) {
        break;       // stop the loop completely
    }
    printf("%d ", i);
}
printf("\n");`,
          cpp: r`for (int i = 1; i <= 10; i++) {
    if (i % 2 == 0) {
        continue;    // skip even numbers
    }
    if (i > 7) {
        break;       // stop the loop completely
    }
    cout << i << " ";
}
cout << endl;`,
          java: r`for (int i = 1; i <= 10; i++) {
    if (i % 2 == 0) {
        continue;    // skip even numbers
    }
    if (i > 7) {
        break;       // stop the loop completely
    }
    System.out.print(i + " ");
}
System.out.println();`,
          python: r`for i in range(1, 11):
    if i % 2 == 0:
        continue  # skip even numbers
    if i > 7:
        break  # stop the loop completely
    print(i, end=" ")
print()`,
        },
      },
      {
        kind: 'code',
        title: 'Read until a stop value',
        body: 'A classic pattern: keep reading until a special *stop value* (here `-1`) arrives.',
        stdin: '3\n9\n4\n-1',
        code: {
          c: r`int x;
int count = 0;

scanf("%d", &x);
while (x != -1) {
    count++;
    scanf("%d", &x);   // read the next one at the end
}
printf("you typed %d numbers\n", count);`,
          cpp: r`int x;
int count = 0;

cin >> x;
while (x != -1) {
    count++;
    cin >> x;          // read the next one at the end
}
cout << "you typed " << count << " numbers" << endl;`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int count = 0;
int x = sc.nextInt();
while (x != -1) {
    count++;
    x = sc.nextInt();  // read the next one at the end
}
System.out.println("you typed " + count + " numbers");`,
          python: r`count = 0
x = int(input())
while x != -1:
    count += 1
    x = int(input())  # read the next one at the end
print("you typed", count, "numbers")`,
        },
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Infinite loop', body: 'If nothing inside the loop changes the condition, it never ends. Make every round move towards the end. Press **Stop** to end a stuck program.' },
          { title: 'Not reading the next value', body: 'When you loop over input, read the next value inside the loop, or you check the same value forever.' },
          { title: '`break` leaves one loop', body: 'In a loop inside a loop, `break` only leaves the inner one.' },
          { title: 'A `;` after `while (...)`', body: '`while (x > 0);` is an empty loop that never ends. No semicolon before `{`.', langs: ['c', 'cpp', 'java'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'while-loops-1',
        title: 'Guess the number',
        prompt: 'The secret number is **7**. Read guesses, one per line, until a guess is `7`. Then print how many guesses it took.\n\nInput `3`, `9`, `7` → output `3`.',
        starter: {
          c: r`#include <stdio.h>

int guess;
int tries = 0;
// read guesses until one is 7, then print tries
`,
          cpp: r`#include <iostream>
using namespace std;

int guess;
int tries = 0;
// read guesses until one is 7, then print tries
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int tries = 0;
// read guesses until one is 7, then print tries
`,
          python: r`tries = 0
# read guesses until one is 7, then print tries
`,
        },
        tests: [
          { stdin: '3\n9\n7', expected: '3' },
          { stdin: '7', expected: '1' },
          { stdin: '1\n2\n3\n4\n7\n8', expected: '5' },
        ],
        mustUse: { pattern: cLike(r`\bwhile\b|\bbreak\b`, r`\bwhile\b|\bbreak\b`), message: 'Use a `while` loop (or `break`) to stop at the right guess.' },
        hints: [
          { en: 'Loop forever with `while (true)` (`while True:` in Python, `while (1)` in C), reading one guess each round.', hi: '`while (true)` se loop chala (Python mein `while True:`, C mein `while (1)`), har round ek guess padh.' },
          { en: 'Count every guess, and `break` when the guess is 7.', hi: 'Har guess gin, aur guess 7 ho to `break` kar.' },
        ],
        solution: {
          c: r`#include <stdio.h>

int guess;
int tries = 0;
while (1) {
    scanf("%d", &guess);
    tries++;
    if (guess == 7) {
        break;
    }
}
printf("%d\n", tries);`,
          cpp: r`#include <iostream>
using namespace std;

int guess;
int tries = 0;
while (true) {
    cin >> guess;
    tries++;
    if (guess == 7) {
        break;
    }
}
cout << tries << endl;`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int tries = 0;
while (true) {
    int guess = sc.nextInt();
    tries++;
    if (guess == 7) {
        break;
    }
}
System.out.println(tries);`,
          python: r`tries = 0
while True:
    guess = int(input())
    tries += 1
    if guess == 7:
        break
print(tries)`,
        },
      },
    ],
    links: {
      c: [
        { label: 'while loop (cppreference)', url: `${CPPREF}/c/language/while` },
        { label: 'break (cppreference)', url: `${CPPREF}/c/language/break` },
      ],
      cpp: [
        { label: 'while loop (cppreference)', url: `${CPPREF}/cpp/language/while` },
        { label: 'break (cppreference)', url: `${CPPREF}/cpp/language/break` },
      ],
      java: [
        { label: 'while (Java tutorial)', url: `${ORACLE}/nutsandbolts/while.html` },
        { label: 'break and continue (Java tutorial)', url: `${ORACLE}/nutsandbolts/branch.html` },
      ],
      python: [
        { label: 'break and continue (Python tutorial)', url: `${PYDOCS}/tutorial/controlflow.html#break-and-continue-statements` },
        { label: 'while (Python reference)', url: `${PYDOCS}/reference/compound_stmts.html#the-while-statement` },
      ],
    },
  },

  // ------------------------------------------------------------ nested loops
  {
    id: 'nested-loops',
    module: MODULE,
    title: 'Nested loops',
    summary: 'A loop inside a loop: grids, tables and star patterns.',
    minutes: 8,
    keywords: ['nested', 'nested loop', 'loop inside loop', 'pattern', 'patterns', 'star', 'stars', 'triangle', 'pyramid', 'grid', 'multiplication table', 'rows', 'columns', 'inner loop', 'outer loop'],
    concept: cLike(r`(for|while)\s*\([\s\S]*(for|while)\s*\(`, r`\bfor\b[\s\S]*\n\s+for\b`),
    alpha: {
      intro: { en: 'Loops inside loops! This is how you draw patterns and grids.', hi: 'Loop ke andar loop! Isi se patterns aur grids bante hain.' },
      done: { en: 'Patterns unlocked. You think in rows and columns now!', hi: 'Patterns unlock ho gaye. Ab tu rows aur columns mein sochta hai!' },
    },
    sections: [
      {
        kind: 'text',
        body: 'Put a loop inside another loop and the inner one runs **completely** for every round of the outer one. Think rows and columns: the **outer** loop picks the row, the **inner** loop walks across that row. Then print a line break and move to the next row.',
      },
      {
        kind: 'code',
        title: 'A times table grid',
        code: {
          c: r`for (int row = 1; row <= 3; row++) {
    for (int col = 1; col <= 4; col++) {
        printf("%4d", row * col);
    }
    printf("\n");
}`,
          cpp: r`#include <iomanip>
for (int row = 1; row <= 3; row++) {
    for (int col = 1; col <= 4; col++) {
        cout << setw(4) << row * col;
    }
    cout << endl;
}`,
          java: r`for (int row = 1; row <= 3; row++) {
    for (int col = 1; col <= 4; col++) {
        System.out.printf("%4d", row * col);
    }
    System.out.println();
}`,
          python: r`for row in range(1, 4):
    for col in range(1, 5):
        print(f"{row * col:4}", end="")
    print()`,
        },
        notes: {
          c: '`%4d` pads each number to 4 characters, so the columns line up.',
          cpp: '`setw(4)` (from `<iomanip>`) pads the next value to 4 characters.',
          java: '`printf` works like C: `%4d` pads to 4 characters.',
          python: '`f"{x:4}"` pads to 4 characters; `end=""` stays on the same line.',
        },
      },
      {
        kind: 'code',
        title: 'A star triangle',
        code: {
          c: r`int n = 4;
for (int i = 1; i <= n; i++) {
    for (int j = 1; j <= i; j++) {
        printf("*");
    }
    printf("\n");
}`,
          cpp: r`int n = 4;
for (int i = 1; i <= n; i++) {
    for (int j = 1; j <= i; j++) {
        cout << "*";
    }
    cout << endl;
}`,
          java: r`int n = 4;
for (int i = 1; i <= n; i++) {
    for (int j = 1; j <= i; j++) {
        System.out.print("*");
    }
    System.out.println();
}`,
          python: r`n = 4
for i in range(1, n + 1):
    for j in range(i):
        print("*", end="")
    print()

# Python shortcut: repeat text with *
print("*" * 6)`,
        },
        notes: {
          c: 'Row `i` has `i` stars, so the inner loop goes up to `i`, not to `n`.',
          python: 'Row `i` has `i` stars, so the inner loop runs `i` times.',
        },
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Same counter twice', body: 'The inner loop needs its own variable (`j`). Reusing `i` breaks the outer loop.' },
          { title: 'Line break in the wrong place', body: 'Print the line break **after** the inner loop, not inside it.' },
          { title: 'Wrong inner limit', body: 'For triangles the inner loop depends on the row (`j <= i`); for rectangles it is fixed (`j <= width`).' },
        ],
      },
      {
        kind: 'challenge',
        id: 'nested-loops-1',
        title: 'Number staircase',
        prompt: 'Read `n` and print a staircase: row 1 is `1`, row 2 is `1 2`, and so on up to row `n`.\n\nInput `3` → output:\n```\n1\n1 2\n1 2 3\n```',
        starter: {
          c: r`#include <stdio.h>

int n;
scanf("%d", &n);
// print the staircase
`,
          cpp: r`#include <iostream>
using namespace std;

int n;
cin >> n;
// print the staircase
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int n = sc.nextInt();
// print the staircase
`,
          python: r`n = int(input())
# print the staircase
`,
        },
        tests: [
          { stdin: '3', expected: '1\n1 2\n1 2 3' },
          { stdin: '1', expected: '1' },
          { stdin: '5', expected: '1\n1 2\n1 2 3\n1 2 3 4\n1 2 3 4 5' },
        ],
        mustUse: {
          pattern: cLike(r`(for|while)\s*\([\s\S]*(for|while)\s*\(`, r`\bfor\b[\s\S]*\bfor\b`),
          message: 'Use a loop inside a loop: the outer one for rows, the inner one for the numbers.',
        },
        hints: [
          { en: 'Outer loop: `i` from 1 to `n` (one round per row).', hi: 'Bahar wala loop: `i` 1 se `n` tak (har row ka ek round).' },
          { en: 'Inner loop: `j` from 1 to `i`, printing `j` and a space. After it, print a line break.', hi: 'Andar wala loop: `j` 1 se `i` tak, `j` aur ek space print kar. Uske baad line break.' },
        ],
        solution: {
          c: r`#include <stdio.h>

int n;
scanf("%d", &n);
for (int i = 1; i <= n; i++) {
    for (int j = 1; j <= i; j++) {
        printf("%d ", j);
    }
    printf("\n");
}`,
          cpp: r`#include <iostream>
using namespace std;

int n;
cin >> n;
for (int i = 1; i <= n; i++) {
    for (int j = 1; j <= i; j++) {
        cout << j << " ";
    }
    cout << endl;
}`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int n = sc.nextInt();
for (int i = 1; i <= n; i++) {
    for (int j = 1; j <= i; j++) {
        System.out.print(j + " ");
    }
    System.out.println();
}`,
          python: r`n = int(input())
for i in range(1, n + 1):
    for j in range(1, i + 1):
        print(j, end=" ")
    print()`,
        },
      },
    ],
    links: {
      c: [{ label: 'for loop (cppreference)', url: `${CPPREF}/c/language/for` }],
      cpp: [{ label: 'for loop (cppreference)', url: `${CPPREF}/cpp/language/for` }],
      java: [{ label: 'for (Java tutorial)', url: `${ORACLE}/nutsandbolts/for.html` }],
      python: [{ label: 'for (Python tutorial)', url: `${PYDOCS}/tutorial/controlflow.html#for-statements` }],
    },
  },

  // --------------------------------------------------------------- recursion
  {
    id: 'recursion',
    module: MODULE,
    title: 'Recursion',
    summary: 'A function that calls itself on a smaller version of the problem.',
    minutes: 9,
    keywords: ['recursion', 'recursive', 'factorial', 'fibonacci', 'base case', 'calls itself', 'stack overflow', 'call stack', 'recursionerror'],
    concept: cLike(r`return[^;\n]*\w+\s*\([^;\n]*-\s*1`, r`return[^\n]*\w+\s*\([^\n]*-\s*1`),
    alpha: {
      intro: {
        en: 'A function that calls itself? Sounds like magic, but it is just a smaller copy of the same problem.',
        hi: 'Function jo khud ko call kare? Jaadu lagta hai, par ye bas usi problem ka chhota version hai.',
      },
      done: { en: 'Recursion tamed! That is a big step, be proud.', hi: 'Recursion kaabu mein! Ye bada step hai, garv kar.' },
    },
    sections: [
      {
        kind: 'text',
        body: 'A **recursive** function solves a problem by calling **itself** on a smaller piece of it. `factorial(5)` is `5 × factorial(4)`, which is `5 × 4 × factorial(3)`, and so on. Every recursive function needs a **base case**: an input it answers directly (like `factorial(1) = 1`), so the calls stop.',
      },
      {
        kind: 'code',
        title: 'Factorial',
        code: {
          c: r`int factorial(int n) {
    if (n <= 1) {
        return 1;                 // base case
    }
    return n * factorial(n - 1);  // smaller problem
}

printf("5! = %d\n", factorial(5));
printf("10! = %d\n", factorial(10));`,
          cpp: r`int factorial(int n) {
    if (n <= 1) {
        return 1;                 // base case
    }
    return n * factorial(n - 1);  // smaller problem
}

cout << "5! = " << factorial(5) << endl;
cout << "10! = " << factorial(10) << endl;`,
          java: r`int factorial(int n) {
    if (n <= 1) {
        return 1;                 // base case
    }
    return n * factorial(n - 1);  // smaller problem
}

System.out.println("5! = " + factorial(5));
System.out.println("10! = " + factorial(10));`,
          python: r`def factorial(n):
    if n <= 1:
        return 1  # base case
    return n * factorial(n - 1)  # smaller problem

print("5! =", factorial(5))
print("10! =", factorial(10))`,
        },
        notes: {
          c: 'Calls that never reach the base case crash the program (a *stack overflow*).',
          cpp: 'Calls that never reach the base case crash the program (a *stack overflow*).',
          java: 'Calls that never reach the base case end in a `StackOverflowError`.',
          python: 'Python stops very deep recursion (about 1000 calls) with a `RecursionError`.',
        },
      },
      {
        kind: 'code',
        title: 'Countdown',
        body: 'Recursion can also *do* things on the way: print, then call itself with a smaller number.',
        code: {
          c: r`void countdown(int n) {
    if (n == 0) {
        printf("Lift off!\n");
        return;
    }
    printf("%d...\n", n);
    countdown(n - 1);
}

countdown(3);`,
          cpp: r`void countdown(int n) {
    if (n == 0) {
        cout << "Lift off!" << endl;
        return;
    }
    cout << n << "..." << endl;
    countdown(n - 1);
}

countdown(3);`,
          java: r`void countdown(int n) {
    if (n == 0) {
        System.out.println("Lift off!");
        return;
    }
    System.out.println(n + "...");
    countdown(n - 1);
}

countdown(3);`,
          python: r`def countdown(n):
    if n == 0:
        print("Lift off!")
        return
    print(f"{n}...")
    countdown(n - 1)

countdown(3)`,
        },
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'No base case', body: 'Without a base case the function calls itself until the program crashes.' },
          { title: 'Not getting smaller', body: 'Each call must move towards the base case (`n - 1`). Calling `factorial(n)` inside `factorial(n)` never ends.' },
          { title: 'Forgetting `return`', body: 'Write `return n * factorial(n - 1)`. Calling it without `return` throws the answer away.' },
          { title: 'Too slow', body: 'Simple recursive Fibonacci repeats the same work many times; for big `n`, a loop is much faster.' },
        ],
      },
      {
        kind: 'challenge',
        id: 'recursion-1',
        title: 'Fibonacci',
        prompt: 'Fibonacci numbers start `0, 1`, and each next one is the sum of the two before it: `0, 1, 1, 2, 3, 5, 8, 13…`\n\nWrite a **recursive** function `fib(n)` (with `fib(0) = 0` and `fib(1) = 1`) and print `fib(n)` for the number you read.\n\nInput `7` → output `13`.',
        starter: {
          c: r`#include <stdio.h>

int fib(int n) {
    // base cases: fib(0) is 0, fib(1) is 1
    return 0;
}

int n;
scanf("%d", &n);
printf("%d\n", fib(n));`,
          cpp: r`#include <iostream>
using namespace std;

int fib(int n) {
    // base cases: fib(0) is 0, fib(1) is 1
    return 0;
}

int n;
cin >> n;
cout << fib(n) << endl;`,
          java: r`import java.util.Scanner;

int fib(int n) {
    // base cases: fib(0) is 0, fib(1) is 1
    return 0;
}

Scanner sc = new Scanner(System.in);
int n = sc.nextInt();
System.out.println(fib(n));`,
          python: r`def fib(n):
    # base cases: fib(0) is 0, fib(1) is 1
    return 0

n = int(input())
print(fib(n))`,
        },
        tests: [
          { stdin: '7', expected: '13' },
          { stdin: '0', expected: '0' },
          { stdin: '10', expected: '55' },
        ],
        mustUse: { pattern: cLike(r`return[^;\n]*fib\s*\(`, r`return[^\n]*fib\s*\(`), message: 'Make `fib` call itself: `fib(n - 1) + fib(n - 2)`.' },
        hints: [
          { en: 'Base cases first: if `n` is 0 or 1, return `n`.', hi: 'Pehle base cases: agar `n` 0 ya 1 hai, to `n` hi return kar.' },
          { en: 'Otherwise return `fib(n - 1) + fib(n - 2)`.', hi: 'Warna `fib(n - 1) + fib(n - 2)` return kar.' },
        ],
        solution: {
          c: r`#include <stdio.h>

int fib(int n) {
    if (n < 2) {
        return n;
    }
    return fib(n - 1) + fib(n - 2);
}

int n;
scanf("%d", &n);
printf("%d\n", fib(n));`,
          cpp: r`#include <iostream>
using namespace std;

int fib(int n) {
    if (n < 2) {
        return n;
    }
    return fib(n - 1) + fib(n - 2);
}

int n;
cin >> n;
cout << fib(n) << endl;`,
          java: r`import java.util.Scanner;

int fib(int n) {
    if (n < 2) {
        return n;
    }
    return fib(n - 1) + fib(n - 2);
}

Scanner sc = new Scanner(System.in);
int n = sc.nextInt();
System.out.println(fib(n));`,
          python: r`def fib(n):
    if n < 2:
        return n
    return fib(n - 1) + fib(n - 2)

n = int(input())
print(fib(n))`,
        },
      },
    ],
    links: {
      c: [{ label: 'Function definitions (cppreference)', url: `${CPPREF}/c/language/function_definition` }],
      cpp: [{ label: 'Functions (cppreference)', url: `${CPPREF}/cpp/language/functions` }],
      java: [{ label: 'Defining methods (Java tutorial)', url: `${ORACLE}/javaOO/methods.html` }],
      python: [{ label: 'Defining functions (Python tutorial)', url: `${PYDOCS}/tutorial/controlflow.html#defining-functions` }],
    },
  },
];
