'use strict';

/**
 * The help desk's matcher against the real starter answers, with emails the
 * way students write them: the first three are from the HR portal's intern
 * chat, word for word. A change to the matcher or to the starter answers that
 * sends any of these to the wrong place fails here.
 */
const { match, tokens } = require('../../services/supportDesk/matcher');
const starters = require('../../services/supportDesk/starterAnswers');

const answerFor = (text) => {
    const r = match(text, starters);
    if (r.sensitive) return 'PERSON';
    return r.answers.length ? r.answers[0].entry.key : 'PERSON';
};

test('asking to be considered for something is not taken as filler', () => {
    expect(answerFor('please consider me for the internship')).toBe('PERSON');
});

describe('emails get the answer they ask for', () => {
    test.each([
        ['i am new here can anyone tell me how the attendence system work here', 'attendance'],
        ['what are the steps i have to follow daily i am an AI intern', 'daily-routine'],
        ['Sir, I would like to know whether I need to pay any fee to receive the internship completion certificate after successfully completing the internship. Is the certificate completely free of charge?', 'certificate-free'],
        ['sir my emp id is not showing', 'employee-id'],
        ['password bhool gaya hu', 'password-reset'],
        // complaints@, December 2026, reworded.
        ['I cannot submit my internship task. An error message says I am logged in from another device. I logged out on my mobile but still cannot submit from my laptop.', 'signed-in-on-another-device'],
        // No apostrophe, and "received" misspelt.
        ['I havent recieved my employee id', 'employee-id'],
        ['i havent recieved my offer letter', 'offer-letter'],
        ['I havent recieved my stipend', 'PERSON'],
        ['stipend not recieved', 'PERSON'],
        // Misspelt, as students write it: still a payment dispute.
        ['I havent recieved my stiphned', 'PERSON'],
        ['Sir, my employee ID is missing from the Excel sheet.', 'employee-id'],
        ['offer letter kab milega sir', 'offer-letter'],
        ['I uploaded my documents but the status is still under review', 'documents'],
        ['My quiz is locked, what to do', 'tasks'],
        ['how do i pay the fees', 'pay-fee'],
        ['I paid via UPI but my dashboard is still locked', 'pay-fee'],
        ['is the internship free?', 'plans-fees'],
        ['unable to login to portal', 'login'],
        ["I didn't get any email from you", 'emails-not-received'],
        ['Sir please provide me the whatsapp group link of web development', 'whatsapp-group'],
        ['Respected Sir/Madam, I have completed all my tasks but have not received my internship certificate yet. Kindly look into it.', 'completion-certificate'],
        ['I am not able to upload my aadhaar card, it says invalid file format', 'documents'],
        // complaints@ on 25 Nov 2026, word for word apart from names: formal letters
        // and odd phrasings that went to a person before.
        ['Respected Sir/Madam, I am writing to kindly request you to provide me with my Employee ID. I would be extremely grateful if you could share this information at your earliest convenience.', 'employee-id'],
        ["I didn't got employee email id", 'employee-id'],
        // 25 Dec 2026, reworded: the email that is missing is the one with the ID,
        // so the answer must say that registering is what creates it.
        ['I am writing to inform you that the email with my Employee ID has not reached me yet. Could you please resend the details or tell me if you need any more information from my side to process this?', 'employee-id'],
        // Politeness must not hide the question: "consider me", and the "ma" left of "ma'am".
        ["Hello ma'am, my employee ID was not given to me, could you consider me and send it", 'employee-id'],
        ['I would like to enquire about the status of my Employee ID. It has not come so far, and I would appreciate it ' +
            'if you could assist me or say if additional details are needed from my end.', 'employee-id'],
        // 25 Dec 2026, reworded: free in the Google Form, a fee on the portal.
        ['Your portal is now asking me to pay a fee, but it was free when I registered from the Google form and I did not get an ID', 'google-form-free-but-portal-asks-fee'],
        ['Please provide my employee id , feel free to contact me if any further details are required.', 'employee-id'],
        ['I am unable to join the domain group using the invitation link provided. Could you please check the issue and help me get access to the group? If necessary, kindly share a new invitation link or guide me through the joining process.', 'whatsapp-link-reset'],
        ['when i open the whatsapp group link it says the link was reset', 'whatsapp-link-reset'],
        // The course certificates, once they had a checkout (27 Nov 2026). The
        // first is a WhatsApp report, reworded: eligible for all three, got none.
        ['I am eligible for all 3 certificates but I am not able to get any of them', 'course-certificate'],
        ['Nano degree is showing Claim It (Payment coming soon)', 'course-certificate'],
        ['I paid for my fellowship certificate yesterday, when will it be approved?', 'course-certificate'],
        ['how much is the expert certificate', 'course-certificate'],
        // Stipend, answered from the team's notice of December 2026. The first is
        // a complaints@ email from that month, word for word, held until then.
        ['When and how will I get my stipend? Can you explain the whole process?', 'stipend'],
        ['is this internship paid? do we get stipend?', 'stipend'],
        ['stipend kab milega sir', 'stipend'],
        // complaints@, December 2026, reworded: both words misspelt, and no saved answer came near.
        ['sir is it a stiphned intership', 'stipend'],
        ['stipened kab milega', 'stipend'],
        ['I have completed 6 months, when will I get my stipend?', 'stipend'],
        ['I have not completed 6 months, will I get stipend?', 'stipend'],
        ['how do I clear the interview for the stipend', 'stipend'],
        ['is 75% attendance compulsory', 'attendance'],
        // A college asking for an email, not the offer letter. The first is a
        // complaints@ email of December 2026, word for word without the names.
        ["Dear TEN Support Team, My college requires an official selection confirmation email from TEN's official email " +
            'domain, confirming my selection for the Artificial Intelligence Internship, to complete the internship approval ' +
            "process. The email can be addressed to me, as I need to submit a printed copy to my college's T&P Cell. I would " +
            'be grateful if the team could share it today, as tomorrow is the final submission deadline. Thank you for your support.',
        'selection-confirmation'],
        ['Sir please send selection confirmation mail, my college is asking', 'selection-confirmation'],
        ['Can you mail me a confirmation that I am doing this internship? My university needs it.', 'selection-confirmation'],
        // ...while the offer letter, even for a college, stays the offer letter.
        ['i have to submit my offer letter to my tnp department', 'offer-letter'],
        ['i got the selection email when will i get the offer letter', 'offer-letter'],
        // Every question before joining, in one email (complaints@, December 2026, reworded).
        ['I received the onboarding guidelines and want to confirm a few details. Could you confirm my role and share an ' +
            'offer letter with the start date, duration and weekly hours? Is there any mandatory fee at any stage? Is my ' +
            'role unpaid or is there a guaranteed stipend? What technical project would I work on, and is daily ' +
            'recruitment posting on my personal social media mandatory?', 'before-joining-questions'],
        // Asked to pay for a stipend internship: say which free plan can earn the stipend.
        ['I applied for the internship that has a stipend, but it asks me to choose a course and pay money',
            'stipend-internship-asks-to-pay'],
        ['how much is the fee for the 1 month plan', 'plans-fees'],
        ['is there any stipend for this internship', 'stipend'],
        ['Good morning, I didn\'t get my offer letter', 'offer-letter'],
        // Asked before joining (complaints@, December 2026, reworded).
        ['I am writing about the Software Internship program. Could you tell me which tech domains it offers?', 'domains-offered'],
        ['I registered for the software internship on Unstop and it shows I will get a stipend?', 'free-plan-and-stipend'],
        ['It shows free for 45 days, so is there a stipend if I select it?', 'free-plan-and-stipend']
    ])('%s', (text, key) => {
        expect(answerFor(text)).toBe(key);
    });
});

// Naming the domain pulled this question to the offer letter answer (25 Dec 2026, reworded).
test('asking when the Employee ID email will come gets an answer that says when', () => {
    const text = 'The Employee ID email for my AI/ML internship was not received. Can you check when I can expect to receive it?';
    expect(answerFor(text)).toBe('employee-id');
    expect(starters.find((a) => a.key === 'employee-id').answer).toMatch(/There is no waiting time/);
});

// The matched answer never mentioned the sheet, so it was held back (25 Dec 2026, reworded).
test('asking to be added to the Employee ID sheet gets an answer about the sheet', () => {
    const text = 'I looked in the Employee ID sheet and my name is not there. Please update my Employee ID in the sheet.';
    expect(answerFor(text)).toBe('employee-id');
    expect(starters.find((a) => a.key === 'employee-id').answer).toMatch(/not given out from a sheet/);
});

// Only the stipend answer went out for this one, and it named no amount (25 Dec 2026, reworded).
test('asking for the stipend amount and the work gets both answers', () => {
    const keys = (text) => match(text, starters).answers.map((a) => a.entry.key).sort();
    expect(keys('How much is the stipend, and what is the work I need to do')).toEqual(['daily-routine', 'stipend']);
    expect(keys('how much stipend will i get')).not.toContain('daily-routine');
    expect(starters.find((a) => a.key === 'stipend').answer).toMatch(/There is no fixed amount/);
});

// "Good morning" on its own line used to match an offer letter example.
test('a greeting does not decide the answer', () => {
    expect(answerFor('Good morning')).toBe('PERSON');
    expect(answerFor("Good morning, I didn't get my offer letter")).toBe('offer-letter');
});

// The general emails answer only says to check spam (25 Dec 2026, reworded).
test('a missing shortlisting email gets an answer about registering', () => {
    expect(answerFor('Good morning, I have not got the mail id for being shortlisted in the internship, could you please look into this')).toBe('shortlist-email-not-received');
    expect(answerFor('got shortlisted mail need my employee id')).toBe('employee-id');
    expect(answerFor('i did not receive any email')).toBe('emails-not-received');
});

// The nearest answers were about an empty repository or a wrong link (25 Dec 2026, reworded).
test('a task rejected for a private repository gets an answer about that', () => {
    const text = 'My task was rejected and the message says the GitHub repository is private or cannot be opened. I have made the repository public and checked it, but the rejection is the same. Please review my repository manually.';
    expect(answerFor(text)).toBe('task-rejected-repo-private');
    expect(answerFor('my task was rejected because the github repository is empty but my code is there')).toBe('task-rejected-repo-empty');
    expect(answerFor('how do i submit a rejected task again')).toBe('resubmit-rejected-task');
});

test('an offer letter that prints the wrong duration gets an answer, but an end date still goes to a person', () => {
    expect(answerFor('The duration on my offer letter is 45 days, but my plan is six months. Which one is correct?'))
        .toBe('offer-letter-duration-mismatch');
    expect(answerFor('My offer letter says 45 days but the end date is six months away')).toBe('PERSON');
    // Asking for the letter itself is still the offer letter question.
    expect(answerFor('When will I get my offer letter?')).toBe('offer-letter');
});

// Four questions in one email, one of them about the technology (26 Dec 2026, reworded).
test('duration, stipend, free documents and tech stack in one email get the before-joining answer', () => {
    const text = 'I was shortlisted for the software internship on Unstop. Before I finish onboarding, please confirm: ' +
        'is the duration three months? Does the stipend of 1,000 shown on Unstop apply to this role? Are the offer ' +
        'letter, employee ID and certificate free of cost? Which development tasks and technology stack will I work on?';
    expect(answerFor(text)).toBe('before-joining-questions');
    expect(answerFor('what technology stack will i use for the software development tasks')).toBe('before-joining-questions');
    const { answer } = starters.find((a) => a.key === 'before-joining-questions');
    expect(answer).toContain('no single technology stack');
    expect(answerFor('unstop says i will get a stipend')).toBe('free-plan-and-stipend');
});

test('the domains answer names exactly the domains open to new sign-ups', () => {
    const { SELECTABLE_DOMAIN_NAMES } = require('../../config/domains');
    const { answer } = require('../../services/supportDesk/starterAnswers').find((a) => a.key === 'domains-offered');
    const named = [...answer.matchAll(/^• ([^:]+):/gm)].map((m) => m[1]);
    expect(named.sort()).toEqual([...SELECTABLE_DOMAIN_NAMES].sort());
});

describe('a person answers', () => {
    test.each([
        // Where the portal contradicts itself today: any fixed answer is wrong for someone.
        'what is the criteria for LOR',
        'my name is wrong on the certificate',
        'I want to change my domain from web development to data science',
        // The same request without the word "change".
        'kindly remove my data science domain, i want only python',
        'i am assigned to two domains, remove me from the marketing domain',
        'there is a mistake in my domain assignment, i want to work only in the java domain',
        'What is the end date of my internship?',
        // Never a robot's call.
        'I want a refund',
        'Is this internship fake?',
        // A stipend that was due and has not come: a payment dispute, not the rules.
        'I completed my project but did not receive my stipend',
        'my stipend has not been credited',
        'I didn’t get my stipend for November',
        'stipend nahi mila abhi tak',
        'my stipend is still pending',
        // Nothing saved fits.
        'my laptop broke during the hackathon',
        'hello',
        // Job seekers asking for a referral, 25 Nov 2026: not an intern's Employee ID.
        'I am currently looking for internship opportunities. I kindly request you to share your Employee ID or referral details so that I can apply through the appropriate referral process.',
        // A question about which document to send instead: HR decides.
        'I do not have my latest semester marksheet available. Could you please advise me on what alternative document I can submit in its place, or if I can submit it at a later date?',
        // Which certificate? It could be the Letter of Completion or a course one.
        'when I click download on my certificate it says page not found',
        'I want a refund for my expert certificate'
    ])('%s', (text) => {
        expect(answerFor(text)).toBe('PERSON');
    });

    test('"working fine" is not about a fine', () => {
        expect(answerFor('my login was working fine yesterday but now unable to login')).toBe('login');
    });
});

describe('the matcher itself', () => {
    test('folds the ways students write one thing into one token', () => {
        for (const s of ['emp id', 'empid', 'employee no.', 'Employee ID', 'intern id']) {
            expect(tokens(s)).toEqual(['employeeid']);
        }
        expect(tokens('please sir kindly help')).toEqual([]);
    });

    test('two questions in one email get both answers', () => {
        const r = match('When will I get my offer letter? Also how do I mark attendance?', starters);
        expect(r.answers.map((a) => a.entry.key).sort()).toEqual(['attendance', 'offer-letter']);
    });

    test('a group that shows as full gets the answer about a full group, not only how to join', () => {
        const r = match('For web development community group is showing full and not able to join.', starters);
        expect(r.answers.map((a) => a.entry.key)).toContain('whatsapp-community-full');
    });

    test('no Employee ID and no way into the domain group gets an answer about both', () => {
        const r = match('Request for Employee ID and Tech Domain Group Access\n' +
            'My name and Employee ID are not listed in the onboarding spreadsheet yet. I am unable to join the specific ' +
            'tech domain group to view my tasks and start working. Could you please generate my Employee ID and share an ' +
            'active invite link or add me to the relevant tech domain group?', starters);
        const keys = r.answers.map((a) => a.entry.key);
        expect(keys).toContain('employee-id-and-domain-group');
        expect(keys).not.toContain('tasks-and-offer-letter');
    });

    test('a misspelt greeting or "how" does not hide the question', () => {
        expect(answerFor('Hallo hiw can i get an employee id?')).toBe('employee-id');
        // The greeting alone is not a question.
        expect(match('Hallo', starters).answers).toHaveLength(0);
    });

    test('"I have not received it" alone does not bring in the offer letter answer', () => {
        const r = match('What is the status of my Employee ID? I have not yet received it.', starters);
        expect(r.answers.map((a) => a.entry.key)).toEqual(['employee-id']);
    });

    test('a stricter threshold sends the borderline email to a person', () => {
        const text = 'Sir please provide me the whatsapp group link of web development';
        expect(match(text, starters, { threshold: 0.5 }).answers).toHaveLength(1);
        expect(match(text, starters, { threshold: 0.9 }).answers).toHaveLength(0);
    });

    test('every starter answer is found by its own question', () => {
        for (const s of starters) expect([s.key, answerFor(s.question)]).toEqual([s.key, s.key]);
    });
});

test('the course certificate answer quotes the checkout\'s prices and the 24-hour check', () => {
    const { CERT_PRICES } = require('../../config/payment');
    const { answer } = starters.find((s) => s.key === 'course-certificate');
    for (const price of Object.values(CERT_PRICES)) expect(answer).toContain('₹' + price);
    expect(answer).toContain('within 24 hours');
    // Its examples never echo onto the neighbouring certificate questions.
    expect(answerFor('how to download my certificate')).toBe('completion-certificate');
    expect(match('how can a company verify my certificate', starters).answers.map((a) => a.entry.key)).toEqual(['verify-certificate']);
});

test('the stipend answer is the team\'s notice: the four steps, the four domains and both attendance marks', () => {
    const { answer, personal } = starters.find((s) => s.key === 'stipend');
    for (const words of ['6-month tenure', 'Clear an interview', 'industry-level project', 'very good',
        'Software Development', 'AI / ML', 'Data Science', 'Cybersecurity', 'Attendance of 75% is compulsory',
        'Central Scrum', 'sending screenshots, does not count']) expect(answer).toContain(words);
    expect(personal).toContain('{{plan}}');
    // A question about joining gets the interview answer alone, not the stipend one beside it.
    expect(match('when is my interview', starters).answers.map((a) => a.entry.key)).toEqual(['interview']);
});

test('a student who already filled in the offer letter form is told how to check where the letter is', () => {
    expect(answerFor('I have submitted the offer letter form last week but still not got the letter')).toBe('offer-letter');
    const { answer } = starters.find((s) => s.key === 'offer-letter');
    for (const words of ['Already filled in a form?', 'missing or rejected', 'under review', 'spam folder']) expect(answer).toContain(words);
});

test('a name missing from the attendance sheet gets the attendance sheet answer first', () => {
    const r = match('Missing Name and Employee ID in Updated Attendance Sheet\n' +
        'I am an intern in the Artificial Intelligence domain. I have already completed my registration, received my ' +
        'Employee ID via email, and joined the group.\n' +
        'However, in the updated attendance sheet shared earlier today, neither my name nor my Employee ID is listed.\n' +
        'Could you please add my name and Employee ID to the updated attendance sheet so that I can mark my attendance?\n' +
        'Domain: Artificial Intelligence', starters);
    const keys = r.answers.map((a) => a.entry.key);
    expect(keys[0]).toBe('attendance-sheet-name-missing');
    expect(keys).not.toContain('domains-offered');
    // The Employee ID sheet and the attendance rules keep their own answers.
    expect(answerFor('my name is not in the employee id spreadsheet')).toBe('employee-id');
    expect(answerFor('my attendance is not marked')).toBe('attendance');
});

test('a registered intern asking for the offer letter gets that answer alone, not the tasks one', () => {
    const r = match('Request for Internship Offer Letter\n' +
        'I am an intern in the Artificial Intelligence domain. I have not received my internship offer letter yet. I ' +
        'received the selection email, completed my registration, and have my Employee ID. I am also in the official ' +
        'group and marking my attendance every day.\n' +
        'Could you please look into this and issue my offer letter at your earliest convenience? Please let me know if ' +
        'any additional action or document is required from my end.', starters);
    expect(r.sensitive).toBe(false);
    expect(r.answers.map((a) => a.entry.key)).toEqual(['offer-letter']);
    // Asking about both still gets the answer that covers both.
    expect(answerFor('what tasks do i have to do and where is my offer letter')).toBe('tasks-and-offer-letter');
});

test('asking when attendance starts for a later joining date gets the start date answer first', () => {
    const r = match('Attendance question\n' +
        'On the portal my internship joining date is next month, so from when should I start marking my attendance? ' +
        'I chose the 45 days internship, so will it be counted from that date, and will I get the certificate after ' +
        'finishing the tasks and the internship?', starters);
    expect(r.sensitive).toBe(false);
    expect(r.answers[0].entry.key).toBe('attendance-start-date');
    // How to mark it, and what to do each day, keep their own answers.
    expect(answerFor('how to mark attendance')).toBe('attendance');
    expect(answerFor('what is the joining date and reporting schedule')).toBe('daily-routine');
});

test('no Employee ID and confusing WhatsApp groups gets both answers', () => {
    const r = match('The Entrepreneurship Network shortlisted me but no employee id has come.\n' +
        'The whatapp groups are messy and I am confused about them.', starters);
    expect(r.sensitive).toBe(false);
    expect(r.answers.map((a) => a.entry.key).sort()).toEqual(['employee-id', 'whatsapp-groups-confusing']);
    expect(answerFor('there are too many whatsapp groups')).toBe('whatsapp-groups-confusing');
    expect(tokens('whatapp')).toEqual(tokens('whatsapp'));
    expect(tokens('what app do i use')).not.toContain('whatsapp');
    // Joining a group, and a broken link, keep their own answers.
    expect(answerFor('how to join the whatsapp group')).toBe('whatsapp-group');
    expect(answerFor('which whatsapp group should i join')).toBe('whatsapp-group');
    expect(answerFor('the whatsapp link is reset')).toBe('whatsapp-link-reset');
});

test('asking whether you have to pay for the internship gets the plans and fees', () => {
    expect(answerFor('Do I have to pay for the internship program at TEN?\nSent from my phone')).toBe('plans-fees');
    expect(answerFor('do i need to pay for this internship')).toBe('plans-fees');
    // The stipend, certificate and domain questions keep their own answers.
    expect(answerFor('why do i have to pay for an internship with stipend')).toBe('stipend-internship-asks-to-pay');
    expect(answerFor('do i have to pay for the certificate')).toBe('certificate-free');
    expect(answerFor('how do i pay the fee')).toBe('pay-fee');
    expect(answerFor('which internship programs do you offer')).toBe('domains-offered');
});

test('a form that needs an Employee ID from someone who has none gets the way to one', () => {
    const r = match('I got shortlisted. The form I am filling in has a mandatory Employee ID field.\n' +
        'I am a fresher and have no Employee ID. Can I write N/A there?', starters);
    expect(r.sensitive).toBe(false);
    expect(r.answers[0].entry.key).toBe('form-asks-for-employee-id');
    expect(answerFor('Shortlisted for the internship. While filling the application form, the Employee ID field is ' +
        'mandatory.\nI do not have one as I am a fresher. Is there another way to complete this mandatory field?'))
        .toBe('form-asks-for-employee-id');
    // Plain Employee ID and attendance form questions keep their own answers.
    expect(answerFor('i filled the google form but did not get employee id')).toBe('employee-id');
    expect(answerFor('how to fill the attendance form')).toBe('attendance');
});

test('several onboarding questions in one email get the answer that covers them all', () => {
    const r = match('I got selected through a job site and have some questions.\n' +
        '1. When do I get my employee ID?\n2. Is there an interview or selection process before I start?\n' +
        '3. Please confirm the internship start date.\n4. When will projects or technical tasks be assigned?\n' +
        '5. Can I choose my domain or is it assigned by the organization?\n' +
        '6. Please explain the complete procedure step by step, with onboarding, domain selection and daily tasks.', starters);
    expect(r.sensitive).toBe(false);
    expect(r.answers.map((a) => a.entry.key)).toContain('onboarding-questions');
    expect(answerFor('is there any interview')).toBe('interview');
    expect(answerFor('what should i do daily')).toBe('daily-routine');
    expect(answerFor('what domains are available')).toBe('domains-offered');
});

test('a student who starts with their name still gets the answer to their question', () => {
    expect(answerFor("My name is Asha Verma and i haven't recieved my employee ID yet")).toBe('employee-id');
    expect(answerFor('Hello, my name is Asha, I have not received my employee id')).toBe('employee-id');
    expect(tokens('my name is asha verma and i have no employee id')).toEqual(tokens('i have no employee id'));
    // A name that is missing or wrong is the question itself.
    for (const t of ['my name is not in the attendance sheet and i cannot mark it', 'my name is missing and i cannot mark attendance',
        'my name is wrongly printed and i need it fixed']) {
        expect(tokens(t)).toContain('nam');
    }
    expect(answerFor('my name is not in the attendance sheet')).toBe('attendance-sheet-name-missing');
    expect(match('my name is wrong and i need it corrected', starters).sensitive).toBe(true);
});

test('a full domain group is answered, with a group to join meanwhile', () => {
    // complaints@, December 2026, reworded.
    const r = match('I have joined, but my employee ID is not listed in the shared spreadsheet. Also, the AI/ML WhatsApp ' +
        'group is full. Could you help me with my employee ID and tell me how to join the AI/ML team?', starters);
    expect(r.sensitive).toBe(false);
    expect(r.answers.map((a) => a.entry.key)).toContain('employee-id-and-domain-group');
    for (const key of ['employee-id-and-domain-group', 'whatsapp-community-full']) {
        expect(starters.find((e) => e.key === key).answer).toContain('SWAT');
    }
    expect(answerFor('my name is not in the employee id spreadsheet')).toBe('employee-id');
});

test('asking where to submit the joining screenshots gets that answer', () => {
    const r = match('I marked my attendance and updated my LinkedIn profile, but the Web Development WhatsApp group is full. ' +
        'Please share another group link and guide me on where to submit my attendance and LinkedIn screenshots.', starters);
    expect(r.sensitive).toBe(false);
    expect(r.answers.map((a) => a.entry.key)).toContain('joining-screenshots');
    expect(answerFor('does sending a screenshot count as attendance')).toBe('attendance');
    expect(answerFor('why is a screenshot required when i submit a task')).toBe('task-screenshot');
});

test('a subject that opens with "Message regarding" or "non-receipt of" is matched on what follows', () => {
    // The subject was the whole email: complaints@, December 2026, reworded.
    expect(answerFor('Message regarding not getting the employee id.\n')).toBe('employee-id');
    expect(answerFor('Regarding non-receipt of employee ID')).toBe('employee-id');
    expect(answerFor('Mail about non receipt of offer letter')).toBe('offer-letter');
    // Mid-sentence, the message is what the student is asking about.
    expect(tokens('i got no message about the interview')).toContain('messag');
    expect(tokens('i did not get the email regarding my shortlisting')).toContain('email');
});

test('no Employee ID for several programs gets the one-ID, two-domains answer', () => {
    // The subject was the whole email: complaints@, December 2026, reworded.
    const r = match("I didn't recieved the employee id yet for 3-Month Python Developer Internship Program, 3-Month " +
        'Project-Based Java Developer Internship Program and 3-Month Project-Based DevOps Internship Program. Please send it fast.\n', starters);
    expect(r.sensitive).toBe(false);
    expect(r.answers.map((a) => a.entry.key)).toContain('several-programs');
    expect(answerFor('how many domains can i choose')).toBe('several-programs');
    // One program, and the list of domains, keep their own answers.
    expect(answerFor('i did not receive my employee id for the python internship')).toBe('employee-id');
    expect(answerFor('what domains are available')).toBe('domains-offered');
    expect(answerFor('which internship programs do you offer')).toBe('domains-offered');
});

test('a student who filled in a form and still has no Employee ID is told the form does not create one', () => {
    const { match: find } = require('../../services/supportDesk/matcher');
    const list = require('../../services/supportDesk/starterAnswers').map((a) => ({ ...a, _id: a.key }));
    for (const text of [
        'I have not got my employee id till now. I even filled the required form',
        'No Employee ID yet, and I have already filled the required form',
        'I filled the form but I have not got my employee id'
    ]) {
        const { answers } = find(text, list);
        expect(answers.map(({ entry }) => entry.key)).toEqual(['employee-id']);
        expect(answers[0].entry.answer).toMatch(/A Google Form does not create an Employee ID/);
    }
});

// "No saved answer fits" is not enough for these: Gemini then answers, and it
// cannot change an account. They must be held for a person, as "change my
// domain" already is.
test.each([
    'kindly remove my data science domain, i want only python',
    'i am assigned to two domains, remove me from the marketing domain',
    'there is a mistake in my domain assignment, i want to work only in the java domain'
])('dropping a domain is held for a person: %s', (text) => {
    expect(match(text, starters).sensitive).toBe(true);
});

test('a question about domain tasks or groups is still answered', () => {
    expect(match('how do i open my domain tasks', starters).sensitive).toBe(false);
    expect(match('i was added to the wrong domain group', starters).sensitive).toBe(false);
});
