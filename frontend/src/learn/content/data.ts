import type { Topic } from '../types';
import { CPPREF, JAVADOC, ORACLE, PYDOCS, cLike, r } from './shared';

const MODULE = 'Organising data';

export const DATA: Topic[] = [
  // ------------------------------------------------------------------ grids
  {
    id: 'grids',
    module: MODULE,
    title: '2D arrays & grids',
    summary: 'Rows and columns: tables, boards and matrices.',
    minutes: 8,
    keywords: ['2d array', '2d', 'two dimensional', 'grid', 'matrix', 'table', 'rows', 'columns', 'board', 'nested list', 'list of lists', 'vector of vectors'],
    concept: cLike(r`\w\s*\[[^\]\n]*\]\s*\[`, r`\]\s*\[|\[\s*\[`),
    alpha: {
      intro: { en: 'An array of arrays! Think of a spreadsheet: rows going down, columns going across.', hi: 'Array ke andar arrays! Spreadsheet soch: rows neeche jaati hain, columns side mein.' },
      done: { en: 'Grids done! Games boards and matrices are yours now.', hi: 'Grids ho gaye! Ab game boards aur matrices tere haath mein.' },
    },
    sections: [
      {
        kind: 'text',
        body: 'A **2D array** is an array whose items are arrays. `grid[row][col]` picks the row first, then the column inside it. Both start at **0**, so `grid[1][2]` is row 2, column 3. To visit every cell, use a loop inside a loop: rows outside, columns inside.',
        byLang: {
          c: 'In C you give both sizes: `int grid[2][3]` has 2 rows of 3 numbers.',
          cpp: 'In C++ you can write `int grid[2][3]` like C, or use `vector<vector<int>>`, which knows its own size.',
          java: 'In Java a grid is `int[][]`. `grid.length` is the number of rows and `grid[0].length` the number of columns.',
          python: 'In Python a grid is a list of lists: `[[1, 2, 3], [4, 5, 6]]`.',
        },
      },
      {
        kind: 'code',
        title: 'A 2 × 3 grid',
        code: {
          c: r`int grid[2][3] = {
    {1, 2, 3},
    {4, 5, 6}
};

printf("row 2, column 3: %d\n", grid[1][2]);
for (int row = 0; row < 2; row++) {
    for (int col = 0; col < 3; col++) {
        printf("%d ", grid[row][col]);
    }
    printf("\n");
}`,
          cpp: r`#include <vector>

vector<vector<int>> grid = {
    {1, 2, 3},
    {4, 5, 6}
};

cout << "row 2, column 3: " << grid[1][2] << endl;
for (int row = 0; row < grid.size(); row++) {
    for (int col = 0; col < grid[row].size(); col++) {
        cout << grid[row][col] << " ";
    }
    cout << endl;
}`,
          java: r`int[][] grid = {
    {1, 2, 3},
    {4, 5, 6}
};

System.out.println("row 2, column 3: " + grid[1][2]);
for (int row = 0; row < grid.length; row++) {
    for (int col = 0; col < grid[row].length; col++) {
        System.out.print(grid[row][col] + " ");
    }
    System.out.println();
}`,
          python: r`grid = [
    [1, 2, 3],
    [4, 5, 6],
]

print("row 2, column 3:", grid[1][2])
for row in grid:
    for value in row:
        print(value, end=" ")
    print()`,
        },
        notes: {
          cpp: '`grid.size()` is the number of rows, `grid[row].size()` the length of one row.',
          python: '`print(*row)` prints a whole row with spaces in one go.',
        },
      },
      {
        kind: 'code',
        title: 'Adding up a column',
        body: 'Marks of 3 students (rows) in 2 subjects (columns). To total a **column**, fix the column and walk down the rows.',
        code: {
          c: r`int marks[3][2] = {
    {78, 85},
    {64, 90},
    {81, 67}
};

for (int col = 0; col < 2; col++) {
    int total = 0;
    for (int row = 0; row < 3; row++) {
        total += marks[row][col];
    }
    printf("subject %d total: %d\n", col + 1, total);
}`,
          cpp: r`int marks[3][2] = {
    {78, 85},
    {64, 90},
    {81, 67}
};

for (int col = 0; col < 2; col++) {
    int total = 0;
    for (int row = 0; row < 3; row++) {
        total += marks[row][col];
    }
    cout << "subject " << col + 1 << " total: " << total << endl;
}`,
          java: r`int[][] marks = {
    {78, 85},
    {64, 90},
    {81, 67}
};

for (int col = 0; col < 2; col++) {
    int total = 0;
    for (int row = 0; row < 3; row++) {
        total += marks[row][col];
    }
    System.out.println("subject " + (col + 1) + " total: " + total);
}`,
          python: r`marks = [
    [78, 85],
    [64, 90],
    [81, 67],
]

for col in range(2):
    total = 0
    for row in range(3):
        total += marks[row][col]
    print(f"subject {col + 1} total: {total}")`,
        },
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Rows and columns swapped', body: '`grid[row][col]`: row first. `grid[2][0]` and `grid[0][2]` are different cells.' },
          { title: 'Going past the edge', body: 'A grid with 3 rows has rows 0, 1 and 2. `grid[3]` is outside it.' },
          { title: 'The same row three times', body: '`[[0] * 3] * 3` makes three names for **one** row; changing one changes all. Use `[[0] * 3 for _ in range(3)]`.', langs: ['python'] },
          { title: 'Missing the column size', body: 'When a function takes a 2D array, C needs the column count: `void show(int grid[][3])`.', langs: ['c', 'cpp'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'grids-1',
        title: 'Row totals',
        prompt: 'Read a **3 × 3** grid of numbers (three lines of three numbers) into a 2D array. Then print the total of each row, one per line.\n\nInput:\n```\n1 2 3\n4 5 6\n7 8 9\n```\nOutput:\n```\n6\n15\n24\n```',
        starter: {
          c: r`#include <stdio.h>

// 1. make a 3 x 3 grid of ints
// 2. read all 9 numbers into it
// 3. print the total of each row
`,
          cpp: r`#include <iostream>
using namespace std;

// 1. make a 3 x 3 grid of ints
// 2. read all 9 numbers into it
// 3. print the total of each row
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
// 1. make a 3 x 3 grid of ints
// 2. read all 9 numbers into it
// 3. print the total of each row
`,
          python: r`# 1. read 3 lines, each into a list of 3 ints
# 2. print the total of each row
`,
        },
        tests: [
          { stdin: '1 2 3\n4 5 6\n7 8 9', expected: '6\n15\n24' },
          { stdin: '0 0 0\n1 1 1\n-1 5 2', expected: '0\n3\n6' },
          { stdin: '10 20 30\n5 5 5\n9 0 1', expected: '60\n15\n10' },
        ],
        mustUse: {
          pattern: { c: r`\w\s*\[[^\]\n]*\]\s*\[`, cpp: r`\w\s*\[[^\]\n]*\]\s*\[`, java: r`\w\s*\[[^\]\n]*\]\s*\[`, python: '' },
          message: 'Store the numbers in a 2D array (`grid[row][col]`).',
        },
        hints: [
          { en: 'Read with two loops: `row` from 0 to 2, and inside it `col` from 0 to 2.', hi: 'Do loops se padh: `row` 0 se 2 tak, aur uske andar `col` 0 se 2 tak.' },
          { en: 'For each row, start `total` at 0, add the 3 numbers of that row, then print it.', hi: 'Har row ke liye `total` 0 se shuru kar, us row ke 3 number jod, phir print kar.' },
        ],
        solution: {
          c: r`#include <stdio.h>

int grid[3][3];
for (int row = 0; row < 3; row++) {
    for (int col = 0; col < 3; col++) {
        scanf("%d", &grid[row][col]);
    }
}
for (int row = 0; row < 3; row++) {
    int total = 0;
    for (int col = 0; col < 3; col++) {
        total += grid[row][col];
    }
    printf("%d\n", total);
}`,
          cpp: r`#include <iostream>
using namespace std;

int grid[3][3];
for (int row = 0; row < 3; row++) {
    for (int col = 0; col < 3; col++) {
        cin >> grid[row][col];
    }
}
for (int row = 0; row < 3; row++) {
    int total = 0;
    for (int col = 0; col < 3; col++) {
        total += grid[row][col];
    }
    cout << total << endl;
}`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int[][] grid = new int[3][3];
for (int row = 0; row < 3; row++) {
    for (int col = 0; col < 3; col++) {
        grid[row][col] = sc.nextInt();
    }
}
for (int row = 0; row < 3; row++) {
    int total = 0;
    for (int col = 0; col < 3; col++) {
        total += grid[row][col];
    }
    System.out.println(total);
}`,
          python: r`grid = []
for _ in range(3):
    grid.append([int(x) for x in input().split()])

for row in grid:
    print(sum(row))`,
        },
      },
    ],
    links: {
      c: [{ label: 'Arrays (cppreference)', url: `${CPPREF}/c/language/array` }],
      cpp: [
        { label: 'Arrays (cppreference)', url: `${CPPREF}/cpp/language/array` },
        { label: 'std::vector (cppreference)', url: `${CPPREF}/cpp/container/vector` },
      ],
      java: [{ label: 'Arrays (Java tutorial)', url: `${ORACLE}/nutsandbolts/arrays.html` }],
      python: [{ label: 'Nested lists (Python tutorial)', url: `${PYDOCS}/tutorial/datastructures.html#nested-list-comprehensions` }],
    },
  },

  // ---------------------------------------------------------------- sorting
  {
    id: 'sorting',
    module: MODULE,
    title: 'Searching & sorting',
    summary: 'Find a value in a list, and put a list in order.',
    minutes: 9,
    keywords: ['sort', 'sorting', 'sorted', 'search', 'searching', 'find', 'linear search', 'bubble sort', 'qsort', 'order', 'ascending', 'descending', 'reverse', 'index of', 'swap'],
    concept: cLike(r`\b(sort|qsort)\s*\(|\w+\s*\[\s*\w+\s*\]\s*>\s*\w+\s*\[|==\s*target`, r`\bsorted\s*\(|\.sort\s*\(|\.index\s*\(|==\s*target`),
    alpha: {
      intro: { en: 'Two jobs every program does: finding things and putting them in order. Let us do both!', hi: 'Har program do kaam karta hai: cheezein dhoondhna aur unhe order mein lagana. Dono karte hain!' },
      done: { en: 'Sorted! You know how to search and order data now.', hi: 'Sorted! Ab tujhe data dhoondhna aur order karna aata hai.' },
    },
    sections: [
      {
        kind: 'text',
        body: '**Linear search** checks items one by one until it finds the one you want. **Sorting** puts items in order. Every language has a fast sort built in, and you should normally use it. Writing one yourself (like **bubble sort** below) is how you learn what sorting really does.',
      },
      {
        kind: 'code',
        title: 'Linear search',
        code: {
          c: r`int nums[] = {5, 2, 9, 8, 1};
int n = 5;
int target = 8;
int found = -1;

for (int i = 0; i < n; i++) {
    if (nums[i] == target) {
        found = i;
        break;          // stop at the first match
    }
}
if (found >= 0) {
    printf("%d is at index %d\n", target, found);
} else {
    printf("%d is not there\n", target);
}`,
          cpp: r`int nums[] = {5, 2, 9, 8, 1};
int n = 5;
int target = 8;
int found = -1;

for (int i = 0; i < n; i++) {
    if (nums[i] == target) {
        found = i;
        break;          // stop at the first match
    }
}
if (found >= 0) {
    cout << target << " is at index " << found << endl;
} else {
    cout << target << " is not there" << endl;
}`,
          java: r`int[] nums = {5, 2, 9, 8, 1};
int target = 8;
int found = -1;

for (int i = 0; i < nums.length; i++) {
    if (nums[i] == target) {
        found = i;
        break;          // stop at the first match
    }
}
if (found >= 0) {
    System.out.println(target + " is at index " + found);
} else {
    System.out.println(target + " is not there");
}`,
          python: r`nums = [5, 2, 9, 8, 1]
target = 8
found = -1

for i in range(len(nums)):
    if nums[i] == target:
        found = i
        break  # stop at the first match

if found >= 0:
    print(target, "is at index", found)
else:
    print(target, "is not there")

# Python shortcuts
print(8 in nums, nums.index(8))`,
        },
      },
      {
        kind: 'code',
        title: 'The built-in sort',
        code: {
          c: r`#include <stdlib.h>

// qsort needs a function that compares two items
int compare(const void *a, const void *b) {
    return *(const int *)a - *(const int *)b;
}

int nums[] = {5, 2, 9, 8, 1};
qsort(nums, 5, sizeof(int), compare);

for (int i = 0; i < 5; i++) {
    printf("%d ", nums[i]);
}
printf("\n");`,
          cpp: r`#include <algorithm>
#include <vector>

vector<int> nums = {5, 2, 9, 8, 1};

sort(nums.begin(), nums.end());
for (int x : nums) cout << x << " ";
cout << endl;

sort(nums.rbegin(), nums.rend());   // biggest first
for (int x : nums) cout << x << " ";
cout << endl;`,
          java: r`import java.util.Arrays;

int[] nums = {5, 2, 9, 8, 1};
Arrays.sort(nums);
System.out.println(Arrays.toString(nums));`,
          python: r`nums = [5, 2, 9, 8, 1]

print(sorted(nums))                 # a new sorted list
print(sorted(nums, reverse=True))   # biggest first

nums.sort()                         # sorts nums itself
print(nums)`,
        },
        notes: {
          c: '`qsort` calls `compare` again and again: a negative result means "a comes first".',
          cpp: '`sort` works on any range: `begin()` to `end()` is the whole vector.',
          java: '`Arrays.toString` prints an array nicely: `[1, 2, 5, 8, 9]`.',
          python: '`sorted()` leaves the original alone; `.sort()` changes the list.',
        },
      },
      {
        kind: 'code',
        title: 'Bubble sort, by hand',
        body: 'Walk along the list and swap any neighbours that are in the wrong order. After each pass the biggest remaining number has "bubbled" to the end.',
        code: {
          c: r`int nums[] = {5, 2, 9, 8, 1};
int n = 5;

for (int pass = 0; pass < n - 1; pass++) {
    for (int i = 0; i < n - 1 - pass; i++) {
        if (nums[i] > nums[i + 1]) {
            int temp = nums[i];         // swap the two
            nums[i] = nums[i + 1];
            nums[i + 1] = temp;
        }
    }
}
for (int i = 0; i < n; i++) printf("%d ", nums[i]);
printf("\n");`,
          cpp: r`int nums[] = {5, 2, 9, 8, 1};
int n = 5;

for (int pass = 0; pass < n - 1; pass++) {
    for (int i = 0; i < n - 1 - pass; i++) {
        if (nums[i] > nums[i + 1]) {
            swap(nums[i], nums[i + 1]);
        }
    }
}
for (int i = 0; i < n; i++) cout << nums[i] << " ";
cout << endl;`,
          java: r`int[] nums = {5, 2, 9, 8, 1};
int n = nums.length;

for (int pass = 0; pass < n - 1; pass++) {
    for (int i = 0; i < n - 1 - pass; i++) {
        if (nums[i] > nums[i + 1]) {
            int temp = nums[i];         // swap the two
            nums[i] = nums[i + 1];
            nums[i + 1] = temp;
        }
    }
}
for (int x : nums) System.out.print(x + " ");
System.out.println();`,
          python: r`nums = [5, 2, 9, 8, 1]
n = len(nums)

for p in range(n - 1):
    for i in range(n - 1 - p):
        if nums[i] > nums[i + 1]:
            nums[i], nums[i + 1] = nums[i + 1], nums[i]  # swap

print(*nums)`,
        },
        notes: {
          c: 'Swapping needs a third variable (`temp`) to hold one value for a moment.',
          cpp: '`swap(a, b)` from the standard library does the three-step swap for you.',
          java: 'Swapping needs a third variable (`temp`) to hold one value for a moment.',
          python: 'Python can swap in one line: `a, b = b, a`.',
        },
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Searching too far', body: 'The loop goes up to `i < n`, not `i <= n`. Index `n` is past the end.' },
          { title: 'Swapping without a temp', body: '`a = b; b = a;` makes both equal to `b`. Save one of them first.', langs: ['c', 'cpp', 'java'] },
          { title: '`.sort()` gives back nothing', body: '`nums = nums.sort()` sets `nums` to `None`. Use `nums.sort()` alone, or `nums = sorted(nums)`.', langs: ['python'] },
          { title: 'Comparing text, not numbers', body: 'Sorting `"10"`, `"9"` as text puts `"10"` first. Convert to numbers before sorting.' },
        ],
      },
      {
        kind: 'challenge',
        id: 'sorting-1',
        title: 'Smallest to biggest',
        prompt: 'Read **5** whole numbers (on one line) and print them from smallest to biggest, separated by spaces.\n\nInput `4 1 9 3 7` → output `1 3 4 7 9`.\n\nUse the built-in sort, or write bubble sort yourself for extra practice.',
        starter: {
          c: r`#include <stdio.h>

int nums[5];
for (int i = 0; i < 5; i++) {
    scanf("%d", &nums[i]);
}
// sort nums, then print them with spaces
`,
          cpp: r`#include <iostream>
using namespace std;

int nums[5];
for (int i = 0; i < 5; i++) {
    cin >> nums[i];
}
// sort nums, then print them with spaces
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int[] nums = new int[5];
for (int i = 0; i < 5; i++) {
    nums[i] = sc.nextInt();
}
// sort nums, then print them with spaces
`,
          python: r`nums = [int(x) for x in input().split()]
# sort nums, then print them with spaces
`,
        },
        tests: [
          { stdin: '4 1 9 3 7', expected: '1 3 4 7 9' },
          { stdin: '5 5 -2 0 3', expected: '-2 0 3 5 5' },
          { stdin: '10 9 8 7 6', expected: '6 7 8 9 10' },
        ],
        hints: [
          {
            en: 'Built-in: `qsort` (C), `sort(nums, nums + 5)` (C++), `Arrays.sort(nums)` (Java), `nums.sort()` (Python).',
            hi: 'Built-in: `qsort` (C), `sort(nums, nums + 5)` (C++), `Arrays.sort(nums)` (Java), `nums.sort()` (Python).',
          },
          { en: 'Then print every number followed by a space in one loop.', hi: 'Phir ek loop mein har number ke baad space laga ke print kar.' },
        ],
        solution: {
          c: r`#include <stdio.h>

int nums[5];
for (int i = 0; i < 5; i++) {
    scanf("%d", &nums[i]);
}
for (int pass = 0; pass < 4; pass++) {
    for (int i = 0; i < 4 - pass; i++) {
        if (nums[i] > nums[i + 1]) {
            int temp = nums[i];
            nums[i] = nums[i + 1];
            nums[i + 1] = temp;
        }
    }
}
for (int i = 0; i < 5; i++) {
    printf("%d ", nums[i]);
}
printf("\n");`,
          cpp: r`#include <iostream>
#include <algorithm>
using namespace std;

int nums[5];
for (int i = 0; i < 5; i++) {
    cin >> nums[i];
}
sort(nums, nums + 5);
for (int i = 0; i < 5; i++) {
    cout << nums[i] << " ";
}
cout << endl;`,
          java: r`import java.util.Arrays;
import java.util.Scanner;

Scanner sc = new Scanner(System.in);
int[] nums = new int[5];
for (int i = 0; i < 5; i++) {
    nums[i] = sc.nextInt();
}
Arrays.sort(nums);
for (int x : nums) {
    System.out.print(x + " ");
}
System.out.println();`,
          python: r`nums = [int(x) for x in input().split()]
nums.sort()
print(*nums)`,
        },
      },
    ],
    links: {
      c: [{ label: 'qsort (cppreference)', url: `${CPPREF}/c/algorithm/qsort` }],
      cpp: [
        { label: 'std::sort (cppreference)', url: `${CPPREF}/cpp/algorithm/sort` },
        { label: 'std::find (cppreference)', url: `${CPPREF}/cpp/algorithm/find` },
      ],
      java: [{ label: 'java.util.Arrays (your JDK)', url: `${JAVADOC}/java/util/Arrays.html` }],
      python: [
        { label: 'Sorting techniques (Python how-to)', url: `${PYDOCS}/howto/sorting.html` },
        { label: 'sorted() (Python library)', url: `${PYDOCS}/library/functions.html#sorted` },
      ],
    },
  },

  // ---------------------------------------------------------------- structs
  {
    id: 'structs',
    module: MODULE,
    title: 'Structs & records',
    summary: 'Group related values into one thing, like a student or an item.',
    minutes: 9,
    keywords: ['struct', 'structs', 'structure', 'record', 'records', 'dataclass', 'field', 'fields', 'member', 'dot', 'group data', 'custom type', 'typedef'],
    concept: cLike(r`\b(struct|class|record)\s+\w+`, r`\bclass\s+\w+|@dataclass`),
    alpha: {
      intro: { en: 'Name, age, marks... why keep them in three loose variables? Let us pack them into one box!', hi: 'Naam, age, marks... teen alag variables kyun? Chal, sabko ek dabbe mein pack karte hain!' },
      done: { en: 'You can make your own types now. That is a superpower!', hi: 'Ab tu apne khud ke types bana sakta hai. Ye superpower hai!' },
    },
    sections: [
      {
        kind: 'text',
        body: 'A **struct** (or **record**) bundles a few related values, called **fields**, into one new type. Once you have a `Student` type you can make many students, pass one to a function, or keep a whole list of them. You reach a field with a dot: `s.name`, `s.age`.',
        byLang: {
          c: 'In C you write `struct Student` every time you use the type (or give it a short name with `typedef`).',
          cpp: 'In C++ a `struct` is a type you can use by its plain name: `Student s;`.',
          java: 'Java has no `struct`: use a small `class`. For data that never changes, Java 16+ has `record`.',
          python: 'Python uses a `class`. `@dataclass` writes the boring setup code for you.',
        },
      },
      {
        kind: 'code',
        title: 'A student record',
        code: {
          c: r`struct Student {
    char name[20];
    int age;
    float marks;
};

struct Student s = {"Asha", 19, 88.5};
printf("%s is %d and scored %.1f\n", s.name, s.age, s.marks);

s.age = s.age + 1;   // change one field
printf("next year %s will be %d\n", s.name, s.age);`,
          cpp: r`#include <string>

struct Student {
    string name;
    int age;
    double marks;
};

Student s = {"Asha", 19, 88.5};
cout << s.name << " is " << s.age << " and scored " << s.marks << endl;

s.age = s.age + 1;   // change one field
cout << "next year " << s.name << " will be " << s.age << endl;`,
          java: r`class Student {
    String name;
    int age;
    double marks;

    Student(String name, int age, double marks) {
        this.name = name;
        this.age = age;
        this.marks = marks;
    }
}

Student s = new Student("Asha", 19, 88.5);
System.out.println(s.name + " is " + s.age + " and scored " + s.marks);

s.age = s.age + 1;   // change one field
System.out.println("next year " + s.name + " will be " + s.age);`,
          python: r`class Student:
    def __init__(self, name, age, marks):
        self.name = name
        self.age = age
        self.marks = marks

s = Student("Asha", 19, 88.5)
print(s.name, "is", s.age, "and scored", s.marks)

s.age = s.age + 1  # change one field
print("next year", s.name, "will be", s.age)`,
        },
        notes: {
          c: 'Text fields are `char` arrays. To change one later use `strcpy(s.name, "Ravi")` from `<string.h>`; `=` does not work for arrays.',
          cpp: 'The values in `{...}` fill the fields in order.',
          java: 'The **constructor** `Student(...)` runs when you write `new Student(...)`. `this.name` is the field, `name` the parameter.',
          python: '`__init__` runs when you write `Student(...)`. `self.name` is the field on this student.',
        },
      },
      {
        kind: 'code',
        title: 'A list of records',
        body: 'Records really shine in a list: one array, many items, each with the same fields.',
        code: {
          c: r`struct Item {
    char name[20];
    int price;
};

struct Item cart[3] = {
    {"pen", 10},
    {"notebook", 45},
    {"bag", 350}
};

int total = 0;
for (int i = 0; i < 3; i++) {
    printf("%-10s %4d\n", cart[i].name, cart[i].price);
    total += cart[i].price;
}
printf("total: %d\n", total);`,
          cpp: r`#include <string>
#include <vector>

struct Item {
    string name;
    int price;
};

vector<Item> cart = {
    {"pen", 10},
    {"notebook", 45},
    {"bag", 350}
};

int total = 0;
for (Item item : cart) {
    cout << item.name << ": " << item.price << endl;
    total += item.price;
}
cout << "total: " << total << endl;`,
          java: r`record Item(String name, int price) {}

Item[] cart = {
    new Item("pen", 10),
    new Item("notebook", 45),
    new Item("bag", 350)
};

int total = 0;
for (Item item : cart) {
    System.out.println(item.name() + ": " + item.price());
    total += item.price();
}
System.out.println("total: " + total);
System.out.println(cart[0]);`,
          python: r`from dataclasses import dataclass

@dataclass
class Item:
    name: str
    price: int

cart = [Item("pen", 10), Item("notebook", 45), Item("bag", 350)]

total = 0
for item in cart:
    print(f"{item.name}: {item.price}")
    total += item.price
print("total:", total)
print(cart[0])`,
        },
        notes: {
          c: '`%-10s` prints the name in 10 characters, lined up on the left.',
          java: 'A `record` writes the constructor, `name()`, `price()` and a nice `toString` for you. Its fields cannot change.',
          python: '`@dataclass` writes `__init__` and a nice print-out for you: `Item(name=\'pen\', price=10)`.',
        },
      },
      {
        kind: 'compare',
        title: 'Records in four languages',
        rows: [
          { label: 'Define', values: { c: 'struct P { int x; int y; };', cpp: 'struct P { int x; int y; };', java: 'record P(int x, int y) {}', python: '@dataclass\nclass P:\n    x: int\n    y: int' } },
          { label: 'Make one', values: { c: 'struct P p = {1, 2};', cpp: 'P p = {1, 2};', java: 'P p = new P(1, 2);', python: 'p = P(1, 2)' } },
          { label: 'Read a field', values: { c: 'p.x', cpp: 'p.x', java: 'p.x()  (record)\np.x    (class)', python: 'p.x' } },
          { label: 'Through a pointer', values: { c: 'ptr->x', cpp: 'ptr->x', java: '(no pointers)', python: '(no pointers)' } },
        ],
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Forgetting `struct`', body: 'In C the type is `struct Student`, not just `Student` (unless you used `typedef`).', langs: ['c'] },
          { title: 'Missing `;` after `}`', body: 'A struct definition ends with `};`. Without the `;` the error appears on a later line.', langs: ['c', 'cpp'] },
          { title: 'Forgetting `new`', body: '`Student s;` makes only a name. Write `Student s = new Student(...)` before using its fields.', langs: ['java'] },
          { title: 'Forgetting `self`', body: 'Inside `__init__`, write `self.name = name`. A plain `name = name` is lost when the function ends.', langs: ['python'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'structs-1',
        title: 'Rectangle',
        prompt: 'Read a **width** and a **height**. Store them in a `Rect` struct (a class in Java or Python), then use two functions, `area` and `perimeter`, that take the `Rect` and return a number.\n\nInput `3 4` → output:\n```\narea 12\nperimeter 14\n```',
        starter: {
          c: r`#include <stdio.h>

// 1. make a struct Rect with width and height
// 2. write int area(struct Rect r) and int perimeter(struct Rect r)
// 3. read the two numbers into a Rect and print both results
`,
          cpp: r`#include <iostream>
using namespace std;

// 1. make a struct Rect with width and height
// 2. write int area(Rect r) and int perimeter(Rect r)
// 3. read the two numbers into a Rect and print both results
`,
          java: r`import java.util.Scanner;

// 1. make a class Rect with width and height
// 2. write int area(Rect r) and int perimeter(Rect r)
// 3. read the two numbers into a Rect and print both results
Scanner sc = new Scanner(System.in);
`,
          python: r`# 1. make a class Rect with width and height
# 2. write area(r) and perimeter(r)
# 3. read the two numbers into a Rect and print both results
`,
        },
        tests: [
          { stdin: '3 4', expected: 'area 12\nperimeter 14' },
          { stdin: '10 1', expected: 'area 10\nperimeter 22' },
          { stdin: '5 5', expected: 'area 25\nperimeter 20' },
        ],
        mustUse: {
          pattern: { c: r`\bstruct\s+\w+\s*\{`, cpp: r`\b(struct|class)\s+\w+\s*\{`, java: r`\b(class|record)\s+\w+`, python: r`\bclass\s+\w+` },
          message: 'Make a `Rect` type (a struct, or a class in Java and Python) to hold the width and height.',
        },
        hints: [
          { en: 'Area is `width * height`; perimeter is `2 * (width + height)`.', hi: 'Area hai `width * height`; perimeter hai `2 * (width + height)`.' },
          { en: 'The functions read the fields with a dot: `r.width`, `r.height`.', hi: 'Functions fields ko dot se padhte hain: `r.width`, `r.height`.' },
        ],
        solution: {
          c: r`#include <stdio.h>

struct Rect {
    int width;
    int height;
};

int area(struct Rect r) {
    return r.width * r.height;
}

int perimeter(struct Rect r) {
    return 2 * (r.width + r.height);
}

struct Rect box;
scanf("%d %d", &box.width, &box.height);
printf("area %d\n", area(box));
printf("perimeter %d\n", perimeter(box));`,
          cpp: r`#include <iostream>
using namespace std;

struct Rect {
    int width;
    int height;
};

int area(Rect r) {
    return r.width * r.height;
}

int perimeter(Rect r) {
    return 2 * (r.width + r.height);
}

Rect box;
cin >> box.width >> box.height;
cout << "area " << area(box) << endl;
cout << "perimeter " << perimeter(box) << endl;`,
          java: r`import java.util.Scanner;

class Rect {
    int width;
    int height;
}

int area(Rect r) {
    return r.width * r.height;
}

int perimeter(Rect r) {
    return 2 * (r.width + r.height);
}

Scanner sc = new Scanner(System.in);
Rect box = new Rect();
box.width = sc.nextInt();
box.height = sc.nextInt();
System.out.println("area " + area(box));
System.out.println("perimeter " + perimeter(box));`,
          python: r`class Rect:
    def __init__(self, width, height):
        self.width = width
        self.height = height

def area(r):
    return r.width * r.height

def perimeter(r):
    return 2 * (r.width + r.height)

w, h = map(int, input().split())
box = Rect(w, h)
print("area", area(box))
print("perimeter", perimeter(box))`,
        },
      },
    ],
    links: {
      c: [{ label: 'struct (cppreference)', url: `${CPPREF}/c/language/struct` }],
      cpp: [{ label: 'Classes and structs (cppreference)', url: `${CPPREF}/cpp/language/class` }],
      java: [
        { label: 'Classes (Java tutorial)', url: `${ORACLE}/javaOO/classes.html` },
        { label: 'java.lang.Record (your JDK)', url: `${JAVADOC}/java/lang/Record.html` },
      ],
      python: [
        { label: 'Classes (Python tutorial)', url: `${PYDOCS}/tutorial/classes.html` },
        { label: 'dataclasses (Python library)', url: `${PYDOCS}/library/dataclasses.html` },
      ],
    },
  },

  // ------------------------------------------------------------------- maps
  {
    id: 'maps',
    module: MODULE,
    title: 'Maps & dictionaries',
    summary: 'Look things up by name instead of by position.',
    minutes: 9,
    keywords: ['map', 'maps', 'dictionary', 'dict', 'hashmap', 'hash map', 'treemap', 'key', 'value', 'key value', 'lookup', 'count', 'counting', 'frequency', 'unordered_map', 'counter'],
    concept: { c: r`strcmp\s*\(|counts\s*\[`, cpp: r`\bmap\s*<|unordered_map\s*<`, java: r`\bMap\s*<|HashMap|TreeMap`, python: r`\{\s*"|\{\s*\}|dict\s*\(|\.items\s*\(` },
    alpha: {
      intro: {
        en: 'Arrays find things by number. Maps find things by **name**: "price of tea?" and boom, 10!',
        hi: 'Arrays number se dhoondhte hain. Maps **naam** se: "tea ka price?" aur boom, 10!',
      },
      done: { en: 'Maps mastered! Counting and lookups are easy for you now.', hi: 'Maps aa gaye! Ab counting aur lookups tere liye aasaan hain.' },
    },
    sections: [
      {
        kind: 'text',
        body: 'A **map** (Python calls it a **dictionary**) stores **key → value** pairs, like a phone book: you give the name (key) and get the number (value). Keys are unique: storing a key again replaces its value. Maps are perfect for **counting**: one key per thing, the value is how many times you saw it.',
        byLang: {
          c: 'C has no map built in. For a few items, an array of structs plus `strcmp` works. For counting small whole numbers or letters, a plain array works: `counts[value]++`.',
          cpp: 'C++ has `map` (keys kept sorted) and `unordered_map` (faster, no order), from `<map>` and `<unordered_map>`.',
          java: 'Java has `HashMap` (fast, no order) and `TreeMap` (keys sorted). Both are a `Map`.',
          python: 'Python dicts keep keys in the order you added them.',
        },
      },
      {
        kind: 'code',
        title: 'Prices by name',
        code: {
          c: r`#include <string.h>

struct Entry {
    char key[20];
    int value;
};

struct Entry prices[3] = {
    {"tea", 10},
    {"coffee", 25},
    {"samosa", 15}
};

int priceOf(const char *name) {
    for (int i = 0; i < 3; i++) {
        if (strcmp(prices[i].key, name) == 0) {
            return prices[i].value;
        }
    }
    return -1;   // not found
}

printf("coffee costs %d\n", priceOf("coffee"));
printf("juice costs %d\n", priceOf("juice"));`,
          cpp: r`#include <map>
#include <string>

map<string, int> prices = {
    {"tea", 10},
    {"coffee", 25},
    {"samosa", 15}
};

prices["juice"] = 30;   // add a new key
prices["tea"] = 12;     // change a value

cout << "coffee costs " << prices["coffee"] << endl;
cout << "items: " << prices.size() << endl;
if (prices.count("cake") == 0) {
    cout << "no cake" << endl;
}
for (auto item : prices) {
    cout << item.first << " = " << item.second << endl;
}`,
          java: r`import java.util.Map;
import java.util.TreeMap;

Map<String, Integer> prices = new TreeMap<>();
prices.put("tea", 10);
prices.put("coffee", 25);
prices.put("samosa", 15);

prices.put("juice", 30);   // add a new key
prices.put("tea", 12);     // change a value

System.out.println("coffee costs " + prices.get("coffee"));
System.out.println("items: " + prices.size());
if (!prices.containsKey("cake")) {
    System.out.println("no cake");
}
for (Map.Entry<String, Integer> item : prices.entrySet()) {
    System.out.println(item.getKey() + " = " + item.getValue());
}`,
          python: r`prices = {"tea": 10, "coffee": 25, "samosa": 15}

prices["juice"] = 30  # add a new key
prices["tea"] = 12    # change a value

print("coffee costs", prices["coffee"])
print("items:", len(prices))
if "cake" not in prices:
    print("no cake")
for name, price in prices.items():
    print(name, "=", price)`,
        },
        notes: {
          c: '`strcmp(a, b) == 0` means the two texts are equal. `==` on text compares addresses, not letters.',
          cpp: 'Careful: `prices["cake"]` **adds** "cake" with value 0. Use `count` or `find` to only check.',
          java: '`get` returns `null` for a missing key. `getOrDefault(key, 0)` is safer.',
          python: '`prices["cake"]` on a missing key is a `KeyError`; `prices.get("cake", 0)` gives 0 instead.',
        },
      },
      {
        kind: 'code',
        title: 'Counting things',
        body: 'Count how often each dice face came up.',
        code: {
          c: r`int rolls[] = {3, 6, 1, 3, 6, 3};
int counts[7] = {0};    // counts[1] .. counts[6], all 0

for (int i = 0; i < 6; i++) {
    counts[rolls[i]]++;
}
for (int face = 1; face <= 6; face++) {
    if (counts[face] > 0) {
        printf("%d: %d\n", face, counts[face]);
    }
}`,
          cpp: r`#include <map>

int rolls[] = {3, 6, 1, 3, 6, 3};
map<int, int> counts;

for (int roll : rolls) {
    counts[roll]++;     // a new key starts at 0
}
for (auto item : counts) {
    cout << item.first << ": " << item.second << endl;
}`,
          java: r`import java.util.Map;
import java.util.TreeMap;

int[] rolls = {3, 6, 1, 3, 6, 3};
Map<Integer, Integer> counts = new TreeMap<>();

for (int roll : rolls) {
    counts.put(roll, counts.getOrDefault(roll, 0) + 1);
}
for (Map.Entry<Integer, Integer> item : counts.entrySet()) {
    System.out.println(item.getKey() + ": " + item.getValue());
}`,
          python: r`rolls = [3, 6, 1, 3, 6, 3]
counts = {}

for roll in rolls:
    counts[roll] = counts.get(roll, 0) + 1

for face in sorted(counts):
    print(f"{face}: {counts[face]}")`,
        },
        notes: {
          c: 'This trick works because dice faces are small whole numbers: they can be array positions.',
          python: '`from collections import Counter` then `Counter(rolls)` does the counting in one line.',
        },
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Missing keys', body: 'Looking up a key that is not there crashes (Python), gives `null` (Java) or silently adds it (C++). Check first.' },
          { title: 'Expecting an order', body: '`HashMap` and `unordered_map` have no order. Use `TreeMap` / `map`, or sort the keys before printing.', langs: ['cpp', 'java'] },
          { title: 'Comparing text with `==`', body: 'Use `strcmp(a, b) == 0` to compare text in C.', langs: ['c'] },
          { title: '`int` in a Java map', body: 'Maps hold objects: write `Map<String, Integer>`, not `Map<String, int>`.', langs: ['java'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'maps-1',
        title: 'Letter counter',
        prompt: 'Read one word in **lowercase** and count each letter. Print the letters in **alphabetical order**, each with its count.\n\nInput `banana` → output:\n```\na 3\nb 1\nn 2\n```',
        starter: {
          c: r`#include <stdio.h>

char word[101];
scanf("%100s", word);
// count each letter (hint: an array of 26 counts), then print them
`,
          cpp: r`#include <iostream>
#include <string>
using namespace std;

string word;
cin >> word;
// count each letter in a map, then print them
`,
          java: r`import java.util.Scanner;

Scanner sc = new Scanner(System.in);
String word = sc.next();
// count each letter in a TreeMap, then print them
`,
          python: r`word = input()
# count each letter in a dictionary, then print them in order
`,
        },
        tests: [
          { stdin: 'banana', expected: 'a 3\nb 1\nn 2' },
          { stdin: 'hello', expected: 'e 1\nh 1\nl 2\no 1' },
          { stdin: 'zzz', expected: 'z 3' },
        ],
        mustUse: {
          pattern: { c: r`-\s*'a'`, cpp: r`\bmap\s*<`, java: r`\bMap\s*<`, python: r`\{\s*\}|dict\s*\(|Counter\s*\(` },
          message: 'Count with a map (a dictionary in Python). In C, use an array of 26 counts with `letter - \'a\'` as the position.',
        },
        hints: [
          {
            en: 'C: `counts[word[i] - \'a\']++` turns `a` into 0, `b` into 1, ... C++: `counts[ch]++`. Java: `getOrDefault(ch, 0) + 1`. Python: `counts.get(ch, 0) + 1`.',
            hi: 'C: `counts[word[i] - \'a\']++` se `a` 0 ban jaata hai, `b` 1, ... C++: `counts[ch]++`. Java: `getOrDefault(ch, 0) + 1`. Python: `counts.get(ch, 0) + 1`.',
          },
          {
            en: 'For alphabetical order use `map` (C++), `TreeMap` (Java), `sorted(counts)` (Python), or loop over the 26 letters (C).',
            hi: 'Alphabetical order ke liye `map` (C++), `TreeMap` (Java), `sorted(counts)` (Python), ya 26 letters pe loop (C).',
          },
        ],
        solution: {
          c: r`#include <stdio.h>

char word[101];
int counts[26] = {0};
scanf("%100s", word);
for (int i = 0; word[i] != '\0'; i++) {
    counts[word[i] - 'a']++;
}
for (int k = 0; k < 26; k++) {
    if (counts[k] > 0) {
        printf("%c %d\n", 'a' + k, counts[k]);
    }
}`,
          cpp: r`#include <iostream>
#include <map>
#include <string>
using namespace std;

string word;
cin >> word;
map<char, int> counts;
for (char ch : word) {
    counts[ch]++;
}
for (auto item : counts) {
    cout << item.first << " " << item.second << endl;
}`,
          java: r`import java.util.Map;
import java.util.Scanner;
import java.util.TreeMap;

Scanner sc = new Scanner(System.in);
String word = sc.next();
Map<Character, Integer> counts = new TreeMap<>();
for (char ch : word.toCharArray()) {
    counts.put(ch, counts.getOrDefault(ch, 0) + 1);
}
for (Map.Entry<Character, Integer> item : counts.entrySet()) {
    System.out.println(item.getKey() + " " + item.getValue());
}`,
          python: r`word = input()
counts = {}
for ch in word:
    counts[ch] = counts.get(ch, 0) + 1

for ch in sorted(counts):
    print(ch, counts[ch])`,
        },
      },
    ],
    links: {
      c: [{ label: 'strcmp (cppreference)', url: `${CPPREF}/c/string/byte/strcmp` }],
      cpp: [
        { label: 'std::map (cppreference)', url: `${CPPREF}/cpp/container/map` },
        { label: 'std::unordered_map (cppreference)', url: `${CPPREF}/cpp/container/unordered_map` },
      ],
      java: [
        { label: 'java.util.Map (your JDK)', url: `${JAVADOC}/java/util/Map.html` },
        { label: 'java.util.TreeMap (your JDK)', url: `${JAVADOC}/java/util/TreeMap.html` },
      ],
      python: [{ label: 'Dictionaries (Python tutorial)', url: `${PYDOCS}/tutorial/datastructures.html#dictionaries` }],
    },
  },
];
