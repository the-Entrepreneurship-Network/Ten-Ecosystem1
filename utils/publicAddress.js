'use strict';

const dns = require('dns');
const net = require('net');

/*
 * The address comes from a student, and the server is the one opening it, so
 * it must not be able to reach the server's own network: localhost, the
 * private ranges, or the cloud metadata address (169.254.169.254) that hands
 * out the machine's credentials. Every hop of a redirect is checked again, and
 * the connection goes to the address that was checked, not a second lookup.
 */
function isPublicAddress(ip) {
    if (net.isIPv4(ip)) {
        const [a, b, c] = ip.split('.').map(Number);
        if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
        if (a === 100 && b >= 64 && b <= 127) return false;     // shared address space
        if (a === 169 && b === 254) return false;                // link-local, cloud metadata
        if (a === 172 && b >= 16 && b <= 31) return false;
        if (a === 192 && b === 168) return false;
        if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
        if (a === 198 && (b === 18 || b === 19)) return false;
        return true;
    }
    if (net.isIPv6(ip)) {
        const x = ip.toLowerCase();
        if (x.startsWith('::ffff:')) return isPublicAddress(x.slice(7));
        if (x === '::' || x === '::1' || x.startsWith('ff')) return false;
        if (/^f[cd]/.test(x) || /^fe[89ab]/.test(x)) return false;   // unique-local, link-local
        return true;
    }
    return false;
}

function guardedLookup(hostname, options, callback) {
    dns.lookup(hostname, { all: true }, (err, addresses) => {
        if (err) return callback(err);
        if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) {
            return callback(Object.assign(new Error('blocked address'), { code: 'EBLOCKED' }));
        }
        // Newer Node asks for every address at once.
        if (options && options.all) return callback(null, addresses);
        return callback(null, addresses[0].address, addresses[0].family);
    });
}

module.exports = { isPublicAddress, guardedLookup };
