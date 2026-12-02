/**
 * The Resume and Job portals show a student only their own saved work.
 *
 * Both portals keep the student's work in localStorage: the resume agent's
 * memory (the resume text, name, e-mail, phone, tailored versions), its past
 * conversations, and the resume or job handed from one portal to the other.
 * localStorage belongs to the browser, not to an account, and the portals read
 * it as they open. On a shared or college machine the next student to sign in
 * was shown the previous student's conversations, could hand their resume to
 * the job search, and the agent answered from it.
 *
 * The studio gate (middleware/studioGate.js) sets an opaque per-account tag,
 * `ten_studio_owner`, on the page it serves. This runs before the portal's
 * own script and compares it with the tag the stored work was saved under:
 * work saved under another account, or under none, is removed before the
 * portal can read it. The same student keeps their work across visits and
 * sign-ins; a different student starts empty. Every sign-in route counts,
 * because the check is made where the work is used, not where people sign in.
 *
 * Include on the Resume and Job portal pages only, as a plain (non-module)
 * script ahead of the bundle, in BOTH the *-portal-app/index.html template
 * and the built public/<portal>/index.html.
 */
(function () {
  'use strict';

  /* Everything the two portals keep about the person using them. */
  var KEYS = [
    'ten_resume_agent_session',
    'ten_resume_agent_archives',
    'ten_handoff_resume',
    'ten_handoff_job',
    'ten_job_tracker'
  ];
  var MARK = 'ten_studio_owner';      // localStorage: whose work the keys hold
  var COOKIE = 'ten_studio_owner';    // set by the studio gate with this page

  function cookie(name) {
    var parts = (document.cookie || '').split(';');
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].replace(/^\s+/, '');
      if (p.indexOf(name + '=') === 0) {
        try { return decodeURIComponent(p.slice(name.length + 1)); } catch (e) { return ''; }
      }
    }
    return '';
  }

  var store;
  try { store = window.localStorage; if (!store) return; } catch (e) { return; }   // nothing stored, nothing to show
  function get(key) { try { return store.getItem(key); } catch (e) { return null; } }

  var owner = cookie(COOKIE);

  /* A session the agent handed out names its owner; one naming anyone else
     came from another account, whatever the mark says. */
  function foreignSession(s) {
    return !!s && (typeof s !== 'object' || s.owner !== owner);
  }

  var drop = !owner || get(MARK) !== owner;
  if (!drop) {
    try {
      drop = foreignSession(JSON.parse(get('ten_resume_agent_session') || 'null'));
      var archives = JSON.parse(get('ten_resume_agent_archives') || '[]');
      if (!drop && Array.isArray(archives)) {
        for (var i = 0; i < archives.length && !drop; i++) drop = foreignSession(archives[i] && archives[i].session);
      }
    } catch (e) { drop = true; }
  }

  if (drop) {
    for (var k = 0; k < KEYS.length; k++) { try { store.removeItem(KEYS[k]); } catch (e) { /* blocked */ } }
  }
  try {
    if (owner) store.setItem(MARK, owner); else store.removeItem(MARK);
  } catch (e) { /* storage full or blocked: the work above is already gone */ }
})();
