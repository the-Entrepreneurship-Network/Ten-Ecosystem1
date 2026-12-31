'use strict';

/**
 * The hiring post interns share every day (Daily Job Posting Task on the tasks
 * page) names every domain open to new sign-ups. On the stipend it says what
 * the team's notice of December 2026 says: earned on the 6-month tenure, after
 * an interview in one of four domains, not "pay from Day 1" or coins (coins are
 * a discount, never cash). The page shows the post and Copy puts DJP_SHARE_MSG
 * on the clipboard, so both are checked.
 */
const fs = require('fs');
const path = require('path');
const { SELECTABLE_DOMAIN_NAMES } = require('../../config/domains');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'v2-tasks.html'), 'utf8');
const shown = html.match(/id="djpShareText">([\s\S]*?)<div style="display:flex;flex-wrap:wrap/)[1]
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const copied = html.match(/const DJP_SHARE_MSG = `([\s\S]*?)`;/)[1];

test.each([['shown', shown], ['copied', copied]])('the %s hiring post names the open domains and follows the stipend notice', (_, post) => {
    expect(post.match(/Open Domains: (.+)/)[1].split(' · ').sort()).toEqual([...SELECTABLE_DOMAIN_NAMES].sort());
    expect(post).toContain('Take the 6-month tenure, clear the interview in Software Development, AI/ML, Data Science or Cybersecurity, get a real industry project');
    expect(post).not.toMatch(/Day 1|₹|coin/i);
    // 1 Month is a paid fast-track plan, and the post says Apply Now (FREE).
    expect(post).not.toContain('1 Month');
});
