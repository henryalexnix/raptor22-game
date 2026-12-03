// =====================================================================
//  terrain.js - makes the ground: mountains, deserts, islands, canyons...
//  The world is 60 km x 60 km. 1 unit in the game = 1 meter.
// =====================================================================

G.BIOMES = {
  'Mountains': {
    water: 0x1f5873, sky: 1,
    height(n, x, z) {
      const r = n.ridged(x / 11000, z / 11000, 6);
      return 60 + Math.pow(r, 1.6) * 3200 + n.fbm(x / 2500, z / 2500, 4) * 160;
    },
    color(h, slope, v) {
      if (h < 4) return [0.76, 0.70, 0.52];
      if (h > 1900 - v * 300 && slope > 0.55) return [0.95, 0.96, 0.98];
      if (slope < 0.62) return [0.42, 0.40, 0.37];
      if (h > 1300) return [0.48, 0.47, 0.42];
      return v > 0.5 ? [0.20, 0.33, 0.13] : [0.30, 0.42, 0.18];
    },
    tree: 'pine', treeMax: 1500,
  },
  'Desert': {
    water: 0x2a6f86,
    height(n, x, z) {
      let h = 80 + n.fbm(x / 6000, z / 6000, 5) * 260;
      h += Math.abs(Math.sin((x * 0.8 + z * 0.3) / 260 + n.noise(x / 900, z / 900) * 3)) * 22;
      const m = n.fbm(x / 4000 + 50, z / 4000, 4);
      if (m > 0.18) h += G.smooth(0.18, 0.24, m) * 420;           // flat-topped mesas
      return h;
    },
    color(h, slope, v) {
      if (h < 4) return [0.80, 0.74, 0.55];
      if (slope < 0.7) return [0.62, 0.38, 0.24];
      if (h > 400) return [0.72, 0.48, 0.30];
      return v > 0.5 ? [0.86, 0.72, 0.50] : [0.80, 0.65, 0.44];
    },
    tree: 'cactus', treeMax: 700,
  },
  'Arctic': {
    water: 0x274a5e,
    height(n, x, z) {
      const r = n.ridged(x / 9000, z / 9000, 5);
      return 40 + Math.pow(r, 1.4) * 2000 + n.fbm(x / 2000, z / 2000, 4) * 120;
    },
    color(h, slope, v) {
      if (h < 4) return [0.80, 0.86, 0.92];
      if (slope < 0.55) return [0.40, 0.43, 0.48];
      return v > 0.5 ? [0.93, 0.95, 0.99] : [0.86, 0.90, 0.96];
    },
    tree: 'snowpine', treeMax: 500,
  },
  'Islands': {
    water: 0x1a8aa0,
    height(n, x, z) {
      return n.fbm(x / 8000, z / 8000, 6) * 1700 - 160 + n.ridged(x / 3000, z / 3000, 3) * 120;
    },
    color(h, slope, v) {
      if (h < 12) return [0.93, 0.86, 0.64];
      if (slope < 0.6) return [0.45, 0.42, 0.36];
      return v > 0.5 ? [0.15, 0.45, 0.14] : [0.24, 0.55, 0.18];
    },
    tree: 'palm', treeMax: 600,
  },
  'Forest Valley': {
    water: 0x2b5a6b,
    height(n, x, z) {
      return 70 + (n.fbm(x / 7000, z / 7000, 5) + 0.4) * 650 + n.fbm(x / 1800, z / 1800, 3) * 120;
    },
    color(h, slope, v) {
      if (h < 4) return [0.70, 0.66, 0.50];
      if (slope < 0.65) return [0.40, 0.38, 0.33];
      return v > 0.55 ? [0.16, 0.30, 0.11] : [0.26, 0.40, 0.15];
    },
    tree: 'broad', treeMax: 1200,
  },
  'Canyon': {
    water: 0x2d6070,
    height(n, x, z) {
      let h = 620 + n.fbm(x / 5000, z / 5000, 4) * 160;
      const c = Math.abs(n.noise(x / 6500, z / 6500) + n.noise(x / 2600, z / 2600) * 0.25);
      h = G.lerp(40 + n.fbm(x / 800, z / 800, 2) * 20, h, G.smooth(0.03, 0.13, c));
      return h;
    },
    color(h, slope, v) {
      if (h < 4) return [0.70, 0.60, 0.45];
      const band = Math.sin(h / 18) * 0.06;
      if (slope < 0.7) return [0.62 + band, 0.30 + band, 0.18];
      if (h < 120) return [0.55, 0.45, 0.30];
      return [0.72 + band, 0.44, 0.28];
    },
    tree: 'cactus', treeMax: 300,
  },
};

G.Terrain = {
  size: 60000,
  seg: 300,
  heights: null,

  build(cfg, pads) {
    const biome = G.BIOMES[cfg.map];
    this.biome = biome;
    this.pads = pads;
    this.seg = [140, 200, 300, 420][G.choice.graphics];
    const seg = this.seg, size = this.size, half = size / 2, cell = size / seg;
    this.cell = cell;
    const noise = new G.Noise(cfg.seedNum);
    this.noise = noise;
    const N = seg + 1;
    const H = new Float32Array(N * N);

    // pads need their height decided first (flat spots for runways)
    for (const p of pads) {
      if (p.h === undefined) p.h = G.clamp(this.raw(noise, p.x, p.z, false), 30, 500);
    }

    for (let i = 0; i < N; i++) {
      const z = -half + i * cell;
      for (let j = 0; j < N; j++) {
        const x = -half + j * cell;
        H[i * N + j] = this.raw(noise, x, z, true);
      }
    }
    this.heights = H;

    // ---- the mesh ----
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      const i = Math.floor(k / N), j = k % N;
      const h = H[k];
      pos.setY(k, h);
      // slope: how flat is it? (1 = totally flat)
      const hx = H[i * N + Math.min(j + 1, seg)] - H[i * N + Math.max(j - 1, 0)];
      const hz = H[Math.min(i + 1, seg) * N + j] - H[Math.max(i - 1, 0) * N + j];
      const slope = 1 / Math.sqrt(1 + (hx * hx + hz * hz) / (4 * cell * cell));
      const x = pos.getX(k), z = pos.getZ(k);
      const v = noise.noise(x / 700, z / 700) * 0.5 + 0.5;
      let col = biome.color(h, slope, v);
      if (this.padMask(x, z) > 0.5) col = cfg.start === 'Arctic Base' ? [0.9, 0.92, 0.95] : biome.color(h, 1, 0.3);
      const jit = 0.92 + noise.noise(x / 150, z / 150) * 0.16;
      colors[k * 3] = col[0] * jit; colors[k * 3 + 1] = col[1] * jit; colors[k * 3 + 2] = col[2] * jit;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    // detail texture so the ground isn't flat-looking up close
    const detail = G.canvasTex(256, 256, (ctx) => {
      const img = ctx.createImageData(256, 256);
      const dn = new G.Noise(7);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const n = dn.fbm(x / 32, y / 32, 4) * 0.5 + 0.5;
        const g = 175 + n * 80 + (Math.random() - 0.5) * 30;
        const i = (y * 256 + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = G.clamp(g, 0, 255); img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    }, [size / 120, size / 120]);

    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: detail });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = false;
    G.scene.add(this.mesh);

    // ---- ocean ----
    const wgeo = new THREE.PlaneGeometry(400000, 400000);
    wgeo.rotateX(-Math.PI / 2);
    const wmat = new THREE.MeshPhongMaterial({ color: biome.water, shininess: 90, specular: 0x667788, transparent: true, opacity: 0.93 });
    this.water = new THREE.Mesh(wgeo, wmat);
    this.water.position.y = 0;
    G.scene.add(this.water);

    this.addTrees(cfg, noise);
    this.addTowns(cfg, noise);
    this.makeMap();
  },

  // the height before smoothing for the mesh
  raw(noise, x, z, withPads) {
    let h = this.biome.height(noise, x, z);
    const d = Math.sqrt(x * x + z * z) / (this.size / 2);
    h = G.lerp(h, -150, G.smooth(0.62, 0.86, d));      // ocean around the edges
    if (withPads) {
      for (const p of this.pads) {
        const m = this.padMaskOne(p, x, z);
        if (m > 0) h = G.lerp(h, p.h, m);
      }
    }
    return h;
  },

  padMaskOne(p, x, z) {
    const dx = Math.max(0, Math.abs(x - p.x) - p.w);
    const dz = Math.max(0, Math.abs(z - p.z) - p.l);
    const d = Math.sqrt(dx * dx + dz * dz);
    return 1 - G.smooth(0, p.blend || 1200, d);
  },
  padMask(x, z) {
    let m = 0;
    for (const p of this.pads) m = Math.max(m, this.padMaskOne(p, x, z));
    return m;
  },

  // exact height of the ground mesh at any point (matches the triangles)
  height(x, z) {
    const half = this.size / 2, cell = this.cell, N = this.seg + 1;
    let fx = (x + half) / cell, fz = (z + half) / cell;
    if (fx < 0 || fz < 0 || fx >= this.seg || fz >= this.seg) return -150;
    const j = Math.floor(fx), i = Math.floor(fz);
    const u = fx - j, v = fz - i;
    const H = this.heights;
    const ha = H[i * N + j], hb = H[(i + 1) * N + j], hc = H[(i + 1) * N + j + 1], hd = H[i * N + j + 1];
    if (u + v <= 1) return ha + (hd - ha) * u + (hb - ha) * v;
    return hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
  },

  // ---------- trees (thousands of them, drawn in one go = fast) ----------
  addTrees(cfg, noise) {
    const count = [700, 2500, 7000, 14000][G.choice.graphics];
    const type = this.biome.tree;
    let fol, trunk = null, folColor, trunkColor = 0x4a3520;
    if (type === 'pine' || type === 'snowpine') {
      fol = new THREE.ConeGeometry(4, 16, 6); fol.translate(0, 11, 0);
      folColor = type === 'pine' ? 0x1f3d1a : 0xc8d8d0;
      trunk = new THREE.CylinderGeometry(0.6, 0.8, 4, 5); trunk.translate(0, 2, 0);
    } else if (type === 'broad') {
      fol = new THREE.IcosahedronGeometry(6, 0); fol.translate(0, 10, 0); folColor = 0x2e5020;
      trunk = new THREE.CylinderGeometry(0.7, 1, 6, 5); trunk.translate(0, 3, 0);
    } else if (type === 'palm') {
      fol = new THREE.ConeGeometry(6, 3, 7); fol.translate(0, 13, 0); folColor = 0x2f7a22;
      trunk = new THREE.CylinderGeometry(0.4, 0.6, 13, 5); trunk.translate(0, 6.5, 0); trunkColor = 0x8a6a40;
    } else {   // cactus / scrub
      fol = new THREE.CylinderGeometry(0.8, 1, 7, 6); fol.translate(0, 3.5, 0); folColor = 0x4d6b30;
    }
    const fm = new THREE.InstancedMesh(fol, new THREE.MeshLambertMaterial({ color: folColor }), count);
    const tm = trunk ? new THREE.InstancedMesh(trunk, new THREE.MeshLambertMaterial({ color: trunkColor }), count) : null;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let placed = 0, tries = 0;
    const rng = G.makeRNG(cfg.seedNum + 3);
    const half = this.size / 2 * 0.8;
    // trees cluster together in forests: pick a forest center, then scatter
    while (placed < count && tries < count * 8) {
      tries++;
      const cx = (rng() * 2 - 1) * half, cz = (rng() * 2 - 1) * half;
      if (noise.noise(cx / 4000 + 9, cz / 4000) < -0.05) continue;
      for (let k = 0; k < 25 && placed < count; k++) {
        const x = cx + (rng() - 0.5) * 1500, z = cz + (rng() - 0.5) * 1500;
        const h = this.height(x, z);
        if (h < 6 || h > this.biome.treeMax) continue;
        if (this.padMask(x, z) > 0.02) continue;
        const sl = Math.abs(this.height(x + 40, z) - h) + Math.abs(this.height(x, z + 40) - h);
        if (sl > 30) continue;
        const sc = 0.7 + rng() * 0.8;
        p.set(x, h - 0.5, z); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6); s.set(sc, sc * (0.8 + rng() * 0.5), sc);
        m.compose(p, q, s);
        fm.setMatrixAt(placed, m); if (tm) tm.setMatrixAt(placed, m);
        placed++;
      }
    }
    fm.count = placed; if (tm) tm.count = placed;
    G.scene.add(fm); if (tm) G.scene.add(tm);
  },

  // ---------- little towns ----------
  addTowns(cfg, noise) {
    const rng = G.makeRNG(cfg.seedNum + 11);
    const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
    const n = [120, 300, 700, 1200][G.choice.graphics];
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), n);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    let placed = 0;
    const palette = cfg.map === 'Desert' || cfg.map === 'Canyon' ? [0xd8c4a0, 0xc9b48c, 0xe8dcc0] : [0xd0ccc4, 0xa04a3a, 0x8a8f96, 0xe0d8c8];
    for (let t = 0; t < 30 && placed < n; t++) {
      const cx = (rng() * 2 - 1) * 20000, cz = (rng() * 2 - 1) * 20000;
      const h0 = this.height(cx, cz);
      if (h0 < 8 || h0 > 900 || this.padMask(cx, cz) > 0) continue;
      const houses = 15 + Math.floor(rng() * 40);
      for (let k = 0; k < houses && placed < n; k++) {
        const x = cx + (rng() - 0.5) * 900, z = cz + (rng() - 0.5) * 900;
        const h = this.height(x, z);
        if (Math.abs(h - h0) > 60 || h < 5) continue;
        const w = 8 + rng() * 14, ht = 5 + rng() * (k < 3 ? 30 : 8), d = 8 + rng() * 14;
        m.makeRotationY(Math.round(rng() * 4) * Math.PI / 2);
        m.scale(new THREE.Vector3(w, ht, d));
        m.setPosition(x, h - 1, z);
        mesh.setMatrixAt(placed, m);
        mesh.setColorAt(placed, c.setHex(palette[Math.floor(rng() * palette.length)]));
        placed++;
      }
    }
    mesh.count = placed;
    G.scene.add(mesh);
  },

  // small picture of the whole map for the TSD screen
  makeMap() {
    const S = 256;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const wx = (x / S - 0.5) * this.size, wz = (y / S - 0.5) * this.size;
      const h = this.height(wx, wz);
      const i = (y * S + x) * 4;
      if (h <= 0) { img.data[i] = 10; img.data[i + 1] = 40; img.data[i + 2] = 80; }
      else {
        const b = G.clamp(h / 2500, 0, 1);
        img.data[i] = 30 + b * 140; img.data[i + 1] = 70 + b * 110; img.data[i + 2] = 30 + b * 120;
      }
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    this.mapCanvas = c;
  },
};

// ground height including the carrier deck and water
G.groundHeight = function (x, z) {
  let h = Math.max(G.Terrain.height(x, z), 0);
  if (G.carrier) {
    const d = G.carrier.deckHeightAt(x, z);
    if (d !== null) h = Math.max(h, d);
  }
  return h;
};

// How bumpy is the ground around a spot? (difference between highest and lowest point
// nearby, in meters). Flat ground or water = about 0, mountains = hundreds.
G.terrainRoughness = function (x, z) {
  let lo = 1e9, hi = -1e9;
  for (const [dx, dz] of [[0, 0], [500, 0], [-500, 0], [0, 500], [0, -500], [350, 350], [-350, -350], [350, -350], [-350, 350]]) {
    const h = G.groundHeight(x + dx, z + dz);
    if (h < lo) lo = h; if (h > hi) hi = h;
  }
  return hi - lo;
};

// Is a hill/mountain blocking the straight line between two points?
G.terrainBlocks = function (a, b) {
  for (let i = 1; i < 12; i++) {
    const t = i / 12;
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
    if (G.groundHeight(x, z) > y + 3) return true;
  }
  return false;
};
