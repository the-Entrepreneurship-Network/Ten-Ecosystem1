/*
 * Filters the cards in #list by the form #filters above them. Every word typed
 * must appear in a card; each <select> must equal the card's data-<name>. The
 * choices are kept in the address, so the home page's search and the industry
 * links open a filtered list, and a filtered list can be shared. Without this
 * script the form stays hidden and every card shows.
 */
(function () {
  var form = document.getElementById('filters');
  var list = document.getElementById('list');
  var count = document.getElementById('count');
  var empty = document.getElementById('empty');
  if (!form || !list || !count) return;
  var cards = [].slice.call(list.children);
  var noun = count.getAttribute('data-noun').split('|');
  var fields = [].slice.call(form.querySelectorAll('input[name], select[name]'));

  var params = new URLSearchParams(location.search);
  fields.forEach(function (f) { if (params.has(f.name)) f.value = params.get(f.name); });

  function run() {
    var words = form.q.value.toLowerCase().split(/\s+/).filter(Boolean);
    var shown = 0;
    var kept = new URLSearchParams();
    fields.forEach(function (f) { if (f.value.trim()) kept.set(f.name, f.value.trim()); });
    cards.forEach(function (card) {
      var ok = words.every(function (w) { return card.dataset.q.indexOf(w) !== -1; });
      fields.forEach(function (f) { if (f.tagName === 'SELECT' && f.value && card.dataset[f.name] !== f.value) ok = false; });
      card.hidden = !ok;
      if (ok) shown++;
    });
    count.textContent = shown + ' ' + noun[shown === 1 ? 0 : 1];
    if (empty) empty.hidden = shown > 0;
    var qs = kept.toString();
    history.replaceState(null, '', qs ? '?' + qs : location.pathname);
  }

  form.addEventListener('input', run);
  form.addEventListener('change', run);
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  form.addEventListener('reset', function () { setTimeout(run, 0); });
  form.hidden = false;
  run();
})();
