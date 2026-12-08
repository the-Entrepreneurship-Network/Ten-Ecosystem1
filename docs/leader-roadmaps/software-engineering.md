# Software Engineering

A fresher software engineer (often called SDE-1, Associate Software Engineer or Graduate Engineer Trainee in India) writes, tests and fixes code for one part of a product. They work with Git, code reviews and CI, and they ship small features with help from seniors. This roadmap goes from one programming language and Big-O to the data structure and algorithm patterns that coding rounds test, then to CS fundamentals (OOP, DBMS and SQL, operating systems, networks) and basic low-level and system design. In weeks 11 and 12 you ship one deployed capstone project, write your resume and practise full mock interviews.

**By the end of week 12 you and your students can:**
- Solve easy and medium DSA problems in one language in about 20 to 30 minutes each, and explain the approach and its time and space complexity aloud.
- Recognise the common patterns (hashing, two pointers, sliding window, binary search, recursion and backtracking, stacks, trees, heaps, graphs, dynamic programming, greedy), with about 100 solved problems on GitHub.
- Answer fresher-level questions on OOP, DBMS and SQL, operating systems and computer networks in simple words.
- Design the classes for a small system such as a parking lot, and explain how a web app scales with load balancers, caches, replication and sharding.
- Show a deployed capstone project with tests, CI and a clear README, and a one-page resume they can defend line by line.
- Handle HR and behavioural rounds with a ready self-introduction and STAR stories.

## Before week 1
- Pick one language for all 12 weeks: C++, Java or Python. If you have no preference, choose Java or C++: almost every online test supports them, and most DSA videos in this roadmap show C++ or Java code. Python is fine if you already know it well.
- Install the tools: Git, VS Code with your language's extension (Java students can also use IntelliJ IDEA), and one of these: JDK 21 or 25 (both are long-term support releases), a g++ that supports C++17 or newer (on Windows use MSYS2 or WSL), or Python 3.13 or newer.
- Make free accounts with one professional username: GitHub, LeetCode, Codeforces and HackerRank. Many companies run their online tests on HackerRank or similar sites, so get used to its editor early.
- Create a public GitHub repository named `dsa-practice` with one folder per week. Push every solved problem with the problem link and its time and space complexity in a comment.
- Weak on basics? Spend a few evenings before week 1 on the free official tutorial for your language: [Learn Java on Dev.java](https://dev.java/learn/) (Language Basics), [LearnCpp.com](https://www.learncpp.com/) (chapters 1 to 8, then the `std::vector` lessons in chapter 16) or [The Python Tutorial](https://docs.python.org/3/tutorial/) (sections 3 to 5).
- Rule for AI tools: try every problem on your own for at least 30 minutes before you look at hints or ask an AI assistant. Online tests and interviews do not allow them, so use AI to explain ideas, not to write your solutions.

## Week 1: Programming foundations and complexity

**Goal:** Write correct programs in your language, measure their cost with Big-O, and keep all your code on GitHub.

**Topics**
- Language basics for DSA: input and output, data types and their limits, if-else, loops, functions, pass by value and pass by reference.
- Arrays and strings: traversal, reversing, maximum and second maximum, frequency counting, building strings efficiently (`StringBuilder` in Java, `std::string` in C++, `join` in Python).
- Built-in containers you will use every day: `vector`, `unordered_map` and `set` in C++; `ArrayList`, `HashMap` and `HashSet` in Java; `list`, `dict` and `set` in Python.
- Big-O for time and space: O(1), O(log n), O(n), O(n log n), O(n^2), O(2^n); worst case vs average case; counting nested loops.
- Reading constraints: about 10^8 simple steps run in one second, so n up to 10^5 needs O(n log n) or better.
- A method for every problem: understand it, try examples, write the brute force, optimise, code, dry run, test edge cases.
- Online judge habits: fast input and output, integer overflow (use `long long` in C++ and `long` in Java), empty and one-element inputs.
- Git and GitHub: `init`, `add`, `commit`, `push`, `pull`, branches, pull requests, `.gitignore` and a good README.

**Learn first (free)**
- [Time and Space Complexity - Strivers A2Z DSA Course](https://www.youtube.com/watch?v=FPu9Uld7W-E) (YouTube, take U forward): the whole video, 35 minutes. Pause at each loop example and predict the answer before he says it.
- [Top techniques to approach and solve coding interview questions](https://www.techinterviewhandbook.org/coding-interview-techniques/) (Article, Tech Interview Handbook): the whole page, about 30 minutes. Write the steps on one card; you will use them in every class.
- [Complete Git and GitHub Tutorial for Beginners](https://www.youtube.com/watch?v=Ez8F0nW6S-w) (Hindi, YouTube, Apna College): the whole video, about 1 hour 15 minutes. Type every command along with the video.
- [Java + DSA + Interview Preparation Course](https://www.youtube.com/playlist?list=PL9gnSGHSqcnr_DxHsP7AW9ftq0AtAyYqJ) (YouTube, Kunal Kushwaha): the English option for Git is video 4, Complete Git and GitHub Tutorial (1 hour 13 minutes). Java students who need a refresher can add video 9 (conditionals and loops, 1 hour) and video 11 (functions, 1.5 hours).

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | How to solve a problem, and Big-O: solve Two Sum by brute force live, count its steps and show it is O(n^2) | Leader |
| Tue | Language basics for DSA: read n numbers from input live and print their sum, maximum and second maximum | Sub-leader 1 |
| Wed | Arrays, strings and built-in containers: solve Valid Anagram live, first with a count array of size 26, then with a hash map | Sub-leader 2 |
| Thu | Git and GitHub: create a repository live, commit, make a branch, push, open a pull request and write a README | Sub-leader 1 |
| Fri | Review and interview drill: Big-O of short loop snippets, the problem-solving steps and Git commands; ask this week's 8 questions | Leader |

**Hands-on task**
Set up your public `dsa-practice` repository and solve these 10 LeetCode problems in your language: Fizz Buzz, Running Sum of 1d Array, Richest Customer Wealth, Find Numbers with Even Number of Digits, Reverse String, Length of Last Word, Palindrome Number, Plus One, Contains Duplicate and Valid Anagram. Push each solution with a comment that gives its time and space complexity. Done when:
- All 10 problems are accepted on LeetCode and their files are in the repository.
- The README says which language you use and how the folders are arranged, and the repository has at least 10 commits.
- You can explain without notes why your Contains Duplicate solution is O(n) time and O(n) space.

**Interview questions**
1. **What is time complexity, and why do we use Big-O notation?** Time complexity describes how the number of steps grows as the input size n grows. Big-O gives an upper bound for large n and ignores constants, so we can compare algorithms without depending on the machine.
2. **What is the time complexity of two nested loops where the inner loop runs from i to n?** The inner loop runs n, then n-1, down to 1 times, which is about n(n+1)/2 steps. Dropping constants and smaller terms gives O(n^2).
3. **Why is binary search O(log n)?** Each step halves the search range, so after k steps about n/2^k elements remain. The search ends when one element is left, which takes about log2(n) steps.
4. **What is space complexity, and does recursion use extra space?** Space complexity is the extra memory an algorithm needs as n grows, such as new arrays, maps and the call stack. Recursion does use space: every waiting call sits on the stack, so a recursion depth of n costs O(n) space.
5. **Is Java pass by value or pass by reference?** Java is always pass by value; for objects, the value passed is a copy of the reference. So a method can change an object's fields but cannot make the caller's variable point to a new object, while C++ also allows true references with `&`.
6. **What is the difference between Git and GitHub?** Git is a version control tool on your computer that records changes as commits and supports branches and merges. GitHub is a website that hosts Git repositories and adds pull requests, code review, issues and CI.
7. **How do you check whether a string is a palindrome?** Use two indices, one at each end, compare the characters and move both inward until they meet. Return false at the first mismatch; this is O(n) time and O(1) extra space.
8. **How do you find the second largest element of an array in one pass?** Keep two variables, largest and second; if x is greater than largest, move largest into second and set largest to x, else if x is greater than second and not equal to largest, set second to x. This is O(n) time and O(1) space; return -1 if all elements are equal.

## Week 2: Arrays, strings and hashing

**Goal:** Use hashing, two pointers, sliding windows, prefix sums and Kadane's algorithm to turn O(n^2) brute force into O(n) solutions.

**Topics**
- Hash maps and sets: average O(1) insert and lookup; counting frequencies; Two Sum and Group Anagrams.
- Two pointers from both ends on sorted arrays and strings (Two Sum II, Valid Palindrome), and a slow and a fast pointer in one array (Move Zeroes, Remove Duplicates from Sorted Array).
- Fixed-size sliding window: the maximum sum or average of every window of size k.
- Variable-size sliding window: Longest Substring Without Repeating Characters, Minimum Size Subarray Sum.
- Prefix sums: range sums in O(1) after O(n) setup; Subarray Sum Equals K with a prefix sum and a hash map.
- Kadane's algorithm for the maximum subarray sum.
- Classic array tricks: Dutch national flag (Sort Colors), Moore's voting algorithm (Majority Element), 3Sum with sorting and two pointers.

**Learn first (free)**
- [Two Pointer and Sliding Window Playlist | Language Independent Course](https://www.youtube.com/playlist?list=PLgUwDviBIf0q7vrFA_HEWcqRqMpCXzYAL) (YouTube, take U forward): L1 (patterns and templates, 37 minutes), L3 (Longest Substring Without Repeating Characters, 23 minutes) and L4 (Max Consecutive Ones III, 30 minutes), about 1.5 hours.
- [Kadane's Algorithm | Maximum Subarray Sum | Finding and Printing](https://www.youtube.com/watch?v=AHZpyENo7k4) (YouTube, take U forward): the whole video, 20 minutes.
- [Sliding Window Algorithm | Face to Face Interviews](https://www.youtube.com/playlist?list=PL_z_8CaSLPWeM8BDJmIYDaoQ5zuwyxnfj) (Hindi, YouTube, Aditya Verma): Hindi option for sliding window: videos 1, 3, 9 and 11, about 1.5 hours.
- [Array cheatsheet for coding interviews](https://www.techinterviewhandbook.org/algorithms/array/) (Article, Tech Interview Handbook): the whole page, about 15 minutes. Its Techniques section covers sliding window, two pointers and precomputation with prefix sums.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Hashing: solve Two Sum live, first by brute force in O(n^2), then in one pass with a hash map in O(n) | Leader |
| Tue | Two pointers: solve Valid Palindrome and Two Sum II (sorted input) live | Sub-leader 1 |
| Wed | Sliding window: solve Maximum Average Subarray I (fixed window) and Longest Substring Without Repeating Characters (variable window) live | Sub-leader 2 |
| Thu | Prefix sums and Kadane's algorithm: solve Subarray Sum Equals K and Maximum Subarray live | Sub-leader 2 |
| Fri | Review and interview drill: which pattern fits which problem, and one easy problem in 15 minutes on a timer; ask this week's 8 questions | Leader |

**Hands-on task**
Solve and push these 12 LeetCode problems: Two Sum, Valid Palindrome, Move Zeroes, Best Time to Buy and Sell Stock, Majority Element, Maximum Subarray, Sort Colors, Two Sum II - Input Array Is Sorted, 3Sum, Longest Substring Without Repeating Characters, Subarray Sum Equals K and Group Anagrams. In each file, write a comment with the pattern you used and the time and space complexity. Done when:
- All 12 are accepted and pushed, one file per problem.
- The 3Sum and Subarray Sum Equals K files also contain your brute-force version with its complexity.
- You can explain in under 2 minutes why the sliding window in Longest Substring Without Repeating Characters is O(n) even though it has a loop inside a loop.

**Interview questions**
1. **How does a hash map give O(1) average lookup, and when does it get slow?** It hashes the key to a bucket index, so a lookup goes straight to one small bucket. If many keys collide into one bucket, lookups slow down to O(n) in the worst case; Java's HashMap turns crowded buckets into balanced trees, which limits this to O(log n).
2. **Given an array and a target, how do you return the indices of two numbers that add up to the target?** Scan once with a hash map from value to index: for each x, check whether target minus x is already in the map, otherwise store x. This is O(n) time and O(n) space, compared with O(n^2) for checking every pair.
3. **How do you find the length of the longest substring without repeating characters?** Use a sliding window and a map of each character's last index; when the new character was already seen inside the window, move the left end just past that index. Both ends only move forward, so it is O(n) time and O(k) space for k distinct characters.
4. **How does Kadane's algorithm find the maximum subarray sum?** Keep the best sum of a subarray that ends at the current index, `cur = max(x, cur + x)`, and track the largest `cur` seen so far. It is one pass, O(n) time and O(1) space, and it works even when every number is negative.
5. **What is a prefix sum, and where is it useful?** A prefix sum array stores the sum of the first i elements at index i, so the sum from index l to r is `prefix[r+1] - prefix[l]` in O(1) after O(n) setup. With a hash map that counts the prefix sums seen so far, it counts subarrays with sum k in O(n).
6. **When do you use two pointers instead of a hash map?** Two pointers fit when the data is sorted or when you compare elements from both ends or inside a window, and they use O(1) extra space. A hash map works on unsorted data in one pass but needs O(n) extra space.
7. **How do you sort an array of 0s, 1s and 2s in one pass?** Use the Dutch national flag method with three pointers, low, mid and high: swap 0s to the low end, swap 2s to the high end and move mid over 1s. This is O(n) time and O(1) space.
8. **What is the difference between a subarray and a subsequence?** A subarray (or substring) is a contiguous part of the array. A subsequence keeps the original order but may skip elements, so an array of n elements has n(n+1)/2 non-empty subarrays but 2^n subsequences, counting the empty one.

## Week 3: Recursion, sorting and searching

**Goal:** Think recursively, write backtracking for subsets and permutations, implement merge sort and quick sort, and apply binary search on arrays and on answers.

**Topics**
- Recursion: base case, recursive case, recursion tree and stack space; factorial, power and Fibonacci.
- Backtracking with pick or not pick: Subsets, Permutations and Combination Sum, and why they cost O(2^n) and O(n!).
- Merge sort: divide, sort both halves, merge; always O(n log n), O(n) extra space, stable.
- Quick sort: pivot and partition; O(n log n) on average, O(n^2) in the worst case, in place, not stable.
- Simple sorts and when they matter: bubble, selection and insertion sort; insertion sort on nearly sorted data.
- Binary search on a sorted array: lower bound, upper bound, first and last occurrence, rotated sorted array.
- Binary search on the answer: Koko Eating Bananas, Capacity To Ship Packages Within D Days.

**Learn first (free)**
- [Recursion (Basics to Advanced) and Backtracking Series](https://www.youtube.com/playlist?list=PLgUwDviBIf0rGlzIn_7rsaR2FQ5e6ZOL9) (YouTube, take U forward): Re 1, L6, L7 and L12 (about 1 hour 40 minutes), then the Merge Sort and Quick Sort videos in the same playlist (about 1 hour 25 minutes).
- [Binary Search Beginner to Advanced | C++, Java, Python | Notes + Contest](https://www.youtube.com/playlist?list=PLgUwDviBIf0pMFMWuuvDNMAkoQFi-h0ZF) (YouTube, take U forward): BS-1, BS-2 and BS-12, about 1.5 hours.
- [Recursion Playlist | Coding | Interview Questions | Algorithm | Tutorials](https://www.youtube.com/playlist?list=PL_z_8CaSLPWeT1ffjiImo0sYTcnLzo-wY) (Hindi, YouTube, Aditya Verma): Hindi option for recursion: videos 1, 3 and 12, about 1 hour 10 minutes.
- [Sorting and searching cheatsheet for coding interviews](https://www.techinterviewhandbook.org/algorithms/sorting-searching/) (Article, Tech Interview Handbook): the whole page, about 15 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Recursion basics: draw the recursion tree of Fibonacci live, then solve Pow(x, n) live in O(log n) | Leader |
| Tue | Backtracking: solve Subsets and Permutations live and draw both recursion trees | Sub-leader 1 |
| Wed | Merge sort and quick sort: code merge sort live on 8 numbers, then partition one array step by step on the board | Sub-leader 2 |
| Thu | Binary search: solve Search in Rotated Sorted Array and Koko Eating Bananas live | Sub-leader 1 |
| Fri | Review and interview drill: a table of sorting complexities, the binary search template and recursion trees; ask this week's 8 questions | Leader |

**Hands-on task**
Solve and push these 12 problems: Fibonacci Number, Pow(x, n), Subsets, Permutations, Combination Sum, Generate Parentheses, Sort an Array, Binary Search, Find First and Last Position of Element in Sorted Array, Search in Rotated Sorted Array, Koko Eating Bananas and Capacity To Ship Packages Within D Days. For Sort an Array, write your own merge sort instead of calling the library sort. Done when:
- All 12 are accepted and pushed with complexity comments.
- Sort an Array passes with your own merge sort.
- You can draw the recursion tree of Subsets for the input 1, 2, 3 and explain why it has 8 leaves.

**Interview questions**
1. **What is recursion, and what happens if there is no base case?** Recursion is when a function solves a problem by calling itself on a smaller input until it reaches a base case. Without a base case the calls never stop, the call stack fills up and the program crashes with a stack overflow.
2. **How do merge sort and quick sort compare?** Both take O(n log n) on average. Merge sort is stable and always O(n log n) but needs O(n) extra space; quick sort works in place and is fast in practice, but bad pivots give O(n^2), which a random pivot makes very unlikely.
3. **Which sorting algorithm would you use on a nearly sorted array, and why?** Insertion sort, because each element moves only a few places, so it runs close to O(n). Its cost is O(n + d), where d is the number of out-of-order pairs.
4. **How do you generate all subsets of an array of distinct numbers?** Use backtracking: at each index, either include the element or skip it, recurse, and record the current subset when you reach the end. There are 2^n subsets, so it takes O(n × 2^n) time and O(n) recursion space besides the output.
5. **How do you search for a target in a rotated sorted array?** Use binary search: at every step at least one half is sorted, so check whether the target lies in that sorted half's range and go there, otherwise go to the other half. This is O(log n) time and O(1) space.
6. **What is binary search on the answer, and where would you use it?** When the answer lies in a range and a yes-or-no check is monotonic, binary search for the smallest value that passes the check. In Koko Eating Bananas you try speeds from 1 to the largest pile, and each check is O(n), so the total is O(n log m) where m is the largest pile.
7. **What is a stable sort, and why does it matter?** A stable sort keeps equal elements in their original order. It matters when you sort by one key after another, for example by name and then by marks, so students with equal marks stay in name order.
8. **Why can `mid = (low + high) / 2` overflow, and how do you fix it?** If low and high are both large, their sum can go past the integer limit and wrap around to a negative number. Use `mid = low + (high - low) / 2` instead.

## Week 4: Linked lists, stacks and queues

**Goal:** Change pointers safely in linked lists and use stacks, queues and deques to solve classic problems, including an LRU cache.

**Topics**
- Singly and doubly linked lists: insert, delete and traverse; using a dummy head node.
- Reversing a linked list, iteratively and recursively.
- Slow and fast pointers: the middle of a list, Floyd's cycle detection and the start of the cycle.
- Merge two sorted lists; remove the Nth node from the end.
- Stacks: valid parentheses, min stack, expression evaluation.
- Monotonic stack: next greater element, daily temperatures, stock span.
- Queues and deques: first in first out order, a queue built from two stacks, sliding window maximum.
- LRU cache: a hash map plus a doubly linked list for O(1) get and put.

**Learn first (free)**
- [Linked List | Beginner to Advanced for FAANG and PBC Interview Rounds](https://www.youtube.com/playlist?list=PLgUwDviBIf0rAuz8tVcM0AymmhTRsfaLU) (YouTube, take U forward): L9, L13, L14 and L23 (reverse, middle, loop detection and merge), about 1.5 hours.
- [Stack and Queue Playlist | Language Independent Series](https://www.youtube.com/playlist?list=PLgUwDviBIf0pOd5zvVVSzgpo6BaCpHT9c) (YouTube, take U forward): L2, L5 and L18 (balanced parentheses, next greater element and LRU cache), about 1 hour.
- [Stack Playlist | Interview Questions | Coding | Tutorials | Data Structures](https://www.youtube.com/playlist?list=PL_z_8CaSLPWdeOezg68SKkeLN4-T_jNHd) (Hindi, YouTube, Aditya Verma): Hindi option for monotonic stacks: videos 1, 2 and 6, about 1 hour 15 minutes.
- [Linked list cheatsheet for coding interviews](https://www.techinterviewhandbook.org/algorithms/linked-list/) (Article, Tech Interview Handbook): the whole page, about 15 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Linked list basics: build a list live, then solve Reverse Linked List iteratively and recursively, drawing every pointer change | Leader |
| Tue | Slow and fast pointers: solve Middle of the Linked List and Linked List Cycle live | Sub-leader 1 |
| Wed | Stacks: solve Valid Parentheses and Min Stack live | Sub-leader 2 |
| Thu | Monotonic stack and deque: solve Daily Temperatures and Sliding Window Maximum live | Sub-leader 2 |
| Fri | Review and interview drill: design an LRU cache on the board and dry run 5 operations; ask this week's 8 questions | Leader |

**Hands-on task**
Solve and push these 12 problems: Reverse Linked List, Middle of the Linked List, Linked List Cycle, Linked List Cycle II, Merge Two Sorted Lists, Remove Nth Node From End of List, Palindrome Linked List, Valid Parentheses, Min Stack, Implement Queue using Stacks, Daily Temperatures and LRU Cache. Done when:
- All 12 are accepted and pushed with complexity comments.
- Your LRU Cache uses your own doubly linked list and a hash map, not `LinkedHashMap` or `OrderedDict`.
- You can draw, step by step, how the pointers change when you reverse the list 1, 2, 3, 4.

**Interview questions**
1. **When would you use an array and when a linked list?** An array gives O(1) access by index and is cache friendly, but inserting or deleting in the middle is O(n). A linked list inserts or deletes in O(1) once you have the node, but access is O(n) and every node needs extra memory for pointers.
2. **How do you reverse a singly linked list?** Walk the list with three pointers, prev, curr and next: save curr.next, point curr.next to prev, then move prev and curr one step forward. This is O(n) time and O(1) space; the recursive version uses O(n) stack space.
3. **How do you detect a cycle in a linked list and find where it starts?** Use Floyd's method: slow moves one step and fast moves two, and if they meet there is a cycle. Then put one pointer back at the head and move both one step at a time; they meet at the start of the cycle, in O(n) time and O(1) space.
4. **How do you check whether a string of brackets is valid?** Push each opening bracket on a stack; for each closing bracket, check that the top is the matching opening bracket and pop it. The string is valid if the stack is empty at the end, which takes O(n) time and O(n) space.
5. **What is the difference between a stack and a queue, with one real use of each?** A stack is last in, first out; function calls, undo and expression evaluation use it. A queue is first in, first out; printer jobs, BFS and request handling use it.
6. **How do you implement a queue using two stacks?** Push new items onto an input stack; to pop, if the output stack is empty, move everything from the input stack into it, then pop from the output stack. Each item moves at most twice, so every operation is O(1) amortised.
7. **How do you find the next greater element for every element of an array?** Scan from the right with a stack: pop elements smaller than or equal to the current one, the top (if any) is the answer, then push the current element. Each element is pushed and popped once, so it is O(n) time and O(n) space.
8. **How would you design an LRU cache with O(1) get and put?** Use a hash map from each key to a node in a doubly linked list kept in order of use. On get, move the node to the front; on put, add or move the node to the front, and if the cache is over capacity, remove the tail node and its map entry.

## Week 5: Trees and heaps

**Goal:** Traverse and reason about binary trees and binary search trees with recursion and iteration, and use heaps for top-k problems.

**Topics**
- Binary tree terms: root, leaf, height and depth; full, complete and balanced trees.
- Depth-first traversals: preorder, inorder and postorder, both recursive and iterative with a stack.
- Level order traversal (BFS) with a queue; zigzag order and right side view.
- Recursion on trees: height, diameter, balanced check, same tree, symmetric tree.
- Lowest common ancestor in a binary tree and in a BST.
- Binary search trees: search, insert, delete, validate, and kth smallest using inorder order.
- Heaps: array representation, heapify, insert and extract in O(log n), build a heap in O(n), heap sort.
- Priority queue patterns: kth largest, top k frequent, merge k sorted lists.

**Learn first (free)**
- [Binary Trees | Binary Search Trees | C++ | Java | Data Structures and Algorithms | Placements](https://www.youtube.com/playlist?list=PLgUwDviBIf0q8Hkd7bK2Bpryj2xVJk8Vk) (YouTube, take U forward): L1, L4 to L10, L14, L16, L27, L39, L40, L43, L44 and L46, about 2.5 hours in total (most of these videos are under 15 minutes).
- [2.6.3 Heap - Heap Sort - Heapify - Priority Queues](https://www.youtube.com/watch?v=HqPJF2L5h9U) (YouTube, Abdul Bari): the whole video, 51 minutes.
- [Heap Playlist | Interview Questions | Coding | Tutorials | Data Structures](https://www.youtube.com/playlist?list=PL_z_8CaSLPWdtY9W22VjnPxG30CXNZpI9) (Hindi, YouTube, Aditya Verma): Hindi option for top-k problems: videos 1, 2, 3 and 6 (when to use a heap, kth smallest, k largest and top k frequent), about 55 minutes.
- [Heap cheatsheet for coding interviews](https://www.techinterviewhandbook.org/algorithms/heap/) (Article, Tech Interview Handbook): the whole page, about 10 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Tree traversals: draw one tree and run preorder, inorder, postorder and level order on it, then solve Binary Tree Level Order Traversal live | Leader |
| Tue | Recursion on trees: solve Maximum Depth of Binary Tree and Diameter of Binary Tree live | Sub-leader 1 |
| Wed | Binary search trees: solve Validate Binary Search Tree and Lowest Common Ancestor of a Binary Search Tree live | Sub-leader 2 |
| Thu | Heaps: heapify an array on the board, then solve Kth Largest Element in an Array with a min-heap of size k live | Sub-leader 1 |
| Fri | Review and interview drill: write all four traversal outputs for a sample tree, and compare a BST with a heap; ask this week's 8 questions | Leader |

**Hands-on task**
Solve and push these 12 problems: Binary Tree Inorder Traversal, Binary Tree Level Order Traversal, Maximum Depth of Binary Tree, Diameter of Binary Tree, Same Tree, Invert Binary Tree, Lowest Common Ancestor of a Binary Tree, Validate Binary Search Tree, Kth Smallest Element in a BST, Kth Largest Element in an Array, Top K Frequent Elements and Merge k Sorted Lists. Done when:
- All 12 are accepted and pushed, with complexity comments in terms of n and the tree height h.
- Binary Tree Inorder Traversal uses your own stack, not recursion.
- You can write from memory the array index formulas for a heap node's parent and children.

**Interview questions**
1. **What are preorder, inorder and postorder traversals, and what is special about inorder in a BST?** Preorder visits root, left, right; inorder visits left, root, right; postorder visits left, right, root. Inorder traversal of a BST visits the keys in sorted order.
2. **How do you find the height of a binary tree?** Recursively: an empty tree has height 0, and any other tree has height 1 plus the larger of its left and right heights. This is O(n) time and O(h) stack space, where h is the height.
3. **How do you find the diameter of a binary tree?** Do one DFS that returns each node's height, and at every node update the answer with left height plus right height, which is the longest path through that node. This is O(n) time and O(h) space.
4. **What is a binary search tree, and how fast are its operations?** For every node, keys in the left subtree are smaller and keys in the right subtree are larger. Search, insert and delete take O(h): O(log n) when the tree is balanced, but O(n) when it is skewed, for example after inserting sorted data.
5. **How do you find the lowest common ancestor of two nodes p and q in a binary tree?** Recurse: if the node is null or equals p or q, return it; otherwise get the results from the left and right subtrees. If both are non-null this node is the LCA, else return the non-null side, in O(n) time and O(h) space.
6. **What is a heap, and how is it stored in an array?** A heap is a complete binary tree in which every parent is smaller (min-heap) or larger (max-heap) than its children. In a 0-indexed array, the children of index i are at 2i+1 and 2i+2, and its parent is at (i-1)/2 rounded down.
7. **How do you find the kth largest element in an array?** Keep a min-heap of size k: push each element and pop whenever the size goes above k, and at the end the top is the answer. This is O(n log k) time and O(k) space; quickselect gives O(n) on average.
8. **Why does building a heap from an array take O(n) and not O(n log n)?** Bottom-up heapify starts from the last non-leaf node, and most nodes are near the leaves, so they sift down only a few levels. Adding up the work over all levels gives O(n).

## Week 6: Graphs

**Goal:** Model problems as graphs and choose the right tool among BFS, DFS, topological sort, Dijkstra and union-find.

**Topics**
- Graph basics: directed and undirected, weighted, adjacency list vs adjacency matrix.
- BFS and DFS with a visited array; a grid as a graph with 4 directions.
- Connected components and flood fill: Number of Islands, Number of Provinces.
- Cycle detection: a parent check in undirected graphs, a path-visited array or Kahn's algorithm in directed graphs.
- Topological sort with DFS and with Kahn's algorithm: Course Schedule.
- Shortest paths: BFS for unweighted graphs, multi-source BFS (Rotting Oranges), Dijkstra with a min-heap.
- Union-find (disjoint set union) with path compression and union by rank.
- Minimum spanning tree at concept level: Kruskal's and Prim's algorithms.

**Learn first (free)**
- [Graph Series by Striver | C++ | Java | Interview Centric | Algorithms | Problems](https://www.youtube.com/playlist?list=PLgUwDviBIf0oE3gA41TKO2H5bHpPd7fzn) (YouTube, take U forward): G-1, G-2 (C++) or G-3 (Java), G-5, G-6, G-11, G-22, G-32, G-44 and G-46, about 3 hours.
- [Graph Series - by Love Babbar](https://www.youtube.com/playlist?list=PLDzeHZWIZsTobi35C3I-tKB3tRDX6YxuA) (Hindi, YouTube, CodeHelp - by Babbar): Hindi option: Lectures 85, 86, 87, 91, 95 and 97, about 2 hours 45 minutes.
- [Graph cheatsheet for coding interviews](https://www.techinterviewhandbook.org/algorithms/graph/) (Article, Tech Interview Handbook): the whole page, about 15 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Graph representation, BFS and DFS: build an adjacency list from an edge list live, then solve Number of Islands with DFS | Leader |
| Tue | Multi-source BFS: solve Rotting Oranges live and show why BFS gives the fewest steps | Sub-leader 1 |
| Wed | Topological sort and cycle detection: solve Course Schedule live with Kahn's algorithm | Sub-leader 2 |
| Thu | Dijkstra and union-find: run Dijkstra on a 5-node weighted graph on the board, then solve Number of Provinces with union-find live | Sub-leader 2 |
| Fri | Review and interview drill: match 10 problem statements to the right graph algorithm; ask this week's 8 questions | Leader |

**Hands-on task**
Solve and push these 10 problems: Find if Path Exists in Graph, Number of Islands, Flood Fill, Rotting Oranges, Clone Graph, Course Schedule, Course Schedule II, Number of Provinces, Network Delay Time and Redundant Connection. Done when:
- All 10 are accepted and pushed, with complexity comments in terms of V and E.
- Network Delay Time uses Dijkstra with a priority queue, and Redundant Connection uses your own union-find with path compression.
- You can explain when BFS is enough for shortest paths and when you need Dijkstra.

**Interview questions**
1. **Adjacency list or adjacency matrix: which would you use, and when?** An adjacency list uses O(V + E) space and suits sparse graphs, which most real graphs are. An adjacency matrix uses O(V^2) space but checks whether an edge exists in O(1), so it suits dense or small graphs.
2. **What is the difference between BFS and DFS, and where is each used?** BFS uses a queue and visits nodes level by level, so it finds shortest paths in unweighted graphs. DFS uses recursion or a stack and goes deep first, and it is used for cycle detection, topological sort and connected components; both take O(V + E).
3. **How do you count the number of islands in a grid?** Loop over every cell, and when you find unvisited land, add 1 to the count and run DFS or BFS to mark that whole island as visited. This takes O(rows × cols) time and, in the worst case, the same space.
4. **What is topological sort, and where is it used?** It is an order of the nodes of a directed acyclic graph in which every edge from u to v puts u before v. It is used for course prerequisites, build systems and task scheduling, and Kahn's algorithm finds it with in-degrees and a queue in O(V + E).
5. **How do you detect a cycle in a directed graph?** Run DFS and mark the nodes on the current recursion path; reaching a node that is already on the path means there is a cycle. Or run Kahn's algorithm: if the topological order has fewer than V nodes, there is a cycle.
6. **How does Dijkstra's algorithm work, and when does it fail?** Start with distance 0 at the source, repeatedly take the unfinished node with the smallest distance from a min-heap, and relax its edges. It runs in O((V + E) log V) and fails with negative edge weights, where you use Bellman-Ford instead.
7. **What is union-find, and how do you make it fast?** It keeps elements in disjoint sets with two operations: find returns the root of an element's set, and union merges two sets. Path compression and union by rank make each operation almost O(1) on average, and it is used in Kruskal's algorithm and cycle detection in undirected graphs.
8. **What is a minimum spanning tree?** It is a set of edges that connects all vertices of a weighted, undirected, connected graph with no cycle and the smallest total weight. Kruskal's algorithm sorts the edges and adds them using union-find, while Prim's algorithm grows the tree from one node with a min-heap.

## Week 7: Dynamic programming and greedy

**Goal:** Turn slow recursion with repeated work into dynamic programming, solve the classic 1D and 2D problems, and know when a greedy choice is enough.

**Topics**
- The DP idea: overlapping subproblems and optimal substructure; define the state, the transition and the base case.
- Memoisation (top-down) vs tabulation (bottom-up), and saving space by keeping only the last row or the last two values.
- 1D DP: Climbing Stairs, House Robber, Coin Change, Longest Increasing Subsequence.
- 2D DP on grids: Unique Paths, Minimum Path Sum.
- DP on subsets: 0/1 knapsack, subset sum, partition equal subset sum.
- DP on strings: Longest Common Subsequence and the idea of edit distance.
- Greedy: activity selection, merge intervals, non-overlapping intervals, jump game.
- When greedy fails: with coins 1, 3 and 4 and amount 6, greedy takes 3 coins (4, 1, 1) but the best answer is 2 coins (3, 3).

**Learn first (free)**
- [Dynamic Programming Playlist | Interview Questions | Recursion | Tabulation | Striver | C++ | Java | DSA | Placements](https://www.youtube.com/playlist?list=PLgUwDviBIf0qUlt5H_kiKYaNSqJ81PMMY) (YouTube, take U forward): DP 1, DP 2, DP 5, DP 8, DP 19 and DP 25, about 3.5 hours.
- [Dynamic Programming Playlist | Coding | Interview Questions | Tutorials | Algorithm](https://www.youtube.com/playlist?list=PL_z_8CaSLPWekqhdCPmFohncHwz8TY2Go) (Hindi, YouTube, Aditya Verma): Hindi option: videos 1 to 5 (0/1 knapsack) and 18 to 21 (Longest Common Subsequence), about 3 hours 15 minutes.
- [Activity Selection](https://www.geeksforgeeks.org/dsa/activity-selection-problem-greedy-algo-1/) (Article, GeeksforGeeks): the problem statement and Expected Approach 1 (sorting by finish time), about 15 minutes.
- [Dynamic programming cheatsheet for coding interviews](https://www.techinterviewhandbook.org/algorithms/dynamic-programming/) (Article, Tech Interview Handbook): the whole page, about 10 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | From recursion to DP: solve Climbing Stairs live three ways (plain recursion, memoisation, tabulation) and compare their complexity | Leader |
| Tue | 1D DP: solve House Robber and Coin Change live, writing the state and transition before any code | Sub-leader 1 |
| Wed | 2D DP: solve Unique Paths and Longest Common Subsequence live, filling the table on the board | Sub-leader 2 |
| Thu | 0/1 knapsack and greedy: solve Partition Equal Subset Sum live, then Merge Intervals with sorting | Sub-leader 1 |
| Fri | Review and interview drill: the state and transition of each classic, and the coin example where greedy fails; ask this week's 8 questions | Leader |

**Hands-on task**
Solve and push these 12 problems: Climbing Stairs, Min Cost Climbing Stairs, House Robber, Coin Change, Longest Increasing Subsequence, Unique Paths, Minimum Path Sum, Longest Common Subsequence, Partition Equal Subset Sum, Merge Intervals, Non-overlapping Intervals and Jump Game. Write the DP state and transition as a comment at the top of each DP file. Done when:
- All 12 are accepted and pushed with complexity comments.
- Your Coin Change file has both a memoised and a tabulated version.
- You can show with one example why a greedy choice fails for Coin Change.

**Interview questions**
1. **What is dynamic programming, and how do you know a problem needs it?** DP solves a problem by combining the answers of smaller subproblems and storing each answer so it is computed only once. Look for overlapping subproblems and optimal substructure, often in "count the ways" or "find the minimum or maximum" questions with a choice at each step.
2. **What is the difference between memoisation and tabulation?** Memoisation is top-down: plain recursion plus a cache, which solves only the states it needs but uses stack space. Tabulation is bottom-up: fill a table in order without recursion, which often lets you keep only the last row to save memory.
3. **In how many ways can you climb n stairs if you take 1 or 2 steps at a time?** `ways(n) = ways(n-1) + ways(n-2)` with ways(1) = 1 and ways(2) = 2, the Fibonacci pattern. Bottom-up with two variables, it takes O(n) time and O(1) space.
4. **How do you find the minimum number of coins needed to make an amount?** `dp[a] = 1 + min(dp[a - c])` over every coin c, with dp[0] = 0 and unreachable amounts marked as infinity. This is O(amount × coins) time and O(amount) space, and you return -1 if dp[amount] is still infinity.
5. **How do you find the longest common subsequence of two strings?** `dp[i][j] = dp[i-1][j-1] + 1` when the characters match, otherwise the larger of `dp[i-1][j]` and `dp[i][j-1]`. This is O(m × n) time and space, and the space can be cut to two rows.
6. **0/1 knapsack or fractional knapsack: which needs DP, and why?** In 0/1 knapsack you take an item whole or leave it, so local choices can be wrong and you need DP in O(n × W). In fractional knapsack you may take part of an item, so greedily taking the best value per unit of weight is optimal in O(n log n).
7. **What is a greedy algorithm, and when does it work or fail?** A greedy algorithm makes the best local choice at each step and never goes back. It works for activity selection (always pick the meeting that ends first), but it fails for coin change with coins 1, 3 and 4 and amount 6.
8. **How do you merge overlapping intervals?** Sort the intervals by start and keep the last merged interval; if the next one starts at or before its end, extend the end, otherwise start a new interval. This is O(n log n) time for the sort and O(n) space for the output.

## Week 8: OOP, design and how software is built

**Goal:** Explain and apply OOP, SOLID and four common design patterns, design the classes of a small system, and describe how teams build, test and ship software.

**Topics**
- Classes and objects; the four pillars: encapsulation, abstraction, inheritance and polymorphism.
- Overloading vs overriding; abstract class vs interface; composition over inheritance.
- SOLID principles, each with one small example.
- Design patterns: Singleton, Factory Method, Strategy and Observer.
- UML class diagrams: classes, association, aggregation, composition, inheritance and multiplicity.
- Low-level design of a parking lot: requirements, classes, relationships and key methods.
- SDLC phases; Waterfall vs Agile; Scrum roles, sprints, stand-ups and retrospectives.
- Testing levels (unit, integration, system, acceptance), code review and CI/CD.

**Learn first (free)**
- [Intro to Object Oriented Programming - Crash Course](https://www.youtube.com/watch?v=SiBw7os-_zI) (YouTube, freeCodeCamp): the whole video, 30 minutes.
- [The SOLID Principles of Object-Oriented Programming Explained in Plain English](https://www.freecodecamp.org/news/solid-principles-explained-in-plain-english/) (Article, freeCodeCamp): the whole article, about 25 minutes.
- [The Catalog of Design Patterns](https://refactoring.guru/design-patterns/catalog) (Website, Refactoring.Guru): open Singleton, Factory Method, Strategy and Observer, and read Intent, Problem, Solution, Structure and Applicability for each, about 1.5 hours.
- [Software Engineering](https://www.youtube.com/playlist?list=PLxCzCOWd7aiEed7SKZBnC6ypFDWYLRvB2) (Hindi, YouTube, Gate Smashers): the videos on SDLC, Classic Waterfall model, Agile, SCRUM Model, Types of Testing and Class Diagram in UML (Banking System), about 55 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | OOP pillars: model BankAccount and SavingsAccount classes live to show encapsulation, inheritance and method overriding | Leader |
| Tue | SOLID: refactor one long ReportManager class that calculates, prints and emails a report into small classes live | Sub-leader 1 |
| Wed | Design patterns: code a thread-safe Singleton logger and a Strategy for ride fares (normal and surge pricing) live | Sub-leader 2 |
| Thu | Low-level design: design a parking lot live, draw its class diagram and write the main method signatures | Sub-leader 2 |
| Fri | Review and interview drill: OOP and SOLID rapid fire, SDLC and Scrum terms, and testing levels; ask this week's 8 questions | Leader |

**Hands-on task**
Start your capstone (a URL shortener by default, or a task manager) as plain classes with no web framework yet, in the language you will use for its API in week 11: Java for Spring Boot or Python for FastAPI (C++ students usually build the capstone in Python). For the URL shortener, write a `ShortCodeGenerator` (Base62), a `UrlRepository` interface with an in-memory version and a `UrlService`, draw the class diagram, and add unit tests with JUnit 5 or pytest. Keep DSA warm with 5 revision problems: Container With Most Water, Search Insert Position, Next Greater Element I, Symmetric Tree and Find the Town Judge. Done when:
- The capstone repository has the core classes, a class diagram in the README and at least 8 passing unit tests.
- The README names one SOLID principle and one design pattern you used, and says why.
- The 5 revision problems are accepted and pushed to `dsa-practice`.

**Interview questions**
1. **What are the four pillars of OOP?** Encapsulation keeps data private behind methods, and abstraction shows only what a user needs while hiding the details. Inheritance lets a class reuse and extend another class, and polymorphism lets one interface take many forms through overloading (compile time) and overriding (run time).
2. **What is the difference between overloading and overriding?** Overloading means the same method name with different parameters in the same class, chosen at compile time. Overriding means a subclass gives its own body to a parent method with the same signature, chosen at run time from the actual object.
3. **What is the difference between an abstract class and an interface in Java?** An abstract class can have fields, constructors, and both abstract and normal methods, and a class can extend only one. An interface is a contract (with default and static methods allowed since Java 8), and a class can implement many interfaces.
4. **Can you explain the SOLID principles briefly?** Single responsibility (one reason to change), open-closed (extend without editing), Liskov substitution (a subclass must work wherever its parent is used), interface segregation (small, focused interfaces) and dependency inversion (depend on abstractions, not concrete classes). Together they keep code easy to change and test.
5. **What is the Singleton pattern, and how do you make it thread-safe?** Singleton makes sure a class has only one instance and gives one global access point to it, for example a logger or a config object. Make the constructor private, then create the instance eagerly, use a static holder class, or use double-checked locking with a volatile field.
6. **How would you start a low-level design for a parking lot?** First ask about requirements: vehicle types, floors, spot sizes, entry and exit gates and fee rules. Then list classes such as ParkingLot, Floor, ParkingSpot, Vehicle (Car, Bike, Truck), Ticket and a FeeStrategy, connect them in a class diagram, and define methods like parkVehicle and unparkVehicle.
7. **What is the difference between Waterfall and Agile?** Waterfall runs fixed phases in order (requirements, design, build, test, release), so late changes are costly. Agile builds in short iterations called sprints, ships working software often and adapts to feedback; Scrum is the most common Agile framework.
8. **What are unit, integration and system testing?** Unit tests check one function or class in isolation, integration tests check that modules work together (for example a service with its database), and system tests check the whole application against its requirements. Acceptance testing then confirms that it meets the user's needs.

## Week 9: DBMS and SQL

**Goal:** Design a normalised schema, explain transactions and indexes, and write SQL with joins, grouping, subqueries and window functions.

**Topics**
- DBMS vs file system; the ER model: entities, attributes and relationships (one-to-one, one-to-many, many-to-many).
- Keys: super, candidate, primary, foreign, composite and unique.
- Normalisation: 1NF, 2NF, 3NF and BCNF with one worked example; when to denormalise.
- Transactions and ACID; isolation levels (read uncommitted, read committed, repeatable read, serializable) and the problems they prevent (dirty read, non-repeatable read, phantom read).
- Indexes: B+ tree indexes, clustered vs non-clustered, when an index helps and when it hurts.
- SQL basics: SELECT, WHERE, ORDER BY and LIMIT; INNER, LEFT, RIGHT, FULL and SELF joins; GROUP BY with HAVING; DELETE vs TRUNCATE vs DROP.
- Subqueries and correlated subqueries; the nth highest salary; window functions ROW_NUMBER, RANK and DENSE_RANK.
- SQL vs NoSQL (document, key-value, wide-column) and when to use each.

**Learn first (free)**
- [DBMS (Database Management system) Complete Playlist](https://www.youtube.com/playlist?list=PLxCzCOWd7aiFAN6I8CuViBuCdJgiOkT2Y) (Hindi, YouTube, Gate Smashers): Lec-9, Lec-11, Lec-16, Lec-24, Lec-25, Lec-28, Lec-29, Lec-30, Lec-87, Lec-88, Lec-91, Lec-107 and Lec-110 (keys, ER model, normal forms, transactions, ACID, concurrency problems and indexing), about 2 hours 10 minutes.
- [Learn Database Normalization - 1NF, 2NF, 3NF, 4NF, 5NF](https://www.youtube.com/watch?v=GFQaEYEc8_8) (YouTube, Decomplexify): English option for normalisation: the whole video, 29 minutes.
- [SQLBolt - Learn SQL - Introduction to SQL](https://sqlbolt.com/) (Interactive lessons, SQLBolt): lessons 1 to 12 with every exercise, about 2 hours.
- [3.5. Window Functions](https://www.postgresql.org/docs/current/tutorial-window.html) (Docs, PostgreSQL): the whole section, about 20 minutes; then try ROW_NUMBER, RANK and DENSE_RANK on a small table of your own.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | ER model and keys: draw the ER diagram for a college (Student, Course, Enrollment) live and choose the primary and foreign keys | Leader |
| Tue | Normalisation: take one messy marks table live and normalise it step by step to 3NF | Sub-leader 1 |
| Wed | Joins and GROUP BY: on SQLite live, count students per course and find courses with no students using LEFT JOIN | Sub-leader 2 |
| Thu | Subqueries and window functions: find the second highest salary three ways live (subquery, ORDER BY with LIMIT and OFFSET, DENSE_RANK) | Sub-leader 1 |
| Fri | Review and interview drill: ACID, isolation levels and indexes, plus 3 queries written on the board; ask this week's 8 questions | Leader |

**Hands-on task**
Solve the first 20 problems of LeetCode's free SQL 50 study plan and save your queries in `dsa-practice`. For the capstone, write a `schema.sql` with tables, primary and foreign keys and one index, and connect your repository class to SQLite or PostgreSQL so that it reads and writes real rows. Done when:
- 20 SQL 50 problems are accepted and their queries are pushed.
- `schema.sql` is in the capstone repository, is in at least 3NF, and has a one-line note on which column is indexed and why.
- The database-backed repository class passes its tests.

**Interview questions**
1. **What is the difference between a primary key, a unique key and a foreign key?** A primary key identifies each row, cannot be NULL, and a table has only one. A unique key also blocks duplicates but usually allows NULL values and a table can have several, while a foreign key points to a key in another table so that references stay valid.
2. **What is normalisation, and what are 1NF, 2NF and 3NF?** Normalisation organises tables to remove duplicate data and update problems. 1NF means atomic values with no repeating groups; 2NF adds that no column depends on only part of a composite key; 3NF adds that no non-key column depends on another non-key column (BCNF goes further: every determinant must be a candidate key).
3. **What are the ACID properties of a transaction?** Atomicity means all or nothing, and consistency means the database moves from one valid state to another. Isolation means running transactions do not see each other's half-done work, and durability means committed data survives a crash.
4. **How do you find the second highest salary in an Employee table?** Use a subquery: `SELECT MAX(salary) FROM Employee WHERE salary NOT IN (SELECT MAX(salary) FROM Employee)`. For the nth highest, rank salaries with DENSE_RANK ordered by salary descending and pick rank n, which also handles duplicate salaries.
5. **What is the difference between INNER JOIN and LEFT JOIN?** INNER JOIN returns only the rows that match in both tables. LEFT JOIN returns every row of the left table, with NULLs in the right table's columns where there is no match, which is how you find rows that have no match.
6. **What is an index, and what does it cost?** An index, usually a B+ tree, lets the database find rows without scanning the whole table, turning an O(n) scan into roughly O(log n). It takes extra storage and slows down inserts, updates and deletes, so index the columns you often filter, join or sort on.
7. **What is the difference between DELETE, TRUNCATE and DROP?** DELETE removes the rows you choose with WHERE, one row at a time, and fires triggers. TRUNCATE removes all rows at once and is much faster but keeps the table, while DROP removes the table itself, both structure and data.
8. **SQL or NoSQL: how do you choose?** Choose SQL for structured, related data that needs strong transactions, like orders, bookings and bank records. Choose NoSQL (document, key-value, wide-column) for flexible schemas or very large, simple-access data that must scale out easily, like sessions, logs and product catalogues.

## Week 10: Operating systems, networks and system design basics

**Goal:** Answer the common OS and networking questions clearly, and sketch how a simple web app scales.

**Topics**
- Processes vs threads; process states; context switch; user mode vs kernel mode.
- CPU scheduling: FCFS, SJF, round robin and priority; preemptive vs non-preemptive.
- Synchronisation: race condition, critical section, mutex vs semaphore; deadlock (four conditions, prevention, avoidance with the Banker's algorithm).
- Memory: paging, page tables, page faults, virtual memory, thrashing, LRU page replacement.
- Networks: OSI vs TCP/IP layers, TCP vs UDP, the three-way handshake, HTTP vs HTTPS (TLS), DNS, and what happens when you type a URL.
- Scaling basics: vertical vs horizontal scaling, load balancer, caching, CDN.
- Data at scale: replication, sharding, the CAP theorem and consistency trade-offs.

**Learn first (free)**
- [Operating System (Complete Playlist)](https://www.youtube.com/playlist?list=PLxCzCOWd7aiGz9donHRrE9I3Mwn6XdP8p) (Hindi, YouTube, Gate Smashers): L-1.11, L-3.1, L-3.8, L-4.1, L-5.9 and L-5.19 (threads, race conditions, semaphores, deadlock, paging and virtual memory), about 1 hour 50 minutes.
- [Operating Systems: Three Easy Pieces](https://pages.cs.wisc.edu/~remzi/OSTEP/) (Free online book, University of Wisconsin-Madison): English option for the operating system videos: chapters 4 (processes), 7 (CPU scheduling), 18 (paging), 26 (threads), 31 (semaphores) and 32 (concurrency bugs, including deadlock), about 3 hours.
- [Computer Networks (Complete Playlist)](https://www.youtube.com/playlist?list=PLxCzCOWd7aiGFBD2-2joCpWOLUrDLvVV_) (Hindi, YouTube, Gate Smashers): Lec-2, Lec-4, Lec-71 and Lec-77 (OSI model, TCP/IP, TCP connection set-up and TCP vs UDP), plus the two DNS videos numbered Lec-81, about 1 hour 10 minutes.
- [What happens when you type a URL into your browser?](https://www.youtube.com/watch?v=AlkDbnbv7dk) (YouTube, ByteByteGo): the whole video, 5 minutes; then explain the steps aloud without it.
- [The System Design Primer](https://github.com/donnemartin/system-design-primer) (GitHub, System Design Primer): read the sections Performance vs scalability, Availability vs consistency, Load balancer, Database and Cache, about 1.5 hours.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Processes, threads and scheduling: show a browser's processes and threads live in Task Manager or `htop`, then solve one round robin example on the board | Leader |
| Tue | Synchronisation and deadlock: run two threads that add to one counter live, show the wrong total, fix it with a lock, then draw a two-lock deadlock | Sub-leader 1 |
| Wed | Memory: translate a virtual address with a small page table on the board, then run LRU page replacement on a reference string | Sub-leader 2 |
| Thu | Networks: OSI vs TCP/IP and the TCP handshake, then run `nslookup` and `curl -v` on a real website live to show DNS, TCP, TLS and HTTP | Sub-leader 2 |
| Fri | Review and interview drill: what happens when you type a URL, then sketch how the capstone would scale to a million users; ask this week's 8 questions | Leader |

**Hands-on task**
Write a one-page `DESIGN.md` for your capstone with its API endpoints, its tables, and how it would grow from 100 to a million users. Write a small program in which two threads each add 1 to a shared counter 100,000 times, and print the total without and with a lock (Python students: read the value, call `time.sleep(0)`, then write it back, so that the race shows). Keep DSA warm with Minimum Size Subarray Sum, Find Minimum in Rotated Sorted Array, Evaluate Reverse Polish Notation, Binary Tree Right Side View and House Robber II. Done when:
- `DESIGN.md` is in the capstone repository with a simple diagram and a scaling section that names a load balancer, a cache and a replication or sharding choice.
- The counter program prints a wrong total without the lock and the correct total with it.
- The 5 revision problems are accepted and pushed.

**Interview questions**
1. **What is the difference between a process and a thread?** A process is a running program with its own memory space, and a thread is a path of execution inside a process that shares the process's memory and files. Threads are cheaper to create and switch, but a bug in one thread can crash the whole process.
2. **What is a deadlock, and what four conditions cause it?** A deadlock is when processes wait forever for resources held by each other. It needs mutual exclusion, hold and wait, no preemption and circular wait at the same time, so breaking any one prevents it, for example by always taking locks in the same order.
3. **What is the difference between a mutex and a semaphore?** A mutex is a lock with an owner: only the thread that locked it can unlock it, and it lets one thread into the critical section. A semaphore is a counter changed by wait and signal, so a counting semaphore can let up to n threads use a resource at once.
4. **What is virtual memory, and what is a page fault?** Virtual memory gives each process its own large address space, split into pages that the OS maps to physical frames through page tables, keeping some pages on disk. A page fault happens when a process touches a page that is not in RAM, so the OS loads it, possibly replacing another page with a policy like LRU.
5. **What is the difference between TCP and UDP?** TCP is connection-oriented and reliable: it does a handshake, keeps data in order, resends lost packets and controls congestion, so the web and email use it. UDP sends packets without a connection and does not check that they arrive, so it is faster and lighter; video calls, online games and most DNS queries use it.
6. **What happens when you type a URL in the browser and press Enter?** The browser finds the server's IP address through DNS (checking caches first), opens a TCP connection and, for HTTPS, does a TLS handshake. It sends an HTTP request, the server (often behind a load balancer) sends a response, and the browser parses the HTML, fetches CSS, JavaScript and images, and renders the page.
7. **What are the OSI layers, and how do they map to TCP/IP?** OSI has seven layers: physical, data link, network, transport, session, presentation and application. TCP/IP uses four: link (physical and data link), internet (IP), transport (TCP and UDP) and application (HTTP, DNS and others, covering the top three OSI layers).
8. **How would you scale a web app from 100 users to a million?** Move from one server to several stateless servers behind a load balancer, and add a cache such as Redis for hot reads and a CDN for static files. Add database read replicas, then shard by a key such as user ID when writes grow, and use metrics to find the next bottleneck.

## Week 11: Capstone project and resume

**Goal:** Finish, test, deploy and document one capstone project, and write a one-page resume that shows it.

**Topics**
- Scope: one small app done well, such as a URL shortener or a task manager with a REST API and a database.
- REST basics: resources, HTTP methods, status codes (200, 201, 400, 404, 500), JSON, and which methods are idempotent.
- Frameworks: Spring Boot for Java and FastAPI for Python; your DSA language stays the same for coding rounds.
- Tests: unit tests for the logic and API tests for the endpoints, including edge cases such as invalid input.
- CI with GitHub Actions: run the tests on every push and pull request.
- Deploy on a free tier, for example a Render free web service with a free PostgreSQL database from Neon; free services sleep when idle, so the first request can be slow. Keep secrets in environment variables, never in code.
- README: what the app does, the live link, the tech stack, how to run it, a table of API endpoints and what you learned.
- Resume: one page, a simple ATS-friendly layout, project bullets with action, technology and result, and links to your GitHub and coding profile.

**Learn first (free)**
- [Building web applications in Java with Spring Boot 3 – Tutorial](https://www.youtube.com/watch?v=31KTdfRH6nY) (YouTube, freeCodeCamp): Java track: Modules 2 to 4 (0:19:25 to 2:24:12) and Module 6 on testing (2:44:55 to 3:27:50), about 2 hours 50 minutes. The same ideas apply to newer Spring Boot versions.
- [Tutorial - User Guide](https://fastapi.tiangolo.com/tutorial/) (Docs, FastAPI): Python track, also for C++ students who build the capstone in Python: First Steps, Path Parameters, Query Parameters, Request Body, SQL (Relational) Databases and Testing, about 2.5 hours.
- [Quickstart for GitHub Actions](https://docs.github.com/en/actions/get-started/quickstart) (Docs, GitHub): the whole page, about 20 minutes; then change the demo workflow so that it runs your tests.
- [Practical guide to writing FAANG-ready software engineer resumes](https://www.techinterviewhandbook.org/resume/) (Article, Tech Interview Handbook): the whole guide, about 40 minutes; you do not need any paid template.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | REST API design: design the capstone's endpoints live (create a short link, redirect, show stats) with their methods and status codes | Leader |
| Tue | Build and test: add one endpoint and its API test live in Spring Boot or FastAPI, then run the tests | Sub-leader 1 |
| Wed | CI: add a GitHub Actions workflow live that runs the tests on every push, then break a test to show a red build | Sub-leader 2 |
| Thu | Deploy and document: deploy one app to a free tier live, set its environment variables, and write the README sections | Sub-leader 1 |
| Fri | Review and interview drill: each student explains their project in 2 minutes and answers this week's 8 questions, then swaps resumes with a partner for review | Leader |

**Hands-on task**
Ship the capstone and your resume this week, and keep solving one DSA problem a day from the patterns you find hardest. Done when:
- The app is live on a public link, with at least 3 endpoints backed by a real database.
- GitHub Actions runs your tests on every push, and the latest run is green.
- The README has the live link, the tech stack, how to run it locally, a table of API endpoints and 3 things you learned.
- A one-page PDF resume lists the capstone with 2 or 3 strong bullets and your GitHub and coding profile links, and a classmate has reviewed it.

**Interview questions**
1. **Can you tell me about your project?** Take about 2 minutes: the problem it solves, what it does, your tech stack, how it is built (API, service layer, database), one hard bug or design choice, and how you tested and deployed it. End with one thing you would improve next.
2. **Why did you choose this tech stack?** Give real reasons: you already used the language for DSA, the framework is widely used in industry, and PostgreSQL gives transactions and joins for your data. Mention one alternative you considered and why you did not pick it.
3. **How does your URL shortener create short codes, and how do you avoid collisions?** Encode the row's auto-increment ID in Base62 (digits plus lowercase and uppercase letters), so codes are short and never collide because IDs are unique. If you use random codes instead, keep a unique index on the code column and retry when an insert fails.
4. **Which REST endpoints did you build, and which status codes do they return?** For example, POST to create a link returns 201 Created, GET on a short code returns a 302 redirect or 404 Not Found, and bad input returns 400 Bad Request. GET is safe and idempotent, PUT and DELETE are idempotent, and POST is not.
5. **What is CI/CD, and how did you use it?** Continuous integration builds and tests every change automatically, and continuous delivery or deployment releases the changes that pass. In my project, GitHub Actions runs the tests on each push, and the host redeploys from the main branch.
6. **What was the hardest bug in your project, and how did you fix it?** Answer with STAR: situation, task, action, result. For example, redirects broke after deployment because the base URL was hard-coded, so I moved it to an environment variable, added a test for it and redeployed.
7. **If your app suddenly got 10,000 requests per second, what would break first and what would you do?** The database would likely struggle first with redirect lookups. Add a cache such as Redis for popular codes, run more app servers behind a load balancer, add read replicas, and rate-limit abusive clients.
8. **How would you rate yourself in your main programming language out of 10?** Be honest and modest, usually 6 or 7 for a fresher, and back it with proof such as 100 problems solved and a project built in it. Avoid 9 or 10, which invites very hard questions, and name one area you are still learning.

## Week 12: Mock interviews and revision

**Goal:** Practise full interview rounds under time pressure, fix your weak areas, and go into real interviews calm and prepared.

**Topics**
- How fresher hiring in India usually works: an online assessment (coding problems and MCQs on platforms such as HackerRank or HackerEarth), DSA rounds, a CS fundamentals or project round, and HR.
- Service-company tests (aptitude, verbal and coding) vs product-company DSA rounds; read each company's pattern before you apply.
- Timed DSA: 2 problems in 60 minutes; clarify, state the brute force, optimise, code, then test edge cases while thinking aloud.
- Rapid-fire CS fundamentals: OOP, DBMS and SQL, operating systems and networks.
- LLD round: a parking lot or a library system in 30 to 40 minutes.
- HR and behavioural: tell me about yourself, why this role, strengths and weaknesses, a problem you solved, and the STAR method.
- Revision plan: redo every problem you failed, and keep one page of patterns and complexities.

**Learn first (free)**
- [Coding interview cheatsheet: Best practices before, during and after](https://www.techinterviewhandbook.org/coding-interview-cheatsheet/) (Article, Tech Interview Handbook): the whole page, about 20 minutes; follow its checklist in every mock.
- [Behavioral interviews for Software Engineers: How to prepare](https://www.techinterviewhandbook.org/behavioral-interview/) (Article, Tech Interview Handbook): the whole page, about 30 minutes; write your own STAR stories as you read.
- [Do this to Get Hired in a Placement Interview | Honesty NOT best policy for these 10 Questions.](https://www.youtube.com/watch?v=_cESW8BwGoU) (Hindi, YouTube, Apna College): the whole video, 21 minutes. It shows how to answer 10 common placement HR questions tactfully, and it also says never to fake an answer.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Timed DSA round 1: students solve Product of Array Except Self and Number of Islands in 60 minutes, then the leader reviews two solutions live | Leader |
| Tue | Rapid-fire CS fundamentals: 40 questions in 30 minutes from the week 1 to 10 question banks, answered in turns | Sub-leader 1 |
| Wed | LLD round: design a library management system in 40 minutes (classes, relationships, key methods), then review it against OOP and SOLID | Sub-leader 2 |
| Thu | HR and behavioural round: each student answers tell me about yourself and two STAR questions, and classmates give feedback | Sub-leader 2 |
| Fri | Review and interview drill: timed DSA round 2 with Coin Change and Course Schedule in 60 minutes, then this week's 8 questions and the most common mistakes | Leader |

**Hands-on task**
Leaders do at least 2 full mock interviews with TEN's AI Interviewer, and students interview each other in pairs using this roadmap's question banks (one DSA round, one CS fundamentals and project round, one HR round). Everyone keeps a mistakes log and solves every failed problem again. Done when:
- Each leader has finished 2 AI Interviewer sessions and written 3 things to improve after each one.
- Each student has done 3 peer mocks as the candidate and 3 as the interviewer, with written feedback.
- Both timed DSA rounds are done, and every failed problem is solved again and pushed.
- Every item in the Fresher interview checklist below is ticked.

**Interview questions**
1. **Can you tell me about yourself?** Keep it to 60 to 90 seconds: your name and degree, the skills you use (your language, DSA, SQL, Git), your capstone with one concrete result, your TEN internship work, and why you want this role. Leave out personal details like family background unless you are asked.
2. **Why do you want this role, and why our company?** Link what you enjoy, such as solving problems and building things people use, to what the company does, and name one specific product, technology or value from their website. Show that you want to learn and grow there, not use the job as a stepping stone.
3. **What are your strengths and weaknesses?** Give two strengths with proof, for example consistency shown by 100 problems solved over 12 weeks. Give one real, work-related weakness and what you do about it, for example "I used to wait too long before asking for help, so now I ask after 30 minutes of honest effort."
4. **Can you tell me about a problem you solved or a challenge you faced?** Use STAR (situation, task, action, result) and give numbers where you can. For example, my capstone's tests passed on my laptop but failed in CI because of a hard-coded database address, so I moved the settings to environment variables, fixed the workflow, and the build has stayed green since.
5. **Why should we hire you?** Match two or three of your strengths to the job: solid DSA in your language, a deployed project with tests and CI, and the habit of learning fast that you showed during the internship. Close by saying how you would add value to their team in your first few months.
6. **Revision: how do you check whether any two numbers in an unsorted array add up to k?** Use a hash set: for each x, check whether k minus x was already seen, then add x, which is O(n) time and O(n) space. Or sort and move two pointers in from both ends, which is O(n log n) time and O(1) extra space.
7. **Revision: what is the difference between WHERE and HAVING?** WHERE filters rows before grouping and cannot use aggregate functions. HAVING filters groups after GROUP BY and can use aggregates, for example to keep only departments with more than 2 employees.
8. **Revision: what is the difference between stack and heap memory?** The stack holds function calls and local variables, is managed automatically in last-in, first-out order, is fast and small, and very deep recursion overflows it. The heap holds objects created at run time (for example with new), is larger and slower to allocate, and is freed by the programmer or a garbage collector.

## Fresher interview checklist
- [ ] I code all DSA problems in one language and use its lists, maps, sets, heaps and sorting functions without looking them up.
- [ ] I have solved at least 100 problems, with at least 5 in each pattern: arrays and hashing, two pointers and sliding window, binary search, recursion and backtracking, linked lists, stacks and queues, trees and heaps, graphs, and DP and greedy.
- [ ] I state the brute force first and give the time and space complexity of every solution I write.
- [ ] I can solve 2 medium problems in 60 minutes while explaining my thinking aloud.
- [ ] I can explain the four OOP pillars, overloading vs overriding, abstract class vs interface, SOLID, and the Singleton and Strategy patterns.
- [ ] I can design the classes of a parking lot or a library system in 40 minutes and draw its class diagram.
- [ ] I can explain keys, normalisation up to BCNF, ACID, indexes and joins, and write the second highest salary query.
- [ ] I can explain process vs thread, deadlock, mutex vs semaphore, paging and virtual memory.
- [ ] I can explain OSI vs TCP/IP, TCP vs UDP, HTTP vs HTTPS, DNS, and what happens when I type a URL.
- [ ] I can sketch how a web app scales with a load balancer, a cache, replication and sharding, and explain the CAP theorem.
- [ ] My capstone is deployed, has tests and a green GitHub Actions run, and has a clear README with the live link.
- [ ] My GitHub shows regular commits in `dsa-practice`, with complexity comments.
- [ ] My resume is one page, a classmate has reviewed it, and I can defend every line on it.
- [ ] I have ready answers for tell me about yourself, why this role, strengths and weaknesses, and one STAR story about a problem I solved.
- [ ] I have done at least 3 mock interviews (leaders: 2 with TEN's AI Interviewer) and fixed the gaps they showed.
