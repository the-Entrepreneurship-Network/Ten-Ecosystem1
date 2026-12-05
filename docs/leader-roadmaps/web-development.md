# Web Development

A fresher web developer in India usually joins as a frontend, full-stack or MERN developer, often with a title like Associate Software Engineer. At work you turn designs into responsive pages, build React components, connect them to REST APIs, write small Node.js and database features, fix bugs, and use Git and code reviews every day. This roadmap goes from how the web works through HTML, CSS, JavaScript, React, Node.js, Express, MongoDB, SQL basics, authentication, security and free deployment. It ends with a deployed capstone project, a resume and mock interviews.

**By the end of week 12 you and your students can:**
- Build responsive, accessible pages with semantic HTML, Flexbox, Grid and media queries.
- Write modern JavaScript and explain closures, `this`, promises and the event loop with small examples.
- Build React apps with Vite, hooks, React Router, forms and API calls.
- Build a secure REST API with Node.js, Express, MongoDB and JWT login, and write basic SQL queries with joins.
- Deploy a full-stack MERN project for free and present it with a clear README, a tidy GitHub profile and a one-page resume.
- Face fresher technical, machine-coding and HR rounds with clear, calm answers.

## Before week 1
- Use a laptop or desktop with Windows, macOS or Linux; a phone is not enough for this roadmap.
- Install VS Code, Git, Google Chrome and Node.js (the LTS version from nodejs.org, which is Node.js 26 in late 2026), then check them with `node -v`, `npm -v` and `git --version`.
- In VS Code, add the Prettier, ESLint and REST Client extensions; install Postman on its free plan too if you prefer it for testing APIs.
- Make free accounts on GitHub (with a professional username), Vercel or Netlify, Render and MongoDB Atlas (the free cluster); nothing in this roadmap needs a paid plan.
- Set your Git identity once with `git config --global user.name "Your Name"` and `git config --global user.email "you@example.com"`, using the same email as your GitHub account.

## Week 1: How the web works, HTML and Git

**Goal:** Understand how a browser talks to a server, write clean semantic HTML, and put your work on GitHub.

**Topics**
- Client and server, IP addresses, DNS, HTTP requests and responses, status codes (200, 301, 404, 500) and HTTPS
- How a browser loads a page: HTML first, then CSS, JavaScript and images; the DevTools Network tab
- Page structure: `<!DOCTYPE html>`, `<html lang="en">`, `<head>`, `<meta charset="utf-8">`, the viewport meta tag, `<title>` and `<body>`
- Semantic tags: `<header>`, `<nav>`, `<main>`, `<section>`, `<article>` and `<footer>`; headings in order
- Links, images with `alt` text, lists, and tables with `<table>`, `<thead>`, `<tr>`, `<th>` and `<td>`
- Forms: `<form>`, `<label>`, input types, `required`, `<select>`, `<textarea>` and `<button>`
- Accessibility basics: labels, alt text, one `<h1>` per page, and using the page with only a keyboard
- VS Code, Git (`init`, `add`, `commit`, `status`, `log`, `branch`, `merge`, `push`), GitHub and GitHub Pages

**Learn first (free)**
- [How the web works](https://developer.mozilla.org/en-US/docs/Learn_web_development/Getting_started/Web_standards/How_the_web_works) (Docs, MDN): read the whole article, about 20 minutes.
- [Structuring content with HTML](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content) (Docs, MDN): read Basic HTML syntax, What's in the head?, Headings and paragraphs, Lists, Structuring documents, Creating links, HTML images, HTML table basics and Forms and buttons in HTML, about 2.5 hours.
- [HTML Tutorial for Beginners](https://www.youtube.com/watch?v=HcOc7P5BMi4) (Hindi, YouTube, Apna College): the full one-shot video, about 2 hours; watch it instead of the MDN reading if you prefer Hindi.
- [Git and GitHub for Beginners - Crash Course](https://www.youtube.com/watch?v=RGOj5yH7evk) (YouTube, freeCodeCamp): watch 0:00 to 56:30, from what Git is up to branching, about 1 hour.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | How the web works: open the DevTools Network tab on a real site and read one request, its response, status code and headers live | Leader |
| Tue | Semantic HTML: build a profile page skeleton with `<header>`, `<nav>`, `<main>` and `<footer>` live | Sub-leader 1 |
| Wed | Forms, tables and accessibility: build a contact form with labels and a skills table, then fill it in using only the keyboard | Sub-leader 2 |
| Thu | Git and GitHub: create a repo, commit, push, make a branch, fix a merge conflict and publish on GitHub Pages live | Sub-leader 1 |
| Fri | Review and interview drill: what happens when you open a URL, HTTP vs HTTPS, semantic HTML, block vs inline, Git vs GitHub, merge conflicts | Leader |

**Hands-on task**
Build a personal portfolio site in plain HTML with three pages: Home, Projects and Contact, where Contact has a form and a skills table. Push it to a public GitHub repository and publish it with GitHub Pages; you will style it in week 2. Done when:
- The GitHub Pages link opens all three pages and the links between them work.
- Every page uses `<header>`, `<nav>`, `<main>` and `<footer>`, has exactly one `<h1>`, and every image has `alt` text.
- Every form field has a `<label>`, and the repository has at least five commits with clear messages.

**Interview questions**
1. **What happens when you type a URL in the browser and press Enter?** The browser asks DNS for the server's IP address, opens a connection (with a TLS handshake for HTTPS) and sends an HTTP request. The server replies with HTML, and the browser parses it, downloads the CSS, JavaScript and images it needs, and renders the page.
2. **What is the difference between HTTP and HTTPS?** HTTPS is HTTP sent over an encrypted TLS connection. It stops others from reading or changing data on the way, and it uses a certificate to prove the site is who it claims to be.
3. **What is semantic HTML, and why does it matter?** Semantic HTML uses tags that describe meaning, like `<header>`, `<nav>`, `<main>`, `<article>` and `<footer>`, instead of a `<div>` for everything. It helps screen readers, search engines and other developers understand the page.
4. **What is the difference between block and inline elements?** Block elements like `<div>`, `<p>` and `<h1>` start on a new line and take the full width. Inline elements like `<span>`, `<a>` and `<strong>` stay inside the line and are only as wide as their content.
5. **Why should every `<img>` have an `alt` attribute?** Screen readers read the alt text aloud, and browsers show it if the image fails to load. For a purely decorative image, use an empty `alt=""` so screen readers skip it.
6. **What is the difference between Git and GitHub?** Git is a version control tool on your computer that records changes as commits. GitHub is a website that hosts Git repositories online, so teams can share code, review pull requests and track issues.
7. **What is the difference between `git fetch` and `git pull`?** `git fetch` downloads new commits from the remote but does not change your files. `git pull` is a fetch followed by a merge (or a rebase), so it also updates your current branch.
8. **How would you fix a merge conflict?** Open the file, read both versions between the conflict markers, keep the right code and delete the markers. Then `git add` the file, commit to finish the merge, and run the app to check that it still works.

## Week 2: CSS and responsive design

**Goal:** Style pages with modern CSS and make them look right on phones, tablets and laptops.

**Topics**
- Adding CSS, and selectors: element, class, id, attribute, descendant, and pseudo-classes like `:hover` and `:focus`
- The cascade, specificity and inheritance
- The box model: content, padding, border and margin; `box-sizing: border-box`
- Units (`px`, `%`, `em`, `rem`, `vw`, `vh`), colors and fonts
- `display` (block, inline, inline-block, none), `position` (relative, absolute, fixed, sticky) and `z-index`
- Flexbox: `justify-content`, `align-items`, `flex-wrap`, `gap` and `flex: 1`
- Grid: `grid-template-columns`, `fr`, `repeat()`, `minmax()` and `gap`
- Responsive design: the viewport meta tag, mobile-first CSS, media queries and responsive images
- CSS variables (custom properties) and Chrome DevTools device mode

**Learn first (free)**
- [Learn CSS](https://web.dev/learn/css) (Course, web.dev): read the modules Box Model, Selectors, The cascade, Specificity and Sizing Units, about 1.5 hours.
- [CSS layout](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout) (Docs, MDN): read Positioning, Flexbox, CSS grid layout, Responsive design and Media query fundamentals, about 2 hours.
- [Learn Flexbox in 15 Minutes](https://www.youtube.com/watch?v=fYq5PXgSsbE) (YouTube, Web Dev Simplified): the whole video, 15 minutes.
- [CSS Tutorial for Beginners](https://www.youtube.com/watch?v=Edsxf_NBFrw) (Hindi, YouTube, CodeWithHarry): watch Chapter 1 (23:48 to 57:12), Chapter 3 Box Model (2:00:39 to 2:36:09), Chapter 5 Size, Position and Lists (3:45:26 to 4:27:15), Chapter 6 Flexbox (4:35:59 to 4:59:37) and Chapter 7 Grid and Media Queries (5:06:56 to 5:30:07), about 2 hours 40 minutes; a Hindi option for the readings above.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Selectors, cascade and specificity: write three rules that fight over one button and let the class predict the winner live | Leader |
| Tue | Box model and units: inspect a card in DevTools, then fix its size with `box-sizing: border-box` and `rem` | Sub-leader 1 |
| Wed | Flexbox: build a responsive navbar with the logo on the left and links on the right live | Sub-leader 2 |
| Thu | Grid and media queries: build a mobile-first grid of project cards that goes from 1 to 2 to 3 columns | Sub-leader 2 |
| Fri | Review and interview drill: box model, specificity, Flexbox vs Grid, position values, units, centering a div | Leader |

**Hands-on task**
Style your week 1 portfolio with your own CSS file, mobile-first: a Flexbox navbar, a Grid of project cards, a styled contact form and CSS variables for colors. Do not use a CSS framework this week. Done when:
- At 360px width there is no sideways scrolling, and the layout changes at a tablet breakpoint and a laptop breakpoint.
- The navbar uses Flexbox, the project cards use Grid, and all colors come from CSS variables.
- Links and buttons show a visible style on `:hover` and `:focus`, and the updated site is live on GitHub Pages.

**Interview questions**
1. **What is the CSS box model?** Every element is a box made of content, padding, border and margin, from the inside out. By default `width` sets only the content, but with `box-sizing: border-box` it also includes padding and border, which makes sizes easier to control.
2. **How does CSS specificity decide which rule wins?** Inline styles beat ID selectors, IDs beat classes, attributes and pseudo-classes, and those beat element selectors. If two rules have the same specificity, the one written later wins, and `!important` overrides normal rules, so use it rarely.
3. **What is the difference between Flexbox and Grid?** Flexbox lays out items in one direction, a row or a column, which suits navbars and lining up items. Grid controls rows and columns together, which suits page layouts and card grids.
4. **What is the difference between `position: relative`, `absolute`, `fixed` and `sticky`?** Relative shifts an element from its normal place and becomes the reference point for absolute children. Absolute is placed against the nearest positioned ancestor, fixed is placed against the viewport and stays put on scroll, and sticky acts normal until a scroll point and then sticks.
5. **What is the difference between `px`, `em`, `rem` and `%`?** `px` is a fixed size. `em` is relative to the element's font size, `rem` is relative to the root `<html>` font size, and `%` is relative to the parent, so `rem` is a safe choice for consistent fonts and spacing.
6. **What is the difference between `display: none` and `visibility: hidden`?** `display: none` removes the element from the layout, so it takes no space. `visibility: hidden` hides the element but keeps its space on the page.
7. **How would you center a div horizontally and vertically?** On the parent, use `display: flex; justify-content: center; align-items: center;`. With Grid, `display: grid; place-items: center;` does the same in one line.
8. **What does mobile-first design mean?** You write the base CSS for small screens first, then add `min-width` media queries to change the layout for bigger screens. Most Indian users browse on phones, so this keeps the main experience simple and fast.

## Week 3: JavaScript fundamentals

**Goal:** Write correct modern JavaScript and solve small problems with arrays, objects and functions.

**Topics**
- Running JavaScript in the browser console and with Node.js; `console.log` and the DevTools debugger
- `let`, `const` and `var`; primitive types and objects; `typeof`
- Operators, `==` vs `===`, truthy and falsy values, and type conversion
- Conditionals, `switch`, and loops: `for`, `while`, `for...of` and `for...in`
- Functions: declarations, expressions, arrow functions, default parameters and return values
- Arrays and their methods: `push`, `pop`, `slice`, `splice`, `includes`, `find`, `sort`, `map`, `filter`, `reduce`, `some` and `every`
- Objects and methods, destructuring, spread and rest, template literals, optional chaining `?.` and `??`
- Strings and string methods; `Set` and `Map` basics; ES modules with `import` and `export`

**Learn first (free)**
- [JavaScript Fundamentals](https://javascript.info/first-steps) (Tutorial, javascript.info): read chapters 1 to 18 of this section and try the small tasks at the end of each, about 3 hours.
- [Array methods](https://javascript.info/array-methods) (Tutorial, javascript.info): read the whole chapter and do its tasks, about 1 hour.
- [Learn JavaScript - Full Course for Beginners](https://www.youtube.com/watch?v=PkZNo7MFNFg) (YouTube, freeCodeCamp): the whole course, about 3.5 hours, if you learn better from video than from reading; the ES6 lessons are in the second half.
- [Chai aur Javascript](https://www.youtube.com/playlist?list=PLu71SKxNbfoBuX3f4EOACle2y-tRC5Q37) (Hindi, YouTube playlist, Chai aur Code): videos 4 to 9, 14 to 20 and 26 to 30 (variables and types, arrays, objects, functions, control flow, loops, and map, filter and reduce), about 6 hours; a Hindi option for the video above.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Variables, types and operators: predict the output of `==`, `===` and `typeof` examples in the console live | Leader |
| Tue | Conditionals, loops and functions: write FizzBuzz and a grade calculator live | Sub-leader 1 |
| Wed | Arrays and objects: build a student marks list, then search, sort and update it live | Sub-leader 2 |
| Thu | `map`, `filter`, `reduce` and ES6 features: turn an orders array into a total bill using destructuring and spread | Sub-leader 1 |
| Fri | Review and interview drill: `var` vs `let` vs `const`, `==` vs `===`, value vs reference, solve the palindrome problem together | Leader |

**Hands-on task**
Create a `js-practice` repository with 15 small functions in one file, such as reverse a string, palindrome check, largest number, count vowels, remove duplicates, character frequency, group students by grade and total price with `reduce`. Run it with Node.js and test each function with `console.assert`. Done when:
- Running `node practice.js` passes at least two `console.assert` checks for every function.
- At least five functions use `map`, `filter` or `reduce` instead of a manual loop.
- The README lists each problem with one line about your approach.

**Interview questions**
1. **What is the difference between `var`, `let` and `const`?** `var` is function-scoped and can be declared again, while `let` and `const` are block-scoped. `const` cannot be reassigned, but the contents of a `const` object or array can still change.
2. **What is the difference between `==` and `===`?** `==` converts types before comparing, so `"5" == 5` is true. `===` compares value and type without conversion, so `"5" === 5` is false; use `===` by default.
3. **What is the difference between `null` and `undefined`?** `undefined` means a variable exists but has no value yet. `null` is a value you assign on purpose to mean "no value", and `typeof null` returns "object", which is an old quirk of the language.
4. **What is the difference between primitive and reference types?** Primitives (string, number, bigint, boolean, undefined, null and symbol) are copied by value. Objects, arrays and functions are copied by reference, so two variables can point to the same object and a change through one shows in both.
5. **What is the difference between `map`, `filter` and `reduce`?** `map` returns a new array with every item transformed, and `filter` returns a new array with only the items that pass a test. `reduce` combines all items into one value, like a total, and none of the three change the original array.
6. **How is an arrow function different from a normal function?** An arrow function has shorter syntax and no `this` or `arguments` of its own; it uses the `this` of the code around it. It also cannot be used with `new`, and because it is stored in a variable, you cannot call it before the line that defines it.
7. **How would you remove duplicates from an array?** Put the items in a `Set`, which keeps only unique values, and spread it back into an array with `[...new Set(arr)]`. Without a Set, use `filter` and keep an item only when `arr.indexOf(item)` equals its own index.
8. **Write a function that checks whether a string is a palindrome. How would you do it?** Lowercase the string and remove spaces, then compare it with its reverse made with `split("")`, `reverse()` and `join("")`. A two-pointer loop from both ends also works and stops early at the first mismatch.

## Week 4: JavaScript in the browser

**Goal:** Make pages interactive with the DOM and events, and understand scope, hoisting, closures and `this`.

**Topics**
- The DOM tree; selecting elements with `querySelector` and `querySelectorAll`
- Changing the page: `textContent` vs `innerHTML`, `classList`, attributes, `createElement`, `append` and `remove`
- Events: `addEventListener`, the event object and `preventDefault`
- Bubbling, capturing, `stopPropagation` and event delegation
- Forms: reading values, the `submit` event, simple validation and error messages
- `localStorage` and `sessionStorage` with `JSON.stringify` and `JSON.parse`
- Scope (global, function and block), hoisting and the temporal dead zone
- Closures and their uses, like private counters and function factories
- `this` in methods, plain functions and arrow functions; `call`, `apply` and `bind`

**Learn first (free)**
- [Browser: Document, Events, Interfaces](https://javascript.info/ui) (Tutorial, javascript.info): read section 1 Document (chapters 1 to 8), section 2 Introduction to Events (chapters 1 to 4) and section 4 Forms, controls (chapters 1 and 4), then the LocalStorage, sessionStorage chapter in Part 3, about 3.5 hours.
- [Variable scope, closure](https://javascript.info/closure) (Tutorial, javascript.info): read this chapter, then the chapters The old "var" and Object methods, "this" on the same site, about 1.5 hours.
- [Learn JavaScript Event Listeners In 18 Minutes](https://www.youtube.com/watch?v=XF1_MlZ5l6M) (YouTube, Web Dev Simplified): the whole video, 18 minutes; it shows bubbling, capturing and `stopPropagation` clearly.
- [Chai aur Javascript](https://www.youtube.com/playlist?list=PLu71SKxNbfoBuX3f4EOACle2y-tRC5Q37) (Hindi, YouTube playlist, Chai aur Code): videos 21 to 25, 31 to 34, 36 and 49 (scope, hoisting, `this`, the call stack, DOM, events and closures), about 4 hours; a Hindi option for the readings.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | DOM basics: select, change and create elements to build a like counter and a growing list live | Leader |
| Tue | Events and forms: build a signup form with live validation messages and `preventDefault` | Sub-leader 1 |
| Wed | Bubbling and delegation: one click listener on a `<ul>` that handles delete buttons, even for items added later | Sub-leader 2 |
| Thu | Scope, hoisting, closures and `this`: predict-the-output puzzles in the console, then build a closure counter | Sub-leader 2 |
| Fri | Review and interview drill: event delegation, storage options, hoisting, closures, `this`, write a counter with a closure | Leader |

**Hands-on task**
Build a to-do app in plain JavaScript: add, edit, delete and mark tasks done, with filters for All, Active and Done. Save the tasks in `localStorage` and publish the app on GitHub Pages. Done when:
- Tasks and their done state are still there after a page reload.
- One listener on the list handles clicks for all tasks, including new ones (event delegation).
- Adding an empty task shows an error message instead of an empty item, and the live link works.

**Interview questions**
1. **What is the DOM?** The DOM is a tree of objects that the browser builds from the HTML. JavaScript reads and changes the page through it, for example with `document.querySelector` and `element.textContent`.
2. **What are event bubbling and capturing?** An event first travels down from the document to the clicked element (capturing), then bubbles back up through every parent (bubbling). Listeners run in the bubbling phase by default, and `event.stopPropagation()` stops the event from going further.
3. **What is event delegation, and why use it?** You add one listener to a parent and check `event.target` to see which child was clicked. It needs fewer listeners and also works for children added later, like new to-do items.
4. **What is the difference between `localStorage`, `sessionStorage` and cookies?** `localStorage` keeps data until it is cleared, `sessionStorage` is cleared when the tab closes, and both store only strings that are never sent to the server. Cookies are small, can expire, and are sent with every request to their server, which is why they are used for login sessions.
5. **What is hoisting?** Before running code, JavaScript sets up declarations at the top of their scope. `var` variables start as `undefined`, function declarations can be called before their line, and `let` and `const` cannot be used before their line (the temporal dead zone).
6. **What is a closure?** A closure is a function that remembers the variables of the scope where it was created, even after that outer function has returned. It is used for private data, function factories, and helpers like debounce.
7. **How is the value of `this` decided in JavaScript?** It depends on how the function is called: in `obj.method()` it is `obj`, in a plain call it is `undefined` in strict mode, and with `new` it is the new object. Arrow functions take `this` from the surrounding code, and `call`, `apply` and `bind` set it by hand.
8. **Write a counter function that returns 1, then 2, then 3 on each call. How would you do it?** Use a closure: `createCounter` keeps `let count = 0` and returns a function that increases `count` and returns it. Each counter made by `createCounter()` keeps its own private count that no outside code can change.

## Week 5: Asynchronous JavaScript and APIs

**Goal:** Fetch real data from APIs with promises and async/await, and handle loading and errors well.

**Topics**
- Synchronous vs asynchronous code; the call stack, Web APIs, the task queue, the microtask queue and the event loop
- Callbacks and callback hell; `setTimeout` and `setInterval`
- Promises: states, `then`, `catch`, `finally` and chaining
- `Promise.all`, `Promise.allSettled`, `Promise.race` and `Promise.any`
- `async` and `await` with `try`, `catch` and `finally`
- `fetch`: GET and POST requests, headers, `response.ok`, `response.json()` and `AbortController`
- JSON, REST APIs, HTTP methods and status codes from the client side
- Debounce and throttle for search boxes and scroll events

**Learn first (free)**
- [Promises, async/await](https://javascript.info/async) (Tutorial, javascript.info): read chapters 1 to 5, 7 and 8, then the Fetch chapter in Part 3 of the same site, about 3 hours.
- [What the heck is the event loop anyway?](https://www.youtube.com/watch?v=8aGhZQkoFbQ) (YouTube, JSConf): the whole talk, 27 minutes.
- [Learn Debounce And Throttle In 16 Minutes](https://www.youtube.com/watch?v=cjIswDCKgu0) (YouTube, Web Dev Simplified): the whole video, 16 minutes.
- [Chai aur Javascript](https://www.youtube.com/playlist?list=PLu71SKxNbfoBuX3f4EOACle2y-tRC5Q37) (Hindi, YouTube playlist, Chai aur Code): videos 37 to 41 (async basics, two async projects, API requests, promises and fetch), about 2 hours 40 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | The event loop: run `setTimeout`, a promise and plain logs together and predict the print order live | Leader |
| Tue | Promises and async/await: rewrite a nested-callback timer flow with promises, then with async/await | Sub-leader 1 |
| Wed | fetch and REST APIs: load a GitHub user from the public GitHub API with loading and error states live | Sub-leader 2 |
| Thu | Debounce and throttle: build a search box that calls the API only after typing stops, and log scroll events with throttle | Sub-leader 1 |
| Fri | Review and interview drill: event loop order puzzles, promise methods, fetch errors, write debounce from scratch | Leader |

**Hands-on task**
Build a GitHub profile finder: type a username and see the avatar, name, follower count and latest repositories from the public GitHub REST API. Use async/await, a debounced search box, and clear loading and error states; GitHub allows 60 requests an hour without a token, so debounce matters. Done when:
- Typing sends only one request after you stop typing for about 500 ms.
- A loading message shows while waiting, and an unknown username shows "User not found" instead of breaking the page.
- The app is live on GitHub Pages, and the README explains how you handled errors.

**Interview questions**
1. **JavaScript runs on one thread, so how does it handle slow work like timers and network calls?** The browser or Node.js does the waiting outside the JavaScript thread and puts the callback in a queue when it is ready. The event loop moves a queued callback onto the call stack only when the stack is empty, so the page stays responsive.
2. **What is the difference between microtasks and macrotasks?** Promise callbacks and the code after `await` are microtasks, while `setTimeout`, `setInterval` and DOM events are macrotasks. After each task, the event loop runs every waiting microtask first, so a resolved promise runs before a `setTimeout` of 0 ms.
3. **What is a Promise, and what states can it be in?** A Promise is an object for a result that will be ready later. It starts as pending and then becomes fulfilled with a value or rejected with an error, and it never changes after that.
4. **What is the difference between `Promise.all`, `Promise.allSettled` and `Promise.race`?** `Promise.all` waits for all promises and rejects as soon as one fails. `Promise.allSettled` waits for all and reports each result or error, and `Promise.race` settles with whichever promise settles first.
5. **What is the difference between async/await and `.then()`?** They do the same work, because async/await is cleaner syntax built on promises. With `await` the code reads from top to bottom, and you handle errors with `try` and `catch` instead of `.catch()`.
6. **Does `fetch` reject when the server returns 404 or 500?** No, `fetch` rejects only when the request itself fails, such as a network error or an abort. You must check `response.ok` or `response.status` and throw an error yourself.
7. **What is the difference between debounce and throttle?** Debounce waits until the calls stop for a set time and then runs once, like searching after the user stops typing. Throttle runs at most once in each time window, like handling a scroll event every 200 ms.
8. **How would you write a debounce function?** Write a function that takes `fn` and `delay` and returns a new function that keeps a timer id in a closure. Each call clears the old timer with `clearTimeout` and starts a new `setTimeout`, so `fn` runs only after the calls stop for `delay` milliseconds.

## Week 6: React basics

**Goal:** Build user interfaces from React components with props and state, using Vite.

**Topics**
- Why React and what a single-page app is; creating a project with `npm create vite@latest` and the React template
- Project structure: `main.jsx`, `App.jsx`, `npm run dev` and `npm run build`
- Components and JSX rules: one parent element, `className`, and `{}` for JavaScript
- Props, `children` and composing components
- `useState`, event handlers like `onClick` and `onChange`, and updater functions
- Rendering lists with `map` and stable keys; conditional rendering
- Lifting state up and passing callback functions to children
- Thinking in React: breaking a design into components; React Developer Tools

**Learn first (free)**
- [Quick Start](https://react.dev/learn) (Docs, react.dev): read Quick Start, then the chapters Describing the UI and Adding Interactivity, and the page Sharing State Between Components, about 3 hours.
- [Introduction to React](https://fullstackopen.com/en/part1/introduction_to_react) (Course, Full Stack Open): read this section and sections b to d of Part 1, about 3 hours; it sets up React with Vite and has good exercises, so use it instead of react.dev if you like a course format.
- [React Crash Course](https://www.youtube.com/watch?v=LDB4uaJ87e0) (YouTube, Traversy Media): watch 0:00 to 1:18:00 (Vite setup, JSX, components, props, lists, `useState` and events), about 1 hour 20 minutes; Tailwind's install steps have changed since this video, so at 26:48 follow the current Tailwind guide for Vite or skip the styling.
- [Chai aur react](https://www.youtube.com/playlist?list=PLu71SKxNbfoDqgPchmvIsL4hTnJIrtige) (Hindi, YouTube playlist, Chai aur Code): videos 2 to 9 (project setup, JSX, hooks, virtual DOM, props and a first project), about 3 hours 45 minutes; create your own projects with Vite.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | React with Vite: create a project with `npm create vite@latest`, walk through the files and build a `Header` component live | Leader |
| Tue | Components and props: build a reusable `ProductCard` and render three cards with different props | Sub-leader 1 |
| Wed | State and events: build a counter and a show-password toggle with `useState` | Sub-leader 2 |
| Thu | Lists, keys and lifting state: build a shopping list where a child form adds items to the parent's list | Sub-leader 2 |
| Fri | Review and interview drill: props vs state, virtual DOM, keys, batched state updates, conditional rendering | Leader |

**Hands-on task**
Rebuild your week 4 to-do app in React with Vite, split into `App`, `TodoForm`, `TodoList` and `TodoItem` components. Keep the list state in `App` and pass data and functions down as props. Done when:
- There is no `document.querySelector` or other direct DOM change anywhere in the code.
- Every list item uses a stable id as its key, not the array index.
- The All, Active and Done filters work, and the README explains how to run the project.

**Interview questions**
1. **What is React, and why do companies use it?** React is a JavaScript library for building user interfaces from reusable components. It updates the screen efficiently when data changes, and it has a large ecosystem and many job openings.
2. **What is JSX?** JSX is a syntax that lets you write HTML-like markup inside JavaScript. A build tool such as Vite compiles it into plain JavaScript function calls that create React elements.
3. **What is the difference between props and state?** Props are inputs that a parent passes to a child, and the child must not change them. State is data a component owns and updates with its setter, and changing state re-renders the component.
4. **What is the virtual DOM?** It is a lightweight copy of the UI that React keeps in memory. When state changes, React builds a new tree, compares it with the previous one (reconciliation) and updates only the parts of the real DOM that changed.
5. **Why do list items need a `key`, and why is the index a bad key?** Keys let React match items between renders so it updates the right ones. If items are added, removed or reordered, index keys point to the wrong items and can mix up their state, so use a stable unique id.
6. **Why does calling `setCount(count + 1)` twice in one click add only 1?** Both calls read the same `count` from the current render, and React batches the updates into one re-render. Use the updater form `setCount(c => c + 1)` when the new state depends on the old one.
7. **What does lifting state up mean?** When two components need the same data, you move the state to their closest common parent. The parent passes the value, and a function to change it, down as props.
8. **How would you show a list only when it has items, and a message when it is empty?** Use conditional rendering, for example `items.length > 0 ? <List items={items} /> : <p>No items yet</p>`. Avoid `items.length && <List />`, because it renders a stray 0 when the list is empty.

## Week 7: React in depth

**Goal:** Build a multi-page React app that manages data with hooks, shares state with Context and is deployed for free.

**Topics**
- `useEffect`: the dependency array, cleanup, fetching data, and avoiding effects you do not need
- `useRef` for DOM access and for values that should not cause a re-render
- `useContext` and the Context API for the theme or the logged-in user; prop drilling
- Custom hooks such as `useFetch` and `useLocalStorage`
- React Router v7: `BrowserRouter`, `Routes`, `Route`, `Link`, `NavLink`, `useParams`, `useNavigate`, nested routes and a 404 page
- Forms: controlled inputs, validation and submitting data
- Performance basics: `React.memo`, `useMemo` and `useCallback`, and when not to use them
- Environment variables in Vite (`import.meta.env`), `npm run build`, and deploying to Vercel or Netlify with a rewrite rule for client-side routes

**Learn first (free)**
- [Escape Hatches](https://react.dev/learn/escape-hatches) (Docs, react.dev): read Referencing Values with Refs, Synchronizing with Effects, You Might Not Need an Effect and Reusing Logic with Custom Hooks, plus Passing Data Deeply with Context from the Managing State chapter, about 3 hours.
- [Routing](https://reactrouter.com/start/declarative/routing) (Docs, React Router): read this page and the Navigating and URL Values pages in the same Declarative section, about 45 minutes.
- [React Crash Course](https://www.youtube.com/watch?v=LDB4uaJ87e0) (YouTube, Traversy Media): watch 1:18:00 to the end (React Router, `useEffect` data fetching, forms, adding, editing and deleting through an API, and the production build), about 1 hour 50 minutes; with React Router v7 you can import from `react-router` instead of `react-router-dom`.
- [Chai aur react](https://www.youtube.com/playlist?list=PLu71SKxNbfoDqgPchmvIsL4hTnJIrtige) (Hindi, YouTube playlist, Chai aur Code): videos 10 to 13 and 28 (`useEffect`, `useRef`, custom hooks, React Router, the Context API and deployment), about 4.5 hours.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | `useEffect` and data fetching: load posts from a public API with loading, error and cleanup live | Leader |
| Tue | React Router: build Home, Posts, a post details page at `/posts/:id` and a 404 page with `NavLink` live | Sub-leader 1 |
| Wed | Context and custom hooks: add a theme toggle with Context, then pull the fetching code into a `useFetch` hook | Sub-leader 2 |
| Thu | Forms and deployment: build a controlled form with validation, deploy on Vercel or Netlify and fix the 404 on refresh with a rewrite rule | Sub-leader 1 |
| Fri | Review and interview drill: effect dependencies and cleanup, refs vs state, Context, memo hooks, `Link` vs `<a>`, fetching with loading states | Leader |

**Hands-on task**
Start your capstone frontend: a job-application tracker (or your own idea of the same size) with React Router pages for the list, a details page at `/applications/:id`, an add and edit form, and a 404 page. Keep all data logic in one custom hook, `useApplications`, that saves to `localStorage` for now; in week 10 only this hook will change to call your API. Done when:
- All routes work on the deployed Vercel or Netlify link, including a browser refresh on a details page.
- The form is controlled, blocks an empty company or role, and editing an application updates the list.
- Components get data only through `useApplications`, and a theme toggle works through Context.

**Interview questions**
1. **What does `useEffect` do, and when does it run?** It runs code after render to sync with things outside React, like fetching data, timers or event listeners. With `[]` it runs after the first render, with `[a, b]` after renders where `a` or `b` changed, and with no array after every render. Return a cleanup function to undo the work, and React runs it before the effect runs again and when the component unmounts.
2. **What is the difference between `useRef` and `useState`?** Both keep a value between renders, but changing `ref.current` does not re-render the component. Refs are used for DOM elements, like focusing an input, and for values such as timer ids.
3. **What problem does the Context API solve?** It passes data like the logged-in user or the theme to deeply nested components without passing props through every level (prop drilling). Every component that reads a context re-renders when its value changes, so it is not a good fit for fast-changing data.
4. **What is a custom hook?** A custom hook is a function whose name starts with `use` and that calls other hooks to reuse logic, like `useFetch(url)` returning `data`, `loading` and `error`. Each component that calls it gets its own separate state.
5. **What is the difference between controlled and uncontrolled inputs?** A controlled input gets its value from React state and changes it through `onChange`. An uncontrolled input keeps its own value in the DOM, and you read it with a ref or from the form when you need it.
6. **Why use `Link` from React Router instead of an `<a>` tag?** `Link` changes the URL with the browser's History API and renders the new route without reloading the page, so the app stays fast and keeps its state. A plain `<a>` tag makes the browser download and start the whole app again.
7. **What do `React.memo`, `useMemo` and `useCallback` do?** `React.memo` skips re-rendering a component when its props have not changed. `useMemo` caches a calculated value and `useCallback` caches a function between renders; use them only when you have measured a real slowdown.
8. **How would you fetch data in a component and show loading and error states?** Keep `data`, `loading` and `error` in state and fetch inside `useEffect`, with the URL as a dependency. Set loading before the request, save the data or the error after it, and in the cleanup ignore or abort the old request if the URL changes.

## Week 8: Node.js and Express

**Goal:** Build a clean REST API with Node.js and Express and test it with an API client.

**Topics**
- What Node.js is: the V8 engine, the event loop and non-blocking I/O; running files with `node` and `node --watch`
- npm and `package.json`: scripts, dependencies vs devDependencies, `package-lock.json` and version ranges
- Modules: CommonJS `require` vs ES modules `import`; built-in modules like `fs`, `path` and `http`
- Express 5 routing: `app.get`, `app.post`, `app.put`, `app.patch`, `app.delete` and `express.Router`
- The request and response: `req.params`, `req.query`, `req.body`, `res.status()` and `res.json()`
- Middleware: `express.json()`, a request logger, a 404 handler and an error handler
- REST API design: resource URLs, HTTP methods, status codes, JSON responses and input validation
- Environment variables in a `.env` file (`node --env-file=.env` or the dotenv package) kept out of Git with `.gitignore`
- Testing APIs with the REST Client extension or Postman; a routes and controllers folder structure

**Learn first (free)**
- [Node.js and Express](https://fullstackopen.com/en/part3/node_js_and_express) (Course, Full Stack Open): read the whole section, about 3 hours.
- [Writing middleware for use in Express apps](https://expressjs.com/en/guide/writing-middleware.html) (Docs, Express): read this guide, then the Routing and Error handling guides in the same Guide menu, about 1 hour.
- [Express Crash Course](https://www.youtube.com/watch?v=CnH3kAXSrmU) (YouTube, Traversy Media): watch 0:00 to 1:20:45 (setup, JSON, Postman, `.env`, params, query strings, status codes, route files, CRUD, middleware, error handling and controllers), about 1 hour 20 minutes; skip the EJS part at the end.
- [Chai aur Javascript Backend](https://www.youtube.com/playlist?list=PLu71SKxNbfoBGh_8p_NS-ZAh6v7HhYqHW) (Hindi, YouTube playlist, Chai aur Code): videos 1, 3, 12 and 15 (the backend roadmap, connecting frontend and backend, the HTTP crash course and Postman), about 2 hours 20 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Node.js and npm: run a script, read a file with `fs`, start a project with `npm init` and explain `package.json` live | Leader |
| Tue | Express routing: build GET and POST routes for `/api/notes` and test them with the REST Client or Postman live | Sub-leader 1 |
| Wed | Middleware: write a request logger, use `express.json()`, then add a 404 handler and an error handler | Sub-leader 2 |
| Thu | REST design and status codes: add PUT, PATCH and DELETE with validation and the right codes, then split the code into routes and controllers | Sub-leader 2 |
| Fri | Review and interview drill: Node.js and the event loop, middleware, REST, PUT vs PATCH, status codes, params vs query vs body | Leader |

**Hands-on task**
Build the capstone API with Express: full CRUD for `/api/applications`, stored in an in-memory array this week. Add a request logger, input validation, a 404 handler and one error handler, and keep settings like `PORT` in `.env`. Done when:
- Creating returns 201, a missing required field returns 400 with a message, and an unknown id returns 404.
- Every route is tested in a committed REST Client `.http` file or a Postman collection.
- `.env` is listed in `.gitignore`, a `.env.example` file is committed, and the README has a table of endpoints.

**Interview questions**
1. **What is Node.js, and is it single-threaded?** Node.js is a runtime that runs JavaScript outside the browser on Chrome's V8 engine. Your JavaScript runs on one main thread, but slow I/O like files and network calls is handled in the background and reported back through the event loop, so one process can serve many requests.
2. **What is middleware in Express?** Middleware is a function with `(req, res, next)` that runs between the request and the response. It can read or change `req` and `res`, end the response, or call `next()` to pass control on, and it is used for logging, parsing JSON and checking auth.
3. **What is a REST API?** It is an API designed around resources with URLs like `/api/users/42`, where the HTTP method says the action: GET reads, POST creates, PUT or PATCH updates and DELETE removes. Each request is stateless, which means it carries everything the server needs.
4. **What is the difference between PUT and PATCH?** PUT replaces the whole resource with the data you send. PATCH changes only the fields you send.
5. **Which status codes should an API return in common cases?** Use 200 for a successful read, 201 after creating, 204 when there is no body, 400 for bad input, 401 when not logged in, 403 when logged in but not allowed, 404 when not found and 500 for an unexpected server error.
6. **What is the difference between `req.params`, `req.query` and `req.body`?** `req.params` holds values from the path, like `:id` in `/users/:id`, and `req.query` holds values after the `?`, like `?page=2`. `req.body` holds data sent with POST, PUT or PATCH, and it needs `express.json()` to read JSON.
7. **Why keep settings like the database URL in environment variables?** Settings differ between your laptop and the server, and secrets must never be committed to Git. Read them from `process.env`, keep them in a `.env` file listed in `.gitignore`, and set them in the hosting dashboard.
8. **How would you handle errors in one place in an Express app?** Add an error-handling middleware with four arguments `(err, req, res, next)` after all routes, and pass errors to it with `next(err)`. In Express 5, errors thrown in async handlers reach it automatically, and it should send a clean JSON message and the right status code without leaking stack traces.

## Week 9: Databases with MongoDB and SQL basics

**Goal:** Store data in MongoDB with Mongoose, model relationships, and write basic SQL with joins.

**Topics**
- Why apps need databases; SQL vs NoSQL and when to use which
- MongoDB: databases, collections, documents, `_id` and `ObjectId`; a MongoDB Atlas free cluster and its connection string
- Mongoose: connecting, schemas, types, validation, `required`, `unique`, defaults and timestamps
- CRUD with Mongoose: `create`, `find`, `findById`, `findByIdAndUpdate` and `findByIdAndDelete`; filtering, sorting, and pagination with `skip` and `limit`
- Relationships: embedding vs referencing, `ref` and `populate`
- Indexes: why and when; single-field and compound indexes
- SQL basics: tables, primary and foreign keys, `SELECT`, `WHERE`, `ORDER BY`, `GROUP BY`, `INNER JOIN` and `LEFT JOIN`
- Keeping the database URL in `.env` and turning database errors into clear API responses

**Learn first (free)**
- [Saving data to MongoDB](https://fullstackopen.com/en/part3/saving_data_to_mongo_db) (Course, Full Stack Open): read the whole section, including the MongoDB Atlas setup, about 2.5 hours.
- [Mongoose Crash Course - Beginner Through Advanced](https://www.youtube.com/watch?v=DZBGEVgL2eE) (YouTube, Web Dev Simplified): the whole video, about 35 minutes; it covers schemas, validation, queries and `populate`.
- [Introduction to SQL](https://sqlbolt.com/) (Interactive lessons, SQLBolt): do lessons 1 to 7 (SELECT queries, filtering, sorting and joins) in the browser, about 1.5 hours.
- [Chai aur Javascript Backend](https://www.youtube.com/playlist?list=PLu71SKxNbfoBGh_8p_NS-ZAh6v7HhYqHW) (Hindi, YouTube playlist, Chai aur Code): videos 5, 6 and 8 (data modelling with Mongoose, two example data models, and connecting MongoDB to the app), about 2.5 hours.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | SQL vs NoSQL and MongoDB Atlas: create a free cluster, connect from Node.js and insert a document live | Leader |
| Tue | Mongoose schemas and CRUD: build a `Note` model with validation and replace last week's in-memory array live | Sub-leader 1 |
| Wed | Relationships: a `User` with many notes using `ref` and `populate`, compared with embedding the notes | Sub-leader 2 |
| Thu | SQL basics: solve SQLBolt's SELECT and JOIN lessons together, then write the capstone's tables as `CREATE TABLE` statements | Sub-leader 1 |
| Fri | Review and interview drill: SQL vs NoSQL, embedding vs referencing, `populate`, indexes, joins, ACID, the second highest salary query | Leader |

**Hands-on task**
Move your capstone API from the in-memory array to MongoDB Atlas with Mongoose. Add a `User` model, link each application to a user with `ref` (pass the user id in the request body until next week), and add pagination and an index on the fields you filter by. Also commit a `schema.sql` file that designs the same data as SQL tables, with one JOIN query. Done when:
- Data is still there after the server restarts, and invalid data returns 400 with the validation message.
- `GET /api/applications?page=2&limit=10&status=applied` filters and pages the results correctly.
- At least one route uses `populate`, and `schema.sql` has `CREATE TABLE` statements with primary and foreign keys.

**Interview questions**
1. **What is the difference between SQL and NoSQL databases?** SQL databases like MySQL and PostgreSQL store data in tables with a fixed schema and link them with joins. NoSQL databases like MongoDB store flexible JSON-like documents; SQL suits strongly related data with strict rules, and MongoDB suits data that changes shape or is read together as one document.
2. **When would you embed data and when would you reference it in MongoDB?** Embed when the data is small and always read with its parent, like an address inside a user. Reference it with an `ObjectId` when it is large, shared or keeps growing, like comments on a popular post, and load it with `populate`.
3. **What does `populate` do in Mongoose?** It replaces an `ObjectId` reference with the actual document from the other collection. Mongoose does this with an extra query, so it works like a simple join.
4. **What is an index, and what does it cost?** An index is a sorted structure on one or more fields that lets the database find matches without scanning every record. It makes reads on those fields much faster but uses extra space and slows writes a little, so index the fields you often filter or sort by.
5. **What is the difference between INNER JOIN and LEFT JOIN?** INNER JOIN returns only the rows that match in both tables. LEFT JOIN returns every row from the left table, with NULL in the right table's columns when there is no match.
6. **What does ACID mean?** ACID is the set of guarantees for a transaction: Atomicity (all or nothing), Consistency (data stays valid), Isolation (parallel transactions do not mix) and Durability (committed data survives a crash). A bank transfer is the classic example.
7. **How would you design the database for a blog with users, posts and comments?** In SQL, make a `users` table, a `posts` table with a `user_id` foreign key, and a `comments` table with `post_id` and `user_id` foreign keys, each with its own primary key. In MongoDB, keep users and posts as collections and either embed comments in each post or, if comments can grow a lot, store them in their own collection with the post's id.
8. **Write a SQL query to find the second highest salary. How would you do it?** One way is `SELECT MAX(salary) FROM employees WHERE salary < (SELECT MAX(salary) FROM employees);`. Another is to select distinct salaries in descending order with `LIMIT 1 OFFSET 1`.

## Week 10: Authentication, security and deployment

**Goal:** Add secure login to the app, protect it from common attacks, and deploy the full stack for free.

**Topics**
- Authentication vs authorization; sessions and cookies vs JWT
- Hashing passwords with bcrypt; signup and login routes; signing, expiring and verifying a JWT
- Protected routes with an auth middleware; users see and change only their own data; simple role checks
- Storing tokens safely: httpOnly cookies vs `localStorage`, the `SameSite` cookie setting and CSRF
- CORS and allowed origins; OWASP Top 10 basics: broken access control, injection (including XSS) and security misconfiguration
- Security habits: validating every input, the `helmet` package, rate limiting on login, and never committing secrets
- HTTPS, and checking performance and accessibility with Lighthouse in Chrome DevTools
- A short TypeScript introduction: types, interfaces, type inference, `tsc`, and why teams use it
- Free deployment: the API on Render, the database on MongoDB Atlas and the frontend on Vercel or Netlify, with environment variables on each host

**Learn first (free)**
- [Token authentication](https://fullstackopen.com/en/part4/token_authentication) (Course, Full Stack Open): first read section c of Part 4 (User administration, with bcrypt), then this section, then section b of Part 3 (Deploying app to internet), about 3.5 hours.
- [OWASP Top 10:2025](https://owasp.org/Top10/2025/) (Docs, OWASP): read the list and the pages for A01 Broken Access Control, A05 Injection and A07 Authentication Failures, about 1 hour.
- [TypeScript for JavaScript Programmers](https://www.typescriptlang.org/docs/handbook/typescript-in-5-minutes.html) (Docs, TypeScript): read the whole page, about 30 minutes.
- [Chai aur Javascript Backend](https://www.youtube.com/playlist?list=PLu71SKxNbfoBGh_8p_NS-ZAh6v7HhYqHW) (Hindi, YouTube playlist, Chai aur Code): videos 10, 16 and 17 (bcrypt hooks and JWT, middleware and cookies, access and refresh tokens), about 2 hours 20 minutes.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Auth with bcrypt and JWT: compare sessions and JWT on the board, then build register and login routes that hash the password and return a signed token live | Leader |
| Tue | Protected routes and security: write an `auth` middleware, check that users touch only their own data, then show and fix an XSS through `innerHTML` and a NoSQL injection in a login query | Sub-leader 1 |
| Wed | TypeScript introduction: rename a file to `.ts`, add types and an `interface` for an application object, and let `tsc` catch a real bug live | Sub-leader 2 |
| Thu | Deployment and CORS: deploy the API on Render with environment variables, fix the CORS error from the Vercel frontend and run Lighthouse on the live site | Sub-leader 2 |
| Fri | Review and interview drill: authentication vs authorization, sessions vs JWT, bcrypt, CORS, XSS, injection, token storage, TypeScript vs JavaScript | Leader |

**Hands-on task**
Add signup and login to your capstone: hash passwords with bcrypt, issue a JWT, protect every applications route with an auth middleware, and let users see and change only their own applications. Then switch the frontend's `useApplications` hook from `localStorage` to your API and deploy the full stack for free. Done when:
- Requests without a valid token get 401, and asking for another user's application gets 404 or 403.
- Passwords are stored only as bcrypt hashes, and no secret (JWT secret or database URL) is in the GitHub repository.
- The deployed frontend can sign up, log in and add an application through the deployed API, and CORS allows only your frontend's URL.

**Interview questions**
1. **What is the difference between authentication and authorization?** Authentication checks who you are, for example by logging in with an email and password. Authorization checks what you are allowed to do, for example only the owner can edit a post.
2. **What is the difference between session-based auth and JWT auth?** With sessions, the server stores the login data and the browser sends only a session id in a cookie. With JWT, the server signs a token (header, payload and signature) that the client sends with each request, and the server only verifies the signature. JWTs need no server storage but are hard to cancel before they expire, and their payload is readable, so never put secrets in it.
3. **Why hash passwords with bcrypt instead of encrypting them?** Hashing is one-way, so nobody, not even your server, can turn the hash back into the password; at login you hash the input and compare. bcrypt adds a random salt and is slow on purpose, which makes stolen hashes very hard to crack.
4. **What is CORS?** CORS is a browser rule that blocks a page from reading a response from another origin (scheme, domain and port) unless the server allows it with headers like `Access-Control-Allow-Origin`. You fix it on the server, for example with the `cors` package, by allowing only your frontend's URL.
5. **What is XSS, and how do you prevent it?** Cross-site scripting is when an attacker's script runs on your page, usually through user input that is shown as HTML. Prevent it by escaping output (React escapes text by default), keeping user data out of `innerHTML` and `dangerouslySetInnerHTML`, and adding a Content Security Policy.
6. **What is injection, and how do you prevent it in a MERN app?** Injection is when user input is treated as part of a query or command, like `' OR 1=1 --` in SQL or `{ "$gt": "" }` sent as a password into a MongoDB filter. Prevent it with parameterized queries, by validating the type and shape of every input, and by never passing raw `req.body` objects straight into a database query.
7. **Where would you store a JWT on the frontend?** The safest choice is an httpOnly, Secure cookie, because JavaScript cannot read it, so an XSS bug cannot steal the token. Cookies need CSRF protection, so set `SameSite` and add a CSRF token if needed; `localStorage` is simpler, but any injected script can read it.
8. **What is the difference between TypeScript and JavaScript?** TypeScript is JavaScript with static types that are checked before the code runs, and it compiles to plain JavaScript. Types catch mistakes like wrong property names early and make autocomplete and refactoring much safer.

## Week 11: Capstone project and resume

**Goal:** Finish, deploy and document one full-stack project, and write a one-page resume that shows it off.

**Topics**
- Scope control: finish the core features first (signup, login, create, read, update, delete and filter), then polish
- Final features: search or filter, pagination, empty and error states, a responsive layout and basic accessibility
- Production checks: environment variables, CORS, error handling, Render cold starts and MongoDB Atlas network access
- A README that sells the project: what it does, the live link, screenshots, tech stack, features, setup steps, `.env.example` and an API table
- Git hygiene: clear commit messages, a complete `.gitignore`, no secrets and a tidy main branch
- GitHub profile: a profile README, pinned repositories and clear repository descriptions
- A one-page, single-column, ATS-friendly resume: summary, skills, projects with links and impact, education and contact links
- Explaining your project in 2 minutes and answering "why" questions about your choices

**Learn first (free)**
- [MERN Stack Tutorial for Beginners with Deployment – 2025](https://www.youtube.com/watch?v=F9gB5b4jgOI) (YouTube, freeCodeCamp): watch chapter 12, Super Detailed Deployment (3:11:26 to the end), about 25 minutes; it serves the React build from Express on one free Render service, a simpler option than two hosts.
- [Deploy for Free](https://render.com/docs/free) (Docs, Render): read the Free web services part, about 15 minutes, so you know why the first request after 15 idle minutes is slow.
- [About the repository README file](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes) (Docs, GitHub): read the whole page, about 10 minutes, then write your README.
- [Practical guide to writing FAANG-ready software engineer resumes](https://www.techinterviewhandbook.org/resume/) (Guide, Tech Interview Handbook): read the whole guide, about 1 hour; its format advice works for any fresher resume, not only for big companies.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Capstone stand-up and scope: each student demos their app in 2 minutes, then the class cuts each to-do list down to must-haves | Leader |
| Tue | Production debugging: break a deployed app with a CORS error, a missing environment variable and a cold start, and fix each live | Sub-leader 1 |
| Wed | README and GitHub profile: write a full README for one capstone together and set up a profile README with pinned repositories | Sub-leader 2 |
| Thu | Resume clinic: turn a weak project line into a strong bullet with action, tech and result, then review two resumes live | Sub-leader 1 |
| Fri | Review and interview drill: 2-minute project walkthrough, why this stack, the login flow, the hardest bug, deployment | Leader |

**Hands-on task**
Finish and ship your capstone: a full-stack MERN app with signup and login, full CRUD on your main resource, search or filter, and a responsive UI, deployed for free. Write its README and a one-page resume that links to it. Done when:
- A new user can open the live link, sign up, log in and add data with no console errors (allow up to a minute for the first request to a sleeping Render service).
- The README has the live link, screenshots, tech stack, features, setup steps, a `.env.example` and an API table.
- Your resume is one page and single-column, exported as a PDF with live and GitHub links for the capstone, which is also linked from your portfolio site, and a classmate has reviewed it.

**Interview questions**
1. **Can you walk me through your project in 2 minutes?** Start with the problem and who it is for, then the stack: React with Vite, Express and MongoDB, deployed on Vercel and Render. Show one or two features you are proud of, one hard problem you solved, and what you would add next.
2. **Why did you choose this tech stack?** Give a reason tied to your project, such as using one language, JavaScript, across the whole stack and flexible documents that match your data. Show you know the trade-off, for example that data with many strict relations might suit PostgreSQL better.
3. **How does login work in your app, step by step?** On signup the server hashes the password with bcrypt and saves the user. On login it compares the hash, signs a JWT with the user's id, and an auth middleware checks that token on every protected route before it reads the database.
4. **What was the hardest bug you faced, and how did you fix it?** Pick a real one, such as a CORS error after deployment, and explain how you found the cause with the browser's Network tab and the server logs. Then say what you changed and what you now do differently.
5. **How did you deploy your project, and what happens when you push new code?** The frontend is on Vercel or Netlify and the API is on Render, both linked to GitHub, so a push to the main branch builds and redeploys them. Secrets like the database URL and the JWT secret are set in each host's environment settings, not in the code.
6. **If your app suddenly had 10,000 users, what would you change first?** Add indexes for the fields you query, paginate the list APIs and cache common reads. Then move off free tiers to avoid cold starts, and add logging, monitoring and rate limiting.
7. **Which parts of the project did you write yourself?** Be honest about what you designed and wrote, and what you adapted from docs, tutorials or AI suggestions that you then understood and tested. Interviewers often ask you to change your code live, so know every file.
8. **Your resume lists a skill you have used only a little, so what will you say if they ask a deep question about it?** Say honestly how much you have used it, answer what you know, and explain how you would find out the rest. Only list skills that you can explain and use in code.

## Week 12: Mock interviews and revision

**Goal:** Practise every round of a fresher web developer interview until you can answer calmly and clearly.

**Topics**
- How fresher hiring usually works: an online test (aptitude and easy coding), technical rounds, a machine-coding round at many product companies, and an HR round
- A revision plan: the question banks from weeks 1 to 11, one block of topics per day
- JavaScript output questions on the event loop, closures, hoisting and `this`
- The machine-coding round: read the problem, plan components and state, build the core first, then polish, all in 60 to 90 minutes
- Common machine-coding tasks: to-do list, accordion, star rating, tabs, pagination, OTP input and autocomplete with debounce
- HR and behavioural answers with the STAR method, and a 60 to 90 second "tell me about yourself"
- Mock interviews: leaders practise on TEN's AI Interviewer, and students interview each other with this roadmap's question bank and give written feedback
- Interview-day basics: test your camera, mic and internet, keep your project and resume open, and think aloud

**Learn first (free)**
- [Frontend Machine Coding Interview Questions using React](https://www.youtube.com/playlist?list=PLlasXeu85E9cciv04MYWscodnbRFqACsH) (YouTube playlist, Akshay Saini): watch videos 10 (Accordion), 9 (TODO List) and 3 (Autocomplete Search Bar), about 1 hour 50 minutes; pause after each problem statement and try it yourself first.
- [Top 30 JavaScript Interview Questions and Answers](https://roadmap.sh/questions/javascript) (Guide, roadmap.sh): read and answer each question aloud before you check the answer, about 1 hour.
- [Top 45 React Interview Questions and Answers](https://roadmap.sh/questions/react) (Guide, roadmap.sh): read and answer each question aloud before you check the answer, about 1 hour.
- [Behavioral interviews for Software Engineers: How to prepare](https://www.techinterviewhandbook.org/behavioral-interview/) (Guide, Tech Interview Handbook): read the whole guide and write three STAR stories of your own, about 1 hour.

**Evening classes**

| Day | Class | Teaches |
|---|---|---|
| Mon | Machine-coding round: build a star rating or accordion component in 60 minutes live while thinking aloud | Leader |
| Tue | JavaScript and React rapid revision: 20 output and concept questions from weeks 3 to 7, answered round-robin | Sub-leader 1 |
| Wed | Backend and database revision: design the API and schema for a URL shortener on the board, then answer questions from weeks 8 to 10 | Sub-leader 2 |
| Thu | HR round practice: tell me about yourself, strengths and weaknesses, and STAR stories in pairs with feedback | Sub-leader 2 |
| Fri | Review and interview drill: full mock interviews in pairs using this roadmap's question bank, then each student shares their top 3 gaps | Leader |

**Hands-on task**
Do a timed machine-coding round: in 90 minutes, build an autocomplete search in React over a list of at least 200 items served by a fake API (a promise with a random `setTimeout` delay), with debounce, loading and "no results" states, and arrow-key and Enter support. Push it, then finish your mock interviews. Done when:
- The component works within the 90 minutes, and the README lists what you would improve with more time.
- You have done at least two mock interviews with classmates using this roadmap's question bank, with written feedback.
- Leaders have also done at least two sessions on TEN's AI Interviewer and worked on the gaps it showed.

**Interview questions**
1. **Can you tell me about yourself?** Answer in 60 to 90 seconds: your name, college, branch and year, what you build (one line on your capstone and its live link), one proof of effort such as your internship work at TEN, and why you want this role. Practise it aloud, and do not read out your resume line by line.
2. **Why do you want to be a web developer?** Link it to something real: you enjoy building things people use, and you have already shipped a working full-stack app. Add what you want to learn next in the role, like testing or performance, to show you will keep growing.
3. **What are your strengths and weaknesses?** Give one strength with proof, for example that you finish what you start, since your capstone is deployed and documented. Give one real but fixable weakness and what you are doing about it, for example that you used to over-polish the UI and now time-box your tasks.
4. **Can you tell me about a problem you solved?** Use the STAR method (Situation, Task, Action, Result) and keep it to about a minute. For example, users could not log in on the deployed app because of CORS and cookie settings, so you read the errors, fixed the allowed origin and the cookie options, and login then worked on every device.
5. **Where do you see yourself in three years?** Show growth inside the role, such as becoming a strong full-stack developer who owns features end to end and helps new joiners. Keep it believable and connected to the company.
6. **Can you explain the event loop in one minute?** Code runs on the call stack, while slow work like timers and fetch calls is handled outside it. When that work is done, its callback waits in a queue, and the event loop moves it to the stack when the stack is empty, running all promise microtasks before the next timer or event.
7. **What happens between clicking Login in your React app and seeing the dashboard?** The submit handler sends a POST request with fetch, and Express runs its middleware, finds the user, checks the bcrypt hash and returns a JWT or sets a cookie. The client saves the logged-in state, React Router moves to the dashboard, and its effect fetches the user's data with the token.
8. **What does this print: `console.log(1); setTimeout(() => console.log(2), 0); Promise.resolve().then(() => console.log(3)); console.log(4);`?** It prints 1, 4, 3, 2. The two plain logs run first, then the promise callback as a microtask, and the timer callback last as a macrotask.

## Fresher interview checklist
- [ ] I can explain what happens when a URL is opened, including DNS, HTTP methods and status codes.
- [ ] I can build a responsive page from a design with semantic HTML, Flexbox and Grid, without a CSS framework.
- [ ] I can explain closures, hoisting, `this`, promises and the event loop with my own small examples.
- [ ] I can solve easy JavaScript problems on strings, arrays and objects in 15 to 20 minutes without help.
- [ ] I can build a React app with components, state, effects, a custom hook and React Router.
- [ ] I can build a REST API with Express, middleware, validation and correct status codes.
- [ ] I can design a MongoDB schema with Mongoose and write a SQL query with a JOIN.
- [ ] I can add signup and login with bcrypt and JWT, and explain CORS, XSS and injection.
- [ ] My capstone is live: frontend on Vercel or Netlify, API on Render and database on MongoDB Atlas.
- [ ] My capstone README has the live link, features, tech stack, setup steps and an API table.
- [ ] My GitHub has a profile README, pinned projects and regular commits with clear messages.
- [ ] My resume is one page, ATS-friendly, and has live and GitHub links for every project.
- [ ] I have finished at least one 90-minute machine-coding round and pushed the code.
- [ ] I have done at least three mock interviews and worked on the gaps they showed.
- [ ] I can answer "Tell me about yourself" and walk through my project in 2 minutes without notes.
