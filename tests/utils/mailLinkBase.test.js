'use strict';

/**
 * Where the link in a password-reset mail opens.
 *
 * Outside production, forgot-password built the link from the request's Host
 * and X-Forwarded-Proto headers, and those are whatever the sender typed: the
 * account owner's mail then carried a live reset token to a site the sender
 * chose. NODE_ENV alone decided, and a server started without it took that
 * path. Links now open the portal's configured address (PORTAL_URL, from
 * BASE_URL), as every other mail's do; a developer's request to localhost
 * still gets a localhost link, so a reset mail sent while testing works.
 */
const { linkBase, PORTAL_URL } = require('../../utils/mailer');

const ENV = process.env.NODE_ENV;
afterEach(() => { process.env.NODE_ENV = ENV; });

const req = (headers) => ({ headers });
const FORGED = ['evil.example', 'evil.example:8443', 'localhost.evil.example', 'localhost:3000.evil.example',
  '127.0.0.1.evil.example', 'evil.example/localhost:3000', 'localhost:3000@evil.example', ''];

describe('in production', () => {
  beforeEach(() => { process.env.NODE_ENV = 'production'; });

  test.each([...FORGED, 'localhost:3000'])('Host "%s" gives the portal address', (host) => {
    expect(linkBase(req({ host, 'x-forwarded-proto': 'http' }))).toBe(PORTAL_URL);
  });
});

describe('outside production', () => {
  beforeEach(() => { process.env.NODE_ENV = 'development'; });

  test.each(FORGED)('a forged Host "%s" never becomes the link', (host) => {
    expect(linkBase(req({ host, 'x-forwarded-proto': 'javascript' }))).toBe(PORTAL_URL);
  });

  test('a developer on this machine gets a link to it, always over plain http', () => {
    expect(linkBase(req({ host: 'localhost:3000' }))).toBe('http://localhost:3000');
    expect(linkBase(req({ host: '127.0.0.1:5000', 'x-forwarded-proto': 'javascript' }))).toBe('http://127.0.0.1:5000');
    expect(linkBase(req({ host: '[::1]:3000' }))).toBe('http://[::1]:3000');
    expect(linkBase(req({ host: 'LOCALHOST' }))).toBe('http://localhost');
  });

  test('with no request, the portal address', () => {
    expect(linkBase()).toBe(PORTAL_URL);
    expect(linkBase({})).toBe(PORTAL_URL);
  });
});
