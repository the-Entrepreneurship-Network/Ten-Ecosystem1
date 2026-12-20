'use strict';

/**
 * The hiring post interns share every day (Daily Job Posting Task on the tasks
 * page) says what the team's stipend notice of December 2026 says: four
 * domains, and a stipend earned on the 6-month tenure, not "pay from Day 1" or
 * coins (coins are a discount, never cash). The page shows the post and Copy
 * puts DJP_SHARE_MSG on the clipboard, so both are checked.
 */
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'v2-tasks.html'), 'utf8');
const shown = html.match(/id="djpShareText">([\s\S]*?)<div style="display:flex;flex-wrap:wrap/)[1]
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const copied = html.match(/const DJP_SHARE_MSG = `([\s\S]*?)`;/)[1];

test.each([['shown', shown], ['copied', copied]])('the %s hiring post follows the stipend notice', (_, post) => {
    expect(post).toContain('Open Domains: Software Development · AI/ML · Data Science · Cybersecurity');
    expect(post).toContain('Take the 6-month tenure, clear the interview, get a real industry project');
    expect(post).not.toMatch(/Day 1|₹|coin/i);
    // 1 Month is a paid fast-track plan, and the post says Apply Now (FREE).
    expect(post).not.toContain('1 Month');
});
