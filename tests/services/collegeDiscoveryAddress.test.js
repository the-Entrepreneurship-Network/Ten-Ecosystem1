'use strict';

/**
 * The college crawler fetches sites named by search results and by links on
 * other pages. It must not fetch the server's own private network: a site
 * address that resolves to a private address gets no request at all.
 */
const http = require('http');
const { discoverFromSite } = require('../../services/collegeDiscovery');

describe('college discovery fetches only public addresses', () => {
    let server;
    let hits = 0;

    beforeAll((done) => {
        server = http.createServer((req, res) => {
            hits += 1;
            res.writeHead(200, { 'content-type': 'text/html' });
            res.end('<p>Placement cell: placement@college.example</p>');
        });
        server.listen(0, '127.0.0.1', done);
    });

    afterAll((done) => { server.close(done); });

    it('sends no request to a loopback site', async () => {
        const { port } = server.address();
        const rows = await discoverFromSite(`http://127.0.0.1:${port}`, { college: 'Test College' });
        expect(hits).toBe(0);
        expect(rows).toEqual([]);
    });
});
