/*
 * New Year 2027: the wishes and the fireworks, shared by the gift page
 * (/newyear) and the banner a student sees at their first sign-in on 1 or 2
 * January. The dashboard loads it with data-banner. After 2 January the banner
 * no longer shows; the script can go once the offer is over.
 */
(function () {
  var WISHES = {
    'DevOps with AWS': 'May every deployment of 2027 go green on the first try.',
    'Python Development': 'May your code run clean and your bugs stay small in 2027.',
    'Java Development': 'May 2027 bring you strong builds and no null pointers.',
    'Web Development': 'May every page you build in 2027 load fast and look beautiful.',
    'MERN Stack Development': 'From database to screen, may everything connect for you in 2027.',
    'Artificial Intelligence': 'May your models, and you, keep learning all through 2027.',
    'Data Science': 'May your 2027 chart go only one way: up.',
    'Cyber Security': 'May your 2027 be safe, strong and full of solved puzzles.',
    'Software Engineering': 'May 2027 be the year you build something you are proud of.',
    'Flutter Development': 'One code, every screen: may your work reach everyone in 2027.',
    'Business Development': 'May 2027 open the right doors, and may you walk through them.',
    'HR': 'May 2027 bring you good people and great conversations.',
    'Space Intern': 'Aim high in 2027. You already look at the stars.',
    'Venture Capital': 'May you spot the next big idea in 2027, or start it yourself.',
    'Finance': 'May your 2027 grow like good interest: a little every single day.'
  };
  function wish(domain) { return WISHES[domain] || 'May 2027 be your best year of learning so far.'; }

  /* Fireworks that fill a canvas. burst(x, y) adds one; stop() ends them. */
  function fireworks(canvas) {
    var ctx = canvas.getContext('2d'), sparks = [], rockets = [], flashes = [], w = 0, h = 0, last = 0, next = 0, on = true;
    var COLORS = ['#FFD76A', '#FF8A5C', '#7FD1FF', '#FF6FA3', '#B6F09C', '#FFF3C4'];
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return { burst: function () {}, stop: function () {} };

    function size() {
      var d = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * d; canvas.height = h * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
    }
    function burst(x, y, big) {
      var n = big ? 130 : 84, ring = !big && Math.random() < 0.3, reach = Math.max(200, Math.min(w, h) * 0.55) * (big ? 1.5 : 1);
      var color = COLORS[Math.floor(Math.random() * COLORS.length)], second = COLORS[Math.floor(Math.random() * COLORS.length)];
      for (var i = 0; i < n; i++) {
        var a = Math.PI * 2 * i / n + Math.random() * 0.12, v = ring ? reach * 0.8 : reach * (0.25 + 0.75 * Math.random());
        sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, fade: 0.5 + Math.random() * 0.45, c: i % 5 === 0 ? second : color });
      }
      flashes.push({ x: x, y: y, r: reach * 0.5, life: 1, c: color });
    }
    function line(x, y, vx, vy, len, color, alpha, width) {
      ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width;
      ctx.beginPath(); ctx.moveTo(x - vx * len, y - vy * len); ctx.lineTo(x, y); ctx.stroke();
    }
    function frame(t) {
      if (!on) return;
      if (!canvas.isConnected) { stop(); return; }
      var dt = Math.min((t - last) / 1000 || 0, 0.05); last = t;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      if (t > next) {
        rockets.push({ x: w * (0.12 + Math.random() * 0.76), y: h, vy: -h * (0.75 + Math.random() * 0.35), top: h * (0.1 + Math.random() * 0.32) });
        next = t + 420 + Math.random() * 900;
      }
      rockets = rockets.filter(function (r) {
        r.y += r.vy * dt; r.vy *= 1 - 0.55 * dt;
        line(r.x, r.y, 0, r.vy, 0.05, '#FFE9A8', 0.9, 2);
        if (r.y > r.top) return true;
        burst(r.x, r.y); return false;
      });
      flashes = flashes.filter(function (f) {
        var g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
        g.addColorStop(0, f.c); g.addColorStop(1, 'transparent');
        ctx.globalAlpha = f.life * 0.34; ctx.fillStyle = g; ctx.fillRect(f.x - f.r, f.y - f.r, 2 * f.r, 2 * f.r);
        return (f.life -= 2.4 * dt) > 0;
      });
      sparks = sparks.filter(function (s) {
        s.vx *= 1 - 1.5 * dt; s.vy = s.vy * (1 - 1.5 * dt) + 70 * dt;
        s.x += s.vx * dt; s.y += s.vy * dt; s.life -= s.fade * dt;
        if (s.life <= 0) return false;
        line(s.x, s.y, s.vx, s.vy, 0.1, s.c, s.life * (0.65 + 0.35 * Math.random()), 2.2);
        return true;
      });
      requestAnimationFrame(frame);
    }
    function stop() { on = false; window.removeEventListener('resize', size); ctx.clearRect(0, 0, w, h); }

    size();
    window.addEventListener('resize', size);
    requestAnimationFrame(frame);
    return { burst: burst, stop: stop };
  }

  window.TENNewYear = { wish: wish, fireworks: fireworks };

  /* ------------------------------------------------- the dashboard banner */

  var tag = document.currentScript;
  if (!tag || !tag.hasAttribute('data-banner')) return;
  var today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  if (today !== '2027-01-01' && today !== '2027-01-02') return;

  var me = {}, key;
  try {
    me = JSON.parse(localStorage.getItem('student') || '{}') || {};
    var id = me.employeeId || localStorage.getItem('employeeId');
    key = 'ten_newyear_2027:' + id;
    if (!id || localStorage.getItem(key)) return;
  } catch (e) { return; }

  var first = String(me.name || localStorage.getItem('studentName') || '').trim().split(/\s+/)
    .filter(function (p) { return p.replace(/[^A-Za-z\u00C0-\uFFFF]/g, '').length > 1; })[0] || '';
  if (first && (first === first.toUpperCase() || first === first.toLowerCase())) first = first[0].toUpperCase() + first.slice(1).toLowerCase();

  var css = document.createElement('style');
  css.textContent = '@import url("https://fonts.googleapis.com/css2?family=Playfair+Display:wght@800&display=swap");' +
    '#tenNewYear{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;padding:24px;box-sizing:border-box;z-index:2147483000;' +
      'background:radial-gradient(120% 70% at 50% 108%,#5a3410 0%,rgba(38,24,28,.9) 34%,transparent 62%),linear-gradient(#060A18,#101A36);color:#F7F2E4;text-align:center;overflow:auto}' +
    '#tenNewYear[open]{display:grid;place-items:center}' +
    '#tenNewYear::backdrop{background:#060A18}' +
    '#tenNewYear canvas{position:fixed;inset:0;width:100%;height:100%;pointer-events:none}' +
    '#tenNewYear .in{position:relative;max-width:560px;font-family:"Plus Jakarta Sans",system-ui,sans-serif}' +
    '#tenNewYear .yr{font:800 clamp(76px,24vw,150px)/.95 "Playfair Display",Georgia,serif;background:linear-gradient(#FFF1C2,#D4AF37 62%,#A97D18);-webkit-background-clip:text;background-clip:text;color:transparent;font-variant-numeric:lining-nums}' +
    '#tenNewYear .hi{font:800 clamp(28px,7vw,44px)/1.15 "Playfair Display",Georgia,serif;margin:10px 0 12px;color:#F7F2E4}' +
    '#tenNewYear p{font-size:16px;line-height:1.6;color:#D8D2C0;margin:0 0 10px}' +
    '#tenNewYear .go{display:inline-block;margin:16px 0 6px;padding:15px 30px;border-radius:12px;background:#D4AF37;color:#1A1204;font-weight:800;font-size:16px;text-decoration:none}' +
    '#tenNewYear button{display:block;margin:10px auto 0;padding:10px 16px;background:none;border:0;color:#D8D2C0;font:600 14px "Plus Jakarta Sans",system-ui,sans-serif;text-decoration:underline;cursor:pointer}' +
    '#tenNewYear a:focus-visible,#tenNewYear button:focus-visible{outline:3px solid #FFE9A8;outline-offset:3px}';
  document.head.appendChild(css);

  var box = document.createElement('dialog');
  box.id = 'tenNewYear';
  box.setAttribute('aria-labelledby', 'tenNewYearTitle');
  box.innerHTML = '<canvas aria-hidden="true"></canvas><div class="in"><div class="yr" aria-hidden="true">2027</div>' +
    '<div class="hi" id="tenNewYearTitle" role="heading" aria-level="2"></div><p class="w"></p><p>Thank you for learning with TEN. We have a special gift for you.</p>' +
    '<a class="go" href="/newyear">Open your gift</a><button type="button">Go to my dashboard</button></div>';
  box.querySelector('.hi').textContent = 'Happy New Year' + (first ? ', ' + first : '') + '!';
  box.querySelector('.w').textContent = wish(me.domain);
  document.body.appendChild(box);
  if (box.showModal) box.showModal(); else box.setAttribute('open', '');     // the browser's own top layer: above every other window
  var show = fireworks(box.querySelector('canvas'));

  // Seen only once they leave it, so a sign-in that had to be repeated still shows it.
  function seen() { try { localStorage.setItem(key, '1'); } catch (e) {} }
  function close() { seen(); show.stop(); box.remove(); css.remove(); }
  box.querySelector('.go').addEventListener('click', seen);
  box.querySelector('button').addEventListener('click', close);
  box.addEventListener('cancel', close);
})();
