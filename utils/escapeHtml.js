'use strict';

/**
 * Text into HTML — the one escaper for mail bodies.
 *
 * Every value a person typed (a name, an Employee ID, a UPI reference, a
 * booking title, a mentor's slot) goes through this before it is placed in an
 * email's HTML, so it reads as the text it is and can never become markup or a
 * link in a TEN-branded message, the HR inbox included.
 *
 * utils/mailer.js exports it too, as it always has. It lives in its own file so
 * a mail template can escape without loading the SMTP transport — and a test
 * that stubs the transport still gets the real escaper.
 */
function escapeHtml(value) {
    return String(value == null ? '' : value)
        .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

module.exports = { escapeHtml };
