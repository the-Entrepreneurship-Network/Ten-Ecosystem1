# TEN Internships: the admin sheet

TEN Internships (internships.entrepreneurshipnetwork.net) is built by
`aggregator/build.js` on Cloudflare Pages. Besides the portal's own internships,
it reads one Google Sheet with two tabs, **Internships** and **Companies**. Each
row of Internships marked **Published** becomes an internship page. Editing the
sheet is the admin: there is no login to build, and it costs ₹0.

| To | In the sheet |
| --- | --- |
| Add, edit or take down an internship | Edit its row, or change its Status |
| Approve a listing | Set Status to Published |
| Import many at once | File → Import → upload a CSV or Excel file → Append to current sheet |
| Export | File → Download → Comma-separated values |
| Feature a listing | Featured: tick it (or write Yes) |
| Expire a listing | Give it a Deadline. It comes off the site the morning after |
| See who changed what | File → Version history |
| Give someone admin access | Share, as Editor |

The site rebuilds every morning, and whenever someone picks **TEN Internships →
Publish now** in the sheet's menu. A rebuild takes a few minutes. Google can take
up to 5 minutes to pass a sheet edit on, so if a change is missing, publish again.

Everything in the two tabs, drafts included, can be read by anyone who has their
published links. Keep private notes out of the sheet.

## Internships tab

Row 1 holds these headers. Their order does not matter, and a header the build
does not know is ignored.

| Column | Required | What to write | If blank |
| --- | --- | --- | --- |
| Status | yes | Draft, Pending review, Published, Paused, Rejected or Archived. Only **Published** is on the site | |
| Company | yes | A company's name, as on the site or the Companies tab | |
| Title | yes | e.g. Influencer Campaign Intern | |
| Domain | yes | A domain on the portal's registration form, e.g. Business Development. Apply opens the form with it ticked | |
| Description | yes | Its own words for this internship. Each line is a paragraph | |
| Responsibilities | | One per line | The domain internship's steps |
| Skills | | Separated by commas | The domain's skills |
| Industry | | e.g. Marketing | The domain's industry |
| Location | | e.g. Remote, or Hybrid (Pune) | Remote |
| Duration | | e.g. 3 months | The lengths on the registration form |
| Stipend | | e.g. ₹5,000 a month | Unpaid |
| Eligibility | | e.g. Final-year students | Open to students |
| Openings | | e.g. 4 | Not shown |
| Deadline | | The last day to apply, written **2026-12-31** | None |
| Featured | | Tick, or Yes. Featured internships come first | Not featured |

Every internship is applied for through TEN Virtual Internships in its Domain,
so its page also shows that domain's lengths, fees and certificate. Its address
is its title and company, for example
`/internships/influencer-campaign-intern-ten-marketing`.

Write each description for that internship. Hundreds of pages that differ only
in a name look like spam to Google, and it can drop the whole site.

## Companies tab

The site already has TEN's companies from the PRD (`aggregator/companies.json`). A row
here edits the company with the same name or adds a new one. **A blank cell keeps
what the site has.**

| Column | What to write |
| --- | --- |
| Name | Required |
| Status | Active, Upcoming (shown only once it has an internship) or Hidden (the company and all its internships come off the site) |
| Industry | |
| Description | |
| Website | Starting https:// |
| LinkedIn | Starting https:// |

## When a row is not on the site

The build leaves out a Published row, and the site still builds, when:

- it has no Title or no Description;
- no company has its Company name;
- its Domain is not one on the registration form;
- its Deadline is not written like 2026-12-31, or has passed;
- another internship already has the same title at the same company.

Each one is logged by the build, as
`aggregator: Internships row 7 is not on the site: "Painting" is not a domain on the registration form`,
under Cloudflare → Workers & Pages → ten-aggregator → Deployments → the build → its log.

If a tab cannot be read at all (unpublished, deleted, or its headers renamed),
the build fails and the site stays as it was.

## Setting it up, once

1. **Publish both tabs.** In the sheet, File → Share → Publish to web. Under
   Link, pick **Internships** and **Comma-separated values (.csv)**, then
   Publish, and copy the link. Do the same for **Companies**.
2. **Give Cloudflare the links.** Cloudflare → Workers & Pages → ten-aggregator →
   Settings → Variables and Secrets → Production. Add:
   - `SHEET_INTERNSHIPS_CSV`: the Internships link
   - `SHEET_COMPANIES_CSV`: the Companies link
   - `EXPIRY_GRACE_DAYS` (optional): days a listing stays up after its deadline. Default 0.
3. **Make a deploy hook.** Same project → Settings → Build → Deploy hooks → Add
   deploy hook. Name it `admin sheet`, branch `main`, then copy the address it
   shows. Anyone with this address can start builds, so keep it out of chats
   and documents.
4. **Add the menu to the sheet.** Extensions → Apps Script. Replace the code with
   the script below, and save. In Project Settings (the gear), set the time zone
   to India, then under Script properties add `DEPLOY_HOOK` with the deploy
   hook's address. Back in the editor, choose `setUp` and Run, and allow it. Reload
   the sheet: the **TEN Internships** menu appears.

```js
/** TEN Internships: rebuilds internships.entrepreneurshipnetwork.net from this sheet. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('TEN Internships').addItem('Publish now', 'publishNow').addToUi();
}

function publishNow() {
  deploy();
  SpreadsheetApp.getActive().toast('The site is rebuilding and changes show in a few minutes. If an edit is missing, publish again in 5 minutes.', 'TEN Internships', 10);
}

/** Starts a Cloudflare build, which reads this sheet again. */
function deploy() {
  const hook = PropertiesService.getScriptProperties().getProperty('DEPLOY_HOOK');
  if (!hook) throw new Error('Add the script property DEPLOY_HOOK first (Project Settings → Script properties).');
  UrlFetchApp.fetch(hook, { method: 'post' });
}

/** Run once. Rebuilds the site every morning around 6, so listings past their deadline come down. */
function setUp() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'deploy').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('deploy').timeBased().everyDays(1).atHour(6).create();
  deploy();
}
```

Each rebuild is one of Cloudflare's 500 free builds a month: about 30 for the
daily one, plus each Publish now and each merge.
