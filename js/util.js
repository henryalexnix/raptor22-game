// =====================================================================
//  util.js - little helper tools used everywhere in the game
// =====================================================================
window.G = window.G || {};

G.V3 = THREE.Vector3;
G.Q = THREE.Quaternion;

G.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
G.lerp = (a, b, t) => a + (b - a) * t;
G.rand = (a, b) => a + Math.random() * (b - a);
G.randInt = (a, b) => Math.floor(G.rand(a, b + 1));
G.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
G.smooth = (e0, e1, x) => { const t = G.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
G.DEG = Math.PI / 180;
G.KTS = 1.94384;     // meters/second -> knots
G.FT = 3.28084;      // meters -> feet

// A random number maker that gives the SAME numbers for the same seed
// (so a "world layout" can be repeated)
G.makeRNG = function (seed) {
  let s = seed >>> 0 || 1;
  return function () {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
};

// ---------- Perlin noise (makes natural-looking bumpy terrain) ----------
G.Noise = function (seed) {
  const rng = G.makeRNG(seed);
  const p = new Uint8Array(512);
  const perm = [];
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const grad = (h, x, y) => {
    switch (h & 7) {
      case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y;
      case 4: return x; case 5: return -x; case 6: return y; default: return -y;
    }
  };
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  this.noise = function (x, y) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    x -= Math.floor(x); y -= Math.floor(y);
    const u = fade(x), v = fade(y);
    const a = p[X] + Y, b = p[X + 1] + Y;
    return G.lerp(
      G.lerp(grad(p[a], x, y), grad(p[b], x - 1, y), u),
      G.lerp(grad(p[a + 1], x, y - 1), grad(p[b + 1], x - 1, y - 1), u), v) * 0.7;
  };
  // fractal noise: lots of noise layers added together
  this.fbm = function (x, y, oct = 5, lac = 2, gain = 0.5) {
    let sum = 0, amp = 1, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) { sum += this.noise(x * f, y * f) * amp; norm += amp; amp *= gain; f *= lac; }
    return sum / norm;
  };
  // ridged noise: sharp mountain ridges
  this.ridged = function (x, y, oct = 5) {
    let sum = 0, amp = 0.5, f = 1, prev = 1;
    for (let i = 0; i < oct; i++) {
      let n = 1 - Math.abs(this.noise(x * f, y * f) * 1.4);
      n = n * n;
      sum += n * amp * prev; prev = n; amp *= 0.5; f *= 2.1;
    }
    return sum;
  };
};

// ---------- Canvas texture helper ----------
G.canvasTex = function (w, h, drawFn, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  drawFn(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 4;
  return t;
};

// soft round blob texture (clouds, smoke, glows)
G.softTex = (function () {
  let cache = {};
  return function (color = '255,255,255', hard = 0) {
    const key = color + hard;
    if (cache[key]) return cache[key];
    cache[key] = G.canvasTex(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, `rgba(${color},1)`);
      g.addColorStop(0.3 + hard * 0.5, `rgba(${color},${0.6 + hard * 0.3})`);
      g.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    });
    return cache[key];
  };
})();

// heading in degrees (0 = north = -Z, 90 = east = +X)
G.headingOf = function (v) {
  let h = Math.atan2(v.x, -v.z) / G.DEG;
  return (h + 360) % 360;
};

// Saving settings & records. Some places (like a web page inside claude.ai) may block
// saving, so this never crashes the game - it just forgets when it can't save.
G.store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
};

// formats
G.fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// show a big message in the middle of the screen
G.bigMessage = function (text, seconds = 3, color = '#f0b040') {
  const el = document.getElementById('bigMessage');
  el.textContent = text; el.style.color = color;
  clearTimeout(G._bigMsgT);
  G._bigMsgT = setTimeout(() => (el.textContent = ''), seconds * 1000);
};

// kill feed in top right
G.feed = function (text, color = '#fff') {
  const box = document.getElementById('killFeed');
  const d = document.createElement('div');
  d.textContent = text; d.style.color = color;
  box.appendChild(d);
  setTimeout(() => d.remove(), 6000);
  while (box.children.length > 6) box.firstChild.remove();
};

// radio message subtitle (+ optional spoken voice)
G.radio = function (who, text, seconds = 4) {
  const el = document.getElementById('subtitle');
  el.innerHTML = `<span style="color:#f0b040">${who}:</span> ${text}`;
  clearTimeout(G._subT);
  G._subT = setTimeout(() => (el.innerHTML = ''), seconds * 1000);
  if (G.Audio) G.Audio.speak(text, who === 'BETTY' ? 'betty' : 'radio');
};
