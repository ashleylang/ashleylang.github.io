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
  var w, h, segs, tips, raf, avoid = [], rng, mobile = false, sn = 0, drawn = 0, cx = 0, cy = 0, T = 1, nid = 0;
  var DUR = 3400;   // the whole growth animation plays in about three and a half seconds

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

  // Buffer between roots: every root point is indexed, and a root turns away from (or stops at) any point
  // belonging to a root that is not its own parent, child or ancestor
  var BUF = 13, PC = 16, pgw, pgh, pts;
  function kin(a, b) { for (var i = Math.min(a.length, b.length) - 1; i >= 0; i--) if (a[i] !== b[i]) return false; return true; }
  function blocked(x, y, path, d) {
    var cx0 = Math.floor(x / PC), cy0 = Math.floor(y / PC);
    for (var j = cy0 - 1; j <= cy0 + 1; j++) for (var i = cx0 - 1; i <= cx0 + 1; i++) {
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
    nid = 0; pgw = Math.ceil(w / PC) + 1; pgh = Math.ceil(h / PC) + 1; pts = new Array(pgw * pgh);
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
      M.forEach(function (t, k) { t.path = [++nid]; t.tgt = P / 2; t.grav = .03; t.gen = 0; t.fine = false; t.r = mulberry(7001 + k * 131); tips.push(t); });
      return;
    }
    var minX = Infinity, maxX = 0, minY = Infinity, maxY = 0;
    avoid.forEach(function (a) { minX = Math.min(minX, a.x1); maxX = Math.max(maxX, a.x2); minY = Math.min(minY, a.y1); maxY = Math.max(maxY, a.y2); });
    if (!isFinite(minX)) { minX = 40; maxX = w * .7; minY = h * .2; maxY = h * .8; }
    cx = (minX + maxX) / 2; cy = (minY + maxY) / 2;
    // Roots start all around the edges of the hero and grow inward toward the text
    var starts = [
      [.06, -4], [.26, -4], [.46, -4], [.66, -4], [.86, -4],
      [-4, .16], [-4, .42], [-4, .70], [-4, .92],
      [1.003, .12], [1.003, .36], [1.003, .60], [1.003, .84],
      [.10, 1.02], [.34, 1.02], [.58, 1.02], [.80, 1.02], [.97, 1.02]
    ];
    var widths = [3.6, 3.0, 3.8, 3.2, 2.8, 3.6, 3.2, 3.8, 3.0, 3.4, 3.6, 3.0, 3.4, 3.2, 3.8, 3.0, 3.6, 3.2];
    starts.forEach(function (p, k) {
      var x = p[0] < 0 ? p[0] : p[0] * w, y = p[1] < 0 ? p[1] : p[1] <= 1.003 ? p[1] * h : p[1] * h;
      if (p[0] === 1.003) x = w + 4;
      if (p[1] === 1.02) y = h + 4;
      var a = Math.atan2(cy - y, cx - x) + ((k * 37) % 11 - 5) * .04;
      tips.push({ x: x, y: y, a: a, tgt: a, toward: true, grav: .05, w: widths[k], v: 1.15 + (k % 4) * .04, gen: 0, fine: false, life: 340 + (k % 5) * 25, bp: 1.1, path: [++nid] });
    });
    tips.forEach(function (t, k) { t.r = mulberry(7001 + k * 131); });
  }

  // Roots may run sideways and curl up a little (about 35 degrees), but not climb steeply
  var UP = .6;
  function noUp(a) {
    a = Math.atan2(Math.sin(a), Math.cos(a));
    if (a < -UP && a > -(Math.PI - UP)) a = a > -Math.PI / 2 ? -UP : -(Math.PI - UP);
    return a;
  }
  function lim(t, a) { return t.toward ? Math.atan2(Math.sin(a), Math.cos(a)) : noUp(a); }
  function rn(t, lo, hi) { return lo + t.r() * (hi - lo); }
  function step() {
    sn++;
    var next = [];
    for (var i = 0; i < tips.length; i++) {
      var t = tips[i];
      for (var s = 0; s < 2 && t.life > 0; s++) {
        if (t.fine) {
          t.a += rn(t, -.5, .5);                                     // hyphae wander in any direction
        } else {
          var tg = t.toward ? Math.atan2(cy - t.y, cx - t.x) : t.lane ? Math.max(-.45, Math.min(.45, (t.lane - t.y) * .03)) : t.tgt;   // a lane keeps the top root hovering near the text
          var dg = Math.atan2(Math.sin(tg - t.a), Math.cos(tg - t.a));
          var wb = t.wob || .17;
          t.a = lim(t, t.a + rn(t, -wb, wb) + dg * t.grav + Math.sin((t.life + t.x) * .06) * .035);
        }
        for (var q = 0; q < avoid.length; q++) {                  // steer around the text
          var A = avoid[q];
          var px = Math.max(A.x1, Math.min(t.x, A.x2)), py = Math.max(A.y1, Math.min(t.y, A.y2));
          var dx = t.x - px, dy = t.y - py, d = Math.hypot(dx, dy);
          if (d < 80) {
            var away = Math.atan2(d ? dy : t.y - (A.y1 + A.y2) / 2, d ? dx : t.x - (A.x1 + A.x2) / 2);
            var da = Math.atan2(Math.sin(away - t.a), Math.cos(away - t.a));
            t.a += da * (1 - d / 80) * .2;
            if (!t.fine) t.a = lim(t, t.a);
          }
        }
        if (t.toward && !t.fine) {                                  // roots reaching for the text stop a little short of it
          var near = false;
          for (var z = 0; z < avoid.length; z++) { var Z = avoid[z]; if (t.x > Z.x1 - 34 && t.x < Z.x2 + 34 && t.y > Z.y1 - 34 && t.y < Z.y2 + 34) { near = true; break; } }
          if (near) { t.life = 0; break; }
        }
        var nx = t.x + Math.cos(t.a) * t.v * 2.2, ny = t.y + Math.sin(t.a) * t.v * 2.2;
        if (!t.fine && ny < 6 && Math.sin(t.a) < 0) { t.a = -t.a; ny = t.y + Math.sin(t.a) * t.v * 2.2; }
        if (!clearOf(nx, ny)) { t.life = 0; break; }
        if (t.fine) {
          if (blocked(nx, ny, t.path, 4)) { t.life = 0; break; }
        } else {
          // look a little way ahead and ease away from neighbouring roots; steer harder if one is right in front
          var la = 15;
          if (blocked(t.x + Math.cos(t.a) * la, t.y + Math.sin(t.a) * la, t.path, BUF)) {
            var sd = blocked(t.x + Math.cos(t.a + .6) * la, t.y + Math.sin(t.a + .6) * la, t.path, BUF) ? -1 : 1;
            t.a = lim(t, t.a + sd * .22);
            nx = t.x + Math.cos(t.a) * t.v * 2.2; ny = t.y + Math.sin(t.a) * t.v * 2.2;
          }
          if (blocked(nx, ny, t.path, BUF)) {
            var ok = false, tr = [.4, -.4, .8, -.8, 1.2, -1.2];
            for (var q2 = 0; q2 < tr.length; q2++) {
              var a2 = lim(t, t.a + tr[q2]), x2 = t.x + Math.cos(a2) * t.v * 2.2, y2 = t.y + Math.sin(a2) * t.v * 2.2;
              if (clearOf(x2, y2) && !blocked(x2, y2, t.path, BUF)) { t.a = a2; nx = x2; ny = y2; ok = true; break; }
            }
            if (!ok) { t.life = 0; break; }
          }
        }
        var dens = density(nx, ny);
        if (!t.fine && t.gen > 0 && !t.free && dens > 14) { t.life = 0; break; }   // starting roots never stop for crowding          // retire a root that runs into a crowded patch
        segs.push({ x1: t.x, y1: t.y, x2: nx, y2: ny, w: t.w, f: t.fine, s: sn });
        if (!t.fine) reg(nx, ny, t.path);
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
        if (!t.fine && t.life > 40 && dens < 8 && t.r() < (t.gen < 2 ? .03 : .016) * t.bp) {
          var side = t.r() < .5 ? -1 : 1;
          var ba = lim(t, t.a + side * rn(t, .5, 1.3));
          if (clearOf(t.x + Math.cos(ba) * 60, t.y + Math.sin(ba) * 60) && !blocked(t.x + Math.cos(ba) * 24, t.y + Math.sin(ba) * 24, t.path, BUF)) {
            next.push({ x: t.x, y: t.y, a: ba, tgt: Math.PI / 2, toward: t.toward, path: t.path.concat([++nid]), grav: .035, w: t.w * rn(t, .5, .7), v: t.v * rn(t, .85, 1),
                        gen: t.gen + 1, fine: false, life: t.life * rn(t, .4, .65), bp: Math.max(.9, t.bp * .8), r: mulberry((t.r() * 4294967296) | 0) });
          }
        }
        // hyphae: fine strands from thin tips, free to go in any direction
        if (!t.fine && t.w < 1.8 && dens < 8 && t.r() < .05) {
          next.push({ x: t.x, y: t.y, path: t.path, a: t.r() * 6.283, w: .7, v: .55, gen: 9, fine: true, life: rn(t, 14, 36), bp: 0, r: mulberry((t.r() * 4294967296) | 0) });
        }
      }
      if (t.life > 0 && t.x > -80 && t.x < w + 80 && t.y < h + 40) next.push(t);
    }
    tips = next.length > 420 ? next.slice(0, 420) : next;
  }

  function drawRange(a, b) {
    var root = css('--root', '#cbb99f'), fine = css('--hypha', 'rgba(181,99,47,.6)');
    ctx.lineCap = 'round';
    for (var i = a; i < b; i++) {
      var g = segs[i];
      ctx.strokeStyle = g.f ? fine : root; ctx.lineWidth = g.w;
      ctx.beginPath(); ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2); ctx.stroke();
    }
  }
  function draw(n) {
    if (n == null || n > segs.length) n = segs.length;
    ctx.clearRect(0, 0, w, h);
    drawRange(0, n); drawn = n;
  }

  // The roots are fully worked out first, then revealed over DUR milliseconds, so the animation never drags on
  var t0 = 0;
  function frame(ts) {
    if (!t0) t0 = ts;
    var t = Math.min(1, (ts - t0) / DUR), p = 1 - Math.pow(1 - t, 1.4), n = Math.min(segs.length, Math.floor(p * segs.length));
    if (n > drawn) { drawRange(drawn, n); drawn = n; }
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
    measure(); seed(); sn = 0;
    var guard = 0; while (tips.length && guard++ < 6000) step();
    T = Math.max(1, sn);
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
