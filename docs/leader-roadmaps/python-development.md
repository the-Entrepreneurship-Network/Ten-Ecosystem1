# Python Development

A fresher Python developer usually works on the backend of a product: building and fixing APIs, writing database queries, scripts and tests, and reviewing code with the team. This roadmap goes from your first Python program to Django, REST APIs, SQL, testing, Docker and deployment, with two weeks of problem solving for coding rounds. It ends with a deployed capstone project, a one-page resume and mock interviews.

**By the end of week 12 you and your students can:**
- Write clean Python with data structures, functions, OOP, exceptions, files, generators, decorators and type hints, and explain each idea in an interview.
- Solve easy and medium DSA problems in Python with common patterns, and state their time and space complexity.
- Design a normalised database and write SQL with joins, grouping and subqueries, both directly and through an ORM.
- Build, test and deploy a Django REST API with authentication, pytest tests, Docker and GitHub Actions CI.
- Show a deployed capstone project, a clean GitHub profile and a one-page resume, and handle technical and HR rounds in mock interviews.

## Before week 1
- Install Python 3.13 or newer from [python.org](https://www.python.org/downloads/), then open a new terminal and check that `python --version` works (on Windows, `py --version` also works).
- Install [Visual Studio Code](https://code.visualstudio.com/download) and its Python extension by Microsoft.
- Install Git using the steps in [Installing Git](https://git-scm.com/book/en/v2/Getting-Started-Installing-Git), then set your name and email with `git config --global user.name` and `git config --global user.email`.
- Make free accounts on [GitHub](https://github.com/signup) and [LeetCode](https://leetcode.com/). Pick a professional GitHub username, because it will go on your resume.
- For weeks 10 and 11: install Docker Desktop if your laptop can run it (on Windows it needs WSL 2), or use a GitHub Codespace from the free monthly hours of a personal account. Also make a free PythonAnywhere Beginner account for deployment.

## Week 1: Python basics and your setup

**Goal:** Set up Python and write small programs that take input, make decisions and repeat work.

**Topics**
- Running Python: the REPL, `.py` files, and VS Code with the Python extension and its debugger
- Terminal basics: `cd`, `ls` (or `dir` on Windows), `mkdir` and `python file.py`
- Variables, naming rules and dynamic typing; checking types with `type()`
- Core types `int`, `float`, `str`, `bool` and `None`; converting with `int()`, `float()` and `str()`
- `input()`, `print()` and f-strings
- Operators: arithmetic (`/`, `//`, `%`, `**`), comparison and logical (`and`, `or`, `not`)
- `if`, `elif` and `else`, including nested conditions
- `for` and `while` loops, `range()`, `break`, `continue`, `pass` and `else` on loops

**Learn first (free)**
- [The Python Tutorial](https://docs.python.org/3/tutorial/index.html) (Docs): read chapter 3 (An Informal Introduction to Python) and sections 4.1 to 4.5 (`if`, `for`, `range()`, `break` and `continue`, `else` on loops). About 1 hour.
- [Python Programming Beginner Tutorials](https://www.youtube.com/playlist?list=PL-osiE80TeTskrapNbzXhwoFUiLCjGgY7) (YouTube, Corey Schafer): watch videos 1, 3, 6 and 7 (install and setup, integers and floats, conditionals and booleans, loops). About 55 minutes.
- [Getting Started with Python in VS Code](https://code.visualstudio.com/docs/python/python-tutorial) (Docs): follow it once to create, run and debug a small program. About 30 minutes.
- [Python Language Full Course (2026)](https://www.youtube.com/playlist?list=PLGjplNEQ1it8-0CmoljS5yeV-GlKSUEt0) (Hindi, YouTube, Shradha Khapra): Hindi option for this week. Watch Lecture 1 (variables, data types, operators and input; 1 hour 22 minutes), Lecture 2 (strings and conditional statements; 56 minutes) and Lecture 5 (loops; 1 hour 4 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Setup and first program: check the install, tour VS Code, run `hello.py` and try the REPL live | Leader |
| Tue | Variables, types and input: build a km-to-miles converter with `input()` and f-strings live | Sub-leader 1 |
| Wed | Operators and if, elif, else: build a marks-to-grade calculator live | Sub-leader 2 |
| Thu | Loops and range: print a multiplication table, then code a number-guessing game live | Sub-leader 1 |
| Fri | Review and interview drill: this week's 8 questions, plus FizzBuzz on the board | Leader |

**Hands-on task**
Build `marks_report.py`: it asks for a student's name and marks in five subjects, prints the total, percentage and grade using `if` and `elif`, and repeats for more students until the user types `q`. Create a public GitHub repo called `python-weekly` and upload the file through the GitHub website. Done when:
- The script gives correct results for three test cases that you list in the README.
- Invalid marks (letters, or numbers outside 0 to 100) get a clear message instead of a crash, using checks like `str.isdigit()`.
- The repo has a README that explains how to run the script.

**Interview questions**
1. **Is Python compiled or interpreted?** Both, in a way. CPython first compiles your code to bytecode (the `.pyc` files), then the Python virtual machine interprets that bytecode, so we usually call Python an interpreted language.
2. **What does "dynamically typed" mean?** You do not declare types; the type belongs to the value and is checked while the program runs. So `x = 5` and later `x = "five"` is allowed.
3. **What is the difference between `/`, `//` and `%`?** `/` is true division and always gives a float (7 / 2 is 3.5). `//` is floor division (7 // 2 is 3, and -7 // 2 is -4), and `%` gives the remainder (7 % 2 is 1).
4. **What is the difference between `==` and `is`?** `==` checks whether two values are equal. `is` checks whether both names point to the same object in memory; use it for `None`, as in `if x is None`.
5. **What is the difference between `break`, `continue` and `pass`?** `break` leaves the loop, and `continue` skips to the next round of the loop. `pass` does nothing; it is a placeholder where Python needs a statement.
6. **What does `range(2, 10, 3)` produce, and is it a list?** It produces 2, 5 and 8, because the stop value is never included. It is a lazy `range` object that makes numbers on demand; wrap it in `list()` to see them all.
7. **Write FizzBuzz for 1 to 100. What is your approach?** Loop with `for i in range(1, 101)`. Check divisibility by 15 first, then 3, then 5, and otherwise print the number; this runs in O(n) time.
8. **How would you check whether a number is prime?** Return False for numbers below 2, then try divisors from 2 while `i * i` is at most n; if any divides evenly, it is not prime. This takes O(√n) time instead of O(n).

## Week 2: Strings and collections

**Goal:** Store and process data with strings, lists, tuples, sets and dictionaries, and understand how mutability affects your code.

**Topics**
- Strings: indexing, slicing (`s[::-1]`), methods like `split()`, `join()`, `strip()`, `replace()` and `find()`, and why strings are immutable
- Lists: `append()`, `extend()`, `insert()`, `pop()`, `remove()`, slicing and nested lists
- Tuples, packing and unpacking, and when to use a tuple
- Sets: unique items, `union()`, `intersection()`, `difference()` and fast membership tests
- Dictionaries: keys and values, `get()`, `items()`, `setdefault()`, looping and insertion order
- List, set and dict comprehensions
- Mutable vs immutable objects, references and `id()`, shallow vs deep copy
- Sorting with `sorted()` and `list.sort()`, using `key=` and `reverse=`

**Learn first (free)**
- [Python Programming Beginner Tutorials](https://www.youtube.com/playlist?list=PL-osiE80TeTskrapNbzXhwoFUiLCjGgY7) (YouTube, Corey Schafer): watch videos 2, 4, 5 and 19 (strings; lists, tuples and sets; dictionaries; sorting lists, tuples and objects). About 1 hour 15 minutes.
- [5. Data Structures](https://docs.python.org/3/tutorial/datastructures.html) (Docs): read sections 5.1 to 5.6 (more on lists, list comprehensions, `del`, tuples, sets, dictionaries and looping techniques). About 1 hour.
- [copy — Shallow and deep copy operations](https://docs.python.org/3/library/copy.html) (Docs): read the short explanation at the top of the page and try it on a nested list. About 10 minutes.
- [Chai aur Python](https://www.youtube.com/playlist?list=PLu71SKxNbfoBsMugTFALhdLlZ5VOqCg2s) (Hindi, YouTube, Chai aur Code): watch videos 5, 7, 9, 10 and 11 (mutable and immutable; copy, reference counts and slicing; strings; lists; dictionaries). About 2 hours 15 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Strings and slicing: build a palindrome checker and a word reverser live | Leader |
| Tue | Lists and tuples: manage a list of marks with append, sort, slicing and unpacking live | Sub-leader 1 |
| Wed | Dictionaries and sets: build a phone book and remove duplicate names live | Sub-leader 2 |
| Thu | Comprehensions, copying and sorting: show the nested-list copy bug, fix it with `deepcopy`, then sort students by marks with `key=` live | Sub-leader 2 |
| Fri | Review and interview drill: this week's 8 questions, plus "remove duplicates but keep the order" on the board | Leader |

**Hands-on task**
Start the project that will grow into your capstone: `planner.py`, a study planner that stores tasks as a list of dicts with `title`, `subject`, `due` (as `YYYY-MM-DD`) and `done`. Give it a menu to add a task, mark one done, list tasks sorted by due date, list one subject's tasks and show how many tasks each subject has, then push it to `python-weekly`. Done when:
- Tasks are sorted with `sorted()` and a `key` function, and each subject is shown once using a set.
- The count per subject comes from a dict and is correct for your sample data.
- A short function in the file shows the shallow-copy bug with nested lists and how `deepcopy` fixes it.

**Interview questions**
1. **What is the difference between a list and a tuple?** A list is mutable, so you can add, remove and change items; a tuple is immutable. Tuples are a little faster and can be dictionary keys if all their items are hashable, so use them for fixed records like coordinates.
2. **Which Python types are mutable and which are immutable?** Mutable: list, dict, set and most custom objects. Immutable: int, float, bool, str, tuple and frozenset; "changing" an immutable value actually creates a new object.
3. **What is the difference between a shallow copy and a deep copy?** A shallow copy (`list.copy()`, slicing or `copy.copy()`) makes a new outer object but shares the inner objects. A deep copy (`copy.deepcopy()`) also copies every nested object, so changing an inner list does not affect the original.
4. **How does a dictionary work, and what can be a key?** A dict is a hash table, so lookup, insert and delete are O(1) on average. Keys must be hashable, like a str, an int or a tuple of immutable items, and since Python 3.7 a dict keeps insertion order.
5. **What is the difference between `sort()` and `sorted()`?** `list.sort()` sorts the list in place and returns `None`. `sorted()` works on any iterable and returns a new list; both are stable and accept `key` and `reverse`.
6. **What is a list comprehension? Can you give an example?** It is a short way to build a list from an iterable with an optional condition. `[x * x for x in range(10) if x % 2 == 0]` gives `[0, 4, 16, 36, 64]`.
7. **Remove duplicates from a list but keep the original order. What is your approach?** Walk the list, keep a set of items already seen, and add an item to the result only if it is not in the set; `list(dict.fromkeys(items))` does the same in one line. It takes O(n) time and O(n) extra space.
8. **How would you count how often each word appears in a sentence?** Split the sentence into words with `split()`, then loop and update a dict with `counts[word] = counts.get(word, 0) + 1`. For the most common words, sort `counts.items()` by the count in reverse order.

## Week 3: Functions, modules and Git

**Goal:** Write reusable functions, organise code into modules, manage packages with a virtual environment, and track your work with Git and GitHub.

**Topics**
- Defining functions, `return`, default and keyword arguments
- `*args` and `**kwargs`, unpacking arguments, positional-only and keyword-only parameters
- Scope and the LEGB rule; `global` and `nonlocal`
- Functions as values: `lambda`, `map()`, `filter()` and `sorted(key=...)`
- Recursion basics: base case, call stack and the recursion limit
- Modules and packages, `import`, `__init__.py` and `if __name__ == "__main__":`
- `pip`, `venv` and `requirements.txt` (you will also see `uv`, a faster tool for the same jobs)
- Git and GitHub: `init`, `add`, `commit`, `status`, `log`, `branch`, `merge`, `push`, `pull`, `.gitignore` and pull requests

**Learn first (free)**
- [Python Programming Beginner Tutorials](https://www.youtube.com/playlist?list=PL-osiE80TeTskrapNbzXhwoFUiLCjGgY7) (YouTube, Corey Schafer): watch videos 8, 9 and 18 (functions; modules and the standard library; variable scope and the LEGB rule), plus video 24 (venv on Mac and Linux) or video 25 (venv on Windows). About 1 hour 20 minutes.
- [The Python Tutorial](https://docs.python.org/3/tutorial/index.html) (Docs): read sections 4.8 and 4.9 (defining functions, default and keyword arguments, `*args`, `**kwargs` and lambda), 6.1 to 6.4 (modules and packages) and chapter 12 (virtual environments and pip). About 1 hour 15 minutes.
- [Pro Git](https://git-scm.com/book/en/v2) (Book, git-scm.com): read sections 2.1 to 2.5 (getting a repository, recording changes, history, undoing things, remotes) and 3.1 to 3.2 (branches, basic branching and merging). About 1 hour.
- [Complete Git and GitHub Tutorial for Beginners](https://www.youtube.com/watch?v=Ez8F0nW6S-w) (Hindi, YouTube, Apna College): the whole video, covering commits, branches, merging, pull requests and forks. About 1 hour 15 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Functions and arguments: write `average(*nums)` and a `greet()` function with default and keyword arguments live | Leader |
| Tue | Scope, lambda, map and filter: an LEGB demo, then sort and filter a list of student dicts live | Sub-leader 1 |
| Wed | Recursion, modules and packages: factorial and Fibonacci, then move helpers into `utils.py` and import them live | Sub-leader 2 |
| Thu | pip, venv and Git: create a venv and install a package, then init, commit, branch, push and open a pull request live | Sub-leader 1 |
| Fri | Review and interview drill: this week's 8 questions, plus spotting the mutable default argument bug | Leader |

**Hands-on task**
Split the planner into a package: `planner/tasks.py` for the task functions, `planner/storage.py` (empty for now) and `main.py` for the menu. Work inside a venv, use one third-party package such as `tabulate` to print tables, and move the project into its own repo `study-planner`, using Git from the terminal. Done when:
- In a fresh venv, `pip install -r requirements.txt` followed by `python main.py` works.
- Every function has a docstring, and none uses a mutable default argument.
- The repo has at least five meaningful commits, a `.gitignore` for `.venv` and `__pycache__`, and one feature branch merged through a pull request.

**Interview questions**
1. **What are `*args` and `**kwargs`?** `*args` collects extra positional arguments into a tuple, and `**kwargs` collects extra keyword arguments into a dict. They let one function accept a flexible number of arguments.
2. **What is the LEGB rule?** It is the order in which Python looks up a name: Local, Enclosing function, Global (module), then Built-in. To assign to an outer name you need `global` or `nonlocal`, but returning values is usually cleaner.
3. **Why is a mutable default argument dangerous?** Default values are created once, when the function is defined, so `def add(item, items=[])` shares the same list across calls. Use `items=None` and create a new list inside the function.
4. **What is a lambda, and where would you use one?** A lambda is a small anonymous function with a single expression, like `lambda s: s["marks"]`. It is handy as the `key` for `sorted()`, `min()` and `max()`, or with `map()` and `filter()`.
5. **What is the difference between a module and a package?** A module is a single `.py` file, and a package is a folder of modules, usually with an `__init__.py`, imported with dotted names like `planner.tasks`. Put demo code under `if __name__ == "__main__":` so it runs only when the file is run directly, not when it is imported.
6. **What is the difference between Git and GitHub?** Git is the version control tool that tracks changes to your project on your own machine. GitHub is a website that hosts Git repositories online and adds pull requests, issues and Actions for teamwork.
7. **Write a recursive function for factorial. What is its complexity?** If `n` is 0 or 1 return 1, else return `n * factorial(n - 1)`. It takes O(n) time and O(n) call-stack space, and very deep recursion hits Python's recursion limit (1000 by default).
8. **How would you make sure a teammate can run your project with the same packages?** Create a virtual environment with `python -m venv .venv`, install packages with pip, and save their versions to `requirements.txt` with `pip freeze`. The teammate makes their own venv and runs `pip install -r requirements.txt`; the `.venv` folder itself stays out of Git.

## Week 4: Object-oriented Python

**Goal:** Model real things with classes and explain Python's OOP features the way interviewers expect.

**Topics**
- Classes and objects, `__init__`, `self` and instance methods
- Class attributes vs instance attributes
- `@classmethod`, `@staticmethod`, and `@property` with a setter
- Inheritance, `super()`, method overriding, multiple inheritance and the MRO
- Polymorphism and duck typing
- Encapsulation: `_internal` names and name mangling with `__private` names
- Dunder methods: `__str__`, `__repr__`, `__eq__`, `__lt__` and `__len__`
- `@dataclass`, and abstract base classes with `abc.ABC` and `@abstractmethod`

**Learn first (free)**
- [Python OOP Tutorials - Working with Classes](https://www.youtube.com/playlist?list=PL-osiE80TeTsqhIuOqKhwlXsIBIdSeYtc) (YouTube, Corey Schafer): watch all 6 videos (classes and instances, class variables, classmethods and staticmethods, inheritance, dunder methods, property decorators). About 1 hour 25 minutes.
- [9. Classes](https://docs.python.org/3/tutorial/classes.html) (Docs): read sections 9.3 to 9.6 (a first look at classes, class and instance variables, inheritance including multiple inheritance, private variables). About 45 minutes.
- [dataclasses — Data Classes](https://docs.python.org/3/library/dataclasses.html) (Docs): read the introduction and the first example, then skim `field()` and `frozen`. About 20 minutes.
- [Python Language Full Course (2026)](https://www.youtube.com/playlist?list=PLGjplNEQ1it8-0CmoljS5yeV-GlKSUEt0) (Hindi, YouTube, Shradha Khapra): watch Lecture 8 (OOPS: classes and objects; 57 minutes) and Lecture 9 (OOPS part 2; 1 hour 9 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Classes, objects and `__init__`: build a `Student` class with methods live | Leader |
| Tue | Class vs instance attributes, classmethods and staticmethods: count students and add `Student.from_string()` live | Sub-leader 1 |
| Wed | Inheritance, `super()` and polymorphism: `Shape`, `Circle` and `Rectangle` with an `area()` method live | Sub-leader 2 |
| Thu | Dunder methods, `@property`, dataclasses and ABCs: a `Book` dataclass with validation and a readable `__str__` live | Sub-leader 2 |
| Fri | Review and interview drill: this week's 8 questions, plus designing a `Stack` class on the board | Leader |

**Hands-on task**
Rewrite the planner with classes: a `Task` dataclass with an `is_overdue` property, a `RecurringTask` subclass that can create its next copy, and a `Planner` class that adds, finds, removes and sorts tasks. Push the changes to `study-planner`. Done when:
- Creating a `Task` with an empty title or a bad date raises `ValueError`.
- `RecurringTask` overrides at least one method and calls `super()`.
- `print(planner)` and `len(planner)` work through `__str__` and `__len__`, and the README explains the classes in a few lines.

**Interview questions**
1. **What are the four pillars of OOP?** Encapsulation (keep data and methods together and hide the details), abstraction (show only what is needed, for example with an abstract base class), inheritance (reuse a parent class) and polymorphism (the same method name behaves differently in different classes).
2. **What is `self`, and what does `__init__` do?** `self` is the object the method is called on; Python passes it in automatically. `__init__` sets up a new object's attributes right after the object is created (`__new__` is what actually creates it).
3. **What is the difference between a class attribute and an instance attribute?** A class attribute is defined in the class body and shared by all objects. An instance attribute is set on `self` and belongs to one object; if both have the same name, the instance one wins for that object.
4. **What is the difference between `@classmethod` and `@staticmethod`?** A classmethod receives the class as `cls` and is often used for alternative constructors like `Student.from_string()`. A staticmethod receives neither `self` nor `cls`; it is a plain function kept in the class because it belongs there logically.
5. **What does `super()` do, and what is the MRO?** `super()` gives you the next class in the method resolution order, so `super().__init__()` usually runs the parent's `__init__`. The MRO is the order in which Python searches classes for a method; you can see it with `ClassName.__mro__`.
6. **What is the difference between `__str__` and `__repr__`?** `__str__` returns a friendly string for users and is used by `print()`. `__repr__` returns an unambiguous string for developers, ideally one that could recreate the object; if `__str__` is missing, Python falls back to `__repr__`.
7. **Design a `Stack` class. What is your approach?** Wrap a list: `push()` uses `append()`, while `pop()` and `peek()` first check for an empty stack, and add `is_empty()` and `__len__()`. Push and pop are O(1) because they work at the end of the list.
8. **How would you stop a class from accepting invalid data, such as negative marks?** Store the value in `_marks` (one underscore means internal, since Python has no truly private attributes) and expose it with `@property` and a setter that raises `ValueError` for bad values. Leave out the setter if the attribute should be read-only.

## Week 5: Errors, files and Pythonic features

**Goal:** Write robust, Pythonic code that handles errors, works with files and uses generators, decorators and context managers.

**Topics**
- Exceptions: `try`, `except`, `else`, `finally`, `raise`, chaining with `raise ... from`, and custom exception classes
- Files: `open()` modes, `with` blocks, reading line by line and `encoding="utf-8"`
- CSV with the `csv` module, and JSON with `json.load()` and `json.dump()`
- `pathlib.Path` for paths, folders and file searches
- Iterables and iterators: `iter()`, `next()` and `StopIteration`
- Generators, `yield` and generator expressions
- Decorators with `functools.wraps`; context managers with `__enter__` and `__exit__` or `contextlib.contextmanager`
- Type hints such as `list[int]` and `dict[str, int]`, checked with `mypy`

**Learn first (free)**
- [Intermediate Python Programming Course](https://www.youtube.com/watch?v=HGOBQPFzWKo) (YouTube, freeCodeCamp): watch Exceptions and Errors (2:04:03 to 2:20:10), JSON (2:42:20 to 2:59:42), Decorators (3:14:23 to 3:35:32), Generators (3:35:32 to 3:53:29) and Context Managers (5:40:07 to the end). About 1 hour 30 minutes.
- [The Python Tutorial](https://docs.python.org/3/tutorial/index.html) (Docs): read section 7.2 (reading and writing files, saving data with `json`), chapter 8 (errors and exceptions, including user-defined exceptions) and sections 9.8 to 9.10 (iterators, generators and generator expressions). About 1 hour 15 minutes.
- [Type hints cheat sheet](https://mypy.readthedocs.io/en/stable/cheat_sheet_py3.html) (Docs, mypy): read the Variables, Useful built-in types, Functions and Classes sections. About 20 minutes.
- [Python Language Full Course (2026)](https://www.youtube.com/playlist?list=PLGjplNEQ1it8-0CmoljS5yeV-GlKSUEt0) (Hindi, YouTube, Shradha Khapra): watch Lecture 7 (file input and output), 51 minutes. For decorators in Hindi, add video 19 of the Chai aur Python playlist from week 2 (39 minutes).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Exceptions: try, except, else and finally, then a custom `InvalidMarksError` live | Leader |
| Tue | Files with pathlib: read and write text, CSV and JSON for a contacts list live | Sub-leader 1 |
| Wed | Iterators and generators: write a `countdown()` generator and read a big file line by line live | Sub-leader 2 |
| Thu | Decorators, context managers and type hints: a `@timer` decorator, a timing `with` block, then run `mypy` live | Sub-leader 1 |
| Fri | Review and interview drill: this week's 8 questions, plus writing a decorator from memory | Leader |

**Hands-on task**
Make the planner remember its data: save and load tasks as JSON using `pathlib`, export them to CSV, and add a custom `TaskNotFoundError`, a `@log_call` decorator that logs each call and a generator `overdue_tasks()`. Add type hints everywhere and check them with `mypy`. Done when:
- Tasks survive a restart, and a missing or broken `tasks.json` gives a clear message instead of a traceback.
- `overdue_tasks()` uses `yield`, and the decorator uses `functools.wraps`.
- `mypy` reports no errors, and the changes are pushed with a sample data file.

**Interview questions**
1. **How do `try`, `except`, `else` and `finally` work together?** `try` holds code that might fail and `except` handles a matching exception. `else` runs only if no exception happened, and `finally` always runs, so it is the place for cleanup.
2. **How do you create and use a custom exception?** Subclass `Exception` (or a fitting built-in like `ValueError`), for example `class TaskNotFoundError(Exception)`, and raise it with a clear message. Callers can then catch exactly that error instead of a broad `except Exception`.
3. **What is the difference between an iterable and an iterator?** An iterable, like a list or a string, can give you an iterator through `iter()`. An iterator has `__next__()`, remembers its position and is used up after one pass; a `for` loop calls `iter()` and `next()` for you.
4. **What is a generator, and why use one?** A function that uses `yield` returns a generator, which produces values lazily, one at a time, and keeps its state between calls. It saves memory for large or endless data, such as reading a big file line by line.
5. **What is a decorator, and how would you write one that times a function?** A decorator takes a function and returns a new function that adds behaviour around it. For a timer, write a `wrapper(*args, **kwargs)` that reads `time.perf_counter()` before and after calling the original, mark it with `@functools.wraps(func)` and return `wrapper`.
6. **What is a context manager, and why do we write `with open(...)`?** It sets something up and always cleans it up, through `__enter__` and `__exit__` or `@contextlib.contextmanager`. `with open(...)` closes the file even if an error happens inside the block.
7. **What is the difference between `json.load()` and `json.loads()`?** `load()` reads JSON from a file object, while `loads()` parses a JSON string. In the same way, `dump()` writes to a file and `dumps()` returns a string.
8. **Count the lines that contain "ERROR" in a 5 GB log file. What is your approach?** Open it with `with open(path, encoding="utf-8")` and loop over the file object, which reads one line at a time, adding 1 when `"ERROR" in line`. This is O(n) time in the file size but O(1) memory, so it works even when the file is bigger than your RAM.

## Week 6: Problem solving I with arrays, strings and hashing

**Goal:** Analyse time and space complexity and solve easy array, string and hashing problems with standard patterns.

**Topics**
- Big-O for time and space: best, average and worst case
- The cost of common list, dict and set operations
- Arrays and strings: frequency counts, prefix sums and in-place changes
- Hashing with `dict`, `set`, `collections.Counter` and `collections.defaultdict`
- Two pointers: from both ends, and slow and fast pointers
- Sliding window: fixed size and variable size
- Sorting with `sorted()` (Timsort, stable, O(n log n)) and binary search with `bisect`
- A routine for every problem: restate it, write examples, brute force first, then optimise and state the complexity

**Learn first (free)**
- [Data Structures and Algorithms in Python - Full Course for Beginners](https://www.youtube.com/watch?v=pkYVOmU3MgA) (YouTube, freeCodeCamp): watch Lesson 1 from 0:01:43 to 1:44:30 (a problem-solving method, Big-O, linear vs binary search). About 1 hour 45 minutes.
- [L1. Introduction to Sliding Window and 2 Pointers | Templates | Patterns](https://www.youtube.com/watch?v=9kdHxplyl5I) (YouTube, take U forward): the whole video, 37 minutes. The explanation is language-independent, so write each template in Python yourself.
- [collections — Container datatypes](https://docs.python.org/3/library/collections.html) (Docs): read the `Counter` and `defaultdict` sections and try each example in the REPL. About 20 minutes.
- [Time & Space Complexity - DSA Series by Shradha Ma'am](https://www.youtube.com/watch?v=PwKv8fOcriM) (Hindi, YouTube, Apna College): watch 0:00 to 44:03 (Big-O and the common complexities with examples). About 45 minutes; the code is in C++, but the ideas are the same.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Big-O: time linear search against binary search on a list of a million numbers live | Leader |
| Tue | Hashing with dict, set, Counter and defaultdict: solve Two Sum and Valid Anagram live | Sub-leader 1 |
| Wed | Two pointers: solve Valid Palindrome and Two Sum II on a sorted array live | Sub-leader 2 |
| Thu | Sliding window, sorting and bisect: solve Best Time to Buy and Sell Stock and Longest Substring Without Repeating Characters live | Sub-leader 2 |
| Fri | Review and interview drill: this week's 8 questions, plus one timed easy problem solved while thinking aloud | Leader |

**Hands-on task**
Create a `dsa-practice` repo and solve 15 easy LeetCode problems on arrays, strings, hashing, two pointers, sliding window and binary search, such as Two Sum, Contains Duplicate, Valid Anagram, Valid Palindrome, Best Time to Buy and Sell Stock and Binary Search. Save each solution in its own file. Done when:
- All 15 are accepted on LeetCode and pushed, one file per problem.
- Each file starts with a comment that names the pattern and the time and space complexity.
- You can explain any three of them aloud, in under three minutes each.

**Interview questions**
1. **What is Big-O notation?** It describes how running time or memory grows as the input size n grows, usually in the worst case, ignoring constants. Common orders from fast to slow are O(1), O(log n), O(n), O(n log n), O(n²) and O(2ⁿ).
2. **What are the time complexities of common list, dict and set operations?** For a list, indexing and `append()` are O(1), while `insert(0, x)`, `pop(0)` and `x in my_list` are O(n). For a dict or set, lookup, insert and delete are O(1) on average.
3. **Why is binary search O(log n), and when can you use it?** It works only on sorted data; each step halves the search range, so it needs about log₂ n steps. In Python, the `bisect` module gives you binary search on a sorted list.
4. **What is the difference between `Counter` and `defaultdict`?** `Counter` is a dict built for counting, with helpers like `most_common()`. `defaultdict` creates a default value from a factory such as `int` or `list` the first time a missing key is used, so you can skip `if key in d` checks.
5. **What is the two-pointer technique?** You use two indexes that move toward each other or in the same direction, to avoid a nested loop. For example, check a palindrome by comparing `s[left]` and `s[right]` and moving both inward, in O(n) time and O(1) space.
6. **What is the sliding window technique?** You keep a window between two indexes, grow it from the right and shrink it from the left while tracking a running value such as a sum or counts. Each element enters and leaves the window once, so it is O(n) instead of O(n²).
7. **Two Sum: return the indices of two numbers that add up to a target. What is your approach?** Make one pass with a dict that maps each value to its index; for each number, check whether `target - number` is already in the dict. This is O(n) time and O(n) space, compared with O(n²) for checking every pair.
8. **How would you find the first non-repeating character in a string?** Count every character with `Counter` in one pass, then scan the string again and return the first character with a count of 1. It takes O(n) time.

## Week 7: Problem solving II with stacks, lists, trees and heaps

**Goal:** Use stacks, queues, linked lists, recursion, trees and heaps to solve easy and medium interview problems.

**Topics**
- Stacks with a `list`; queues with `collections.deque`
- Linked lists: a `Node` class, traversal, insert, delete, reverse, and slow and fast pointers
- Recursion: base case, recursion tree, call stack and memoisation with `functools.cache`
- Backtracking: subsets and permutations
- Binary trees: preorder, inorder, postorder and level order, height, and binary search trees
- Heaps and priority queues with `heapq`; top-k problems
- Mixed practice with easy and medium problems

**Learn first (free)**
- [Data Structures and Algorithms in Python - Full Course for Beginners](https://www.youtube.com/watch?v=pkYVOmU3MgA) (YouTube, freeCodeCamp): watch 3:13:58 to 4:22:37 (binary trees, traversals and binary search trees). About 1 hour 10 minutes.
- [Reverse Linked List - Iterative AND Recursive - Leetcode 206 - Python](https://www.youtube.com/watch?v=G0_I-ZF0S38) (YouTube, NeetCode): the whole video, 11 minutes, then solve the problem yourself without looking.
- [heapq — Heap queue algorithm](https://docs.python.org/3/library/heapq.html) (Docs): read the introduction and the functions `heapify()`, `heappush()`, `heappop()` and `nlargest()`. About 20 minutes.
- [Recursion & Backtracking - Complete Basics to Advanced](https://www.youtube.com/playlist?list=PLfqMhTWNBTe2C_dQAP1UoemcgAxBTlItp) (Hindi, YouTube, Apna College): watch the videos titled Part 1 (recursion basics, 46 minutes) and Part 3 (backtracking and printing all subsets, 42 minutes). The code is in C++, but the ideas are the same.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Stacks and queues with list and deque: solve Valid Parentheses live | Leader |
| Tue | Linked lists: build a `Node` class, then reverse a list and find its middle node live | Sub-leader 1 |
| Wed | Recursion and backtracking: draw the recursion tree, then generate all subsets live | Sub-leader 2 |
| Thu | Binary trees and heaps: preorder, inorder and level order, maximum depth, then top-k with `heapq` live | Sub-leader 1 |
| Fri | Review and interview drill: this week's 8 questions, plus reversing a linked list on the board | Leader |

**Hands-on task**
Add 15 more problems to `dsa-practice` on stacks, queues, linked lists, recursion, trees and heaps, with at least 5 mediums, for example Valid Parentheses, Reverse Linked List, Merge Two Sorted Lists, Linked List Cycle, Maximum Depth of Binary Tree, Subsets and Kth Largest Element in an Array. Also write your own `LinkedList` class, and add a "three most urgent tasks" option to the planner using `heapq.nsmallest()`. Done when:
- 15 more problems are accepted and pushed with complexity comments, and at least 5 of them are medium.
- `LinkedList` supports append, prepend, delete, reverse and iteration, and simple `assert` tests for it pass.
- The planner shows the three tasks with the nearest due dates.

**Interview questions**
1. **What is the difference between a stack and a queue, and how do you build each in Python?** A stack is LIFO, so use a list with `append()` and `pop()`. A queue is FIFO, so use `collections.deque` with `append()` and `popleft()`, both O(1), because `list.pop(0)` is O(n).
2. **What is the difference between a Python list and a linked list?** A list is a dynamic array, so indexing is O(1) but inserting at the front is O(n). A linked list stores nodes with `next` pointers, so inserting at the head is O(1) but reaching the i-th node is O(n).
3. **Reverse a singly linked list. What is your approach?** Keep `prev = None` and `curr = head`; in a loop, save `curr.next`, point `curr.next` to `prev`, then move `prev` and `curr` one step forward. Return `prev` at the end; this is O(n) time and O(1) space.
4. **What is recursion, and why does it need a base case?** A recursive function solves a problem by calling itself on a smaller input. The base case stops the calls; without it you get a `RecursionError` once the call stack passes the limit.
5. **What is backtracking?** You build a solution step by step and undo the last choice when it cannot lead to a valid answer. It is used for subsets, permutations and N-Queens; for example, n items have 2ⁿ subsets, so listing them all takes O(n × 2ⁿ) time.
6. **What are the ways to traverse a binary tree?** Depth-first: preorder (root, left, right), inorder (left, root, right) and postorder (left, right, root). Breadth-first, or level order, uses a queue; inorder on a binary search tree gives the values in sorted order.
7. **What is a heap, and how does `heapq` work?** A heap is a binary tree stored in a list where each parent is no larger than its children, so the smallest item is always at index 0. `heappush()` and `heappop()` are O(log n); for a max-heap, push negative numbers or use the `_max` functions added in Python 3.14.
8. **How would you find the 10 largest numbers among one crore numbers?** Keep a min-heap of size 10: push each number and pop the smallest whenever the heap grows past 10, or simply call `heapq.nlargest(10, nums)`. That is O(n log k) time and O(k) space, which is cheaper than sorting everything.

## Week 8: Databases and SQL

**Goal:** Design a relational database and query it confidently with SQL, both directly and from Python.

**Topics**
- Relational databases, tables, rows and columns; SQLite, MySQL and PostgreSQL
- `SELECT`, `WHERE`, `ORDER BY`, `LIMIT`, `DISTINCT`, `LIKE`, `IN`, `BETWEEN` and `NULL` handling
- Aggregates (`COUNT`, `SUM`, `AVG`, `MIN`, `MAX`), `GROUP BY` and `HAVING`
- `INNER JOIN`, `LEFT JOIN`, self joins and subqueries
- `INSERT`, `UPDATE`, `DELETE`, and `CREATE TABLE` with constraints
- Primary and foreign keys; normalisation (1NF, 2NF, 3NF and BCNF)
- Indexes and query plans; transactions and ACID
- Python's `sqlite3` module with `?` placeholders, and SQLAlchemy ORM basics

**Learn first (free)**
- [SQLBolt - Learn SQL - Introduction to SQL](https://sqlbolt.com/) (Interactive, SQLBolt): do Lessons 1 to 12 with every exercise (SELECT, filtering, sorting, JOINs, NULLs, expressions, aggregates, GROUP BY, HAVING and the order of execution). About 2 hours.
- [CS50's Introduction to Databases with SQL](https://cs50.harvard.edu/sql/) (Harvard CS50): watch the Week 2 lecture, Designing (schemas, normalising, primary and foreign keys; 1 hour 21 minutes). From the Week 5 lecture, Optimizing, watch indexes (12:00 to 31:52) and transactions, race conditions and locks (59:49 to the end). About 2 hours 10 minutes in total.
- [SQL - Complete Course in 3 Hours | SQL One Shot using MySQL](https://www.youtube.com/watch?v=hlGoQC332VM) (Hindi, YouTube, Apna College): watch 46:11 to 3:11:26, from SELECT to subqueries; keys start at 56:25, GROUP BY at 1:32:33, HAVING at 1:43:35, JOINs at 2:24:00 and subqueries at 2:53:54. About 2 hours 25 minutes.
- [DBMS (Database Management system) Complete Playlist](https://www.youtube.com/playlist?list=PLxCzCOWd7aiFAN6I8CuViBuCdJgiOkT2Y) (Hindi, YouTube, Gate Smashers): watch Lec-24, 25, 27, 28, 29 and 30 (normalisation up to BCNF), Lec-88 (ACID properties) and Lec-107 (why indexing is used). About 1 hour 45 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | SELECT, WHERE, ORDER BY and LIMIT: query a `students` table in SQLite live | Leader |
| Tue | GROUP BY, HAVING and JOINs: average marks per subject, and students with no marks using a LEFT JOIN live | Sub-leader 1 |
| Wed | Keys, normalisation and indexes: split a messy table into 3NF, add an index and compare `EXPLAIN QUERY PLAN` live | Sub-leader 2 |
| Thu | Python and databases: `sqlite3` with `?` placeholders and a transaction, then the same query with SQLAlchemy live | Sub-leader 2 |
| Fri | Review and interview drill: this week's 8 questions, plus writing the second-highest-marks query on the board | Leader |

**Hands-on task**
Move the planner to SQLite: design `users`, `subjects` and `tasks` tables with primary and foreign keys in `schema.sql`, and rewrite `storage.py` with the built-in `sqlite3` module (its docs page has a short Tutorial section). Write 10 report queries in `queries.sql`, and solve 10 problems from LeetCode's SQL 50 study plan. Done when:
- The schema is in 3NF, uses `FOREIGN KEY` constraints and has an index on the tasks' due date.
- Every query sent from Python uses `?` placeholders, with no f-strings inside SQL.
- `queries.sql` includes at least one JOIN, one LEFT JOIN, one GROUP BY with HAVING and one subquery, and the 10 SQL 50 problems are listed in the README.

**Interview questions**
1. **What is the difference between `WHERE` and `HAVING`?** `WHERE` filters rows before grouping, and `HAVING` filters groups after `GROUP BY`. So conditions on aggregates like `COUNT(*)` go in `HAVING`.
2. **What are the main types of JOIN?** `INNER JOIN` returns only matching rows, and `LEFT JOIN` returns every row from the left table plus matches, with NULLs where nothing matches. `RIGHT JOIN` and `FULL OUTER JOIN` follow the same idea, and `CROSS JOIN` returns every combination.
3. **What is the difference between a primary key and a foreign key?** A primary key uniquely identifies each row and cannot be NULL. A foreign key is a column that points to a primary key in another table, so the database can block references to rows that do not exist.
4. **What is normalisation? Can you explain 1NF, 2NF and 3NF briefly?** Normalisation splits data into tables to remove repetition and update problems. 1NF means every cell holds one atomic value; 2NF adds that no non-key column depends on only part of a composite key; 3NF adds that no non-key column depends on another non-key column.
5. **What is an index, and what does it cost?** An index, usually a B-tree, lets the database find rows without scanning the whole table, which speeds up `WHERE`, `JOIN` and `ORDER BY` on that column. It takes extra storage and makes inserts and updates a little slower.
6. **What are the ACID properties of a transaction?** Atomicity: all steps happen or none do. Consistency: the data moves from one valid state to another; Isolation: running transactions do not see each other's half-done work; Durability: committed data survives a crash.
7. **Can you write a query for the second highest marks in a `results` table?** `SELECT DISTINCT marks FROM results ORDER BY marks DESC LIMIT 1 OFFSET 1;` sorts the distinct values from high to low and skips the first one. Without an index the sort costs O(n log n); wrap it as a subquery in an outer `SELECT` if you must return NULL when there is no second value.
8. **How would you prevent SQL injection in Python?** Never build SQL with f-strings or `+`; pass values as parameters, as in `cur.execute("SELECT * FROM users WHERE email = ?", (email,))`. ORMs like Django's and SQLAlchemy do this for you.

## Week 9: Web development with Django

**Goal:** Build a database-backed Django web app with models, the admin, forms and login.

**Topics**
- How the web works: HTTP requests and responses, methods and status codes
- Django project vs app, `settings.py`, `urls.py` and `manage.py`
- MVT: models, views (function-based and class-based) and templates
- Models and the ORM: fields, `ForeignKey`, QuerySets, `makemigrations` and `migrate`
- The Django admin
- Forms and `ModelForm`, validation and CSRF protection
- Authentication: users, login, logout, `@login_required` and `LoginRequiredMixin`
- Settings for real use: `SECRET_KEY` and `DEBUG` from environment variables, and static files

**Learn first (free)**
- [Writing your first Django app, part 1](https://docs.djangoproject.com/en/stable/intro/tutorial01/) (Docs): work through parts 1 to 4 (project and app, models and the admin, views and templates, forms and generic views); each part links to the next. About 3 hours.
- [Django Tutorial Part 8: User authentication and permissions](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Server-side/Django/Authentication) (MDN): read the parts on Django's ready-made login and logout views and templates, and on limiting views to logged-in users with `login_required` and `LoginRequiredMixin`. About 1 hour.
- [Week 3 Django - CS50's Web Programming with Python and JavaScript](https://cs50.harvard.edu/web/weeks/3/) (Harvard CS50): watch the lecture on HTTP, routes, templates, forms and sessions (1 hour 39 minutes). It uses an older Django version, so follow the official docs when details differ.
- [Chai aur Django](https://www.youtube.com/playlist?list=PLu71SKxNbfoDOf-6vAcKmazT92uLnWAgy) (Hindi, YouTube, Chai aur Code): watch videos 2, 3, 6, 7 and 8 (project structure, templates and errors, models and URLs, relationship models, Django forms). The whole 9-video playlist is about 6.5 hours.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Django setup and MVT: `startproject`, `startapp`, a first view, URL and template live | Leader |
| Tue | Models, the ORM and migrations: a `Task` model, `makemigrations`, `migrate` and queries in `manage.py shell` live | Sub-leader 1 |
| Wed | Admin and forms: register models in the admin, then build a `ModelForm` page to add tasks live | Sub-leader 2 |
| Thu | Authentication: login, logout, `@login_required`, and showing only the logged-in user's tasks live | Sub-leader 1 |
| Fri | Review and interview drill: this week's 8 questions, plus tracing one request from URL to template | Leader |

**Hands-on task**
Build the Django version of the planner in your `study-planner` repo: `Subject` and `Task` models (each task belongs to a user and a subject), the admin, pages to list, add, edit and delete tasks with a `ModelForm`, and login and logout. Done when:
- A fresh clone runs with `migrate` and `runserver` by following the README.
- Logged-out visitors are sent to the login page, and a user who opens another user's task gets a 404.
- The admin can filter tasks by subject and status, and `SECRET_KEY` and `DEBUG` are read from environment variables.

**Interview questions**
1. **What is MVT in Django, and how does it map to MVC?** Model is the data and the ORM, View is the Python code that handles a request and returns a response, and Template is the HTML layer. Django's view plays the role of an MVC controller, and its template plays the role of the MVC view.
2. **What happens when a request reaches a Django app?** It passes through the middleware, `urls.py` matches the path to a view, and the view uses models to read or write data before rendering a template or returning JSON. The response then goes back out through the middleware.
3. **What is the ORM, and what are migrations?** The ORM maps Python classes to tables, so you write `Task.objects.filter(done=False)` instead of raw SQL. Migrations are version-controlled files, made by `makemigrations` and applied by `migrate`, that change the database schema to match your models.
4. **What is the difference between `select_related` and `prefetch_related`?** Both fix the N+1 query problem. `select_related` uses a SQL JOIN for `ForeignKey` and one-to-one fields, while `prefetch_related` runs a second query for many-to-many and reverse relations and joins the results in Python.
5. **What is the difference between `null=True` and `blank=True`?** `null=True` allows NULL in the database column. `blank=True` allows the field to be left empty in forms and validation.
6. **What is CSRF, and how does Django protect against it?** Cross-site request forgery tricks a logged-in user's browser into sending an unwanted request to your site. Django's CSRF middleware rejects unsafe requests such as POST without a valid token, which you add to forms with `{% csrf_token %}`.
7. **What is the difference between function-based and class-based views?** Function-based views are plain functions, simple and explicit. Class-based views like `ListView` and `CreateView` reuse common behaviour through inheritance and mixins, so standard pages need less code.
8. **How would you make sure users can only see and edit their own tasks?** Require login with `@login_required` or `LoginRequiredMixin`, and filter every queryset with `owner=request.user`. Fetch single objects with `get_object_or_404(Task, pk=pk, owner=request.user)`, so another user's task returns 404.

## Week 10: REST APIs, testing, Docker and CI

**Goal:** Turn the Django app into a tested, logged and containerised REST API that GitHub Actions checks on every push.

**Topics**
- REST principles, HTTP methods, idempotency, status codes and JSON
- Django REST Framework: serializers, `ModelViewSet`, routers, authentication, permissions, pagination and filtering
- FastAPI in brief: an async-first framework built on type hints and Pydantic, and when you would choose it
- Testing with `pytest` and `pytest-django`: fixtures, `parametrize` and an API client
- `logging`: levels, handlers and formats, and why it beats `print()`
- Concurrency: threads vs processes vs `asyncio`, and the GIL
- Docker: images, containers, `Dockerfile`, volumes and Docker Compose
- CI with GitHub Actions: run the tests on every push and pull request

**Learn first (free)**
- [Quickstart - Django REST framework](https://www.django-rest-framework.org/tutorial/quickstart/) (Docs): do the Quickstart, then tutorial parts 1 to 3 (serialization, requests and responses, class-based views). About 2 hours 30 minutes.
- [Python API Development - Comprehensive Course for Beginners](https://www.youtube.com/watch?v=0sOvCWFmrtA) (YouTube, freeCodeCamp): watch 14:14:51 to 15:06:07 (pytest: first test, parametrize, fixtures and testing exceptions) and 17:34:15 to 18:06:14 (CI with GitHub Actions). About 1 hour 25 minutes.
- [Get started with Docker containers](https://docs.docker.com/learn/paths/get-started-with-docker-containers/) (Docs, Docker): the four guides in this learning path (what a container is, running a container, volumes and bind mounts, Compose). About 1 hour 20 minutes.
- [Intermediate Python Programming Course](https://www.youtube.com/watch?v=HGOBQPFzWKo) (YouTube, freeCodeCamp): watch Threading vs Multiprocessing (3:53:29 to 4:07:59) for processes, threads and the GIL. About 15 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | REST and DRF: a serializer, a `ModelViewSet` and a router for tasks, tried out in the browsable API live | Leader |
| Tue | Status codes, auth and permissions: return 201, 400 and 404, then lock the API to logged-in owners live | Sub-leader 1 |
| Wed | Testing with pytest: write API tests with a fixture and `pytest-django` live | Sub-leader 2 |
| Thu | Logging, concurrency, Docker and CI: a threads vs processes timing demo, a `Dockerfile` and a GitHub Actions workflow live | Sub-leader 2 |
| Fri | Review and interview drill: this week's 8 questions, plus explaining the GIL in one minute | Leader |

**Hands-on task**
Add a REST API to the Django planner with Django REST Framework: `/api/tasks/` and `/api/subjects/` with viewsets, authentication, owner-only permissions, pagination and filtering by status. Add pytest tests, logging, a `Dockerfile`, and a GitHub Actions workflow that runs the tests on every push. Done when:
- At least 10 pytest tests pass, covering 200, 201, 400, 401 or 403, and 404 responses.
- `docker build` and `docker run` start the app on your laptop or in a Codespace.
- The GitHub Actions run on the latest commit is green, and its badge is in the README.

**Interview questions**
1. **What is REST?** REST is a style for web APIs where every resource has a URL and you act on it with HTTP methods: GET to read, POST to create, PUT or PATCH to update and DELETE to remove. It is stateless, so each request carries everything the server needs, such as an auth token.
2. **What is the difference between PUT and PATCH, and which methods are idempotent?** PUT replaces the whole resource, while PATCH changes only the fields you send. GET, PUT and DELETE are idempotent (repeating them has the same effect as doing them once), but POST is not.
3. **Which HTTP status codes should every backend developer know?** 200 OK, 201 Created, 204 No Content, 400 Bad Request, 401 Unauthorized (not logged in), 403 Forbidden (logged in but not allowed), 404 Not Found and 500 Internal Server Error.
4. **What does a serializer do in Django REST Framework?** It converts model objects into JSON-ready data and back, and it validates incoming data. `ModelSerializer` creates the fields from the model for you.
5. **What is the GIL, and when would you use threads, processes or asyncio?** The Global Interpreter Lock lets only one thread run Python bytecode at a time in standard CPython. Use threads or `asyncio` for I/O-bound work like network calls and `multiprocessing` for CPU-bound work; Python 3.13 and later also offer an optional free-threaded build without the GIL.
6. **What is a pytest fixture?** It is a function marked with `@pytest.fixture` that prepares something a test needs, like a user or an API client. A test receives it by naming it as an argument, and a fixture that uses `yield` can clean up after the test.
7. **What is the difference between a Docker image and a container?** An image is a read-only template, built from a `Dockerfile`, that holds your code, runtime and libraries. A container is a running instance of an image, and you can start many containers from one image.
8. **How would you set up CI for a Django project?** Add a GitHub Actions workflow in `.github/workflows/` that runs on every push and pull request: check out the code, set up Python, install `requirements.txt` and run `pytest`. Merge only when the checks are green.

## Week 11: Capstone project and resume

**Goal:** Finish, deploy and document your capstone project, and write a one-page resume around it.

**Topics**
- Capstone scope: finish the core features, cut the extras and fix open bugs
- Production settings: `DEBUG = False`, `ALLOWED_HOSTS`, secrets in environment variables and `collectstatic`
- Deploying to a free host: PythonAnywhere (free Beginner account) or Render (free web service)
- README: what and why, features, tech stack, setup steps, API endpoints, screenshots, live link and demo login
- API documentation with the DRF browsable API or an OpenAPI schema
- A one-page, ATS-friendly resume: summary, skills, projects, education and achievements
- Strong project bullets: an action verb, what you built, the tools used, and a result or number
- A GitHub profile README, pinned repos, and a LinkedIn profile that matches the resume

**Learn first (free)**
- [Deploying an existing Django project on PythonAnywhere](https://help.pythonanywhere.com/pages/DeployExistingDjangoProject/) (Docs, PythonAnywhere): follow every step with your capstone on a free Beginner account: upload the code, set up a virtualenv, create the web app, then add static files and environment variables. About 1 to 2 hours.
- [About the repository README file](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes) (Docs, GitHub): read it, then write your capstone README. About 15 minutes.
- [Practical guide to writing FAANG-ready software engineer resumes](https://www.techinterviewhandbook.org/resume/) (Tech Interview Handbook): read its four parts: an ATS-friendly template, well-framed content, prioritising and keywords, and testing your resume. About 45 minutes.
- [How to make Ultimate Resume ? Step by step guide for Software Engineers](https://www.youtube.com/watch?v=y3R9e2L8I9E) (Hindi, YouTube, Apna College): the whole video, 17 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Capstone check: review one student's repo against the "Done when" list and fix the top three gaps live | Leader |
| Tue | Deploying Django: deploy the planner to PythonAnywhere step by step live | Sub-leader 1 |
| Wed | README and API docs: write the capstone README live, with setup steps, endpoints, screenshots and the deployed URL | Sub-leader 2 |
| Thu | Resume writing: turn the capstone into three strong bullet points and fix a sample resume live | Sub-leader 1 |
| Fri | Review and interview drill: this week's 8 questions, with every student explaining their project in two minutes | Leader |

**Hands-on task**
Finish the capstone: fix open bugs, deploy it to PythonAnywhere (or Render's free web service), push the final code and write a full README. Then write a one-page resume with this project first under Projects, and ask two people to review it. Done when:
- The live URL works with `DEBUG` off, and the README gives a demo login.
- The README has a summary, features, tech stack, setup steps, API endpoints, screenshots and the live link.
- The resume is a one-page PDF where every skill is backed by a project, and your GitHub profile has a profile README with the capstone pinned.

**Interview questions**
1. **Can you walk me through your capstone project?** In about two minutes, cover the problem it solves, who uses it, the stack (Django, DRF, SQLite or PostgreSQL, pytest, Docker, GitHub Actions), the main features, one hard problem you solved and the live link. Practise until it sounds natural, not memorised.
2. **Why did you choose Django and DRF instead of Flask or FastAPI?** Give real reasons: Django comes with an ORM, admin, authentication and migrations, which suit a database-backed app, and DRF adds serializers, viewsets and permissions. You can add that FastAPI fits async, high-traffic APIs, if you have tried it.
3. **How is your database designed?** Name the tables and relations, for example one user has many tasks and each task belongs to one subject, with foreign keys, an index on the due date and no repeated data. Be ready to draw it on paper.
4. **How do you handle authentication and permissions?** Explain the login method (session or token), that every API endpoint needs a logged-in user, and that querysets are filtered by `request.user` so nobody can read another user's tasks. Mention the test that proves it.
5. **How did you test the project?** Say how many pytest tests you have and what they cover: models, status codes, validation and permissions. Mention that GitHub Actions runs them on every push, and name one bug a test caught.
6. **What was the hardest bug you faced, and how did you fix it?** Answer with STAR: situation, task, action and result. For example, static files did not load after deployment; you read the error log, set `STATIC_ROOT`, ran `collectstatic` and mapped the static folder on the host.
7. **If your app had 10,000 users tomorrow, what would you change?** Move from SQLite to PostgreSQL, add pagination and indexes, use `select_related` to avoid N+1 queries, cache frequent reads, run more app workers and move slow jobs to a background queue. Say you would measure first and fix the slowest part first.
8. **Your resume lists Python, SQL and Git. How can you prove each one?** List only skills you can defend in a live test. Link each one to evidence, such as a repo, a feature or the number of problems you solved, and say honestly when your knowledge is basic.

## Week 12: Mock interviews and revision

**Goal:** Revise all 12 weeks, answer HR and technical questions clearly, and complete mock interviews.

**Topics**
- HR questions: tell me about yourself, why this role, strengths and weaknesses, and why we should hire you
- Behavioural answers with STAR: situation, task, action and result
- Revision of Python core, OOP, DSA patterns, SQL, Django and DRF using this roadmap's question bank
- Coding rounds: ask clarifying questions, think aloud, start simple, then optimise and test
- Mock interviews: leaders practise on TEN's AI Interviewer, and students interview each other in pairs using this roadmap's questions
- Questions to ask the interviewer at the end, and a short thank-you message afterwards

**Learn first (free)**
- [Software Engineer interviews: Crafting the perfect self introduction](https://www.techinterviewhandbook.org/self-introduction/) (Tech Interview Handbook): read it, then write and time your own 60-second answer. About 20 minutes.
- [The 30 most common Software Engineer behavioral interview questions](https://www.techinterviewhandbook.org/behavioral-interview-questions/) (Tech Interview Handbook): read the list and prepare STAR stories for the questions a fresher can answer. About 30 minutes.
- [Python Interview Questions and Answers](https://www.geeksforgeeks.org/python/python-interview-questions/) (GeeksforGeeks): revise questions 1 to 51 (the basic and intermediate sections) and skim the advanced ones, marking any you cannot answer aloud. About 2 hours.
- [Tell me about yourself | Interview Question #1](https://www.youtube.com/watch?v=rtVbdyMbjRI) (Hindi, YouTube, Apna College): a three-step structure for a fresher's introduction, in 1 minute.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | HR round: model answers for tell me about yourself, why Python, and strengths and weaknesses, then practice in pairs | Leader |
| Tue | Python core revision: rapid-fire questions from weeks 1 to 5 with short live coding | Sub-leader 1 |
| Wed | DSA revision: solve one easy and one medium problem live while thinking aloud | Sub-leader 2 |
| Thu | SQL, Django and API revision: build a small endpoint with a test from scratch in 30 minutes live | Sub-leader 2 |
| Fri | Review and interview drill: full mock interviews in pairs using the question bank, with feedback | Leader |

**Hands-on task**
Make a private `interview-prep` repo with one notes file: your 60-second introduction, your two-minute project walkthrough, three STAR stories and short answers to the 30 questions from this roadmap that you find hardest. Do the mock interviews below and update the notes after each one. Done when:
- Leaders have done at least two sessions on TEN's AI Interviewer and written down three things to improve after each.
- Every student has done at least two peer mock interviews, once as the candidate and once as the interviewer, using this roadmap's question bank.
- You can solve one easy and one medium problem in 45 minutes while thinking aloud.

**Interview questions**
1. **How do you answer "Tell me about yourself"?** Use about 60 seconds: the present (degree, college and year), the past (what you learned and built, such as your internship work and your deployed Django API) and the future (why this role fits you). Keep it professional and skip family details unless asked.
2. **Why do you want to work as a Python developer?** Join a real interest to proof: you enjoy building backends and automating tasks, Python is used widely in web, data and AI work, and you have already built and deployed a Python project. End with what you hope to learn in this role.
3. **What are your strengths and weaknesses?** Pick one strength that fits the job and back it with a fact, such as solving 50 problems or teaching evening classes. Pick a real but fixable weakness and say what you are doing about it, for example: "I used to wait too long to ask for help; now I give a blocker 30 minutes and then ask."
4. **Can you tell me about a problem you solved?** Use STAR: the situation, your task, the actions you took and the result, with a number if you can. Talk about what you did yourself, and end with what you learned.
5. **Why should we hire you as a fresher?** Connect your proof to their needs: you can already build, test and deploy a Django API, you learn fast (from basics to a deployed project in 12 weeks) and you have explained these topics to others. Keep it short, confident and true.
6. **What is the difference between a list, a tuple, a set and a dict?** A list is ordered and mutable and allows duplicates, and a tuple is ordered but immutable. A set holds unique items with fast membership tests, and a dict holds key-value pairs with unique keys and fast lookup by key.
7. **Can you explain a decorator and a generator in one line each?** A decorator wraps a function to add behaviour, like logging or timing, without changing its code. A generator is a function with `yield` that produces values lazily, one at a time.
8. **How would you design the tables and API for a simple library system?** Use `Book`, `Member` and `Loan` tables, where a loan links a book and a member with issue and return dates through foreign keys. Expose endpoints like `GET /books/`, `POST /loans/` and `PATCH /loans/{id}/` that return proper status codes, with login required for every write.

## Fresher interview checklist
- [ ] I can explain lists, tuples, sets and dicts, mutability, and shallow vs deep copy without notes.
- [ ] I can write functions, classes, decorators, generators and context managers from memory.
- [ ] I can explain OOP (the four pillars, `super()`, `@classmethod` vs `@staticmethod`) with my own examples.
- [ ] I have solved at least 50 LeetCode problems (about 35 easy and 15 medium) and can state the time and space complexity of each.
- [ ] I can write SQL with JOIN, GROUP BY, HAVING and a subquery, and I have solved at least 20 problems from LeetCode's SQL 50.
- [ ] I can explain normalisation up to BCNF, indexes and ACID in simple words.
- [ ] I can build a Django app with models, migrations, the admin, forms and login without copying a tutorial.
- [ ] I can build a REST API with Django REST Framework and explain HTTP methods and status codes.
- [ ] My capstone is deployed and has at least 10 passing pytest tests, a `Dockerfile` and a green GitHub Actions badge.
- [ ] My capstone README has setup steps, API endpoints, screenshots, the live link and a demo login.
- [ ] My GitHub profile has a profile README, my best repos pinned, and commits spread across the 12 weeks.
- [ ] My resume is one page, saved as a PDF, and every skill on it is backed by a project I can explain.
- [ ] I can give a 60-second introduction and a two-minute project walkthrough, and I have three STAR stories ready.
- [ ] I have done at least three mock interviews (TEN's AI Interviewer or peers) and fixed the gaps they showed.
- [ ] My LinkedIn profile matches my resume and links to my GitHub and live project.
