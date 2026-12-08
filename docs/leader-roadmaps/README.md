# Leader roadmaps

One 12-week roadmap per internship domain, for the domain leader, the
sub-leaders and the interns they teach. Each is shared as a PDF on WhatsApp.

## What the owner asked for (5 December 2026)

Follow this every time. The owner should not have to explain it again.

- Domain leaders and sub-leaders are interns too, still in college.
- Each domain has **one** roadmap, from basic to advanced. If a domain has two
  sub-leaders, they split that one roadmap between them.
- Leaders learn each topic on their own first (YouTube or anywhere), then
  teach it in the domain's evening classes. Teaching is their revision.
- At the end, the leaders **and** the students they taught can face a
  fresher-level interview in that domain.
- Make roadmaps only for domains that have a leader in the owner's Excel
  (`TEN-Domain-Leaders.xlsx`, Leaders tab). When the owner says "as per the
  updated Excel", make roadmaps for the domains that have a leader and no
  roadmap yet, and nothing else.
- Approved defaults: 12 weeks; 5 evening classes a week, Monday to Friday,
  about 1 hour each; one PDF per domain; ₹0, so free resources only.

## Made so far

| Domain | File | Made |
|---|---|---|
| Python Development | `python-development.md` | 5 Dec 2026 |
| Web Development | `web-development.md` | 5 Dec 2026 |
| Artificial Intelligence | `artificial-intelligence.md` | 5 Dec 2026 |
| Software Engineering | `software-engineering.md` | 5 Dec 2026 |
| Data Science | `data-science.md` | 6 Dec 2026 (the owner asked for it before a leader was named) |

Not made yet: on 5 Dec 2026 the Excel's Domains tab marked Java Development
"Done", but its Leaders tab named no leader for it. Make it once a leader is
named.

## Making the next ones

1. Get the updated Excel from the owner and run:

   `node scripts/build-leader-roadmaps.js --excel <the Excel> --out <folder>`

   It builds a PDF for every roadmap here, with each domain's team from the
   Excel on the cover, and then lists the domains that have a leader but no
   roadmap yet. Those are the ones to make.
2. Write `docs/leader-roadmaps/<domain-in-lower-case-with-hyphens>.md`. Its
   first line is `# <Domain>`, spelled exactly as in the Excel. Copy the layout
   of an existing roadmap: the intro, "By the end of week 12", "Before week 1",
   12 weeks (Goal, Topics, Learn first (free), Evening classes, Hands-on task,
   8 interview questions), then the fresher interview checklist. Do not write a
   "How to use" section: `_how-to-use.md` goes into every PDF.
3. Check every link before it goes in. A cloud session's shell cannot reach
   most websites, so use WebFetch. For YouTube, fetch
   `https://www.youtube.com/oembed?format=json&url=<the link>` and check the
   title and channel. Leave out any link you could not check.
4. Run `npx jest tests/docs`. It checks the layout and the teaching rota. Then
   build the PDFs and look at them.
5. Add the domain to "Made so far", open a pull request, and send the PDFs to
   the owner.

## Rules for every roadmap

- Weeks 1 to 10 teach the domain, each harder than the last. Week 11 is the
  capstone project and the resume. Week 12 is mock interviews and revision.
- Free resources only, in simple English: many readers speak Hinglish. Add a
  Hindi option where a good free one exists.
- The rota: the leader takes Monday and Friday (Friday is the review and
  interview drill), Sub-leader 1 takes Tuesday, Sub-leader 2 takes Wednesday,
  and Thursday alternates (Sub-leader 1 in odd weeks, Sub-leader 2 in even
  weeks). `_how-to-use.md` says what to do with one sub-leader or none.
- No names, phone numbers or email addresses in this folder: the repository is
  public. Names reach the PDF only from the owner's Excel, at build time.
- Never promise a job, a placement, a stipend or anything "guaranteed".
