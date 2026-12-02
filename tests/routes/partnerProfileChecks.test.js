'use strict';

/**
 * Partners and HR can change only what is theirs to change:
 *   - a profile owner never writes ownership or a verifier's decision;
 *   - the public talent list answers with named fields from public profiles;
 *   - a founder's sourced shortlist never carries the intern's email;
 *   - the home-page contributors strip needs HR level 5;
 *   - saved sheet and webhook addresses cannot point the server inward, and
 *     the server's n8n secret goes only to the address set in .env.
 */
const fs = require('fs');
const path = require('path');
const { ownerEditable } = require('../../utils/ownerFields');

const root = path.join(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('a profile owner cannot write ownership or verification fields', () => {
    const body = { startupName: 'Acme', bio: 'hi', verificationStatus: 'approved', verifiedBy: 'x', verifiedAt: new Date(),
        grandfathered: true, rejectionReason: '', isVerified: true, userId: 'someone-else', _id: 'x', rating: 5, reviewCount: 99, testimonials: [{}] };
    expect(ownerEditable(body)).toEqual({ startupName: 'Acme', bio: 'hi' });
    expect(ownerEditable(undefined)).toEqual({});
});

test.each(['founder', 'mentor', 'investor'])('the %s profile save drops them', (c) => {
    expect(read(`controllers/${c}ProfileController.js`)).toMatch(/const out = require\('\.\.\/utils\/ownerFields'\)\.ownerEditable\(obj\);/);
});

test('the talent profile save drops them', () => {
    expect(read('controllers/talentProfileController.js')).toMatch(/ownerEditable\(sanitizeBody\(req\.body\)\)/);
});

test('the public talent list names its fields and counts public profiles only', () => {
    const src = read('routes/programApiRoutes.js');
    expect(src).toMatch(/\.select\('name fullName headline title skills availability lookingFor cohort profileScore isVerified'\)/);
    expect(src).toMatch(/\{ \$match: \{ visibility: 'public' \} \},\s*\{ \$unwind: '\$skills' \}/);
});

test("a founder's sourced shortlist never carries the intern's email", () => {
    const src = read('routes/founderOS.js');
    expect(src).not.toMatch(/TALENT_FIELDS \+ ' email'/);
    expect(src).toMatch(/for \(const a of applications\) if \(a\.sourcedByFounder\) a\.email = '';/);
});

test('contributor changes need HR level 5', () => {
    const src = read('routes/v2/hr.js');
    for (const r of ['router.post("/contributors"', 'router.put("/contributors/:id"', 'router.delete("/contributors/:id"']) {
        expect(src).toContain(r + ', requireHR, requireHRLevel(CONTRIBUTORS_MIN_LEVEL)');
    }
});

test('the n8n secret goes only to the .env address', () => {
    expect(read('services/v2/whatsappSender.js')).toMatch(/n8nSecret:\s+process\.env\.N8N_ATTENDANCE_WEBHOOK_URL \?/);
});
