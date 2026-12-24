/* Start-up Audit — live wireframe background on every page (desktop first).
   A drifting lattice of nodes, edges and wireframe solids in the same teal line language as the hero, fixed behind every
   section below it. Self-contained WebGL1, no libraries, no network. The camera glides forward with scroll and the field
   wraps endlessly. It pauses while the hero covers the screen, when the tab is hidden, and falls back to the plain dark page
   whenever WebGL is missing or the screen is small. */
(function () {
  'use strict';
  var doc = document, root = doc.documentElement;
  var mq = function (q) { return window.matchMedia ? window.matchMedia(q).matches : false; };
  if (!doc.body || !doc.body.hasAttribute('data-hud')) return;                // Home, About and every inner page
  if (!mq('(min-height: 400px)')) return;                                 // every screen size (lighter on phones)
  var reduce = mq('(prefers-reduced-motion: reduce)'), phone = mq('(max-width: 899px)');

  var canvas = doc.createElement('canvas');
  canvas.className = 'sa-bg3d'; canvas.setAttribute('aria-hidden', 'true');
  var gl = null;
  try { gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power' }); } catch (e) { gl = null; }
  if (!gl) return;

  /* ------------------------------------------------------------- shaders */
  var HP = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
  // aPos.xyz = vertex, aPos.w = the wrap anchor (shared by both ends of an edge so edges never stretch)
  var VS = 'attribute vec4 aPos;attribute float aK;uniform mat4 uVP;uniform float uZ;uniform float uD;uniform vec2 uSway;varying float vF;varying float vK;' +
    'void main(){float wz=mod(aPos.w+uZ,uD);float dz=aPos.z-aPos.w;vec3 p=vec3(aPos.x,aPos.y,wz+dz-uD);' +
    'p.x+=sin(p.z*0.21+uSway.x)*0.18+uSway.y*0.0;p.y+=cos(p.z*0.17+uSway.x*0.8)*0.18;' +
    'float near=smoothstep(0.0,2.2,-p.z-0.4);float far=1.0-smoothstep(uD*0.45,uD,-p.z);vF=near*far;vK=aK;gl_Position=uVP*vec4(p,1.0);gl_PointSize=(1.0+aK*2.4)*(2.6/max(0.6,-p.z))*3.0;}';
  var FS_L = HP + 'varying float vF;varying float vK;uniform vec3 uCol;uniform float uA;void main(){float a=uA*vF*(0.55+vK*0.45);gl_FragColor=vec4(uCol*a,a);}';
  var FS_P = HP + 'varying float vF;varying float vK;uniform vec3 uCol;uniform float uA;void main(){float d=length(gl_PointCoord-0.5)*2.0;if(d>1.0)discard;float g=pow(1.0-d,1.6);float a=uA*vF*g;gl_FragColor=vec4(uCol*a,a);}';

  function prog(vs, fs) {
    function sh(t, src) { var s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
    var p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return { p: p, uVP: gl.getUniformLocation(p, 'uVP'), uZ: gl.getUniformLocation(p, 'uZ'), uD: gl.getUniformLocation(p, 'uD'),
      uSway: gl.getUniformLocation(p, 'uSway'), uCol: gl.getUniformLocation(p, 'uCol'), uA: gl.getUniformLocation(p, 'uA'),
      aPos: gl.getAttribLocation(p, 'aPos'), aK: gl.getAttribLocation(p, 'aK') };
  }
  var PL, PP;
  try { PL = prog(VS, FS_L); PP = prog(VS, FS_P); } catch (e) { return; }

  /* ------------------------------------------------------------ geometry */
  var D = 26;                                    // depth of one repeating slab
  var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  var lines = [], dots = [];                     // flat arrays: x,y,z,anchor,k
  function L(a, b, anc, k) { lines.push(a[0], a[1], a[2], anc, k, b[0], b[1], b[2], anc, k); }

  // 1) node lattice: jittered grid, neighbours joined by faint edges
  var NX = 9, NY = 5, NZ = 13, SX = 2.6, SY = 2.4, SZ = D / NZ, nodes = [];
  for (var iz = 0; iz < NZ; iz++) for (var iy = 0; iy < NY; iy++) for (var ix = 0; ix < NX; ix++) {
    var o = { x: (ix - (NX - 1) / 2) * SX + (rnd() - .5) * 1.3, y: (iy - (NY - 1) / 2) * SY + (rnd() - .5) * 1.2, z: -iz * SZ + (rnd() - .5) * 0.9, a: -iz * SZ, ix: ix, iy: iy, iz: iz };
    nodes.push(o);
  }
  function at(ix, iy, iz) { return nodes[(iz * NY + iy) * NX + ix]; }
  nodes.forEach(function (n) {
    if (rnd() < .5) dots.push(n.x, n.y, n.z, n.a, rnd() < .12 ? 1 : .25);
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach(function (d) {
      var jx = n.ix + d[0], jy = n.iy + d[1], jz = n.iz + d[2]; if (jx >= NX || jy >= NY || jz >= NZ) return;
      if (rnd() < .62) { var m = at(jx, jy, jz); L([n.x, n.y, n.z], [m.x, m.y, m.z], Math.max(n.a, m.a) === n.a ? n.a : m.a, .18); }
    });
  });

  // 2) wireframe solids (cubes, octahedra, tetra) at varied sizes
  var CUBE = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
  var CE = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  var OCT = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  var OE = [[0, 2], [0, 3], [0, 4], [0, 5], [1, 2], [1, 3], [1, 4], [1, 5], [2, 4], [4, 3], [3, 5], [5, 2]];
  function solid(verts, edges, cx, cy, cz, s, rx, ry, k) {
    var cxr = Math.cos(rx), sxr = Math.sin(rx), cyr = Math.cos(ry), syr = Math.sin(ry);
    var P = verts.map(function (v) { var x = v[0], y = v[1], z = v[2];
      var y1 = y * cxr - z * sxr, z1 = y * sxr + z * cxr; var x2 = x * cyr + z1 * syr, z2 = -x * syr + z1 * cyr;
      return [cx + x2 * s, cy + y1 * s, cz + z2 * s]; });
    edges.forEach(function (e) { L(P[e[0]], P[e[1]], cz, k); });
  }
  for (var i = 0; i < 13; i++) {
    var side = rnd() < .5 ? -1 : 1, x = side * (4 + rnd() * 9), y = (rnd() - .5) * 9, z = -rnd() * D, s = .5 + rnd() * 1.5;
    var isCube = rnd() < .55;
    solid(isCube ? CUBE : OCT, isCube ? CE : OE, x, y, z, s, rnd() * 3, rnd() * 3, .9);
    dots.push(x, y, z, z, 1);
  }
  /* ------------------------------------------------------------- buffers */
  function buf(arr) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return b; }
  var lineBuf = buf(lines), dotBuf = buf(dots), nL = lines.length / 5, nD = dots.length / 5;

  /* -------------------------------------------------------------- matrix */
  function persp(f, a, n, fr) { var t = 1 / Math.tan(f / 2), m = new Float32Array(16); m[0] = t / a; m[5] = t; m[10] = (fr + n) / (n - fr); m[11] = -1; m[14] = 2 * fr * n / (n - fr); return m; }
  function rot(m, ax, ay) {                                   // camera looks down -Z; small yaw/pitch from the pointer
    var cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), o = new Float32Array(16);
    var R = [cy, sx * sy, -cx * sy, 0, 0, cx, sx, 0, sy, -sx * cy, cx * cy, 0, 0, 0, 0, 1];
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) { var s = 0; for (var k = 0; k < 4; k++) s += m[k * 4 + r] * R[c * 4 + k]; o[c * 4 + r] = s; }
    return o;
  }

  /* ---------------------------------------------------------------- loop */
  var W = 0, H = 0, proj = null, mx = 0, my = 0, tx = 0, ty = 0;
  var zOff = 0, zTarget = 0, t0 = performance.now(), raf = 0, last = 0, heroBottom = 1e9, active = false, visibleHero = true;
  var hero = doc.getElementById('home-hero');
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, phone ? 1 : 1.25);
    var w = Math.max(1, Math.round(window.innerWidth * dpr)), h = Math.max(1, Math.round(window.innerHeight * dpr));
    if (w === W && h === H) return; W = w; H = h; canvas.width = W; canvas.height = H;
    proj = persp(W / H < 1 ? 1.45 : 0.95, W / H, 0.2, D + 2);
  }
  function measure() {
    var y = window.scrollY || window.pageYOffset || 0;
    zTarget = y * 0.0042;                                        // scroll glides the camera forward through the lattice
    heroBottom = hero ? hero.getBoundingClientRect().bottom : 0;
    var covered = heroBottom > window.innerHeight * 0.96;        // hero fills the screen: nothing of the background is visible
    if (covered !== !visibleHero) { visibleHero = !covered; }
    if (visibleHero && !reduce) start(); else stop();
  }
  function draw(now) {
    var t = (now - t0) / 1000;
    mx += (tx - mx) * 0.04; my += (ty - my) * 0.04;
    zOff += (zTarget - zOff) * 0.07;
    var z = zOff + (reduce ? 0 : t * 0.22);
    var view = rot(proj, my * 0.05 - 0.02, mx * 0.07);
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    // lines
    gl.useProgram(PL.p); gl.uniformMatrix4fv(PL.uVP, false, view); gl.uniform1f(PL.uZ, z); gl.uniform1f(PL.uD, D); gl.uniform2f(PL.uSway, t * 0.35, 0);
    gl.uniform3f(PL.uCol, 0.09, 0.70, 0.67); gl.uniform1f(PL.uA, 0.8);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
    gl.enableVertexAttribArray(PL.aPos); gl.vertexAttribPointer(PL.aPos, 4, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(PL.aK); gl.vertexAttribPointer(PL.aK, 1, gl.FLOAT, false, 20, 16);
    gl.drawArrays(gl.LINES, 0, nL);
    // node glows
    gl.useProgram(PP.p); gl.uniformMatrix4fv(PP.uVP, false, view); gl.uniform1f(PP.uZ, z); gl.uniform1f(PP.uD, D); gl.uniform2f(PP.uSway, t * 0.35, 0);
    gl.uniform3f(PP.uCol, 0.37, 0.82, 0.79); gl.uniform1f(PP.uA, 1.0);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotBuf);
    gl.vertexAttribPointer(PP.aPos, 4, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(PP.aPos);
    gl.vertexAttribPointer(PP.aK, 1, gl.FLOAT, false, 20, 16); gl.enableVertexAttribArray(PP.aK);
    gl.drawArrays(gl.POINTS, 0, nD);
    gl.disableVertexAttribArray(PL.aK);
  }
  function frame(now) {
    raf = 0; if (!active) return;
    if (now - last >= (phone ? 42 : 32)) { last = now; draw(now); }            // ~30 fps is plenty for a background and keeps scrolling smooth
    raf = requestAnimationFrame(frame);
  }
  function start() { if (!active && !doc.hidden) { active = true; if (!raf) raf = requestAnimationFrame(frame); } }
  function stop() { active = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } }

  /* --------------------------------------------------------------- boot */
  var mounted = false;
  function mount() {
    if (mounted) return; mounted = true;
    doc.body.insertBefore(canvas, doc.body.firstChild);
    root.classList.add('sa-bg3d-on');
    resize(); measure();
    if (reduce) { draw(performance.now()); }
  }
  window.addEventListener('resize', function () { resize(); measure(); if (reduce) draw(performance.now()); }, { passive: true });
  window.addEventListener('scroll', function () { measure(); if (reduce && !active) draw(performance.now()); }, { passive: true });
  window.addEventListener('pointermove', function (e) { tx = e.clientX / window.innerWidth * 2 - 1; ty = e.clientY / window.innerHeight * 2 - 1; }, { passive: true });
  doc.addEventListener('visibilitychange', function () { if (doc.hidden) stop(); else measure(); });
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); stop(); root.classList.remove('sa-bg3d-on'); }, false);
  if (doc.readyState === 'complete') mount(); else window.addEventListener('load', mount);
  if (reduce) { active = false; }
}());
