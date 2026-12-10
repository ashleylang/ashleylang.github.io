// Theme toggle
(function () {
  var root = document.documentElement;
  var btn = document.getElementById('theme-toggle');
  btn.addEventListener('click', function () {
    var dark = root.dataset.theme === 'dark' ||
      (!root.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
    var next = dark ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) {}
  });
  document.getElementById('year').textContent = new Date().getFullYear();
})();

// Photos: hide the broken-image icon and keep the styled placeholder until a file exists
document.querySelectorAll('.photo img').forEach(function (img) {
  function ok() { img.parentElement.classList.add('has-img'); }
  function fail() {
    var card = img.closest('.card');
    if (card) img.parentElement.remove(); else img.style.display = 'none';
  }
  if (img.complete) { img.naturalWidth ? ok() : fail(); }
  else { img.addEventListener('load', ok); img.addEventListener('error', fail); }
});

// Reveal on scroll
(function () {
  var els = document.querySelectorAll('.card, .pubs li, .gallery .photo, .feature, .about .grid-2 > *');
  els.forEach(function (e) { e.classList.add('reveal'); });
  if (!('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
  }, { threshold: 0.12 });
  els.forEach(function (e) { io.observe(e); });
})();

// Hero: roots grow in once on load from every side toward the middle, passing faintly behind the text
(function () {
  var canvas = document.getElementById('network');
  var ctx = canvas.getContext('2d');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var w, h, segs, tips, raf, rects = [], rng, mobile = false, cx = 0, cy = 0, nid = 0, drawn = 0, t0 = 0;
  var DUR = 5000;    // the whole growth animation plays in five seconds
  var FADE = .26;    // how faint a root is behind the text (1 = full strength)

  // Seeded generator: the same roots grow every time the page opens
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function css(n, d) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || d; }

  // Where the hero text sits, so roots can fade out behind it (they never steer around it)
  function measure() {
    var cr = canvas.getBoundingClientRect();
    rects = [];
    if (mobile) return;   // on phones the whole canvas is faint instead
    var els = [];
    document.querySelectorAll('.hero-panel > *').forEach(function (el) {
      if (el.tagName === 'UL') el.querySelectorAll('li').forEach(function (li) { els.push(li); }); else els.push(el);
    });
    els.forEach(function (el) {
      var rg = document.createRange(); rg.selectNodeContents(el);
      var r = rg.getBoundingClientRect(), b = el.getBoundingClientRect();
      if (!r.width) return;
      rects.push({ x1: r.left - cr.left - 10, y1: b.top - cr.top - 6, x2: r.right - cr.left + 10, y2: b.bottom - cr.top + 10 });
    });
  }
  // 1 in the open, down to FADE under the text, easing over the last 40px
  function strength(x, y) {
    var d = 1e9;
    for (var i = 0; i < rects.length; i++) {
      var a = rects[i], dx = Math.max(a.x1 - x, 0, x - a.x2), dy = Math.max(a.y1 - y, 0, y - a.y2);
      d = Math.min(d, Math.hypot(dx, dy));
    }
    return d >= 40 ? 1 : FADE + (1 - FADE) * d / 40;
  }

  // Occupancy grid: keeps roots from piling up on top of each other
  var CELL = 12, gw, gh, grid;
  function gi(x, y) { var c = Math.floor(x / CELL), r = Math.floor(y / CELL); return (c < 0 || r < 0 || c >= gw || r >= gh) ? -1 : r * gw + c; }
  function density(x, y) { var i = gi(x, y); return i < 0 ? 0 : grid[i]; }

  // Buffer between roots: a root turns away from (or stops at) any root that is not its own parent, child or ancestor
  var BUF = 12, PC = 16, pgw, pgh, pts;
  function kin(a, b) { for (var i = Math.min(a.length, b.length) - 1; i >= 0; i--) if (a[i] !== b[i]) return false; return true; }
  function blocked(x, y, path, d) {
    var c0 = Math.floor(x / PC), r0 = Math.floor(y / PC);
    for (var j = r0 - 1; j <= r0 + 1; j++) for (var i = c0 - 1; i <= c0 + 1; i++) {
      if (i < 0 || j < 0 || i >= pgw || j >= pgh) continue;
      var c = pts[j * pgw + i]; if (!c) continue;
      for (var k = 0; k < c.length; k++) {
        var p = c[k];
        if (Math.abs(p.x - x) < d && Math.abs(p.y - y) < d && Math.hypot(p.x - x, p.y - y) < d && !kin(p.o, path)) return true;
      }
    }
    return false;
  }
  function reg(x, y, path) {
    var i = Math.floor(x / PC), j = Math.floor(y / PC);
    if (i < 0 || j < 0 || i >= pgw || j >= pgh) return;
    (pts[j * pgw + i] || (pts[j * pgw + i] = [])).push({ x: x, y: y, o: path });
  }

  function seed() {
    rng = mulberry(20241111);
    segs = []; tips = []; nid = 0;
    gw = Math.ceil(w / CELL) + 1; gh = Math.ceil(h / CELL) + 1; grid = new Uint8Array(gw * gh);
    pgw = Math.ceil(w / PC) + 1; pgh = Math.ceil(h / PC) + 1; pts = new Array(pgw * pgh);
    cx = w / 2; cy = h / 2;
    // Roots start all the way around the edge of the hero and head for the middle
    var per = 2 * (w + h), n = Math.max(8, Math.round(per / 175));
    for (var i = 0; i < n; i++) {
      var s = ((i + .5) / n + (rng() - .5) * .5 / n) * per, x, y;
      if (s < w) { x = s; y = -4; }
      else if (s < w + h) { x = w + 4; y = s - w; }
      else if (s < 2 * w + h) { x = w - (s - w - h); y = h + 4; }
      else { x = -4; y = h - (s - 2 * w - h); }
      var a = Math.atan2(cy - y, cx - x) + (rng() - .5) * .5, v = 1.1 + rng() * .2, dist = Math.hypot(cx - x, cy - y);
      tips.push({ x: x, y: y, a: a, w: 2.8 + rng() * 1.2, v: v, gen: 0, fine: false, bp: 1.1, path: [++nid],
                  life: Math.round(dist * (.5 + rng() * .3) / (2.2 * v)), r: mulberry(7001 + i * 131) });
    }
  }

  function rn(t, lo, hi) { return lo + t.r() * (hi - lo); }
  function step() {
    var next = [];
    for (var i = 0; i < tips.length; i++) {
      var t = tips[i];
      for (var s = 0; s < 2 && t.life > 0; s++) {
        if (t.fine) {
          t.a += rn(t, -.5, .5);                                     // hyphae wander in any direction
        } else {
          var tg = Math.atan2(cy - t.y, cx - t.x);                   // every root is drawn gently toward the middle
          var dg = Math.atan2(Math.sin(tg - t.a), Math.cos(tg - t.a));
          t.a += rn(t, -.17, .17) + dg * (t.gen ? .03 : .05) + Math.sin((t.life + t.x) * .06) * .035;
        }
        var nx = t.x + Math.cos(t.a) * t.v * 2.2, ny = t.y + Math.sin(t.a) * t.v * 2.2;
        if (nx < -60 || nx > w + 60 || ny < -60 || ny > h + 60) { t.life = 0; break; }
        if (t.fine) {
          if (blocked(nx, ny, t.path, 4)) { t.life = 0; break; }
        } else {
          var la = 15;                                                // look ahead and ease away from neighbouring roots
          if (blocked(t.x + Math.cos(t.a) * la, t.y + Math.sin(t.a) * la, t.path, BUF)) {
            var sd = blocked(t.x + Math.cos(t.a + .6) * la, t.y + Math.sin(t.a + .6) * la, t.path, BUF) ? -1 : 1;
            t.a += sd * .22;
            nx = t.x + Math.cos(t.a) * t.v * 2.2; ny = t.y + Math.sin(t.a) * t.v * 2.2;
          }
          if (blocked(nx, ny, t.path, BUF)) {
            var ok = false, tr = [.4, -.4, .8, -.8, 1.2, -1.2];
            for (var q = 0; q < tr.length; q++) {
              var a2 = t.a + tr[q], x2 = t.x + Math.cos(a2) * t.v * 2.2, y2 = t.y + Math.sin(a2) * t.v * 2.2;
              if (!blocked(x2, y2, t.path, BUF)) { t.a = a2; nx = x2; ny = y2; ok = true; break; }
            }
            if (!ok) { t.life = 0; break; }
          }
        }
        var dens = density(nx, ny);
        if (!t.fine && t.gen > 0 && dens > 14) { t.life = 0; break; }   // retire a branch that runs into a crowded patch
        segs.push({ x1: t.x, y1: t.y, x2: nx, y2: ny, w: t.w, f: t.fine });
        if (!t.fine) reg(nx, ny, t.path);
        var gix = gi(nx, ny); if (gix >= 0 && !t.fine && grid[gix] < 255) grid[gix]++;
        t.x = nx; t.y = ny; t.life--;
        t.w = Math.max(t.fine ? .45 : .7, t.w * (t.fine ? .995 : .9975));
        // side roots: only into open soil, and always after a long bare stretch, alternating sides
        t.since = (t.since || 0) + t.v * 2.2;
        if (!t.gap) t.gap = 80 + t.r() * 70;
        var forced = t.gen < 2 && t.since > t.gap;
        if (!t.fine && t.life > 40 && dens < 8 && (forced || t.r() < (t.gen < 2 ? .03 : .016) * t.bp)) {
          var side = forced ? (t.flip = -(t.flip || (t.r() < .5 ? -1 : 1))) : (t.r() < .5 ? -1 : 1);
          var ba = t.a + side * rn(t, .5, 1.3);
          if (!blocked(t.x + Math.cos(ba) * 24, t.y + Math.sin(ba) * 24, t.path, BUF)) {
            t.since = 0; t.gap = 80 + t.r() * 70;
            next.push({ x: t.x, y: t.y, a: ba, w: t.w * rn(t, .5, .7), v: t.v * rn(t, .85, 1), gen: t.gen + 1, fine: false,
                        life: t.life * rn(t, .4, .65), bp: Math.max(.9, t.bp * .8), path: t.path.concat([++nid]), r: mulberry((t.r() * 4294967296) | 0) });
          }
        }
        // hyphae: fine strands from thin tips, free to go in any direction
        if (!t.fine && t.w < 1.8 && dens < 8 && t.r() < .03) {
          next.push({ x: t.x, y: t.y, path: t.path, a: t.r() * 6.283, w: .7, v: .55, gen: 9, fine: true, life: rn(t, 14, 36), bp: 0, r: mulberry((t.r() * 4294967296) | 0) });
        }
      }
      if (t.life > 0) next.push(t);
    }
    tips = next.length > 700 ? next.slice(0, 700) : next;
  }

  function drawRange(a, b) {
    var root = css('--root', '#cbb99f'), fine = css('--hypha', 'rgba(181,99,47,.6)');
    ctx.lineCap = 'round';
    for (var i = a; i < b; i++) {
      var g = segs[i];
      ctx.globalAlpha = rects.length ? strength((g.x1 + g.x2) / 2, (g.y1 + g.y2) / 2) : 1;
      ctx.strokeStyle = g.f ? fine : root; ctx.lineWidth = g.w;
      ctx.beginPath(); ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    drawn = b;
  }
  function draw(n) { ctx.clearRect(0, 0, w, h); drawRange(0, n == null ? segs.length : Math.min(n, segs.length)); }

  // The roots are worked out in full first, then revealed over DUR milliseconds, so the animation never drags on
  function frame(ts) {
    if (!t0) t0 = ts;
    var t = Math.min(1, (ts - t0) / DUR), p = 1 - Math.pow(1 - t, 1.4), n = Math.min(segs.length, Math.floor(p * segs.length));
    if (n > drawn) drawRange(drawn, n);
    if (t < 1) raf = requestAnimationFrame(frame); else draw();
  }

  // animate = play the growth; otherwise jump straight to the finished roots
  function run(animate) {
    cancelAnimationFrame(raf);
    var r = canvas.getBoundingClientRect();
    w = r.width; h = r.height;
    mobile = matchMedia('(max-width: 700px)').matches;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    measure(); seed();
    var guard = 0; while (tips.length && guard++ < 6000) step();
    if (animate && !reduce) { ctx.clearRect(0, 0, w, h); drawn = 0; t0 = 0; raf = requestAnimationFrame(frame); return; }
    draw();
  }

  window.replayRoots = function () { run(true); };

  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { run(false); }, 250); });
  // Repaint in the new colors when the theme changes
  new MutationObserver(function () { draw(drawn); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { draw(drawn); });

  // Start once fonts have settled so the text position is measured correctly
  var started = false;
  function go() { if (started) return; started = true; run(true); }
  if (document.fonts && document.fonts.ready) { document.fonts.ready.then(go); setTimeout(go, 800); } else go();
})();
// Theme toggle
(function () {
  var root = document.documentElement;
  var btn = document.getElementById('theme-toggle');
  btn.addEventListener('click', function () {
    var dark = root.dataset.theme === 'dark' ||
      (!root.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
    var next = dark ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) {}
  });
  document.getElementById('year').textContent = new Date().getFullYear();
})();

// Photos: hide the broken-image icon and keep the styled placeholder until a file exists
document.querySelectorAll('.photo img').forEach(function (img) {
  function ok() { img.parentElement.classList.add('has-img'); }
  function fail() {
    var card = img.closest('.card');
    if (card) img.parentElement.remove(); else img.style.display = 'none';
  }
  if (img.complete) { img.naturalWidth ? ok() : fail(); }
  else { img.addEventListener('load', ok); img.addEventListener('error', fail); }
});

// Reveal on scroll
(function () {
  var els = document.querySelectorAll('.card, .pubs li, .gallery .photo, .feature, .about .grid-2 > *');
  els.forEach(function (e) { e.classList.add('reveal'); });
  if (!('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
  }, { threshold: 0.12 });
  els.forEach(function (e) { io.observe(e); });
})();

// Hero: a fixed set of roots grows in once on load, branching around the text, then stays put
(function () {
  var canvas = document.getElementById('network');
  var ctx = canvas.getContext('2d');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var w, h, segs, tips, raf, avoid = [], rng, mobile = false;

  // Seeded generator: the same roots grow every time the page opens
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function R() { return rng(); }
  function rnd(a, b) { return a + R() * (b - a); }
  function css(n, d) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || d; }

  // Where the hero text sits, so roots can grow around it
  function measure() {
    var cr = canvas.getBoundingClientRect(), pad = 24;
    avoid = [];
    if (mobile) return;   // on phones the roots run faintly behind the text instead of around it
    var els = [];
    document.querySelectorAll('.hero-panel > *').forEach(function (el) {
      if (el.tagName === 'UL') el.querySelectorAll('li').forEach(function (li) { els.push(li); }); else els.push(el);
    });
    els.forEach(function (el) {
      var rg = document.createRange(); rg.selectNodeContents(el);
      var r = rg.getBoundingClientRect(), b = el.getBoundingClientRect();
      if (!r.width) return;
      avoid.push({ x1: r.left - cr.left - pad, y1: b.top - cr.top - Math.min(pad, 10), x2: r.right - cr.left + pad, y2: b.bottom - cr.top + pad });
    });
  }
  function clearOf(x, y) {
    for (var i = 0; i < avoid.length; i++) { var a = avoid[i]; if (x > a.x1 && x < a.x2 && y > a.y1 && y < a.y2) return false; }
    return true;
  }

  // Occupancy grid: keeps roots from piling up on top of each other
  var CELL = 12, gw, gh, grid;
  function gi(x, y) { var cx = Math.floor(x / CELL), cy = Math.floor(y / CELL); return (cx < 0 || cy < 0 || cx >= gw || cy >= gh) ? -1 : cy * gw + cx; }
  function density(x, y) { var i = gi(x, y); return i < 0 ? 0 : grid[i]; }

  function seed() {
    rng = mulberry(20241111);
    segs = []; tips = [];
    gw = Math.ceil(w / CELL) + 1; gh = Math.ceil(h / CELL) + 1; grid = new Uint8Array(gw * gh);
    var P = Math.PI;
    if (mobile) {
      // Phones: roots spread over the whole hero, behind the text (the canvas is faded in CSS)
      var M = [
        { x: w * .10, y: -4, a: P / 2 + .12, w: 3.4, v: 1.2, life: 420, bp: 1.5 },
        { x: w * .36, y: -4, a: P / 2 - .05, w: 3.0, v: 1.15, life: 360, bp: 1.5 },
        { x: w * .62, y: -4, a: P / 2 + .08, w: 3.6, v: 1.25, life: 440, bp: 1.5 },
        { x: w * .90, y: -4, a: P / 2 + .1, w: 3.2, v: 1.2, life: 400, bp: 1.5 },
        { x: -4, y: h * .22, a: .45, w: 3.0, v: 1.2, life: 360, bp: 1.5 },
        { x: w + 4, y: h * .38, a: P * .8, w: 3.2, v: 1.2, life: 360, bp: 1.5 },
        { x: -4, y: h * .62, a: .35, w: 3.0, v: 1.2, life: 340, bp: 1.5 },
        { x: w + 4, y: h * .82, a: P * .85, w: 3.0, v: 1.2, life: 300, bp: 1.4 }
      ];
      M.forEach(function (t, k) { t.tgt = P / 2; t.grav = .03; t.gen = 0; t.fine = false; t.r = mulberry(7001 + k * 131); tips.push(t); });
      return;
    }
    var minX = Infinity, maxX = 0;
    avoid.forEach(function (a) { minX = Math.min(minX, a.x1); maxX = Math.max(maxX, a.x2); });
    if (!isFinite(minX)) { minX = 40; maxX = w * .7; }
    var leftX = Math.max(8, Math.min(minX * .5, minX - 14));
    var rightX = Math.min(w - 12, maxX + (w - maxX) * .4);
    var P = Math.PI;
    // 1: enters at the top left and drifts up and off the top of the page, the way a root would if nothing confined it
    tips.push({ x: -4, y: 74, a: -.3, tgt: -.45, drift: true, grav: .05, wob: .05, w: 3.6, v: 1.15, gen: 0, fine: false, life: 700, bp: .8 });
    // 2: small root from the middle top, which finds the text and slides around it
    tips.push({ x: w * .4, y: -4, a: P / 2, tgt: P / 2, grav: .03, w: 2.6, v: 1.1, gen: 0, fine: false, life: 120, bp: .8 });
    // 3 and 4: long roots down the right side, branching freely
    tips.push({ x: rightX, y: -4, a: P / 2, tgt: P / 2, grav: .03, w: 4.2, v: 1.3, gen: 0, fine: false, life: 580, bp: 1.4 });
    tips.push({ x: w - 46, y: -4, a: P / 2 + .1, tgt: P / 2, grav: .03, w: 3.8, v: 1.25, gen: 0, fine: false, life: 540, bp: 1.4 });
    // 5: enters from the right edge, leaning in toward the page
    tips.push({ x: w + 4, y: h * .12, a: P * .62, tgt: P / 2, grav: .03, w: 3.4, v: 1.25, gen: 0, fine: false, life: 480, bp: 1.4 });
    // 6: another from the right edge, about three quarters of the way down
    tips.push({ x: w + 4, y: h * .75, a: P * .9, tgt: P / 2, grav: .035, w: 3.2, v: 1.2, gen: 0, fine: false, life: 380, bp: 1.3, branchAt: 300 });
    // top edge: roots come in from the top to fill the space the first root leaves behind
    tips.push({ x: w * .2, y: -4, a: P / 2 + .12, tgt: P / 2, grav: .03, w: 2.8, v: 1.15, gen: 0, fine: false, life: 200, bp: 1.2 });
    tips.push({ x: w * .62, y: -4, a: P / 2 - .1, tgt: P / 2, grav: .03, w: 3.2, v: 1.2, gen: 0, fine: false, life: 260, bp: 1.3 });
    tips.push({ x: w * .8, y: -4, a: P / 2 + .05, tgt: P / 2, grav: .03, w: 3.0, v: 1.15, gen: 0, fine: false, life: 220, bp: 1.3 });
    // 7 and 8: down the left margin, so the left side grows as richly as the right
    tips.push({ x: -4, y: h * .16, a: P / 2 - .45, tgt: P / 2 - .2, grav: .04, w: 3.4, v: 1.25, gen: 0, fine: false, life: 420, bp: 1.4 });
    tips.push({ x: -4, y: h * .5, a: P / 2 - .65, tgt: P / 2 - .3, grav: .035, w: 3.0, v: 1.2, gen: 0, fine: false, life: 330, bp: 1.4 });
    // 9: along the bottom edge, from the left toward the middle
    tips.push({ x: -4, y: h - 46, a: -.05, tgt: 0, lane: h - 46, grav: .05, wob: .1, w: 3.4, v: 1.2, gen: 0, fine: false, life: 470, bp: 1.3 });
    tips.forEach(function (t, k) { t.r = mulberry(7001 + k * 131); });
  }

  // Roots may run sideways and curl up a little (about 35 degrees), but not climb steeply
  var UP = .6;
  function noUp(a) {
    a = Math.atan2(Math.sin(a), Math.cos(a));
    if (a < -UP && a > -(Math.PI - UP)) a = a > -Math.PI / 2 ? -UP : -(Math.PI - UP);
    return a;
  }
  function rn(t, lo, hi) { return lo + t.r() * (hi - lo); }
  function step() {
    var next = [];
    for (var i = 0; i < tips.length; i++) {
      var t = tips[i];
      for (var s = 0; s < 2 && t.life > 0; s++) {
        if (t.fine) {
          t.a += rn(t, -.5, .5);                                     // hyphae wander in any direction
        } else {
          var tg = t.lane ? (t.laneDir ? t.laneDir + Math.max(-.45, Math.min(.45, (t.y - t.lane) * .03)) : Math.max(-.45, Math.min(.45, (t.lane - t.y) * .03))) : t.tgt;   // a lane keeps the top root hovering near the text
          var dg = Math.atan2(Math.sin(tg - t.a), Math.cos(tg - t.a));
          var wb = t.wob || .17;
          t.a = noUp(t.a + rn(t, -wb, wb) + dg * t.grav + Math.sin((t.life + t.x) * .06) * .035);
        }
        for (var q = 0; q < avoid.length; q++) {                  // steer around the text
          var A = avoid[q];
          var px = Math.max(A.x1, Math.min(t.x, A.x2)), py = Math.max(A.y1, Math.min(t.y, A.y2));
          var dx = t.x - px, dy = t.y - py, d = Math.hypot(dx, dy);
          if (d < 80) {
            var away = Math.atan2(d ? dy : t.y - (A.y1 + A.y2) / 2, d ? dx : t.x - (A.x1 + A.x2) / 2);
            var da = Math.atan2(Math.sin(away - t.a), Math.cos(away - t.a));
            t.a += da * (1 - d / 80) * .2;
            if (!t.fine) t.a = noUp(t.a);
          }
        }
        var nx = t.x + Math.cos(t.a) * t.v * 2.2, ny = t.y + Math.sin(t.a) * t.v * 2.2;
        if (ny < -8) { t.life = 0; break; }   // roots that drift off the top of the page simply leave it
        if (!clearOf(nx, ny)) { t.life = 0; break; }
        var dens = density(nx, ny);
        if (!t.fine && t.gen > 0 && !t.free && dens > 14) { t.life = 0; break; }   // starting roots never stop for crowding          // retire a root that runs into a crowded patch
        segs.push({ x1: t.x, y1: t.y, x2: nx, y2: ny, w: t.w, f: t.fine });
        var gix = gi(nx, ny); if (gix >= 0 && !t.fine && grid[gix] < 255) grid[gix]++;
        t.x = nx; t.y = ny; t.life--;
        // one planned branch: a small root that heads left and a little up, toward the buttons
        if (t.branchAt && t.life === t.branchAt) {
          t.branchAt = 0;
          next.push({ x: t.x, y: t.y, a: Math.PI + .3, tgt: Math.PI + .12, grav: .05, wob: .1, w: t.w * .75, v: 1.1,
                      gen: 1, fine: false, life: 200, bp: .8, free: true, r: mulberry(9091) });
        }
        t.w = Math.max(t.fine ? .45 : .7, t.w * (t.fine ? .995 : .9975));
        // side roots: only into open soil, and only where they have room to grow
        t.since = (t.since || 0) + t.v * 2.2;
        if (!t.gap) t.gap = 80 + t.r() * 70;
        var forced = t.gen < 2 && t.since > t.gap;      // a long bare stretch: grow a branch, alternating sides
        if (!t.fine && t.life > 40 && dens < 8 && (forced || t.r() < (t.gen < 2 ? .03 : .016) * t.bp)) {
          var side = forced ? (t.flip = -(t.flip || (t.r() < .5 ? -1 : 1))) : (t.r() < .5 ? -1 : 1);
          var ba = noUp(t.a + side * rn(t, .5, 1.3));
          if (clearOf(t.x + Math.cos(ba) * 60, t.y + Math.sin(ba) * 60)) {
            t.since = 0; t.gap = 80 + t.r() * 70;
            next.push({ x: t.x, y: t.y, a: ba, tgt: t.drift ? t.tgt : Math.PI / 2, drift: t.drift, grav: t.drift ? .05 : .035, w: t.w * rn(t, .5, .7), v: t.v * rn(t, .85, 1),
                        gen: t.gen + 1, fine: false, life: t.life * rn(t, .4, .65), bp: Math.max(.9, t.bp * .8), r: mulberry((t.r() * 4294967296) | 0) });
          }
        }
        // hyphae: fine strands from thin tips, free to go in any direction
        if (!t.fine && t.w < 1.8 && dens < 8 && t.r() < .03) {
          next.push({ x: t.x, y: t.y, a: t.r() * 6.283, w: .7, v: .55, gen: 9, fine: true, life: rn(t, 14, 36), bp: 0, r: mulberry((t.r() * 4294967296) | 0) });
        }
      }
      if (t.life > 0 && t.x > -80 && t.x < w + 80 && t.y < h + 40) next.push(t);
    }
    tips = next.length > 700 ? next.slice(0, 700) : next;
  }

  var drawn = 0;
  function drawRange(a, b) {
    var root = css('--root', '#cbb99f'), fine = css('--hypha', 'rgba(181,99,47,.6)');
    ctx.lineCap = 'round';
    for (var i = a; i < b; i++) {
      var g = segs[i];
      ctx.strokeStyle = g.f ? fine : root; ctx.lineWidth = g.w;
      ctx.beginPath(); ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2); ctx.stroke();
    }
    drawn = b;
  }
  function draw() { ctx.clearRect(0, 0, w, h); drawRange(0, segs.length); }

  // Growth runs on the clock, not the frame rate: about 50 growth steps a second (the original pace was 30)
  var last = 0, acc = 0, SPS = 50;
  function frame(ts) {
    if (!last) last = ts;
    acc += Math.min(100, ts - last) * SPS / 1000; last = ts;
    var did = false;
    while (acc >= 1 && tips.length) { step(); acc--; did = true; }
    if (did) drawRange(drawn, segs.length);   // only the new bits, so a big root system stays smooth
    if (tips.length) raf = requestAnimationFrame(frame);
  }

  // animate = play the growth; otherwise jump straight to the finished roots
  function run(animate) {
    cancelAnimationFrame(raf);
    var r = canvas.getBoundingClientRect();
    w = r.width; h = r.height;
    mobile = matchMedia('(max-width: 700px)').matches;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    measure(); seed();
    if (animate && !reduce) { ctx.clearRect(0, 0, w, h); drawn = 0; last = 0; acc = 0; raf = requestAnimationFrame(frame); return; }
    var guard = 0; while (tips.length && guard++ < 6000) step();
    draw();
  }

  window.replayRoots = function () { run(true); };

  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { run(false); }, 250); });
  // Repaint in the new colors when the theme changes
  new MutationObserver(function () { if (!tips.length) draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { if (!tips.length) draw(); });

  // Start once fonts have settled so the text position is measured correctly
  var started = false;
  function go() { if (started) return; started = true; run(true); }
  if (document.fonts && document.fonts.ready) { document.fonts.ready.then(go); setTimeout(go, 800); } else go();
})();
