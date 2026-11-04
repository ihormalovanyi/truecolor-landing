/* True Color landing: the live demos.
   Every edit on the page is computed here, in the browser, from a plain photo
   (assets/ph-*.webp). Nothing is a pre-made "after" picture: move a control and
   the photo is recomputed. The controls are the app's, redrawn in fakeui.css.
   <html data-static> (the social posts) renders each demo once, with no motion. */
(function () {
'use strict';
var doc = document, root = doc.documentElement;
var STATIC = root.hasAttribute('data-static');
var RM = STATIC || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
var DPR = Math.min(2, window.devicePixelRatio || 1);
var MINUS = '−';

function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
function c01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function sstep(a, b, x) { var t = c01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
function lerp(a, b, t) { return a + (b - a) * t; }
function ease(x) { x = c01(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
function $(s, el) { return (el || doc).querySelector(s); }
function $$(s, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(s)); }
function num(el, k, d) { var v = el.getAttribute('data-' + k); return v == null || v === '' ? d : parseFloat(v); }
function signed(v, digits) { var s = Math.abs(v).toFixed(digits || 0); return (v < -1e-9 && +s !== 0 ? MINUS : v > 1e-9 && +s !== 0 ? '+' : '') + s; }
function plain(v) { var r = Math.round(v); return (r < 0 ? MINUS : '') + Math.abs(r); }
function paintLater(fn) {
  var queued = false;
  return function () { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; fn(); }); };
}

/* ---------- photos ---------- */
var imgs = {};
function load(src) {
  return imgs[src] || (imgs[src] = new Promise(function (res, rej) {
    var im = new Image(); im.decoding = 'async';
    im.onload = function () { res(im); }; im.onerror = rej; im.src = src;
  }));
}
// the photo drawn at w x h (cover), as bytes (RGBA) or floats (RGB 0..1)
function bytes(img, w, h, cy) {
  var c = doc.createElement('canvas'); c.width = w; c.height = h;
  var x = c.getContext('2d', { willReadFrequently: true });
  var iw = img.naturalWidth, ih = img.naturalHeight, s = Math.max(w / iw, h / ih), sw = w / s, sh = h / s;
  x.drawImage(img, (iw - sw) / 2, (ih - sh) * (cy == null ? .5 : cy), sw, sh, 0, 0, w, h);
  return x.getImageData(0, 0, w, h).data;
}
function floats(img, w, h, cy) {
  var d = bytes(img, w, h, cy), n = w * h, f = new Float32Array(n * 3);
  for (var i = 0, j = 0, k = 0; i < n; i++, j += 3, k += 4) { f[j] = d[k] / 255; f[j + 1] = d[k + 1] / 255; f[j + 2] = d[k + 2] / 255; }
  return f;
}
function Surface(canvas, w, h) {
  canvas.width = w; canvas.height = h;
  this.w = w; this.h = h; this.ctx = canvas.getContext('2d');
  this.img = this.ctx.createImageData(w, h); this.d = this.img.data;
  for (var i = 3; i < this.d.length; i += 4) this.d[i] = 255;
}
Surface.prototype.put = function () { this.ctx.putImageData(this.img, 0, 0); };
Surface.prototype.show = function (f, a) {
  var d = this.d, n = this.w * this.h;
  for (var i = 0, j = 0, k = 0; i < n; i++, j += 3, k += 4) {
    d[k] = f[j] * 255 + .5; d[k + 1] = f[j + 1] * 255 + .5; d[k + 2] = f[j + 2] * 255 + .5;
    if (a) d[k + 3] = a[i] * 255 + .5;
  }
  this.put();
};

/* ---------- colour ---------- */
function lum(r, g, b) { return .3 * r + .59 * g + .11 * b; }
function toHsl(r, g, b, o) {
  var mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
  var l = (mx + mn) / 2, d = mx - mn, h = 0, s = 0;
  if (d > 1e-5) {
    s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  o[0] = h; o[1] = s; o[2] = l;
}
function hk(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }
function toRgb(h, s, l, o) {
  if (s <= 0) { o[0] = o[1] = o[2] = l; return; }
  h = h - Math.floor(h);
  var q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  o[0] = hk(p, q, h + 1 / 3); o[1] = hk(p, q, h); o[2] = hk(p, q, h - 1 / 3);
}

/* a tone curve through points (monotone cubic, no overshoot) as a 256-entry table */
function curve(pts) {
  pts = pts.slice().sort(function (a, b) { return a[0] - b[0]; });
  var n = pts.length, xs = [], ys = [], d = [], m = [], i;
  for (i = 0; i < n; i++) { xs[i] = pts[i][0]; ys[i] = pts[i][1]; }
  for (i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (i = 0; i < n - 1; i++) {
    if (Math.abs(d[i]) < 1e-9) { m[i] = m[i + 1] = 0; continue; }
    var a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { var t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  var lut = new Float32Array(256), k = 0;
  for (var v = 0; v < 256; v++) {
    var x = v / 255;
    if (x <= xs[0]) { lut[v] = c01(ys[0]); continue; }
    if (x >= xs[n - 1]) { lut[v] = c01(ys[n - 1]); continue; }
    while (k < n - 2 && x > xs[k + 1]) k++;
    var h = xs[k + 1] - xs[k], u = (x - xs[k]) / h, u2 = u * u, u3 = u2 * u;
    lut[v] = c01((2 * u3 - 3 * u2 + 1) * ys[k] + (u3 - 2 * u2 + u) * h * m[k] + (-2 * u3 + 3 * u2) * ys[k + 1] + (u3 - u2) * h * m[k + 1]);
  }
  return lut;
}
function at(lut, x) { x = c01(x) * 255; var i = x | 0; return i >= 255 ? lut[255] : lut[i] + (lut[i + 1] - lut[i]) * (x - i); }

/* ---------- the 26 blend modes ---------- */
var MODES = [
  ['normal', 'Normal'],
  ['darken', 'Darken', 'Darken'], ['multiply', 'Multiply', 'Darken'], ['colorburn', 'Color Burn', 'Darken'], ['linearburn', 'Linear Burn', 'Darken'], ['darkerColor', 'Darker Color', 'Darken'],
  ['lighten', 'Lighten', 'Lighten'], ['screen', 'Screen', 'Lighten'], ['colordodge', 'Color Dodge', 'Lighten'], ['lineardodge', 'Linear Dodge', 'Lighten'], ['lighterColor', 'Lighter Color', 'Lighten'],
  ['overlay', 'Overlay', 'Contrast'], ['softLight', 'Soft Light', 'Contrast'], ['hardLight', 'Hard Light', 'Contrast'], ['vividLight', 'Vivid Light', 'Contrast'], ['linearLight', 'Linear Light', 'Contrast'], ['pinLight', 'Pin Light', 'Contrast'], ['hardMix', 'Hard Mix', 'Contrast'],
  ['difference', 'Difference', 'Comparative'], ['exclusion', 'Exclusion', 'Comparative'], ['subtract', 'Subtract', 'Comparative'], ['divide', 'Divide', 'Comparative'],
  ['hue', 'Hue', 'Component'], ['saturation', 'Saturation', 'Component'], ['color', 'Color', 'Component'], ['luminosity', 'Luminosity', 'Component']
];
function modeCaption(m) { return !m[2] || m[2] === m[1] ? m[1] : m[1] + ' · ' + m[2]; }
function burn(a, b) { return a >= 1 ? 1 : b <= 0 ? 0 : 1 - Math.min(1, (1 - a) / b); }
function dodge(a, b) { return a <= 0 ? 0 : b >= 1 ? 1 : Math.min(1, a / (1 - b)); }
var SEP = {
  normal: function (a, b) { return b; },
  darken: function (a, b) { return a < b ? a : b; },
  multiply: function (a, b) { return a * b; },
  colorburn: burn,
  linearburn: function (a, b) { return Math.max(0, a + b - 1); },
  lighten: function (a, b) { return a > b ? a : b; },
  screen: function (a, b) { return a + b - a * b; },
  colordodge: dodge,
  lineardodge: function (a, b) { return Math.min(1, a + b); },
  overlay: function (a, b) { return a < .5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b); },
  softLight: function (a, b) {
    if (b <= .5) return a - (1 - 2 * b) * a * (1 - a);
    var d = a <= .25 ? ((16 * a - 12) * a + 4) * a : Math.sqrt(a);
    return a + (2 * b - 1) * (d - a);
  },
  hardLight: function (a, b) { return b < .5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b); },
  vividLight: function (a, b) { return b <= .5 ? burn(a, 2 * b) : dodge(a, 2 * b - 1); },
  linearLight: function (a, b) { return c01(a + 2 * b - 1); },
  pinLight: function (a, b) { return b <= .5 ? Math.min(a, 2 * b) : Math.max(a, 2 * b - 1); },
  hardMix: function (a, b) { return a + b >= 1 ? 1 : 0; },
  difference: function (a, b) { return Math.abs(a - b); },
  exclusion: function (a, b) { return a + b - 2 * a * b; },
  subtract: function (a, b) { return Math.max(0, a - b); },
  divide: function (a, b) { return b <= 0 ? 1 : Math.min(1, a / b); }
};
var TMP = [0, 0, 0];
function setLum(r, g, b, l, o) {
  var d = l - lum(r, g, b); r += d; g += d; b += d;
  var L = lum(r, g, b), n = Math.min(r, g, b), x = Math.max(r, g, b);
  if (n < 0) { var k = L / (L - n); r = L + (r - L) * k; g = L + (g - L) * k; b = L + (b - L) * k; }
  if (x > 1) { var q = (1 - L) / (x - L); r = L + (r - L) * q; g = L + (g - L) * q; b = L + (b - L) * q; }
  o[0] = r; o[1] = g; o[2] = b;
}
function satOf(r, g, b) { return Math.max(r, g, b) - Math.min(r, g, b); }
function setSat(r, g, b, s, o) {
  var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d <= 0) { o[0] = o[1] = o[2] = 0; return; }
  o[0] = (r - mn) * s / d; o[1] = (g - mn) * s / d; o[2] = (b - mn) * s / d;
}
function blendPx(mode, ar, ag, ab, br, bg, bb, o) {
  var f = SEP[mode];
  if (f) { o[0] = f(ar, br); o[1] = f(ag, bg); o[2] = f(ab, bb); return; }
  switch (mode) {
    case 'darkerColor': if (ar + ag + ab <= br + bg + bb) { o[0] = ar; o[1] = ag; o[2] = ab; } else { o[0] = br; o[1] = bg; o[2] = bb; } return;
    case 'lighterColor': if (ar + ag + ab >= br + bg + bb) { o[0] = ar; o[1] = ag; o[2] = ab; } else { o[0] = br; o[1] = bg; o[2] = bb; } return;
    case 'hue': setSat(br, bg, bb, satOf(ar, ag, ab), TMP); setLum(TMP[0], TMP[1], TMP[2], lum(ar, ag, ab), o); return;
    case 'saturation': setSat(ar, ag, ab, satOf(br, bg, bb), TMP); setLum(TMP[0], TMP[1], TMP[2], lum(ar, ag, ab), o); return;
    case 'color': setLum(br, bg, bb, lum(ar, ag, ab), o); return;
    case 'luminosity': setLum(ar, ag, ab, lum(br, bg, bb), o); return;
  }
  o[0] = br; o[1] = bg; o[2] = bb;
}

/* ---------- gestures and controls ---------- */
function drag(el, h) {
  var id = null, x0 = 0, y0 = 0;
  el.addEventListener('pointerdown', function (e) {
    if (e.button > 0 || id !== null) return;
    if (h.start && h.start(e) === false) return;
    id = e.pointerId; x0 = e.clientX; y0 = e.clientY;
    try { el.setPointerCapture(id); } catch (_) {}
    e.preventDefault();
  });
  el.addEventListener('pointermove', function (e) { if (e.pointerId === id) h.move(e.clientX - x0, e.clientY - y0, e); });
  function up(e) { if (e.pointerId !== id) return; id = null; if (h.end) h.end(e); }
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
/* the thin slider: drag scrubs from where it is (as in the app), arrows step */
function Slider(el, o) {
  var self = this; this.el = el; this.o = o;
  el.innerHTML = '<i class="fill"></i><i class="edge"></i><span class="lab">' + o.label + '</span><span class="val"></span>';
  el.setAttribute('role', 'slider'); el.tabIndex = 0;
  el.setAttribute('aria-label', o.aria || o.label);
  el.setAttribute('aria-valuemin', o.min); el.setAttribute('aria-valuemax', o.max);
  this.val = $('.val', el);
  var v0 = 0;
  drag(el, {
    start: function () { v0 = self.v; if (self.o.onStart) self.o.onStart(); },
    move: function (dx) { self.set(v0 + dx / el.clientWidth * (self.o.max - self.o.min), true); },
    end: function () { if (self.o.onEnd) self.o.onEnd(); }
  });
  el.addEventListener('keydown', function (e) {
    var o = self.o, st = (o.max - o.min) / 20, k = e.key;
    if (k !== 'ArrowRight' && k !== 'ArrowUp' && k !== 'ArrowLeft' && k !== 'ArrowDown') return;
    e.preventDefault(); if (o.onStart) o.onStart();
    self.set(self.v + (k === 'ArrowRight' || k === 'ArrowUp' ? st : -st), true);
    if (o.onEnd) o.onEnd();
  });
  this.set(o.value);
}
Slider.prototype.set = function (v, user) {
  var o = this.o;
  v = clamp(v, o.min, o.max); this.v = v;
  var t = (v - o.min) / (o.max - o.min), z = o.bipolar ? (0 - o.min) / (o.max - o.min) : 0;
  var s = this.el.style;
  s.setProperty('--a', (Math.min(t, z) * 100).toFixed(2) + '%');
  s.setProperty('--b', (Math.abs(t - z) * 100).toFixed(2) + '%');
  s.setProperty('--e', (t * 100).toFixed(2) + '%');
  var txt = o.fmt(v);
  this.val.textContent = txt;
  this.el.setAttribute('aria-valuenow', Math.round(v * 100) / 100); this.el.setAttribute('aria-valuetext', txt);
  if (user && o.onInput) o.onInput(v);
};
/* motion that runs only while the demo is on screen, until someone touches it */
function Idle(el, fn) {
  var on = false, stopped = RM, raf = 0, t = 0, last = 0;
  this.stop = function () { stopped = true; cancelAnimationFrame(raf); };
  this.stopped = function () { return stopped; };
  function tick(now) {
    if (!on || stopped) return;
    if (last) t += Math.min(.05, (now - last) / 1000);
    last = now; fn(t);
    raf = requestAnimationFrame(tick);
  }
  if (stopped) return;
  if (!('IntersectionObserver' in window)) { on = true; raf = requestAnimationFrame(tick); return; }
  new IntersectionObserver(function (e) {
    on = e[e.length - 1].isIntersecting; last = 0;
    cancelAnimationFrame(raf);
    if (on && !stopped) raf = requestAnimationFrame(tick);
  }, { threshold: .2 }).observe(el);
}
function touched(el, idle) {
  ['pointerdown', 'keydown', 'wheel'].forEach(function (ev) {
    el.addEventListener(ev, function () { idle.stop(); }, { passive: true });
  });
}

/* =====================================================================
   Hero: the photo comes apart into its layers and folds back together.
   Each plate is that layer's own output (with its mask as transparency),
   so the plates folded flat ARE the graded photo; nothing is swapped in.
   ===================================================================== */
function hero(stage) {
  var stack = $('.stack', stage), plates = $$('.plate', stage), cans = $$('.plate canvas', stage);
  load(stage.getAttribute('data-src')).then(function (img) {
    var W = 540, H = 720, n = W * H, f = floats(img, W, H);
    var master = curve([[0, 0], [.2, .1], [.66, .8], [1, 1]]);
    var red = curve([[0, 0], [.5, .46], [1, 1]]), blue = curve([[0, .07], [.45, .5], [1, 1]]);
    var p1 = new Float32Array(n * 3), p2 = new Float32Array(n * 3), p3 = new Float32Array(n * 3);
    var a2 = new Float32Array(n), a3 = new Float32Array(n), o = [0, 0, 0];
    for (var i = 0, j = 0; i < n; i++, j += 3) {
      // Curves: contrast on the whole photo, a little blue into the shadows
      var r = at(master, at(red, f[j])), g = at(master, f[j + 1]), b = at(master, at(blue, f[j + 2]));
      p1[j] = r; p1[j + 1] = g; p1[j + 2] = b;
      // Hue & Saturation on the blues, through a Gradient mask from the top
      toHsl(r, g, b, o);
      var dh = Math.abs(((o[0] * 360 - 218) % 360 + 540) % 360 - 180);
      var w = (1 - sstep(28, 80, dh)) * sstep(.03, .16, o[1]);
      toRgb(o[0] + 44 / 360 * w, c01(o[1] * (1 + .45 * w)), c01(o[2] * (1 + .04 * w)), o);
      p2[j] = o[0]; p2[j + 1] = o[1]; p2[j + 2] = o[2];
      var y = Math.floor(i / W) / H;
      a2[i] = 1 - sstep(.1, .62, y);
      // Color Balance on the lights, through a Luminosity mask
      var cr = lerp(r, o[0], a2[i]), cg = lerp(g, o[1], a2[i]), cb = lerp(b, o[2], a2[i]);
      p3[j] = c01(cr * 1.12 + .06); p3[j + 1] = c01(cg * .74); p3[j + 2] = c01(cb * 1.1 + .14);
      a3[i] = sstep(.4, .78, lum(cr, cg, cb));
    }
    new Surface(cans[0], W, H).show(f);
    new Surface(cans[1], W, H).show(p1);
    new Surface(cans[2], W, H).show(p2, a2);
    new Surface(cans[3], W, H).show(p3, a3);
    stage.classList.add('ready');
  });

  var s = num(stage, 's', RM ? .9 : 0), st = s, tx = 0, ty = 0, txT = 0, tyT = 0;
  var mode = 'auto', clock = 0, hold = 0, last = 0, raf = 0, on = false;
  function setVars(t) {
    stage.style.setProperty('--s', s.toFixed(4));
    stage.style.setProperty('--tx', tx.toFixed(3));
    stage.style.setProperty('--ty', ty.toFixed(3));
    for (var i = 0; i < plates.length; i++) plates[i].style.setProperty('--bob', (Math.sin(t * 1.15 + i * 1.4) * 5 * s).toFixed(2) + 'px');
  }
  setVars(0);
  if (STATIC) return;
  var CYCLE = 11;
  function auto(p) { p %= CYCLE; return p < 1.6 ? 0 : p < 4.2 ? ease((p - 1.6) / 2.6) : p < 7.8 ? 1 : p < 10.4 ? 1 - ease((p - 7.8) / 2.6) : 0; }
  function resume() { mode = 'auto'; clock = s > .5 ? 4.6 : .4; }
  function frame(now) {
    if (!on) return;
    var dt = last ? Math.min(.05, (now - last) / 1000) : 0; last = now;
    if (mode === 'auto' && !RM) { clock += dt; st = auto(clock); }
    if (mode === 'hold' && now > hold) resume();
    var k = mode === 'drag' ? .45 : 1 - Math.exp(-dt * (mode === 'auto' ? 12 : 5));
    s += (st - s) * k;
    if (mode !== 'hover') { txT = RM ? 0 : Math.sin(now / 2000) * 3; tyT = RM ? 0 : Math.cos(now / 2700) * 2; }
    var kt = 1 - Math.exp(-dt * 4);
    tx += (txT - tx) * kt; ty += (tyT - ty) * kt;
    setVars(RM ? 0 : now / 1000);
    raf = requestAnimationFrame(frame);
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) {
      on = e[e.length - 1].isIntersecting; last = 0; cancelAnimationFrame(raf);
      if (on) raf = requestAnimationFrame(frame);
    }).observe(stage);
  } else { on = true; raf = requestAnimationFrame(frame); }

  // mouse: hover takes it apart and tilts it, a click folds or unfolds it
  stage.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { mode = 'hover'; st = 1; } });
  stage.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse' || mode !== 'hover') return;
    var r = stage.getBoundingClientRect();
    txT = ((e.clientX - r.left) / r.width - .5) * 18; tyT = -((e.clientY - r.top) / r.height - .5) * 12;
  });
  stage.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { mode = 'hold'; hold = performance.now() + 900; } });
  // touch: drag sideways to take it apart, tap to fold or unfold
  var x0 = null, y0 = 0, s0 = 0, moved = false;
  stage.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse') { if (e.button === 0) { mode = 'hover'; st = st > .5 ? 0 : 1; } return; }
    x0 = e.clientX; y0 = e.clientY; s0 = s; moved = false;
  });
  stage.addEventListener('pointermove', function (e) {
    if (x0 === null || e.pointerType === 'mouse') return;
    var dx = e.clientX - x0, dy = e.clientY - y0;
    if (!moved) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) moved = true;
      else if (Math.abs(dy) > 8) { x0 = null; return; } else return;
    }
    mode = 'drag'; st = c01(s0 + dx / 170);
  });
  function release(e) {
    if (x0 === null || e.pointerType === 'mouse') return;
    if (!moved && e.type === 'pointerup') st = s > .5 ? 0 : 1;
    x0 = null; mode = 'hold'; hold = performance.now() + 4000;
  }
  stage.addEventListener('pointerup', release); stage.addEventListener('pointercancel', release);
  stage.addEventListener('keydown', function (e) {
    var k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowUp') st = c01(st + .25);
    else if (k === 'ArrowLeft' || k === 'ArrowDown') st = c01(st - .25);
    else if (k === 'Enter' || k === ' ') st = st > .5 ? 0 : 1;
    else return;
    e.preventDefault(); mode = 'hold'; hold = performance.now() + 5000;
  });
}

/* =====================================================================
   Curves, drawn right on the photo. Drag a point and the photo follows.
   ===================================================================== */
function curvesDemo(box) {
  var cv = $('canvas', box), area = $('.cv-area', box), svg = $('svg', area), dots = $('.cv-pts', area);
  var caps = $$('.u-caps b', box);
  var COL = ['#FFFFFF', '#FF7A70', '#5BE38A', '#69B4FF'];
  var P = [
    [[0, .03], [.3, .2], [.7, .83], [1, 1]],
    [[0, 0], [.5, .5], [1, 1]], [[0, 0], [.5, .5], [1, 1]], [[0, 0], [.5, .5], [1, 1]]
  ];
  var preset = box.getAttribute('data-curves');
  if (preset) try { P = JSON.parse(preset); } catch (_) {}
  var act = num(box, 'ch', 0), base0 = P[0].map(function (p) { return p.slice(); });
  var surf = null, src = null, T = [new Uint8ClampedArray(256), new Uint8ClampedArray(256), new Uint8ClampedArray(256)];
  var paths = [], img = null;

  var NS = 'http://www.w3.org/2000/svg';
  for (var c = 0; c < 4; c++) {
    var p = doc.createElementNS(NS, 'path');
    p.setAttribute('vector-effect', 'non-scaling-stroke'); p.setAttribute('fill', 'none');
    p.setAttribute('stroke', COL[c]); p.setAttribute('class', 'cv-line');
    svg.appendChild(p); paths.push(p);
  }
  function tables() {
    var L = P.map(curve);
    for (var c = 0; c < 3; c++) for (var v = 0; v < 256; v++) T[c][v] = at(L[0], L[c + 1][v]) * 255 + .5;
    return L;
  }
  function draw(L) {
    for (var c = 0; c < 4; c++) {
      var lut = L[c], d = '';
      for (var k = 0; k <= 64; k++) { var x = k / 64; d += (k ? 'L' : 'M') + (x * 100).toFixed(2) + ' ' + ((1 - at(lut, x)) * 100).toFixed(2); }
      paths[c].setAttribute('d', d);
      paths[c].style.opacity = c === act ? 1 : (c === 0 || P[c].length > 3 || Math.abs(P[c][1][1] - .5) > .01 ? .38 : 0);
    }
    var pts = P[act], els = dots.children;
    for (var i = 0; i < els.length; i++) {
      var q = pts[i];
      els[i].style.left = (q[0] * 100) + '%'; els[i].style.top = ((1 - q[1]) * 100) + '%';
    }
  }
  function points() {
    dots.innerHTML = '';
    P[act].forEach(function (q, i) {
      var el = doc.createElement('i');
      el.className = 'cv-pt' + (i === 0 || i === P[act].length - 1 ? ' end' : '');
      el.style.setProperty('--c', COL[act]);
      dots.appendChild(el);
      bind(el, i);
    });
  }
  function bind(el, i) {
    drag(el, {
      start: function () { idle.stop(); box.classList.add('cv-on'); el.classList.add('on'); },
      move: function (dx, dy, e) {
        var r = area.getBoundingClientRect(), pts = P[act];
        var x = c01((e.clientX - r.left) / r.width), y = c01(1 - (e.clientY - r.top) / r.height);
        if (i === 0) x = 0; else if (i === pts.length - 1) x = 1;
        else x = clamp(x, pts[i - 1][0] + .04, pts[i + 1][0] - .04);
        pts[i] = [x, y]; update();
      },
      end: function () { el.classList.remove('on'); }
    });
  }
  var render = paintLater(function () {
    var L = tables(); draw(L);
    if (!surf) return;
    var d = surf.d, s = src, r = T[0], g = T[1], b = T[2];
    for (var k = 0, n = d.length; k < n; k += 4) { d[k] = r[s[k]]; d[k + 1] = g[s[k + 1]]; d[k + 2] = b[s[k + 2]]; }
    surf.put();
  });
  function update() { render(); }
  function size() {
    if (!img) return;
    var bw = box.clientWidth, bh = box.clientHeight, ar = img.naturalWidth / img.naturalHeight;
    var w = Math.min(img.naturalWidth, Math.ceil(Math.max(bw, bh * ar) * DPR)), h = Math.round(w / ar);
    if (surf && surf.w === w) return;
    surf = new Surface(cv, w, h); src = bytes(img, w, h);
    update();
  }
  caps.forEach(function (b, i) {
    b.addEventListener('click', function () {
      idle.stop(); act = i;
      caps.forEach(function (x, k) { x.classList.toggle('on', k === i); x.setAttribute('aria-pressed', k === i); });
      points(); update();
    });
  });
  var idle = new Idle(box, function (t) {
    var a = Math.sin(t * 1.05);
    P[0][1][1] = base0[1][1] - .055 * a; P[0][2][1] = base0[2][1] + .045 * a;
    update();
  });
  touched(area, idle);
  caps.forEach(function (x, k) { x.classList.toggle('on', k === act); });
  points(); draw(tables());
  load(box.getAttribute('data-src')).then(function (im) {
    img = im; size();
    box.classList.add('ready');
    if ('ResizeObserver' in window) new ResizeObserver(function () { size(); }).observe(box);
  });
}

/* =====================================================================
   Hue & Saturation on one range of colour (the blues of the door).
   ===================================================================== */
function hslDemo(el) {
  var cv = $('.photo canvas', el), spec = $('.hs-spec canvas', el), strip = $('.u-strip', el);
  var sval = $('.val', strip), band = $('.u-range .band span', el), caps = $$('.hs-caps b[data-r]', el);
  var C = num(el, 'center', 215), WID = 30, FALL = 30;
  var st = { all: false, dh: num(el, 'dh', 0), ds: num(el, 'ds', 0), dl: num(el, 'dl', 0) };
  var W = 720, H = 960, n = W * H, surf = null, base = null, Hh, Ss, Ll, Wt, idx = null, prefilled = '';
  var o = [0, 0, 0];

  function weight(h, s) {
    var d = Math.abs(((h * 360 - C) % 360 + 540) % 360 - 180);
    var w = d <= WID / 2 ? 1 : d <= WID / 2 + FALL ? 1 - (d - WID / 2) / FALL : 0;
    return w * sstep(.05, .16, s);
  }
  function stripLook() {
    var c0 = st.all ? 0 : C, stops = [];
    for (var k = 0; k <= 12; k++) stops.push('hsl(' + Math.round(c0 - 180 + k * 30) + ' 92% 62%) ' + (k / 12 * 100).toFixed(1) + '%');
    strip.style.background = 'linear-gradient(90deg,' + stops.join(',') + ')';
    band.textContent = st.all ? 'All colors' : 'Center ' + C + '° · Width ' + WID + '° · Falloff ' + FALL + '°';
  }
  function knobs() {
    var x = 50 + st.dh / 360 * 100;
    strip.style.setProperty('--x', x.toFixed(2) + '%');
    strip.classList.toggle('flip', x > 66);
    sval.textContent = plain(st.dh) + '°';
    strip.setAttribute('aria-valuenow', Math.round(st.dh));
    strip.setAttribute('aria-valuetext', plain(st.dh) + ' degrees');
  }
  var render = paintLater(function () {
    knobs();
    if (!surf) return;
    var d = surf.d, list = st.all ? null : idx, mode = st.all ? 'all' : 'range';
    if (prefilled !== mode) { for (var i = 0, k = 0; i < n; i++, k += 4) { d[k] = base[k]; d[k + 1] = base[k + 1]; d[k + 2] = base[k + 2]; } prefilled = mode; }
    var dh = st.dh / 360, ds = st.ds / 100, dl = st.dl / 100, cnt = list ? list.length : n;
    for (var q = 0; q < cnt; q++) {
      var p = list ? list[q] : q, w = list ? Wt[p] : 1, l = Ll[p];
      var s = c01(Ss[p] * (1 + ds * w)), ll = c01(l + dl * w * (dl > 0 ? 1 - l : l));
      toRgb(Hh[p] + dh * w, s, ll, o);
      var k4 = p * 4; d[k4] = o[0] * 255 + .5; d[k4 + 1] = o[1] * 255 + .5; d[k4 + 2] = o[2] * 255 + .5;
    }
    surf.put();
    spectrum();
  });
  function spectrum() {
    if (!spec || !surf) return;
    var cw = spec.clientWidth, ch = spec.clientHeight;
    if (!cw) return;
    spec.width = Math.round(cw * DPR); spec.height = Math.round(ch * DPR);
    var x = spec.getContext('2d'), B = 90, now = new Float32Array(B), was = new Float32Array(B), d = surf.d;
    for (var yy = 0; yy < H; yy += 4) for (var xx = 0; xx < W; xx += 4) {
      var p = yy * W + xx, k = p * 4;
      toHsl(d[k] / 255, d[k + 1] / 255, d[k + 2] / 255, o);
      var c = o[1] * (1 - Math.abs(2 * o[2] - 1));
      now[Math.min(B - 1, o[0] * B | 0)] += c;
      if (!st.all && Wt[p] > .5) was[Math.min(B - 1, Hh[p] * B | 0)] += Ss[p] * (1 - Math.abs(2 * Ll[p] - 1));
    }
    var mx = 0; for (var i = 0; i < B; i++) mx = Math.max(mx, now[i], was[i]);
    var Wd = spec.width, Hd = spec.height, top = Hd * .1, bot = Hd - 2 * DPR;
    function path(a) {
      x.beginPath(); x.moveTo(0, bot);
      for (var i = 0; i < B; i++) { var v = Math.sqrt(a[i] / (mx || 1)); x.lineTo((i + .5) / B * Wd, bot - v * (bot - top)); }
      x.lineTo(Wd, bot); x.closePath();
    }
    x.clearRect(0, 0, Wd, Hd);
    var g = x.createLinearGradient(0, 0, Wd, 0);
    for (var k2 = 0; k2 <= 12; k2++) g.addColorStop(k2 / 12, 'hsl(' + k2 * 30 + ' 85% 55%)');
    if (!st.all && Math.abs(st.dh) > 2) { path(was); x.strokeStyle = 'rgba(60,60,67,.42)'; x.lineWidth = 1.5 * DPR; x.stroke(); }
    path(now); x.globalAlpha = .5; x.fillStyle = g; x.fill(); x.globalAlpha = 1; x.strokeStyle = g; x.lineWidth = 1.6 * DPR; x.stroke();
  }
  // the lens: scrub along the strip
  var dh0 = 0;
  drag(strip, {
    start: function () { idle.stop(); dh0 = st.dh; },
    move: function (dx) { st.dh = clamp(dh0 + dx / strip.clientWidth * 360, -180, 180); render(); }
  });
  strip.tabIndex = 0; strip.setAttribute('role', 'slider'); strip.setAttribute('aria-label', 'Hue');
  strip.setAttribute('aria-valuemin', -180); strip.setAttribute('aria-valuemax', 180);
  strip.addEventListener('keydown', function (e) {
    var d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 5 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -5 : 0;
    if (!d) return; e.preventDefault(); idle.stop(); st.dh = clamp(st.dh + d, -180, 180); render();
  });
  var sat = new Slider($('[data-k=sat]', el), { label: 'Sat', aria: 'Saturation', min: -100, max: 100, value: st.ds, bipolar: true, fmt: plain,
    onStart: function () { idle.stop(); }, onInput: function (v) { st.ds = v; render(); } });
  var lig = new Slider($('[data-k=light]', el), { label: 'Light', aria: 'Lightness', min: -100, max: 100, value: st.dl, bipolar: true, fmt: plain,
    onStart: function () { idle.stop(); }, onInput: function (v) { st.dl = v; render(); } });
  caps.forEach(function (b) {
    b.addEventListener('click', function () {
      idle.stop(); st.all = b.getAttribute('data-r') === 'all';
      caps.forEach(function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
      stripLook(); render();
    });
  });
  var idle = new Idle(el, function (t) { st.dh = 41 * Math.sin(t * 2 * Math.PI / 8); render(); });
  touched(el, idle);
  stripLook(); knobs();
  load(el.getAttribute('data-src')).then(function (img) {
    surf = new Surface(cv, W, H); base = bytes(img, W, H);
    Hh = new Float32Array(n); Ss = new Float32Array(n); Ll = new Float32Array(n); Wt = new Float32Array(n);
    var list = [];
    for (var i = 0, k = 0; i < n; i++, k += 4) {
      toHsl(base[k] / 255, base[k + 1] / 255, base[k + 2] / 255, o);
      Hh[i] = o[0]; Ss[i] = o[1]; Ll[i] = o[2]; Wt[i] = weight(o[0], o[1]);
      if (Wt[i] > .002) list.push(i);
    }
    idx = new Uint32Array(list);
    el.classList.add('ready'); render();
    if ('ResizeObserver' in window) new ResizeObserver(function () { spectrum(); }).observe(spec);
  });
}

/* =====================================================================
   Black & White: six colours, each with its own say in the gray.
   ===================================================================== */
function bwDemo(el) {
  var cv = $('.photo canvas', el), cards = $$('.u-sq > div', el);
  var A = [86, 0, 0, -35, -98, 0], B = [-51, 0, 0, 40, 71, 0];
  var vals = (el.getAttribute('data-v') || '').split(',').map(parseFloat);
  if (vals.length !== 6 || vals.some(isNaN)) vals = A.slice();
  var W = 720, H = 960, n = W * H, surf = null, mn, d1, d2, pri, sec;
  function cardsLook() {
    cards.forEach(function (c, i) {
      $('b', c).textContent = plain(vals[i]);
      c.style.setProperty('--h', ((vals[i] + 200) / 500 * 100).toFixed(1) + '%');
      c.setAttribute('aria-valuenow', Math.round(vals[i]));
    });
  }
  var render = paintLater(function () {
    cardsLook();
    if (!surf) return;
    var w = vals.map(function (v) { return .45 + v * .006; }), d = surf.d;
    for (var i = 0, k = 0; i < n; i++, k += 4) {
      var g = c01(mn[i] + d1[i] * w[sec[i]] + d2[i] * w[pri[i]]) * 255 + .5;
      d[k] = d[k + 1] = d[k + 2] = g;
    }
    surf.put();
  });
  cards.forEach(function (c, i) {
    var v0 = 0;
    c.tabIndex = 0; c.setAttribute('role', 'slider');
    c.setAttribute('aria-label', ['Red', 'Yellow', 'Green', 'Cyan', 'Blue', 'Magenta'][i]);
    c.setAttribute('aria-valuemin', -200); c.setAttribute('aria-valuemax', 300);
    drag(c, {
      start: function () { idle.stop(); v0 = vals[i]; },
      move: function (dx, dy) { vals[i] = clamp(Math.round(v0 - dy * 2.4), -200, 300); render(); }
    });
    c.addEventListener('keydown', function (e) {
      var s = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 10 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -10 : 0;
      if (!s) return; e.preventDefault(); idle.stop(); vals[i] = clamp(vals[i] + s, -200, 300); render();
    });
  });
  var idle = new Idle(el, function (t) {
    var k = (1 - Math.cos(t * 2 * Math.PI / 9)) / 2, e = ease(k);
    for (var i = 0; i < 6; i++) vals[i] = Math.round(lerp(A[i], B[i], e));
    render();
  });
  touched(el, idle);
  cardsLook();
  load(el.getAttribute('data-src')).then(function (img) {
    var f = floats(img, W, H);
    mn = new Float32Array(n); d1 = new Float32Array(n); d2 = new Float32Array(n); pri = new Uint8Array(n); sec = new Uint8Array(n);
    for (var i = 0, j = 0; i < n; i++, j += 3) {
      var r = f[j], g = f[j + 1], b = f[j + 2], mx, md, lo;
      if (r >= g && r >= b) { mx = r; pri[i] = 0; if (g >= b) { md = g; lo = b; sec[i] = 1; } else { md = b; lo = g; sec[i] = 5; } }
      else if (g >= r && g >= b) { mx = g; pri[i] = 2; if (r >= b) { md = r; lo = b; sec[i] = 1; } else { md = b; lo = r; sec[i] = 3; } }
      else { mx = b; pri[i] = 4; if (r >= g) { md = r; lo = g; sec[i] = 5; } else { md = g; lo = r; sec[i] = 3; } }
      mn[i] = lo; d1[i] = md - lo; d2[i] = mx - md;
    }
    surf = new Surface(cv, W, H);
    el.classList.add('ready'); render();
  });
}

/* =====================================================================
   Blend: a Color Fill gradient over the photo. 26 modes, three channels.
   ===================================================================== */
var FILL = [[0, [255, 150, 60]], [.45, [232, 74, 120]], [1, [24, 110, 140]]];
function fillAt(y, o) {
  for (var i = 1; i < FILL.length; i++) if (y <= FILL[i][0] || i === FILL.length - 1) {
    var a = FILL[i - 1], b = FILL[i], t = c01((y - a[0]) / (b[0] - a[0]));
    o[0] = lerp(a[1][0], b[1][0], t) / 255; o[1] = lerp(a[1][1], b[1][1], t) / 255; o[2] = lerp(a[1][2], b[1][2], t) / 255; return;
  }
}
function blendDemo(el) {
  var cv = $('.photo canvas', el), wheel = $('.u-wheel', el), cap = $('.u-cap', el), chips = $$('.u-chan b', el);
  var start = el.getAttribute('data-mode') || 'overlay', mi = 0;
  MODES.forEach(function (m, i) { if (m[0] === start) mi = i; });
  var ch = (el.getAttribute('data-ch') || '111').split('').map(function (c) { return c === '1'; });
  var op = num(el, 'op', 85) / 100;
  var W = 720, H = 960, n = W * H, base = null, layer = null, surf = null, thumbs = [], TB = null, TL = null, TW = 200, TH = 150;
  var o = [0, 0, 0];
  function run(dst, a, l, count, mode) {
    for (var i = 0, j = 0, k = 0; i < count; i++, j += 3, k += 4) {
      var ar = a[j], ag = a[j + 1], ab = a[j + 2];
      blendPx(mode, ar, ag, ab, l[j], l[j + 1], l[j + 2], o);
      dst[k] = (ch[0] ? lerp(ar, o[0], op) : ar) * 255 + .5;
      dst[k + 1] = (ch[1] ? lerp(ag, o[1], op) : ag) * 255 + .5;
      dst[k + 2] = (ch[2] ? lerp(ab, o[2], op) : ab) * 255 + .5;
    }
  }
  var render = paintLater(function () {
    cap.textContent = modeCaption(MODES[centred == null ? mi : centred]);
    if (!surf) return;
    run(surf.d, base, layer, n, MODES[mi][0]); surf.put();
  });
  var thumbsLater = 0;
  function renderThumbs() {
    if (!TB) return;
    thumbs.forEach(function (t, i) { run(t.s.d, TB, TL, TW * TH, MODES[i][0]); t.s.put(); });
  }
  function thumbsSoon() { clearTimeout(thumbsLater); thumbsLater = setTimeout(renderThumbs, 160); }
  // the wheel
  MODES.forEach(function (m, i) {
    var c = doc.createElement('canvas');
    c.setAttribute('role', 'option'); c.setAttribute('aria-label', m[1]);
    wheel.appendChild(c);
    thumbs.push({ c: c, s: new Surface(c, TW, TH) });
    c.addEventListener('click', function () { idle.stop(); go(i, true); });
  });
  wheel.setAttribute('role', 'listbox'); wheel.setAttribute('aria-label', 'Blend mode'); wheel.tabIndex = 0;
  var STEP = 110, centred = null;
  function step() { var a = thumbs[0].c, b = thumbs[1].c; return (b.offsetLeft - a.offsetLeft) || STEP; }
  function barrel() {
    if (!wheel.clientWidth) { centred = mi; cap.textContent = modeCaption(MODES[mi]); return; }
    var sl = wheel.scrollLeft, S = step(), mid = sl / S;
    centred = clamp(Math.round(mid), 0, MODES.length - 1);
    thumbs.forEach(function (t, i) {
      var d = i - mid, ad = Math.min(Math.abs(d), 3);
      t.c.style.transform = 'rotateY(' + clamp(-d * 26, -64, 64).toFixed(1) + 'deg) scale(' + (1 - ad * .07).toFixed(3) + ')';
      t.c.classList.toggle('on', i === mi);
    });
    cap.textContent = modeCaption(MODES[centred]);
  }
  function go(i, smooth) { wheel.scrollTo({ left: i * step(), behavior: smooth && !RM ? 'smooth' : 'auto' }); }
  var settle = 0;
  function land() {
    if (centred != null && centred !== mi) { mi = centred; render(); }
    barrel();
  }
  wheel.addEventListener('scroll', function () {
    requestAnimationFrame(barrel);
    clearTimeout(settle); settle = setTimeout(land, 130);
  }, { passive: true });
  wheel.addEventListener('keydown', function (e) {
    var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return; e.preventDefault(); idle.stop(); go(clamp(mi + d, 0, MODES.length - 1), true);
  });
  chips.forEach(function (b, i) {
    b.setAttribute('role', 'switch'); b.tabIndex = 0;
    function flip() { idle.stop(); ch[i] = !ch[i]; look(); render(); thumbsSoon(); }
    b.addEventListener('click', flip);
    b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
  });
  function look() { chips.forEach(function (b, i) { b.classList.toggle('off', !ch[i]); b.setAttribute('aria-checked', ch[i]); }); }
  var opac = new Slider($('[data-k=op]', el), { label: 'Opacity', min: 0, max: 100, value: op * 100, fmt: function (v) { return Math.round(v) + '%'; },
    onStart: function () { idle.stop(); }, onInput: function (v) { op = v / 100; render(); }, onEnd: thumbsSoon });
  var TOUR = ['softLight', 'overlay', 'color', 'multiply', 'screen', 'luminosity', 'hardMix', 'difference'].map(function (k) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i][0] === k) return i; return 0;
  });
  var tourAt = 0, tourNext = 3;
  var idle = new Idle(el, function (t) {
    if (t < tourNext) return;
    tourNext = t + 2.8; tourAt = (tourAt + 1) % TOUR.length; go(TOUR[tourAt], true);
  });
  touched(el, idle);
  look();
  requestAnimationFrame(function () { go(mi, false); barrel(); });
  load(el.getAttribute('data-src')).then(function (img) {
    base = floats(img, W, H); layer = new Float32Array(n * 3);
    for (var y = 0; y < H; y++) { fillAt(y / (H - 1), o); for (var x = 0; x < W; x++) { var j = (y * W + x) * 3; layer[j] = o[0]; layer[j + 1] = o[1]; layer[j + 2] = o[2]; } }
    surf = new Surface(cv, W, H);
    // the thumbnails: a 4:3 slice through the middle of the photo, the fill where it falls there
    var tall = floats(img, TW, Math.round(TW * H / W)), th = Math.round(TW * H / W), y0 = Math.round((th - TH) / 2);
    TB = tall.subarray(y0 * TW * 3, (y0 + TH) * TW * 3); TL = new Float32Array(TW * TH * 3);
    for (var yy = 0; yy < TH; yy++) { fillAt((yy + y0) / (th - 1), o); for (var xx = 0; xx < TW; xx++) { var q = (yy * TW + xx) * 3; TL[q] = o[0]; TL[q + 1] = o[1]; TL[q + 2] = o[2]; } }
    el.classList.add('ready'); render(); renderThumbs();
  });
}

/* =====================================================================
   Masks: an Exposure layer on the sky, through a Gradient mask
   intersected with a Luminosity mask. Red is where the layer doesn't apply.
   ===================================================================== */
function masksDemo(el) {
  var cv = $('.photo canvas', el), photo = $('.photo', el), knob = $('.gh', el), toast = $('.mk-toast', el);
  var views = { list: $('.mk-list', el), g: $('.mk-g', el), l: $('.mk-l', el) };
  var hist = $('.mk-l .u-hist canvas', el), lowEl = $('.mk-l .u-hand.lo', el), cut = $('.mk-l .cut', el);
  var st = { g: true, l: true, c: num(el, 'c', .52), fe: .5, gop: 1, low: num(el, 'low', 106), fall: 0, lop: 1, view: el.getAttribute('data-view') || 'list', show: true };
  var W = 720, H = 960, n = W * H, surf = null, base = null, dark = null, L = null, ov = num(el, 'ov', 0), ovT = 0, busy = false;
  var RED = [245 / 255, 71 / 255, 59 / 255];
  function mask(i, y) {
    var m = 1;
    if (st.g) { var f = Math.max(.02, st.fe * .6); var g = 1 - sstep(st.c - f / 2, st.c + f / 2, y); m = 1 - st.gop * (1 - g); }
    if (st.l) { var lo = st.low / 255, soft = .015 + st.fall * .25; var l = sstep(lo - soft, lo + soft, L[i]); m *= 1 - st.lop * (1 - l); }
    return m;
  }
  var render = paintLater(function () {
    knob.style.setProperty('--y', (st.c * 100).toFixed(2) + '%');
    if (lowEl) { $('b', lowEl).textContent = Math.round(st.low); cut.style.left = (st.low / 255 * 100).toFixed(2) + '%'; }
    if (!surf) return;
    var d = surf.d, a = ov * .58;
    for (var i = 0, j = 0, k = 0; i < n; i++, j += 3, k += 4) {
      var m = mask(i, Math.floor(i / W) / H), r = lerp(base[j], dark[j], m), g = lerp(base[j + 1], dark[j + 1], m), b = lerp(base[j + 2], dark[j + 2], m);
      if (a > 0) { var t = a * (1 - m); r = lerp(r, RED[0], t); g = lerp(g, RED[1], t); b = lerp(b, RED[2], t); }
      d[k] = r * 255 + .5; d[k + 1] = g * 255 + .5; d[k + 2] = b * 255 + .5;
    }
    surf.put();
  });
  // the red overlay eases in while a mask is being edited, out after
  var ovRaf = 0, ovLast = 0;
  function overlayTo(v) {
    ovT = v; toast.classList.toggle('show', v > .5);
    if (RM || STATIC) { ov = v; render(); return; }
    cancelAnimationFrame(ovRaf); ovLast = 0;
    (function tick(now) {
      var dt = ovLast ? Math.min(.05, (now - ovLast) / 1000) : .016; ovLast = now;
      ov += (ovT - ov) * (1 - Math.exp(-dt * 9));
      if (Math.abs(ovT - ov) < .01) ov = ovT;
      render();
      if (ov !== ovT) ovRaf = requestAnimationFrame(tick);
    })(performance.now());
  }
  function wantOverlay() { return busy || (st.view !== 'list' && st.show); }
  function show(v) {
    st.view = v;
    Object.keys(views).forEach(function (k) { views[k].hidden = k !== v; });
    el.setAttribute('data-view', v);
    knob.classList.toggle('show', v === 'g');
    overlayTo(wantOverlay() ? 1 : 0);
  }
  function eyes() {
    $$('.u-row', views.list).forEach(function (r) {
      var on = st[r.getAttribute('data-m')], e = $('.u-eye', r);
      e.classList.toggle('off', !on); e.setAttribute('aria-pressed', on);
      $('use', e).setAttribute('href', on ? '#i-eye' : '#u-eyeoff');
    });
  }
  $$('.u-row', views.list).forEach(function (r) {
    var k = r.getAttribute('data-m');
    r.addEventListener('click', function (e) {
      idle.stop();
      if (e.target.closest('.u-eye')) { st[k] = !st[k]; eyes(); render(); return; }
      show(k);
    });
  });
  $$('.mk-back', el).forEach(function (b) { b.addEventListener('click', function () { show('list'); }); });
  $$('.mk-ov', el).forEach(function (b) {
    b.addEventListener('click', function () { st.show = !st.show; $$('.mk-ov', el).forEach(function (x) { x.classList.toggle('on', st.show); }); overlayTo(wantOverlay() ? 1 : 0); });
  });
  function busyOn() { idle.stop(); busy = true; overlayTo(1); }
  function busyOff() { busy = false; setTimeout(function () { if (!busy) overlayTo(wantOverlay() ? 1 : 0); }, 700); }
  // drag the gradient: the knob anywhere, the whole photo with a mouse
  var c0 = 0;
  function gdrag(target, mouseOnly) {
    drag(target, {
      start: function (e) { if (mouseOnly && e.pointerType !== 'mouse') return false; c0 = st.c; busyOn(); },
      move: function (dx, dy) { st.c = clamp(c0 + dy / photo.clientHeight, .08, .92); render(); },
      end: busyOff
    });
  }
  gdrag($('.knob', knob), false); gdrag(photo, true);
  new Slider($('[data-k=fe]', el), { label: 'Feather', min: 0, max: 100, value: 50, fmt: function (v) { return Math.round(v) + '%'; },
    onStart: busyOn, onEnd: busyOff, onInput: function (v) { st.fe = v / 100; render(); } });
  new Slider($('[data-k=gop]', el), { label: 'Opacity', min: 0, max: 100, value: 100, fmt: function (v) { return Math.round(v) + '%'; },
    onStart: busyOn, onEnd: busyOff, onInput: function (v) { st.gop = v / 100; render(); } });
  new Slider($('[data-k=fall]', el), { label: 'Falloff', min: 0, max: 100, value: 0, fmt: function (v) { return Math.round(v) + '%'; },
    onStart: busyOn, onEnd: busyOff, onInput: function (v) { st.fall = v / 100; render(); } });
  new Slider($('[data-k=lop]', el), { label: 'Opacity', min: 0, max: 100, value: 100, fmt: function (v) { return Math.round(v) + '%'; },
    onStart: busyOn, onEnd: busyOff, onInput: function (v) { st.lop = v / 100; render(); } });
  if (lowEl) {
    var l0 = 0;
    lowEl.tabIndex = 0; lowEl.setAttribute('role', 'slider'); lowEl.setAttribute('aria-label', 'Low');
    drag(lowEl, { start: function () { l0 = st.low; busyOn(); }, move: function (dx) { st.low = clamp(l0 + dx / hist.clientWidth * 255, 0, 250); render(); }, end: busyOff });
    lowEl.addEventListener('keydown', function (e) {
      var s = e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0; if (!s) return;
      e.preventDefault(); st.low = clamp(st.low + s, 0, 250); render();
    });
  }
  function drawHist() {
    if (!hist || !L || !hist.clientWidth) return;
    hist.width = hist.clientWidth * DPR; hist.height = hist.clientHeight * DPR;
    var x = hist.getContext('2d'), B = 64, a = new Float32Array(B), mx = 0;
    for (var i = 0; i < n; i += 7) a[Math.min(B - 1, L[i] * B | 0)]++;
    for (var k = 0; k < B; k++) mx = Math.max(mx, a[k]);
    var w = hist.width, h = hist.height, top = h * .12, bot = h * .58;
    x.clearRect(0, 0, w, h); x.beginPath(); x.moveTo(0, bot);
    for (k = 0; k < B; k++) x.lineTo((k + .5) / B * w, bot - Math.sqrt(a[k] / mx) * (bot - top));
    x.lineTo(w, bot); x.closePath();
    var g = x.createLinearGradient(0, top, 0, bot); g.addColorStop(0, 'rgba(60,60,67,.55)'); g.addColorStop(1, 'rgba(60,60,67,.12)');
    x.fillStyle = g; x.fill(); x.strokeStyle = 'rgba(0,0,0,.7)'; x.lineWidth = 1.4 * DPR; x.stroke();
  }
  var idle = new Idle(el, function (t) { st.c = .52 + .1 * Math.sin(t * 2 * Math.PI / 7); render(); });
  touched(el, idle);
  eyes(); show(st.view);
  load(el.getAttribute('data-src')).then(function (img) {
    base = floats(img, W, H); dark = new Float32Array(n * 3); L = new Float32Array(n);
    var DK = num(el, 'dark', .64);
    for (var i = 0, j = 0; i < n; i++, j += 3) {
      // Exposure -1.3 EV, in the photo's own gamma: a plain multiply
      dark[j] = base[j] * DK; dark[j + 1] = base[j + 1] * DK; dark[j + 2] = base[j + 2] * (DK + .02);
      L[i] = lum(base[j], base[j + 1], base[j + 2]);
    }
    surf = new Surface(cv, W, H);
    el.classList.add('ready'); render(); drawHist();
    var mo = new MutationObserver(drawHist); mo.observe(views.l, { attributes: true, attributeFilter: ['hidden'] });
  });
}

/* =====================================================================
   Pipeline: the photo after every layer, one card each. Change a layer in
   the middle and every card after it follows.
   ===================================================================== */
var STEPS = [
  { name: 'Original', icon: 'i-photo' },
  { name: 'Exposure', icon: 'u-pm', label: 'Exposure', min: -1.5, max: 1.5, v: -.3, bip: true, fmt: function (v) { return signed(v, 2); } },
  { name: 'White Balance', icon: 'i-wb', label: 'Temperature', min: -100, max: 100, v: 34, bip: true, fmt: plain },
  { name: 'Brightness & Contrast', icon: 'i-contrast', label: 'Contrast', min: -100, max: 100, v: 42, bip: true, fmt: plain },
  { name: 'Vibrance', icon: 'i-vibrance', label: 'Vibrance', min: -100, max: 100, v: 55, bip: true, fmt: plain },
  { name: 'Vignette', icon: 'i-vignette', label: 'Amount', min: 0, max: 100, v: 48, fmt: function (v) { return Math.round(v) + '%'; } }
];
function op(k, v, a, b, W, H) {
  var n = W * H, i, j;
  if (k === 1) { var m = Math.pow(2, v / 2.2); for (j = 0; j < n * 3; j++) b[j] = c01(a[j] * m); return; }
  if (k === 2) { var t = v / 100; for (j = 0; j < n * 3; j += 3) { b[j] = c01(a[j] * (1 + .2 * t)); b[j + 1] = c01(a[j + 1] * (1 + .04 * t)); b[j + 2] = c01(a[j + 2] * (1 - .22 * t)); } return; }
  if (k === 3) { var c = 1 + v / 100 * .85; for (j = 0; j < n * 3; j++) { var x = a[j]; b[j] = c01(.5 + (x - .5) * c + (v > 0 ? (sstep(0, 1, x) - x) * v / 160 : 0)); } return; }
  if (k === 4) {
    var q = v / 100;
    for (j = 0; j < n * 3; j += 3) {
      var r = a[j], g = a[j + 1], bl = a[j + 2], mx = Math.max(r, g, bl), mn = Math.min(r, g, bl), l = lum(r, g, bl);
      var amt = 1 + q * 1.6 * (1 - (mx - mn));
      b[j] = c01(l + (r - l) * amt); b[j + 1] = c01(l + (g - l) * amt); b[j + 2] = c01(l + (bl - l) * amt);
    }
    return;
  }
  if (k === 5) {
    var am = v / 100;
    for (i = 0, j = 0; i < n; i++, j += 3) {
      var px = (i % W) / W - .5, py = Math.floor(i / W) / H - .5, d = Math.sqrt(px * px * 1.6 + py * py * 1.2) * 1.45;
      var f = 1 - am * .78 * Math.pow(sstep(.38, 1.05, d), 1.1);
      b[j] = a[j] * f; b[j + 1] = a[j + 1] * f; b[j + 2] = a[j + 2] * f;
    }
    return;
  }
  b.set(a);
}
function pipelineDemo(el) {
  var row = $('.pipe-row', el), sheet = $('.pipe-sheet', el), title = $('.u-title', sheet), count = $('.pipe-count', el);
  var slEl = $('[data-k=v]', sheet), note = $('.pipe-note', sheet);
  var vals = STEPS.map(function (s) { return s.v || 0; });
  var given = (el.getAttribute('data-v') || '').split(',').map(parseFloat);
  if (given.length === STEPS.length && !given.some(isNaN)) vals = given;
  var sel = num(el, 'sel', 2), W = 300, H = 400, n = W * H, bufs = [], surfs = [], cards = [];
  STEPS.forEach(function (s, i) {
    var c = doc.createElement('div');
    c.className = 'u-pcard'; c.tabIndex = 0; c.setAttribute('role', 'button');
    c.innerHTML = '<canvas></canvas><div class="nm"><i><svg class="ic"><use href="#' + s.icon + '"/></svg></i><span>' + s.name.replace('&', '&amp;') + '</span></div>';
    c.setAttribute('aria-label', s.name);
    row.appendChild(c); cards.push(c);
    surfs.push(new Surface($('canvas', c), W, H));
    function pick() { idle.stop(); choose(i); }
    c.addEventListener('click', pick);
    c.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  });
  var slider = new Slider(slEl, { label: 'x', min: 0, max: 1, value: 0, fmt: String,
    onStart: function () { idle.stop(); }, onInput: function (v) { vals[sel] = v; from(sel); } });
  function choose(i) {
    sel = i;
    cards.forEach(function (c, k) { c.classList.toggle('on', k === i); c.setAttribute('aria-pressed', k === i); });
    var s = STEPS[i];
    title.textContent = s.name; count.textContent = (i + 1) + ' / ' + STEPS.length;
    slEl.hidden = !s.label; note.hidden = !!s.label;
    if (s.label) {
      slider.o = { label: s.label, min: s.min, max: s.max, value: vals[i], bipolar: !!s.bip, fmt: s.fmt, onStart: slider.o.onStart, onInput: slider.o.onInput };
      $('.lab', slEl).textContent = s.label; slEl.setAttribute('aria-label', s.label);
      slEl.setAttribute('aria-valuemin', s.min); slEl.setAttribute('aria-valuemax', s.max);
      slider.set(vals[i]);
    }
    var r = cards[i].getBoundingClientRect(), rr = row.getBoundingClientRect();
    if (row.scrollWidth > row.clientWidth + 4 && (r.left < rr.left || r.right > rr.right)) row.scrollTo({ left: cards[i].offsetLeft - (row.clientWidth - cards[i].offsetWidth) / 2, behavior: RM ? 'auto' : 'smooth' });
  }
  // every card after a change re-renders, one after another
  var dirty = 99, timer = 0, pinged = [];
  function from(k) { dirty = Math.min(dirty, k); if (!timer) tick(); }
  function tick() {
    if (!bufs.length || dirty >= STEPS.length) { timer = 0; dirty = 99; return; }
    var k = Math.max(1, dirty);
    op(k, vals[k], bufs[k - 1], bufs[k], W, H); surfs[k].show(bufs[k]);
    var now = performance.now();
    if (!STATIC && (!pinged[k] || now - pinged[k] > 650)) { pinged[k] = now; cards[k].classList.remove('ping'); void cards[k].offsetWidth; cards[k].classList.add('ping'); }
    dirty = k + 1;
    timer = STATIC ? (tick(), 0) : setTimeout(tick, 70);
  }
  var idle = new Idle(el, function (t) {
    var s = STEPS[sel]; if (!s.label) return;
    var mid = s.v, amp = (s.max - s.min) * .28;
    vals[sel] = clamp(mid + amp * Math.sin(t * 2 * Math.PI / 6), s.min, s.max); slider.set(vals[sel]); from(sel);
  });
  touched(el, idle);
  choose(sel);
  load(el.getAttribute('data-src')).then(function (img) {
    bufs[0] = floats(img, W, H);
    for (var k = 1; k < STEPS.length; k++) bufs[k] = new Float32Array(n * 3);
    surfs[0].show(bufs[0]);
    el.classList.add('ready');
    dirty = 1; if (STATIC) tick(); else { for (var j = 1; j < STEPS.length; j++) { op(j, vals[j], bufs[j - 1], bufs[j], W, H); surfs[j].show(bufs[j]); } dirty = 99; }
  });
}

/* =====================================================================
   A look on a photo (Filters, Alchemy): tone curves, split toning,
   saturation, at an intensity. <canvas data-demo="grade" data-look="warm">
   ===================================================================== */
var LOOKS = {
  warm: { m: [[0, .03], [.3, .27], [.7, .79], [1, .98]], r: [[0, .02], [.5, .57], [1, 1]], b: [[0, 0], [.5, .42], [1, .9]], sat: 1.15 },
  teal: { m: [[0, .01], [.28, .19], [.72, .83], [1, 1]], split: [[-.07, .02, .07], [.08, .02, -.09]], sat: 1.12 },
  silver: { m: [[0, .04], [.3, .21], [.7, .83], [1, .97]], mono: [0, .006, .02] },
  fade: { m: [[0, .15], [.5, .53], [1, .92]], r: [[0, .03], [.5, .53], [1, 1]], b: [[0, 0], [.5, .48], [1, .95]], sat: .74 },
  arctic: { m: [[0, .02], [.3, .25], [.7, .8], [1, 1]], r: [[0, 0], [.5, .44], [1, .93]], b: [[0, .06], [.5, .58], [1, 1]], sat: .88 },
  golden: { m: [[0, .02], [.3, .29], [.7, .81], [1, .99]], r: [[0, .05], [.5, .61], [1, 1]], g: [[0, .01], [.5, .53], [1, .98]], b: [[0, 0], [.5, .37], [1, .82]], sat: 1.28 },
  vivid: { m: [[0, 0], [.26, .18], [.74, .85], [1, 1]], r: [[0, .02], [.5, .55], [1, 1]], b: [[0, 0], [.5, .46], [1, .95]], sat: 1.4 }
};
var ID = [[0, 0], [1, 1]];
function gradeDemo(el) {
  var cv = el.tagName === 'CANVAS' ? el : $('canvas', el), L = LOOKS[el.getAttribute('data-look')] || {};
  var k = num(el, 'amount', 100) / 100, W = num(el, 'w', 720), H = num(el, 'h', 960);
  load(el.getAttribute('data-src')).then(function (img) {
    var f = floats(img, W, H, num(el, 'cy', .5)), n = W * H, s = new Surface(cv, W, H), d = s.d;
    var M = curve(L.m || ID), R = curve(L.r || ID), G = curve(L.g || ID), B = curve(L.b || ID), sat = L.sat == null ? 1 : L.sat;
    for (var i = 0, j = 0, q = 0; i < n; i++, j += 3, q += 4) {
      var r0 = f[j], g0 = f[j + 1], b0 = f[j + 2], r, g, b;
      if (L.mono) { var y = at(M, lum(r0, g0, b0)); r = y + L.mono[0]; g = y + L.mono[1]; b = y + L.mono[2]; }
      else {
        r = at(M, at(R, r0)); g = at(M, at(G, g0)); b = at(M, at(B, b0));
        if (L.split) { var t = lum(r, g, b), lo = (1 - t) * (1 - t), hi = t * t; r += L.split[0][0] * lo + L.split[1][0] * hi; g += L.split[0][1] * lo + L.split[1][1] * hi; b += L.split[0][2] * lo + L.split[1][2] * hi; }
        var l = lum(r, g, b); r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
      }
      d[q] = c01(lerp(r0, r, k)) * 255 + .5; d[q + 1] = c01(lerp(g0, g, k)) * 255 + .5; d[q + 2] = c01(lerp(b0, b, k)) * 255 + .5;
    }
    s.put(); el.classList.add('ready');
  });
}

/* ---------- start ---------- */
var KINDS = { hero: hero, curves: curvesDemo, hsl: hslDemo, bw: bwDemo, blend: blendDemo, masks: masksDemo, pipeline: pipelineDemo, grade: gradeDemo };
function boot() {
  // the redrawn controls are spans: Enter and Space press them like buttons
  doc.addEventListener('keydown', function (e) {
    var t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t.getAttribute && t.getAttribute('role') === 'button' && t.closest('.u')) { e.preventDefault(); t.click(); }
  });
  $$('[data-demo]').forEach(function (el) {
    var f = KINDS[el.getAttribute('data-demo')];
    if (!f) return;
    try { f(el); } catch (e) { if (window.console) console.error('demo', el.getAttribute('data-demo'), e); }
  });
}
if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot();
window.TCDemo = { MODES: MODES, blendPx: blendPx, curve: curve };
})();
