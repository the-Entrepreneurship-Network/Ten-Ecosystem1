'use strict';

/**
 * The help desk's first answers, written from what the portal actually does
 * (checked against the code on 23 Nov 2026; the course certificates on 27 Nov,
 * when they got a working checkout). HR edits them on the Help Desk page; an
 * edited one is never overwritten by a later release.
 *
 * Deliberately NOT answered here, so they reach a person: the Letter of
 * Recommendation (its rules differ between pages), fines, name corrections,
 * changing domain or plan, and refunds.
 *
 * The stipend answer is the team's own stipend and attendance notice
 * (December 2026), not what the pages say: the hiring post on the tasks page
 * still promises pay from day one.
 *
 * `answer` goes to anyone. `personal`, when present, goes instead to a
 * registered student Gmail verified, filled in from their account
 * (services/supportDesk/facts.js lists the {{placeholders}}).
 */

// The course certificate prices, from the one setting the checkout uses.
const { CERT_PRICES } = require('../../config/payment');

// The team's stipend and attendance notice (December 2026), written as a reply:
// the way to the stipend first, then what stops it.
const STIPEND = 'This is a free internship, and interns who do well can earn a stipend. There is no fixed amount, and it is ' +
    'not guaranteed. Here is how to earn it:\n' +
    '1. Have a 6-month tenure (the 6 Months plan).\n' +
    '2. Clear an interview. You need deep, standard knowledge of these domains: Software Development, AI / ML, ' +
    'Data Science and Cybersecurity. We have cut the list to just these four, so they can really be learned ' +
    'within a 6-month tenure.\n' +
    '3. If the interviewer is impressed, you get a real, industry-level project.\n' +
    '4. If your work on that project is very good, you get the stipend. If it is not, there is no stipend.\n\n' +
    'Attendance of 75% is compulsory. A day counts only when both are marked: your own attendance form, and ' +
    "your coordinator's attendance, which is marked only when you join the Central Scrum. Filling in only the " +
    'form, or sending screenshots, does not count. Below 75% there is no certificate and no LOR, the internship ' +
    'is not valid, and there is no stipend, even with a 6-month tenure.\n\n' +
    'Is your tenure shorter than 6 months? We are working on a way to extend it, and will share it with everyone soon.\n\n' +
    'So the stipend is in your hands: join the Central Scrum, build deep knowledge, and do your best work on every task.';

module.exports = [
    {
        key: 'employee-id',
        question: 'How do I get or find my Employee ID?',
        examples: [
            'what is my employee id', 'i did not get my employee id', 'emp id not received', 'where can i find my emp id',
            'i forgot my employee id', 'how to get employee id', 'employee id kaise milega', 'mera employee id kya hai',
            'intern id not showing', 'lost my ten id', 'seeking employee id', 'i didn\'t got employee id',
            'please share my employee id', 'kindly provide my employee id', 'not yet received my employee id',
            'i didn\'t get employee id till now', 'still no employee id', 'did not receive employee id yet',
            'please generate my employee id', 'assign me a new employee id', 'kindly generate employee id for my internship',
            'i filled the google form but did not get employee id', 'request for employee id', 'could you please share my employee id to complete my onboarding', 'i joined as an intern please share my employee id',
            'i am shortlisted please provide my employee id', 'got shortlisted by the entrepreneurship network but no employee id came', 'got shortlisted mail need my employee id',
            'i joined the group and filled the google form when will i get my employee id', 'when will i get my employee id',
            'employee id is not in the shared documents', 'employee id not mentioned in my documents', 'i have recently joined please provide my employee id', 'need employee id to get my offer letter and documents', 'i was selected on unstop but did not get employee id', 'selected for internship on unstop where is my employee id', 'applied on unstop got selected no employee id or offer letter', 'shortlisted on unstop what to do next', 'selected through internshala but no employee id', 'i do not know what my employee id is', 'i didn\'t get my employee i\'d', 'did not get employee i\'d', 'my employee i\'d not received',
            'i didn\'t get employe id', 'didnt get employe id', 'employe id not received', 'i dont have my employe id', 'no employe id yet', 'i didnt get any employee id so far', 'have not received any employee id so far',
            'should i continue attendance while waiting for my employee id', 'can i do tasks before i get my employee id', 'do i mark attendance without employee id', 'cannot request offer letter without employee id', 'my name is not in the employee id spreadsheet', 'filled the employee id generation form but no id', 'name not appearing in employee id sheet', 'i checked the employee id spreadsheet but could not find my employee id', 'shortlisted through internshala could not find my id in the spreadsheet', 'please verify my onboarding details and provide my employee id',
            'employee id form response recorded but no id', 'please verify my employee id form submission',
            'i am new here please provide my employee id', 'got your email from the group please give me employee id', 'there was a list of employee ids but my name was not there', 'my name is not on the employee id list', 'following up on my onboarding i have not received my employee id', 'update on when i will get my employee id', 'still waiting for my employee id after onboarding',
            'i am a student of internship i don\'t get employe i\'d', 'i don\'t get employe i\'d please provide', 'please provide employe i\'d as soon as possible', 'intern student no employe i\'d',
            'i have joined the software internship but not received my employee id', 'joined the internship today kindly help me get my employee id', 'good morning i joined the tech internship no employee id yet', 'kindly please help me get my employee id', 'joined date today domain software please give employee id',
            'i have offer mail but employee id is not given in spreadsheet', 'got offer mail please provide employee id to attend internship', 'employee id not given in spread sheet', 'my employee id is not in the spread sheet please provide', 'received offer email but no employee id for internship',
            'the onboarding forms are asking for my employee id', 'how to proceed with onboarding without an employee id', 'shortlisted through unstop kindly provide my employee id and guide onboarding', 'onboarding form needs employee id but i do not have one', 'want to complete internship onboarding but no employee id',
            'i didn\'t get my employment id yet', 'please assign my employment id asap', 'employment id not received', 'when will i get my employment id', 'kindly assign employment id', 'got shortlisted but did not get any employment id to fill attendance form', 'shortlisted for employment no employment id for attendance form',
            'i want to create a employee id', 'how to create employee id', 'create my employee id', 'i want to make an employee id', 'where do i create my employee id', 'want to generate employee id',
            'my domain is not in the employment id form', 'data science not available in employee id form', 'cannot select my domain in the employee id form',
            'no others option in employment id form domain list', 'employee id form does not have my domain how to proceed', 'alternative way to get employee id my domain is missing',
            'added to the onboarding whatsapp group but no employee id', 'could not find my employee id in the provided spreadsheet', 'recently joined the internship please share my employee id at the earliest', 'qualified for the internship and got a task but no employee id', 'do i need any additional steps to receive my employee id',
            'i didnt receive my id yet', 'did not receive my id yet', 'i have not received my id', 'still not received my id', 'my id not received yet', 'when will i get my id',
            'what is the status of my employee id', 'employee id status', 'any update on my employee id status', 'checking the status of my employee id', 'do you need any additional details for my employee id',
            'the email containing my employee id is not yet received', 'the email with my employee id has not reached me',
            'please resend my employee id details', 'please resend the email with my employee id', 'do you need more information from me for my employee id',
            'i have not received my employee id email', 'when can i expect my employee id email', 'employee id email has not come yet when to expect it',
            'employee id email for the ai ml internship not received', 'employee id email for my internship not received', 'employee id not received for the python internship', 'did not get employee id for the java internship',
            'kindly update my employee id in the sheet', 'my employee id is not updated in the sheet',
            'my employee id is not in the excel sheet', 'employee id not in excel sheet', 'my name is not in the excel sheet',
            'no employee id till now i even filled the required form', 'filled the form but no employee id', 'filled the required form still no employee id till now',
            'i submitted the form but my employee id has not come', 'no employee id even after filling the form'
        ],
        answer: 'You get your Employee ID the moment you register. It looks like TEN/WEB/1005, and you will find it in ' +
            'your welcome email and at the top of your dashboard. There is no waiting time: if no email with your ' +
            'Employee ID has come, either you are not registered on the portal yet or the email went to another folder.\n\n' +
            'Employee IDs are not given out from a sheet or a list, so your name missing from one does not mean anything is ' +
            'wrong, and there is nothing to update there.\n\n' +
            'Already filled in a form? A Google Form does not create an Employee ID, however long you wait. Only registering ' +
            'on the portal does.\n\n' +
            'Not registered yet? Register here: {{registerUrl}}\n\n' +
            'Selected on Unstop, Internshala or another job site? That does not register you here, so you still need to ' +
            'register at the link above with the same email address to get your Employee ID.\n\n' +
            'Attendance, tasks and the offer letter request are all done on your dashboard, so they start once you ' +
            'have registered: register first, then mark your attendance from that day on.\n\n' +
            "Already registered but can't find it? Sign in with your email address at {{loginUrl}}, and it is at the top of your dashboard.",
        personal: 'Your Employee ID is {{employeeId}}. You can also see it at the top of your dashboard after signing in at {{loginUrl}}.'
    },
    {
        key: 'dashboard',
        question: 'Where is my dashboard and how do I open it?',
        examples: [
            'where is my dashboard', 'how can i find my dashboard', 'how to open student dashboard', 'dashboard not found',
            'where is the intern dashboard', 'dashboard kaha hai', 'how to go to my dashboard', 'dashboard link',
            'how can i access my dashboard', 'where can i access my dashboard', 'how do i log in to my dashboard',
            'how to access student portal', 'where do i sign in'
        ],
        answer: 'Your dashboard opens as soon as you sign in. Go to {{loginUrl}} and sign in with your email address or ' +
            'your Employee ID and the password you chose when you registered.\n\n' +
            'On the dashboard you will find your Employee ID at the top, "Mark Today\'s Attendance", your coordinator, ' +
            'the Task Journey and My Documents. On a phone, open the menu at the top to see all the pages.'
    },
    {
        key: 'register',
        question: 'How do I register for the internship?',
        examples: [
            'how to register', 'how can i join the internship', 'how to apply for the internship', 'registration process',
            'i want to join', 'how to enroll', 'registration kaise kare', 'where is the registration form',
            'i am interested', 'interested in the internship', 'i am interested in joining',
            'i want to join the ui ux design internship please send details', 'send me the internship details and whatsapp group link', 'i want to join please share details and group link'
        ],
        answer: 'You can register here: {{registerUrl}}\n\n' +
            'Choose "Student", pick your domain and your plan, and submit the form. Your Employee ID is created straight ' +
            'away and sent to you in your welcome email.\n\n' +
            'The 45 Days, 3 Months and 6 Months plans are free. The fast-track plans have a fee: 1 Week ₹2000, ' +
            '15 Days ₹1500 and 1 Month ₹1000.'
    },
    {
        key: 'resume-upload',
        question: 'My resume will not upload when I register',
        examples: [
            'getting error while uploading the resume', 'resume upload not working', 'when i am trying to upload the resume it is not responding',
            'resume is not uploading', 'unable to upload my resume', 'resume upload failed', 'cv upload error during registration',
            'stuck on uploading resume', 'resume upload nahi ho raha',
            'resume not uploading in the final step of registration', 'registration resume upload says could not reach the server',
            'cannot create portal account because resume will not upload', 'resume pdf upload fails on android chrome',
            'suggest an alternative way to complete registration resume not uploading'
        ],
        // 26 Nov: the upload gave up after a flat minute, which cut off a few-MB
        // file on mobile data; it now waits in proportion to the file. Deploys
        // also no longer reinstall packages under the running site.
        // 4 Dec: on Android, a PDF picked straight from Drive or WhatsApp could
        // fail as "Could not reach the server"; the form now reads it first.
        answer: 'Please try the upload once more at {{registerUrl}}. It now waits longer on a slow connection, so ' +
            'keep the page open while it says "Uploading resume PDF...". On a phone, a PDF chosen straight from ' +
            'Google Drive or WhatsApp now uploads too; if the form says your phone could not open the file, download ' +
            'the PDF to your phone first and choose it again.\n\n' +
            'The resume must be a PDF file (its name ends in .pdf) and under 5MB. A Word file or a photo will not ' +
            'upload: open it in Word, Google Docs or Canva and save or download it as PDF first.\n\n' +
            'If it still fails, reply with the exact message you see under the upload box (a screenshot is best) ' +
            'and the size of the file.'
    },
    {
        key: 'login',
        question: "I can't log in to the portal",
        examples: [
            "i can't login", 'unable to login', 'login not working', 'how to login to the student portal',
            'login nahi ho raha', 'which id should i use to login', 'my account is locked', 'login page link'
        ],
        answer: 'Sign in at {{loginUrl}} with your email address or your Employee ID (for example TEN/WEB/1005), and the ' +
            'password you chose when you registered. Your Member ID (TEN-STU-…) does not work for signing in.\n\n' +
            'After 5 wrong passwords the account locks for 15 minutes, so wait a little and try again. If you have ' +
            'forgotten your password, use "Forgot password?" on the sign-in page.',
        personal: 'Sign in at {{loginUrl}} with this email address or your Employee ID, {{employeeId}}, and the password ' +
            'you chose when you registered.\n\n' +
            'After 5 wrong passwords the account locks for 15 minutes, so wait a little and try again. If you have ' +
            'forgotten your password, use "Forgot password?" on the sign-in page.'
    },
    {
        key: 'invalid-employee-id',
        question: 'Signing in says "Invalid Employee ID" or "No portal account has this Employee ID"',
        examples: [
            'invalid employee id error', 'access denied invalid employee id', 'login says invalid employee id',
            'it shows invalid employee id when i sign in', 'my employee id is not working for login',
            'employee id from my offer letter does not work', 'no portal account has this employee id',
            'employee id not accepted on the login page', 'sign in says employee id is invalid',
            'sign in says invalid employee id', 'my employee id shows invalid', 'dashboard login says access denied',
            'employee id not accepted at sign in', 'getting access denied when i sign in'
        ],
        answer: 'That message means no portal account has the ID you typed. The Employee ID on an offer letter or a ' +
            'WhatsApp message is not always the one the portal gave you.\n\n' +
            'Sign in at {{loginUrl}} with the email address you registered with instead, and your password. Your portal ' +
            'Employee ID (like TEN/WEB/1005) is in your welcome email and at the top of your dashboard. If you have ' +
            'forgotten your password, use "Forgot password?" on the sign-in page.\n\n' +
            'Not registered on the portal yet? Register at {{registerUrl}} with your email address, and you get your ' +
            'Employee ID straight away.',
        personal: 'Please sign in at {{loginUrl}} with this email address, or with your portal Employee ID, ' +
            '{{employeeId}}, and your password. The ID on an offer letter or a WhatsApp message is not always the ' +
            'one the portal gave you. If you have forgotten your password, use "Forgot password?" on the sign-in page.'
    },
    {
        key: 'login-loop',
        question: 'It says login successful, then sends me back to the login page',
        examples: [
            'login successful then back to login page', 'it shows login successfully then again i come back to the login page',
            'after login it goes back to the login page', 'logged in but redirected to login again', 'access granted then login page again',
            'dashboard does not open after login it goes back', 'login loop', 'keeps sending me back to the sign in page',
            'sign in works but the dashboard does not open', 'login hone ke baad phir se login page aa jata hai'
        ],
        // Fixed on 26 Nov: an account whose internship registration never
        // finished is now told so at sign-in, and can register again with the
        // same email and password (see /login and registerUser).
        answer: 'That happens when an account was created but its internship registration did not finish, so there ' +
            'is no dashboard to open yet. Please sign in once more at {{loginUrl}}: the page now tells you what to do.\n\n' +
            'If you registered for the internship with a different email, sign in with your Employee ID instead. If ' +
            'not, register again at {{registerUrl}} with the same email and the same password. Your registration will ' +
            'finish and you will get your Employee ID straight away.\n\n' +
            'If it still sends you back, open the portal in Chrome (not inside Gmail or WhatsApp, and not in an ' +
            'incognito window) and reply to this email with a screenshot.',
        personal: 'Please sign in with your Employee ID, {{employeeId}}, at {{loginUrl}} instead of your email address. ' +
            'If it still sends you back, open the portal in Chrome (not inside Gmail or WhatsApp, and not in an ' +
            'incognito window) and reply to this email with a screenshot of what you see.'
    },
    {
        key: 'signed-in-on-another-device',
        question: 'It says my account was signed in from another device or browser',
        examples: [
            'your account was logged in from another device or browser', 'concurrent logins are restricted for security',
            'error says i am logged in from another device', 'task not submitting because logged in on another device',
            'i logged out on my phone but my laptop still says another device', 'cannot submit my task it says logged in from other device',
            'account signed in later on another device', 'logged in on two devices error'
        ],
        answer: 'Your account works on one device or browser at a time: the newest sign-in is the one that stays active. If ' +
            'you sign in on your phone, your laptop is signed out, and logging out on the phone does not bring the laptop back.\n\n' +
            'On the device you want to use:\n' +
            '1. If you were filling in a form, copy your links and notes somewhere safe first.\n' +
            '2. Log out on that device, then sign in again at {{loginUrl}}.\n' +
            '3. Submit your task again, and do not sign in on another device until it is submitted.\n\n' +
            'If you did not sign in anywhere else, someone may know your password: change it with "Forgot password?" on the sign-in page.'
    },
    {
        key: 'password-reset',
        question: 'I forgot my password',
        examples: [
            'forgot password', 'reset my password', 'password bhool gaya', 'how to change my password',
            'password reset link not received', 'i lost my password', 'change my portal password'
        ],
        answer: 'On the sign-in page ({{loginUrl}}), click "Forgot password?" under the password box and enter the email ' +
            'address you registered with. You will get an email with a link to set a new password. The link works for ' +
            '1 hour, and the new password needs at least 8 characters.\n\n' +
            "If the email doesn't arrive, check your Spam and Promotions folders. We send at most 2 reset emails to an " +
            'address in 24 hours, so please don\'t request it many times.'
    },
    {
        key: 'plans-fees',
        question: 'What are the plans and fees?',
        examples: [
            'what is the fee', 'is the internship free', 'how much does the internship cost', 'fees for 1 month internship',
            'which plans are free', 'kitna fee hai', 'is there any registration fee', 'price of the internship plans', 'fast track fee',
            'are there any registration or training charges', 'is there any hidden charge for this internship', 'do i have to pay anything to join',
            'do i have to pay for the internship', 'do i have to pay for your internship program', 'do i need to pay for this internship program',
            'is the internship program paid or do i join for free'
        ],
        answer: 'The 45 Days, 3 Months and 6 Months plans are free.\n\n' +
            'The fast-track plans have a one-time fee: 1 Week ₹2000, 15 Days ₹1500 and 1 Month ₹1000. They come with ' +
            'extras such as coins and the Career Studio.\n\n' +
            'You choose your plan when you register: {{registerUrl}}',
        personal: 'You are on the {{plan}} plan. {{feeStatus}}\n\n' +
            'For reference: the 45 Days, 3 Months and 6 Months plans are free, and the fast-track plans cost ₹2000 ' +
            '(1 Week), ₹1500 (15 Days) and ₹1000 (1 Month).'
    },
    {
        key: 'pay-fee',
        question: 'How do I pay the fee, and when is my payment approved?',
        examples: [
            'how to pay the fee', 'i paid but my dashboard is still locked', 'payment done but not approved', 'utr submitted',
            'where do i pay', 'how to make the payment', 'how long does payment approval take', 'i have paid the fees',
            'upi payment not updated'
        ],
        answer: 'When you sign in on a fast-track plan, a payment screen opens with a UPI QR code for your exact fee. Pay ' +
            'with any UPI app, then type the UPI transaction ID (UTR) into that screen and press "Submit UTR for HR Approval".\n\n' +
            'Our team checks each payment by hand, usually within 24 hours, and your dashboard opens as soon as it is ' +
            'approved. If a payment is not approved, the screen shows the reason and you can submit again.',
        personal: '{{feeStatus}}'
    },
    {
        key: 'certificate-free',
        question: 'Is the internship certificate free?',
        examples: [
            'is the certificate free', 'do i need to pay for the certificate', 'is the completion certificate free of charge',
            'certificate fee', 'do we have to pay any fee to receive the internship completion certificate',
            'certificate ke liye paisa dena hoga', 'is there any charge for the certificate'
        ],
        answer: 'Yes. Your Letter of Completion (your internship certificate) and your offer letter are free on every ' +
            "plan, including the free ones. You don't pay anything to receive them.\n\n" +
            'The only certificates with a price are the optional course certificates (Expert ₹' + CERT_PRICES.expert +
            ', Nano Degree ₹' + CERT_PRICES.nano_degree + ' and Fellowship ₹' + CERT_PRICES.fellowship + '), which you ' +
            'choose to get separately on My Certificates.'
    },
    {
        key: 'course-certificate',
        question: 'How do I get my Expert, Nano Degree or Fellowship certificate?',
        examples: [
            'how to get the expert certificate', 'how do i get the nano degree certificate', 'fellowship certificate kaise milega',
            'how to claim my course certificate',
            'i am eligible for all three certificates but could not get any of them',
            'expert certificate unlocked but i cannot download it', 'nano degree shows claim it payment coming soon',
            'i paid for the expert certificate when can i download it', 'i paid for the nano degree but it is not approved yet',
            'i paid for the fellowship certificate when will it be approved', 'i paid for the expert certificate but it still says verifying',
            'what is the price of the expert certificate', 'how much is the nano degree certificate',
            'how to become eligible for the fellowship certificate'
        ],
        answer: 'These are the optional course certificates. You earn them from your progress in the Task Journey:\n' +
            '- Expert: 30% of your tasks approved. ₹' + CERT_PRICES.expert + '.\n' +
            '- Nano Degree: 70% of your tasks approved. ₹' + CERT_PRICES.nano_degree + '.\n' +
            '- Fellowship: 70% of your tasks approved and a place in the top 10% of interns in your domain. ₹' +
            CERT_PRICES.fellowship + '.\n\n' +
            'Open My Certificates from your dashboard. An earned certificate has a "Get your certificate" button. It ' +
            'shows what the certificate gives you, then a UPI QR code for the exact amount. Pay with any UPI app and type ' +
            'the 12-digit UPI reference number (UTR) into the box.\n\n' +
            'We check every payment within 24 hours and email you when it is approved. The Download button then opens on ' +
            'My Certificates. If you have already paid, do not pay again: the card says "Payment submitted — verifying" ' +
            'until it is approved.'
    },
    {
        key: 'completion-certificate',
        question: 'When will I get my internship certificate (Letter of Completion)?',
        examples: [
            'when will i get my certificate', 'how to get the completion certificate', 'letter of completion',
            'certificate not received', 'internship certificate kab milega', 'i completed my internship where is my certificate',
            'how to download my certificate', 'when will my certificate come',
            'i have completed all my tasks but not received my certificate'
        ],
        answer: 'Your Letter of Completion is issued after your internship ends, once all your weekly tasks in the Task ' +
            'Journey are approved and your attendance is above 75%. It is emailed to you as a PDF and also appears in ' +
            'My Documents, under the My Documents tab, where you can download it any time.\n\n' +
            'If your internship has ended and you have finished everything, open My Documents and use "Apply Now" next ' +
            'to the Letter of Completion.',
        personal: '{{completionStatus}}\n\n' +
            'The letter is emailed to you as a PDF and also appears in My Documents, under the My Documents tab.'
    },
    {
        key: 'offer-letter',
        question: 'When will I get my offer letter?',
        examples: [
            'when will i get my offer letter', 'offer letter not received', 'how to get the offer letter', 'offer letter kab milega',
            'i uploaded my documents but got no offer letter', 'joining letter', 'where can i download my offer letter',
            'when can i expect to receive my official offer letter', 'i got the selection email when will i get the offer letter',
            'please share my official offer letter', 'by when will the offer letter come', 'i am selected for the internship please send offer letter',
            'i have not got the offer letter mail please send my offer letter', 'offer letter mail not received', 'please send me my offer letter',
            'i have filled the offer letter form how much time to get the letter', 'how long does the offer letter take',
            'filled the offer letter form when will i get it', 'i filled the offer letter form but till now i have not received it', 'i submitted the offer letter form but have not got it', 'how many days for offer letter after filling form',
            'completed the required form but not received offer letter or joining letter', 'please share my offer letter and joining letter',
            'request for offer letter and joining letter', 'not yet received my offer letter or joining letter', 'kindly share my joining letter',
            'offer letter and joining letter not received after filling the form',
            'is it mandatory to upload documents for the offer letter', 'can i get the offer letter without documents',
            'is there any alternative to uploading documents for offer letter', 'documents compulsory for offer letter',
            'which documents are needed for the offer letter', 'offer letter without marksheet',
            'where will i find my offer letter', 'i have to submit my offer letter to my tnp department',
            'offer letter needed for college tnp', 'where is my offer letter on the portal',
            'i didn\'t get my offer letter', 'i did not get my offer letter', 'good morning i didn\'t get my offer letter',
            'request for internship offer letter', 'i have not received my internship offer letter yet',
            'completed my registration and have my employee id but no offer letter',
            'please issue my offer letter at your earliest convenience', 'is any action or document required from my end for the offer letter'
        ],
        answer: 'Your offer letter is not sent automatically when you join. Register first if you have not yet, at ' +
            '{{registerUrl}} (being selected on a job site or joining a WhatsApp group does not register you), then ' +
            'sign in at {{loginUrl}}.\n\n' +
            'Your offer letter is issued after you upload your address proof and latest college marksheet under ' +
            'My Documents → Upload Documents, and HR approves them. It is then emailed to you as a PDF, and you can ' +
            'download it any time in My Documents, under the My Documents tab. The portal does not issue a separate ' +
            'joining letter: the offer letter is the letter it issues. Both documents are required, and there is no ' +
            'other way to get the offer letter in the portal; any government ID (Aadhaar, passport or voter ID) works ' +
            'as address proof, and each file must be a PDF of up to 25 MB.\n\n' +
            'Already filled in a form? A form does not send the letter by itself. Open My Documents and check both ' +
            'documents: if one is missing or rejected, upload it again; if they are under review, there is nothing more ' +
            'to do until HR approves them. If they are approved and the letter is not in your inbox or spam folder, ' +
            'reply with a screenshot of that page.',
        personal: '{{offerLetterStatus}}'
    },
    {
        // A college asking for an email, not a letter. The confirmation is the student's
        // own account (facts.js), sent only to the registered, Gmail-verified address.
        key: 'selection-confirmation',
        question: 'My college needs an email from TEN confirming my selection.',
        examples: [
            'my college requires an official selection confirmation email from your official email domain',
            'please send a selection confirmation email for my college', 'selection confirmation mail for college',
            'need an email confirming my selection for the internship for my college',
            'my college t&p cell needs a confirmation mail from ten', 'tnp cell needs selection mail from company email id',
            'internship confirmation email for college approval', 'please confirm my selection by email for my college',
            'send me a mail that i am selected for the internship', 'email confirming that i am selected',
            'college needs proof of selection from the company official mail id',
            'selection confirmation mail required for internship approval in college',
            'need official email from ten confirming my internship for the placement cell',
            'can you send an email to confirm my internship selection', 'university needs email confirmation of my internship selection',
            'college ko selection confirmation mail chahiye', 'confirmation mail bhejo college ke liye',
            'selection mail chahiye college me submit karna hai'
        ],
        answer: 'We confirm a selection by email, from this address (TEN\'s official email), to the email address ' +
            'registered for the internship, once the offer letter is issued. Please write to us from that address and ' +
            'we will reply with your selection confirmation, ready to print. Your offer letter, emailed to you and in ' +
            'My Documents, also confirms your internship, and anyone can check a TEN document at {{verifyUrl}}.',
        personal: '{{selectionConfirmation}}'
    },
    {
        key: 'induction-recording',
        question: 'I missed the induction session. Is there a recording?',
        examples: [
            'i missed the induction webinar please share the recording', 'could not attend the induction session',
            'induction meeting recording', 'missed today\'s internship meeting', 'where is the induction video',
            'i could not join the orientation session', 'please share webinar recording', 'induction session video link'
        ],
        answer: 'The induction session is recorded. Sign in to your dashboard and open Guidelines: under Onboarding ' +
            'Documents you will find the Induction Video (start from the 10-minute mark), the Induction PDF and the ' +
            'Instructions Document. They cover everything from the session, so you do not need to attend it again.'
    },
    {
        key: 'offer-letter-download-fails',
        question: 'The Download Offer Letter button is not working, the download fails.',
        examples: [
            'not able to download offer letter', 'offer letter download not working', 'download offer letter button not working',
            'offer letter download fails', 'offer letter shows 404', 'offer letter not opening', 'cannot download my offer letter',
            'offer letter download nahi ho raha', 'download fails to initiate offer letter'
        ],
        answer: 'The Download Offer Letter button in My Documents had a fault that stopped the file from opening. It is ' +
            'fixed now. Sign in, open My Documents and press Download Offer Letter again; you can also download it from the ' +
            'Offer Letter row under the My Documents tab. If your documents are still under review, the button appears ' +
            'once HR approves them.'
    },
    {
        key: 'new-intern-employee-id-and-offer-letter',
        question: 'I am a new intern and have not received my Employee ID or my offer letter.',
        examples: [
            'i have not received my offer letter and employee id', 'new candidate no offer letter and no employee id',
            'not received offer letter and employee id yet kindly guide', 'selected in december hiring no offer letter or employee id',
            'how do i get my employee id and offer letter', 'neither employee id nor offer letter received',
            'offer letter and employee id both not received', 'i joined the internship but got no employee id and no offer letter',
            'i joined the whatsapp group but have not received my employee id or offer letter', 'joined the official whatsapp group no employee id and offer letter yet',
            'request for employee id and official offer letter', 'please update the status of my employee id allocation and offer letter',
            'are any formalities pending from my side for employee id and offer letter'
        ],
        answer: 'Here is how to get both.\n\n' +
            '1. Employee ID: you get it the moment you register. It looks like TEN/WEB/1005 and appears in your welcome ' +
            'email and at the top of your dashboard. Being selected through a hiring drive or a job site does not register ' +
            'you, so if you have not registered yet, register here with the same email address you applied with: ' +
            '{{registerUrl}}. Already registered? Sign in at {{loginUrl}} and it is at the top of your dashboard.\n\n' +
            '2. Offer letter: after registering, open My Documents on your dashboard and go to Upload Documents. Upload ' +
            'your address proof (Aadhaar, passport, voter ID or any government ID) and your latest college marksheet, each ' +
            'a PDF of up to 25 MB. Once HR approves them, your offer letter is emailed to you, and you can download it any ' +
            'time from My Documents.'
    },
    {
        key: 'employee-id-and-domain-group',
        question: 'I have no Employee ID and I cannot join my domain WhatsApp group.',
        examples: [
            'request for employee id and tech domain group access', 'missing employee id and unable to join the tech domain group',
            'generate my employee id and add me to the relevant tech domain group', 'employee id and domain group link not received',
            'no employee id and not able to join my domain group', 'need my employee id and access to the domain group to start my tasks',
            'my employee id is not listed in the spreadsheet and the domain whatsapp group is full',
            'my employee id is not in the sheet also the whatsapp group is full how do i join the team',
            'the whatsapp group is full and i have no employee id'
        ],
        answer: 'Here is how to get both.\n\n' +
            '1. Employee ID: you get it the moment you register. Being selected through a hiring drive or a job site does ' +
            'not register you, so if you have not registered yet, register here with the same email address you applied ' +
            'with: {{registerUrl}}. Already registered? Sign in at {{loginUrl}} and it is at the top of your dashboard.\n\n' +
            "2. Your domain's WhatsApp group: the links are on your dashboard, so register first. Then open Guidelines, " +
            'then Communication & Support, and join the group for the domain you registered in. If WhatsApp says the link ' +
            'was reset, ask your coordinator for the new link. If it says the group is full, scroll down that page to the ' +
            '"WhatsApp Community Groups" box, join the SWAT tech team there for now, and ask your coordinator for the new group of your domain.\n\n' +
            'You do not need the group to start: your weekly tasks are in 🪙 Task Journey on your dashboard.'
    },
    {
        key: 'documents',
        question: 'How do I upload my documents?',
        examples: [
            'how to upload documents', 'which documents are required', 'document upload failed', 'invalid file format',
            'aadhaar upload', 'marksheet upload', 'my documents are under review', 'my documents were rejected',
            'document kaise upload kare', 'why are address proof and marksheet required',
            'should i submit documents through the portal or by email', 'where should i submit my address proof and marksheet'
        ],
        answer: 'Open My Documents on your dashboard and go to the Upload Documents tab. Upload two files:\n' +
            '1. Address proof: Aadhaar, passport, voter ID or any government ID.\n' +
            '2. Your latest college marksheet.\n\n' +
            'Each must be a PDF of up to 25 MB. Once both are uploaded they go to HR for review automatically, and your ' +
            'offer letter follows once they are approved.\n\n' +
            'If your phone says "Invalid File Format" for a real PDF, please try uploading from a computer.',
        personal: '{{documentsStatus}}\n\n' +
            'Documents go under My Documents → Upload Documents: your address proof (Aadhaar, passport, voter ID or any ' +
            'government ID) and your latest college marksheet, each a PDF of up to 25 MB.'
    },
    {
        key: 'attendance',
        question: 'How does attendance work?',
        examples: [
            'how does attendance work', 'how to mark attendance', 'my attendance is not marked', 'attendance system',
            'attendance kaise lagaye', 'what is the attendance rule', 'is attendance compulsory', 'attendance percentage',
            'how to fill the attendance form', 'where is the attendance form', 'i want to fill the attendance form',
            'who fills the attendance form details', 'attendance google form',
            'i posted my attendance in the whatsapp group', 'can i mark attendance in the group',
            'i attended the class but portal shows absent', 'attended today but marked absent',
            'my attendance shows absent', 'present in class but absent on portal',
            'why is coordinator attendance absent',
            'do i fill the attendance form twice a day', 'daily 2 time fill the form', 'how many times a day do i fill the attendance form',
            'attendance form morning and evening', 'should i fill the form again in the evening',
            'is 75 percent attendance compulsory', 'what happens if my attendance is below 75',
            'does sending a screenshot count as attendance', 'what is the central scrum',
            'i submitted the google form from the whatsapp group but my attendance is not on the portal',
            'filled the self attendance form but attendance is not reflecting on the portal',
            'attendance form submitted but portal does not show it', 'i marked attendance through the google form only',
            'please update my attendance i filled the form in the whatsapp group'
        ],
        answer: "Attendance is marked every day from Monday to Saturday (Sundays don't count). On your dashboard, open " +
            '🪪 Attendance:\n' +
            '1. Click "Open Official Google Form", fill it in and submit it, then click "✓ Confirm Form Submitted".\n' +
            '2. Click "Mark Today\'s Attendance".\n\n' +
            'The Google Form is filled twice a day, once in the morning and once in the evening. "Mark Today\'s ' +
            'Attendance" is clicked once a day.\n\n' +
            'The Google Form is not connected to the portal. If you fill it in from a link in the WhatsApp group, the ' +
            'portal does not know, so you still need to sign in and click "Mark Today\'s Attendance" that same day. That ' +
            'button marks only today, not an earlier day.\n\n' +
            'Joining a class does not mark your attendance by itself: you need to do both steps every day. In your ' +
            'attendance history, the Self column turns Present as soon as you click "Mark Today\'s Attendance". The ' +
            'Coordinator column is marked by your coordinator, only on days you join the Central Scrum, and it can ' +
            'take a while to show.\n\n' +
            'Attendance of 75% is compulsory, and a day counts only when both columns are marked. Filling in only the ' +
            'form, or sending screenshots, does not count. Below 75% there is no certificate and no LOR, the internship ' +
            'is not valid, and there is no stipend. The attendance panel shows your percentage and how many more days ' +
            'you need.'
    },
    {
        key: 'attendance-sheet-name-missing',
        question: 'My name is not in the attendance sheet. How do I mark my attendance?',
        examples: [
            'my name is missing from the attendance sheet', 'my name and employee id are not listed in the updated attendance sheet',
            'please add my name and employee id to the attendance sheet', 'missing name and employee id in attendance sheet',
            'attendance sheet does not have my name', 'add me to the attendance sheet so i can mark my attendance',
            'my employee id is not in the attendance sheet', 'attendance spreadsheet does not show my name'
        ],
        answer: 'Your name does not need to be in a shared sheet for you to mark your attendance. Once you are registered, ' +
            'attendance is marked on your own dashboard, every day from Monday to Saturday:\n' +
            '1. Sign in at {{loginUrl}} and open 🪪 Attendance.\n' +
            '2. Click "Open Official Google Form", fill it in and submit it, then click "✓ Confirm Form Submitted". The ' +
            'form is filled twice a day, once in the morning and once in the evening.\n' +
            '3. Click "Mark Today\'s Attendance". This is once a day, and it marks only that day.\n\n' +
            'Your attendance history there shows what has been counted. The Self column turns Present as soon as you click ' +
            'the button. The Coordinator column is marked by your coordinator, only on days you join the Central Scrum, ' +
            'and it can take a while to show.\n\n' +
            'If your coordinator asks for your name in the sheet as well, tell them in your group: the sheet is not part ' +
            'of the portal.\n\n' +
            'Not registered yet? Register at {{registerUrl}} first. You get your Employee ID straight away.'
    },
    {
        key: 'daily-routine',
        question: 'What do I have to do every day as an intern?',
        examples: [
            'what are the steps i have to follow daily', 'what should i do daily', 'i am new here what do i do',
            'daily work of an intern', 'roz kya karna hai', 'what is my daily task', 'how does the internship work',
            'i am new here can anyone tell me the process',
            'i am shortlisted what is my work', 'please explain what is my work', 'selected for internship what do i have to do',
            'what are the next steps in the internship', 'what do i have to do in the 3 months internship',
            'next steps after joining the group', 'what is the process for the whole internship',
            'is daily recruitment posting required for software interns', 'is the job posting task required for my domain',
            'what is the joining date and reporting schedule', 'who will assign technical tasks',
            'what is the work to do'
        ],
        answer: "Here's what to do as an intern:\n" +
            '1. Mark your attendance every day from Monday to Saturday: first the official Google Form, then ' +
            '"Mark Today\'s Attendance" on your dashboard.\n' +
            '2. Each week, in the Task Journey: watch the video and pass the quiz. The next week opens once this ' +
            "week's tasks are approved.\n" +
            '3. Do the Daily Job Posting Task on the Task Journey page: share the TEN hiring post and tick the platforms.\n' +
            '4. Keep your attendance above 75%.\n' +
            '5. Upload your address proof and marksheet under My Documents, so your offer letter can be issued.\n' +
            '6. Check My Tasks for anything your coordinator posts, and ask questions in your Domain Chat on the dashboard.'
    },
    {
        key: 'tasks',
        question: 'How do I do and submit my tasks?',
        examples: [
            'how to submit a task', 'where are my tasks', 'task not unlocked', 'next week is not opening', 'quiz is locked',
            'how to submit the assignment', 'task kaise submit kare', 'my task is not approved', 'coordinator task submission',
            'what tasks do i have to perform in my internship', 'what work do i have to do in the internship',
            'what are my internship tasks'
        ],
        answer: 'Your weekly tasks are in 🪙 Task Journey on the dashboard. For each task, watch at least 80% of the video ' +
            'and then take the quiz. Passing the quiz approves the task automatically, and the next week opens once every ' +
            'task of the current week is approved. You need 3 of the 5 questions right, and you can try again as ' +
            'often as you need.\n\n' +
            'Tasks your coordinator posts are under My Tasks. Submit them with your GitHub or Google Drive link, a short ' +
            'description and a screenshot, and your coordinator reviews them.',
        personal: '{{tasksStatus}}\n\n' +
            'For each task in 🪙 Task Journey, watch at least 80% of the video and then take the quiz. Passing the quiz ' +
            'approves the task automatically, and the next week opens once every task of the current week is approved. ' +
            'You need 3 of the 5 questions right, and you can try again as often as you need.\n\n' +
            'Tasks your coordinator posts are under My Tasks. Submit them with your GitHub or Google Drive link, a short ' +
            'description and a screenshot, and your coordinator reviews them.'
    },
    {
        key: 'task-screenshot',
        question: 'Why is a screenshot required when I submit a task, and where is Your Domain Tasks?',
        examples: [
            'why is screenshot compulsory for task submission', 'make screenshot optional', 'screenshot required for every task',
            'can i submit a task without a screenshot', 'why upload screenshot if bot approves', 'screenshot upload is mandatory',
            'have to scroll down to find your domain tasks', 'shortcut to your domain tasks', 'where is your domain tasks section'
        ],
        answer: 'Your Domain Tasks opens straight from the cards at the top of your dashboard (the 📚 Your Domain Tasks card), ' +
            'or from My Tasks in the menu, so there is no need to scroll down.\n\n' +
            'The screenshot is required because task submissions are not approved by a bot. Your coordinator reviews each ' +
            'submission, and the screenshot is the quick proof they look at next to your link and description. An automatic ' +
            'pre-check only prepares notes for the coordinator; it approves nothing. One screenshot of the finished work is ' +
            'enough, and a JPG keeps the upload small.\n\n' +
            'Thank you for suggestions about the dashboard: the team reads them.'
    },
    {
        key: 'learn-exam',
        question: "The course exam will not start, or stays on \"Setting your paper\"",
        examples: [
            'exam section is not working', 'i could not give the test after the video', 'setting your paper is stuck',
            'the exam is not starting', 'topic exam not opening', 'start the exam button does nothing',
            'examiner is busy', 'test is not loading in the course', 'exam page stuck', 'exam nahi khul raha'
        ],
        // Fixed on 26 Nov: the paper is now written while the topic page is
        // open, a backup model takes over when the main one is overloaded, and
        // the page offers "Try again" instead of waiting for ever.
        answer: 'Please open the topic again and press "Start the exam". The paper is now prepared while you are on ' +
            'the topic page, so it should open within a few seconds.\n\n' +
            'The exam opens after you mark the topic\'s video as watched, and it needs your camera on, so allow camera ' +
            'access when the browser asks. If the page says "The examiner is busy", press "Try again": nothing is ' +
            'counted against you.\n\n' +
            'If it still does not start, reply with a screenshot of what you see.'
    },
    {
        key: 'verify-certificate',
        question: 'How can an employer verify my certificate or offer letter?',
        examples: [
            'how to verify my certificate', 'certificate verification', 'company wants to verify my offer letter',
            'verify document number', 'is my certificate genuine', 'verification link'
        ],
        answer: 'Anyone can check a TEN document here, without signing in: {{verifyUrl}}\n\n' +
            'Enter the document number printed on it, for example TEN-OL-2026-A1B2C3 for an offer letter or TEN-LOC-… ' +
            'for a Letter of Completion. The page shows whether it is genuine.'
    },
    {
        key: 'contact-coordinator',
        question: 'How do I contact my coordinator or HR?',
        examples: [
            'how to contact my coordinator', 'who is my coordinator', 'coordinator phone number', 'how to talk to hr',
            'contact hr', 'coordinator se baat kaise kare',
            'i cannot find the my coordinator card', 'my coordinator card is not visible on my dashboard',
            'where is the my coordinator section', 'coordinator details not showing on dashboard',
            'cannot find coordinator contact details', 'please provide my coordinator contact details',
            'no reply in domain chat how else can i contact my coordinator'
        ],
        answer: 'On your dashboard:\n' +
            '• Open 🏆 Extras & Badges (Leaderboard & Badges in the menu). The "My Coordinator" card there shows your ' +
            'coordinator\'s name, email and WhatsApp number, with a "Message Coordinator" button. If it says your ' +
            'coordinator is not yet assigned, write to HR in General Chat or Messages.\n' +
            '• The chat buttons at the bottom right open your Domain Chat (your coordinator and domain) and General Chat (HR).\n' +
            '• Messages, in the sidebar, lets you write privately to a coordinator or to HR.'
    },
    {
        key: 'internship-role',
        question: 'What is my official designation, who is my mentor, and which team do I join?',
        examples: [
            'what is my designation', 'what is my official role', 'what title should i put on linkedin',
            'designation not mentioned in offer letter', 'who is my mentor', 'who is my assigned mentor',
            'which team should i join', 'team allocation', 'where will i get my tasks and instructions',
            'clarification regarding internship role mentor and team',
            'i do not know my role or designation', 'what is my role in the internship', 'no employee id and i do not know my designation'
        ],
        answer: 'Your offer letter confirms a position as an intern at The Entrepreneurship Network (TEN), in the ' +
            'Domain shown in the box on the letter. On your resume and LinkedIn, use "<your Domain> Intern" at The ' +
            'Entrepreneurship Network (TEN), with the Domain written exactly as on your letter.\n\n' +
            'Your mentor and point of contact is your domain coordinator: the "My Coordinator" card, under 🏆 Extras & Badges on your ' +
            'dashboard, shows their name, email and WhatsApp number.\n\n' +
            'Your team is your domain group. Open Guidelines, then Communication & Support, on the dashboard to join ' +
            "your domain's WhatsApp group. Your weekly tasks are in 🪙 Task Journey, and tasks your coordinator posts " +
            'are under My Tasks.'
    },
    {
        key: 'whatsapp-group',
        question: 'How do I join the WhatsApp group?',
        examples: [
            'whatsapp group link', 'how to join the whatsapp group', 'domain group link', 'whatsapp group kaise join kare',
            'i was removed from the whatsapp group', 'community group link',
            'how can i join my domain whatsapp group', 'how to join the software engineer whatsapp group',
            'i registered how do i join the interns group', 'whatsapp group to connect with other interns',
            'not able to join my domain group in the whatsapp community', 'cannot find the aiml group in whatsapp community',
            'i am not able to join the tech group', 'how to join the web development group',
            'the whatsapp community is no longer showing', 'community group not showing in my whatsapp',
            'i am in the space research team but cannot see the whatsapp community', 'domain group disappeared from whatsapp',
            'i have completed the joining process kindly add me to the relevant group', 'please add me to the group',
            'kindly add me to my domain group', 'request to add me to the group', 'add me to the python development group',
            'joining done please add me in group'
        ],
        answer: 'The group links are on your dashboard: open Guidelines, then Communication & Support. You will find the ' +
            "Support Group, the Employee ID Group and your domain's group there. After the joining steps, the " +
            '"WhatsApp Community Groups" box on the dashboard also lists all the groups.'
    },
    {
        key: 'emails-not-received',
        question: "I didn't receive the portal's emails",
        examples: [
            'i did not receive any email', 'welcome email not received', 'no mail from ten', 'emails are not coming',
            'mail nahi aaya', "didn't get the confirmation email"
        ],
        answer: 'Our emails come from growth@entrepreneurshipnetwork.net. Please check your Spam and Promotions folders, ' +
            'and search your mailbox for that address. Marking one of our emails as "Not spam" helps the rest reach ' +
            'your inbox.\n\n' +
            'Everything we email is also on your dashboard: your Employee ID is at the top, and your letters are in ' +
            'My Documents. Sign in at {{loginUrl}}.'
    },
    {
        // The portal has no shortlisting step for students, so the general
        // emails answer left these students waiting for a mail that may not come.
        key: 'shortlist-email-not-received',
        question: 'I did not receive the shortlisting email for the internship',
        examples: [
            'i did not get the shortlisted mail', 'shortlisting email not received', 'no shortlist mail for the internship',
            'have not got the mail about being shortlisted in the internship', 'mail id for shortlisted interns not received',
            'when will i get the shortlisted email', 'am i shortlisted for the internship i got no mail',
            'shortlisted mail nahi aaya'
        ],
        answer: 'You do not need to wait for a shortlisting email to start. You join the internship by registering on our ' +
            'portal, and the 45 Days, 3 Months and 6 Months plans are free.\n\n' +
            'Not registered yet? Register here: {{registerUrl}}\nChoose "Student", then pick your domain and plan. Your ' +
            'Employee ID is created straight away and sent to you in your welcome email. Applying on a job site or ' +
            'filling in a Google Form does not register you on the portal.\n\n' +
            'Already registered? Then no separate shortlisting email is needed. Sign in at {{loginUrl}} with the email ' +
            'address you registered with, and your Employee ID is at the top of your dashboard.'
    },
    {
        key: 'whatsapp-groups-confusing',
        question: 'The WhatsApp groups are confusing. Which ones do I need?',
        examples: [
            'i am confused about the whatsapp groups', 'the whatsapp group is confusing', 'there are too many whatsapp groups',
            'the whatsapp groups are messy', 'whatsapp groups are clumsy and hard to follow', 'confusion about the whatsapp groups', 'which whatsapp groups are important for me',
            'too many messages in the whatsapp group i am confused'
        ],
        answer: 'You do not need every WhatsApp group. The main one is the group for the domain you registered in. Sign in ' +
            'at {{loginUrl}}, open Guidelines on your dashboard, then Communication & Support. The links there are:\n' +
            "1. Domain Working Group: your own domain's group.\n" +
            '2. Support Group: only if you have a problem.\n' +
            '3. Employee ID Group: only for Employee ID problems.\n\n' +
            'You do not have to follow every message to know what to do: your weekly tasks are in 🪙 Task Journey, and ' +
            'you mark your attendance on the dashboard.\n\n' +
            'No Employee ID yet? Joining a group does not create one. You get it the moment you register here: {{registerUrl}}'
    },
    {
        key: 'whatsapp-link-reset',
        question: "The WhatsApp group link doesn't work, or says it was reset",
        examples: [
            'unable to join the domain group', 'not able to join the whatsapp group', 'the whatsapp link is reset',
            'the invite link was reset', 'the group invitation link is not working', 'whatsapp group link expired',
            'the group link is invalid', 'please share a new invitation link', 'cannot join the group with the link',
            'group link reset ho gaya'
        ],
        answer: "That happens when a WhatsApp group's admin resets its invite link: the old link stops working for " +
            'everyone. It is a WhatsApp setting, not a problem with your account or with the portal.\n\n' +
            'Please ask your coordinator or the group admin for the new link, and join with that.'
    },
    {
        key: 'whatsapp-community-full',
        question: 'The WhatsApp group or community link says it is full',
        examples: [
            'the community is full', 'whatsapp says the group is full', 'cannot join the domain group it is full',
            'the link says community is full', 'group is full unable to join', 'whatsapp group full ho gaya',
            'domain group has reached its limit', 'the community has reached its member limit',
            'the java whatsapp group is currently full', 'interns whatsapp group says it is full please add me',
            'group is full please provide an alternative link', 'unable to join the group because it is full',
            'the data science group is full cant able to join', 'i want to join the group but it is full', 'domain group full please look into it',
            'community group is showing full and not able to join', 'for my domain the community group is showing full and i am not able to join',
            'the group is showing full', 'community group shows full cannot join', 'showing full when i try to join the community',
            'joined the main tech group but the domain groups say the community is full', 'whatsapp shows the community is full so i cannot join any domain', 'please add me to the domain group the community is full',
            'unable to join the whatsapp community because it is full', 'kindly add me to an available batch group or provide an alternative joining link',
            'unable to join java batch community group full', 'cannot join the batch community it is full please add me to another group',
            'the whatsapp community is full could you please share an alternative onboarding link'
        ],
        answer: 'WhatsApp limits how many people a group or community can hold, and that one has reached the limit. ' +
            'It is a WhatsApp limit, not a problem with your account or with the portal.\n\n' +
            'What to do now:\n' +
            '1. Sign in at {{loginUrl}}, open Guidelines and scroll down to the "WhatsApp Community Groups" box, which ' +
            'shows after the joining steps. At the bottom of it, press "Join the SWAT tech team" and join that group for now. (Not registered yet? Register first: {{registerUrl}})\n' +
            '2. Ask your coordinator for the link to the new group for your domain. You can reach them from the "My ' +
            'Coordinator" card, under 🏆 Extras & Badges on your dashboard.\n\n' +
            'You do not need the group to start: your weekly tasks are in 🪙 Task Journey, and you mark your attendance on ' +
            'the dashboard.'
    },
    {
        key: 'joining-screenshots',
        question: 'Where do I submit my attendance and LinkedIn screenshots?',
        examples: [
            'where to submit my attendance and linkedin screenshots', 'where do i send the attendance screenshot',
            'guide me on where to submit my attendance and linkedin screenshots', 'where should i upload the linkedin profile screenshot',
            'i updated my linkedin profile where do i share the screenshot', 'where to share the attendance form screenshot the group is full'
        ],
        answer: 'You do not upload these screenshots on the portal.\n\n' +
            '• Attendance: a screenshot does not count as attendance. After you fill in the form, sign in at {{loginUrl}}, ' +
            'open 🪪 Attendance and click "Mark Today\'s Attendance", every day from Monday to Saturday. If your group asks ' +
            'for the screenshot too, share it in your domain\'s WhatsApp group.\n' +
            '• LinkedIn: the portal has no place to submit this screenshot. If your coordinator or group asked for it, share ' +
            'it there.\n\n' +
            'Is your domain\'s group full? Open Guidelines on your dashboard, scroll down to the "WhatsApp Community ' +
            'Groups" box and join the SWAT tech team for now. MERN Stack interns use the Web Development group. Ask your coordinator for ' +
            'the new link: they are on the "My Coordinator" card, under 🏆 Extras & Badges.'
    },
    {
        key: 'course-videos',
        question: 'Are the course videos from YouTube? Why pay if videos are free online?',
        examples: [
            'are these videos from youtube', 'the same video is on youtube', 'is this video copied from youtube',
            'why should i pay when the videos are free on youtube', 'where do the course videos come from',
            'i can watch these videos for free online', 'youtube pe free me hai', 'why take the course if videos are on youtube',
            'are the videos made by ten', 'who made the course videos'
        ],
        // Truthful on purpose: the videos are free ones made by others, so this
        // says what the course adds instead of claiming them as ours or paid.
        answer: 'The course videos are not taken from YouTube. For each topic we choose a good video from open learning ' +
            'libraries and other video platforms, and it plays inside the portal.\n\n' +
            'The video is one part of the course. What the course gives you is the written lesson for every topic (a ' +
            'technical explanation and a simple one), a proctored exam after each topic with AI marking and feedback on ' +
            'your written answers, a final exam, and a certificate that anyone can verify.'
    },
    {
        key: 'internship-mode',
        question: 'Is the internship online or offline?',
        examples: [
            'is this internship online', 'is it work from home', 'is it a remote internship', 'do i need to come to the office',
            'is it offline', 'where is the internship location'
        ],
        answer: "It's a virtual internship: everything happens online through the portal, and you work from home."
    },
    {
        key: 'interview',
        question: 'Is there an interview for the internship?',
        examples: [
            'will there be an interview', 'is there any interview', 'do i have to give an interview',
            'when is my interview', 'interview kab hoga', 'is there a selection round',
            'how does the internship work and is there an interview', 'i did not understand how the internship works'
        ],
        answer: 'There is no interview to join. You join by registering at {{registerUrl}}, and your Employee ID is created ' +
            'straight away and sent in your welcome email.\n\n' +
            'It is a virtual internship, done fully online. After you register, sign in at {{loginUrl}}. On your ' +
            "dashboard, mark your attendance every day from Monday to Saturday, and each week open 🪙 Task Journey to " +
            'watch the video and pass the quiz. Upload your address proof and marksheet under My Documents so your ' +
            'offer letter can be issued.\n\n' +
            'The one interview is for the stipend, for interns with a 6-month tenure.'
    },
    {
        key: 'stipend',
        question: 'How do I get a stipend?',
        examples: [
            'how do i get a stipend', 'when will i get my stipend', 'how will i get my stipend',
            'when and how will i get my stipend can you explain the whole process', 'what is the stipend process',
            'is there any stipend', 'is there any stipend for this internship', 'do we get a stipend',
            'is this internship paid', 'is it a paid internship', 'is it paid or unpaid', 'will i get paid',
            'how much stipend will i get', 'what is the stipend amount', 'stipend kab milega', 'stipend kaise milega',
            'salary kab milegi', 'who gets the stipend', 'stipend eligibility criteria', 'am i eligible for the stipend',
            'i have completed 6 months when will i get my stipend', 'i finished my tasks when will i get my stipend',
            'when does the stipend start', 'is the stipend performance based', 'how does the stipend work',
            'do interns get any salary', 'how do i clear the stipend interview',
            'how do i get the industry project for the stipend',
            'is this free or paid and is there any stipend', 'is it free or paid', 'is this internship free or paid any stipend',
            'free or paid internship and stipend details', 'is it free and will i get stipend'
        ],
        answer: STIPEND,
        // Their plan, so they see straight away where they stand on the first step.
        personal: 'You are on the {{plan}} plan.\n\n' + STIPEND
    },
    {
        key: 'qr-attendance',
        question: 'How do I mark attendance with the meeting QR code?',
        examples: [
            'how to mark attendance with qr code', 'qr code attendance not working', 'scanned the qr code but it says invalid employee id or password',
            'qr attendance says invalid employee id', 'attendance qr code login failed', 'qr code shared in the meeting is not accepting my password',
            'i cannot mark my attendance through the qr code', 'qr scan attendance error', 'meeting qr code attendance issue',
            'the qr code page says invalid employee id or password'
        ],
        answer: 'Scanning the meeting QR code opens a page that marks the day on your side and your coordinator\'s in one go. ' +
            'Choose your domain, then sign in with the same details you use for your dashboard: your Employee ID ' +
            '(like TEN/WEB/1005) or your email address, and your portal password. Then "Open today\'s attendance form" ' +
            'appears: fill it in as usual.\n\n' +
            'If it says "Invalid Employee ID or Password", the password is not the one your dashboard accepts. Sign in to ' +
            'your dashboard once to check it, and use "Forgot password" on the sign-in page if you need a new one. Your ' +
            'Member ID is not a sign-in: use your Employee ID or email.\n\n' +
            'You can always mark the day from your dashboard instead: open Attendance, fill in the Google Form, click ' +
            '"Confirm Form Submitted" and then "Mark Today\'s Attendance".'
    },
    {
        key: 'upload-could-not-reach-server',
        question: 'My document upload says "Could not reach the server". What do I do?',
        examples: [
            'upload failed could not reach the server', 'could not reach the server check your connection and try again',
            'repeated server issues when uploading my documents', 'server error while uploading address proof and marksheet',
            'document upload shows upload failed', 'marksheet upload failed server issue', 'address proof upload not working server problem',
            'facing server issue while uploading documents in my profile', 'upload keeps failing on my phone',
            'same problem again and my pdf is under 10 mb', 'could not open the file'
        ],
        answer: '"Could not reach the server" is shown by your browser when the connection dropped while the file was being ' +
            'sent, before the portal could answer. It usually means the upload did not get through on that connection, ' +
            'not that the portal is down.\n\n' +
            'Please try again like this:\n' +
            '1. On a phone, save the PDF to your phone first (for example in Downloads) and choose it from there, not ' +
            'straight from Google Drive or WhatsApp.\n' +
            '2. Connect to Wi-Fi, or a different network from the one you used. Mobile data sometimes drops a longer upload.\n' +
            '3. Stay on the My Documents page until the green tick appears, without switching apps.\n' +
            '4. Check that each PDF is under 25 MB. A scanned marksheet can be large; a smaller scan uploads far more reliably.\n' +
            '5. If you have a laptop, try from there.\n\n' +
            'If it still fails, tell us the size of each file in MB, the network you used, and the exact message you see.'
    },
    {
        key: 'task-rejected-repo-empty',
        question: 'My task was rejected saying my GitHub repository is empty, but my code is there. What do I do?',
        examples: [
            'task rejected github repository is empty', 'feedback says my repo is empty but i uploaded the code',
            'submission rejected repository does not contain source code', 'rejected saying no source code in github',
            'my repo has all files but task got rejected', 'github repo empty error on task submission',
            'task rejected missing configuration files but i uploaded them', 'why is my github submission rejected as empty'
        ],
        answer: 'Sometimes GitHub took a while to show a freshly pushed repository to our check, and a few submissions were ' +
            'wrongly marked as empty. That has been fixed: a repository is now only called empty when it really has no ' +
            'files, and if its files cannot be read at that moment, a coordinator looks at it instead.\n\n' +
            'Please open the repository on GitHub while signed out (or in a private window) and check that it is public and ' +
            'that your files are on its main branch, then submit the task again from My Tasks. If it is rejected again for ' +
            'the same reason, reply to this email and a member of the team will look at it.'
    },
    {
        key: 'task-rejected-repo-private',
        question: 'My task was rejected saying my GitHub repository is private, but I made it public. What do I do?',
        examples: [
            'task rejected github repository is private or inaccessible', 'feedback says my repo is private but it is public',
            'i made my repository public but my task is still rejected', 'rejected because github repo is private or missing',
            'repository is public now please review my task again', 'github repository not accessible task rejected',
            'please manually review my github repository, it is public'
        ],
        answer: 'Making a repository public does not change a review that was already given. The repository is checked ' +
            'when you submit, so after making it public you need to submit the task again.\n\n' +
            '1. Open your repository link in a private (incognito) window, where you are not signed in to GitHub. If you ' +
            'see a 404 page, it is still private or the link has a mistake. To make it public, open the repository on ' +
            'GitHub, then Settings, General, Danger Zone, Change visibility.\n' +
            '2. Copy the link from that window, so the spelling is exact.\n' +
            '3. On your dashboard, find the rejected task, click Resubmit Task, paste the link and submit. ' +
            'It is checked again from the start.\n\n' +
            'If the link opens in the private window and a new submission is still rejected for the same reason, reply to ' +
            'this email with the name of the task and a screenshot of that window, and a member of the team will look at it.'
    },
    {
        key: 'resubmit-rejected-task',
        question: 'My task was rejected. How do I submit it again with the correct link?',
        examples: [
            'how to resubmit rejected task', 'task rejected how to submit again', 'no option to resubmit my task',
            'please reopen my task submission', 'i submitted the wrong github link', 'wrong repository url submitted',
            'enable resubmission for my task', 'can i replace my github link after submission',
            'rejected task no resubmit button', 'reset my task submission',
            'coordinator task rejected cannot find resubmit button', 'reopen my coordinator task',
            'repository was private now public how to resubmit'
        ],
        answer: 'A rejected task can be submitted again by you. Open My Tasks on your dashboard (or the Coordinator Task ' +
            'card, for a task your coordinator gave you): the rejected task shows a Resubmit Task button. The same button ' +
            'is in Submitted Tasks, under the feedback on the rejected task. Click it, enter the correct link (for GitHub, ' +
            'a public repository) and attach your files, then submit. Your new submission replaces the old one and is ' +
            'checked again from the start.\n\n' +
            'If you do not see the button, refresh the page first. If it is still not there, reply to this email with the ' +
            'name of the task and a screenshot of the page.'
    },
    {
        key: 'site-not-opening',
        question: 'The website does not open for me. It shows ERR_ADDRESS_UNREACHABLE or "This site can\'t be reached". What do I do?',
        examples: [
            'website not opening err_address_unreachable', 'login page shows err address unreachable',
            'this site can\'t be reached', 'registration link is not opening', 'student login link not working site not reachable',
            'feedback link shows err_address_unreachable', 'portal not loading on my phone', 'site took too long to respond',
            'err_connection_timed_out on student login', 'unable to open the dashboard link'
        ],
        answer: 'The website is up, so this error means your device or internet connection cannot reach it at the moment. ' +
            'Please try these one at a time: switch between Wi-Fi and mobile data; turn off any VPN, proxy or data-saver app; ' +
            'turn airplane mode on and off, or restart your Wi-Fi router; try another browser (Chrome, Firefox or Edge) or ' +
            'another device. A college or office network may block the site, so try your own mobile data instead.\n\n' +
            'Once it opens, sign in at https://virtualinternships.entrepreneurshipnetwork.net/student-login. If it still does ' +
            'not open after all of these, reply to this email with a screenshot of the error and your device, browser and ' +
            'internet provider, and a member of the team will look into it.'
    },
    {
        key: 'domain-tasks-repeat',
        question: 'Why are my domain tasks the same as the first few days?',
        examples: [
            'same tasks repeating again and again', 'domain tasks are repeating', 'day 1 to day 4 tasks repeating',
            'getting the same assignments every day', 'why do my tasks keep repeating',
            'when will we get new tasks', 'tasks are not changing', 'same task again in your domain tasks'
        ],
        answer: 'The first four days of Your Domain Tasks teach the core skills of your domain. After that, each new day ' +
            'applies those skills to a different real project, and every day is one level harder than the day before: ' +
            'Day 5 is Level 5, and each day adds one new requirement, such as tests, error handling or a deployment, on ' +
            'top of the earlier ones. After your internship period the tasks keep coming: a new day opens once you have ' +
            'handed in all the tasks you have, one day at a time. Tasks you already have stay as they are. Tasks your ' +
            'coordinator posts appear in My Tasks as well.'
    },
    {
        key: 'coins-earn-and-use',
        question: 'Why are my coins not increasing, and how do I withdraw them?',
        examples: [
            'my coins are not increasing', 'coins not credited after completing tasks', 'how to earn coins',
            'how can i withdraw my coins', 'minimum coins for withdrawal', 'how to redeem coins',
            'coins not added to my account', 'what can i do with my coins', 'coin withdrawal process',
            'do coins convert to money', 'how can i earn cash in this internship', 'can i withdraw money',
            'how do referral rewards work'
        ],
        answer: 'Coins are added when a task is approved, not when you hand it in. For a Task Journey task that ' +
            'happens when you pass its quiz: the coins shown on the task, plus 50 for passing on the first try or 25 ' +
            'on a retry. For a task your coordinator reviews, the coins shown on the task are added when it is ' +
            'approved. You also get 5 coins for each day ' +
            'you mark attendance, with extra coins for 7-day streaks. Every coin you receive is listed in the coin ' +
            'history on your Task Journey page.\n\n' +
            'Coins are not paid out as cash, and there is no withdrawal. They work as a discount: once you have at ' +
            'least 100 coins, you can use them to pay part of the price of some paid extras, such as certificate ' +
            'upgrades and mentor sessions (100 coins = ₹50 off).\n\n' +
            'You can earn real money through referrals: when a friend joins with your link and buys a plan or ' +
            'certificate, you get a share of what they pay. Withdrawals are not open yet. The Refer & Earn page of ' +
            'your portal shows your link, your share and how it works.'
    },
    {
        key: 'new-year-gift',
        question: 'How does the New Year 2027 gift work?',
        examples: [
            'How do I open my New Year gift box?',
            'I won the free mentorship in the New Year gift, how do I join the meeting?',
            'I did not get the meeting link for my New Year mentorship',
            'When will I get the 20% from the New Year offer?',
            'The New Year gift link is not opening'
        ],
        answer:
            'Every intern has one New Year gift box at https://virtualinternships.entrepreneurshipnetwork.net/newyear . Type the ' +
            'Employee ID, WhatsApp number or email you registered with, and open the box. Boxes can be opened until 7 January 2027.\n\n' +
            'Free mentorship: 50 boxes hold one. Pick your Saturday on the page within 3 days, or the place goes to another ' +
            'student. The meeting link then comes to your registered email; please look in Spam too. If you sign in to the portal ' +
            'first, the same page also shows the link.\n\n' +
            '20% offer: if your box had no mentorship, send a friend the link you see on the page. When they join with it within ' +
            '5 days and pay for anything at TEN by 31 January 2027, 20% of that money is yours. TEN sends it to your UPI ID 15 days ' +
            'after the payment, and writes to you for the UPI ID.\n\n' +
            'Expert Certificate: this one is for every intern. When a friend who joined with your link pays for anything by ' +
            '31 January 2027, your Expert Certificate is free. It opens when 30% of your course is done.'
    },
    {
        key: 'classes-training-sessions',
        question: 'Why are there no classes or training sessions in my internship?',
        examples: [
            'no classes are being conducted', 'when will training sessions start', 'there are no live sessions',
            'no technical sessions in the internship', 'when will classes begin', 'no guidance or training given',
            'are there any classes for interns', 'when do the training sessions happen'
        ],
        answer: 'Training sessions and classes are scheduled by our team for each batch and announced to you when ' +
            'they begin. You do not need to wait for them to start learning: you can join the central scrum to be ' +
            'assigned real projects right away, and your Task Journey and domain tasks keep you practising every day.'
    },
    {
        key: 'stamp-limitless-technologies',
        question: 'Why does the stamp on my offer letter say Limitless Technologies?',
        examples: [
            'stamp on offer letter says limitless technologies', 'company name on stamp is different',
            'offer letter stamp shows limitless technologies not the entrepreneurship network',
            'is the stamp on my offer letter correct', 'why is limitless technologies written on my certificate',
            'who is limitless technologies', 'wrong company name in stamp please correct',
            'limitless technologies llp on my letter'
        ],
        answer: 'Your letter is correct and no change is needed. The Entrepreneurship Network (TEN) is run by ' +
            'Limitless Technologies LLP, the registered company behind it. That is why the company stamp says ' +
            '"Limitless Technologies" and the letter names "The Entrepreneurship Network (Limitless Technologies LLP)". ' +
            'Your certificates and other documents carry the same stamp.'
    },
    {
        key: 'domain-tasks-open-at-current-day',
        question: 'Why does Your Domain Tasks always start from Day 1?',
        examples: [
            'your domain tasks always opens from day 1', 'task list starts from day 1 every time',
            'have to scroll through completed tasks to find today\'s task', 'domain tasks do not open at my current day',
            'cannot find my current day task without scrolling', 'please scroll to the current task automatically',
            'show pending tasks first in domain tasks', 'remember my scroll position in domain tasks'
        ],
        answer: 'Your Domain Tasks now opens at the first task you still have to hand in, so you no longer need to ' +
            'scroll past the days you have finished. Earlier days are still there above it: scroll up to see them. ' +
            'If you have handed in every task, the list opens at the top. If it still opens at Day 1 for you, refresh ' +
            'the page once so your browser loads the latest version.'
    },
    {
        key: 'tasks-and-offer-letter',
        question: 'What tasks do I have to do in my internship, and where do I find my offer letter?',
        examples: [
            'what tasks i have to perform and where will i find my offer letter',
            'what are my tasks and where is my offer letter', 'what tasks should i do and how to get offer letter',
            'tasks and offer letter for tnp department', 'enquire what tasks to perform also where is the offer letter',
            'what work do i do and when do i get my offer letter'
        ],
        answer: 'Here are both.\n\n' +
            '1. Your tasks: sign in and open 🪙 Task Journey on your dashboard. For each weekly task, watch at least 80% ' +
            'of the video and then take the quiz. Passing the quiz approves the task, and the next week opens once every ' +
            'task of the current week is approved. Tasks your coordinator posts are under My Tasks: submit them with your ' +
            'GitHub or Google Drive link, a short description and a screenshot. Mark your attendance every day too.\n\n' +
            '2. Your offer letter: open My Documents on your dashboard and go to Upload Documents. Upload your address ' +
            'proof (Aadhaar, passport, voter ID or any government ID) and your latest college marksheet, each a PDF of up ' +
            'to 25 MB. Once HR approves them, your offer letter is emailed to you as a PDF, and you can download it any ' +
            'time from My Documents, for example to give to your college.'
    },
    {
        key: 'welcome-goal-wrong-domain',
        question: 'The welcome screen after registering showed HR & Operations, but I chose a different domain. Is my domain wrong?',
        examples: [
            'welcome screen shows hr and operations but i selected python', 'recommended goal says hr & operations',
            'i chose a technical domain but it says support hr', 'confirmation screen showed hr operations instead of my domain',
            'goal shows hr & operations not my domain', 'was i allocated hr instead of my domain',
            'dashboard popup says support hr and operations', 'wrong domain shown after registration hr'
        ],
        answer: 'That message came from the welcome popup on the dashboard, not from your registration. It used to show ' +
            '"Support HR & Operations" to interns in many technical domains, and it now shows a goal for your own domain. ' +
            'Your domain is the one you chose when you registered: you can check it in your Employee ID, whose middle part ' +
            'is your domain\'s code (for example TEN/PY/... for Python Development, TEN/AI/... for Artificial Intelligence, ' +
            'TEN/DS/... for Data Science). If the code in your Employee ID is not the domain you chose, reply and tell us, ' +
            'and a member of the team will look at it.'
    },
    {
        key: 'form-asks-for-employee-id',
        question: 'A form asks for an Employee ID, but I do not have one. Can I enter N/A?',
        examples: [
            'employee id field is mandatory in the form but i do not have one', 'can i enter n/a for employee id in the form',
            'the form asks for employee id but i am a fresher', 'what should i write in the employee id field',
            'employee id is a required field and i cannot submit the form', 'how to fill the employee id column in the form without an id',
            'i have not worked with you before so what do i put for employee id',
            'i noticed the employee id field is mandatory while completing the application form', 'i do not have an employee id as i am a fresher',
            'can i enter n/a or is there another way to complete this mandatory field'
        ],
        answer: 'Please do not enter N/A. A form that asks for an Employee ID is meant for interns who have already ' +
            'registered on the portal, and you can get your own ID in a few minutes:\n' +
            '1. Register here: {{registerUrl}}. This form does not ask for an Employee ID, and you do not need to have ' +
            'worked with us before. The 45 Days, 3 Months and 6 Months plans are free.\n' +
            '2. Your Employee ID is created straight away. It looks like TEN/WEB/1005, and it is in your welcome email ' +
            'and at the top of your dashboard.\n' +
            '3. Go back to the form and enter that Employee ID.\n\n' +
            'Already registered? Sign in at {{loginUrl}} with your email address, and your Employee ID is at the top of ' +
            'your dashboard.'
    },
    {
        key: 'onboarding-questions',
        question: 'How does the whole internship work: interview, start date, domain choice, projects and daily tasks?',
        examples: [
            'is there an interview or selection process, what is the start date and when are projects assigned',
            'explain the complete internship procedure step by step',
            'explain onboarding process domain selection project allocation and daily tasks',
            'can i choose my domain or will it be assigned by the organization',
            'when will the technical tasks or projects be assigned',
            'please confirm the official internship start date',
            'i am confused about the onboarding instructions what do i do next'
        ],
        answer: '1. Employee ID: you get it the moment you register here: {{registerUrl}}. Being selected on a job site ' +
            'does not register you.\n' +
            '2. Interview: there is none to join. The only interview is for the stipend, for interns on the 6 Months plan.\n' +
            '3. Start date: normally the day you register. It is the "Joined" date on your dashboard, and your attendance ' +
            'counts from that day.\n' +
            '4. Domain: you choose it yourself when you register, up to two. See them at {{portalUrl}}/domains.\n' +
            '5. Tasks and projects: your weekly tasks are in 🪙 Task Journey once you have registered, and your coordinator ' +
            'may post more under My Tasks. The industry-level project comes after the stipend interview.\n\n' +
            'After you register, sign in at {{loginUrl}} and:\n' +
            '• Upload your address proof and latest marksheet under My Documents. Once HR approves them, your offer letter ' +
            'is emailed to you.\n' +
            '• Every day from Monday to Saturday, mark your attendance and do the Daily Job Posting Task.\n' +
            "• Every week, watch the Task Journey videos and pass the quizzes. The next week opens once this week's tasks " +
            'are approved.'
    },
    {
        // Several questions in one email, asked before joining. The fees, the stipend
        // and the letter have their own answers; this one is for all of them together.
        key: 'before-joining-questions',
        question: 'Before I join: what is my role, are there any fees, is there a guaranteed stipend, and is daily posting mandatory?',
        examples: [
            'confirm my role offer letter fees and stipend before i proceed with onboarding',
            'offer letter with start date duration and weekly hours any mandatory fee and guaranteed stipend',
            'is there any mandatory fee at any stage and is my role unpaid or with a guaranteed stipend',
            'what technical project will i work on and is daily recruitment posting on my personal social media mandatory',
            'clarification on internship offer role fee stipend project and social media posting',
            'i received the onboarding guidelines and want to confirm role fees stipend and working hours',
            'is the internship duration 3 months and does the stipend on unstop apply to this position',
            'what will be the software development tasks and technology stack',
            'are the employee id offer letter and certificate completely free and what is the tech stack',
            'confirm duration stipend free certificate and technology stack before completing the onboarding',
            'could you confirm the fixed stipend working hours and whether the internship is completely fee-free',
            'shortlisted for the software internship please confirm stipend working hours and if it is free of cost'
        ],
        answer: '1. Role and offer letter: your role follows the domain you choose when you register, and you choose your ' +
            'plan (duration) then too: the free ones are 45 Days, 3 Months and 6 Months. Being shortlisted on a job site ' +
            'does not register you. Register here: {{registerUrl}}\n' +
            'After that, upload your address proof and latest college marksheet under My Documents → Upload Documents. ' +
            'Once HR approves them, your offer letter is emailed to you with your domain, start date and duration. It ' +
            'does not state fixed weekly hours: working hours are flexible, and about 3 hours a day is a good guide.\n\n' +
            '2. Fees: the 45 Days, 3 Months and 6 Months plans are free, and so are registration, the Employee ID, the ' +
            'offer letter and the Letter of Completion. Only the fast-track plans (1 Week ₹2000, 15 Days ₹1500, 1 Month ₹1000) and the ' +
            'optional course certificates have a price. Attendance of 75% is compulsory: below that, your certificate ' +
            'is held and the portal can add a fine.\n\n' +
            '3. Stipend: it is not guaranteed, so the offer letter does not state an amount. You can earn one with the ' +
            '6 Months plan, by clearing an interview in Software Development, AI / ML, Data Science or Cybersecurity, ' +
            'doing very good work on the real project you are then given, and keeping at least 75% attendance. If a job ' +
            'site listing promised an amount, reply with a screenshot of it, and a member of the team will look at it.\n\n' +
            '4. Technical work: you start with weekly tasks for your domain in 🪙 Task Journey, and your coordinator may ' +
            'add tasks under My Tasks. The industry-level project comes after the stipend interview. There is no single ' +
            'technology stack: it depends on your domain. Software Engineering, for example, covers requirements, system ' +
            'design, design patterns, clean code, Git, testing, databases, APIs and CI/CD, and ends with a complete ' +
            'project. See each domain at {{portalUrl}}/domains.\n\n' +
            '5. Daily posting: the Daily Job Posting Task is mandatory in every domain, including technical ones. You ' +
            "share TEN's hiring message on your own social media and tick the platforms you used."
    },
    {
        // Not `plans-fees`: that answer lists every free plan, but only 6 Months can lead to a stipend.
        key: 'stipend-internship-asks-to-pay',
        question: 'I applied for an internship with a stipend, but it is asking me to pay money.',
        examples: [
            'applied for internship with stipend but it is asking me to pay money',
            'i applied for a stipend internship why is it asking me to select a course and pay',
            'internship said stipend but registration asks for payment', 'why do i have to pay for an internship with stipend',
            'it was a paid internship with stipend but now asking me for fees',
            'asking to choose a plan and pay money but i applied for the stipend internship'
        ],
        answer: 'You do not have to pay to join. Only the fast-track plans have a fee (1 Week ₹2000, 15 Days ₹1500 and ' +
            '1 Month ₹1000). When you register, choose a free plan instead: 45 Days, 3 Months or 6 Months.\n\n' +
            'If you want the stipend, choose 6 Months: it is free, and it is the only plan that can lead to a stipend. ' +
            'The stipend is not automatic. You need at least 75% attendance, then you clear an interview, and then you ' +
            'do very good work on a real project.\n\n' +
            'Register at {{registerUrl}}, and you get your Employee ID straight away. Already registered on a plan with ' +
            'a fee and want a free one? Do not pay: reply with the plan you want, and a member of the team will look at it.'
    },
    {
        // Every domain open to new sign-ups (config/domains.js); a test checks this list against that one.
        key: 'domains-offered',
        question: 'Which domains can I choose for the internship?',
        examples: [
            'which domains are offered', 'what are the tech domains in the software internship',
            'please share details of the tech domains offered under this internship program',
            'what domains are available', 'list of internship domains', 'which domains are open for new interns',
            'what domains can i choose when i register', 'details about the domains in the internship'
        ],
        answer: 'Fifteen domains are open to new interns.\n\n' +
            'Tech:\n' +
            '• Software Engineering: requirements, system design, design patterns, clean code, testing, and database and API design.\n' +
            '• Artificial Intelligence: machine-learning models in Python, from preparing data to training and evaluating them, and working with text (NLP).\n' +
            '• Data Science: cleaning and exploring data in Python, visualisation, statistics and machine learning.\n' +
            '• Cyber Security: networking and Linux, the OWASP Top 10, cryptography, ethical hacking, malware analysis and incident response.\n' +
            '• Python Development: the language from the basics to object-oriented Python, testing with pytest, APIs and working with data.\n' +
            '• Java Development: core Java and object-oriented design, collections, streams, files and concurrency.\n' +
            '• Web Development: HTML, CSS and JavaScript, responsive layouts, APIs and React.\n' +
            '• MERN Stack Development: MongoDB, Express, React and Node.js, from REST APIs and sign-in to real-time apps.\n' +
            '• Flutter Development: Dart and Flutter widgets, state management, REST APIs, Firebase and testing apps.\n' +
            '• DevOps with AWS: Linux and shell scripting, Git, continuous integration, Docker and AWS.\n\n' +
            'Business and other:\n' +
            '• Business Development: markets and customers, finding leads, the sales process, negotiation and partnerships.\n' +
            '• HR: recruitment and interviewing, onboarding, employment law basics, performance management and engagement.\n' +
            '• Space Intern: orbital mechanics, rockets and spacecraft, satellites, space data and mission design.\n' +
            '• Venture Capital: how funds work, finding and judging startups, valuation, term sheets and due diligence.\n' +
            '• Finance: financial statements and ratios, risk and return, markets, valuation and corporate finance.\n\n' +
            'Read more about each one at {{portalUrl}}/domains.\n\n' +
            'You choose your domain (up to two) when you register: {{registerUrl}}. Being selected on a job site does not register you.'
    },
    {
        // One registration makes one record with one Employee ID and at most two
        // domains (controllers/registerHubController.js).
        key: 'several-programs',
        question: 'I applied for several internship programs. Do I get an Employee ID for each one?',
        examples: [
            'employee id not received for my python java and devops internship programs',
            'employee id not received for 3 month python developer java developer and devops project based internship programs',
            'i applied for three internship programs and got no employee id for any of them',
            'do i get a separate employee id for each internship program', 'selected for multiple internships need employee id for all',
            'can i do more than one internship at the same time', 'can i join three domains',
            'can i choose two domains', 'how many domains can i choose', 'do two domains have two employee ids'
        ],
        answer: 'You register once and get one Employee ID, not one for each program. You can choose up to two domains when ' +
            'you register, and the same Employee ID covers both. If you were selected for more than two, pick the two you want most.\n\n' +
            'Not registered yet? Register at {{registerUrl}}, choose your plan and your one or two domains, and you get your ' +
            'Employee ID straight away. Being selected on a job site does not register you here.\n\n' +
            'Already registered? Sign in at {{loginUrl}} with the email address you registered with, and your Employee ID is at ' +
            'the top of your dashboard.'
    },
    {
        key: 'free-plan-and-stipend',
        question: 'Does the free 45 Days plan have a stipend? The job site said I will get one.',
        examples: [
            'it shows free for 45 days will i get a stipend', 'is there a stipend on the free 45 days plan',
            'unstop says i will get a stipend', 'i registered on unstop and it shows i will get stipend',
            'the listing mentioned a stipend but the 45 days plan has no stipend', 'which free plan has a stipend',
            'do i get a stipend if i choose the free 3 months plan',
            'the unstop listing advertised a stipend of 1000 per month will i receive it on the free 3 month track',
            'will i receive the monthly stipend advertised on unstop if i select the free 3 month internship',
            'does the stipend depend on task completion performance or attendance',
            'confirm whether i will get the advertised monthly stipend before i complete my registration'
        ],
        answer: '"Free" and "stipend" are two different things. Free means you pay nothing to join; a stipend is money you can earn.\n' +
            '• 45 Days or 3 Months: free to join, no stipend.\n' +
            '• 6 Months: free to join, and you can earn a stipend.\n' +
            '• 1 Week, 15 Days or 1 Month: these have a fee, and no stipend.\n\n' +
            'The stipend is not guaranteed, even on 6 Months. You need at least 75% attendance, then you clear an interview in ' +
            'Software Development, AI / ML, Data Science or Cybersecurity, and then you do very good work on the real project you are given.\n\n' +
            'You choose your plan when you register: {{registerUrl}}. If a job site listing told you something different, reply ' +
            'with a screenshot of it, and a member of the team will look at it.'
    },
    {
        key: 'google-form-free-but-portal-asks-fee',
        question: 'I filled in the Google Form for free, so why is the portal asking me to pay a fee?',
        examples: [
            'the portal is asking for a fee but it was free when i registered through the google form',
            'google form registration was free now the portal says pay the fee',
            'i registered free from the google form but the portal wants payment',
            'why is the portal asking me to pay when the google form said free',
            'it was free in the google form and now it is showing a fee and i have no id',
            'portal showing payment after free google form registration'
        ],
        answer: 'You do not have to pay to join. The portal asks for money only if a plan with a fee is chosen:\n' +
            '• Free: 45 Days, 3 Months and 6 Months.\n' +
            '• With a fee: 1 Week ₹2000, 15 Days ₹1500 and 1 Month ₹1000.\n\n' +
            'The Google Form does not register you on the portal, so it does not give you an Employee ID.\n\n' +
            'Not registered on the portal yet? Register at {{registerUrl}} and choose a plan marked "free". You get your ' +
            'Employee ID straight away.\n\n' +
            'Already registered and seeing a payment screen? Your account is on a plan with a fee. If you want a free plan, ' +
            'do not pay: reply with the plan you want, and a member of the team will look at it.'
    },
    {
        // Letters issued before 22 Dec 2026 could print "45 Days" for any plan (#486).
        // Duration only: the matcher sends every question about an end date to a person.
        key: 'offer-letter-duration-mismatch',
        question: 'My offer letter says 45 days, but I chose a longer plan. Which duration is correct?',
        examples: [
            'offer letter duration does not match my plan', 'offer letter mentions 45 days but i was told 3 months',
            'please confirm the correct duration in my offer letter', 'wrong duration in my offer letter',
            'my offer letter says 45 days but i chose 6 months', 'offer letter shows 45 days instead of 3 months',
            'internship duration is wrong on the offer letter'
        ],
        answer: 'The plan on your account is the one that counts. Sign in at {{loginUrl}} and look at your profile card: ' +
            'your plan is shown under your Employee ID.\n\n' +
            'Some offer letters issued before 22 December 2026 printed "45 Days" for every plan. That was our mistake, and ' +
            'it is fixed for new letters. If your account shows a different plan from your letter, the "45 Days" on the ' +
            'letter is wrong.\n\n' +
            'A letter already issued does not change by itself. If yours is wrong, reply to this email to ask for a ' +
            'corrected one, and a member of the team will look at it.'
    },
    {
        // Registration sets joiningDate to the day itself; the form asks for no start date.
        // Moving it is a change to the account, so a person decides that.
        key: 'attendance-start-date',
        question: 'My internship joining date is later. When should I start marking my attendance?',
        examples: [
            'from which date should i start marking attendance', 'when should i start marking the attendance',
            'my joining date is next month when do i start attendance', 'is my 45 days counted from my joining date',
            'from which day is my internship counted', 'do i mark attendance before my joining date',
            'when does my internship start counting', 'i set a later joining date when does my attendance start'
        ],
        answer: 'Sign in at {{loginUrl}} and look at the "Joined" date on your profile card, next to your plan. Your ' +
            'internship and your attendance are counted from that date, and it is day 1 of your plan.\n\n' +
            'The portal normally sets it to the day you registered, not to a later date you filled in on a form:\n' +
            '• If it shows the day you registered, your internship is already running. Mark your attendance from today, ' +
            'every day from Monday to Saturday.\n' +
            '• If it shows a later date, start marking from that date.\n\n' +
            'If you can only start later than the date shown, reply with your Employee ID and the date you can start, and ' +
            'a member of the team will look at whether it can be changed.\n\n' +
            'The Letter of Completion (your internship certificate, free) comes after your internship ends. For it you ' +
            'need all your weekly tasks in the Task Journey approved and attendance above 75%.'
    },
    {
        // Asked after registering, as a numbered list: role, daily work, training, mentor,
        // projects, hours, what is mandatory, fees, the certificate and the offer letter.
        // `before-joining-questions` is the same for someone who has not registered yet.
        key: 'registered-intern-full-process',
        question: 'I have registered. What are my role, daily tasks, training, mentor, working hours, fees and the rules for my certificate and offer letter?',
        examples: [
            'i have registered please explain the complete internship process and my responsibilities',
            'what will be my exact role and responsibilities as an intern',
            'what tasks and activities am i expected to complete daily',
            'will i receive proper training before starting the internship tasks',
            'will a coordinator or mentor guide me throughout the internship',
            'how will i receive my daily tasks and project assignments',
            'what are the working hours and internship duration',
            'are daily attendance training sessions central scrum and hiring posts mandatory',
            'what are the requirements for completing the internship and receiving the certificate',
            'as a fresher please explain the process step by step so i can proceed correctly'
        ],
        answer: '1. Role: you are an intern in the domain you chose when you registered. You learn and practise it ' +
            'week by week, complete your tasks, keep your attendance up and do the daily posting task.\n\n' +
            '2. Every day, Monday to Saturday: mark your attendance (on your dashboard open 🪪 Attendance, fill in the ' +
            'official Google Form, then click "Mark Today\'s Attendance"), join the Central Scrum so your coordinator ' +
            'can mark your attendance too, do the Daily Job Posting Task on the Task Journey page, and work on the ' +
            'current week in 🪙 Task Journey.\n\n' +
            '3. Training: it is built into the Task Journey. Each week has a video to watch and a quiz to pass. Live ' +
            'training sessions are scheduled for each batch by our team and announced when they begin, and you do not ' +
            'need to wait for them to start.\n\n' +
            '4. Mentor: your domain coordinator. The "My Coordinator" card, under 🏆 Extras & Badges on your dashboard, ' +
            'shows their name, email and WhatsApp number. You can also ask in your Domain Chat.\n\n' +
            '5. Tasks and projects: weekly tasks are in 🪙 Task Journey. Watch at least 80% of the video, then pass the ' +
            'quiz; the next week opens once every task of the current week is approved. Tasks your coordinator posts ' +
            'are under My Tasks. By joining the Central Scrum you can be assigned real projects. See what your domain ' +
            'covers at {{portalUrl}}/domains.\n\n' +
            '6. Hours and duration: working hours are flexible, and about 3 hours a day is a good guide. The duration ' +
            'is the plan you chose when you registered; your dashboard shows it next to your joined date.\n\n' +
            '7. What is mandatory: attendance of at least 75%, where a day counts only when both your own attendance ' +
            'and your coordinator\'s are marked (the coordinator marks it only on days you join the Central Scrum), ' +
            'and the Daily Job Posting Task, in every domain.\n\n' +
            '8. Fees: the 45 Days, 3 Months and 6 Months plans are free, and so are registration, the Employee ID, the ' +
            'offer letter and the Letter of Completion. Only the fast-track plans (1 Week ₹2000, 15 Days ₹1500, ' +
            '1 Month ₹1000) and the optional course certificates have a price.\n\n' +
            '9. Certificate: your Letter of Completion is issued after your internship ends, once all your weekly ' +
            'tasks in the Task Journey are approved and your attendance is above 75%.\n\n' +
            '10. Offer letter: upload your address proof and latest college marksheet under My Documents → Upload ' +
            'Documents. Once HR approves both, the letter is emailed to you and appears in My Documents. No other form ' +
            'is needed.\n\n' +
            "11. Meeting links and groups: the daily scrum runs through your domain's WhatsApp group, so its meeting " +
            'links and timings are shared there, not by email. Join it from your dashboard: open Guidelines, then ' +
            'Communication & Support.'
    },
    {
        // A new intern asking where the sessions are. The times are not in the portal:
        // the groups announce them, so the answer points there and promises no time.
        key: 'session-links-and-timings',
        question: 'Where do I find the meeting links and timings for the daily sessions?',
        examples: [
            'where can i find the meeting links for the sessions', 'what is the daily schedule morning and evening sessions',
            'will the meeting links be shared through email whatsapp or the student portal',
            'are both the morning and evening sessions mandatory', 'where is the link for the daily scrum meeting',
            'what time is the central scrum', 'how do i join the daily meeting', 'i did not get the meeting link',
            'is there an official whatsapp or telegram group for internship updates',
            'do i need to attend both sessions to maintain my attendance'
        ],
        answer: "The daily scrum meeting runs through your domain's WhatsApp group, so its meeting links and timings " +
            'are shared there, not by email. To join the group, sign in to your dashboard and open Guidelines, then ' +
            'Communication & Support; the "WhatsApp Community Groups" box on the dashboard lists every group too. ' +
            'If you do not see a link for a session, ask your coordinator: the "My Coordinator" card, under ' +
            '🏆 Extras & Badges on your dashboard, shows their name and WhatsApp number.\n\n' +
            'Please join the scrum every day from Monday to Saturday. The official attendance Google Form is filled ' +
            'in twice a day, once in the morning and once in the evening, and your coordinator marks your attendance ' +
            'only on days you join the Central Scrum. A day counts only when both are marked.'
    },
];
