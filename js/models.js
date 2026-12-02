// =====================================================================
//  models.js - builds every 3D model out of simple shapes
//  (F-22 with working bay doors, enemy jets, bombers, missiles, bombs,
//   SAM sites, tanks, ships, buildings, deck crew...)
//  Directions: -Z is FORWARD, +Y is UP, +X is RIGHT.  1 unit = 1 meter.
// =====================================================================

G.Models = {
  _mats: {},
  mat(color, o = {}) {
    const key = color + JSON.stringify(o);
    if (!this._mats[key]) {
      const opts = Object.assign({ color, roughness: 0.65, metalness: 0.1, flatShading: false }, o);
      if (opts.metalness > 0.2 && opts.metalness < 0.5) opts.metalness = 0.12;   // no reflections to show, so keep paint bright
      this._mats[key] = new THREE.MeshStandardMaterial(opts);
    }
    return this._mats[key];
  },
  glow(color, opacity = 1) {
    return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  },

  // A flat shape seen from ABOVE (x = right, y = forward) turned into a slab
  top(pts, depth, bevel = 0) {
    const s = new THREE.Shape();
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    const g = new THREE.ExtrudeGeometry(s, {
      depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 4,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -depth / 2, 0);
    return g;
  },
  // A flat shape seen from the SIDE (a = forward, b = up) turned into a thin fin
  side(pts, thick) {
    const s = new THREE.Shape();
    pts.forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b)));
    const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    g.translate(-thick / 2, 0, 0);
    return g;
  },
  mirror(pts) { return pts.map(([x, y]) => [-x, y]); },
  cyl(r1, r2, len, seg = 10) {          // cylinder pointing forward (-Z)
    const g = new THREE.CylinderGeometry(r1, r2, len, seg);
    g.rotateX(-Math.PI / 2);
    return g;
  },
  cone(r, len, seg = 10) {              // cone pointing forward (-Z), base at z=0
    const g = new THREE.ConeGeometry(r, len, seg);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -len / 2);
    return g;
  },
  add(group, geo, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  },

  // ==================================================================
  //   F-22 RAPTOR
  // ==================================================================
  f22(stores) {
    const g = new THREE.Group();
    const P = {};                      // moving parts
    const body = this.mat(0x7f8892, { roughness: 0.55, metalness: 0.35 });
    const body2 = this.mat(0x6c747e, { roughness: 0.6, metalness: 0.3 });
    const dark = this.mat(0x26292e, { roughness: 0.8 });
    const bayMat = this.mat(0x3a3f45, { roughness: 0.9, side: THREE.DoubleSide });

    // fuselage
    const fus = [[0.7, 7], [1.0, 5], [1.5, 3.2], [2.2, 1.2], [2.3, -3], [2.0, -6.5], [1.7, -9.2], [-1.7, -9.2], [-2.0, -6.5], [-2.3, -3], [-2.2, 1.2], [-1.5, 3.2], [-1.0, 5], [-0.7, 7]];
    this.add(g, this.top(fus, 1.2, 0.3), body);
    // spine
    this.add(g, this.top([[0.5, 4], [1.0, 1], [1.0, -6], [0.6, -8.6], [-0.6, -8.6], [-1.0, -6], [-1.0, 1], [-0.5, 4]], 0.5, 0.2), body2, 0, 0.8, 0);
    // nose
    const nose = this.add(g, this.cone(0.75, 2.7, 12), body, 0, 0, -7);
    nose.scale.y = 0.85;
    // canopy (gold tint)
    const can = this.add(g, new THREE.SphereGeometry(1, 20, 12), this.mat(0xb8913a, { metalness: 0.9, roughness: 0.08, transparent: true, opacity: 0.75 }), 0, 0.92, -4.5);
    can.scale.set(0.62, 0.58, 2.4);
    P.canopy = can;
    // intakes
    for (const m of [1, -1]) {
      const intake = this.add(g, new THREE.BoxGeometry(0.85, 1.3, 2.6), body, 2.05 * m, -0.1, -1.6);
      intake.rotation.z = -0.15 * m;
      this.add(g, new THREE.BoxGeometry(0.7, 1.1, 0.05), dark, 2.05 * m, -0.1, -2.92);
    }
    // wings
    const wingR = [[1.8, 3.0], [6.8, -2.6], [6.8, -3.9], [1.8, -6.0]];
    this.add(g, this.top(wingR, 0.2, 0.04), body, 0, -0.15, 0);
    this.add(g, this.top(this.mirror(wingR), 0.2, 0.04), body, 0, -0.15, 0);
    // ailerons (they move!)
    for (const m of [1, -1]) {
      const piv = new THREE.Object3D();
      piv.rotation.order = 'YXZ';
      piv.position.set(5.5 * m, -0.15, 3.75);
      piv.rotation.y = 0.398 * m;
      const a = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.22, 0.7), body2);
      a.position.z = 0.35;
      piv.add(a); g.add(piv);
      P[m > 0 ? 'ailR' : 'ailL'] = piv;
    }
    // stabilators (all-moving tail)
    for (const m of [1, -1]) {
      const piv = new THREE.Object3D();
      piv.position.set(0, -0.1, 7.6);
      const pts = [[1.4, 1.8], [4.4, -0.7], [4.4, -1.7], [1.4, -2.0]];
      piv.add(new THREE.Mesh(this.top(m > 0 ? pts : this.mirror(pts), 0.16, 0.03), body));
      g.add(piv);
      P[m > 0 ? 'stabR' : 'stabL'] = piv;
    }
    // twin canted tails with rudders
    for (const m of [1, -1]) {
      const tail = new THREE.Group();
      tail.position.set(1.45 * m, 0.75, 0);
      tail.rotation.z = -0.47 * m;
      tail.add(new THREE.Mesh(this.side([[-4.6, 0], [-7.0, 3.3], [-7.9, 3.3], [-8.3, 0]], 0.14), body));
      const rp = new THREE.Object3D(); rp.position.set(0, 1.3, 8.3);
      const rud = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.0, 0.85), body2); rud.position.z = 0.42;
      rp.add(rud); tail.add(rp);
      g.add(tail);
      P[m > 0 ? 'rudR' : 'rudL'] = rp;
    }
    // engine nozzles + afterburner flames
    P.ab = [];
    for (const m of [1, -1]) {
      this.add(g, new THREE.BoxGeometry(1.05, 0.8, 1.3), dark, 0.75 * m, 0, 9.5);
      const glowDisc = this.add(g, new THREE.PlaneGeometry(0.8, 0.55), this.glow(0xff6a20, 0.6), 0.75 * m, 0, 10.16);
      const fl = new THREE.Group(); fl.position.set(0.75 * m, 0, 10.2);
      const outer = new THREE.Mesh(this.cone(0.42, 5, 12), this.glow(0xff7a2a, 0.55));
      outer.rotation.y = Math.PI;
      const inner = new THREE.Mesh(this.cone(0.25, 3, 10), this.glow(0x9fd0ff, 0.8));
      inner.rotation.y = Math.PI;
      fl.add(outer, inner);
      fl.visible = false;                 // afterburner OFF unless the jet turns it on
      glowDisc.material.opacity = 0.15;
      g.add(fl);
      P.ab.push({ fl, glowDisc, outer, inner });
    }

    // ---- main weapons bay ----
    const cavity = this.add(g, new THREE.BoxGeometry(1.95, 0.06, 4.7), bayMat, 0, -0.92, -0.6);
    P.mainCavity = cavity;
    P.bayDoors = [];
    for (const m of [-1, 1]) {
      const piv = new THREE.Object3D(); piv.position.set(1.0 * m, -0.97, -0.6);
      const d = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 4.7), body2); d.position.x = -0.5 * m;
      piv.add(d); g.add(piv);
      piv.userData.sign = m;
      P.bayDoors.push(piv);
    }
    // side bays (Sidewinders)
    P.sideDoors = [];
    P.trapeze = [];
    for (const m of [-1, 1]) {
      const piv = new THREE.Object3D(); piv.position.set(2.45 * m, -0.78, -1.2);
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.04, 2.6), body2); d.position.x = -0.4 * m;
      piv.add(d); g.add(piv);
      piv.userData.sign = m;
      P.sideDoors.push(piv);
      const tr = new THREE.Group(); tr.position.set(2.0 * m, -0.9, -1.2); tr.userData.sign = m;
      g.add(tr);
      P.trapeze.push(tr);
    }
    // gun door (right wing root)
    P.gunDoor = new THREE.Object3D(); P.gunDoor.position.set(1.95, 0.55, -0.8);
    const gd = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 1.0), body2); gd.position.x = -0.25;
    P.gunDoor.add(gd); g.add(P.gunDoor);

    // ---- landing gear ----
    const strutMat = this.mat(0xd0d0d0, { metalness: 0.7, roughness: 0.3 });
    const tire = this.mat(0x151515, { roughness: 1 });
    const wheel = (r, w) => { const geo = new THREE.CylinderGeometry(r, r, w, 14); geo.rotateZ(Math.PI / 2); return geo; };
    P.gear = [];
    const ng = new THREE.Group(); ng.position.set(0, -0.9, -5.6);
    this.add(ng, new THREE.CylinderGeometry(0.08, 0.08, 1.2), strutMat, 0, -0.6, 0);
    this.add(ng, wheel(0.3, 0.25), tire, 0, -1.2, 0);
    ng.userData.axis = 'x'; ng.userData.up = Math.PI / 2;
    g.add(ng); P.gear.push(ng);
    for (const m of [-1, 1]) {
      const mg = new THREE.Group(); mg.position.set(1.6 * m, -0.9, 0.6);
      this.add(mg, new THREE.CylinderGeometry(0.1, 0.1, 1.15), strutMat, 0, -0.57, 0);
      this.add(mg, wheel(0.38, 0.32), tire, 0.1 * m, -1.12, 0);
      mg.userData.axis = 'z'; mg.userData.up = -Math.PI / 2 * m;
      g.add(mg); P.gear.push(mg);
    }
    // tail hook
    P.hook = new THREE.Object3D(); P.hook.position.set(0, -0.8, 6.8);
    const hk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 2.2), strutMat); hk.position.z = 1.1;
    P.hook.add(hk); g.add(P.hook);

    // ---- lights ----
    P.lights = [];
    const lr = this.add(g, new THREE.SphereGeometry(0.12, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 }), -6.85, -0.15, -3.2);
    const lgn = this.add(g, new THREE.SphereGeometry(0.12, 6, 6), new THREE.MeshBasicMaterial({ color: 0x20ff40 }), 6.85, -0.15, -3.2);
    const strobe = this.add(g, new THREE.SphereGeometry(0.15, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 1.1, 1.0);
    P.lights.push(lr, lgn); P.strobe = strobe;

    // ---- weapons hanging in the bays / on pylons ----
    P.weapons = this.loadWeapons(g, stores || {});

    // wingtip vapor trail anchors
    P.tipL = new THREE.Object3D(); P.tipL.position.set(-6.8, -0.15, -3.2); g.add(P.tipL);
    P.tipR = new THREE.Object3D(); P.tipR.position.set(6.8, -0.15, -3.2); g.add(P.tipR);

    g.userData.parts = P;
    return g;
  },

  // puts missile/bomb models in the bays based on the loadout
  loadWeapons(g, stores) {
    const list = [];
    const left = Object.assign({}, stores);
    const take = (k, n) => { const t = Math.min(n, left[k] || 0); left[k] = (left[k] || 0) - t; return t; };
    // main bay
    const main = [];
    for (let i = take('gbu32', 2); i > 0; i--) main.push('gbu32');
    for (let i = take('agm88', 2); i > 0; i--) main.push('agm88');
    for (let i = take('gbu39', Math.max(0, 8 - main.length * 4)); i > 0; i--) main.push('gbu39');
    const big = main.filter(k => k === 'gbu32' || k === 'agm88').length;
    const slots120 = big ? 2 : (main.length ? Math.max(0, 6 - Math.ceil(main.length / 2)) : 6);
    for (let i = take('aim120', slots120); i > 0; i--) main.push('aim120');
    main.forEach((k, i) => {
      const n = main.length;
      const x = -0.8 + 1.6 * (i + 0.5) / n;
      const m = this.weapon(k);
      m.position.set(x, i % 2 ? -1.12 : -1.28, -0.6);
      m.visible = false;
      g.add(m);
      list.push({ type: k, mesh: m, bay: 'main' });
    });
    // side bays: 1 Sidewinder each
    const sides = take('aim9', 2);
    for (let i = 0; i < sides; i++) {
      const m = this.weapon('aim9');
      m.position.set(i === 0 ? -2.05 : 2.05, -1.0, -1.2);
      m.visible = false;
      g.add(m);
      list.push({ type: 'aim9', mesh: m, bay: 'side', side: i === 0 ? 0 : 1 });
    }
    // external pylons for anything left over
    const pyl = [[-3.4, 0.2], [3.4, 0.2], [-4.9, 0.9], [4.9, 0.9], [-2.7, -0.3], [2.7, -0.3]];
    let pi = 0;
    const pylMat = this.mat(0x6c747e);
    for (const k of ['agm84', 'aim120', 'gbu32', 'agm88', 'aim9', 'gbu39']) {
      while (left[k] > 0 && pi < pyl.length) {
        const [x, z] = pyl[pi++];
        this.add(g, new THREE.BoxGeometry(0.15, 0.35, 2.2), pylMat, x, -0.4, z);
        const m = this.weapon(k);
        m.position.set(x, k === 'gbu32' || k === 'agm84' ? -0.85 : -0.75, z);
        g.add(m);
        list.push({ type: k, mesh: m, bay: 'ext' });
        left[k]--;
      }
    }
    return list;
  },

  // ---------- missiles & bombs ----------
  weapon(type) {
    const g = new THREE.Group();
    const white = this.mat(0xeeeeee, { roughness: 0.4 });
    const grey = this.mat(0xb8b8b8, { roughness: 0.5 });
    const olive = this.mat(0x6f7a4a, { roughness: 0.7 });
    const fins = (r, size, z, count = 4, mat = grey) => {
      for (let i = 0; i < count; i++) {
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.02, size, size * 1.1), mat);
        const a = (i / count) * Math.PI * 2 + Math.PI / 4;
        f.position.set(Math.cos(a) * (r + size / 2), Math.sin(a) * (r + size / 2), z);
        f.rotation.z = a - Math.PI / 2;
        g.add(f);
      }
    };
    const missile = (len, r, mat, tailFin, midFin, noseCol) => {
      this.add(g, this.cyl(r, r, len - r * 3), mat);
      this.add(g, this.cone(r, r * 3, 10), this.mat(noseCol || 0xdddddd), 0, 0, -(len - r * 3) / 2);
      fins(r, tailFin, (len - r * 3) / 2 - tailFin * 0.5);
      if (midFin) fins(r, midFin, -len * 0.1);
    };
    switch (type) {
      case 'aim9': missile(3.0, 0.064, white, 0.18, 0.06, 0x555555); break;
      case 'aim120': missile(3.65, 0.09, white, 0.17, 0.12); break;
      case 'agm88': missile(4.2, 0.127, white, 0.2, 0.28); break;
      case 'agm84': missile(3.85, 0.17, grey, 0.28, 0.32, 0x333333); break;
      case 'gbu32': {
        this.add(g, this.cyl(0.23, 0.2, 2.9), olive);
        this.add(g, this.cone(0.23, 0.8, 12), olive, 0, 0, -1.45);
        this.add(g, this.cyl(0.2, 0.12, 0.8), grey, 0, 0, 1.8);
        fins(0.12, 0.35, 2.0, 4, grey);
        break;
      }
      case 'gbu39': {
        this.add(g, this.cyl(0.095, 0.095, 1.6), grey);
        this.add(g, this.cone(0.095, 0.3, 8), grey, 0, 0, -0.8);
        fins(0.09, 0.14, 0.75);
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 1.2), grey); wing.position.y = 0.12;
        g.add(wing); g.userData.wing = wing;
        break;
      }
      case 'sam': missile(5.5, 0.25, this.mat(0xc0c8b0), 0.4, 0.3); break;
      case 'r73': missile(2.9, 0.085, this.mat(0xb8c0c8), 0.2, 0.1); break;
      case 'r77': missile(3.6, 0.1, this.mat(0xd0d4d8), 0.2, 0.12); break;
      case 'bomb': {
        this.add(g, this.cyl(0.25, 0.2, 2.2), this.mat(0x4a4a3a));
        this.add(g, this.cone(0.25, 0.6, 10), this.mat(0x4a4a3a), 0, 0, -1.1);
        fins(0.12, 0.3, 1.2, 4, this.mat(0x3a3a2a));
        break;
      }
    }
    g.userData.wtype = type;
    return g;
  },

  // ==================================================================
  //   ENEMY / OTHER FIGHTERS
  // ==================================================================
  FIGHTERS: {
    'MiG-21 Fishbed': { len: 14.5, color: 0xa4abb0, tails: 1, wing: [[0.8, 1.5], [3.6, -3.6], [3.6, -4.2], [0.8, -4.3]], fus: 0.75, stab: 2.3 },
    'MiG-29 Fulcrum': { len: 17.3, color: 0x8195a8, tails: 2, wing: [[1.4, 3.5], [5.6, -2.2], [5.6, -3.3], [1.4, -4.6]], fus: 1.1, stab: 3.3 },
    'Su-27 Flanker':  { len: 21.9, color: 0x9bbad3, color2: 0x6f8fab, tails: 2, wing: [[1.6, 4.5], [7.2, -3.0], [7.2, -4.2], [1.6, -5.4]], fus: 1.2, stab: 4.0 },
    'Su-57 Felon':    { len: 20.1, color: 0x55625a, color2: 0x3e4a44, tails: 2, wing: [[1.8, 3.6], [6.9, -2.9], [6.9, -4.1], [1.8, -5.6]], fus: 1.4, stab: 3.8, stealth: true },
    'J-20 Dragon':    { len: 20.4, color: 0x2e3238, tails: 2, wing: [[1.5, 1.5], [6.2, -4.5], [6.2, -5.3], [1.5, -5.6]], fus: 1.2, stab: 0, canard: true, stealth: true },
    'Attack Drones':  { len: 8, color: 0xd8dcdc, tails: 2, wing: [[0.5, 0.5], [4.0, -1.5], [4.0, -2.2], [0.5, -2.5]], fus: 0.6, stab: 0, drone: true },
    'F-22 Raptor':    { f22: true },
  },

  fighter(name, team) {
    const spec = this.FIGHTERS[name] || this.FIGHTERS['MiG-29 Fulcrum'];
    if (spec.f22) return this.f22({ aim120: 6, aim9: 2 });
    const g = new THREE.Group();
    const P = {};
    const s = spec.len / 19;
    const body = this.mat(spec.color, { roughness: 0.6, metalness: 0.3 });
    const body2 = this.mat(spec.color2 || spec.color, { roughness: 0.65 });
    const dark = this.mat(0x222222);
    const w = spec.fus;
    const fus = [[0.4 * w, 8], [0.9 * w, 5], [1.3 * w, 2], [1.4 * w, -4], [1.1 * w, -8.5], [-1.1 * w, -8.5], [-1.4 * w, -4], [-1.3 * w, 2], [-0.9 * w, 5], [-0.4 * w, 8]];
    const f = this.add(g, this.top(fus, 1.1 * w, 0.3 * w), body); f.scale.setScalar(s);
    const nose = this.add(g, this.cone(0.45 * w, 2, 10), body, 0, 0, -8 * s); nose.scale.setScalar(s);
    if (!spec.drone) {
      const can = this.add(g, new THREE.SphereGeometry(1, 14, 10), this.mat(0x223344, { metalness: 0.8, roughness: 0.1 }), 0, 0.75 * w * s, -4.8 * s);
      can.scale.set(0.5 * s, 0.5 * s, 1.8 * s);
    }
    for (const m of [1, -1]) {
      const wp = spec.wing.map(([x, y]) => [x * m, y]);
      const wm = this.add(g, this.top(wp, 0.2, 0.04), body2, 0, -0.1 * s, 0); wm.scale.setScalar(s);
      if (spec.stab) {
        const sp = [[0.9, -6.5], [spec.stab, -8.4], [spec.stab, -9.2], [0.9, -9.4]].map(([x, y]) => [x * m, y]);
        const sm = this.add(g, this.top(sp, 0.15, 0.02), body, 0, 0, 0); sm.scale.setScalar(s);
      }
      if (spec.canard) {
        const cp = [[1.0, 4.5], [3.0, 2.8], [3.0, 2.2], [1.0, 2.0]].map(([x, y]) => [x * m, y]);
        const cm = this.add(g, this.top(cp, 0.12, 0.02), body, 0, 0.3 * s, 0); cm.scale.setScalar(s);
      }
    }
    const tailPts = [[-4.8, 0], [-7.6, 3.4], [-8.6, 3.4], [-9.0, 0]];
    const tails = spec.tails === 1 ? [0] : [1, -1];
    for (const m of tails) {
      const t = new THREE.Group();
      t.position.set(m * 1.1 * w * s, 0.5 * w * s, 0);
      t.rotation.z = m * (spec.stealth || spec.drone ? -0.45 : -0.1);
      const tm = new THREE.Mesh(this.side(tailPts, 0.14), body); tm.scale.setScalar(s);
      t.add(tm);
      // red markings on the tails
      if (team === 'red') { const r = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 1.0), this.mat(0xc02020)); r.position.set(0, 2.4 * s, 7.8 * s); t.add(r); }
      else { const r = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 1.0), this.mat(0x2040c0)); r.position.set(0, 2.4 * s, 7.8 * s); t.add(r); }
      g.add(t);
    }
    // engines + flames
    P.ab = [];
    const eng = spec.tails === 1 || spec.drone ? [0] : [0.7, -0.7];
    for (const x of eng) {
      this.add(g, this.cyl(0.5 * w * s, 0.45 * w * s, 1.2 * s), dark, x * w * s, 0, 8.7 * s);
      const fl = new THREE.Group(); fl.position.set(x * w * s, 0, 9.3 * s);
      const outer = new THREE.Mesh(this.cone(0.4 * w * s, 4 * s, 10), this.glow(0xff7a2a, 0.5)); outer.rotation.y = Math.PI;
      fl.add(outer); fl.visible = false; g.add(fl);
      P.ab.push({ fl, outer });
    }
    if (spec.drone) {
      this.add(g, new THREE.BoxGeometry(0.6, 0.4, 1.4), this.mat(0x111111), 0, 0.5 * s, -2 * s);
    }
    // wing tip lights
    P.lights = [];
    g.userData.parts = P;
    g.userData.length = spec.len;
    return g;
  },

  // ==================================================================
  //   BOMBERS
  // ==================================================================
  bomber(kind, team) {
    const g = new THREE.Group();
    const P = { ab: [], props: [] };
    const blue = team === 'blue';
    if (kind.startsWith('Stealth')) {
      // flying wing (B-2 / H-20)
      const col = blue ? 0x3e4248 : 0x4a524a;
      const pts = [[0, 10], [26, -6], [24, -9], [17, -5], [12, -9], [6, -5], [0, -9], [-6, -5], [-12, -9], [-17, -5], [-24, -9], [-26, -6]];
      this.add(g, this.top(pts, 1.0, 0.6), this.mat(col, { roughness: 0.7 }));
      this.add(g, this.top([[0, 9], [3, 3], [2.5, -4], [-2.5, -4], [-3, 3]], 1.5, 0.6), this.mat(col), 0, 0.9, 0);
      g.userData.length = 21; g.userData.radius = 25;
    } else if (kind.startsWith('Supersonic')) {
      // B-1 / Tu-160
      const col = blue ? 0x50565c : 0xe8e8e8;
      const m = this.mat(col, { roughness: 0.5, metalness: 0.3 });
      this.add(g, this.cyl(1.6, 1.4, 40, 12), m);
      this.add(g, this.cone(1.6, 7, 12), m, 0, 0, -20);
      for (const s of [1, -1]) {
        this.add(g, this.top([[2, 6], [20 * s > 0 ? 20 : 20, -8], [20, -10], [2, -2]].map(([x, y]) => [x * s, y]), 0.4, 0.1), m);
        for (const x of [2.5, 4.5]) {
          this.add(g, this.cyl(0.7, 0.7, 5), this.mat(0x333333), x * s, -1.6, 8);
          const fl = new THREE.Group(); fl.position.set(x * s, -1.6, 10.6);
          const o = new THREE.Mesh(this.cone(0.6, 4, 8), this.glow(0xff8a3a, 0.5)); o.rotation.y = Math.PI; fl.add(o); fl.visible = false; g.add(fl);
          P.ab.push({ fl, outer: o });
        }
      }
      this.add(g, this.side([[12, 0], [17, 8], [21, 8], [22, 0]].map(([a, b]) => [-a, b]), 0.4), m, 0, 1, 0);
      g.userData.length = 45; g.userData.radius = 22;
    } else {
      // B-52 / Tu-95 (big straight-ish wings, lots of engines)
      const col = blue ? 0x6d7378 : 0xb8bec4;
      const m = this.mat(col, { roughness: 0.55, metalness: 0.4 });
      this.add(g, this.cyl(2.0, 1.6, 44, 12), m);
      this.add(g, this.cone(2.0, 5, 12), m, 0, 0, -22);
      this.add(g, this.side([[16, 0], [20, 11], [24, 11], [23, 0]].map(([a, b]) => [-a, b]), 0.5), m, 0, 1.2, 0);
      for (const s of [1, -1]) {
        this.add(g, this.top([[1.5, 4], [28, -8], [28, -10.5], [1.5, -4]].map(([x, y]) => [x * s, y]), 0.5, 0.1), m, 0, 1.4, 0);
        this.add(g, this.top([[1, -16], [8, -20], [8, -22], [1, -21]].map(([x, y]) => [x * s, y]), 0.3, 0.05), m, 0, 0.5, 0);
        for (const x of [8, 16]) {
          const z = -4 + x * 0.42;
          if (blue) {
            for (const dx of [-0.8, 0.8]) this.add(g, this.cyl(0.55, 0.5, 4), this.mat(0x3a3a3a), (x + dx) * s, 0, z - 1);
          } else {
            this.add(g, this.cyl(0.8, 0.6, 5), m, x * s, 0.8, z - 1);
            const prop = this.add(g, new THREE.CircleGeometry(2.8, 16), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.25, side: THREE.DoubleSide }), x * s, 0.8, z - 3.6);
            P.props.push(prop);
          }
        }
      }
      g.userData.length = 48; g.userData.radius = 26;
    }
    g.userData.parts = P;
    return g;
  },

  // ==================================================================
  //   GROUND STUFF
  // ==================================================================
  samSite() {
    const g = new THREE.Group();
    const P = {};
    const olive = this.mat(0x5b6340);
    this.add(g, new THREE.BoxGeometry(3, 2, 8), olive, 0, 1, 0);
    const launcher = new THREE.Group(); launcher.position.set(0, 2.2, 1);
    for (let i = 0; i < 4; i++) {
      const tube = new THREE.Mesh(this.cyl(0.35, 0.35, 6), this.mat(0x6b7350));
      tube.position.set((i % 2 - 0.5) * 0.9, Math.floor(i / 2) * 0.8, -1);
      launcher.add(tube);
    }
    launcher.rotation.x = 0.7;
    g.add(launcher); P.launcher = launcher;
    // radar truck with a spinning dish
    this.add(g, new THREE.BoxGeometry(2.5, 2, 6), olive, 8, 1, 0);
    const dish = new THREE.Group(); dish.position.set(8, 3.5, 0);
    const d = new THREE.Mesh(new THREE.BoxGeometry(4, 1.5, 0.2), this.mat(0x888f78)); d.position.y = 0.8; dish.add(d);
    this.add(dish, new THREE.CylinderGeometry(0.1, 0.1, 1), this.mat(0x444444), 0, 0, 0);
    g.add(dish); P.dish = dish;
    g.userData.parts = P;
    return g;
  },
  tank() {
    const g = new THREE.Group();
    const m = this.mat(0x6b6a45);
    this.add(g, new THREE.BoxGeometry(3.6, 1.4, 7), m, 0, 0.9, 0);
    this.add(g, new THREE.BoxGeometry(2.4, 0.9, 3), m, 0, 2.0, 0.3);
    this.add(g, this.cyl(0.12, 0.12, 4.5), m, 0, 2.1, -3);
    return g;
  },
  building(kind) {
    const g = new THREE.Group();
    if (kind === 'fuel') {
      for (let i = 0; i < 3; i++) this.add(g, new THREE.CylinderGeometry(7, 7, 10, 16), this.mat(0xd8d8d0), i * 17 - 17, 5, 0);
    } else if (kind === 'factory') {
      this.add(g, new THREE.BoxGeometry(40, 14, 25), this.mat(0x8a7a6a), 0, 7, 0);
      this.add(g, new THREE.CylinderGeometry(1.5, 2, 30), this.mat(0x6a5a50), 14, 15, 6);
      this.add(g, new THREE.CylinderGeometry(1.5, 2, 30), this.mat(0x6a5a50), 8, 15, 6);
    } else if (kind === 'radar') {
      this.add(g, new THREE.CylinderGeometry(3, 4, 20, 8), this.mat(0xb0b0a8), 0, 10, 0);
      this.add(g, new THREE.SphereGeometry(7, 12, 10), this.mat(0xf0f0f0), 0, 24, 0);
    } else {   // bunker
      const b = this.add(g, new THREE.CylinderGeometry(14, 14, 30, 16, 1, false, 0, Math.PI), this.mat(0x7a7a70), 0, 0, 0);
      b.rotation.x = Math.PI / 2; b.rotation.z = Math.PI / 2;
    }
    return g;
  },
  ship(kind, team) {
    const g = new THREE.Group();
    const big = kind === 'cruiser';
    const L = big ? 170 : 130, W = big ? 18 : 15;
    const hull = this.mat(team === 'red' ? 0x6a7078 : 0x7f878f, { roughness: 0.7 });
    const pts = [[0, L / 2], [W / 2, L / 4], [W / 2, -L / 2], [-W / 2, -L / 2], [-W / 2, L / 4]];
    this.add(g, this.top(pts, 8, 0.5), hull, 0, 2, 0);
    this.add(g, new THREE.BoxGeometry(W * 0.7, 10, L * 0.25), hull, 0, 11, 5);
    this.add(g, new THREE.BoxGeometry(W * 0.5, 8, L * 0.12), hull, 0, 20, 5);
    this.add(g, new THREE.CylinderGeometry(0.5, 0.6, 18), this.mat(0x555555), 0, 30, 5);
    this.add(g, new THREE.BoxGeometry(3, 2, 4), hull, 0, 7.5, -L * 0.3);
    this.add(g, this.cyl(0.25, 0.25, 6), hull, 0, 8, -L * 0.3 - 4);
    g.userData.radius = L / 2;
    return g;
  },
  crew(color) {
    const g = new THREE.Group();
    this.add(g, new THREE.BoxGeometry(0.5, 0.75, 0.3), this.mat(color), 0, 1.15, 0);
    this.add(g, new THREE.BoxGeometry(0.45, 0.8, 0.28), this.mat(0x30343a), 0, 0.4, 0);
    this.add(g, new THREE.SphereGeometry(0.17, 8, 6), this.mat(color), 0, 1.7, 0);
    const armL = this.add(g, new THREE.BoxGeometry(0.14, 0.65, 0.14), this.mat(color), -0.33, 1.2, 0);
    const armR = this.add(g, new THREE.BoxGeometry(0.14, 0.65, 0.14), this.mat(color), 0.33, 1.2, 0);
    armL.geometry.translate(0, -0.3, 0); armR.geometry = armL.geometry.clone();
    armL.position.y = armR.position.y = 1.5;
    g.userData.arms = [armL, armR];
    return g;
  },
  ring(color = 0x40ff80, r = 60) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, 3.5, 8, 40), this.glow(color, 0.75));
    return m;
  },
};
