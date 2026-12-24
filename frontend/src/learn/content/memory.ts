import type { Topic } from '../types';
import { CPPREF, JAVADOC, ORACLE, ORACLE_ESSENTIAL, PYDOCS, r } from './shared';

const MODULE = 'Memory & errors';

export const MEMORY: Topic[] = [
  // --------------------------------------------------------------- pointers
  {
    id: 'pointers',
    module: MODULE,
    title: 'Pointers & references',
    summary: 'Copy a value, or share the original: how functions change your variables.',
    minutes: 10,
    keywords: ['pointer', 'pointers', 'reference', 'references', 'address', 'ampersand', '&', '*', 'dereference', 'pass by value', 'pass by reference', 'call by reference', 'swap', 'alias', 'copy', 'share', 'nullptr', 'null'],
    concept: {
      c: r`int\s*\*|\*\s*\w+\s*=|&\w`,
      cpp: r`int\s*&|int\s*\*|\*\s*\w+\s*=`,
      java: r`\w+\s*\[\s*\d+\s*\]\s*=|\.clone\s*\(`,
      python: r`\w+\s*\[\s*\d+\s*\]\s*=|\.copy\s*\(|\bis\b`,
    },
    alpha: {
      intro: {
        en: 'When you pass a variable to a function, does it get a **copy** or the **real thing**? This page answers that.',
        hi: 'Function ko variable dete ho to use **copy** milti hai ya **asli cheez**? Ye page yahi samjhata hai.',
      },
      done: { en: 'Pointers make sense now! Most people find this hard. You did it.', hi: 'Pointers samajh aa gaye! Zyaadatar logon ko ye mushkil lagta hai. Tune kar dikhaya.' },
    },
    sections: [
      {
        kind: 'text',
        body: 'When you pass a number to a function, the function normally gets a **copy**. Changing the copy does not change your variable. To let a function change the **original**, you give it a way to reach the original itself.',
        byLang: {
          c: 'In C that way is a **pointer**: the *address* of a variable. `&x` gives the address of `x`; if `p` holds it, `*p` is `x` itself.',
          cpp: 'C++ has pointers like C, and also **references**: `int &x` is a second name for the caller\'s variable. References are simpler, so prefer them.',
          java: 'Java copies numbers, but arrays and objects are **shared**: the function gets the same array, not a new one. Java has no pointers you can touch.',
          python: 'Python passes the object itself. Numbers and text cannot change, so the function cannot change yours. Lists and dicts *can* change, and the change is shared.',
        },
      },
      {
        kind: 'code',
        title: 'Copy or share?',
        code: {
          c: r`void addTenCopy(int x) {
    x = x + 10;          // changes only the copy
}

void addTen(int *x) {
    *x = *x + 10;        // changes the original
}

int score = 5;
addTenCopy(score);
printf("after copy: %d\n", score);
addTen(&score);          // pass the address of score
printf("after pointer: %d\n", score);`,
          cpp: r`void addTenCopy(int x) {
    x = x + 10;          // changes only the copy
}

void addTen(int &x) {
    x = x + 10;          // x IS the caller's variable
}

int score = 5;
addTenCopy(score);
cout << "after copy: " << score << endl;
addTen(score);
cout << "after reference: " << score << endl;`,
          java: r`void addTenCopy(int x) {
    x = x + 10;           // changes only the copy
}

void addTen(int[] box) {
    box[0] = box[0] + 10; // changes the shared array
}

int score = 5;
addTenCopy(score);
System.out.println("after copy: " + score);

int[] box = {score};
addTen(box);
System.out.println("after array: " + box[0]);`,
          python: r`def add_ten_copy(x):
    x = x + 10  # makes a new number; the caller never sees it

def add_ten(box):
    box[0] = box[0] + 10  # changes the shared list

score = 5
add_ten_copy(score)
print("after copy:", score)

box = [score]
add_ten(box)
print("after list:", box[0])`,
        },
        notes: {
          c: '`int *x` means "x holds the address of an int". Inside, `*x` reaches the int it points to.',
          cpp: 'With a reference the call looks normal (`addTen(score)`), but the function can change `score`.',
          java: 'To get changed values back, Java code usually **returns** them, or keeps them in an object.',
          python: 'Python code usually just **returns** the new value: `score = add_ten(score)`.',
        },
      },
      {
        kind: 'code',
        title: 'Two names, one thing',
        code: {
          c: r`int x = 42;
int *p = &x;         // p holds the address of x

printf("x  = %d\n", x);
printf("*p = %d\n", *p);

*p = 7;              // change x through p
printf("x is now %d\n", x);
printf("p points to x? %s\n", p == &x ? "yes" : "no");`,
          cpp: r`int x = 42;
int *p = &x;         // p holds the address of x
int &alias = x;      // alias is another name for x

cout << "x  = " << x << endl;
cout << "*p = " << *p << endl;

*p = 7;              // change x through p
cout << "x is now " << x << endl;
alias = 100;         // change x through the reference
cout << "x is now " << x << endl;`,
          java: r`int[] a = {1, 2, 3};
int[] b = a;           // b and a are the SAME array
b[0] = 99;
System.out.println("a[0] = " + a[0]);

int[] c = a.clone();   // a real copy
c[1] = 50;
System.out.println("a[1] = " + a[1]);
System.out.println("c[1] = " + c[1]);`,
          python: r`a = [1, 2, 3]
b = a          # b and a are the SAME list
b[0] = 99
print("a[0] =", a[0])

c = a.copy()   # a real copy
c[1] = 50
print("a[1] =", a[1])
print("c[1] =", c[1])
print(a is b, a is c)`,
        },
        notes: {
          c: '`printf("%p", (void *)p)` prints the address itself: a big number that changes from run to run.',
          java: '`=` on arrays and objects copies the *reference*, not the contents.',
          python: '`is` asks "the very same object?"; `==` asks "equal contents?".',
        },
      },
      {
        kind: 'compare',
        title: 'Changing the caller\'s variable',
        rows: [
          { label: 'Function', values: { c: 'void f(int *x) { *x = 1; }', cpp: 'void f(int &x) { x = 1; }', java: 'void f(int[] x) { x[0] = 1; }', python: 'def f(x):\n    x[0] = 1' } },
          { label: 'Call', values: { c: 'f(&n);', cpp: 'f(n);', java: 'f(arr);', python: 'f(items)' } },
          { label: 'Address / reference', values: { c: '&n', cpp: '&n  (or a reference)', java: '(hidden)', python: '(hidden)' } },
          { label: 'Nothing', values: { c: 'NULL', cpp: 'nullptr', java: 'null', python: 'None' } },
        ],
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Forgetting `&` in the call', body: 'If the function wants `int *`, pass `&score`, not `score`.', langs: ['c'] },
          { title: 'Using an empty pointer', body: 'A pointer that is `NULL` (or never set) points nowhere. Using `*p` then crashes with a *segmentation fault*.', langs: ['c', 'cpp'] },
          { title: 'Pointing at a dead local', body: 'Never return the address of a local variable: it is gone once the function ends.', langs: ['c', 'cpp'] },
          { title: 'Surprise sharing', body: '`b = a` does not copy an array or list; both names see every change. Copy on purpose when you need two.', langs: ['java', 'python'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'pointers-1',
        title: 'Swap two numbers',
        prompt: 'Read two numbers `x` and `y`. Write a **function** that swaps them, call it, then print `x y`.\n\nInput `3 8` → output `8 3`.\n\n- C: `void swapValues(int *a, int *b)`\n- C++: `void swapValues(int &a, int &b)`\n- Java: numbers cannot be shared, so swap the two cells of an array: `void swapPair(int[] pair)`\n- Python: return both, swapped, and catch them: `x, y = swap(x, y)`',
        starter: {
          c: r`#include <stdio.h>

// write void swapValues(int *a, int *b) here

int x, y;
scanf("%d %d", &x, &y);
// call swapValues, then print x and y
`,
          cpp: r`#include <iostream>
using namespace std;

// write void swapValues(int &a, int &b) here

int x, y;
cin >> x >> y;
// call swapValues, then print x and y
`,
          java: r`import java.util.Scanner;

// write void swapPair(int[] pair) here

Scanner sc = new Scanner(System.in);
int[] pair = {sc.nextInt(), sc.nextInt()};
// call swapPair, then print pair[0] and pair[1]
`,
          python: r`# write swap(a, b) here: it returns the two values swapped

x, y = map(int, input().split())
# x, y = swap(x, y), then print them
`,
        },
        tests: [
          { stdin: '3 8', expected: '8 3' },
          { stdin: '-1 5', expected: '5 -1' },
          { stdin: '7 7', expected: '7 7' },
        ],
        mustUse: {
          pattern: {
            c: r`void\s+\w+\s*\(\s*int\s*\*`,
            cpp: r`void\s+\w+\s*\(\s*int\s*&`,
            java: r`void\s+\w+\s*\(\s*int\s*\[\s*\]`,
            python: r`def\s+\w+`,
          },
          message: 'Do the swap inside a function that takes pointers (C), references (C++), an array (Java), or returns both values (Python).',
        },
        hints: [
          { en: 'Swapping needs a spare variable: `temp = a; a = b; b = temp;` (with `*a`, `*b` in C).', hi: 'Swap ke liye ek extra variable chahiye: `temp = a; a = b; b = temp;` (C mein `*a`, `*b` ke saath).' },
          { en: 'C: call it with addresses, `swapValues(&x, &y)`. Python: `return b, a`.', hi: 'C: addresses ke saath call kar, `swapValues(&x, &y)`. Python: `return b, a`.' },
        ],
        solution: {
          c: r`#include <stdio.h>

void swapValues(int *a, int *b) {
    int temp = *a;
    *a = *b;
    *b = temp;
}

int x, y;
scanf("%d %d", &x, &y);
swapValues(&x, &y);
printf("%d %d\n", x, y);`,
          cpp: r`#include <iostream>
using namespace std;

void swapValues(int &a, int &b) {
    int temp = a;
    a = b;
    b = temp;
}

int x, y;
cin >> x >> y;
swapValues(x, y);
cout << x << " " << y << endl;`,
          java: r`import java.util.Scanner;

void swapPair(int[] pair) {
    int temp = pair[0];
    pair[0] = pair[1];
    pair[1] = temp;
}

Scanner sc = new Scanner(System.in);
int[] pair = {sc.nextInt(), sc.nextInt()};
swapPair(pair);
System.out.println(pair[0] + " " + pair[1]);`,
          python: r`def swap(a, b):
    return b, a

x, y = map(int, input().split())
x, y = swap(x, y)
print(x, y)`,
        },
      },
    ],
    links: {
      c: [{ label: 'Pointers (cppreference)', url: `${CPPREF}/c/language/pointer` }],
      cpp: [
        { label: 'References (cppreference)', url: `${CPPREF}/cpp/language/reference` },
        { label: 'Pointers (cppreference)', url: `${CPPREF}/cpp/language/pointer` },
      ],
      java: [{ label: 'Passing information to a method (Java tutorial)', url: `${ORACLE}/javaOO/arguments.html` }],
      python: [{ label: 'Call by reference? (Python FAQ)', url: `${PYDOCS}/faq/programming.html#how-do-i-write-a-function-with-output-parameters-call-by-reference` }],
    },
  },

  // ----------------------------------------------------------------- memory
  {
    id: 'memory',
    module: MODULE,
    title: 'Dynamic memory',
    summary: 'Make room for as many values as you need, decided while the program runs.',
    minutes: 9,
    keywords: ['malloc', 'calloc', 'realloc', 'free', 'new', 'delete', 'heap', 'dynamic', 'dynamic memory', 'dynamic array', 'memory leak', 'vector', 'arraylist', 'list', 'append', 'push_back', 'resize', 'grow'],
    concept: {
      c: r`\b(malloc|calloc|realloc)\s*\(`,
      cpp: r`\bvector\s*<|\bnew\s+\w+`,
      java: r`\bnew\s+int\s*\[|ArrayList\s*<`,
      python: r`\.append\s*\(|\[\s*int\s*\(|for\s+\w+\s+in\s+input\s*\(\s*\)\.split`,
    },
    alpha: {
      intro: {
        en: 'What if you do not know how many numbers are coming until the program runs? Then you ask for memory on the spot!',
        hi: 'Agar program chalne tak pata hi na ho ki kitne numbers aayenge? Tab memory wahin maang lete hain!',
      },
      done: { en: 'Your arrays can grow now. Nice and flexible!', hi: 'Ab tere arrays bade ho sakte hain. Badhiya aur flexible!' },
    },
    sections: [
      {
        kind: 'text',
        body: 'A plain array has a fixed size. Often you only learn the size while the program runs ("how many students?"), or the list keeps growing. Then you ask for memory **at run time**.',
        byLang: {
          c: 'C gives you raw memory: `malloc(n * sizeof(int))` returns room for `n` ints, `realloc` makes it bigger, and you must hand it back with `free` when you are done.',
          cpp: 'In C++ use `vector`: it gets memory, grows with `push_back`, and gives the memory back by itself. (`new` and `delete` exist, but `vector` is safer.)',
          java: 'Java makes arrays of any size with `new int[n]`, and `ArrayList` grows as you add. The garbage collector frees memory for you.',
          python: 'Python lists grow by themselves with `append`, and Python frees memory for you.',
        },
      },
      {
        kind: 'code',
        title: 'Size decided at run time',
        stdin: '4\n10 20 30 40',
        code: {
          c: r`#include <stdlib.h>

int n;
scanf("%d", &n);

int *marks = malloc(n * sizeof(int));   // room for n ints
int sum = 0;
for (int i = 0; i < n; i++) {
    scanf("%d", &marks[i]);
    sum += marks[i];
}
printf("%d marks, average %d\n", n, sum / n);
free(marks);                            // give the memory back`,
          cpp: r`#include <vector>

int n;
cin >> n;

vector<int> marks(n);                   // n ints, all 0
int sum = 0;
for (int i = 0; i < n; i++) {
    cin >> marks[i];
    sum += marks[i];
}
cout << n << " marks, average " << sum / n << endl;`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int n = sc.nextInt();

int[] marks = new int[n];               // size chosen at run time
int sum = 0;
for (int i = 0; i < n; i++) {
    marks[i] = sc.nextInt();
    sum += marks[i];
}
System.out.println(n + " marks, average " + sum / n);`,
          python: r`n = int(input())
marks = [int(x) for x in input().split()]
print(n, "marks, average", sum(marks) // n)`,
        },
        notes: {
          c: '`malloc` returns `NULL` when there is no memory left; real programs check for that.',
          cpp: '`vector<int> marks(n)` makes `n` zeros. `marks.size()` tells you how many there are.',
        },
      },
      {
        kind: 'code',
        title: 'Growing as you go',
        code: {
          c: r`#include <stdlib.h>

int capacity = 2;
int count = 0;
int *items = malloc(capacity * sizeof(int));

for (int value = 1; value <= 5; value++) {
    if (count == capacity) {             // full? double the room
        capacity = capacity * 2;
        items = realloc(items, capacity * sizeof(int));
        printf("grew to %d\n", capacity);
    }
    items[count] = value * value;
    count++;
}
for (int i = 0; i < count; i++) {
    printf("%d ", items[i]);
}
printf("\n");
free(items);`,
          cpp: r`#include <vector>

vector<int> items;
for (int value = 1; value <= 5; value++) {
    items.push_back(value * value);     // grows by itself
}
cout << "size: " << items.size() << endl;
for (int x : items) cout << x << " ";
cout << endl;

items.pop_back();                       // remove the last one
cout << "after pop_back: " << items.size() << endl;`,
          java: r`import java.util.ArrayList;

ArrayList<Integer> items = new ArrayList<>();
for (int value = 1; value <= 5; value++) {
    items.add(value * value);           // grows by itself
}
System.out.println("size: " + items.size());
System.out.println(items);

items.remove(items.size() - 1);         // remove the last one
System.out.println("after remove: " + items.size());`,
          python: r`items = []
for value in range(1, 6):
    items.append(value * value)  # grows by itself
print("size:", len(items))
print(items)

items.pop()  # remove the last one
print("after pop:", len(items))`,
        },
        notes: {
          c: 'This is what `vector` and `ArrayList` do inside: when full, get a bigger block and move everything.',
          java: '`ArrayList` holds objects, so write `ArrayList<Integer>`, not `ArrayList<int>`.',
        },
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Forgetting `free`', body: 'Memory from `malloc` stays taken until you `free` it. Forgetting is a *memory leak*.', langs: ['c'] },
          { title: 'Using memory after `free`', body: 'After `free(p)`, `p` points at memory you no longer own. Set it to `NULL` and do not use it.', langs: ['c'] },
          { title: 'Forgetting `sizeof`', body: '`malloc(n)` is `n` **bytes**, not `n` ints. Write `malloc(n * sizeof(int))`.', langs: ['c'] },
          { title: '`new` without `delete`', body: 'Every `new` needs a `delete` (and `new[]` a `delete[]`). Using `vector` avoids this completely.', langs: ['cpp'] },
          { title: 'Index past the end', body: 'A list of size `n` has positions `0` to `n - 1`. Grow it (`append`, `add`, `push_back`) instead of writing past the end.' },
        ],
      },
      {
        kind: 'challenge',
        id: 'memory-1',
        title: 'Print it backwards',
        prompt: 'Read `n`, then `n` numbers. Store them in memory you make **at run time** (with `malloc` in C, a `vector` or `new int[n]` in C++, `new int[n]` in Java, a list in Python), then print them in **reverse** order.\n\nInput:\n```\n4\n1 2 3 4\n```\nOutput `4 3 2 1`.',
        starter: {
          c: r`#include <stdio.h>
#include <stdlib.h>

int n;
scanf("%d", &n);
// make room for n ints, read them, print them backwards, free the memory
`,
          cpp: r`#include <iostream>
using namespace std;

int n;
cin >> n;
// make room for n ints, read them, print them backwards
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int n = sc.nextInt();
// make an array of n ints, read them, print them backwards
`,
          python: r`n = int(input())
# read the n numbers into a list, then print them backwards
`,
        },
        tests: [
          { stdin: '4\n1 2 3 4', expected: '4 3 2 1' },
          { stdin: '1\n42', expected: '42' },
          { stdin: '6\n5 -3 8 0 2 9', expected: '9 2 0 8 -3 5' },
        ],
        mustUse: {
          pattern: { c: r`\b(malloc|calloc)\s*\(`, cpp: r`\bnew\s+int|\bvector\s*<`, java: r`\bnew\s+int\s*\[`, python: '' },
          message: 'Make the room at run time: `malloc` (C), `vector` or `new int[n]` (C++), `new int[n]` (Java).',
        },
        hints: [
          { en: 'Read all `n` numbers first. Then loop **down**: `i` from `n - 1` to `0`.', hi: 'Pehle saare `n` numbers padh. Phir loop **ulta** chala: `i` `n - 1` se `0` tak.' },
          { en: 'Python: `nums[::-1]` is the list backwards; `print(*nums[::-1])` prints it with spaces.', hi: 'Python: `nums[::-1]` list ko ulta deta hai; `print(*nums[::-1])` spaces ke saath print karta hai.' },
        ],
        solution: {
          c: r`#include <stdio.h>
#include <stdlib.h>

int n;
scanf("%d", &n);
int *nums = malloc(n * sizeof(int));
for (int i = 0; i < n; i++) {
    scanf("%d", &nums[i]);
}
for (int i = n - 1; i >= 0; i--) {
    printf("%d ", nums[i]);
}
printf("\n");
free(nums);`,
          cpp: r`#include <iostream>
#include <vector>
using namespace std;

int n;
cin >> n;
vector<int> nums(n);
for (int i = 0; i < n; i++) {
    cin >> nums[i];
}
for (int i = n - 1; i >= 0; i--) {
    cout << nums[i] << " ";
}
cout << endl;`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int n = sc.nextInt();
int[] nums = new int[n];
for (int i = 0; i < n; i++) {
    nums[i] = sc.nextInt();
}
for (int i = n - 1; i >= 0; i--) {
    System.out.print(nums[i] + " ");
}
System.out.println();`,
          python: r`n = int(input())
nums = input().split()
print(*nums[::-1])`,
        },
      },
    ],
    links: {
      c: [
        { label: 'malloc (cppreference)', url: `${CPPREF}/c/memory/malloc` },
        { label: 'free (cppreference)', url: `${CPPREF}/c/memory/free` },
      ],
      cpp: [
        { label: 'std::vector (cppreference)', url: `${CPPREF}/cpp/container/vector` },
        { label: 'new expression (cppreference)', url: `${CPPREF}/cpp/language/new` },
      ],
      java: [{ label: 'java.util.ArrayList (your JDK)', url: `${JAVADOC}/java/util/ArrayList.html` }],
      python: [{ label: 'More on lists (Python tutorial)', url: `${PYDOCS}/tutorial/datastructures.html#more-on-lists` }],
    },
  },

  // ----------------------------------------------------------------- errors
  {
    id: 'errors',
    module: MODULE,
    title: 'Handling errors',
    summary: 'Bad input, impossible maths: catch the problem instead of crashing.',
    minutes: 9,
    keywords: ['error', 'errors', 'exception', 'exceptions', 'try', 'catch', 'except', 'throw', 'raise', 'finally', 'crash', 'invalid input', 'valueerror', 'numberformatexception', 'divide by zero', 'zerodivisionerror', 'error handling', 'return code'],
    concept: { c: r`!=\s*1\s*\)|return\s+0\s*;\s*//\s*failed|if\s*\(\s*!?\s*\w+\s*\(`, cpp: r`\btry\s*\{|\bcatch\s*\(|\bthrow\b`, java: r`\btry\s*\{|\bcatch\s*\(|\bthrow\b`, python: r`\btry\s*:|\bexcept\b|\braise\b` },
    alpha: {
      intro: {
        en: 'Users type weird things. Files go missing. Good programs expect trouble and handle it calmly!',
        hi: 'Users ajeeb cheezein type karte hain. Files gayab ho jaati hain. Achhe programs mushkil ke liye tayyar rehte hain!',
      },
      done: { en: 'Your programs can survive bad input now. Very professional!', hi: 'Ab tere programs galat input jhel sakte hain. Ekdum professional!' },
    },
    sections: [
      {
        kind: 'text',
        body: 'Things go wrong at run time: the user types `abc` where you wanted a number, or asks you to divide by zero. Instead of crashing, a program can **detect** the problem and **handle** it: print a friendly message, ask again, or use a default.',
        byLang: {
          c: 'C has no exceptions. Functions **return a code** that says if they worked: `scanf` returns how many values it read, and your own functions can return `0` for "failed".',
          cpp: 'C++ uses **exceptions**: code that hits a problem does `throw`, and the nearest `try { } catch { }` around it handles it.',
          java: 'Java uses **exceptions**: `throw` signals a problem, `try { } catch { }` handles it, and `finally { }` always runs.',
          python: 'Python uses **exceptions**: `raise` signals a problem, `try:` / `except:` handles it, and `finally:` always runs.',
        },
      },
      {
        kind: 'code',
        title: 'Bad input',
        stdin: 'abc',
        code: {
          c: r`int age;
if (scanf("%d", &age) != 1) {     // scanf returns how many it read
    printf("that is not a number\n");
} else {
    printf("age is %d\n", age);
}`,
          cpp: r`#include <string>
#include <stdexcept>

string text;
cin >> text;
try {
    int age = stoi(text);         // throws if text is not a number
    cout << "age is " << age << endl;
} catch (const invalid_argument &e) {
    cout << "that is not a number" << endl;
}`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
String text = sc.next();
try {
    int age = Integer.parseInt(text);   // throws if text is not a number
    System.out.println("age is " + age);
} catch (NumberFormatException e) {
    System.out.println("that is not a number");
}`,
          python: r`text = input()
try:
    age = int(text)  # raises ValueError if text is not a number
    print("age is", age)
except ValueError:
    print("that is not a number")`,
        },
        notes: {
          c: 'Change the input to `21` and run again to see the other branch.',
          cpp: 'Change the input to `21` and run again to see the other branch.',
          java: 'Change the input to `21` and run again to see the other branch.',
          python: 'Change the input to `21` and run again to see the other branch.',
        },
      },
      {
        kind: 'code',
        title: 'Signalling your own error',
        code: {
          c: r`// C has no exceptions: return a code that says if it worked
int safeDivide(int a, int b, int *result) {
    if (b == 0) {
        return 0;                // failed
    }
    *result = a / b;
    return 1;                    // worked
}

int answer;
if (safeDivide(10, 2, &answer)) {
    printf("10 / 2 = %d\n", answer);
}
if (!safeDivide(1, 0, &answer)) {
    printf("error: cannot divide by zero\n");
}`,
          cpp: r`#include <stdexcept>

int safeDivide(int a, int b) {
    if (b == 0) {
        throw runtime_error("cannot divide by zero");
    }
    return a / b;
}

try {
    cout << "10 / 2 = " << safeDivide(10, 2) << endl;
    cout << safeDivide(1, 0) << endl;
    cout << "never printed" << endl;
} catch (const runtime_error &e) {
    cout << "error: " << e.what() << endl;
}`,
          java: r`int safeDivide(int a, int b) {
    if (b == 0) {
        throw new IllegalArgumentException("cannot divide by zero");
    }
    return a / b;
}

try {
    System.out.println("10 / 2 = " + safeDivide(10, 2));
    System.out.println(safeDivide(1, 0));
    System.out.println("never printed");
} catch (IllegalArgumentException e) {
    System.out.println("error: " + e.getMessage());
} finally {
    System.out.println("finally always runs");
}`,
          python: r`def safe_divide(a, b):
    if b == 0:
        raise ValueError("cannot divide by zero")
    return a // b

try:
    print("10 / 2 =", safe_divide(10, 2))
    print(safe_divide(1, 0))
    print("never printed")
except ValueError as e:
    print("error:", e)
finally:
    print("finally always runs")`,
        },
        notes: {
          cpp: 'When `throw` runs, the rest of the `try` block is skipped and the matching `catch` runs.',
          java: 'When `throw` runs, the rest of the `try` block is skipped and the matching `catch` runs.',
          python: 'When `raise` runs, the rest of the `try` block is skipped and the matching `except` runs.',
        },
      },
      {
        kind: 'compare',
        title: 'Errors in four languages',
        rows: [
          { label: 'Signal a problem', values: { c: 'return 0;  (a code)', cpp: 'throw runtime_error("...");', java: 'throw new IllegalArgumentException("...");', python: 'raise ValueError("...")' } },
          { label: 'Handle it', values: { c: 'if (!f(...)) { ... }', cpp: 'try { ... }\ncatch (const exception &e) { ... }', java: 'try { ... }\ncatch (Exception e) { ... }', python: 'try:\n    ...\nexcept ValueError as e:\n    ...' } },
          { label: 'The message', values: { c: '(you print it)', cpp: 'e.what()', java: 'e.getMessage()', python: 'str(e)' } },
          { label: 'Always run', values: { c: '(no keyword)', cpp: '(no finally)', java: 'finally { ... }', python: 'finally:' } },
        ],
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Catching everything silently', body: 'An empty `catch` / `except` hides real bugs. Catch the error you expect, and print something useful.' },
          { title: 'Ignoring return codes', body: '`scanf`, `fopen` and `malloc` tell you when they fail. Check what they return.', langs: ['c'] },
          { title: 'Dividing whole numbers by zero', body: 'In C and C++ integer division by zero is not an exception: the program just crashes. Check `b == 0` first.', langs: ['c', 'cpp'] },
          { title: 'Wrong error name', body: '`except ValueEror:` is itself an error. Copy the name from the traceback you saw.', langs: ['python'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'errors-1',
        title: 'Safe division',
        prompt: 'Read two whole numbers `a` and `b` and print `a / b` (a whole-number division). If `b` is 0, print `cannot divide by zero` instead of crashing.\n\nInput `7 2` → output `3`. Input `5 0` → output `cannot divide by zero`.\n\nIn C++, Java and Python, try to do it with an exception (`throw`/`raise` and `catch`/`except`).',
        starter: {
          c: r`#include <stdio.h>

int a, b;
scanf("%d %d", &a, &b);
// print a / b, or "cannot divide by zero"
`,
          cpp: r`#include <iostream>
using namespace std;

int a, b;
cin >> a >> b;
// print a / b, or "cannot divide by zero"
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int a = sc.nextInt();
int b = sc.nextInt();
// print a / b, or "cannot divide by zero"
`,
          python: r`a, b = map(int, input().split())
# print a // b, or "cannot divide by zero"
`,
        },
        tests: [
          { stdin: '7 2', expected: '3' },
          { stdin: '5 0', expected: 'cannot divide by zero' },
          { stdin: '12 4', expected: '3' },
          { stdin: '9 -3', expected: '-3' },
        ],
        hints: [
          {
            en: 'Java throws `ArithmeticException` and Python raises `ZeroDivisionError` when you divide by 0: catch them.',
            hi: 'Java 0 se divide karne pe `ArithmeticException` throw karta hai aur Python `ZeroDivisionError`: unhe catch kar.',
          },
          {
            en: 'C and C++ do not throw for this: check `if (b == 0)` (in C++ you can `throw runtime_error(...)` yourself and catch it).',
            hi: 'C aur C++ isme throw nahi karte: `if (b == 0)` check kar (C++ mein khud `throw runtime_error(...)` karke catch kar sakta hai).',
          },
        ],
        solution: {
          c: r`#include <stdio.h>

int a, b;
scanf("%d %d", &a, &b);
if (b == 0) {
    printf("cannot divide by zero\n");
} else {
    printf("%d\n", a / b);
}`,
          cpp: r`#include <iostream>
#include <stdexcept>
using namespace std;

int divide(int a, int b) {
    if (b == 0) {
        throw runtime_error("cannot divide by zero");
    }
    return a / b;
}

int a, b;
cin >> a >> b;
try {
    cout << divide(a, b) << endl;
} catch (const runtime_error &e) {
    cout << e.what() << endl;
}`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int a = sc.nextInt();
int b = sc.nextInt();
try {
    System.out.println(a / b);
} catch (ArithmeticException e) {
    System.out.println("cannot divide by zero");
}`,
          python: r`a, b = map(int, input().split())
try:
    print(a // b)
except ZeroDivisionError:
    print("cannot divide by zero")`,
        },
      },
    ],
    links: {
      c: [{ label: 'scanf and its return value (cppreference)', url: `${CPPREF}/c/io/fscanf` }],
      cpp: [
        { label: 'Exceptions (cppreference)', url: `${CPPREF}/cpp/language/exceptions` },
        { label: 'try / catch (cppreference)', url: `${CPPREF}/cpp/language/try` },
      ],
      java: [{ label: 'Exceptions (Java tutorial)', url: `${ORACLE_ESSENTIAL}/exceptions/index.html` }],
      python: [{ label: 'Errors and exceptions (Python tutorial)', url: `${PYDOCS}/tutorial/errors.html` }],
    },
  },

  // ------------------------------------------------------------------ files
  {
    id: 'files',
    module: MODULE,
    title: 'Files',
    summary: 'Save text to a file and read it back, so data outlives the program.',
    minutes: 9,
    keywords: ['file', 'files', 'read file', 'write file', 'save', 'load', 'fopen', 'fclose', 'fprintf', 'fgets', 'fstream', 'ofstream', 'ifstream', 'getline', 'open', 'with open', 'readline', 'append', 'files.readalllines', 'filewriter', 'bufferedreader', 'txt'],
    concept: {
      c: r`\bfopen\s*\(`,
      cpp: r`\b[io]?fstream\s+\w+`,
      java: r`\bFiles\.|FileWriter|FileReader|PrintWriter|BufferedReader`,
      python: r`\bopen\s*\(`,
    },
    alpha: {
      intro: {
        en: 'Variables vanish when the program ends. Files stay! Let us save something and read it back.',
        hi: 'Program khatam hote hi variables gayab ho jaate hain. Files bachi rehti hain! Chal, kuch save karke wapas padhte hain.',
      },
      done: { en: 'Your programs can remember things now. Files unlocked!', hi: 'Ab tere programs cheezein yaad rakh sakte hain. Files unlock!' },
    },
    sections: [
      {
        kind: 'text',
        body: 'Working with a file has three steps: **open** it (for writing `"w"`, reading `"r"`, or adding to the end `"a"`), **write or read**, and **close** it. Writing with `"w"` creates the file, or empties it if it already exists.\n\nThe examples here write small files next to your notebooks and delete them at the end, so they leave nothing behind.',
        byLang: {
          c: 'In C, `fopen` gives you a `FILE *`. Write with `fprintf`, read with `fgets` or `fscanf`, and finish with `fclose`.',
          cpp: 'In C++ use `ofstream` to write and `ifstream` to read (from `<fstream>`). They work just like `cout` and `cin`.',
          java: 'In Java, `java.nio.file.Files` reads and writes a whole file in one call. File work can fail, so it goes inside `try { } catch (IOException e) { }`.',
          python: 'In Python, `with open(...) as f:` opens the file and closes it for you at the end of the block.',
        },
      },
      {
        kind: 'code',
        title: 'Write, then read back',
        code: {
          c: r`FILE *out = fopen("learn_demo.txt", "w");
fprintf(out, "apples: %d\n", 3);
fprintf(out, "mangoes: %d\n", 5);
fclose(out);

FILE *in = fopen("learn_demo.txt", "r");
char line[100];
while (fgets(line, sizeof line, in) != NULL) {
    printf("read: %s", line);
}
fclose(in);
remove("learn_demo.txt");    // tidy up`,
          cpp: r`#include <fstream>
#include <string>
#include <cstdio>

ofstream out;
out.open("learn_demo.txt");
out << "apples: " << 3 << endl;
out << "mangoes: " << 5 << endl;
out.close();

ifstream in;
in.open("learn_demo.txt");
string line;
while (getline(in, line)) {
    cout << "read: " << line << endl;
}
in.close();
remove("learn_demo.txt");    // tidy up`,
          java: r`import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

Path file = Path.of("learn_demo.txt");
try {
    Files.writeString(file, "apples: 3\nmangoes: 5\n");
    for (String line : Files.readAllLines(file)) {
        System.out.println("read: " + line);
    }
    Files.delete(file);      // tidy up
} catch (IOException e) {
    System.out.println("file problem: " + e.getMessage());
}`,
          python: r`import os

with open("learn_demo.txt", "w") as out:
    out.write("apples: 3\n")
    out.write("mangoes: 5\n")

with open("learn_demo.txt") as f:
    for line in f:
        print("read:", line.rstrip())

os.remove("learn_demo.txt")  # tidy up`,
        },
        notes: {
          c: '`fgets` keeps the `\\n` at the end of each line, so the `printf` needs none.',
          cpp: '`getline` reads one whole line (without the `\\n`) and is false at the end of the file.',
          java: '`Files.readAllLines` gives back a `List<String>`, one item per line.',
          python: '`line.rstrip()` removes the `\\n` at the end of each line.',
        },
      },
      {
        kind: 'code',
        title: 'Adding to the end',
        body: 'Open with `"a"` (append) to add lines without wiping what is already there.',
        code: {
          c: r`for (int day = 1; day <= 3; day++) {
    FILE *logFile = fopen("learn_log.txt", "a");   // "a" adds to the end
    fprintf(logFile, "day %d done\n", day);
    fclose(logFile);
}

FILE *in = fopen("learn_log.txt", "r");
char line[100];
int lines = 0;
while (fgets(line, sizeof line, in) != NULL) {
    lines++;
}
fclose(in);
printf("the log has %d lines\n", lines);
remove("learn_log.txt");`,
          cpp: r`#include <fstream>
#include <string>
#include <cstdio>

for (int day = 1; day <= 3; day++) {
    ofstream logFile;
    logFile.open("learn_log.txt", ios::app);      // app = add to the end
    logFile << "day " << day << " done" << endl;
}

ifstream in;
in.open("learn_log.txt");
string line;
int lines = 0;
while (getline(in, line)) {
    lines++;
}
in.close();
cout << "the log has " << lines << " lines" << endl;
remove("learn_log.txt");`,
          java: r`import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;

Path log = Path.of("learn_log.txt");
try {
    for (int day = 1; day <= 3; day++) {
        Files.writeString(log, "day " + day + " done\n",
            StandardOpenOption.CREATE, StandardOpenOption.APPEND);
    }
    System.out.println("the log has " + Files.readAllLines(log).size() + " lines");
    Files.delete(log);
} catch (IOException e) {
    System.out.println("file problem: " + e.getMessage());
}`,
          python: r`import os

for day in range(1, 4):
    with open("learn_log.txt", "a") as log:  # "a" adds to the end
        log.write(f"day {day} done\n")

with open("learn_log.txt") as f:
    lines = f.readlines()
print("the log has", len(lines), "lines")
os.remove("learn_log.txt")`,
        },
        notes: {
          cpp: 'An `ofstream` closes itself at the end of the `{ }` block it lives in.',
        },
      },
      {
        kind: 'mistakes',
        items: [
          { title: '`"w"` wipes the file', body: 'Opening with `"w"` empties an existing file. Use `"a"` to add to it.' },
          { title: 'Not checking the open', body: 'If the file cannot be opened, `fopen` returns `NULL` and using it crashes. Check `if (f == NULL)`.', langs: ['c'] },
          { title: 'Forgetting to close', body: 'Text you wrote may not reach the disk until the file is closed. Always `fclose` / `close` (or use `with` in Python).', langs: ['c', 'cpp', 'python'] },
          { title: 'Where is my file?', body: 'A plain name like `"data.txt"` means "in the folder the program runs in": here, your notebooks folder.' },
        ],
      },
      {
        kind: 'challenge',
        id: 'files-1',
        title: 'Save and add up',
        prompt: 'Read **3** numbers. Write them to a file called `numbers.txt`, one per line. Then open the file again, read the numbers back, and print their **total**. Delete the file at the end.\n\nInput `4 10 6` → output `20`.',
        starter: {
          c: r`#include <stdio.h>

int a, b, c;
scanf("%d %d %d", &a, &b, &c);
// 1. write a, b and c to "numbers.txt", one per line
// 2. read the file back and add the numbers up
// 3. delete the file (remove) and print the total
`,
          cpp: r`#include <iostream>
#include <cstdio>
using namespace std;

int a, b, c;
cin >> a >> b >> c;
// 1. write a, b and c to "numbers.txt", one per line (ofstream)
// 2. read the file back and add the numbers up (ifstream)
// 3. delete the file (remove) and print the total
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int a = sc.nextInt();
int b = sc.nextInt();
int c = sc.nextInt();
// 1. write a, b and c to "numbers.txt", one per line
// 2. read the file back and add the numbers up
// 3. delete the file and print the total
`,
          python: r`nums = input().split()
# 1. write the numbers to "numbers.txt", one per line
# 2. read the file back and add the numbers up
# 3. delete the file (os.remove) and print the total
`,
        },
        tests: [
          { stdin: '4 10 6', expected: '20' },
          { stdin: '-5 5 1', expected: '1' },
          { stdin: '100 200 300', expected: '600' },
        ],
        mustUse: {
          pattern: {
            c: r`\bfopen\s*\(`,
            cpp: r`\b[io]?fstream\s+\w+`,
            java: r`\bFiles\.|FileWriter|FileReader|PrintWriter|BufferedReader`,
            python: r`\bopen\s*\(`,
          },
          message: 'Really use a file: write the numbers out, then read them back from it.',
        },
        hints: [
          {
            en: 'Writing: `fprintf` (C), `out << a << endl` (C++), `Files.writeString` (Java), `f.write(x + "\\n")` (Python).',
            hi: 'Likhna: `fprintf` (C), `out << a << endl` (C++), `Files.writeString` (Java), `f.write(x + "\\n")` (Python).',
          },
          {
            en: 'Reading numbers back: `while (fscanf(f, "%d", &value) == 1)` (C), `while (in >> value)` (C++), `Files.readAllLines` (Java), `for line in f` (Python).',
            hi: 'Numbers wapas padhna: `while (fscanf(f, "%d", &value) == 1)` (C), `while (in >> value)` (C++), `Files.readAllLines` (Java), `for line in f` (Python).',
          },
        ],
        solution: {
          c: r`#include <stdio.h>

int a, b, c;
scanf("%d %d %d", &a, &b, &c);

FILE *out = fopen("numbers.txt", "w");
fprintf(out, "%d\n%d\n%d\n", a, b, c);
fclose(out);

int value;
int total = 0;
FILE *in = fopen("numbers.txt", "r");
while (fscanf(in, "%d", &value) == 1) {
    total += value;
}
fclose(in);
remove("numbers.txt");
printf("%d\n", total);`,
          cpp: r`#include <iostream>
#include <fstream>
#include <cstdio>
using namespace std;

int a, b, c;
cin >> a >> b >> c;

ofstream out;
out.open("numbers.txt");
out << a << endl << b << endl << c << endl;
out.close();

int value;
int total = 0;
ifstream in;
in.open("numbers.txt");
while (in >> value) {
    total += value;
}
in.close();
remove("numbers.txt");
cout << total << endl;`,
          java: r`import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int a = sc.nextInt();
int b = sc.nextInt();
int c = sc.nextInt();

Path file = Path.of("numbers.txt");
try {
    Files.writeString(file, a + "\n" + b + "\n" + c + "\n");
    int total = 0;
    for (String line : Files.readAllLines(file)) {
        total += Integer.parseInt(line.trim());
    }
    Files.delete(file);
    System.out.println(total);
} catch (IOException e) {
    System.out.println("file problem: " + e.getMessage());
}`,
          python: r`import os

nums = input().split()
with open("numbers.txt", "w") as f:
    for x in nums:
        f.write(x + "\n")

total = 0
with open("numbers.txt") as f:
    for line in f:
        total += int(line)

os.remove("numbers.txt")
print(total)`,
        },
      },
    ],
    links: {
      c: [
        { label: 'fopen (cppreference)', url: `${CPPREF}/c/io/fopen` },
        { label: 'fgets (cppreference)', url: `${CPPREF}/c/io/fgets` },
      ],
      cpp: [
        { label: 'std::basic_fstream (cppreference)', url: `${CPPREF}/cpp/io/basic_fstream` },
        { label: 'std::getline (cppreference)', url: `${CPPREF}/cpp/string/basic_string/getline` },
      ],
      java: [{ label: 'java.nio.file.Files (your JDK)', url: `${JAVADOC}/java/nio/file/Files.html` }],
      python: [{ label: 'Reading and writing files (Python tutorial)', url: `${PYDOCS}/tutorial/inputoutput.html#reading-and-writing-files` }],
    },
  },
];
