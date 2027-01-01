/* One edit as a LUT and as math, side by side. A made-up edit for the article, drawn in the browser; it isn't the app's own math. */
(function () {
  var el = document.getElementById('lut-vs-math'); if (!el) return;
  var all = function (q) { return [].slice.call(el.querySelectorAll(q)); }, lim = function (x, a, b) { return Math.max(a, Math.min(b, x)); };
  var W = 720, H = 900, N = 33, views = all('.view canvas'), can = document.createElement('canvas'), gl;
  can.width = W * 2; can.height = H; gl = can.getContext('webgl2', { alpha: false });
  function plain() { el.classList.add('plain'); } // no drawing here: the photo alone
  if (!gl) return plain();

  /* ---- the picture ---- */
  var VS = '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}';
  var FS = '#version 300 es\nprecision highp float;precision highp sampler3D;uniform sampler2D P,M;uniform sampler3D T;uniform float X;uniform int job,mk;uniform float amount,warmth,contrast,shadows,blues,vignette;out vec4 o;'
    + 'vec3 look(vec3 c){c=clamp(c*(1.+warmth*vec3(.24,.03,-.30)),0.,1.);'
    + 'c=contrast>0.?mix(c,c*c*(3.-2.*c),contrast):mix(c,.5+(c-.5)*.45,-contrast);'
    + 'float l=dot(c,vec3(.3,.59,.11)),t=1.-smoothstep(0.,.62,l);c=c*(1.+shadows*(shadows>0.?.9:.75)*t)+max(shadows,0.)*.07*t;'
    + 'float b=clamp((c.b-c.r)*3.,0.,1.);c=blues>0.?c+b*blues*vec3(-.24,.03,-.10):mix(c,vec3(l),b*-blues*.9);return clamp(c,0.,1.);}'
    + 'void main(){vec2 f=floor(gl_FragCoord.xy);if(job==2){o=vec4(look(vec3(mod(f.x,33.),f.y,floor(f.x/33.))/32.),1);return;}'
    + 'vec2 u=vec2((gl_FragCoord.x-X)/720.,1.-gl_FragCoord.y/900.),q=vec2(.1713+u.x*.6667,u.y);vec3 p=texture(P,q).rgb;'
    + 'if(job==1){o=vec4(mix(p,texture(T,p*32./33.+.5/33.).rgb,amount),1);return;}'
    + 'float m=mk==0?1.:texture(M,q).r;if(mk==2)m=1.-m;vec3 c=mix(p,look(p),amount*m);'
    + 'c*=1.-amount*vignette*.85*smoothstep(.3,.8,length((u-.5)*vec2(1.,1.1)));o=vec4(c,1);}';
  function shader(t, s) { var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }
  var pr = gl.createProgram(); gl.attachShader(pr, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return plain();
  gl.useProgram(pr); gl.bindVertexArray(gl.createVertexArray()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  var U = function (n) { return gl.getUniformLocation(pr, n); };
  function tex(i, kind) { var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(kind, t);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (p) { gl.texParameteri(kind, p[0], p[1]); }); return t; }
  tex(0, gl.TEXTURE_2D); tex(1, gl.TEXTURE_2D); tex(2, gl.TEXTURE_3D); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  gl.uniform1i(U('P'), 0); gl.uniform1i(U('M'), 1); gl.uniform1i(U('T'), 2);
  var grid = tex(3, gl.TEXTURE_2D), fb = gl.createFramebuffer(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N * N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, grid, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  var S = [], mask = 0, ready = false, asked = 0, paper = views.map(function (c) { return c.getContext('2d'); });
  function knobs() { S.forEach(function (s) { gl.uniform1f(U(s.k), s.v / 100); }); }
  function bake() { // the color settings of this moment, run over a grid of 33 x 33 x 33 colors and kept as a table
    knobs(); gl.uniform1i(U('job'), 2); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, N * N, N); gl.drawArrays(gl.TRIANGLES, 0, 3);
    var a = new Uint8Array(N * N * N * 4), b = new Uint8Array(a.length); gl.readPixels(0, 0, N * N, N, gl.RGBA, gl.UNSIGNED_BYTE, a); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (var z = 0; z < N; z++) for (var y = 0; y < N; y++) { var from = (y * N * N + z * N) * 4; b.set(a.subarray(from, from + N * 4), (z * N * N + y * N) * 4); }
    gl.activeTexture(gl.TEXTURE2); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, b);
  }
  function draw() {
    asked = 0; if (!ready) return; knobs(); gl.uniform1i(U('mk'), mask);
    [1, 0].forEach(function (job, i) { gl.uniform1i(U('job'), job); gl.uniform1f(U('X'), i * W); gl.viewport(i * W, 0, W, H); gl.drawArrays(gl.TRIANGLES, 0, 3); });
    paper.forEach(function (p, i) { p.drawImage(can, i * W, 0, W, H, 0, 0, W, H); });
  }
  function show() { if (!asked) asked = requestAnimationFrame(draw); }

  /* ---- the app's sliders: a 40 pt bar, and squares 100 pt tall ---- */
  // how far a rounded side lies in from the edge, at every half point across
  function corner(r, across) {
    var p = [], arcs = [[1.52866483, 0, 1.08849323, 0, .86840689, 0, .63149399, .074911], [.63149399, .074911, .37282392, .16905899, .16906013, .37282401, .07491176, .63149399], [.07491176, .63149399, 0, .86840701, 0, 1.08849299, 0, 1.52866483]];
    arcs.forEach(function (q) { for (var i = 0; i <= 12; i++) { var t = i / 12, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t], x = 0, y = 0; w.forEach(function (s, j) { x += s * q[j * 2]; y += s * q[j * 2 + 1]; }); p.push([x * r, y * r]); } });
    function at(y) { for (var i = 1; i < p.length; i++) if (y <= p[i][1]) { var a = p[i - 1], b = p[i]; return a[0] + (b[0] - a[0]) * (y - a[1]) / Math.max(1e-6, b[1] - a[1]); } return 0; }
    for (var out = [], n = Math.round(across * 2), i = 0; i <= n; i++) out.push(at(Math.min(i, n - i) / 2)); return out;
  }
  var ORANGE = '#F59933', BLUE = '#4078E6', NS = 0;
  function Slider(box) {
    var s = this, name = box.textContent, id = 'lvm' + NS++; s.box = box; s.name = name; s.short = box.dataset.short || name; s.k = box.dataset.k; s.unit = box.dataset.unit || '';
    s.min = box.dataset.min ? +box.dataset.min : -100; s.v = s.first = +box.dataset.v; s.up = box.classList.contains('sq');
    box.innerHTML = '<svg aria-hidden="true"><clipPath id="' + id + '"><path class="o"/></clipPath><path class="o plate"/><g clip-path="url(#' + id + ')"><path class="fl"/><path class="th"/><path class="zr"/><path class="tk"/><path class="o hair"/></g></svg><span class="lb">' + name + '</span><span class="vl"></span>' + (s.up ? '' : '<span class="vr" aria-hidden="true"></span>');
    ['fl', 'th', 'zr', 'tk', 'lb', 'vl', 'vr'].forEach(function (c) { s[c] = box.querySelector('.' + c); }); s.o = box.querySelectorAll('.o');
    [['role', 'slider'], ['tabindex', 0], ['aria-label', name], ['aria-valuemin', s.min], ['aria-valuemax', 100], ['aria-orientation', s.up ? 'vertical' : 'horizontal']].forEach(function (a) { box.setAttribute(a[0], a[1]); });
    var finger = null, at = 0, v = 0, pos = function (e) { return s.up ? -e.clientY : e.clientX; };
    box.addEventListener('pointerdown', function (e) { if (e.button > 0 || finger !== null) return; run = 0; finger = e.pointerId; at = pos(e); v = s.v; box.setPointerCapture(finger); box.classList.add('held'); });
    box.addEventListener('pointermove', function (e) { if (e.pointerId === finger) s.set(v + (pos(e) - at) / (s.up ? s.h : s.w) * (100 - s.min)); });
    ['pointerup', 'pointercancel'].forEach(function (n) { box.addEventListener(n, function (e) { if (e.pointerId === finger) { finger = null; box.classList.remove('held'); } }); });
    box.addEventListener('dblclick', function () { glide([s]); });
    box.addEventListener('keydown', function (e) { var d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]; if (d) { e.preventDefault(); run = 0; s.set(Math.round(s.v) + d); } });
  }
  Slider.prototype.set = function (v) { this.v = lim(v, this.min, 100); this.draw(); show(); };
  Slider.prototype.size = function () {
    var s = this; s.w = s.box.clientWidth; s.h = s.box.clientHeight; if (!s.w) return;
    var long = s.long = s.up ? s.h : s.w; s.in = corner(s.up ? 16 : 12, s.up ? s.w : s.h);
    var d = s.path(s.in.map(function (q, i) { return [q, long - q, i / 2]; })); [].forEach.call(s.o, function (p) { p.setAttribute('d', d); });
    for (var t = '', i = 0, h; i < (s.up ? 9 : 11); i++) if (s.up) { h = i % 4 ? 4 : 6; t += 'M' + (s.w - 5 - h) + ' ' + (8 + (s.h - 17) * i / 8) + 'h' + h + 'v1h-' + h + 'z'; } else { h = i % 5 ? 3 : 6; t += 'M' + (12 + (s.w - 24) * i / 10 - .5) + ' ' + (s.h - 3 - h) + 'h1v' + h + 'h-1z'; }
    s.tk.setAttribute('d', t); s.draw();
  };
  // rows of [from, to, across] along the bar; a square is the bar stood on its left end
  Slider.prototype.path = function (rows) {
    var s = this, pt = function (a, y) { return s.up ? y + ' ' + (s.h - a).toFixed(2) : a.toFixed(2) + ' ' + y; };
    return 'M' + rows.map(function (q) { return pt(q[0], q[2]); }).join('L') + 'L' + rows.slice().reverse().map(function (q) { return pt(q[1], q[2]); }).join('L') + 'Z';
  };
  Slider.prototype.draw = function () {
    var s = this, n = Math.round(s.v), say = (n < 0 ? '\u2212' + -n : (s.min < 0 && n > 0 ? '+' : '') + n) + s.unit;
    if (s.said !== say) { s.said = s.vl.textContent = say; if (s.vr) s.vr.textContent = say; s.box.setAttribute('aria-valuenow', n); s.box.setAttribute('aria-valuetext', say); }
    if (!s.w) return;
    var L = s.long, half = 1.5, reach = s.in[0], z = -s.min / (100 - s.min) * L, c = half + (L - 3) * (s.v - s.min) / (100 - s.min);
    // straight through the middle; over the last stretch to either end it bends toward the outline, until it lies along it
    var bend = lim((reach + half - c) / reach, 0, 1) - lim((c - (L - reach - half)) / reach, 0, 1), x = s.in.map(function (q) { return c + bend * q; }), holes = [];
    if (!s.up) { // the number steps to the line's other side as the line comes near; the line breaks round the name
      var wide = s.vl.offsetWidth, label = s.lb.offsetWidth, home = s.w - 8 - wide, slack = s.box.classList.contains('step') ? 8 : 0, left = c - half - 8 - wide, near = c + half + 8 + slack > home, step = near && left + Math.min(slack, 4) >= 20 + label;
      holes.push([10, (s.h - 16) / 2, label + 4, 16]); if (near && !step && c + half > home - 2) holes.push([home - 2, (s.h - 22) / 2, wide + 4, 22]);
      s.box.classList.toggle('step', step); s.vr.style.left = left + 'px';
    }
    var bits = [[]]; x.forEach(function (m, i) { var l = m - half, r = m + half, y = i / 2; holes.forEach(function (q) { if (y > q[1] && y < q[1] + q[3] && r > q[0] && l < q[0] + q[2]) { if (l < q[0]) r = q[0]; else if (r > q[0] + q[2]) l = q[0] + q[2]; else l = r; } }); if (r > l) bits[bits.length - 1].push([l, r, y]); else if (bits[bits.length - 1].length) bits.push([]); });
    s.th.setAttribute('d', bits.filter(function (q) { return q.length; }).map(function (q) { return s.path(q); }).join(''));
    s.fl.setAttribute('d', s.path(x.map(function (m, i) { return [Math.min(z, m), Math.max(z, m), i / 2]; })));
    s.zr.setAttribute('d', s.min < 0 ? (s.up ? 'M0 ' + (s.h - z - 1) + 'h' + s.w + 'v1h-' + s.w + 'z' : 'M' + z + ' 0h1v' + s.h + 'h-1z') : '');
    if (s.k === 'warmth') s.box.style.setProperty('--tint', s.v < 0 ? BLUE : ORANGE);
  };
  S = all('.sl').map(function (b) { return new Slider(b); });

  // a row shows its short names as soon as one full name would not fit
  var five = S.filter(function (s) { return s.up; });
  function fit() {
    five.forEach(function (s) { s.lb.textContent = s.name; }); var tight = five.some(function (s) { return s.lb.offsetWidth > s.box.clientWidth - 8; });
    if (tight) five.forEach(function (s) { s.lb.textContent = s.short; }); S.forEach(function (s) { s.size(); });
  }
  fit(); if ('ResizeObserver' in window) new ResizeObserver(fit).observe(el.querySelector('.ctl')); else addEventListener('resize', fit);

  /* ---- the mask, Bake and Reset ---- */
  var run = 0, masks = all('[data-mask]'), calm = matchMedia('(prefers-reduced-motion:reduce)');
  function glide(list, then) { // back to where they began
    var me = run = {}, t0 = performance.now(), from = list.map(function (s) { return s.v; });
    (function go(now) { if (run !== me) return; var q = calm.matches ? 1 : lim((now - t0) / 320, 0, 1), e = 1 - Math.pow(1 - q, 3); list.forEach(function (s, i) { s.set(from[i] + (s.first - from[i]) * e); }); if (q < 1) requestAnimationFrame(go); else if (then) then(); })(t0);
  }
  function setMask(n) { mask = n; masks.forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.mask === n); }); show(); }
  masks.forEach(function (b) { b.addEventListener('click', function () { setMask(+b.dataset.mask); }); if ('first' in b.dataset) setMask(+b.dataset.mask); });
  el.querySelector('[data-do=bake]').addEventListener('click', function () { bake(); show(); });
  el.querySelector('[data-do=reset]').addEventListener('click', function () { setMask(+el.querySelector('[data-first]').dataset.mask); glide(S, function () { bake(); show(); }); });
  bake();

  function load(i, src) { return new Promise(function (ok, no) { var m = new Image(); m.onload = function () { gl.activeTexture(gl.TEXTURE0 + i); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, m); ok(); }; m.onerror = no; m.src = src; }); }
  function start() { Promise.all([load(0, el.dataset.photo), load(1, el.dataset.mask)]).then(function () { ready = true; draw(); views.forEach(function (c) { c.classList.add('on'); }); }, plain); }
  can.addEventListener('webglcontextlost', plain);
  if (!('IntersectionObserver' in window)) return start();
  var io = new IntersectionObserver(function (e) { if (e[e.length - 1].isIntersecting) { io.disconnect(); start(); } }, { rootMargin: '600px' }); io.observe(el);
})();
