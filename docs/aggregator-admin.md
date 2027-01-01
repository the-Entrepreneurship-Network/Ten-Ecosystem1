# TEN Internships: the admin sheet

TEN Internships (internships.entrepreneurshipnetwork.net) is built by
`aggregator/build.js` on Cloudflare Pages. Besides the portal's own internships,
it reads one Google Sheet with two tabs, **Internships** and **Companies**. Each
row of Internships marked **Published** becomes an internship page. Editing the
sheet is the admin: there is no login to build, and it costs ₹0. Companies
outside TEN submit internships through a Google Form, which files each one in
the sheet for review.

The site works without the sheet, until someone connects it (Setting it up,
below). The internships the sourcing agent finds on other companies' websites do
not need it: they are in `aggregator/outside.json`, and change by a pull request
each week (Internships the sourcing agent finds, below).

| To | In the sheet |
| --- | --- |
| Add, edit or take down an internship | Edit its row, or change its Status |
| Approve a listing | Set Status to Published |
| Review an employer's internship | It arrives as a **Pending review** row. Point at its Status for the checks, then set Published or Rejected |
| Review an internship the sourcing agent found | Not in the sheet: merge its pull request, as below |
| Pause employer submissions | In the form: Responses → turn off Accepting responses |
| Import many at once | File → Import → upload a CSV or Excel file → Append to current sheet |
| Export | File → Download → Comma-separated values |
| Feature a listing | Featured: tick it (or write Yes) |
| Mark a listing as trending | Trending: the day and a link to the report, like 2026-12-31 https://… |
| Expire a listing | Give it a Deadline. It comes off the site the morning after |
| See who changed what | File → Version history |
| Give someone admin access | Share, as Editor |

The site rebuilds on every merge to `main`. Once the sheet has its script (step 4
of Setting it up), it also rebuilds every morning, and whenever someone picks
**TEN Internships → Publish now** in the sheet's menu. A rebuild takes a few
minutes. Google can take up to 5 minutes to pass a sheet edit on, so if a change
is missing, publish again.

Every cell of the two tabs, drafts included, can be read by anyone who has their
published links, so keep private notes out of the cells. Notes on cells are not
published, and neither is the employer form's own answers tab, as long as only
the two tabs are (step 1 below).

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
| Apply link | | Only for an internship a company outside TEN runs itself: its posting on the company's website, starting https:// | Applied for through TEN Virtual Internships |
| Checked | with an Apply link | The last day someone saw the posting still open, written **2026-12-31** | |
| Trending | | The day it was seen trending, a space and a link to the report that shows it, like **2026-12-31 https://…**. A trending internship comes right after the featured ones, with a Trending badge and a link to the report, for 14 days after that day | Not trending |

An internship without an Apply link is applied for through TEN Virtual
Internships in its Domain, so its page also shows that domain's lengths, fees
and certificate. Its address is its title and company, for example
`/internships/influencer-campaign-intern-ten-marketing`.

An internship with an Apply link is the company's own: its Apply button opens
the link, its page says TEN found it on the company's website, and it shows
none of TEN's lengths, fees or certificate. A blank Duration, Stipend or
Eligibility shows as "Not listed", and it needs its Location. Beside it, the
page offers a TEN internship in its Domain. It comes off the site at the first
rebuild 14 days after its Checked date, so someone has to keep checking it. The
sourcing agent does that every week for the ones in `aggregator/outside.json`,
not for a row someone adds here.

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

## Employer submissions

Companies outside TEN submit internships through the employer form (step 5
below), which the site links from For employers. Each submission arrives as a
**Pending review** row on Internships, so nothing an employer sends is public
until someone here publishes it. Its Status cell has a note saying:

- who sent it, and whether their work email is at their website's domain. An
  email elsewhere (gmail.com, say) is not proof of a fake, but check it: open
  their website and LinkedIn, or write to them;
- whether the company is already on the Companies tab. A submission in the name
  of a TEN company, or of one already listed, needs checking that it is theirs;
- whether another row has the same title and company. Only one of the two can be
  published, as an internship's address is its title and company.

A new company is added to the Companies tab as **Upcoming**, with what the
employer wrote about it. It has no page until its first internship is published,
so read its row before publishing. To be emailed about each submission: in the
form, Responses → ⋮ → Get email notifications for new responses.

## Internships the sourcing agent finds

Every Wednesday the sourcing agent, a Claude scheduled task, searches
companies' own careers pages for internships in TEN's domains, in India or
remote (docs/sourcing-agent.md). It keeps the ones it found in
`aggregator/outside.json`, which has the same columns as the two tabs here, plus
`check`, the address that says whether the posting is still open. Each week it
opens one pull request that adds the new ones, takes out those that closed, and
dates the rest as checked. Up to three a week are internships students are
talking about, such as a well-known company opening applications: those also have
Trending, with a link to the news report.

It never publishes: merging the pull request does, within a few minutes. Its text
lists each new internship with its link. Before merging, open each link:

- it must be the company's own posting, open now, for an internship, with
  nothing to pay;
- the place, the length, the stipend and the last day to apply must be what the
  pull request's file says, and its description in plain words of its own, not
  the posting's;
- a Trending one's second link should be a recent news report, or the company's
  own announcement, about this internship.

To leave one out, now or later, ask Claude to, or set its `status` to
`Rejected` in the file: the agent never adds the same posting again. If a week's
pull request is not merged, the next one continues it. Internships nobody has
checked for 14 days go off the site at its next rebuild. To stop the agent, turn
the task off at claude.ai/code/routines.

## When a row is not on the site

The build leaves out a Published row, and the site still builds, when:

- it has no Title or no Description;
- no company has its Company name;
- its Domain is not one on the registration form;
- its Deadline is not written like 2026-12-31, or has passed;
- another internship already has the same title at the same company;
- it has an Apply link that does not start with https://, or no Location, or
  no Checked date written like 2026-12-31, or one more than 14 days ago.

Each one is logged by the build, as
`aggregator: Internships row 7 is not on the site: "Painting" is not a domain on the registration form`,
under Cloudflare → Workers & Pages → ten-aggregator → Deployments → the build → its log.

An entry of `aggregator/outside.json` is left out for the same reasons, and its
line says `Internships row 3 of outside.json`.

If a tab cannot be read at all (unpublished, deleted, or its headers renamed),
the build fails and the site stays as it was.

## Setting it up, once

1. **Publish both tabs.** In the sheet, File → Share → Publish to web. Under
   Link, pick **Internships** and **Comma-separated values (.csv)**, then
   Publish, and copy the link. Do the same for **Companies**. Then open
   **Published content and settings** and choose just those two tabs, not
   Entire document: the employer form's answers tab holds employers' emails and
   must never be published.
2. **Give Cloudflare the links.** First set every row that has an Apply link to
   Archived: until 1 January 2027 the sourcing agent wrote its internships here,
   and some have closed since. Then Cloudflare → Workers & Pages →
   ten-aggregator → Settings → Variables and Secrets → Production. Add:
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
5. **Make the employer form.** In the Apps Script editor, choose
   `setUpEmployerForm` and Run, and allow it. It makes the form in your Drive,
   files its answers in this sheet, and writes the form's link in the Execution
   log. Add that link in Cloudflare, as in step 2, as `EMPLOYER_FORM_URL`, then
   Publish now: For employers on the site gets a **Submit an internship** button.
   Run it once. A second run only shows the link of the form it made.

```js
/** TEN Internships: rebuilds internships.entrepreneurshipnetwork.net from this sheet, and files employers' internships in it. */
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

/** The domains on TEN Virtual Internships' registration form (config/domains.js). Each internship is applied for in one. */
const DOMAINS = ['DevOps with AWS', 'Python Development', 'Java Development', 'Web Development', 'MERN Stack Development',
  'Artificial Intelligence', 'Data Science', 'Cyber Security', 'Software Engineering', 'Flutter Development',
  'Business Development', 'HR', 'Space Intern', 'Venture Capital', 'Finance'];

/** Run once. Makes the employer form, files its answers in this sheet, and writes the form's link in the log. */
function setUpEmployerForm() {
  const props = PropertiesService.getScriptProperties();
  const made = props.getProperty('EMPLOYER_FORM');
  if (made) throw new Error('The employer form already exists: ' + FormApp.openById(made).getPublishedUrl());
  const form = FormApp.create('List an internship on TEN Internships')
    .setDescription('TEN reviews every internship before it is published on internships.entrepreneurshipnetwork.net. Students apply for it through TEN Virtual Internships.')
    .setConfirmationMessage('Thank you. TEN reviews every internship before it is published, and will write to you at the email you gave.');
  const https = () => FormApp.createTextValidation().requireTextMatchesPattern('https://\\S+').setHelpText('Starts with https://').build();
  const ask = (title, help, required) => form.addTextItem().setTitle(title).setHelpText(help).setRequired(required);
  const askLong = (title, help, required) => form.addParagraphTextItem().setTitle(title).setHelpText(help).setRequired(required);
  ask('Your work email', 'At your company\'s domain, so TEN can check the internship is yours. It is not published.', true)
    .setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
  ask('Company', '', true);
  ask('Company website', 'Starts with https://', true).setValidation(https());
  ask('Company LinkedIn', 'Starts with https://', false).setValidation(https());
  ask('Industry', 'e.g. Marketing', true);
  askLong('About the company', 'A sentence or two for its page', true);
  ask('Title', 'e.g. Influencer Campaign Intern', true);
  form.addListItem().setTitle('Domain').setHelpText('The area of TEN Virtual Internships closest to it. Students apply in this domain.')
    .setChoiceValues(DOMAINS).setRequired(true);
  askLong('Description', 'What the intern will do and learn, in your own words. Each line is a paragraph.', true);
  askLong('Responsibilities', 'One per line', false);
  ask('Skills', 'Separated by commas', false);
  ask('Location', 'e.g. Remote, or Hybrid (Pune)', false);
  ask('Duration', 'e.g. 3 months', false);
  ask('Stipend', 'e.g. ₹5,000 a month', false);
  ask('Eligibility', 'e.g. Final-year students', false);
  ask('Openings', 'How many interns', false).setValidation(FormApp.createTextValidation().requireWholeNumber().build());
  form.addDateItem().setTitle('Deadline').setHelpText('The last day to apply').setRequired(false);
  form.setDestination(FormApp.DestinationType.SPREADSHEET, SpreadsheetApp.getActive().getId());
  ScriptApp.newTrigger('onEmployerSubmit').forForm(form).onFormSubmit().create();
  props.setProperty('EMPLOYER_FORM', form.getId());
  Logger.log('The employer form: ' + form.getPublishedUrl());
}

/** Files an answer to the employer form as a Pending review row on Internships, adding its company if it is new. */
function onEmployerSubmit(e) {
  const a = {};
  e.response.getItemResponses().forEach((r) => { a[r.getItem().getTitle().toLowerCase()] = String(r.getResponse()).trim(); });
  const ss = SpreadsheetApp.openById(e.source.getDestinationId());
  const lock = LockService.getScriptLock();
  lock.waitLock(30000); // two submissions at once must not write the same row
  try {
    const email = a['your work email'];
    const mail = email.split('@').pop().toLowerCase();
    const site = ((a['company website'].match(/^https:\/\/(?:www\.)?([^/:?#]+)/i) || [])[1] || '').toLowerCase();
    const notes = ['From ' + email + ', through the employer form.',
      mail === site || site.endsWith('.' + mail) || mail.endsWith('.' + site)
        ? 'Their email is at their website\'s domain, ' + site + '.'
        : 'Check before publishing: their email is at ' + mail + ', not at their website\'s domain, ' + site + '.'];
    const companies = ss.getSheetByName('Companies');
    if (rowsOf(companies).some((r) => slugOf(r.name) === slugOf(a.company))) {
      notes.push(a.company + ' is already on the Companies tab: check the internship is really theirs.');
    } else {
      write(companies, { name: a.company, status: 'Upcoming', industry: a.industry, description: a['about the company'], website: a['company website'], linkedin: a['company linkedin'] });
      notes.push('A new company, added to the Companies tab as Upcoming. Its page goes up with its first published internship, so check its row too.');
    }
    const internships = ss.getSheetByName('Internships');
    const address = slugOf(a.title + ' ' + slugOf(a.company));
    const twin = rowsOf(internships).find((r) => slugOf(r.title + ' ' + slugOf(r.company)) === address);
    if (twin) notes.push('Row ' + twin.row + ' has the same title and company: only one of the two can be published.');
    const [y, m, d] = (a.deadline || '').split('-').map(Number);
    write(internships, Object.assign({}, a, { status: 'Pending review', featured: '', deadline: d ? new Date(y, m - 1, d, 12) : '' }), notes.join('\n'));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

/** As aggregator/build.js makes an address: "Robotics Intern, Acme" is robotics-intern-acme. */
const slugOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** A tab's rows below its headers, each an object keyed by lowercased header, with its row number. */
function rowsOf(sheet) {
  const [head, ...rows] = sheet.getDataRange().getValues();
  const keys = head.map((h) => String(h).trim().toLowerCase());
  return rows.map((r, i) => Object.assign(Object.fromEntries(keys.map((k, j) => [k, r[j]])), { row: i + 2 }));
}

/** Writes `values`, keyed by header, into the row after the last with a Status, Company, Title or Name, with a note on its Status. */
function write(sheet, values, note) {
  const [head, ...rows] = sheet.getDataRange().getValues();
  const keys = head.map((h) => String(h).trim().toLowerCase());
  const marks = ['status', 'company', 'title', 'name'].map((k) => keys.indexOf(k)).filter((j) => j >= 0);
  let n = rows.length;
  while (n && marks.every((j) => String(rows[n - 1][j]).trim() === '')) n--; // unticked boxes below do not count
  const at = n + 2;
  if (at > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
  // A leading ' keeps what an employer typed as text: "3/4" is not made a date, nor "=..." a formula.
  sheet.getRange(at, 1, 1, keys.length).setValues([keys.map((k) => (values[k] instanceof Date ? values[k] : values[k] ? '\'' + values[k] : ''))]);
  if (note) sheet.getRange(at, Math.max(1, keys.indexOf('status') + 1)).setNote(note);
}
```

Each rebuild is one of Cloudflare's 500 free builds a month: about 30 for the
daily one, plus each Publish now and each merge. The form and the script are
free too, and so is the sourcing agent: it runs on the Claude plan, with the
Exa connector.
