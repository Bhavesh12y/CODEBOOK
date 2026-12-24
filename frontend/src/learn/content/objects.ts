import type { Topic } from '../types';
import { CPPREF, ORACLE, PYDOCS, r } from './shared';

const MODULE = 'Objects';

export const OBJECTS: Topic[] = [
  // ---------------------------------------------------------------- classes
  {
    id: 'classes',
    module: MODULE,
    title: 'Classes & objects',
    summary: 'Data plus the functions that work on it, in one neat package.',
    minutes: 10,
    keywords: ['class', 'classes', 'object', 'objects', 'oop', 'object oriented', 'method', 'methods', 'constructor', 'this', 'self', 'private', 'public', 'encapsulation', 'instance', 'member function', '__init__'],
    concept: {
      c: r`struct\s+\w+\s*\*\s*\w+\s*[,)]|->`,
      cpp: r`\bclass\s+\w+|\bpublic\s*:|\bprivate\s*:`,
      java: r`\bclass\s+\w+`,
      python: r`\bclass\s+\w+|\bself\b`,
    },
    alpha: {
      intro: {
        en: 'A struct holds data. A **class** holds data *and* knows how to work with it. Let us build objects!',
        hi: 'Struct sirf data rakhta hai. **Class** data bhi rakhti hai *aur* usse kaam karna bhi jaanti hai. Chal objects banate hain!',
      },
      done: { en: 'You are thinking in objects now. Classes done!', hi: 'Ab tu objects mein sochta hai. Classes ho gayi!' },
    },
    sections: [
      {
        kind: 'text',
        body: 'A **class** is a blueprint: it lists the data an object holds (**fields**) and the things it can do (**methods**). Each **object** made from it has its own copy of the fields. A **constructor** sets a new object up. Marking fields **private** means only the class\'s own methods may change them, so nobody can break the object by accident.',
        byLang: {
          c: 'C has no classes. The C way is a `struct` for the data, plus functions that take a **pointer** to it. `p->value` is short for `(*p).value`.',
          cpp: 'In C++ a class has `private:` and `public:` parts. Methods are written inside the class and use the fields directly.',
          java: 'In Java everything lives in classes. `private` hides a field; `new` makes an object and runs the constructor.',
          python: 'In Python every method takes `self` first: the object it was called on. A leading `_` in a name means "please do not touch from outside".',
        },
      },
      {
        kind: 'code',
        title: 'A counter object',
        code: {
          c: r`// C has no classes: a struct plus functions that take a pointer to it
struct Counter {
    int value;
};

void increment(struct Counter *c) {
    c->value++;
}

void reset(struct Counter *c) {
    c->value = 0;
}

struct Counter clicks = {0};
increment(&clicks);
increment(&clicks);
increment(&clicks);
printf("clicks: %d\n", clicks.value);
reset(&clicks);
printf("after reset: %d\n", clicks.value);`,
          cpp: r`class Counter {
private:
    int value = 0;            // only Counter's own code can touch this

public:
    void increment() { value++; }
    void reset() { value = 0; }
    int get() { return value; }
};

Counter clicks;
clicks.increment();
clicks.increment();
clicks.increment();
cout << "clicks: " << clicks.get() << endl;
clicks.reset();
cout << "after reset: " << clicks.get() << endl;`,
          java: r`class Counter {
    private int value = 0;    // only Counter's own code can touch this

    void increment() { value++; }
    void reset() { value = 0; }
    int get() { return value; }
}

Counter clicks = new Counter();
clicks.increment();
clicks.increment();
clicks.increment();
System.out.println("clicks: " + clicks.get());
clicks.reset();
System.out.println("after reset: " + clicks.get());`,
          python: r`class Counter:
    def __init__(self):
        self._value = 0  # "_" means: please don't touch from outside

    def increment(self):
        self._value += 1

    def reset(self):
        self._value = 0

    def get(self):
        return self._value

clicks = Counter()
clicks.increment()
clicks.increment()
clicks.increment()
print("clicks:", clicks.get())
clicks.reset()
print("after reset:", clicks.get())`,
        },
        notes: {
          c: '`c->value` reaches the field through the pointer. The function changes the caller\'s struct, not a copy.',
          cpp: 'Try `clicks.value = 5;` below: the compiler refuses, because `value` is private.',
          java: 'Try `clicks.value = 5;` below: the compiler refuses, because `value` is private.',
          python: '`clicks.increment()` is really `Counter.increment(clicks)`: that is where `self` comes from.',
        },
      },
      {
        kind: 'code',
        title: 'Constructors',
        body: 'A constructor fills in a new object, so every account starts with an owner and a balance.',
        code: {
          c: r`#include <string.h>

struct Account {
    char owner[20];
    int balance;
};

// a "constructor" in C is just a function that fills in a new struct
struct Account makeAccount(const char *name, int start) {
    struct Account acc;
    strcpy(acc.owner, name);
    acc.balance = start;
    return acc;
}

void deposit(struct Account *acc, int amount) {
    acc->balance += amount;
}

void show(struct Account *acc) {
    printf("%s has %d\n", acc->owner, acc->balance);
}

struct Account a = makeAccount("Asha", 100);
struct Account b = makeAccount("Ravi", 50);
deposit(&a, 25);
show(&a);
show(&b);`,
          cpp: r`#include <string>

class Account {
public:
    string owner;
    int balance;

    Account(string name, int start) {    // the constructor
        owner = name;
        balance = start;
    }

    void deposit(int amount) {
        balance += amount;
    }

    void show() {
        cout << owner << " has " << balance << endl;
    }
};

Account a("Asha", 100);
Account b("Ravi", 50);
a.deposit(25);
a.show();
b.show();`,
          java: r`class Account {
    String owner;
    int balance;

    Account(String owner, int start) {   // the constructor
        this.owner = owner;
        this.balance = start;
    }

    void deposit(int amount) {
        balance += amount;
    }

    void show() {
        System.out.println(owner + " has " + balance);
    }
}

Account a = new Account("Asha", 100);
Account b = new Account("Ravi", 50);
a.deposit(25);
a.show();
b.show();`,
          python: r`class Account:
    def __init__(self, owner, start):  # the constructor
        self.owner = owner
        self.balance = start

    def deposit(self, amount):
        self.balance += amount

    def show(self):
        print(self.owner, "has", self.balance)

a = Account("Asha", 100)
b = Account("Ravi", 50)
a.deposit(25)
a.show()
b.show()`,
        },
        notes: {
          cpp: 'The constructor has the class\'s name and no return type.',
          java: '`this.owner` is the field; plain `owner` is the parameter with the same name.',
          python: '`a` and `b` are two objects: depositing into `a` leaves `b` alone.',
        },
      },
      {
        kind: 'compare',
        title: 'Objects in four languages',
        rows: [
          { label: 'Make an object', values: { c: 'struct Account a = makeAccount("Asha", 100);', cpp: 'Account a("Asha", 100);', java: 'Account a = new Account("Asha", 100);', python: 'a = Account("Asha", 100)' } },
          { label: 'Call a method', values: { c: 'deposit(&a, 25);', cpp: 'a.deposit(25);', java: 'a.deposit(25);', python: 'a.deposit(25)' } },
          { label: 'The object itself', values: { c: 'acc  (a pointer)', cpp: 'this', java: 'this', python: 'self' } },
          { label: 'Hide a field', values: { c: '(not possible)', cpp: 'private:', java: 'private', python: '_name  (a convention)' } },
        ],
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Missing `;` after the class', body: 'A C++ class ends with `};`.', langs: ['cpp'] },
          { title: 'Forgetting `self`', body: 'Every method needs `self` as its first parameter, and fields are always `self.something`.', langs: ['python'] },
          { title: 'Forgetting `new`', body: '`Account a;` is only a name. `Account a = new Account(...)` makes the object.', langs: ['java'] },
          { title: 'A constructor with a return type', body: '`void Account(...)` is a normal method, not a constructor, so it never runs on `new`.', langs: ['cpp', 'java'] },
          { title: 'Passing the struct, not a pointer', body: '`deposit(a, 25)` would change a copy. Pass `&a` and take `struct Account *`.', langs: ['c'] },
        ],
      },
      {
        kind: 'challenge',
        id: 'classes-1',
        title: 'Bank account',
        prompt: 'Read three numbers: a **starting balance**, an amount to **deposit**, and an amount to **withdraw**. Make a `BankAccount` (a struct with functions in C) with methods `addMoney` and `takeMoney`.\n\n`takeMoney` must refuse to go below zero: if there is not enough money, it prints `not enough money` and changes nothing. At the end print the balance.\n\nInput `100 50 30` → output `120`.\nInput `100 0 500` → output:\n```\nnot enough money\n100\n```',
        starter: {
          c: r`#include <stdio.h>

// make struct BankAccount with a balance, and
// void addMoney(struct BankAccount *acc, int amount)
// void takeMoney(struct BankAccount *acc, int amount)

int start, added, taken;
scanf("%d %d %d", &start, &added, &taken);
`,
          cpp: r`#include <iostream>
using namespace std;

// make class BankAccount with a private balance, a constructor,
// and methods addMoney, takeMoney and getBalance

int start, added, taken;
cin >> start >> added >> taken;
`,
          java: r`import java.util.Scanner;

// make class BankAccount with a private balance, a constructor,
// and methods addMoney, takeMoney and getBalance

Scanner sc = new Scanner(System.in);
int start = sc.nextInt();
int added = sc.nextInt();
int taken = sc.nextInt();
`,
          python: r`# make class BankAccount with a balance, and methods
# add_money and take_money

start, added, taken = map(int, input().split())
`,
        },
        tests: [
          { stdin: '100 50 30', expected: '120' },
          { stdin: '100 0 500', expected: 'not enough money\n100' },
          { stdin: '0 20 20', expected: '0' },
        ],
        mustUse: {
          pattern: { c: r`struct\s+\w+\s*\*`, cpp: r`\b(class|struct)\s+\w+`, java: r`\bclass\s+\w+`, python: r`\bclass\s+\w+` },
          message: 'Make a `BankAccount` class (in C: a struct plus functions that take a pointer to it).',
        },
        hints: [
          { en: 'The constructor (or `= {start}` in C) sets the starting balance.', hi: 'Constructor (ya C mein `= {start}`) starting balance set karta hai.' },
          { en: 'In `takeMoney`: `if (amount > balance)` print the message; otherwise subtract.', hi: '`takeMoney` mein: `if (amount > balance)` to message print kar; warna minus kar.' },
        ],
        solution: {
          c: r`#include <stdio.h>

struct BankAccount {
    int balance;
};

void addMoney(struct BankAccount *acc, int amount) {
    acc->balance += amount;
}

void takeMoney(struct BankAccount *acc, int amount) {
    if (amount > acc->balance) {
        printf("not enough money\n");
    } else {
        acc->balance -= amount;
    }
}

int start, added, taken;
scanf("%d %d %d", &start, &added, &taken);
struct BankAccount acc = {start};
addMoney(&acc, added);
takeMoney(&acc, taken);
printf("%d\n", acc.balance);`,
          cpp: r`#include <iostream>
using namespace std;

class BankAccount {
private:
    int balance;

public:
    BankAccount(int start) {
        balance = start;
    }

    void addMoney(int amount) {
        balance += amount;
    }

    void takeMoney(int amount) {
        if (amount > balance) {
            cout << "not enough money" << endl;
        } else {
            balance -= amount;
        }
    }

    int getBalance() {
        return balance;
    }
};

int start, added, taken;
cin >> start >> added >> taken;
BankAccount acc(start);
acc.addMoney(added);
acc.takeMoney(taken);
cout << acc.getBalance() << endl;`,
          java: r`import java.util.Scanner;

class BankAccount {
    private int balance;

    BankAccount(int start) {
        balance = start;
    }

    void addMoney(int amount) {
        balance += amount;
    }

    void takeMoney(int amount) {
        if (amount > balance) {
            System.out.println("not enough money");
        } else {
            balance -= amount;
        }
    }

    int getBalance() {
        return balance;
    }
}

Scanner sc = new Scanner(System.in);
int start = sc.nextInt();
int added = sc.nextInt();
int taken = sc.nextInt();
BankAccount acc = new BankAccount(start);
acc.addMoney(added);
acc.takeMoney(taken);
System.out.println(acc.getBalance());`,
          python: r`class BankAccount:
    def __init__(self, start):
        self.balance = start

    def add_money(self, amount):
        self.balance += amount

    def take_money(self, amount):
        if amount > self.balance:
            print("not enough money")
        else:
            self.balance -= amount

start, added, taken = map(int, input().split())
acc = BankAccount(start)
acc.add_money(added)
acc.take_money(taken)
print(acc.balance)`,
        },
      },
    ],
    links: {
      c: [{ label: 'struct (cppreference)', url: `${CPPREF}/c/language/struct` }],
      cpp: [
        { label: 'Classes (cppreference)', url: `${CPPREF}/cpp/language/classes` },
        { label: 'Constructors and member initializer lists (cppreference)', url: `${CPPREF}/cpp/language/initializer_list` },
      ],
      java: [
        { label: 'Classes and objects (Java tutorial)', url: `${ORACLE}/javaOO/index.html` },
        { label: 'Constructors (Java tutorial)', url: `${ORACLE}/javaOO/constructors.html` },
      ],
      python: [{ label: 'Classes (Python tutorial)', url: `${PYDOCS}/tutorial/classes.html` }],
    },
  },

  // ------------------------------------------------------------ inheritance
  {
    id: 'inheritance',
    module: MODULE,
    title: 'Inheritance',
    summary: 'Build a new class on top of an old one, and let each child do things its own way.',
    minutes: 10,
    keywords: ['inheritance', 'inherit', 'extends', 'subclass', 'superclass', 'parent class', 'child class', 'base class', 'derived class', 'override', 'overriding', 'virtual', 'polymorphism', 'super', 'is a'],
    concept: {
      c: r`struct\s+\w+\s+base\b|\bkind\b`,
      cpp: r`:\s*public\s+\w+`,
      java: r`\bextends\s+\w+`,
      python: r`\bclass\s+\w+\s*\(\s*\w+\s*\)`,
    },
    alpha: {
      intro: {
        en: 'A bike **is a** vehicle. A manager **is an** employee. Inheritance lets one class build on another!',
        hi: 'Bike **ek** vehicle hai. Manager **ek** employee hai. Inheritance se ek class doosri ke upar banti hai!',
      },
      done: { en: 'Inheritance done! That was the hardest page in Objects. Proud of you!', hi: 'Inheritance ho gaya! Objects ka sabse mushkil page tha. Mujhe tujh pe garv hai!' },
    },
    sections: [
      {
        kind: 'text',
        body: 'A **child** class (subclass) starts with everything its **parent** class has, and adds more. Use it for an "**is a**" relation: a `Bike` is a `Vehicle`. A child can also **override** a parent method: same name, its own behaviour. Then code that only knows "this is some `Employee`" still gets the right `pay()` for a manager or an intern. That is called **polymorphism**.',
        byLang: {
          c: 'C has no inheritance. Two common tricks: put the "parent" struct inside as the first field, or keep a `kind` field and `switch` on it.',
          cpp: 'In C++: `class Bike : public Vehicle`. A method the child may override must be marked `virtual` in the parent; write `override` in the child.',
          java: 'In Java: `class Bike extends Vehicle`. Every method can be overridden; `@Override` asks the compiler to check you really did.',
          python: 'In Python: `class Bike(Vehicle):`. `super()` reaches the parent, for example `super().__init__(...)`.',
        },
      },
      {
        kind: 'code',
        title: 'A child gets the parent\'s stuff',
        code: {
          c: r`#include <string.h>

struct Vehicle {
    char name[20];
    int wheels;
};

void describe(struct Vehicle *v) {
    printf("%s has %d wheels\n", v->name, v->wheels);
}

// C has no inheritance: put the "parent" inside, as the first field
struct Bike {
    struct Vehicle base;
    int gears;
};

struct Bike b;
strcpy(b.base.name, "Hero");
b.base.wheels = 2;
b.gears = 6;
describe(&b.base);               // the Vehicle part works with Vehicle code
printf("%s rides in gear %d\n", b.base.name, b.gears);`,
          cpp: r`#include <string>

class Vehicle {
public:
    string name;
    int wheels;

    void describe() {
        cout << name << " has " << wheels << " wheels" << endl;
    }
};

class Bike : public Vehicle {    // a Bike IS A Vehicle
public:
    int gears;

    void ride() {
        cout << name << " rides in gear " << gears << endl;
    }
};

Bike b;
b.name = "Hero";                 // from Vehicle
b.wheels = 2;
b.gears = 6;                     // Bike's own
b.describe();
b.ride();`,
          java: r`class Vehicle {
    String name;
    int wheels;

    void describe() {
        System.out.println(name + " has " + wheels + " wheels");
    }
}

class Bike extends Vehicle {     // a Bike IS A Vehicle
    int gears;

    void ride() {
        System.out.println(name + " rides in gear " + gears);
    }
}

Bike b = new Bike();
b.name = "Hero";                 // from Vehicle
b.wheels = 2;
b.gears = 6;                     // Bike's own
b.describe();
b.ride();`,
          python: r`class Vehicle:
    def __init__(self, name, wheels):
        self.name = name
        self.wheels = wheels

    def describe(self):
        print(self.name, "has", self.wheels, "wheels")

class Bike(Vehicle):  # a Bike IS A Vehicle
    def __init__(self, name, gears):
        super().__init__(name, 2)  # let Vehicle set up its part
        self.gears = gears

    def ride(self):
        print(self.name, "rides in gear", self.gears)

b = Bike("Hero", 6)
b.describe()  # from Vehicle
b.ride()      # Bike's own`,
        },
      },
      {
        kind: 'code',
        title: 'Overriding: same call, different result',
        code: {
          c: r`// one struct, a "kind" field, and a switch
struct Employee {
    char name[20];
    char kind;       // 'e' employee, 'm' manager, 'i' intern
};

int pay(struct Employee *e) {
    switch (e->kind) {
        case 'm': return 30000 + 20000;
        case 'i': return 10000;
        default:  return 30000;
    }
}

struct Employee team[3] = {
    {"Asha", 'e'},
    {"Ravi", 'm'},
    {"Meena", 'i'}
};

for (int i = 0; i < 3; i++) {
    printf("%s earns %d\n", team[i].name, pay(&team[i]));
}`,
          cpp: r`#include <string>
#include <vector>

class Employee {
public:
    string name;
    Employee(string n) { name = n; }
    virtual int pay() { return 30000; }   // virtual: children may override
    virtual ~Employee() {}
};

class Manager : public Employee {
public:
    Manager(string n) : Employee(n) {}
    int pay() override { return Employee::pay() + 20000; }  // parent's pay + bonus
};

class Intern : public Employee {
public:
    Intern(string n) : Employee(n) {}
    int pay() override { return 10000; }
};

Employee asha("Asha");
Manager ravi("Ravi");
Intern meena("Meena");
vector<Employee *> team = {&asha, &ravi, &meena};
for (Employee *person : team) {
    cout << person->name << " earns " << person->pay() << endl;
}`,
          java: r`class Employee {
    String name;
    Employee(String name) { this.name = name; }
    int pay() { return 30000; }
}

class Manager extends Employee {
    Manager(String name) { super(name); }
    @Override
    int pay() { return super.pay() + 20000; }   // parent's pay + bonus
}

class Intern extends Employee {
    Intern(String name) { super(name); }
    @Override
    int pay() { return 10000; }
}

Employee[] team = { new Employee("Asha"), new Manager("Ravi"), new Intern("Meena") };
for (Employee person : team) {
    System.out.println(person.name + " earns " + person.pay());
}`,
          python: r`class Employee:
    def __init__(self, name):
        self.name = name

    def pay(self):
        return 30000

class Manager(Employee):
    def pay(self):
        return super().pay() + 20000  # parent's pay + bonus

class Intern(Employee):
    def pay(self):
        return 10000

team = [Employee("Asha"), Manager("Ravi"), Intern("Meena")]
for person in team:
    print(person.name, "earns", person.pay())`,
        },
        notes: {
          c: 'The switch has to know every kind. Real inheritance lets you add a new kind without touching old code.',
          cpp: 'Without `virtual`, `person->pay()` would always run `Employee::pay`, even for a manager.',
          java: 'The loop only knows "an Employee", yet each object runs its own `pay()`.',
          python: 'The loop only knows "an Employee", yet each object runs its own `pay()`.',
        },
      },
      {
        kind: 'mistakes',
        items: [
          { title: 'Forgetting `virtual`', body: 'Without `virtual` in the parent, calls through a parent pointer or reference never reach the child\'s version.', langs: ['cpp'] },
          { title: 'Forgetting `public`', body: '`class Bike : Vehicle` inherits privately; the parent\'s methods are hidden. Write `: public Vehicle`.', langs: ['cpp'] },
          { title: 'Not calling the parent constructor', body: 'If the parent constructor takes values, the child must pass them: `super(name)` (Java), `super().__init__(...)` (Python), `: Employee(n)` (C++).', langs: ['cpp', 'java', 'python'] },
          { title: 'A spelling slip', body: 'Override `pay` as `Pay` and you made a new method instead. `@Override` (Java) and `override` (C++) catch this.', langs: ['cpp', 'java', 'python'] },
          { title: 'Using it for "has a"', body: 'A car **has** wheels; it is not a wheel. Use a field for "has a", inheritance only for "is a".' },
        ],
      },
      {
        kind: 'challenge',
        id: 'inheritance-1',
        title: 'Animal sounds',
        prompt: 'Make a base class `Animal` with a method `speak()`, and two children, `Dog` and `Cat`, that override it to print `Woof` and `Meow`.\n\nRead three words (`dog` or `cat`) on one line. For each word, use the right object and call `speak()`.\n\nInput `dog cat dog` → output:\n```\nWoof\nMeow\nWoof\n```\n\nIn C, use one struct with a `kind` field and a function that checks it.',
        starter: {
          c: r`#include <stdio.h>
#include <string.h>

// one struct Animal with a "kind" (text), and
// void speak(struct Animal *a) that prints Woof or Meow

char word[10];
for (int i = 0; i < 3; i++) {
    scanf("%9s", word);
    // ...
}
`,
          cpp: r`#include <iostream>
#include <string>
using namespace std;

// class Animal with a virtual speak(), then Dog and Cat that override it

string word;
for (int i = 0; i < 3; i++) {
    cin >> word;
    // ...
}
`,
          java: r`import java.util.Scanner;

// class Animal with speak(), then Dog and Cat that override it

Scanner sc = new Scanner(System.in);
for (int i = 0; i < 3; i++) {
    String word = sc.next();
    // ...
}
`,
          python: r`# class Animal with speak(), then Dog and Cat that override it

for word in input().split():
    pass  # make the right animal and call speak()
`,
        },
        tests: [
          { stdin: 'dog cat dog', expected: 'Woof\nMeow\nWoof' },
          { stdin: 'cat cat cat', expected: 'Meow\nMeow\nMeow' },
          { stdin: 'dog dog cat', expected: 'Woof\nWoof\nMeow' },
        ],
        mustUse: {
          pattern: { c: '', cpp: r`:\s*public\s+\w+`, java: r`\bextends\s+\w+`, python: r`\bclass\s+\w+\s*\(\s*\w+\s*\)` },
          message: 'Make `Dog` and `Cat` children of `Animal`: `: public Animal` (C++), `extends Animal` (Java), `class Dog(Animal)` (Python).',
        },
        hints: [
          { en: 'Each child has its own `speak()` that prints its sound.', hi: 'Har child ka apna `speak()` hai jo apni awaaz print karta hai.' },
          {
            en: 'Pick the object with an if: `word == "dog"` (C++), `word.equals("dog")` (Java), `word == "dog"` (Python), `strcmp(word, "dog") == 0` (C).',
            hi: 'If se object chuno: `word == "dog"` (C++), `word.equals("dog")` (Java), `word == "dog"` (Python), `strcmp(word, "dog") == 0` (C).',
          },
        ],
        solution: {
          c: r`#include <stdio.h>
#include <string.h>

struct Animal {
    char kind[10];
};

void speak(struct Animal *a) {
    if (strcmp(a->kind, "dog") == 0) {
        printf("Woof\n");
    } else {
        printf("Meow\n");
    }
}

char word[10];
for (int i = 0; i < 3; i++) {
    scanf("%9s", word);
    struct Animal pet;
    strcpy(pet.kind, word);
    speak(&pet);
}`,
          cpp: r`#include <iostream>
#include <string>
using namespace std;

class Animal {
public:
    virtual void speak() { cout << "..." << endl; }
    virtual ~Animal() {}
};

class Dog : public Animal {
public:
    void speak() override { cout << "Woof" << endl; }
};

class Cat : public Animal {
public:
    void speak() override { cout << "Meow" << endl; }
};

void makeNoise(Animal &animal) {
    animal.speak();   // runs Dog's or Cat's speak
}

Dog dog;
Cat cat;
string word;
for (int i = 0; i < 3; i++) {
    cin >> word;
    if (word == "dog") {
        makeNoise(dog);
    } else {
        makeNoise(cat);
    }
}`,
          java: r`import java.util.Scanner;

class Animal {
    void speak() { System.out.println("..."); }
}

class Dog extends Animal {
    @Override
    void speak() { System.out.println("Woof"); }
}

class Cat extends Animal {
    @Override
    void speak() { System.out.println("Meow"); }
}

Scanner sc = new Scanner(System.in);
for (int i = 0; i < 3; i++) {
    String word = sc.next();
    Animal pet = word.equals("dog") ? new Dog() : new Cat();
    pet.speak();
}`,
          python: r`class Animal:
    def speak(self):
        print("...")

class Dog(Animal):
    def speak(self):
        print("Woof")

class Cat(Animal):
    def speak(self):
        print("Meow")

for word in input().split():
    pet = Dog() if word == "dog" else Cat()
    pet.speak()`,
        },
      },
    ],
    links: {
      c: [{ label: 'struct (cppreference)', url: `${CPPREF}/c/language/struct` }],
      cpp: [
        { label: 'Derived classes (cppreference)', url: `${CPPREF}/cpp/language/derived_class` },
        { label: 'virtual functions (cppreference)', url: `${CPPREF}/cpp/language/virtual` },
      ],
      java: [
        { label: 'Inheritance (Java tutorial)', url: `${ORACLE}/IandI/subclasses.html` },
        { label: 'Overriding methods (Java tutorial)', url: `${ORACLE}/IandI/override.html` },
      ],
      python: [{ label: 'Inheritance (Python tutorial)', url: `${PYDOCS}/tutorial/classes.html#inheritance` }],
    },
  },
];
