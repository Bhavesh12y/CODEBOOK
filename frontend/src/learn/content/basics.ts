import type { PerLang, Topic } from '../types';
import { DATA } from './data';
import { MEMORY } from './memory';
import { NEXT_STEPS } from './nextSteps';
import { OBJECTS } from './objects';

// Code is written with String.raw so "\n" inside printf strings stays as typed.
const r = String.raw;

const LOOP: PerLang = { c: r`\b(for|while)\b`, cpp: r`\b(for|while)\b`, java: r`\b(for|while)\b`, python: r`\b(for|while)\b` };

function table(n: number): string {
  return Array.from({ length: 10 }, (_, i) => `${n} x ${i + 1} = ${n * (i + 1)}`).join('\n');
}

const CPPREF = 'https://en.cppreference.com/w';
const ORACLE = 'https://docs.oracle.com/javase/tutorial/java';
const PYDOCS = 'https://docs.python.org/3';

export const BASICS: Topic[] = [
  // ------------------------------------------------------------------ 1. output
  {
    id: 'output',
    module: 'Basics',
    title: 'Printing output',
    summary: 'Make your program show text and numbers.',
    minutes: 5,
    keywords: ['print', 'output', 'printf', 'cout', 'println', 'display', 'show', 'newline', 'hello world', 'endl'],
    concept: { c: r`printf\s*\(`, cpp: r`cout\s*<<`, java: r`System\.out\.print`, python: r`print\s*\(` },
    alpha: {
      intro: {
        en: "Every coder's first step: making the computer talk! Press **Try it** on the first example.",
        hi: 'Har coder ka pehla kadam: computer se bulwana! Pehle example pe **Try it** daba.',
      },
      done: { en: 'Nice, your program speaks now!', hi: 'Badhiya, ab tera program bolta hai!' },
    },
    sections: [
      {
        kind: 'text',
        body: 'Every program talks to you through **output**. Printing is the first thing to learn because it lets you *see* what your code is doing — later you will print values just to check them.',
      },
      {
        kind: 'code',
        title: 'Print a line',
        code: {
          c: r`#include <stdio.h>

printf("Hello, CodeBook!\n");`,
          cpp: r`#include <iostream>
using namespace std;

cout << "Hello, CodeBook!" << endl;`,
          java: r`System.out.println("Hello, CodeBook!");`,
          python: r`print("Hello, CodeBook!")`,
        },
        notes: {
          c: '`\\n` moves to a new line. `printf` does not add one for you.',
          cpp: '`<<` pushes things into `cout`. `endl` (or `"\\n"`) ends the line.',
          java: '`println` adds a new line at the end; `print` does not.',
          python: '`print` adds a new line at the end by default.',
        },
      },
      {
        kind: 'code',
        title: 'Text and numbers together',
        code: {
          c: r`int age = 16;
printf("I am %d years old\n", age);
printf("2 + 3 = %d\n", 2 + 3);`,
          cpp: r`int age = 16;
cout << "I am " << age << " years old" << endl;
cout << "2 + 3 = " << 2 + 3 << endl;`,
          java: r`int age = 16;
System.out.println("I am " + age + " years old");
System.out.println("2 + 3 = " + (2 + 3));`,
          python: r`age = 16
print("I am", age, "years old")
print("2 + 3 =", 2 + 3)`,
        },
        notes: {
          c: '`%d` is a placeholder for an `int`; the value comes after the comma.',
          cpp: 'You can chain as many `<<` as you like.',
          java: 'Keep the brackets in `(2 + 3)`: without them `"2 + 3 = " + 2 + 3` prints `23`, because text + number joins as text.',
          python: 'Commas put one space between the values.',
        },
      },
      {
        kind: 'compare',
        title: 'Printing in four languages',
        rows: [
          { label: 'Print a line', values: { c: 'printf("hi\\n");', cpp: 'cout << "hi" << endl;', java: 'System.out.println("hi");', python: 'print("hi")' } },
          { label: 'No new line', values: { c: 'printf("hi");', cpp: 'cout << "hi";', java: 'System.out.print("hi");', python: 'print("hi", end="")' } },
          { label: 'Print a number', values: { c: 'printf("%d", x);', cpp: 'cout << x;', java: 'System.out.println(x);', python: 'print(x)' } },
        ],
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Forgetting the new line', body: 'Without `\\n`, the next `printf` continues on the same line.', langs: ['c'] },
          { title: 'Missing quotes around text', body: 'Text must be inside double quotes: `"Hello"`. Without them the compiler thinks `Hello` is a variable name.' },
          { title: 'Wrong capital letters', body: 'Java is case-sensitive: it is `System.out.println`, not `system.out.println`.', langs: ['java'] },
          { title: 'Missing semicolon', body: 'Every statement ends with `;`.', langs: ['c', 'cpp', 'java'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'output-1',
        title: 'Two lines',
        prompt: 'Print exactly these two lines:\n\n```\nHello\nI am learning to code\n```',
        starter: {
          c: r`#include <stdio.h>

// print the two lines here
`,
          cpp: r`#include <iostream>
using namespace std;

// print the two lines here
`,
          java: r`// print the two lines here
`,
          python: r`# print the two lines here
`,
        },
        tests: [{ expected: 'Hello\nI am learning to code' }],
        hints: [
          { en: 'You need two print statements, one for each line.', hi: 'Do print statements chahiye, har line ke liye ek.' },
          { en: 'Text goes inside double quotes, exactly as shown — capital H included.', hi: 'Text double quotes ke andar, bilkul waisa hi jaisa dikhaya hai — capital H bhi.' },
        ],
        solution: {
          c: r`#include <stdio.h>

printf("Hello\n");
printf("I am learning to code\n");`,
          cpp: r`#include <iostream>
using namespace std;

cout << "Hello" << endl;
cout << "I am learning to code" << endl;`,
          java: r`System.out.println("Hello");
System.out.println("I am learning to code");`,
          python: r`print("Hello")
print("I am learning to code")`,
        },
      },
    ],
    links: {
      c: [{ label: 'printf (cppreference)', url: `${CPPREF}/c/io/fprintf` }],
      cpp: [{ label: 'std::cout (cppreference)', url: `${CPPREF}/cpp/io/cout` }],
      java: [{ label: 'PrintStream.println (Java docs)', url: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/io/PrintStream.html' }],
      python: [{ label: 'print() (Python docs)', url: `${PYDOCS}/library/functions.html#print` }],
    },
  },

  // --------------------------------------------------------------- 2. variables
  {
    id: 'variables',
    module: 'Basics',
    title: 'Variables & types',
    summary: 'Store values in named boxes and change them.',
    minutes: 7,
    keywords: ['variable', 'type', 'int', 'double', 'float', 'char', 'bool', 'boolean', 'assign', 'value', 'store', 'division', 'remainder', 'modulo'],
    concept: {
      c: r`\b(int|double|char|float)\s+\w+\s*=`,
      cpp: r`\b(int|double|char|float|string|bool|auto)\s+\w+\s*=`,
      java: r`\b(int|double|char|String|boolean|var)\s+\w+\s*=`,
      python: r`^\s*[A-Za-z_]\w*\s*=\s*\S`,
    },
    alpha: {
      intro: {
        en: "Variables are labelled boxes for values. Let's fill a few!",
        hi: 'Variable ek naam wala dabba hai jisme value rakhte hain. Chal kuch dabbe bharte hain!',
      },
      done: {
        en: "You can store and change values now. That's half of programming!",
        hi: 'Ab tu values store aur change kar sakta hai. Programming ka aadha kaam yahi hai!',
      },
    },
    sections: [
      {
        kind: 'text',
        body: 'A **variable** is a named box that stores a value. You can read it later, and you can put a new value in it.',
        byLang: {
          c: 'C is a *typed* language: you say what kind of value the box holds (`int`, `double`, `char`), and it can only hold that kind.',
          cpp: 'C++ is a *typed* language: you say what kind of value the box holds (`int`, `double`, `string`...), and it can only hold that kind.',
          java: 'Java is a *typed* language: you say what kind of value the box holds (`int`, `double`, `String`...), and it can only hold that kind.',
          python: 'Python works out the type from the value, so you just write `name = value`.',
        },
      },
      {
        kind: 'code',
        title: 'Create and change variables',
        code: {
          c: r`int score = 10;
double price = 99.5;
char grade = 'A';

score = score + 5;
printf("score = %d\n", score);
printf("price = %.1f\n", price);
printf("grade = %c\n", grade);`,
          cpp: r`#include <string>
int score = 10;
double price = 99.5;
char grade = 'A';
string name = "Asha";

score = score + 5;
cout << "score = " << score << endl;
cout << "price = " << price << endl;
cout << name << " got " << grade << endl;`,
          java: r`int score = 10;
double price = 99.5;
char grade = 'A';
String name = "Asha";

score = score + 5;
System.out.println("score = " + score);
System.out.println("price = " + price);
System.out.println(name + " got " + grade);`,
          python: r`score = 10
price = 99.5
grade = "A"
name = "Asha"

score = score + 5
print("score =", score)
print("price =", price)
print(name, "got", grade)`,
        },
        notes: {
          c: '`%.1f` prints a `double` with one digit after the point; `%c` prints a `char`. C has no built-in text type — see *Strings*.',
          cpp: '`string` comes from `<string>`. A `char` uses single quotes, a `string` double quotes.',
          java: '`String` starts with a capital S. A `char` uses single quotes, a `String` double quotes.',
          python: 'No type names needed. Single and double quotes both make text.',
        },
      },
      {
        kind: 'code',
        title: 'Whole-number vs decimal division',
        body: 'Dividing two whole numbers works differently across languages. `%` gives the **remainder**.',
        code: {
          c: r`int a = 7, b = 2;
printf("%d\n", a / b);
printf("%.1f\n", a / 2.0);
printf("%d\n", a % b);`,
          cpp: r`int a = 7, b = 2;
cout << a / b << endl;
cout << a / 2.0 << endl;
cout << a % b << endl;`,
          java: r`int a = 7, b = 2;
System.out.println(a / b);
System.out.println(a / 2.0);
System.out.println(a % b);`,
          python: r`a, b = 7, 2
print(a // b)
print(a / b)
print(a % b)`,
        },
        notes: {
          c: '`7 / 2` is `3`: both sides are whole numbers, so the decimal part is dropped. `2.0` makes it `3.5`.',
          cpp: '`7 / 2` is `3`: both sides are whole numbers, so the decimal part is dropped. `2.0` makes it `3.5`.',
          java: '`7 / 2` is `3`: both sides are whole numbers, so the decimal part is dropped. `2.0` makes it `3.5`.',
          python: '`/` always gives a decimal (`3.5`); `//` drops the decimal part (`3`).',
        },
      },
      {
        kind: 'compare',
        title: 'Common types',
        rows: [
          { label: 'Whole number', values: { c: 'int n = 5;', cpp: 'int n = 5;', java: 'int n = 5;', python: 'n = 5' } },
          { label: 'Decimal', values: { c: 'double d = 2.5;', cpp: 'double d = 2.5;', java: 'double d = 2.5;', python: 'd = 2.5' } },
          { label: 'One character', values: { c: "char c = 'A';", cpp: "char c = 'A';", java: "char c = 'A';", python: 'c = "A"' } },
          { label: 'Text', values: { c: 'char s[] = "hi";', cpp: 'string s = "hi";', java: 'String s = "hi";', python: 's = "hi"' } },
          { label: 'True / false', values: { c: 'bool ok = true;', cpp: 'bool ok = true;', java: 'boolean ok = true;', python: 'ok = True' } },
        ],
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Using a variable before giving it a value', body: 'In C and C++ an uninitialised variable holds a random leftover value. Always start with a value: `int total = 0;`.', langs: ['c', 'cpp'] },
          { title: 'The division surprise', body: '`5 / 2` is `2` with whole numbers. Use a decimal (`5 / 2.0`) when you want `2.5`.', langs: ['c', 'cpp', 'java'] },
          { title: 'Names are case-sensitive', body: '`score` and `Score` are two different variables.' },
          { title: '`string` vs `String`', body: 'Java\'s text type is `String` with a capital S.', langs: ['java'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'variables-1',
        title: 'Share the apples',
        prompt: 'There are `apples = 12` and `friends = 5`. Print how many apples **each** friend gets and how many are **left**, exactly like this:\n\n```\neach: 2\nleft: 2\n```',
        starter: {
          c: r`#include <stdio.h>

int apples = 12;
int friends = 5;

// print "each: ..." and "left: ..."
`,
          cpp: r`#include <iostream>
using namespace std;

int apples = 12;
int friends = 5;

// print "each: ..." and "left: ..."
`,
          java: r`int apples = 12;
int friends = 5;

// print "each: ..." and "left: ..."
`,
          python: r`apples = 12
friends = 5

# print "each: ..." and "left: ..."
`,
        },
        tests: [{ expected: 'each: 2\nleft: 2' }],
        mustUse: {
          pattern: { c: r`apples\s*%\s*friends`, cpp: r`apples\s*%\s*friends`, java: r`apples\s*%\s*friends`, python: r`apples\s*%\s*friends` },
          message: 'Work out the leftover with the remainder operator: `apples % friends`.',
        },
        hints: [
          { en: 'Each friend gets `apples / friends` (in Python: `apples // friends`).', hi: 'Har dost ko `apples / friends` milenge (Python mein `apples // friends`).' },
          { en: 'What is left over is the remainder: `apples % friends`.', hi: 'Jo bachega wo remainder hai: `apples % friends`.' },
        ],
        solution: {
          c: r`#include <stdio.h>

int apples = 12;
int friends = 5;

printf("each: %d\n", apples / friends);
printf("left: %d\n", apples % friends);`,
          cpp: r`#include <iostream>
using namespace std;

int apples = 12;
int friends = 5;

cout << "each: " << apples / friends << endl;
cout << "left: " << apples % friends << endl;`,
          java: r`int apples = 12;
int friends = 5;

System.out.println("each: " + apples / friends);
System.out.println("left: " + apples % friends);`,
          python: r`apples = 12
friends = 5

print("each:", apples // friends)
print("left:", apples % friends)`,
        },
      },
    ],
    links: {
      c: [{ label: 'Arithmetic types (cppreference)', url: `${CPPREF}/c/language/arithmetic_types` }],
      cpp: [{ label: 'Fundamental types (cppreference)', url: `${CPPREF}/cpp/language/types` }],
      java: [{ label: 'Variables (Java tutorial)', url: `${ORACLE}/nutsandbolts/variables.html` }],
      python: [{ label: 'Numbers and text (Python tutorial)', url: `${PYDOCS}/tutorial/introduction.html` }],
    },
  },

  // ------------------------------------------------------------------- 3. input
  {
    id: 'input',
    module: 'Basics',
    title: 'Reading input',
    summary: 'Let the user type values your program works with.',
    minutes: 7,
    keywords: ['input', 'read', 'scanf', 'cin', 'scanner', 'nextint', 'keyboard', 'user', 'stdin', 'enter'],
    concept: { c: r`scanf\s*\(`, cpp: r`cin\s*>>`, java: r`Scanner|\.next(Int|Line|Double)?\s*\(`, python: r`input\s*\(` },
    alpha: {
      intro: {
        en: 'Time to make programs listen. Type values in the **input box** under the cell, then run.',
        hi: 'Ab program ko sunna sikhate hain. Cell ke neeche wale **input box** mein values daal, phir run kar.',
      },
      done: { en: 'Your program listens and answers. Real apps start here!', hi: 'Tera program sunta bhi hai aur jawab bhi deta hai. Asli apps yahin se shuru hote hain!' },
    },
    sections: [
      {
        kind: 'text',
        body: 'Programs become useful when they react to **input**. In CodeBook, when a cell reads input, an input box appears under it: type the values there (separated by spaces or on separate lines), then press Run.',
      },
      {
        kind: 'code',
        title: 'Read a number',
        stdin: '21',
        code: {
          c: r`int n;
scanf("%d", &n);
printf("Double of %d is %d\n", n, n * 2);`,
          cpp: r`int n;
cin >> n;
cout << "Double of " << n << " is " << n * 2 << endl;`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int n = sc.nextInt();
System.out.println("Double of " + n + " is " + n * 2);`,
          python: r`n = int(input())
print("Double of", n, "is", n * 2)`,
        },
        notes: {
          c: '`&n` gives `scanf` the *address* of `n` so it can fill it in. Forgetting `&` is the classic C bug.',
          cpp: '`>>` pulls the next value out of `cin` into the variable.',
          java: '`Scanner` reads words and numbers; `nextInt()` reads one whole number.',
          python: '`input()` always gives text; `int(...)` turns it into a number.',
        },
      },
      {
        kind: 'code',
        title: 'Read a name and an age',
        stdin: 'Asha 16',
        code: {
          c: r`char name[50];
int age;
scanf("%49s %d", name, &age);
printf("Hi %s, next year you will be %d\n", name, age + 1);`,
          cpp: r`#include <string>
string name;
int age;
cin >> name >> age;
cout << "Hi " << name << ", next year you will be " << age + 1 << endl;`,
          java: r`import java.util.Scanner;

Scanner in = new Scanner(System.in);
String name = in.next();
int age = in.nextInt();
System.out.println("Hi " + name + ", next year you will be " + (age + 1));`,
          python: r`name, age = input().split()
age = int(age)
print(f"Hi {name}, next year you will be {age + 1}")`,
        },
        notes: {
          c: 'An array like `name` is already an address, so it needs no `&`. `%49s` stops after 49 letters so the array cannot overflow.',
          cpp: '`cin >> name` reads one word. Use `getline(cin, name)` to read a whole line with spaces.',
          java: '`next()` reads one word; `nextLine()` reads the rest of the line.',
          python: '`split()` cuts the line at spaces. An f-string (`f"...{x}..."`) puts values inside text.',
        },
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Forgetting `&` in scanf', body: '`scanf("%d", n)` crashes or does nothing. Write `scanf("%d", &n)`.', langs: ['c'] },
          { title: 'Doing maths on text', body: '`input()` returns text, so `"5" + 1` fails. Convert first: `int(input())`.', langs: ['python'] },
          { title: 'Printing a prompt in a challenge', body: 'Challenges check your output exactly, so don\'t print "Enter a number:".' },
          { title: 'Reading a full name', body: '`cin >> name` stops at the first space. Use `getline(cin, name)`.', langs: ['cpp'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'input-1',
        title: 'Add two numbers',
        prompt: 'Read two whole numbers and print their **sum**. Print only the number.\n\nInput `3 4` → output `7`.',
        starter: {
          c: r`#include <stdio.h>

int a, b;
// read a and b, then print a + b
`,
          cpp: r`#include <iostream>
using namespace std;

int a, b;
// read a and b, then print a + b
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
// read two numbers, then print their sum
`,
          python: r`# read two numbers, then print their sum
`,
        },
        tests: [
          { stdin: '3 4', expected: '7' },
          { stdin: '10 -2', expected: '8' },
          { stdin: '100 250', expected: '350' },
        ],
        hints: [
          { en: 'Read both numbers first, then print `a + b`.', hi: 'Pehle dono numbers padh, phir `a + b` print kar.' },
          { en: 'Python: `a, b = map(int, input().split())` reads two numbers from one line.', hi: 'Python: `a, b = map(int, input().split())` ek line se do numbers padhta hai.' },
        ],
        solution: {
          c: r`#include <stdio.h>

int a, b;
scanf("%d %d", &a, &b);
printf("%d\n", a + b);`,
          cpp: r`#include <iostream>
using namespace std;

int a, b;
cin >> a >> b;
cout << a + b << endl;`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int a = sc.nextInt();
int b = sc.nextInt();
System.out.println(a + b);`,
          python: r`a, b = map(int, input().split())
print(a + b)`,
        },
      },
    ],
    links: {
      c: [{ label: 'scanf (cppreference)', url: `${CPPREF}/c/io/fscanf` }],
      cpp: [{ label: 'std::cin (cppreference)', url: `${CPPREF}/cpp/io/cin` }],
      java: [{ label: 'Scanner (Java docs)', url: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Scanner.html' }],
      python: [{ label: 'input() (Python docs)', url: `${PYDOCS}/library/functions.html#input` }],
    },
  },

  // -------------------------------------------------------------- 4. conditions
  {
    id: 'conditions',
    module: 'Basics',
    title: 'if / else',
    summary: 'Make decisions: run code only when something is true.',
    minutes: 7,
    keywords: ['if', 'else', 'elif', 'else if', 'condition', 'decision', 'compare', 'comparison', 'true', 'false', 'and', 'or', 'not', 'even', 'odd'],
    concept: { c: r`\bif\s*\(`, cpp: r`\bif\s*\(`, java: r`\bif\s*\(`, python: r`\bif\b[^\n]*:` },
    alpha: {
      intro: { en: 'Programs that decide! `if` checks a condition and picks a path.', hi: 'Ab program khud decide karega! `if` condition check karke raasta chunta hai.' },
      done: { en: 'Your code can make decisions now.', hi: 'Ab tera code khud faisle le sakta hai.' },
    },
    sections: [
      {
        kind: 'text',
        body: '`if` runs a block of code only when its **condition** is true. `else` runs when it is false. Conditions usually compare values: `==` (equal), `!=` (not equal), `<`, `>`, `<=`, `>=`.',
      },
      {
        kind: 'code',
        title: 'if / else',
        code: {
          c: r`int marks = 72;

if (marks >= 40) {
    printf("Pass\n");
} else {
    printf("Fail\n");
}`,
          cpp: r`int marks = 72;

if (marks >= 40) {
    cout << "Pass" << endl;
} else {
    cout << "Fail" << endl;
}`,
          java: r`int marks = 72;

if (marks >= 40) {
    System.out.println("Pass");
} else {
    System.out.println("Fail");
}`,
          python: r`marks = 72

if marks >= 40:
    print("Pass")
else:
    print("Fail")`,
        },
        notes: {
          c: 'The condition goes in `( )`, the code to run in `{ }`.',
          cpp: 'The condition goes in `( )`, the code to run in `{ }`.',
          java: 'The condition goes in `( )`, the code to run in `{ }`.',
          python: 'A colon `:` starts the block, and the indentation (4 spaces) shows what is inside it.',
        },
      },
      {
        kind: 'code',
        title: 'Several choices',
        body: 'Conditions are checked from top to bottom. The **first** true one runs, the rest are skipped.',
        code: {
          c: r`int marks = 85;

if (marks >= 90) {
    printf("Grade A\n");
} else if (marks >= 75) {
    printf("Grade B\n");
} else if (marks >= 40) {
    printf("Grade C\n");
} else {
    printf("Fail\n");
}`,
          cpp: r`int marks = 85;

if (marks >= 90) {
    cout << "Grade A" << endl;
} else if (marks >= 75) {
    cout << "Grade B" << endl;
} else if (marks >= 40) {
    cout << "Grade C" << endl;
} else {
    cout << "Fail" << endl;
}`,
          java: r`int marks = 85;

if (marks >= 90) {
    System.out.println("Grade A");
} else if (marks >= 75) {
    System.out.println("Grade B");
} else if (marks >= 40) {
    System.out.println("Grade C");
} else {
    System.out.println("Fail");
}`,
          python: r`marks = 85

if marks >= 90:
    print("Grade A")
elif marks >= 75:
    print("Grade B")
elif marks >= 40:
    print("Grade C")
else:
    print("Fail")`,
        },
        notes: { python: 'Python spells "else if" as `elif`.' },
      },
      {
        kind: 'compare',
        title: 'Conditions in four languages',
        rows: [
          { label: 'Equal', values: { c: 'a == b', cpp: 'a == b', java: 'a == b  (text: a.equals(b))', python: 'a == b' } },
          { label: 'And', values: { c: 'a > 0 && b > 0', cpp: 'a > 0 && b > 0', java: 'a > 0 && b > 0', python: 'a > 0 and b > 0' } },
          { label: 'Or', values: { c: 'a < 0 || b < 0', cpp: 'a < 0 || b < 0', java: 'a < 0 || b < 0', python: 'a < 0 or b < 0' } },
          { label: 'Not', values: { c: '!done', cpp: '!done', java: '!done', python: 'not done' } },
          { label: 'Else if', values: { c: 'else if (...)', cpp: 'else if (...)', java: 'else if (...)', python: 'elif ...:' } },
        ],
      },
      {
        kind: 'mistakes',
        items: [
          { title: '`=` instead of `==`', body: '`if (x = 5)` *assigns* 5 and is always true. Compare with `==`.', langs: ['c', 'cpp'] },
          { title: 'A semicolon after the condition', body: '`if (x > 5);` ends the `if` right there, so the block below always runs.', langs: ['c', 'cpp', 'java'] },
          { title: 'Missing colon or indentation', body: 'Write `if x > 5:` and indent the lines inside by 4 spaces.', langs: ['python'] },
          { title: 'Comparing text with `==`', body: 'Use `a.equals(b)` to compare `String`s.', langs: ['java'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'conditions-1',
        title: 'Even or odd',
        prompt: 'Read a whole number. Print `even` if it is even, otherwise print `odd`.',
        starter: {
          c: r`#include <stdio.h>

int n;
scanf("%d", &n);
// print even or odd
`,
          cpp: r`#include <iostream>
using namespace std;

int n;
cin >> n;
// print even or odd
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int n = sc.nextInt();
// print even or odd
`,
          python: r`n = int(input())
# print even or odd
`,
        },
        tests: [
          { stdin: '4', expected: 'even' },
          { stdin: '7', expected: 'odd' },
          { stdin: '0', expected: 'even' },
          { stdin: '-3', expected: 'odd' },
        ],
        mustUse: { pattern: { c: r`\bif\b`, cpp: r`\bif\b`, java: r`\bif\b`, python: r`\bif\b` }, message: 'Use an `if` to choose what to print.' },
        hints: [
          { en: 'A number is even when the remainder after dividing by 2 is 0.', hi: 'Number even tab hota hai jab 2 se divide karne pe remainder 0 aaye.' },
          { en: 'Check `n % 2 == 0` in the `if`; print `odd` in the `else`.', hi: '`if` mein `n % 2 == 0` check kar; `else` mein `odd` print kar.' },
        ],
        solution: {
          c: r`#include <stdio.h>

int n;
scanf("%d", &n);
if (n % 2 == 0) {
    printf("even\n");
} else {
    printf("odd\n");
}`,
          cpp: r`#include <iostream>
using namespace std;

int n;
cin >> n;
if (n % 2 == 0) {
    cout << "even" << endl;
} else {
    cout << "odd" << endl;
}`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int n = sc.nextInt();
if (n % 2 == 0) {
    System.out.println("even");
} else {
    System.out.println("odd");
}`,
          python: r`n = int(input())
if n % 2 == 0:
    print("even")
else:
    print("odd")`,
        },
      },
    ],
    links: {
      c: [{ label: 'if statement (cppreference)', url: `${CPPREF}/c/language/if` }],
      cpp: [{ label: 'if statement (cppreference)', url: `${CPPREF}/cpp/language/if` }],
      java: [{ label: 'if-then-else (Java tutorial)', url: `${ORACLE}/nutsandbolts/if.html` }],
      python: [{ label: 'if statements (Python tutorial)', url: `${PYDOCS}/tutorial/controlflow.html#if-statements` }],
    },
  },

  // ------------------------------------------------------------------- 5. loops
  {
    id: 'loops',
    module: 'Basics',
    title: 'Loops',
    summary: 'Repeat code with for and while.',
    minutes: 8,
    keywords: ['loop', 'for', 'while', 'repeat', 'range', 'iterate', 'break', 'continue', 'times', 'table', 'infinite'],
    concept: { c: r`\b(for|while)\s*\(`, cpp: r`\b(for|while)\s*\(`, java: r`\b(for|while)\s*\(`, python: r`\b(for|while)\b[^\n]*:` },
    alpha: {
      intro: { en: 'Why write the same line 100 times when a loop can do it?', hi: 'Ek hi line 100 baar kyun likhni, jab loop ye kaam kar de?' },
      done: { en: 'Loops unlocked! Computers love repeating things.', hi: 'Loops aa gaye! Computer ko repeat karna bahut pasand hai.' },
    },
    sections: [
      {
        kind: 'text',
        body: 'A **loop** repeats code. Use `for` when you know how many times to repeat; use `while` to repeat *until* something changes.',
      },
      {
        kind: 'code',
        title: 'for: count from 1 to 5',
        code: {
          c: r`for (int i = 1; i <= 5; i++) {
    printf("%d\n", i);
}`,
          cpp: r`for (int i = 1; i <= 5; i++) {
    cout << i << endl;
}`,
          java: r`for (int i = 1; i <= 5; i++) {
    System.out.println(i);
}`,
          python: r`for i in range(1, 6):
    print(i)`,
        },
        notes: {
          c: 'Three parts: start (`int i = 1`), keep going while (`i <= 5`), step (`i++` adds 1).',
          cpp: 'Three parts: start (`int i = 1`), keep going while (`i <= 5`), step (`i++` adds 1).',
          java: 'Three parts: start (`int i = 1`), keep going while (`i <= 5`), step (`i++` adds 1).',
          python: '`range(1, 6)` gives 1, 2, 3, 4, 5 — the end number is **not** included.',
        },
      },
      {
        kind: 'code',
        title: 'while: halve until 1',
        body: 'How many times can 100 be halved (dropping decimals) before it reaches 1?',
        code: {
          c: r`int n = 100;
int steps = 0;

while (n > 1) {
    n = n / 2;
    steps++;
}
printf("%d steps\n", steps);`,
          cpp: r`int n = 100;
int steps = 0;

while (n > 1) {
    n = n / 2;
    steps++;
}
cout << steps << " steps" << endl;`,
          java: r`int n = 100;
int steps = 0;

while (n > 1) {
    n = n / 2;
    steps++;
}
System.out.println(steps + " steps");`,
          python: r`n = 100
steps = 0

while n > 1:
    n = n // 2
    steps += 1
print(steps, "steps")`,
        },
        notes: { python: 'Python has no `++`; write `steps += 1`.' },
      },
      {
        kind: 'compare',
        title: 'Loops in four languages',
        rows: [
          { label: 'Repeat 5 times', values: { c: 'for (int i = 0; i < 5; i++)', cpp: 'for (int i = 0; i < 5; i++)', java: 'for (int i = 0; i < 5; i++)', python: 'for i in range(5):' } },
          { label: 'While', values: { c: 'while (x > 0) { ... }', cpp: 'while (x > 0) { ... }', java: 'while (x > 0) { ... }', python: 'while x > 0:' } },
          { label: 'Stop the loop', values: { c: 'break;', cpp: 'break;', java: 'break;', python: 'break' } },
          { label: 'Skip to next round', values: { c: 'continue;', cpp: 'continue;', java: 'continue;', python: 'continue' } },
        ],
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Infinite loop', body: 'If the condition never becomes false (you forgot `n = n / 2`), the loop never ends. Press **Stop** to end it.' },
          { title: 'Off by one', body: '`i < 5` runs 0–4, `i <= 5` runs 0–5. Check where you start and stop.' },
          { title: 'A semicolon after `for (...)`', body: '`for (...);` repeats *nothing*, then runs the block once.', langs: ['c', 'cpp', 'java'] },
          { title: '`range` leaves out the end', body: '`range(1, 5)` is 1, 2, 3, 4.', langs: ['python'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'loops-1',
        title: 'Multiplication table',
        prompt: 'Read a number `n` and print its table from 1 to 10 in this format:\n\n```\n3 x 1 = 3\n3 x 2 = 6\n...\n3 x 10 = 30\n```',
        starter: {
          c: r`#include <stdio.h>

int n;
scanf("%d", &n);
// print the table of n
`,
          cpp: r`#include <iostream>
using namespace std;

int n;
cin >> n;
// print the table of n
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int n = sc.nextInt();
// print the table of n
`,
          python: r`n = int(input())
# print the table of n
`,
        },
        tests: [
          { stdin: '3', expected: table(3) },
          { stdin: '7', expected: table(7) },
        ],
        mustUse: { pattern: LOOP, message: 'Use a loop instead of writing ten print lines.' },
        hints: [
          { en: 'Loop `i` from 1 to 10 and print `n`, `i` and `n * i` each round.', hi: '`i` ko 1 se 10 tak loop kar, har baar `n`, `i` aur `n * i` print kar.' },
          { en: 'Watch the spaces: `3 x 1 = 3` has a space on both sides of `x` and `=`.', hi: 'Spaces dhyaan se: `3 x 1 = 3` mein `x` aur `=` ke dono taraf space hai.' },
        ],
        solution: {
          c: r`#include <stdio.h>

int n;
scanf("%d", &n);
for (int i = 1; i <= 10; i++) {
    printf("%d x %d = %d\n", n, i, n * i);
}`,
          cpp: r`#include <iostream>
using namespace std;

int n;
cin >> n;
for (int i = 1; i <= 10; i++) {
    cout << n << " x " << i << " = " << n * i << endl;
}`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int n = sc.nextInt();
for (int i = 1; i <= 10; i++) {
    System.out.println(n + " x " + i + " = " + n * i);
}`,
          python: r`n = int(input())
for i in range(1, 11):
    print(f"{n} x {i} = {n * i}")`,
        },
      },
    ],
    links: {
      c: [
        { label: 'for loop (cppreference)', url: `${CPPREF}/c/language/for` },
        { label: 'while loop (cppreference)', url: `${CPPREF}/c/language/while` },
      ],
      cpp: [
        { label: 'for loop (cppreference)', url: `${CPPREF}/cpp/language/for` },
        { label: 'while loop (cppreference)', url: `${CPPREF}/cpp/language/while` },
      ],
      java: [
        { label: 'for (Java tutorial)', url: `${ORACLE}/nutsandbolts/for.html` },
        { label: 'while (Java tutorial)', url: `${ORACLE}/nutsandbolts/while.html` },
      ],
      python: [{ label: 'for statements (Python tutorial)', url: `${PYDOCS}/tutorial/controlflow.html#for-statements` }],
    },
  },

  // --------------------------------------------------------------- 6. functions
  {
    id: 'functions',
    module: 'Basics',
    title: 'Functions',
    summary: 'Name a piece of code once and call it again and again.',
    minutes: 8,
    keywords: ['function', 'method', 'def', 'return', 'parameter', 'argument', 'call', 'void', 'reuse'],
    concept: {
      c: r`\b(int|void|double|char|float|bool)\s+\w+\s*\([^)]*\)\s*\{`,
      cpp: r`\b(int|void|double|char|float|bool|string|auto)\s+\w+\s*\([^)]*\)\s*\{`,
      java: r`\b(int|void|double|char|boolean|String)\s+\w+\s*\([^)]*\)\s*\{`,
      python: r`\bdef\s+\w+\s*\(`,
    },
    alpha: {
      intro: { en: 'Functions are reusable mini-programs. Name it once, call it anywhere.', hi: 'Function ek chhota program hai jo baar-baar kaam aata hai. Ek baar naam do, kahin bhi bulao.' },
      done: { en: "You're organising code like a pro now.", hi: 'Ab tu pro ki tarah code organise kar raha hai.' },
    },
    sections: [
      {
        kind: 'text',
        body: 'A **function** is a named piece of code. It can take inputs (**parameters**) and give back a result with **return**. Write it once, then *call* it whenever you need it.',
        byLang: {
          c: 'In a normal C file, functions are written outside `main()`. CodeBook places them there for you.',
          cpp: 'In a normal C++ file, functions are written outside `main()`. CodeBook places them there for you.',
          java: 'Java has no standalone functions: in a normal `.java` file they live inside a class as `static` methods. CodeBook\'s Java cells let you write them at the top level, like here.',
        },
      },
      {
        kind: 'code',
        title: 'Define and call',
        code: {
          c: r`int square(int x) {
    return x * x;
}

printf("%d\n", square(4));
printf("%d\n", square(9));`,
          cpp: r`int square(int x) {
    return x * x;
}

cout << square(4) << endl;
cout << square(9) << endl;`,
          java: r`int square(int x) {
    return x * x;
}

System.out.println(square(4));
System.out.println(square(9));`,
          python: r`def square(x):
    return x * x

print(square(4))
print(square(9))`,
        },
        notes: {
          c: '`int square(int x)`: returns an `int`, takes one `int` called `x`.',
          cpp: '`int square(int x)`: returns an `int`, takes one `int` called `x`.',
          java: '`int square(int x)`: returns an `int`, takes one `int` called `x`.',
          python: '`def` starts a function; the body is indented.',
        },
      },
      {
        kind: 'code',
        title: 'Two parameters, no return value',
        code: {
          c: r`void greet(const char *name, int times) {
    for (int i = 0; i < times; i++) {
        printf("Hello, %s!\n", name);
    }
}

greet("Ravi", 2);`,
          cpp: r`#include <string>
void greet(string name, int times) {
    for (int i = 0; i < times; i++) {
        cout << "Hello, " << name << "!" << endl;
    }
}

greet("Ravi", 2);`,
          java: r`void greet(String name, int times) {
    for (int i = 0; i < times; i++) {
        System.out.println("Hello, " + name + "!");
    }
}

greet("Ravi", 2);`,
          python: r`def greet(name, times):
    for _ in range(times):
        print(f"Hello, {name}!")

greet("Ravi", 2)`,
        },
        notes: {
          c: '`void` means the function gives nothing back. `const char *` is how C passes text.',
          cpp: '`void` means the function gives nothing back.',
          java: '`void` means the method gives nothing back.',
          python: 'A function without `return` gives back `None`.',
        },
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Printing instead of returning', body: 'A function that prints shows a value, but the caller cannot use it. `return` hands the value back.' },
          { title: 'Forgetting the brackets', body: '`square` is the function itself; `square(4)` calls it.' },
          { title: 'Missing return', body: 'A function declared to return `int` must `return` a value on every path.', langs: ['c', 'cpp', 'java'] },
          { title: 'Calling before defining', body: 'Python runs top to bottom: define the function before the line that calls it.', langs: ['python'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'functions-1',
        title: 'The bigger number',
        prompt: 'Write a function **`bigger`** that takes two whole numbers and *returns* the bigger one. Then read two numbers and print `bigger(a, b)`.',
        starter: {
          c: r`#include <stdio.h>

// write int bigger(int a, int b) here

int a, b;
scanf("%d %d", &a, &b);
`,
          cpp: r`#include <iostream>
using namespace std;

// write int bigger(int a, int b) here

int a, b;
cin >> a >> b;
`,
          java: r`import java.util.Scanner;

// write int bigger(int a, int b) here

Scanner sc = new Scanner(System.in);
int a = sc.nextInt();
int b = sc.nextInt();
`,
          python: r`# write def bigger(a, b): here

a, b = map(int, input().split())
`,
        },
        tests: [
          { stdin: '3 9', expected: '9' },
          { stdin: '12 5', expected: '12' },
          { stdin: '-1 -8', expected: '-1' },
        ],
        mustUse: {
          pattern: { c: r`\bint\s+bigger\s*\(`, cpp: r`\b(int|auto)\s+bigger\s*\(`, java: r`\bint\s+bigger\s*\(`, python: r`\bdef\s+bigger\s*\(` },
          message: 'Write a function named `bigger` and use it.',
        },
        hints: [
          { en: 'Inside `bigger`, use `if (a > b)` to decide which one to return.', hi: '`bigger` ke andar `if (a > b)` se decide kar ki kaunsa return karna hai.' },
          { en: 'After reading the numbers, print the result of `bigger(a, b)`.', hi: 'Numbers padhne ke baad `bigger(a, b)` ka result print kar.' },
        ],
        solution: {
          c: r`#include <stdio.h>

int bigger(int a, int b) {
    if (a > b) {
        return a;
    }
    return b;
}

int a, b;
scanf("%d %d", &a, &b);
printf("%d\n", bigger(a, b));`,
          cpp: r`#include <iostream>
using namespace std;

int bigger(int a, int b) {
    if (a > b) {
        return a;
    }
    return b;
}

int a, b;
cin >> a >> b;
cout << bigger(a, b) << endl;`,
          java: r`import java.util.Scanner;

int bigger(int a, int b) {
    if (a > b) {
        return a;
    }
    return b;
}

Scanner sc = new Scanner(System.in);
int a = sc.nextInt();
int b = sc.nextInt();
System.out.println(bigger(a, b));`,
          python: r`def bigger(a, b):
    if a > b:
        return a
    return b

a, b = map(int, input().split())
print(bigger(a, b))`,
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

  // ------------------------------------------------------------------ 7. arrays
  {
    id: 'arrays',
    module: 'Basics',
    title: 'Arrays & lists',
    summary: 'Keep many values in one variable, in order.',
    minutes: 8,
    keywords: ['array', 'list', 'vector', 'arraylist', 'index', 'element', 'length', 'size', 'append', 'push_back', 'largest', 'maximum'],
    concept: {
      c: r`\w+\s*\[\s*\d*\s*\]\s*(=|;)`,
      cpp: r`vector\s*<|\w+\s*\[\s*\d*\s*\]\s*(=|;)`,
      java: r`\[\]\s*\w+|ArrayList\s*<`,
      python: r`=\s*\[`,
    },
    alpha: {
      intro: { en: 'One variable, many values. Remember: counting starts at **0**!', hi: 'Ek variable, bahut saari values. Yaad rakh: ginti **0** se shuru hoti hai!' },
      done: { en: 'Arrays done! Now you can handle lots of data.', hi: 'Arrays ho gaye! Ab tu dher saara data sambhal sakta hai.' },
    },
    sections: [
      {
        kind: 'text',
        body: 'An **array** (in Python, a **list**) stores many values in order. Each value has an **index**: the first is at index `0`, the second at `1`, and so on.',
      },
      {
        kind: 'code',
        title: 'Create, read and loop',
        code: {
          c: r`int marks[] = {72, 85, 64, 90};
int count = 4;

printf("first: %d\n", marks[0]);
printf("last: %d\n", marks[count - 1]);

int total = 0;
for (int i = 0; i < count; i++) {
    total += marks[i];
}
printf("total: %d\n", total);`,
          cpp: r`#include <vector>
vector<int> marks = {72, 85, 64, 90};

cout << "first: " << marks[0] << endl;
cout << "last: " << marks.back() << endl;

int total = 0;
for (int m : marks) {
    total += m;
}
cout << "total: " << total << endl;`,
          java: r`int[] marks = {72, 85, 64, 90};

System.out.println("first: " + marks[0]);
System.out.println("last: " + marks[marks.length - 1]);

int total = 0;
for (int m : marks) {
    total += m;
}
System.out.println("total: " + total);`,
          python: r`marks = [72, 85, 64, 90]

print("first:", marks[0])
print("last:", marks[-1])

total = 0
for m in marks:
    total += m
print("total:", total)`,
        },
        notes: {
          c: 'A C array does not know its own size, so keep the count in a variable.',
          cpp: '`vector` is C++\'s growable array. `marks.size()` gives the count; `for (int m : marks)` visits each value.',
          java: '`marks.length` gives the count (no brackets). `for (int m : marks)` visits each value.',
          python: '`marks[-1]` is the last item; `len(marks)` gives the count.',
        },
      },
      {
        kind: 'code',
        title: 'Adding items',
        body: 'Lists that grow are handy when you don\'t know how many values there will be.',
        code: {
          c: r`int nums[10];
int n = 0;

nums[n++] = 5;
nums[n++] = 8;
printf("%d items, second is %d\n", n, nums[1]);`,
          cpp: r`#include <vector>
vector<int> nums;

nums.push_back(5);
nums.push_back(8);
cout << nums.size() << " items, second is " << nums[1] << endl;`,
          java: r`import java.util.ArrayList;

ArrayList<Integer> nums = new ArrayList<>();
nums.add(5);
nums.add(8);
System.out.println(nums.size() + " items, second is " + nums.get(1));`,
          python: r`nums = []
nums.append(5)
nums.append(8)
print(len(nums), "items, second is", nums[1])`,
        },
        notes: {
          c: 'C arrays have a fixed size. To "add", make the array big enough and keep a count.',
          java: 'Arrays have a fixed size; `ArrayList` grows. It holds `Integer`, not `int`.',
        },
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Index out of range', body: 'The last index is `count - 1`. C does not stop you (you get garbage or a crash); Java and Python stop with an error.' },
          { title: '`<=` in the loop', body: '`for (i = 0; i <= count; i++)` goes one past the end. Use `<`.', langs: ['c', 'cpp', 'java'] },
          { title: '`length`, `length()` or `size()`?', body: 'Arrays: `arr.length`. Strings: `s.length()`. ArrayList: `list.size()`.', langs: ['java'] },
          { title: 'Indexes start at 0', body: 'The first item is `a[0]`, not `a[1]`.' },
        ],
      },
      {
        kind: 'challenge',
        id: 'arrays-1',
        title: 'Find the largest',
        prompt: 'Read **5** whole numbers and print the largest one.\n\nInput `3 9 2 7 5` → output `9`.',
        starter: {
          c: r`#include <stdio.h>

int nums[5];
for (int i = 0; i < 5; i++) {
    scanf("%d", &nums[i]);
}
// find and print the largest
`,
          cpp: r`#include <iostream>
using namespace std;

int nums[5];
for (int i = 0; i < 5; i++) {
    cin >> nums[i];
}
// find and print the largest
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int[] nums = new int[5];
for (int i = 0; i < 5; i++) {
    nums[i] = sc.nextInt();
}
// find and print the largest
`,
          python: r`nums = list(map(int, input().split()))
# find and print the largest (try it with a loop!)
`,
        },
        tests: [
          { stdin: '3 9 2 7 5', expected: '9' },
          { stdin: '-4 -2 -9 -1 -7', expected: '-1' },
          { stdin: '10 10 3 4 1', expected: '10' },
        ],
        hints: [
          { en: 'Start with `best = nums[0]`, then compare every other number with `best`.', hi: '`best = nums[0]` se shuru kar, phir baaki har number ko `best` se compare kar.' },
          { en: 'Inside the loop: if a number is bigger than `best`, store it in `best`.', hi: 'Loop ke andar: agar koi number `best` se bada hai, to use `best` mein rakh de.' },
        ],
        solution: {
          c: r`#include <stdio.h>

int nums[5];
for (int i = 0; i < 5; i++) {
    scanf("%d", &nums[i]);
}
int best = nums[0];
for (int i = 1; i < 5; i++) {
    if (nums[i] > best) {
        best = nums[i];
    }
}
printf("%d\n", best);`,
          cpp: r`#include <iostream>
using namespace std;

int nums[5];
for (int i = 0; i < 5; i++) {
    cin >> nums[i];
}
int best = nums[0];
for (int i = 1; i < 5; i++) {
    if (nums[i] > best) {
        best = nums[i];
    }
}
cout << best << endl;`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int[] nums = new int[5];
for (int i = 0; i < 5; i++) {
    nums[i] = sc.nextInt();
}
int best = nums[0];
for (int i = 1; i < 5; i++) {
    if (nums[i] > best) {
        best = nums[i];
    }
}
System.out.println(best);`,
          python: r`nums = list(map(int, input().split()))
best = nums[0]
for x in nums:
    if x > best:
        best = x
print(best)`,
        },
      },
    ],
    links: {
      c: [{ label: 'Arrays (cppreference)', url: `${CPPREF}/c/language/array` }],
      cpp: [{ label: 'std::vector (cppreference)', url: `${CPPREF}/cpp/container/vector` }],
      java: [{ label: 'Arrays (Java tutorial)', url: `${ORACLE}/nutsandbolts/arrays.html` }],
      python: [{ label: 'Lists (Python tutorial)', url: `${PYDOCS}/tutorial/datastructures.html#more-on-lists` }],
    },
  },

  // ----------------------------------------------------------------- 8. strings
  {
    id: 'strings',
    module: 'Basics',
    title: 'Strings',
    summary: 'Work with text: length, characters, joining, comparing.',
    minutes: 8,
    keywords: ['string', 'text', 'char', 'character', 'length', 'strlen', 'concatenate', 'join', 'compare', 'strcmp', 'upper', 'reverse', 'word'],
    concept: {
      c: r`\b(strlen|strcpy|strcmp|strcat)\s*\(`,
      cpp: r`\bstring\b`,
      java: r`\bString\b`,
      python: r`len\s*\(|\.upper\s*\(|\.lower\s*\(|\[::-1\]`,
    },
    alpha: {
      intro: { en: "Text is everywhere: names, messages, passwords. Let's play with strings!", hi: 'Text har jagah hai: naam, messages, passwords. Chal strings se khelte hain!' },
      done: { en: 'Strings mastered — you finished the basics!', hi: 'Strings bhi ho gayi — tune basics poore kar liye!' },
    },
    sections: [
      {
        kind: 'text',
        body: 'A **string** is text: a sequence of characters. Like an array, each character has an index starting at `0`.',
        byLang: {
          c: 'C has no string type: a string is a `char` array that ends with a hidden `\'\\0\'` character. The functions in `<string.h>` (`strlen`, `strcpy`, `strcat`, `strcmp`) work with them.',
        },
      },
      {
        kind: 'code',
        title: 'Length, characters and joining',
        code: {
          c: r`#include <string.h>
char word[] = "coding";

printf("length: %d\n", (int)strlen(word));
printf("first: %c\n", word[0]);

char full[50] = "I love ";
strcat(full, word);
printf("%s\n", full);`,
          cpp: r`#include <string>
string word = "coding";

cout << "length: " << word.length() << endl;
cout << "first: " << word[0] << endl;

string full = "I love " + word;
cout << full << endl;`,
          java: r`String word = "coding";

System.out.println("length: " + word.length());
System.out.println("first: " + word.charAt(0));

String full = "I love " + word;
System.out.println(full);`,
          python: r`word = "coding"

print("length:", len(word))
print("first:", word[0])

full = "I love " + word
print(full)`,
        },
        notes: {
          c: '`strcat` appends to the first array, so it must have room (`full[50]`).',
          java: 'Use `charAt(i)` to get one character.',
        },
      },
      {
        kind: 'code',
        title: 'Compare and change case',
        code: {
          c: r`#include <string.h>
#include <ctype.h>
char a[] = "apple";
char b[] = "apple";

if (strcmp(a, b) == 0) {
    printf("same\n");
}
for (int i = 0; a[i] != '\0'; i++) {
    a[i] = toupper(a[i]);
}
printf("%s\n", a);`,
          cpp: r`#include <string>
#include <cctype>
string a = "apple";
string b = "apple";

if (a == b) {
    cout << "same" << endl;
}
for (char &c : a) {
    c = toupper(c);
}
cout << a << endl;`,
          java: r`String a = "apple";
String b = "apple";

if (a.equals(b)) {
    System.out.println("same");
}
System.out.println(a.toUpperCase());`,
          python: r`a = "apple"
b = "apple"

if a == b:
    print("same")
print(a.upper())`,
        },
        notes: {
          c: '`strcmp` returns 0 when the strings are equal. `==` would compare addresses, not text.',
          java: 'Always compare `String`s with `.equals()`, not `==`.',
          python: 'Strings can\'t be changed in place; `upper()` makes a new one.',
        },
      },
      {
        kind: 'compare',
        title: 'Strings in four languages',
        rows: [
          { label: 'Length', values: { c: 'strlen(s)', cpp: 's.length()', java: 's.length()', python: 'len(s)' } },
          { label: 'Character i', values: { c: 's[i]', cpp: 's[i]', java: 's.charAt(i)', python: 's[i]' } },
          { label: 'Join', values: { c: 'strcat(a, b)', cpp: 'a + b', java: 'a + b', python: 'a + b' } },
          { label: 'Equal?', values: { c: 'strcmp(a, b) == 0', cpp: 'a == b', java: 'a.equals(b)', python: 'a == b' } },
        ],
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Comparing with `==`', body: 'Use `a.equals(b)`; `==` checks whether they are the *same object*.', langs: ['java'] },
          { title: 'Assigning with `=`', body: 'You cannot write `name = "Ravi";` for a char array after it is declared. Use `strcpy(name, "Ravi");`.', langs: ['c'] },
          { title: 'No room for `\\0`', body: 'A 5-letter word needs `char w[6]`: one extra slot for the end marker.', langs: ['c'] },
          { title: 'Changing a character', body: '`s[0] = "X"` fails: strings can\'t be changed. Build a new string instead.', langs: ['python'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'strings-1',
        title: 'Backwards',
        prompt: 'Read one word and print it **backwards**.\n\nInput `hello` → output `olleh`.',
        starter: {
          c: r`#include <stdio.h>
#include <string.h>

char word[101];
scanf("%100s", word);
// print word backwards
`,
          cpp: r`#include <iostream>
#include <string>
using namespace std;

string word;
cin >> word;
// print word backwards
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
String word = sc.next();
// print word backwards
`,
          python: r`word = input()
# print word backwards
`,
        },
        tests: [
          { stdin: 'hello', expected: 'olleh' },
          { stdin: 'CodeBook', expected: 'kooBedoC' },
          { stdin: 'a', expected: 'a' },
        ],
        hints: [
          { en: 'Loop from the last index (`length - 1`) down to `0` and print each character.', hi: 'Last index (`length - 1`) se `0` tak ulta loop chala aur har character print kar.' },
          { en: 'Print the characters without new lines, then one new line at the end.', hi: 'Characters bina new line ke print kar, aur end mein ek new line.' },
        ],
        solution: {
          c: r`#include <stdio.h>
#include <string.h>

char word[101];
scanf("%100s", word);
for (int i = (int)strlen(word) - 1; i >= 0; i--) {
    putchar(word[i]);
}
printf("\n");`,
          cpp: r`#include <iostream>
#include <string>
using namespace std;

string word;
cin >> word;
for (int i = (int)word.length() - 1; i >= 0; i--) {
    cout << word[i];
}
cout << endl;`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
String word = sc.next();
for (int i = word.length() - 1; i >= 0; i--) {
    System.out.print(word.charAt(i));
}
System.out.println();`,
          python: r`word = input()
print(word[::-1])`,
        },
      },
    ],
    links: {
      c: [{ label: 'Null-terminated strings (cppreference)', url: `${CPPREF}/c/string/byte` }],
      cpp: [{ label: 'std::string (cppreference)', url: `${CPPREF}/cpp/string/basic_string` }],
      java: [{ label: 'Strings (Java tutorial)', url: `${ORACLE}/data/strings.html` }],
      python: [{ label: 'Text type str (Python docs)', url: `${PYDOCS}/library/stdtypes.html#text-sequence-type-str` }],
    },
  },
];

export const ALL_TOPICS: Topic[] = [...BASICS, ...NEXT_STEPS, ...DATA, ...MEMORY, ...OBJECTS];

/** Topics grouped by module, in course order. */
export const TOPIC_MODULES: Array<{ name: string; topics: Topic[] }> = ALL_TOPICS.reduce<Array<{ name: string; topics: Topic[] }>>((groups, topic) => {
  const last = groups[groups.length - 1];
  if (last && last.name === topic.module) last.topics.push(topic);
  else groups.push({ name: topic.module, topics: [topic] });
  return groups;
}, []);

export function topicById(id: string): Topic | undefined {
  return ALL_TOPICS.find((topic) => topic.id === id);
}
