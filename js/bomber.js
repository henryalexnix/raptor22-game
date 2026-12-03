// =====================================================================
//  bomber.js - FORTRESS GUNNERS: a WW2 heavy-bomber game mode.
//  You're a crewman (first person) inside a four-engine bomber flying in
//  a huge combat box with fighter escorts and flak bursting all around.
//  Walk and crawl through the plane, take a gun station (nose, top turret,
//  ball turret, waist, tail) and fight off enemy fighters with your crew.
//  At 60% of the route the bomb bay doors open and the bombs drop.
//  If your bomber goes down you have to BAIL OUT through the open bomb
//  bay or the escape hatch behind the pilots.
//
//  Layout follows the real B-17: glass nose (bombardier + navigator), a
//  crawlway UNDER the raised cockpit, the flight deck with the top turret
//  right behind the pilots, the narrow bomb bay catwalk, the radio room,
//  the ball turret, the waist gunners and a crawl back to the tail gun.
//
//  Bomber local directions: -Z = nose, +Y = up, +X = right wing.
//  The whole bomber is drawn S times bigger so there's room to move
//  (people inside are shrunk by 1/S so they stay normal size).
// =====================================================================

G.Bomber = {
  SPEED: 80,          // m/s (about 155 knots)
  ALT: 6000,
  S: 1.25,            // bomber size multiplier
  ROUTE: 240,         // seconds from START to the end of the route. Bombs drop at 60%

  // ---------------------------------------------------------------
  //  MODELS
  // ---------------------------------------------------------------
  mat(c, o = {}) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.75, metalness: 0.1 }, o)); },

  // fuselage shape: [z, radius] from nose to tail
  PROFILE: [[-11.3, 0.12], [-11.1, 0.5], [-10.7, 0.82], [-10, 0.98], [-8.5, 1.08], [-6.5, 1.15], [-4, 1.22], [-1, 1.25], [2, 1.22], [4, 1.12], [6, 0.98], [8, 0.78], [9.5, 0.58], [10.7, 0.4], [11.3, 0.18]],
  BAY: [-2.9, 1.3],          // bomb bay, front to back
  radiusAt(z) {
    const P = this.PROFILE;
    if (z <= P[0][0]) return P[0][1];
    for (let i = 1; i < P.length; i++) if (z <= P[i][0]) { const t = (z - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); return G.lerp(P[i - 1][1], P[i][1], t); }
    return P[P.length - 1][1];
  },
  // a piece of the round fuselage from z0 to z1. phi = which part of the circle (0 = top, PI = bottom)
  latheRange(z0, z1, scale, mat, phiStart = 0, phiLen = Math.PI * 2, segs = 28, dz = 0) {
    const zs = [z1, ...this.PROFILE.map(p => p[0]).filter(z => z > z0 && z < z1).reverse(), z0];
    const pts = zs.map(z => new THREE.Vector2(this.radiusAt(z) * scale, -z));
    const g = new THREE.LatheGeometry(pts, segs, phiStart, phiLen);
    g.rotateX(-Math.PI / 2);
    if (dz) g.translate(0, 0, dz);
    return new THREE.Mesh(g, mat);
  },

  starTex() {
    if (this._star) return this._star;
    this._star = G.canvasTex(128, 128, (c) => {
      c.fillStyle = '#1d2f6b'; c.beginPath(); c.arc(64, 64, 60, 0, 6.3); c.fill();
      c.fillStyle = '#ffffff'; c.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 22 : 54, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
      c.closePath(); c.fill();
    });
    return this._star;
  },

  // the outside of the four-engine heavy bomber. Built in pieces so bits can break off
  bomberModel(noBlades) {
    const g = new THREE.Group();
    const M = this._bm || (this._bm = {
      od: this.mat(0x5d6040, { roughness: 0.85 }), grey: this.mat(0x8a8d8f, { roughness: 0.8 }),
      glass: this.mat(0x9fb8c8, { metalness: 0.6, roughness: 0.1, transparent: true, opacity: 0.4 }),
      dark: this.mat(0x1c1c1c), cowl: this.mat(0x3a3c2a), door: this.mat(0x575a3c, { roughness: 0.85, side: THREE.DoubleSide }),
      blur: new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }),
      star: new THREE.MeshBasicMaterial({ map: this.starTex() }),
    });
    const [b0, b1] = this.BAY, gap = 0.5;
    // fuselage: nose section, bomb bay section (open underneath, with doors), waist section
    g.add(this.latheRange(-11.3, b0, 1.04, M.od));
    g.add(this.latheRange(b0, b1, 1.04, M.od, Math.PI + gap, Math.PI * 2 - gap * 2));
    g.add(this.latheRange(b1, 6.5, 1.04, M.od));
    // bomb bay doors, hinged along their outer edges
    g.userData.doors = [];
    for (const s of [1, -1]) {
      const phiH = Math.PI - s * gap, R = this.radiusAt(-0.8) * 1.045;
      const pivot = new THREE.Group(); pivot.position.set(R * Math.sin(phiH), R * Math.cos(phiH), 0);
      const d = this.latheRange(b0, b1, 1.045, M.door, s > 0 ? Math.PI - gap : Math.PI, gap, 4);
      d.position.set(-pivot.position.x, -pivot.position.y, 0);
      pivot.add(d); pivot.userData.s = s; g.add(pivot); g.userData.doors.push(pivot);
    }
    // glass nose, chin turret, cockpit glass up on top
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.86, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.glass);
    nose.rotation.x = -Math.PI / 2; nose.position.z = -10.5; g.add(nose);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), M.grey); chin.position.set(0, -0.85, -10.0); g.add(chin);
    const cpit = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 1.9), M.glass); cpit.position.set(0, 1.05, -6.0); g.add(cpit);
    const cframe = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.06, 1.92), M.dark); cframe.position.set(0, 1.3, -6.0); g.add(cframe);
    // wings: inner part (with the inboard engine) stays on, outer part (with the outboard engine) can break off
    g.userData.props = []; g.userData.engines = []; g.userData.outer = [];
    const engine = (parent, x, y, z, i) => {
      const nac = new THREE.Mesh(G.Models.cyl(0.7, 0.5, 3.4, 12), M.od); nac.position.set(x, y, z - 4.4); parent.add(nac);
      const cowl = new THREE.Mesh(G.Models.cyl(0.74, 0.74, 0.6, 14), M.cowl); cowl.position.set(x, y, z - 6.1); parent.add(cowl);
      const prop = new THREE.Group(); prop.position.set(x, y, z - 6.5);
      if (!noBlades) for (let b = 0; b < 3; b++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.75, 0.06), M.dark); bl.position.y = 0.87; const arm = new THREE.Group(); arm.rotation.z = b * Math.PI * 2 / 3; arm.add(bl); prop.add(arm); }
      prop.add(new THREE.Mesh(new THREE.CircleGeometry(1.78, 24), M.blur));
      parent.add(prop); g.userData.props[i] = prop;
    };
    const XB = 7.5;          // where the wing can break
    for (const m of [-1, 1]) {
      const inner = new THREE.Mesh(G.Models.top([[1.1, 5.0], [XB, 3.87], [XB, -0.33], [1.1, -0.9]].map(([x, y]) => [x * m, y]), 0.36, 0.08), M.od);
      inner.position.set(0, -0.4, 0); g.add(inner);
      engine(g, 3.9 * m, -0.3, 0, m < 0 ? 1 : 2);
      const outer = new THREE.Group(); outer.position.set(XB * m, -0.4, 1.5); g.add(outer);
      const ow = new THREE.Mesh(G.Models.top([[XB, 3.87], [15.8, 2.4], [15.8, 0.4], [XB, -0.33]].map(([x, y]) => [x * m, y]), 0.36, 0.08), M.od);
      ow.position.set(-XB * m, 0, -1.5); outer.add(ow);
      const st = new THREE.Mesh(new THREE.CircleGeometry(1.0, 20), M.star);
      st.rotation.x = -Math.PI / 2; st.position.set((11.5 - XB) * m, 0.23, -1.6 - 1.5); outer.add(st);
      engine(outer, (7.6 - XB) * m, 0.1, -1.5, m < 0 ? 0 : 3);
      g.userData.outer[m < 0 ? 0 : 1] = outer;
    }
    for (const x of [-7.6, -3.9, 3.9, 7.6]) g.userData.engines.push(new THREE.Vector3(x, -0.3, -3.5));
    // tail section: rear fuselage, big fin, stabilizers, tail guns (all one piece that can break off)
    const tail = new THREE.Group(); tail.position.z = 6.5; g.add(tail); g.userData.tail = tail;
    tail.add(this.latheRange(6.5, 11.3, 1.04, M.od, 0, Math.PI * 2, 28, -6.5));
    const finG = G.Models.side([[-6.0, 0.5], [-9.5, 4.0], [-11.0, 4.1], [-11.3, 0.3]], 0.25); finG.translate(0, 0, -6.5);
    const fin = new THREE.Mesh(finG, M.od); tail.add(fin); g.userData.fin = fin;
    for (const m of [1, -1]) {
      const sg = G.Models.top([[0.3, -8.6], [5.8, -9.8], [5.8, -10.9], [0.3, -11.2]].map(([x, y]) => [x * m, y]), 0.2, 0.04); sg.translate(0, 0, -6.5);
      const st = new THREE.Mesh(sg, M.od); st.position.y = 0.1; tail.add(st);
    }
    for (const x of [0.1, -0.1]) { const b = new THREE.Mesh(G.Models.cyl(0.035, 0.035, 1.0, 6), M.dark); b.position.set(x, 0, 11.8 - 6.5); b.userData.ext = true; tail.add(b); }
    // top turret dome right behind the cockpit, ball turret underneath, gun barrels
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.glass); top.position.set(0, 1.15, -3.7); g.add(top);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.6, 14, 12), M.grey); ball.position.set(0, -1.4, 4.3); g.add(ball);
    for (const [x, y, z, len] of [[0.12, 1.42, -4.3, 1.3], [-0.12, 1.42, -4.3, 1.3], [0.12, -1.4, 3.6, 1.1], [-0.12, -1.4, 3.6, 1.1], [0.12, -0.85, -10.6, 0.9], [-0.12, -0.85, -10.6, 0.9]]) {
      const b = new THREE.Mesh(G.Models.cyl(0.035, 0.035, len, 6), M.dark); b.position.set(x, y, z); b.userData.ext = true; g.add(b);
    }
    // staggered waist windows (left one further forward, like the real B-17G) + guns, stars
    for (const [m, z] of [[-1, 5.4], [1, 6.2]]) {
      const r = this.radiusAt(z) * 1.04 + 0.01;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), M.dark); win.position.set(r * m, 0.2, z); win.rotation.y = m * Math.PI / 2; g.add(win);
      const wg = new THREE.Mesh(G.Models.cyl(0.035, 0.035, 1.1, 6), M.dark); wg.position.set((r + 0.4) * m, 0.2, z - 0.2); wg.rotation.y = m * 0.6; wg.userData.ext = true; g.add(wg);
      const st = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), M.star);
      st.position.set((this.radiusAt(3) * 1.04 + 0.01) * m, 0.0, 3.0); st.rotation.y = m * Math.PI / 2; g.add(st);
    }
    return g;
  },
  setDoors(mesh, a) { if (mesh && mesh.userData.doors) for (const p of mesh.userData.doors) p.rotation.z = p.userData.s * a * 1.45; },

  // single-engine WW2 fighter. enemy = dark green with a yellow nose, escort = silver with a red nose
  fighterModel(enemy) {
    const g = new THREE.Group();
    const body = this.mat(enemy ? 0x4f5a42 : 0xc4c9cd, { metalness: enemy ? 0.1 : 0.6, roughness: enemy ? 0.8 : 0.3 });
    const nose = this.mat(enemy ? 0xd8b020 : 0xc02020);
    g.add(new THREE.Mesh(G.Models.cyl(0.55, 0.3, 8.5, 12), body));
    const cowl = new THREE.Mesh(G.Models.cyl(0.6, 0.55, 1.4, 12), nose); cowl.position.z = -4.5; g.add(cowl);
    const can = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), this.mat(0x223344, { metalness: 0.7, roughness: 0.1 })); can.scale.set(0.8, 0.8, 1.8); can.position.set(0, 0.5, -0.8); g.add(can);
    for (const m of [1, -1]) {
      const w = new THREE.Mesh(G.Models.top([[0.4, 0.8], [5.4, -0.3], [5.4, -1.3], [0.4, -2.0]].map(([x, y]) => [x * m, y]), 0.18, 0.04), body); w.position.y = -0.35; g.add(w);
      const s = new THREE.Mesh(G.Models.top([[0.3, -3.6], [2, -4.1], [2, -4.6], [0.3, -4.7]].map(([x, y]) => [x * m, y]), 0.1, 0.02), body); s.position.y = 0.05; g.add(s);
      if (!enemy) { const band = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 1.1), this.mat(0xffffff)); band.position.set(3.0 * m, -0.24, -0.6); g.add(band); }
    }
    g.add(new THREE.Mesh(G.Models.side([[-3.4, 0.2], [-4.2, 1.6], [-4.7, 1.6], [-4.6, 0.1]], 0.1), enemy ? nose : body));
    const prop = new THREE.Group(); prop.position.z = -5.25;
    prop.add(new THREE.Mesh(new THREE.CircleGeometry(1.4, 20), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })));
    g.add(prop); g.userData.prop = prop;
    return g;
  },

  // WW2 bomber crewman: same body as the carrier deck crew, but in a leather
  // flight jacket with a sheepskin collar, yellow life vest, leather helmet and goggles
  crewModel(vest = 0xd8b830) {
    const g = new THREE.Group();
    const jacket = this.mat(0x5b3a22), pants = this.mat(0x5a5a3a), skin = this.mat(0xe2b48c), leather = this.mat(0x4a2e1a), boots = this.mat(0x2a1c12);
    const P = { legs: [], arms: [] };
    for (const x of [-0.12, 0.12]) {
      const leg = new THREE.Group(); leg.position.set(x, 0.82, 0);
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.78, 0.24), pants); l.position.y = -0.39; leg.add(l);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.14, 0.32), boots); b.position.set(0, -0.76, -0.04); leg.add(b);
      g.add(leg); P.legs.push(leg);
    }
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.72, 0.32), jacket); body.position.y = 1.18; g.add(body);
    const vestM = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.4, 0.06), this.mat(vest)); vestM.position.set(0, 1.25, -0.18); g.add(vestM);
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.34), this.mat(0xe8dcc0)); collar.position.y = 1.55; g.add(collar);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skin); head.position.y = 1.74; g.add(head);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.175, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), leather); cap.position.y = 1.75; g.add(cap);
    for (const x of [-0.065, 0.065]) {
      const gg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 10), this.mat(0x6a8aa0, { metalness: 0.6, roughness: 0.2 }));
      gg.rotation.x = Math.PI / 2; gg.position.set(x, 1.86, -0.15); g.add(gg);
    }
    for (const x of [-0.33, 0.33]) {
      const arm = new THREE.Group(); arm.position.set(x, 1.5, 0);
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.16), jacket); a.position.y = -0.31; arm.add(a);
      g.add(arm); P.arms.push(arm);
    }
    g.userData.parts = P;
    g.scale.setScalar(1 / this.S);          // normal-size person inside the big bomber
    return g;
  },
  sitPose(p, arms = -1.1) {
    p.userData.parts.legs.forEach(l => (l.rotation.x = -1.5));
    p.userData.parts.arms.forEach(a => (a.rotation.x = arms));
  },
  HIP: 0.82,           // hip height of a crewman in metres (for sitting)

  // ---------------------------------------------------------------
  //  INSIDE THE BOMBER  (all numbers in bomber units)
  // ---------------------------------------------------------------
  ZONES: [
    { name: 'Nose: bombardier & navigator', x0: -0.7, x1: 0.7, z0: -10.5, z1: -7.2, floor: -0.75 },
    { name: 'Crawlway under the cockpit', x0: -0.3, x1: 0.3, z0: -7.2, z1: -5.0, floor: -0.82, crawl: true },
    { name: 'Escape hatch, behind the pilots', x0: -0.32, x1: 0.32, z0: -5.0, z1: -4.5, floor: -0.55 },
    { name: 'Flight deck: top turret (behind the pilots)', x0: -0.6, x1: 0.6, z0: -4.5, z1: -2.9, floor: -0.3 },
    { name: 'Bomb bay catwalk', x0: -0.16, x1: 0.16, z0: -2.9, z1: 1.3, floor: -0.5 },
    { name: 'Radio room', x0: -0.72, x1: 0.72, z0: 1.3, z1: 3.6, floor: -0.7 },
    { name: 'Waist', x0: -0.72, x1: 0.72, z0: 3.6, z1: 7.6, floor: -0.72 },
    { name: 'Crawl past the tail wheel', x0: -0.26, x1: 0.26, z0: 7.6, z1: 9.9, floor: -0.5, crawl: true },
    { name: 'Tail gunner', x0: -0.26, x1: 0.26, z0: 9.9, z1: 10.5, floor: -0.42, crawl: true },
  ],
  zoneAt(x, z) { return this.ZONES.find(Z => x >= Z.x0 && x <= Z.x1 && z >= Z.z0 && z <= Z.z1) || null; },

  // Stations. yaw: 0 = straight ahead, + = turn left. Arcs in degrees. face = which way the crewman faces
  STATIONS: [
    { id: 'nose', name: 'NOSE (CHIN) GUN', crew: 'Bombardier', stand: [0, -9.75], cam: [0, -0.15, -10.85], yaw0: 0, yawArc: 55, pMin: -45, pMax: 20, sit: -0.32 },
    { id: 'nav', name: 'NAVIGATOR DESK', crew: 'Navigator', stand: [-0.38, -8.2], noGun: true, face: 90 },
    { id: 'top', name: 'TOP TURRET', crew: 'Flight engineer', stand: [0, -3.7], cam: [0, 1.5, -3.7], yaw0: 0, yawArc: 180, pMin: -5, pMax: 85 },
    { id: 'radio', name: 'RADIO', crew: 'Radio operator', stand: [-0.38, 2.3], noGun: true, face: 90 },
    { id: 'ball', name: 'BALL TURRET', crew: 'Ball turret gunner', stand: [0, 4.3], cam: [0, -1.5, 4.3], yaw0: 0, yawArc: 180, pMin: -88, pMax: 5 },
    { id: 'lwaist', name: 'LEFT WAIST GUN', crew: 'Left waist gunner', stand: [-0.45, 5.4], cam: [-0.92, 0.2, 5.4], yaw0: 90, yawArc: 70, pMin: -55, pMax: 55 },
    { id: 'rwaist', name: 'RIGHT WAIST GUN', crew: 'Right waist gunner', stand: [0.45, 6.2], cam: [0.88, 0.2, 6.2], yaw0: -90, yawArc: 70, pMin: -55, pMax: 55 },
    { id: 'tail', name: 'TAIL GUN', crew: 'Tail gunner', stand: [0, 10.2], cam: [0, 0.0, 10.95], yaw0: 180, yawArc: 40, pMin: -35, pMax: 30 },
  ],

  // a round wall across the fuselage with a doorway cut in it
  bulkhead(z, doorW, y0, y1, mat) {
    const r = this.radiusAt(z) * 0.97;
    const s = new THREE.Shape(); s.absarc(0, 0, r, 0, Math.PI * 2, false);
    const h = new THREE.Path(); h.moveTo(-doorW / 2, y0); h.lineTo(doorW / 2, y0); h.lineTo(doorW / 2, y1); h.lineTo(-doorW / 2, y1); h.lineTo(-doorW / 2, y0);
    s.holes.push(h);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 20), mat); m.position.z = z; return m;
  },

  buildInterior(bomber) {
    const g = new THREE.Group();
    const wall = this.mat(0x8e9580, { roughness: 0.9, side: THREE.BackSide });
    const wall2 = this.mat(0x7d8470, { roughness: 0.9, side: THREE.DoubleSide });
    // inside skin of the fuselage (open under the bomb bay so you can see the doors / sky)
    const [b0, b1] = this.BAY;
    const shell = new THREE.Group();
    shell.add(this.latheRange(-11.3, b0, 0.97, wall));
    shell.add(this.latheRange(b0, b1, 0.97, wall, Math.PI + 0.5, Math.PI * 2 - 1.0));
    shell.add(this.latheRange(b1, 11.3, 0.97, wall));
    g.add(shell); this.shell = shell;
    const box = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
    const ribMat = this.mat(0x5f6656);
    for (let z = -10.0; z <= 10.6; z += 0.55) { const rib = new THREE.Mesh(new THREE.TorusGeometry(this.radiusAt(z) * 0.95, 0.022, 4, 22), ribMat); rib.position.z = z; g.add(rib); }
    // floors
    const wood = this.mat(0x6b5a40), metal = this.mat(0x5a5f62, { metalness: 0.5, roughness: 0.4 });
    for (const Z of this.ZONES) {
      if (Z.name.startsWith('Escape')) continue;        // that floor is the hatch (below)
      box(Z.x1 - Z.x0 + (Z.crawl || Z.x1 < 0.2 ? 0 : 0.25), 0.05, Z.z1 - Z.z0, (Z.x0 + Z.x1) / 2, Z.floor - 0.025, (Z.z0 + Z.z1) / 2, Z.x1 < 0.2 ? metal : wood);
    }
    // escape hatch in the floor behind the pilots (it drops open when you have to bail out)
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.48), new THREE.MeshBasicMaterial({ color: 0xbcd4ec })); hole.rotation.x = -Math.PI / 2; hole.position.set(0, -0.62, -4.75); g.add(hole);
    const hp = new THREE.Group(); hp.position.set(0, -0.55, -4.99); g.add(hp);
    const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.05, 0.5), this.mat(0x4a4a3a)); hatch.position.set(0, -0.025, 0.25); hp.add(hatch);
    const ylw = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.06), new THREE.MeshBasicMaterial({ color: 0xf0c020 })); ylw.rotation.x = -Math.PI / 2; ylw.position.set(0, 0.002, 0.42); hp.add(ylw);
    this.hatch = hp;
    // bulkheads with doorways (low holes where you have to crawl)
    g.add(this.bulkhead(-7.2, 0.6, -0.82, -0.36, wall2));     // nose -> crawlway
    g.add(this.bulkhead(-2.9, 0.5, -0.5, 1.0, wall2));        // flight deck -> bomb bay
    g.add(this.bulkhead(1.3, 0.45, -0.7, 0.95, wall2));       // bomb bay -> radio room
    g.add(this.bulkhead(3.6, 0.65, -0.72, 0.9, wall2));       // radio room -> waist
    g.add(this.bulkhead(7.6, 0.5, -0.5, 0.05, wall2));        // waist -> tail crawl
    // ---- COCKPIT: raised up front, ABOVE the crawlway ----
    box(1.9, 0.07, 2.2, 0, -0.33, -6.1, wood);
    for (const s of [-1, 1]) box(0.6, 0.48, 2.2, s * 0.62, -0.58, -6.1, wall2);
    box(1.4, 0.45, 0.1, 0, 0.42, -6.95, this.mat(0x222222));
    for (let i = 0; i < 12; i++) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.045, 12), new THREE.MeshBasicMaterial({ color: 0xe8e8d0 })); d.position.set(-0.55 + (i % 6) * 0.22, 0.52 - Math.floor(i / 6) * 0.17, -6.89); g.add(d); }
    box(0.5, 0.25, 0.4, 0, 0.0, -6.6, this.mat(0x2a2a2a));
    this.pilots = [];
    for (const x of [-0.42, 0.42]) {
      box(0.48, 0.08, 0.5, x, -0.05, -5.75, this.mat(0x3a2a1a));
      box(0.48, 0.75, 0.08, x, 0.3, -5.48, this.mat(0x3a2a1a));
      box(0.3, 0.05, 0.05, x, 0.25, -6.5, this.mat(0x111111));
      const p = this.crewModel(0xd8b830); this.sitPose(p);
      p.position.set(x, -0.01 - this.HIP / this.S, -5.72); g.add(p); this.pilots.push(p);
    }
    // ---- NOSE: bombardier seat at the chin gun controls + bombsight, navigator desk ----
    box(0.35, 0.06, 0.35, 0, -0.35, -9.75, this.mat(0x3a2a1a));
    box(0.18, 0.3, 0.22, 0, -0.2, -10.3, metal);
    box(0.3, 0.05, 0.05, 0, -0.1, -10.15, this.mat(0x111111));
    box(0.4, 0.05, 0.9, -0.5, 0.0, -8.2, wood);
    const map = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.6), this.mat(0xe8dcb0)); map.rotation.x = -Math.PI / 2; map.position.set(-0.5, 0.03, -8.2); g.add(map);
    // ---- FLIGHT DECK ----
    box(0.5, 0.25, 0.5, 0, -0.18, -3.7, metal);
    const tring = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.05, 6, 22), metal); tring.rotation.x = Math.PI / 2; tring.position.set(0, 1.12, -3.7); g.add(tring);
    // ---- BOMB BAY: bombs either side of the narrow catwalk (they really drop!) ----
    const bomb = this.mat(0x3e3e30);
    this.bayBombs = [];
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) {
      const b = new THREE.Mesh(G.Models.cyl(0.17, 0.14, 1.3, 10), bomb); b.position.set(s * 0.55, -0.35 + k * 0.42, -2.3 + i * 0.95); g.add(b);
      this.bayBombs.push(b);
    }
    // open bomb racks: rails and posts (so you can see the bombs and the doors below)
    const rack = this.mat(0x4a4a40, { metalness: 0.4 });
    for (const s of [-1, 1]) {
      for (const y of [-0.15, 0.3, 0.75]) box(0.04, 0.04, 4.1, s * 0.3, y, -0.8, rack);
      for (const z of [-2.8, -0.8, 1.2]) box(0.05, 1.8, 0.05, s * 0.3, 0.1, z, rack);
    }
    // ---- RADIO ROOM ----
    box(0.45, 0.7, 0.9, -0.55, -0.35, 2.3, this.mat(0x3c4038));
    for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.03, 8), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff6020 : 0x40ff60 })); l.position.set(-0.32, -0.2 + i * 0.1, 2.1 + i * 0.12); l.rotation.y = Math.PI / 2; g.add(l); }
    box(0.4, 0.05, 0.6, -0.5, 0.05, 2.3, wood);
    // ---- BALL TURRET ----
    const bt = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.mat(0x6a6e70, { metalness: 0.4 })); bt.position.set(0, -0.72, 4.3); g.add(bt);
    const bring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 6, 20), metal); bring.rotation.x = Math.PI / 2; bring.position.set(0, -0.68, 4.3); g.add(bring);
    // ---- WAIST ----
    for (const [m, z] of [[-1, 5.4], [1, 6.2]]) box(0.05, 0.05, 0.7, 0.86 * m, 0.2, z, metal);
    for (const [x, z] of [[0.55, 5.0], [-0.55, 6.4], [0.55, 2.0], [0.45, -8.9]]) box(0.28, 0.24, 0.38, x, -0.6, z, this.mat(0x4a5a2a));
    // ---- TAIL ----
    box(0.3, 0.06, 0.3, 0, -0.2, 10.3, this.mat(0x3a2a1a));
    // windows: bright panels where daylight comes in
    const winMat = new THREE.MeshBasicMaterial({ color: 0xd8e8ff, transparent: true, opacity: 0.85 });
    this.winMat = winMat;         // hidden while you're on a gun so you can see out
    for (const [m, z] of [[-1, 5.4], [1, 6.2]]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.55), winMat); w.position.set(this.radiusAt(z) * 0.96 * m, 0.2, z); w.rotation.y = -m * Math.PI / 2; g.add(w); }
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.4), winMat); rw.position.set(0, 1.15, 2.4); rw.rotation.x = Math.PI / 2; g.add(rw);
    const nw = new THREE.Mesh(new THREE.CircleGeometry(0.72, 20), winMat); nw.position.z = -10.45; g.add(nw);
    const cw = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.45), winMat); cw.position.set(0, 0.95, -6.98); g.add(cw);
    const tw = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), winMat); tw.position.set(0, 0.05, 10.75); tw.rotation.y = Math.PI; g.add(tw);
    for (const z of [-8.5, -5.8, -3.5, 0, 2.6, 5.8, 9]) { const l = new THREE.PointLight(0xfff0d8, 1.1, 5, 1.5); l.position.set(0, 0.6, z); g.add(l); }
    bomber.add(g);
    this.interior = g;
  },

  // ---------------------------------------------------------------
  //  START / STOP
  // ---------------------------------------------------------------
  start() {
    const Gm = G.Game;
    Gm.show('loading');
    document.getElementById('loadingText').textContent = 'Climbing to formation altitude...';
    document.getElementById('gameUI').classList.add('hidden');
    setTimeout(() => {
      try { this.build(); }
      catch (e) { console.error(e); document.getElementById('loadingText').textContent = 'Oops! Something broke: ' + e.message; }
    }, 50);
  },

  // The combat box: 3 squadrons (lead, high, low) x 4 elements x 3 bombers = 36
  formationSlots() {
    const vee = [[0, 0, 0], [-48, -6, 36], [48, 6, 36]];
    const elem = [[0, 0, 0], [-95, 15, 78], [95, -15, 78], [0, -30, 156]];
    const sqn = [[0, 0, 0], [-215, 70, 110], [215, -70, 110]];
    const out = [];
    for (const s of sqn) for (const e of elem) for (const v of vee) out.push([s[0] + e[0] + v[0], s[1] + e[1] + v[1], s[2] + e[2] + v[2]]);
    return out;
  },

  build() {
    const Gm = G.Game, S = this.S;
    const cfg = G.buildConfig();
    cfg.mission = 'Fortress Gunners';
    G.config = cfg;
    G.Audio.init(); G.Audio.voiceMode = cfg.voice; G.Audio.stopEngine(); G.Audio.hush();
    if (G.scene) G.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    G.scene = new THREE.Scene();
    G.units = []; G.carrier = null; G.base = null; G.mission = null; G.player = null;
    G.Models._mats = {};
    this._bm = null;
    if (G.camera.parent) G.camera.parent.remove(G.camera);
    G.renderer.setPixelRatio([0.75, 1, 1, Math.min(window.devicePixelRatio, 2)][G.choice.graphics]);
    G.renderer.domElement.style.filter = '';
    G.World.build(cfg);
    G.Terrain.build(cfg, []);
    Gm.mode = 'bomber';
    Gm.ended = false; Gm.missionTime = 0; Gm.kills = 0; Gm.score = 0;
    G.Tutorial.hide();
    document.getElementById('killFeed').innerHTML = '';
    document.getElementById('blackout').style.opacity = 0;
    this.gq = G.choice.graphics;
    this.runId = (this.runId || 0) + 1;          // timers from an old game must not touch a new one

    this.t = 0;
    this.formPos = new THREE.Vector3(0, this.ALT, 24000);
    const slots = this.formationSlots();
    const mine = 9;                                   // lead squadron, slot element, lead plane
    const off = slots[mine].slice();
    this.bombers = [];
    this.template = this.bomberModel(true);
    slots.forEach((s, i) => {
      const isPlayer = i === mine;
      const node = isPlayer ? this.bomberModel(false) : new THREE.Object3D();
      node.scale.setScalar(S);
      if (isPlayer) G.scene.add(node);
      const b = { node, slot: new THREE.Vector3(s[0] - off[0], s[1] - off[1], s[2] - off[2]), hp: 100, alive: true, isPlayer, bob: Math.random() * 10, pos: new THREE.Vector3(), fall: null, name: 'Bomber ' + (i + 1) };
      if (isPlayer) { b.name = 'Your bomber'; b.mesh = node; }
      b.pos.copy(this.formPos).add(b.slot); node.position.copy(b.pos); node.updateMatrixWorld(true);
      // every gun on the other bombers picks its OWN target
      b.guns = [[0, 1.5, -3.7, 0, 1, 0], [0, -1.5, 4.3, 0, -1, 0], [0, -0.3, -11, 0, 0, -1], [0, 0, 11, 0, 0, 1], [-1.1, 0.2, 5.4, -1, 0, 0], [1.1, 0.2, 6.2, 1, 0, 0]]
        .map(([x, y, z, dx, dy, dz]) => ({ off: new THREE.Vector3(x, y, z).multiplyScalar(S), dir: new THREE.Vector3(dx, dy, dz), cool: Math.random(), tgt: null, tgtT: 0 }));
      this.bombers.push(b);
    });
    this.me = this.bombers.find(b => b.isPlayer);
    this.others = this.bombers.filter(b => !b.isPlayer);
    this.me.mesh.traverse(o => { if (o.userData.ext) o.visible = false; });   // your own outside guns would block the view
    this.buildFleet();
    this.buildInterior(this.me.mesh);
    this.crew = this.STATIONS.map((st) => {
      const c = this.crewModel(st.id === 'top' ? 0xc8a828 : 0xd8b830);
      this.me.mesh.add(c);
      return { st, mesh: c, cool: Math.random() * 0.2, tgt: null, tgtT: 0, out: false };
    });
    this.you = { x: 0.3, z: 3.1, fy: -0.7, yaw: Math.PI * 0.6, pitch: -0.1, walkT: 0, station: null, crawl: false, eye: 1.62 };
    this.placeCrew();
    this.me.mesh.add(G.camera);
    G.camera.scale.setScalar(1 / S);
    G.camera.fov = 72; G.camera.updateProjectionMatrix();
    this.gun = this.gunModel(); this.me.mesh.add(this.gun); this.gun.visible = false;
    // ---- escorts: weaving along both sides and above the box ----
    this.escorts = [];
    const eslots = [[-560, 110, -350], [-600, 160, 250], [-540, 60, 800], [560, 110, -350], [600, 160, 250], [540, 60, 800], [-200, 330, -750], [200, 330, -750], [-160, 300, 650], [160, 300, 650]];
    eslots.forEach((sl, i) => {
      const m = this.fighterModel(false); G.scene.add(m);
      const slot = new THREE.Vector3(...sl);
      this.escorts.push({ mesh: m, slot, pos: this.formPos.clone().add(slot), dir: new THREE.Vector3(0, 0, -1), speed: this.SPEED, target: null, hp: 40, alive: true, gunCool: 0, ph: i * 1.7, lookT: G.rand(0, 8), name: 'Escort ' + (i + 1) });
    });
    this.enemies = [];
    this.bullets = [];
    this.chutes = [];
    this.debris = [];
    this.makeTracers();
    this.makeBombs();
    this.battle = { started: false, over: false, retreat: false, spawned: 0, total: G.clamp(cfg.enemyCount * 7, 35, 60), startT: 0, spawnT: 0, kills: { you: 0, crew: 0, escort: 0, formation: 0 }, bombersLost: 0 };
    this.flakT = 0; this.flakPlan = []; this.shake = 0;
    this.radioCool = 0; this.callT = 0;
    this.doorOpen = 0; this.doorTarget = 0; this.bombsDropped = false; this.bombT = -1;
    this.goingDown = false; this.ballJam = false; this.bail = null; this.crewBailT = 0; this.alarmT = 0;
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false };
    this.hookInput();
    this.startDrone();
    document.getElementById('raidStart').classList.add('hidden');
    for (let i = 0; i < (this.gq === 0 ? 80 : 220); i++) this.flakBurst(true);      // a sky full of flak smoke right away

    Gm.state = 'playing';
    G.renderer.domElement.style.display = 'block';
    document.getElementById('gameUI').classList.remove('hidden');
    Gm.show(null);
    G.bigMessage('FORTRESS GUNNERS', 3);
    setTimeout(() => G.radio('PILOT', 'Crew, this is the pilot. Heavy flak ahead. Everybody get to your stations and keep your eyes open for fighters.', 6), 1500);
  },

  // All the other bombers share ONE set of meshes (instancing) so 36 bombers stay fast
  buildFleet() {
    const parts = [];
    this.template.updateMatrixWorld(true);
    this.template.traverse(o => { if (o.isMesh) parts.push({ src: o, m: o.matrixWorld.clone(), im: null }); });
    const n = this.others.length;
    for (const p of parts) {
      p.im = new THREE.InstancedMesh(p.src.geometry, p.src.material, n);
      p.im.frustumCulled = false;
      G.scene.add(p.im);
    }
    this.fleet = parts;
    this._m = new THREE.Matrix4(); this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
  },
  updateFleet() {
    if (this.fleetDirty) {                // bomb bay doors moved: refresh the shared door pieces
      this.fleetDirty = false;
      this.template.updateMatrixWorld(true);
      for (const p of this.fleet) p.m.copy(p.src.matrixWorld);
    }
    const M = this._m;
    this.others.forEach((b, i) => {
      const hide = b.done || b.fall;
      for (const p of this.fleet) p.im.setMatrixAt(i, hide ? this._zero : M.multiplyMatrices(b.node.matrixWorld, p.m));
    });
    for (const p of this.fleet) p.im.instanceMatrix.needsUpdate = true;
  },

  gunModel() {
    const g = new THREE.Group();
    const dark = this.mat(0x1a1a1a, { metalness: 0.6, roughness: 0.4 });
    for (const x of [-0.11, 0.11]) {
      const b = new THREE.Mesh(G.Models.cyl(0.022, 0.022, 1.25, 8), dark); b.position.set(x, 0, -1.05); g.add(b);
      const jacket = new THREE.Mesh(G.Models.cyl(0.04, 0.04, 0.5, 8), dark); jacket.position.set(x, 0, -0.7); g.add(jacket);
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.38), dark); r.position.set(x, -0.02, -0.25); g.add(r);
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.03), this.mat(0x5a3a20)); h.position.set(x, -0.08, -0.04); g.add(h);
    }
    const sight = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.005, 6, 20), this.mat(0x111111)); sight.position.set(0, 0.07, -0.4); g.add(sight);
    g.scale.setScalar(1 / this.S);
    return g;
  },

  placeCrew() {
    for (const c of this.crew) {
      const st = c.st, P = c.mesh.userData.parts;
      const here = this.you.station === st;
      c.mesh.visible = !c.out;
      const [sx, sz] = here ? this.asideSpot(st) : st.stand;
      const Z = this.zoneAt(sx, sz);
      c.mesh.position.set(sx, Z ? Z.floor : -0.7, sz);
      let face = here ? 0 : (st.face !== undefined ? st.face : st.yaw0);
      if (here && st.id === 'tail') face = 180;
      c.mesh.rotation.set(0, face * G.DEG, 0);
      c.mesh.scale.set(1 / this.S, (Z && Z.crawl ? 0.55 : 1) / this.S, 1 / this.S);
      P.legs.forEach(l => (l.rotation.x = 0)); P.arms.forEach(a => (a.rotation.x = st.noGun && !here ? -0.9 : -0.4));
      if (st.sit !== undefined && !here) { this.sitPose(c.mesh, -1.0); c.mesh.position.y = st.sit + 0.03 - this.HIP / this.S; }   // bombardier sits at the chin gun
      if (st.id === 'ball' && !here) c.mesh.visible = false;           // he's curled up down inside the ball
      if (st.id === 'top' && !here) c.mesh.position.y += 0.25;         // standing on the step, head up in the dome
    }
  },
  asideSpot(st) {
    const spots = { nose: [0.42, -8.6], nav: [0.42, -9.4], top: [0.4, -3.1], radio: [0.45, 3.1], ball: [0.45, 3.85], lwaist: [0.35, 7.1], rwaist: [-0.35, 7.1], tail: [0, 9.3] };
    return spots[st.id];
  },

  stop() {
    this.stopDrone();
    document.getElementById('raidStart').classList.add('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
    G.renderer.domElement.style.cursor = '';
    if (G.camera.parent) G.camera.parent.remove(G.camera);
    G.camera.scale.setScalar(1);
    G.Game.mode = 'jet';
  },

  // ---------------------------------------------------------------
  //  INPUT
  // ---------------------------------------------------------------
  atGun() { return !!(this.you && this.you.station && !this.you.station.noGun && !this.bail); },
  hookInput() {
    if (this.inputReady) return;
    this.inputReady = true;
    const on = () => G.Game.mode === 'bomber' && G.Game.state === 'playing';
    window.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      if (!on() || this.atGun() || this.bail) return;
      if (document.pointerLockElement || this.mouse.right) {
        const k = document.pointerLockElement ? 0.0025 : 0.005;
        this.you.yaw -= e.movementX * k;
        this.you.pitch = G.clamp(this.you.pitch - e.movementY * k, -1.3, 1.3);
      }
    });
    window.addEventListener('mousedown', (e) => {
      if (!on()) return;
      if (e.target && e.target.id === 'raidStart') return;
      if (e.button === 2) this.mouse.right = true;
      if (e.button !== 0) return;
      if (this.atGun()) this.mouse.down = true;
      else if (!this.bail && !document.pointerLockElement && G.renderer.domElement.requestPointerLock) G.renderer.domElement.requestPointerLock();
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.down = false; if (e.button === 2) this.mouse.right = false; });
    window.addEventListener('contextmenu', (e) => { if (G.Game.mode === 'bomber') e.preventDefault(); });
    document.getElementById('raidStart').addEventListener('click', () => { this.startBattle(); });
  },

  onKey(code) {
    if (code === 'KeyE') this.interact();
    if (code === 'Enter' && this.atGun() && !this.battle.started) this.startBattle();
    if (code === 'KeyM') this.showMap = !this.showMap;
  },

  interact() {
    const Y = this.you;
    if (this.bail) return;
    if (Y.station) {           // leave the station
      const st = Y.station;
      if (st.id === 'ball' && this.goingDown && this.ballJam) {
        G.bigMessage('THE BALL TURRET IS JAMMED!', 2, '#ff4040');
        G.feed('The turret won\'t turn to the exit... you\'re stuck!', '#ff6060');
        return;
      }
      Y.station = null;
      [Y.x, Y.z] = st.id === 'ball' ? [0, 3.85] : st.stand;
      const Z = this.zoneAt(Y.x, Y.z); if (Z) Y.fy = Z.floor;
      Y.yaw = (st.yaw0 || 0) * G.DEG; Y.pitch = 0;
      this.placeCrew();
      G.renderer.domElement.style.cursor = '';
      G.feed('You left the ' + st.name, '#9bb3d0');
      return;
    }
    if (this.goingDown) {
      const ex = this.exitHere();
      if (ex) { this.jump(ex); return; }
      if (this.nearStation()) G.feed('No time for that - get to the BOMB BAY or the ESCAPE HATCH and JUMP!', '#ff6060');
      return;
    }
    const near = this.nearStation();
    if (!near) return;
    if (near.pilot) { G.feed('The pilots are flying the plane - their seats aren\'t for you!', '#ffb02e'); return; }
    if (near.noGun) { this.useDesk(near); return; }
    Y.station = near;
    if (document.pointerLockElement) document.exitPointerLock();
    this.viewYaw = near.yaw0 * G.DEG; this.viewPitch = G.clamp(0, near.pMin, near.pMax) * G.DEG;
    if (near.id === 'ball') this.viewPitch = -25 * G.DEG;
    if (near.id === 'top') this.viewPitch = 12 * G.DEG;
    this.aimYaw = this.viewYaw; this.aimPitch = this.viewPitch;
    this.mouse.x = innerWidth / 2; this.mouse.y = innerHeight / 2;
    this.placeCrew();
    G.feed('You took the ' + near.name + '. The ' + near.crew.toLowerCase() + ' moved aside.', '#3dff6e');
    if (!this.battle.started) G.radio('PILOT', 'Good, you\'re on the ' + near.name.toLowerCase() + '. Press START (or ENTER) when you\'re ready.', 4);
  },

  nearStation() {
    const Y = this.you;
    let best = null, bd = 0.85;
    for (const st of this.STATIONS) {
      const d = Math.hypot(Y.x - st.stand[0], Y.z - st.stand[1]);
      if (d < bd) { bd = d; best = st; }
    }
    if (!best && Y.z < -4.2 && Y.z > -5.0 && Y.fy > -0.65) return { pilot: true, name: 'PILOTS' };
    return best;
  },
  // where can you jump out from right now?
  exitHere() {
    const Y = this.you, Z = this.zoneAt(Y.x, Y.z);
    if (!Z) return null;
    if (Z.name.startsWith('Bomb bay') && this.doorOpen > 0.6) return 'bay';
    if (Z.name.startsWith('Escape') || (Z.name.startsWith('Crawlway under') && Y.z > -5.6)) return 'hatch';
    return null;
  },

  useDesk(st) {
    if (st.id === 'radio') {
      if (!this.battle.started) { G.radio('RADIO', 'All quiet on the radio. The escorts are with us.', 4); return; }
      if (this.radioCool > 0) { G.feed('The escorts are already on their way (' + Math.ceil(this.radioCool) + 's)', '#ffb02e'); return; }
      this.radioCool = 45; this.callT = 25;
      G.radio('RADIO', 'Little friends, this is Fortress. Fighters hitting our box! Need help!', 4);
      setTimeout(() => G.radio('ESCORT LEAD', 'Roger, big friend. Coming down on them now!', 3), 2500);
    } else {
      this.showMap = !this.showMap;
      G.feed(this.showMap ? 'Navigator\'s map ON (M)' : 'Map OFF', '#9bb3d0');
    }
  },

  // ---------------------------------------------------------------
  //  BATTLE
  // ---------------------------------------------------------------
  startBattle() {
    if (this.battle.started) return;
    this.battle.started = true;
    this.battle.startT = this.t;
    // flak will get several of the OTHER bombers - never yours
    this.flakPlan = [this.t + G.rand(10, 25), this.t + G.rand(40, 70), this.t + G.rand(95, 130)];
    if (Math.random() < 0.6) this.flakPlan.push(this.t + G.rand(85, 115));
    this.flakPlan.sort((a, b) => a - b);
    document.getElementById('raidStart').classList.add('hidden');
    G.radio('TAIL GUNNER', 'BANDITS! Lots of them, coming in high! Here they come!', 4);
    G.Audio.speak('Bandits', 'betty', true);
  },
  progress() { return this.battle.started ? G.clamp((this.t - this.battle.startT) / this.ROUTE, 0, 1) : 0; },

  spawnEnemy() {
    const b = this.battle;
    b.spawned++;
    const a = Math.random() * Math.PI * 2;
    const p = this.formPos.clone().add(new THREE.Vector3(Math.cos(a) * 4500, G.rand(400, 1500), Math.sin(a) * 4500 - 1500));
    const m = this.fighterModel(true); G.scene.add(m);
    const e = { mesh: m, pos: p, dir: this.formPos.clone().sub(p).normalize(), speed: 185, hp: 90, alive: true, state: 'inbound', target: null, attackDir: null, gunCool: 0, t: 0, ph: Math.random() * 6, jinkT: 0, jinkV: new THREE.Vector3(), name: 'Enemy fighter' };
    this.pickTarget(e);
    this.enemies.push(e);
  },

  pickTarget(e) {
    const alive = this.bombers.filter(b => b.alive);
    if (!alive.length) return;
    // they like to finish off bombers that are already smoking
    const hurt = alive.filter(b => !b.isPlayer && b.hp < 75);
    e.target = Math.random() < 0.2 && this.me.alive ? this.me : (hurt.length && Math.random() < 0.6 ? G.pick(hurt) : G.pick(alive));
    // classic attacks: head-on from 12 o'clock high (the most feared!), from the sides, from behind
    const dirs = [[0, 0.3, -1], [0, 0.3, -1], [0.4, 0.35, -0.9], [-0.4, 0.35, -0.9], [1, 0.1, -0.2], [-1, 0.1, -0.2], [0, 0.2, 1], [0.5, -0.3, 0.8], [-0.5, -0.3, 0.8], [0, -0.6, -0.8]];
    e.attackDir = new THREE.Vector3(...G.pick(dirs)).normalize();
    e.state = 'inbound';
  },

  update(dt) {
    this.t += dt;
    G.Game.missionTime += dt;
    this.formPos.z -= this.SPEED * dt;
    for (const b of this.bombers) {
      if (b.done) continue;
      if (b.fall) { this.updateFalling(b, dt); continue; }
      const bob = new THREE.Vector3(Math.sin(this.t * 0.7 + b.bob) * 1.2, Math.sin(this.t * 0.5 + b.bob * 2) * 1.0, Math.sin(this.t * 0.3 + b.bob) * 2);
      if (b.isPlayer) bob.multiplyScalar(0.3);
      b.pos.copy(this.formPos).add(b.slot).add(bob);
      b.node.position.copy(b.pos);
      b.node.rotation.set(Math.sin(this.t * 0.6 + b.bob) * 0.01, 0, Math.sin(this.t * 0.4 + b.bob) * 0.02);
      b.node.updateMatrixWorld(true);
      if (b.isPlayer) for (const p of b.node.userData.props) p.rotation.z += dt * 30;
      const eng = (b.isPlayer ? b.node : this.template).userData.engines;
      if (b.hp < 55 && Math.random() < dt * 20) G.World.smoke.spawn(b.node.localToWorld(eng[b.hp < 30 ? 1 : 2].clone()), new THREE.Vector3(0, 2, 20), 5, 4, [0.15, 0.15, 0.15]);
      if (b.hp < 30 && Math.random() < dt * 20) G.World.fire.spawn(b.node.localToWorld(eng[1].clone()), new THREE.Vector3(0, 0, 10), 3, 0.25, [1, 0.5, 0.15]);
    }
    // bomb bay doors
    const d0 = this.doorOpen;
    this.doorOpen = G.clamp(this.doorOpen + Math.sign(this.doorTarget - this.doorOpen) * dt * 0.6, 0, 1);
    if (Math.abs(this.doorOpen - this.doorTarget) < 0.01) this.doorOpen = this.doorTarget;
    if (this.doorOpen !== d0) { this.setDoors(this.me.mesh, this.doorOpen); this.setDoors(this.template, this.goingDown ? 0 : this.doorOpen); this.fleetDirty = true; }
    this.updateFleet();

    // ---- battle flow ----
    const B = this.battle;
    if (B.started && !B.over) {
      const p = this.progress();
      const active = this.enemies.filter(e => e.alive && e.state !== 'leave').length;
      B.spawnT -= dt;
      if (!B.retreat && active < 12 && B.spawned < B.total && B.spawnT <= 0) { this.spawnEnemy(); B.spawnT = G.rand(1.0, 3.0); }
      const killed = B.kills.you + B.kills.crew + B.kills.escort + B.kills.formation;
      if (!B.retreat && (killed >= B.total * 0.6 || this.t - B.startT > this.ROUTE)) {
        B.retreat = true;
        for (const e of this.enemies) if (e.alive) e.state = 'leave';
        G.radio('PILOT', killed >= B.total * 0.6 ? 'They\'re breaking off! We shot down too many of them! Great shooting, crew!' : 'The fighters are low on fuel and turning back! Hang in there!', 5);
      }
      // the bomb run
      if (!this.bombsDropped && !this.goingDown) {
        if (p >= 0.52 && this.doorTarget === 0) { this.doorTarget = 1; G.radio('BOMBARDIER', 'Bomb bay doors coming open. Target dead ahead. Steady... steady...', 5); G.Audio.clunk(); }
        if (p >= 0.6) this.dropBombs();
      }
      if (this.bombsDropped && !this.goingDown && this.doorTarget === 1 && this.t > this.bombT + 9) { this.doorTarget = 0; G.Audio.clunk(); }
      if (B.retreat && this.bombsDropped && !this.goingDown && !this.enemies.some(e => e.alive && e.pos.distanceTo(this.formPos) < 6000)) this.finish(true);
      if (this.flakPlan.length && this.t >= this.flakPlan[0]) { this.flakPlan.shift(); this.flakKill(); }
    }
    this.radioCool = Math.max(0, this.radioCool - dt);
    this.callT = Math.max(0, this.callT - dt);

    this.updateFlak(dt);
    this.updateEnemies(dt);
    this.updateEscorts(dt);
    this.updateGunners(dt);
    if (this.goingDown) this.updateGoingDown(dt);
    if (this.bail) this.updateBail(dt); else this.updateYou(dt);
    this.updateBullets(dt);
    this.updateBombs(dt);
    this.updateDebris(dt);
    for (const c of this.chutes) { c.mesh.position.y += c.vy * dt; c.mesh.position.z += c.vz * dt; }

    const camWorld = G.camera.getWorldPosition(new THREE.Vector3());
    G.World.update(dt, camWorld);
    this.updateDrone();
    document.getElementById('raidStart').classList.toggle('hidden', !(this.atGun() && !B.started));
  },

  // ---------------------------------------------------------------
  //  FLAK: black puffs bursting all over the sky
  // ---------------------------------------------------------------
  flakBurst(old) {
    let p;
    const ref = this.me.pos.lengthSq() ? this.me.pos : this.formPos;
    for (let tries = 0; tries < 5; tries++) {
      p = this.formPos.clone().add(new THREE.Vector3(G.rand(-1100, 1100), G.rand(-350, 450), G.rand(old ? -500 : -1700, old ? 2200 : 900)));
      if (p.distanceTo(ref) > 60) break;
    }
    if (!old) G.World.fire.spawn(p, new THREE.Vector3(), G.rand(14, 24), 0.22, [1, 0.75, 0.35]);
    const n = this.gq === 0 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const q = p.clone().add(new THREE.Vector3(G.rand(-7, 7), G.rand(-5, 5), G.rand(-7, 7)));
      G.World.smoke.spawn(q, new THREE.Vector3(G.rand(-1, 1), G.rand(0, 1), G.rand(-1, 1)), G.rand(18, 30), old ? G.rand(3, 12) : G.rand(9, 14), [0.06, 0.06, 0.06]);
    }
    if (!old) {
      const d = p.distanceTo(ref);
      if (d < 700) { G.Audio.burst(130, 0.9, 0.5 * (1 - d / 700)); this.shake = Math.max(this.shake, 0.6 * (1 - d / 700)); }
    }
    return p;
  },
  updateFlak(dt) {
    const p = this.progress();
    const near = 1 + 1.3 * Math.exp(-Math.pow((p - 0.6) / 0.18, 2));      // thickest over the target
    const rate = ([5, 10, 16, 20][this.gq] || 10) * near;
    this.flakT -= dt * rate;
    while (this.flakT <= 0) { this.flakT += G.rand(0.5, 1.5); this.flakBurst(false); }
    this.shake = Math.max(0, this.shake - dt * 1.5);
  },
  flakKill() {
    // pick one of the bombers near you so you can SEE it happen
    const cand = this.others.filter(b => b.alive).sort((a, b) => a.pos.distanceTo(this.me.pos) - b.pos.distanceTo(this.me.pos)).slice(1, 10);
    if (!cand.length) return;
    const b = G.pick(cand);
    for (let i = 0; i < 3; i++) G.World.fire.spawn(b.pos.clone().add(new THREE.Vector3(G.rand(-8, 8), G.rand(-4, 4), G.rand(-8, 8))), new THREE.Vector3(), 40, 0.5, [1, 0.6, 0.2]);
    G.World.smoke.spawn(b.pos.clone(), new THREE.Vector3(), 45, 12, [0.05, 0.05, 0.05]);
    G.Audio.explosion(b.pos.distanceTo(this.me.pos));
    b.hp = 0; this.downBomber(b);
    G.bigMessage('FLAK HIT ' + b.name.toUpperCase() + '!', 3, '#ff6040');
    const side = this.me.node.worldToLocal(b.pos.clone()).x < 0 ? 'left' : 'right';
    G.radio('WAIST GUNNER', 'Direct flak hit on the bomber off our ' + side + '! Come on, get out, get out!', 5);
  },

  // ---------------------------------------------------------------
  //  BOMBS: at 60% of the route every bomber drops its load
  // ---------------------------------------------------------------
  makeBombs() {
    const n = this.others.length * 8;
    this.bombIM = new THREE.InstancedMesh(G.Models.cyl(0.17 * this.S, 0.14 * this.S, 1.3 * this.S, 8), this.mat(0x3e3e30), n);
    this.bombIM.frustumCulled = false;
    for (let i = 0; i < n; i++) this.bombIM.setMatrixAt(i, this._zero);
    G.scene.add(this.bombIM);
    this.bombsAI = [];
    this.bombsMine = [];
  },
  dropBombs() {
    this.bombsDropped = true; this.bombT = this.t;
    const id = this.runId;
    G.radio('BOMBARDIER', 'BOMBS AWAY! Bomb bay doors closing. Let\'s go home!', 4);
    G.bigMessage('BOMBS AWAY!', 3, '#f0b040');
    // yours: the bombs in the bay really fall out through the doors
    this.bayBombs.forEach((m, i) => setTimeout(() => {
      if (G.Game.mode !== 'bomber' || !m.parent || this.runId !== id) return;
      G.scene.attach(m);
      this.bombsMine.push({ mesh: m, vel: new THREE.Vector3(0, -2, -this.SPEED) });
      if (i % 4 === 0) G.Audio.clunk();
    }, 200 + i * 110));
    let k = 0;
    this.others.forEach((b) => {
      if (!b.alive) return;
      for (let j = 0; j < 8; j++) this.bombsAI.push({ i: k++, b, delay: 0.2 + j * 0.25 + Math.random() * 0.3, pos: null, vel: null });
    });
  },
  updateBombs(dt) {
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), fwd = new THREE.Vector3(0, 0, -1);
    let dirty = false;
    for (const bb of this.bombsAI) {
      if (bb.dead) continue;
      if (!bb.pos) {
        bb.delay -= dt; if (bb.delay > 0) continue;
        bb.pos = bb.b.pos.clone().add(new THREE.Vector3(G.rand(-0.6, 0.6), -1.2, G.rand(-2, 1.5)).multiplyScalar(this.S));
        bb.vel = new THREE.Vector3(0, -2, -this.SPEED);
      }
      bb.vel.y -= 9.81 * dt; bb.vel.z *= 1 - 0.02 * dt;
      bb.pos.addScaledVector(bb.vel, dt);
      Q.setFromUnitVectors(fwd, V.copy(bb.vel).normalize());
      M.compose(bb.pos, Q, one); this.bombIM.setMatrixAt(bb.i, M); dirty = true;
      if (bb.pos.y < G.groundHeight(bb.pos.x, bb.pos.z)) {
        bb.dead = true; this.bombIM.setMatrixAt(bb.i, this._zero);
        if (bb.i % 5 === 0) G.World.explode(bb.pos.clone(), 2.5, { ground: true });
      }
    }
    if (dirty) this.bombIM.instanceMatrix.needsUpdate = true;
    for (const bm of this.bombsMine) {
      if (bm.dead) continue;
      bm.vel.y -= 9.81 * dt;
      bm.mesh.position.addScaledVector(bm.vel, dt);
      bm.mesh.quaternion.slerp(Q.setFromUnitVectors(fwd, V.copy(bm.vel).normalize()), Math.min(1, dt));
      if (bm.mesh.position.y < G.groundHeight(bm.mesh.position.x, bm.mesh.position.z)) { bm.dead = true; bm.mesh.visible = false; G.World.explode(bm.mesh.position.clone(), 2.5, { ground: true }); }
    }
  },

  // ---------------------------------------------------------------
  //  BOMBERS GOING DOWN - every one is different
  // ---------------------------------------------------------------
  damageBomber(b, dmg) {
    if (!b.alive) return;
    if (b.isPlayer) dmg *= Math.max(0.15, 1 - this.battle.kills.you * 0.08);    // shoot lots of them down = they hurt you less
    b.hp -= dmg;
    if (b.isPlayer && Math.random() < 0.15) G.Audio.burst(600, 0.15, 0.25);
    if (b.hp <= 0) this.downBomber(b);
  },
  downBomber(b) {
    b.alive = false;
    // what broke? engines on fire (most), a piece of wing, the tail fin, or (rarely) the whole tail
    const r = Math.random();
    let type = r < 0.45 ? 'engines' : r < 0.67 ? 'wing' : r < 0.89 ? 'fin' : 'tail';
    if (b.isPlayer) type = Math.random() < 0.7 ? 'engines' : 'fin';      // yours stays upright so you can get out
    if (!b.isPlayer) {
      // swap the shared instance for a real model so pieces can come off
      const w = this.bomberModel(false);
      w.scale.setScalar(this.S);
      w.position.copy(b.node.position); w.quaternion.copy(b.node.quaternion);
      G.scene.add(w);
      b.node = w; b.mesh = w;
    }
    const side = b.slot.x !== 0 ? Math.sign(b.slot.x) : (Math.random() < 0.5 ? -1 : 1);
    const dead = [Math.floor(Math.random() * 4)];
    if (Math.random() < 0.55) dead.push((dead[0] + 1 + Math.floor(Math.random() * 3)) % 4);
    b.fall = { t: 0, type, side, dead, vel: new THREE.Vector3(0, 0, -this.SPEED), yaw: 0, pitch: 0, roll: 0, chutes: 0, maxChutes: type === 'tail' ? Math.floor(G.rand(0, 3)) : Math.floor(G.rand(3, 10)), broke: false, h: this.SPEED };
    if (type === 'wing') { b.fall.wingSide = Math.random() < 0.5 ? 0 : 1; b.fall.dead = [b.fall.wingSide === 0 ? 0 : 3]; }
    G.World.fire.spawn(b.pos.clone(), new THREE.Vector3(), 12, 0.4, [1, 0.6, 0.2]);
    if (b.isPlayer) this.startGoingDown();
    else {
      this.battle.bombersLost++;
      const what = { engines: 'is on fire and dropping out of formation', wing: 'lost part of a wing', fin: 'lost its tail fin', tail: 'had its WHOLE TAIL shot off - she\'s spinning in' }[type];
      G.feed(b.name + ' ' + what + '!', '#ff6060');
    }
  },
  breakOff(b, piece) {
    // a piece tears off and tumbles down on its own
    if (!piece || !piece.parent) return;
    piece.updateMatrixWorld(true);
    G.scene.attach(piece);
    this.debris.push({ mesh: piece, vel: b.fall.vel.clone().add(new THREE.Vector3(G.rand(-6, 6), G.rand(-4, 2), G.rand(3, 10))), spin: new THREE.Vector3(G.rand(-2, 2), G.rand(-2, 2), G.rand(-2, 2)), t: 0 });
    const wp = piece.getWorldPosition(new THREE.Vector3());
    G.World.fire.spawn(wp, new THREE.Vector3(), 14, 0.5, [1, 0.6, 0.2]);
    G.World.explode(wp, 1.2);
  },
  updateFalling(b, dt) {
    const f = b.fall, n = b.node, U = n.userData;
    f.t += dt;
    const L = (a, t, k) => a + (t - a) * Math.min(1, dt * k);
    if (!f.broke && f.t > 0.3) {
      f.broke = true;
      if (f.type === 'wing') this.breakOff(b, U.outer[f.wingSide]);
      if (f.type === 'fin') this.breakOff(b, U.fin);
      if (f.type === 'tail') this.breakOff(b, U.tail);
    }
    let vyT, rollT = f.roll, pitchT = -0.06, drift = 6;
    const mine = b.isPlayer;
    if (f.type === 'engines') {
      // upright, sliding slowly out of the formation, losing height
      rollT = f.side * 0.08; pitchT = -0.07; vyT = -Math.min(mine ? 55 : 28, 3 + f.t * (mine ? 1.2 : 0.5)); f.h = L(f.h, this.SPEED * 0.82, 0.3);
    } else if (f.type === 'fin') {
      // no fin: the tail wanders left and right
      f.yaw += Math.sin(f.t * 0.8) * 0.12 * dt; rollT = Math.sin(f.t * 0.6) * 0.1; pitchT = -0.1;
      vyT = -Math.min(mine ? 55 : 35, 4 + f.t * (mine ? 1.2 : 0.7)); f.h = L(f.h, this.SPEED * 0.8, 0.3);
    } else if (f.type === 'wing') {
      // one wing short: rolls toward the broken side and spirals down
      const s = f.wingSide === 0 ? -1 : 1;
      rollT = s * Math.min(1.4, 0.15 + f.t * 0.09); f.yaw -= s * Math.abs(f.roll) * 0.18 * dt; pitchT = -0.3;
      vyT = -Math.min(70, 8 + f.t * 1.8); f.h = L(f.h, this.SPEED * 0.9, 0.3); drift = 0;
    } else {
      // whole tail gone: out of control, spiralling straight down
      f.roll += f.side * 1.1 * dt; rollT = f.roll; f.yaw -= f.side * 0.6 * dt; pitchT = -1.15;
      vyT = -Math.min(95, 15 + f.t * 5); f.h = L(f.h, 35, 0.5); drift = 0;
    }
    if (f.type !== 'tail') f.roll = L(f.roll, rollT, 0.8);
    f.pitch = L(f.pitch, pitchT, f.type === 'tail' ? 1.2 : 0.4);
    const fwd = new THREE.Vector3(-Math.sin(f.yaw), 0, -Math.cos(f.yaw));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const dr = f.side * drift * Math.min(1, f.t / 8);
    f.vel.x = fwd.x * f.h + right.x * dr;
    f.vel.z = fwd.z * f.h + right.z * dr;
    f.vel.y = L(f.vel.y, vyT, 0.6);
    b.pos.addScaledVector(f.vel, dt);
    n.position.copy(b.pos);
    n.rotation.set(f.pitch, f.yaw, f.roll, 'YXZ');
    n.updateMatrixWorld(true);
    // props: dead engines stop, the others keep turning
    U.props.forEach((p, i) => { if (p && !f.dead.includes(i)) p.rotation.z += dt * 30; });
    // smoke trails from the dead engines, and smoke from the break
    for (const i of f.dead) {
      if (f.type === 'wing' && (i === 0 || i === 3)) continue;
      if (Math.random() < dt * 30) G.World.smoke.spawn(n.localToWorld(U.engines[i].clone()), new THREE.Vector3(G.rand(-1, 1), 1, 0), G.rand(6, 9), G.rand(5, 8), [0.1, 0.1, 0.1]);
      if (Math.random() < dt * 12) G.World.fire.spawn(n.localToWorld(U.engines[i].clone().add(new THREE.Vector3(0, 0, 1))), new THREE.Vector3(), 3.5, 0.3, [1, 0.5, 0.15]);
    }
    const brk = f.type === 'wing' ? new THREE.Vector3(f.wingSide === 0 ? -7.5 : 7.5, -0.4, 1.5) : f.type === 'tail' ? new THREE.Vector3(0, 0, 6.5) : f.type === 'fin' ? new THREE.Vector3(0, 1.0, 8) : null;
    if (brk && Math.random() < dt * 25) G.World.smoke.spawn(n.localToWorld(brk.clone()), new THREE.Vector3(), G.rand(5, 8), G.rand(4, 7), [0.12, 0.12, 0.12]);
    // other crews bail out
    if (!mine && f.t > 3 && f.chutes < f.maxChutes && Math.random() < dt * 0.9) {
      f.chutes++;
      const c = new THREE.Mesh(new THREE.SphereGeometry(3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), this.mat(0xf0f0e8));
      c.position.copy(b.pos).add(new THREE.Vector3(G.rand(-5, 5), -8, G.rand(-5, 5))); G.scene.add(c);
      this.chutes.push({ mesh: c, vy: -6, vz: -this.SPEED * 0.1 });
    }
    if (b.pos.y < G.groundHeight(b.pos.x, b.pos.z) + 5) {
      G.World.explode(b.pos.clone(), 3.5, { ground: true });
      n.visible = false; b.fall = null; b.done = true;
      if (mine && !this.bail) this.finish(false, this.you.station && this.you.station.id === 'ball' && this.ballJam
        ? 'The ball turret jammed and you were trapped inside when the bomber crashed.'
        : 'You didn\'t get out in time. Next time, get to the bomb bay or the escape hatch and JUMP!');
    }
  },
  updateDebris(dt) {
    for (const d of this.debris) {
      if (d.dead) continue;
      d.t += dt;
      d.vel.y -= 9.81 * dt * 0.7; d.vel.multiplyScalar(1 - 0.08 * dt);
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.spin.x * dt; d.mesh.rotation.y += d.spin.y * dt; d.mesh.rotation.z += d.spin.z * dt;
      if (Math.random() < dt * 15) G.World.smoke.spawn(d.mesh.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(), 5, 4, [0.12, 0.12, 0.12]);
      if (d.mesh.position.y < G.groundHeight(d.mesh.position.x, d.mesh.position.z)) { d.dead = true; d.mesh.visible = false; }
    }
  },

  // ---------------------------------------------------------------
  //  YOUR BOMBER IS GOING DOWN: bail out!
  // ---------------------------------------------------------------
  startGoingDown() {
    this.goingDown = true;
    this.ballJam = Math.random() < 0.25;
    this.doorTarget = 1;                 // the bomb bay doors drop open so you can jump
    this.crewBailT = 4;
    G.radio('PILOT', 'We\'re hit bad! We can\'t hold her! BAIL OUT! BAIL OUT! Everybody out through the bomb bay or the forward hatch!', 6);
    G.bigMessage('BAIL OUT!', 4, '#ff4040');
    G.Audio.speak('Bail out! Bail out!', 'betty', true);
    if (this.ballJam) setTimeout(() => { if (this.goingDown && G.Game.mode === 'bomber') G.radio('WAIST GUNNER', 'The ball turret is JAMMED! It won\'t turn to the hatch!', 4); }, 3000);
  },
  updateGoingDown(dt) {
    this.alarmT -= dt;
    if (this.alarmT <= 0) { this.alarmT = 0.5; G.Audio.tone(880, 0.25, 0.07, 'square'); }        // the bail-out bell
    this.hatch.rotation.x = G.lerp(this.hatch.rotation.x, 1.6, Math.min(1, dt * 2));          // escape hatch drops open
    this.shake = Math.max(this.shake, 0.25);
    // your crewmates jump one by one (the ball gunner can't if it's jammed)
    this.crewBailT -= dt;
    if (this.crewBailT <= 0) {
      this.crewBailT = G.rand(2.5, 4.5);
      const left = this.crew.filter(c => !c.out && !(c.st.id === 'ball' && this.ballJam) && this.you.station !== c.st);
      if (left.length) {
        const c = G.pick(left);
        c.out = true; c.mesh.visible = false;
        G.feed('The ' + c.st.crew.toLowerCase() + ' bailed out!', '#9fd0ff');
        const ch = new THREE.Mesh(new THREE.SphereGeometry(3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), this.mat(0xf0f0e8));
        ch.position.copy(this.me.pos).add(new THREE.Vector3(G.rand(-6, 6), -15, G.rand(5, 20))); G.scene.add(ch);
        this.chutes.push({ mesh: ch, vy: -6, vz: -this.SPEED * 0.1 });
      }
    }
  },
  jump(where) {
    const cam = G.camera;
    cam.updateMatrixWorld(true);
    const pos = cam.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -2.5, 0));
    if (document.pointerLockElement) document.exitPointerLock();
    G.scene.attach(cam);
    cam.scale.setScalar(1);
    cam.position.copy(pos);
    this.gun.visible = false;
    this.bail = { t: 0, pos, vel: this.me.fall ? this.me.fall.vel.clone().add(new THREE.Vector3(0, -4, 0)) : new THREE.Vector3(0, -4, -this.SPEED), chute: null };
    G.feed(where === 'bay' ? 'You jumped out of the bomb bay!' : 'You dropped through the escape hatch!', '#3dff6e');
    G.Audio.burst(400, 1.5, 0.4);
  },
  updateBail(dt) {
    const B = this.bail, cam = G.camera;
    B.t += dt;
    if (!B.chute) {
      B.vel.y -= 9.81 * dt; B.vel.x *= 1 - 0.6 * dt; B.vel.z *= 1 - 0.6 * dt;
      if (B.t > 3) {
        B.chute = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.mat(0xf2f0e6, { side: THREE.DoubleSide }));
        G.scene.add(B.chute);
        G.Audio.burst(300, 0.6, 0.5);
        G.bigMessage('SUCCESSFULLY BAILED OUT OVER ENEMY TERRITORY', 5, '#3dff6e');
        const id = this.runId;
        setTimeout(() => { if (G.Game.mode === 'bomber' && this.runId === id) this.finish('bailed'); }, 5500);
      }
    } else {
      B.vel.lerp(new THREE.Vector3(0, -6, 0), Math.min(1, dt * 1.5));
    }
    B.pos.addScaledVector(B.vel, dt);
    cam.position.copy(B.pos);
    if (B.chute) B.chute.position.copy(B.pos).add(new THREE.Vector3(0, 7, 0));
    // watch your bomber go down (until it's gone), then look out over the formation
    const look = this.me.done ? this.formPos.clone() : this.me.pos.clone();
    cam.up.set(0, 1, 0);
    cam.lookAt(look);
  },

  updateEnemies(dt) {
    for (const e of this.enemies) {
      if (!e.alive) {
        if (e.mesh.visible) {
          e.vel = e.vel || e.dir.clone().multiplyScalar(e.speed);
          e.vel.y -= 9.81 * dt; e.pos.addScaledVector(e.vel, dt);
          e.mesh.position.copy(e.pos); e.mesh.rotation.z += dt * 4;
          if (Math.random() < dt * 25) G.World.smoke.spawn(e.pos, new THREE.Vector3(), 6, 4, [0.1, 0.1, 0.1]);
          if (Math.random() < dt * 25) G.World.fire.spawn(e.pos, new THREE.Vector3(), 3, 0.3, [1, 0.5, 0.1]);
          if (e.pos.y < G.groundHeight(e.pos.x, e.pos.z) + 3) { G.World.explode(e.pos.clone(), 1.2, { ground: true }); e.mesh.visible = false; }
        }
        continue;
      }
      e.t += dt; e.gunCool -= dt; e.jinkT -= dt;
      if (!e.target || !e.target.alive) this.pickTarget(e);
      const T = e.target;
      let want;
      if (e.state === 'leave') {
        want = e.pos.clone().sub(this.formPos).setY(0).normalize().add(new THREE.Vector3(0, 0.3, 0)).normalize();
        if (e.pos.distanceTo(this.formPos) > 7000) { e.alive = false; e.mesh.visible = false; G.scene.remove(e.mesh); continue; }
      } else if (!T) {
        want = e.dir;
      } else if (e.state === 'inbound') {
        want = T.pos.clone().addScaledVector(e.attackDir, 1700).sub(e.pos);
        if (want.length() < 450) e.state = 'attack';
        want.normalize();
        // weave on the way in so they're hard to hit
        const side = new THREE.Vector3().crossVectors(want, new THREE.Vector3(0, 1, 0)).normalize();
        want.addScaledVector(side, Math.sin(e.t * 1.7 + e.ph) * 0.3).normalize();
      } else if (e.state === 'attack') {
        const d = T.pos.distanceTo(e.pos);
        want = T.pos.clone().add(new THREE.Vector3(0, 0, -this.SPEED * d / 1000)).sub(e.pos).normalize();   // proper lead
        const ang = Math.acos(G.clamp(want.dot(e.dir), -1, 1));
        if (d < 950 && ang < 0.12 && e.gunCool <= 0) {
          e.gunCool = 0.07;
          const dir = e.dir.clone().add(new THREE.Vector3(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)).multiplyScalar(0.028)).normalize();
          this.fire(e.pos.clone().addScaledVector(e.dir, 5), dir, e.dir.clone().multiplyScalar(e.speed), 'red', e);
        }
        if (d < 150) { e.state = 'break'; e.breakT = 2.2; e.breakDir = e.dir.clone().add(new THREE.Vector3(G.rand(-0.6, 0.6), G.rand(-0.9, -0.3), 0)).normalize(); }
      } else if (e.state === 'break') {
        want = e.breakDir; e.breakT -= dt;
        if (e.breakT <= 0) this.pickTarget(e);
      }
      if (e.jinkT > 0) want = want.clone().add(e.jinkV).normalize();           // just got hit: dodge!
      const ang = Math.acos(G.clamp(e.dir.dot(want), -1, 1));
      if (ang > 1e-4) e.dir.lerp(want, Math.min(1, 1.3 * dt / ang)).normalize();
      e.pos.addScaledVector(e.dir, e.speed * dt);
      e.mesh.position.copy(e.pos);
      e.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), e.dir, new THREE.Vector3(0, 1, 0)));
      e.mesh.userData.prop.rotation.z += dt * 40;
      if (e.hp < 25 && Math.random() < dt * 20) G.World.smoke.spawn(e.pos, new THREE.Vector3(), 3, 2, [0.2, 0.2, 0.2]);
    }
  },

  updateEscorts(dt) {
    const formVel = new THREE.Vector3(0, 0, -this.SPEED);
    for (const s of this.escorts) {
      if (!s.alive) continue;
      s.gunCool -= dt;
      if (s.target && (!s.target.alive || s.target.state === 'leave')) s.target = null;
      if (!s.target) {
        // escorts only jump in now and then (they're stretched thin), unless the radio operator calls them
        s.lookT -= dt;
        if (this.callT > 0 || s.lookT <= 0) {
          if (s.lookT <= 0) s.lookT = 8;
          if (this.callT > 0 || Math.random() < 0.12) {
            let bd = this.callT > 0 ? 4000 : 1800;
            for (const e of this.enemies) { if (!e.alive || e.state === 'leave') continue; const d = e.pos.distanceTo(s.pos); if (d < bd) { bd = d; s.target = e; } }
            if (s.target) s.chaseT = this.callT > 0 ? 25 : 10;
          }
        }
      }
      let want;
      if (s.target) { s.chaseT -= dt; if (s.chaseT <= 0) s.target = null; }
      if (s.target) {
        const d = s.target.pos.distanceTo(s.pos);
        want = s.target.pos.clone().addScaledVector(s.target.dir, s.target.speed * d / 700).sub(s.pos).normalize();
        if (d < 420 && Math.acos(G.clamp(want.dot(s.dir), -1, 1)) < 0.08 && s.gunCool <= 0) {
          s.gunCool = this.callT > 0 ? 0.18 : 0.4;
          const dir = s.dir.clone().add(new THREE.Vector3(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)).multiplyScalar(0.05)).normalize();
          this.fire(s.pos.clone().addScaledVector(s.dir, 5), dir, s.dir.clone().multiplyScalar(s.speed), 'blue', s, 'escort');
        }
        s.speed = G.lerp(s.speed, 170, dt);
      } else {
        const w = this.t * 0.3 + s.ph;
        const goal = this.formPos.clone().add(s.slot).add(new THREE.Vector3(Math.sin(w) * 160, Math.sin(w * 1.3) * 30, Math.cos(w) * 110));
        const v = goal.sub(s.pos).multiplyScalar(0.25).add(formVel);
        s.speed = G.lerp(s.speed, G.clamp(v.length(), 90, 190), dt);
        want = v.normalize();
      }
      const ang = Math.acos(G.clamp(s.dir.dot(want), -1, 1));
      if (ang > 1e-4) s.dir.lerp(want, Math.min(1, 1.0 * dt / ang)).normalize();
      s.pos.addScaledVector(s.dir, s.speed * dt);
      s.mesh.position.copy(s.pos);
      const side = new THREE.Vector3().crossVectors(s.dir, new THREE.Vector3(0, 1, 0)).normalize();
      s.bank = G.lerp(s.bank || 0, G.clamp(-want.dot(side) * 3, -1.2, 1.2), dt * 2);
      s.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), s.dir, new THREE.Vector3(0, 1, 0)));
      s.mesh.rotateZ(-s.bank);
      s.mesh.userData.prop.rotation.z += dt * 40;
    }
  },

  // a random enemy (not always the closest!) that this gun can reach
  chooseTarget(gunPos, ok, range) {
    const list = [];
    for (const e of this.enemies) {
      if (!e.alive || e.state === 'leave') continue;
      if (e.pos.distanceTo(gunPos) > range) continue;
      if (ok && !ok(e)) continue;
      list.push(e);
    }
    return list.length ? G.pick(list) : null;
  },

  // your crewmates and the gunners on every other bomber. EVERY turret picks its own random target
  updateGunners(dt) {
    const me = this.me;
    if (me.alive && !this.goingDown) for (const c of this.crew) {
      const st = c.st;
      if (st.noGun || c.out || this.you.station === st) continue;
      c.cool -= dt; c.tgtT -= dt;
      if (c.cool > 0) continue;
      c.cool = 0.13;
      const gunPos = me.node.localToWorld(new THREE.Vector3(...st.cam));
      const good = (e) => e && e.alive && e.state !== 'leave' && e.pos.distanceTo(gunPos) < 1100 && this.inArc(st, e.pos);
      if (!good(c.tgt) || c.tgtT <= 0) { c.tgt = this.chooseTarget(gunPos, (e) => this.inArc(st, e.pos), 1100); c.tgtT = G.rand(2, 4); }
      const T = c.tgt;
      if (T) {
        const d = T.pos.distanceTo(gunPos);
        const aim = T.pos.clone().addScaledVector(T.dir, T.speed * d / 880).add(new THREE.Vector3(0, 0, this.SPEED * d / 880)).sub(gunPos).normalize();
        aim.add(new THREE.Vector3(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)).multiplyScalar(0.025 + d / 1100 * 0.04)).normalize();
        this.fire(gunPos, aim, new THREE.Vector3(0, 0, -this.SPEED), 'blue', c, 'crew');
      }
    }
    // any enemy fighter that can be SEEN gets shot at by the other bombers' turrets
    for (const b of this.others) {
      if (!b.alive) continue;
      for (const gn of b.guns) {
        gn.cool -= dt; gn.tgtT -= dt;
        if (gn.cool > 0) continue;
        gn.cool = 0.6;
        const gp = b.pos.clone().add(gn.off);
        const inSector = (e) => e.pos.clone().sub(gp).normalize().dot(gn.dir) > -0.3;
        if (!gn.tgt || !gn.tgt.alive || gn.tgt.state === 'leave' || gn.tgtT <= 0 || gn.tgt.pos.distanceTo(gp) > 1300 || !inSector(gn.tgt)) {
          gn.tgt = this.chooseTarget(gp, inSector, 1300); gn.tgtT = G.rand(2, 5);
          if (!gn.tgt) { gn.cool = G.rand(0.5, 1); continue; }
        }
        const T = gn.tgt, d = T.pos.distanceTo(gp);
        const aim = T.pos.clone().addScaledVector(T.dir, T.speed * d / 880).add(new THREE.Vector3(0, 0, this.SPEED * d / 880)).sub(gp).normalize();
        aim.add(new THREE.Vector3(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)).multiplyScalar(0.1 + d / 1300 * 0.12)).normalize();
        this.fire(gp, aim, new THREE.Vector3(0, 0, -this.SPEED), 'blue', b, 'formation');
      }
    }
  },

  inArc(st, worldPos) {
    const local = this.me.node.worldToLocal(worldPos.clone()).sub(new THREE.Vector3(...st.cam));
    const yaw = Math.atan2(-local.x, -local.z) / G.DEG;
    const pitch = Math.atan2(local.y, Math.hypot(local.x, local.z)) / G.DEG;
    const dy = ((yaw - st.yaw0 + 540) % 360) - 180;
    return Math.abs(dy) <= st.yawArc && pitch >= st.pMin && pitch <= st.pMax;
  },
  clampArc(st, yaw, pitch) {
    if (st.yawArc < 180) {
      const rel = ((yaw / G.DEG - st.yaw0 + 540) % 360) - 180;
      yaw = (st.yaw0 + G.clamp(rel, -st.yawArc, st.yawArc)) * G.DEG;
    }
    return [yaw, G.clamp(pitch, st.pMin * G.DEG, st.pMax * G.DEG)];
  },

  // ---------------------------------------------------------------
  //  YOU (first person): walking around, or manning a gun
  // ---------------------------------------------------------------
  updateYou(dt) {
    const Y = this.you, k = G.Game.keys, cam = G.camera, S = this.S;
    const shake = () => this.shake > 0 ? new THREE.Vector3(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)).multiplyScalar(this.shake * 0.05) : new THREE.Vector3();
    if (this.atGun()) {
      const st = Y.station;
      this.shell.visible = false; this.winMat.visible = false;
      G.renderer.domElement.style.cursor = 'none';
      // ---- the view turns when the mouse is at the edge of the screen (or with W A S D) ----
      const W = innerWidth, H = innerHeight;
      const mx = G.clamp((this.mouse.x / W) * 2 - 1, -1, 1), my = G.clamp((this.mouse.y / H) * 2 - 1, -1, 1);
      const E = 0.8, edge = (v) => (Math.abs(v) > E ? Math.sign(v) * (Math.abs(v) - E) / (1 - E) : 0);
      let tx = edge(mx), ty = edge(my);
      if (k.KeyA || k.ArrowLeft) tx -= 0.7; if (k.KeyD || k.ArrowRight) tx += 0.7;
      if (k.KeyW || k.ArrowUp) ty -= 0.7; if (k.KeyS || k.ArrowDown) ty += 0.7;
      this.viewYaw -= tx * 1.5 * dt;
      this.viewPitch -= ty * 1.1 * dt;
      [this.viewYaw, this.viewPitch] = this.clampArc(st, this.viewYaw, this.viewPitch);
      const camLocal = new THREE.Vector3(...st.cam);
      cam.position.copy(camLocal).add(shake());
      cam.quaternion.setFromEuler(new THREE.Euler(this.viewPitch, this.viewYaw, 0, 'YXZ'));
      cam.updateMatrixWorld(true);
      // ---- the gun points wherever the mouse pointer is ----
      const ray = new THREE.Vector3(mx, -my, 0.5).unproject(cam).sub(cam.getWorldPosition(new THREE.Vector3())).normalize();
      const local = ray.applyQuaternion(this.me.node.getWorldQuaternion(new THREE.Quaternion()).invert());
      [this.aimYaw, this.aimPitch] = this.clampArc(st, Math.atan2(-local.x, -local.z), Math.asin(G.clamp(local.y, -1, 1)));
      const gq = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.aimPitch, this.aimYaw, 0, 'YXZ'));
      this.gun.visible = true;
      this.gun.position.copy(camLocal).add(new THREE.Vector3(0, -0.32 / S, 0));
      this.gun.quaternion.copy(gq);
      this.youCool = (this.youCool || 0) - dt;
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(gq).applyQuaternion(this.me.node.getWorldQuaternion(new THREE.Quaternion()));
      this.aimDir = dir.clone();
      if ((this.mouse.down || k.Space) && this.youCool <= 0) {
        this.youCool = 0.075;
        const d2 = dir.clone().add(new THREE.Vector3(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)).multiplyScalar(0.008)).normalize();
        const muzzle = this.gun.getWorldPosition(new THREE.Vector3()).addScaledVector(dir, 1.7);
        const base = this.me.fall ? this.me.fall.vel.clone() : new THREE.Vector3(0, 0, -this.SPEED);
        this.fire(muzzle, d2, base, 'blue', 'you', 'you');
        G.World.fire.spawn(muzzle, base, 0.6, 0.05, [1, 0.8, 0.4]);
        this.gunSnd = (this.gunSnd || 0) - 1; if (this.gunSnd <= 0) { G.Audio.gun(); this.gunSnd = 2; }
        this.gun.position.addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(gq), 0.03 / S);
      }
      return;
    }
    // ---- walking / crawling around inside (first person) ----
    G.renderer.domElement.style.cursor = '';
    this.gun.visible = false;
    this.shell.visible = true; this.winMat.visible = true;
    const turn = ((k.KeyA || k.ArrowLeft) ? 1 : 0) - ((k.KeyD || k.ArrowRight) ? 1 : 0);
    const move = ((k.KeyW || k.ArrowUp) ? 1 : 0) - ((k.KeyS || k.ArrowDown) ? 1 : 0);
    Y.yaw += turn * 2.2 * dt;
    const Z0 = this.zoneAt(Y.x, Y.z);
    Y.crawl = !!(Z0 && Z0.crawl);
    const speed = (Y.crawl ? 0.75 : (k.ShiftLeft || k.ShiftRight ? 2.8 : 1.7)) / S * move * dt;
    if (speed) {
      if (Y.station) { Y.station = null; this.placeCrew(); }
      const nx = Y.x - Math.sin(Y.yaw) * speed, nz = Y.z - Math.cos(Y.yaw) * speed;
      // you can't walk through your crewmates (but you can squeeze past in the aisle)
      const free = (x, z) => {
        if (!this.zoneAt(x, z)) return false;
        for (const c of this.crew) {
          if (!c.mesh.visible) continue;
          const p = c.mesh.position, dNew = Math.hypot(x - p.x, z - p.z);
          if (dNew < 0.32 && dNew < Math.hypot(Y.x - p.x, Y.z - p.z)) return false;
        }
        return true;
      };
      if (free(nx, nz)) { Y.x = nx; Y.z = nz; }
      else if (free(nx, Y.z)) Y.x = nx;
      else if (free(Y.x, nz)) Y.z = nz;
      Y.walkT += dt * (Y.crawl ? 6 : 9);
    }
    const Z = this.zoneAt(Y.x, Y.z) || Z0;
    if (Z) Y.fy = G.lerp(Y.fy, Z.floor, Math.min(1, dt * 8));
    Y.eye = G.lerp(Y.eye, Y.crawl ? 0.4 : 1.62, Math.min(1, dt * 6));
    const bob = speed ? Math.sin(Y.walkT) * (Y.crawl ? 0.02 : 0.03) : 0;
    cam.position.set(Y.x, Y.fy + (Y.eye + bob) / S, Y.z).add(shake());
    cam.quaternion.setFromEuler(new THREE.Euler(Y.pitch, Y.yaw, 0, 'YXZ'));
  },

  // ---------------------------------------------------------------
  //  BULLETS (everyone shares one pool of tracers)
  // ---------------------------------------------------------------
  makeTracers() {
    const MAX = 2800;
    this.maxB = MAX;
    this.tpos = new Float32Array(MAX * 6); this.tcol = new Float32Array(MAX * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.tpos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.tcol, 3));
    this.tracers = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, fog: false }));
    this.tracers.frustumCulled = false;
    G.scene.add(this.tracers);
  },

  fire(pos, dir, baseVel, team, owner, who) {
    if (this.bullets.length >= this.maxB) this.bullets.shift();
    this.bullets.push({ pos: pos.clone(), vel: baseVel.clone().addScaledVector(dir, 880), team, owner, who, life: 2.2 });
  },

  updateBullets(dt) {
    let n = 0;
    const prev = new THREE.Vector3();
    const bR = 13 * this.S;
    for (const b of this.bullets) {
      if (b.life <= 0) continue;
      b.life -= dt;
      prev.copy(b.pos);
      b.vel.y -= 9.81 * dt * 0.5;
      b.pos.addScaledVector(b.vel, dt);
      if (b.team === 'blue') {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (Math.abs(e.pos.x - b.pos.x) > 200 || Math.abs(e.pos.z - b.pos.z) > 200) continue;
          if (G.Weapons.closest(prev, b.pos, e.pos) < 7) {
            b.life = 0; e.hp -= 5;
            G.World.fire.spawn(b.pos, new THREE.Vector3(), 2, 0.15, [1, 0.8, 0.3]);
            if (b.who === 'you') this.hitT = 0.15;
            if (e.jinkT <= 0) { e.jinkT = 0.8; e.jinkV.set(G.rand(-1, 1), G.rand(-0.6, 0.6), G.rand(-1, 1)).normalize().multiplyScalar(0.7); }   // getting hit makes them dodge
            if (e.hp <= 0) this.killEnemy(e, b.who);
            break;
          }
        }
      } else {
        let hit = false;
        for (const t of this.bombers) {
          if (!t.alive || Math.abs(t.pos.x - b.pos.x) > 200 || Math.abs(t.pos.z - b.pos.z) > 200) continue;
          if (G.Weapons.closest(prev, b.pos, t.pos) < bR) {
            b.life = 0; hit = true;
            G.World.fire.spawn(b.pos, new THREE.Vector3(), 1.5, 0.12, [1, 0.7, 0.3]);
            this.damageBomber(t, t.isPlayer ? 0.45 : 2.4);
            break;
          }
        }
        if (!hit) for (const t of this.escorts) {
          if (!t.alive || Math.abs(t.pos.x - b.pos.x) > 200 || Math.abs(t.pos.z - b.pos.z) > 200) continue;
          if (G.Weapons.closest(prev, b.pos, t.pos) < 6) {
            b.life = 0;
            t.hp -= 3; if (t.hp <= 0) { t.alive = false; G.World.explode(t.pos.clone(), 1); t.mesh.visible = false; G.feed(t.name + ' is down!', '#ff6060'); }
            break;
          }
        }
      }
      if (b.life > 0 && n < this.maxB) {
        const tl = 0.03;
        this.tpos[n * 6] = b.pos.x; this.tpos[n * 6 + 1] = b.pos.y; this.tpos[n * 6 + 2] = b.pos.z;
        this.tpos[n * 6 + 3] = b.pos.x - b.vel.x * tl; this.tpos[n * 6 + 4] = b.pos.y - b.vel.y * tl; this.tpos[n * 6 + 5] = b.pos.z - b.vel.z * tl;
        const c = b.team === 'blue' ? [1, 0.85, 0.4] : [1, 0.35, 0.25];
        this.tcol.set(c, n * 6); this.tcol.set(c, n * 6 + 3);
        n++;
      }
    }
    this.bullets = this.bullets.filter(b => b.life > 0);
    this.tracers.geometry.setDrawRange(0, n * 2);
    this.tracers.geometry.attributes.position.needsUpdate = true;
    this.tracers.geometry.attributes.color.needsUpdate = true;
  },

  killEnemy(e, who) {
    e.alive = false;
    e.vel = e.dir.clone().multiplyScalar(e.speed);
    G.World.explode(e.pos.clone(), 1.0);
    const k = this.battle.kills;
    if (who === 'you') { k.you++; G.Game.kills++; G.feed('YOU SHOT ONE DOWN! (' + k.you + ')', '#3dff6e'); G.radio('CREW', G.pick(['Got him! Nice shooting!', 'He\'s going down!', 'Scratch one fighter!']), 2); }
    else if (who === 'crew') { k.crew++; G.feed('Your crew got one!', '#9fd0ff'); }
    else if (who === 'escort') { k.escort++; G.feed('An escort shot one down', '#9fd0ff'); }
    else { k.formation++; G.feed('The formation got one', '#9bb3d0'); }
  },

  // result: true = mission complete, 'bailed' = you got out, false = killed (reason says how)
  finish(result, reason) {
    if (G.Game.ended) return;
    G.Game.ended = true;
    this.battle.over = true;
    const k = this.battle.kills;
    if (result === true) { G.bigMessage('YOU MADE IT!', 4, '#3dff6e'); G.radio('PILOT', 'They\'re gone! Outstanding work, everybody. Let\'s go home.', 5); }
    if (result === false) G.bigMessage('KILLED IN ACTION', 4, '#ff4040');
    const id = this.runId;
    setTimeout(() => {
      if (this.runId !== id) return;
      if (G.Game.mode !== 'bomber') return;
      G.Game.state = 'ended';
      if (document.pointerLockElement) document.exitPointerLock();
      G.renderer.domElement.style.cursor = '';
      const good = result !== false;
      const t = document.getElementById('endTitle');
      t.textContent = result === true ? 'MISSION COMPLETE' : result === 'bailed' ? 'SUCCESSFULLY BAILED OUT' : 'KILLED IN ACTION';
      t.style.color = good ? '#3dff6e' : '#ff4040';
      document.getElementById('btnEndNext').classList.add('hidden');
      const msg = result === true ? 'The enemy fighters gave up, the bombs hit the target and your formation made it through!'
        : result === 'bailed' ? 'Your bomber went down, but you jumped and your parachute opened. You landed safely over enemy territory!'
          : reason;
      document.getElementById('endText').textContent = msg +
        `\n\nYou shot down: ${k.you}\nYour crew shot down: ${k.crew}\nEscorts shot down: ${k.escort}\nThe rest of the formation shot down: ${k.formation}\nBombs dropped on target: ${this.bombsDropped ? 'YES' : 'no'}\nBombers lost: ${this.battle.bombersLost + (this.me.alive ? 0 : 1)} of ${this.bombers.length}\nYour bomber's health: ${Math.max(0, Math.round(this.me.hp))}%`;
      G.Game.show('endScreen');
    }, result === true ? 4000 : 1200);
  },

  // ---------------------------------------------------------------
  //  SOUND: the deep drone of four big piston engines
  // ---------------------------------------------------------------
  startDrone() {
    const A = G.Audio; if (!A.ctx || this.drone) return;
    const c = A.ctx, out = c.createGain(); out.gain.value = 0.0; out.connect(A.master);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.connect(out);
    const oscs = [55, 57.5, 61, 63].map(f => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); return o; });
    const n = A.noiseSource(); const nf = c.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 250; const ng = c.createGain(); ng.gain.value = 0.25;
    n.connect(nf).connect(ng).connect(out); n.start();
    this.drone = { out, oscs, n };
  },
  updateDrone() {
    if (!this.drone) return;
    const v = this.bail ? (this.bail.chute ? 0.02 : 0.08) : this.atGun() ? 0.22 : 0.16;
    this.drone.out.gain.setTargetAtTime(v, G.Audio.ctx.currentTime, 0.3);
  },
  stopDrone() {
    if (!this.drone) return;
    try { this.drone.oscs.forEach(o => o.stop()); this.drone.n.stop(); } catch (e) {}
    this.drone = null;
  },

  // ---------------------------------------------------------------
  //  HUD
  // ---------------------------------------------------------------
  drawHUD(dt) {
    const cv = G.HUD.cv, c = G.HUD.c, W = cv.width, H = cv.height;
    c.clearRect(0, 0, W, H);
    if (G.Game.state !== 'playing') return;
    const Y = this.you, B = this.battle;
    c.shadowColor = 'rgba(0,0,0,0.7)'; c.shadowBlur = 4;
    if (this.bail) {
      c.textAlign = 'center'; c.font = 'bold 18px Segoe UI'; c.fillStyle = '#fff';
      c.fillText(this.bail.chute ? 'Your parachute is open. Drifting down over enemy territory...' : 'FALLING! Waiting for the parachute to open...', W / 2, H - 60);
      c.shadowBlur = 0; return;
    }
    // ---- status panel top-left ----
    c.textAlign = 'left'; c.font = 'bold 15px Segoe UI'; c.fillStyle = '#fff';
    const aliveB = this.bombers.filter(b => b.alive).length, aliveE = this.escorts.filter(e => e.alive).length;
    c.fillText(`FORTRESS GUNNERS   Formation: ${aliveB} bombers, ${aliveE} escorts`, 16, 24);
    c.fillText('Your bomber:', 16, 48);
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(110, 38, 160, 12);
    const hp = Math.max(0, this.me.hp) / 100;
    c.fillStyle = hp > 0.55 ? '#3dff6e' : hp > 0.3 ? '#ffb02e' : '#ff4040'; c.fillRect(110, 38, 160 * hp, 12);
    c.fillStyle = '#fff';
    if (B.started) {
      const left = this.enemies.filter(e => e.alive && e.state !== 'leave').length + (B.retreat ? 0 : B.total - B.spawned);
      c.fillText(`You shot down: ${B.kills.you}    Crew: ${B.kills.crew}    Escorts: ${B.kills.escort}    Formation: ${B.kills.formation}    Enemies left: ${left}`, 16, 72);
      c.fillText(`Bombers lost: ${B.bombersLost}`, 16, 94);
    } else c.fillText('Get to a gun station, then press START', 16, 72);
    // ---- route to the target (bombs drop at 60%) ----
    {
      const p = this.progress(), bw = 320, bx = W / 2 - bw / 2, by = 16;
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(bx, by, bw, 10);
      c.fillStyle = '#9fd0ff'; c.fillRect(bx, by, bw * p, 10);
      c.fillStyle = this.bombsDropped ? '#3dff6e' : '#ff7040'; c.fillRect(bx + bw * 0.6 - 2, by - 4, 4, 18);
      c.font = 'bold 12px Segoe UI'; c.textAlign = 'center'; c.fillStyle = '#fff';
      c.fillText(this.bombsDropped ? 'BOMBS AWAY - heading home' : 'ROUTE ' + Math.round(p * 100) + '%   (target at 60%)', W / 2, by + 26);
    }
    // ---- crew list top-right ----
    c.textAlign = 'right'; c.font = '13px Segoe UI';
    let y = 24;
    c.fillStyle = '#f0b040'; c.fillText('CREW STATIONS', W - 16, y); y += 18;
    c.fillText('Pilot & Co-pilot: flying the plane', W - 16, y); y += 18;
    for (const cr of this.crew) {
      const you = Y.station === cr.st;
      c.fillStyle = you ? '#3dff6e' : cr.out ? '#7a8a9a' : '#c8d8e8';
      c.fillText(cr.st.name + ': ' + (you ? 'YOU' : cr.out ? 'bailed out' : cr.st.crew), W - 16, y); y += 17;
    }
    // ---- markers: red brackets on enemies (+ a small LEAD box where to shoot), blue tags on escorts ----
    const camPos = G.camera.getWorldPosition(new THREE.Vector3());
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(G.camera.getWorldQuaternion(new THREE.Quaternion()));
    const scr = (p) => { const v = p.clone().project(G.camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
    const myVel = this.me.fall ? this.me.fall.vel : new THREE.Vector3(0, 0, -this.SPEED);
    c.lineWidth = 2;
    for (const e of this.enemies) {
      if (!e.alive || e.state === 'leave') continue;
      const d = e.pos.distanceTo(camPos); if (d > 3000) continue;
      if (e.pos.clone().sub(camPos).dot(camFwd) < 0) continue;
      const [sx, sy] = scr(e.pos);
      const col = d < 800 ? '#ff3030' : '#ff9060';
      c.strokeStyle = col;
      const s = 14;
      c.beginPath(); c.moveTo(sx - s, sy - s + 5); c.lineTo(sx - s, sy - s); c.lineTo(sx - s + 5, sy - s); c.moveTo(sx + s - 5, sy - s); c.lineTo(sx + s, sy - s); c.lineTo(sx + s, sy - s + 5);
      c.moveTo(sx - s, sy + s - 5); c.lineTo(sx - s, sy + s); c.lineTo(sx - s + 5, sy + s); c.moveTo(sx + s - 5, sy + s); c.lineTo(sx + s, sy + s); c.lineTo(sx + s, sy + s - 5); c.stroke();
      if (d < 1500) { c.fillStyle = col; c.font = 'bold 11px Consolas'; c.textAlign = 'center'; c.fillText(Math.round(d) + 'm', sx, sy + s + 12); }
      if (this.atGun() && d < 1300) {
        // where the bullets and the fighter will meet (bullets drop a little, so aim a bit high too)
        const rel = e.dir.clone().multiplyScalar(e.speed).sub(myVel);
        let t = d / 880, lp = e.pos.clone();
        for (let it = 0; it < 3; it++) { lp = e.pos.clone().addScaledVector(rel, t); t = lp.distanceTo(camPos) / 880; }
        lp.y += 0.5 * 4.905 * t * t;
        if (lp.clone().sub(camPos).dot(camFwd) > 0) {
          const [lx, ly] = scr(lp), q = 5;          // 1/3 the size of the enemy box
          c.strokeStyle = col; c.lineWidth = 1.5;
          c.strokeRect(lx - q, ly - q, q * 2, q * 2);
          c.setLineDash([3, 4]); c.beginPath(); c.moveTo(sx, sy); c.lineTo(lx, ly); c.stroke(); c.setLineDash([]);
          c.lineWidth = 2;
        }
      }
    }
    if (this.atGun()) for (const s of this.escorts) {
      if (!s.alive) continue;
      const d = s.pos.distanceTo(camPos); if (d > 2500) continue;
      if (s.pos.clone().sub(camPos).dot(camFwd) < 0) continue;
      const [sx, sy] = scr(s.pos);
      c.fillStyle = 'rgba(110,180,255,0.85)'; c.font = 'bold 10px Segoe UI'; c.textAlign = 'center';
      c.beginPath(); c.moveTo(sx, sy - 9); c.lineTo(sx - 5, sy - 15); c.lineTo(sx + 5, sy - 15); c.closePath(); c.fill();
      c.fillText('ESCORT', sx, sy - 18);
    }
    c.textAlign = 'center';
    if (this.goingDown) {
      const blink = Math.floor(this.t * 3) % 2 === 0;
      c.font = 'bold 30px Segoe UI'; c.fillStyle = blink ? '#ff3030' : '#ffb02e';
      c.fillText('BAIL OUT! BAIL OUT!', W / 2, 140);
      c.font = 'bold 16px Segoe UI'; c.fillStyle = '#fff';
      c.fillText(this.atGun() ? (Y.station.id === 'ball' && this.ballJam ? 'The ball turret is JAMMED - you can\'t get out!' : 'Press E to leave the gun, then get to the BOMB BAY or the ESCAPE HATCH behind the pilots')
        : 'Get to the BOMB BAY (doors are open) or the ESCAPE HATCH behind the pilots and press E to JUMP', W / 2, 166);
    }
    if (this.atGun()) {
      // ---- gun sight sits where the guns point (= your mouse pointer, unless the gun can't swing that far) ----
      const st = Y.station;
      let cx = this.mouse.x, cy = this.mouse.y;
      if (this.aimDir) { const [ax, ay] = scr(camPos.clone().addScaledVector(this.aimDir, 500)); cx = ax; cy = ay; }
      c.strokeStyle = 'rgba(255,170,60,0.95)'; c.lineWidth = 2;
      c.beginPath(); c.arc(cx, cy, 34, 0, 6.3); c.stroke();
      c.beginPath(); c.arc(cx, cy, 14, 0, 6.3); c.stroke();
      c.beginPath(); c.arc(cx, cy, 2.5, 0, 6.3); c.fillStyle = 'rgba(255,170,60,0.95)'; c.fill();
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) { c.beginPath(); c.moveTo(cx + Math.cos(a) * 38, cy + Math.sin(a) * 38); c.lineTo(cx + Math.cos(a) * 50, cy + Math.sin(a) * 50); c.stroke(); }
      if (Math.hypot(cx - this.mouse.x, cy - this.mouse.y) > 20) { c.strokeStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); c.arc(this.mouse.x, this.mouse.y, 5, 0, 6.3); c.stroke(); }
      if (this.hitT > 0) { this.hitT -= dt; c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(cx - 12, cy - 12); c.lineTo(cx - 5, cy - 5); c.moveTo(cx + 12, cy - 12); c.lineTo(cx + 5, cy - 5); c.moveTo(cx - 12, cy + 12); c.lineTo(cx - 5, cy + 5); c.moveTo(cx + 12, cy + 12); c.lineTo(cx + 5, cy + 5); c.stroke(); }
      c.fillStyle = '#ffd890'; c.font = 'bold 18px Segoe UI';
      c.fillText(st.name, W / 2, H - 180);
      c.font = '14px Segoe UI'; c.fillStyle = '#fff';
      c.fillText('Guns point at your mouse   •   Shoot at the SMALL BOX in front of each fighter   •   Mouse at the screen edge = turn (or W A S D)   •   LEFT MOUSE / SPACE = fire   •   E = leave', W / 2, H - 18);
      if (!B.started) { c.fillStyle = '#3dff6e'; c.font = 'bold 16px Segoe UI'; c.fillText('Click START (or press ENTER) to begin the mission', W / 2, H - 285); }
    } else {
      // ---- walking (first person) ----
      c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(W / 2 - 6, H / 2); c.lineTo(W / 2 + 6, H / 2); c.moveTo(W / 2, H / 2 - 6); c.lineTo(W / 2, H / 2 + 6); c.stroke();
      const Z = this.zoneAt(Y.x, Y.z);
      c.font = 'bold 15px Segoe UI'; c.fillStyle = '#fff';
      c.fillText((Z ? Z.name : '') + (Y.crawl ? '  (crawling - it\'s tight in here!)' : ''), W / 2, H - 180);
      if (this.goingDown) {
        const ex = this.exitHere();
        if (ex) { c.font = 'bold 24px Segoe UI'; c.fillStyle = '#3dff6e'; c.fillText(ex === 'bay' ? 'Press E: JUMP out of the bomb bay!' : 'Press E: JUMP through the escape hatch!', W / 2, H - 215); }
      } else {
        const near = this.nearStation();
        if (near) {
          c.font = 'bold 20px Segoe UI'; c.fillStyle = near.pilot ? '#ffb02e' : '#3dff6e';
          c.fillText(near.pilot ? 'The pilots are flying the plane' : near.noGun ? 'Press E: use the ' + near.name : 'Press E: take the ' + near.name, W / 2, H - 215);
        }
      }
      c.font = '14px Segoe UI'; c.fillStyle = '#d0d8e0';
      c.fillText((document.pointerLockElement ? 'Mouse = look around (ESC frees the mouse)' : 'CLICK the screen to look around with the mouse') + '   •   W / S = walk   •   A / D = turn   •   SHIFT = hurry   •   E = use station   •   M = map', W / 2, H - 18);
      this.drawPlan(c, W, H);
    }
    if (this.showMap) this.drawMap(c, W, H);
    c.shadowBlur = 0;
  },

  // little top-view plan of the bomber with a dot where you are
  drawPlan(c, W, H) {
    const x0 = 20, y0 = H - 170, s = 7;
    const X = (z) => x0 + (z + 11.5) * s, Yp = (x) => y0 + 60 + x * s * 2.2;
    c.save(); c.shadowBlur = 0;
    c.fillStyle = 'rgba(10,18,30,0.75)'; c.fillRect(x0 - 8, y0 - 8, 23 * s + 16, 136);
    c.strokeStyle = '#8fb6e6'; c.lineWidth = 1.5;
    c.beginPath();
    this.PROFILE.forEach(([z, r], i) => (i ? c.lineTo(X(z), Yp(-r)) : c.moveTo(X(z), Yp(-r))));
    for (let i = this.PROFILE.length - 1; i >= 0; i--) { const [z, r] = this.PROFILE[i]; c.lineTo(X(z), Yp(r)); }
    c.closePath(); c.stroke();
    for (const Z of this.ZONES) { c.fillStyle = Z.crawl ? 'rgba(255,176,46,0.3)' : 'rgba(143,182,230,0.18)'; c.fillRect(X(Z.z0), Yp(Z.x0), (Z.z1 - Z.z0) * s, (Z.x1 - Z.x0) * s * 2.2); }
    c.fillStyle = 'rgba(200,200,200,0.5)'; c.fillRect(X(-7.0), Yp(-0.5), 2.0 * s, 1.0 * s * 2.2);          // cockpit (pilots)
    if (this.goingDown) {           // the exits flash green
      c.fillStyle = Math.floor(this.t * 4) % 2 ? 'rgba(60,255,110,0.9)' : 'rgba(60,255,110,0.35)';
      c.fillRect(X(this.BAY[0]), Yp(-0.5), (this.BAY[1] - this.BAY[0]) * s, 1.0 * s * 2.2);
      c.fillRect(X(-5.0), Yp(-0.3), 0.5 * s, 0.6 * s * 2.2);
    }
    c.font = '10px Segoe UI'; c.textAlign = 'center';
    for (const st of this.STATIONS) { c.fillStyle = '#f0b040'; c.beginPath(); c.arc(X(st.stand[1]), Yp(st.stand[0]), 3, 0, 6.3); c.fill(); }
    c.fillStyle = '#3dff6e'; c.beginPath(); c.arc(X(this.you.z), Yp(this.you.x), 4.5, 0, 6.3); c.fill();
    c.strokeStyle = '#3dff6e'; c.beginPath(); c.moveTo(X(this.you.z), Yp(this.you.x)); c.lineTo(X(this.you.z - Math.cos(this.you.yaw) * 1.4), Yp(this.you.x - Math.sin(this.you.yaw) * 0.6)); c.stroke();
    c.fillStyle = '#c8d8e8'; c.textAlign = 'left';
    c.fillText('NOSE', x0, y0 + 4); c.textAlign = 'right'; c.fillText('TAIL', x0 + 23 * s, y0 + 4);
    c.textAlign = 'left'; c.fillStyle = '#f0b040'; c.fillText('● stations', x0, y0 + 124); c.fillStyle = '#ffb02e'; c.fillText('orange = crawl', x0 + 62, y0 + 124);
    c.fillStyle = this.goingDown ? '#3dff6e' : '#ccc'; c.fillText(this.goingDown ? 'green = EXITS' : 'grey = pilots', x0 + 132, y0 + 124);
    c.restore();
  },

  // navigator's map: the formation, escorts and enemies from above
  drawMap(c, W, H) {
    const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.32, scale = R / 4000;
    c.save(); c.shadowBlur = 0;
    c.fillStyle = 'rgba(8,16,26,0.85)'; c.beginPath(); c.arc(cx, cy, R + 10, 0, 6.3); c.fill();
    c.strokeStyle = '#3a5a80'; for (const r of [1, 2, 3, 4]) { c.beginPath(); c.arc(cx, cy, r * 1000 * scale, 0, 6.3); c.stroke(); }
    const P = (p) => [cx + (p.x - this.formPos.x) * scale, cy + (p.z - this.formPos.z) * scale];
    for (const b of this.bombers) { if (!b.alive) continue; const [x, y] = P(b.pos); c.fillStyle = b.isPlayer ? '#3dff6e' : '#c8d8e8'; c.fillRect(x - 2, y - 2, 4, 4); }
    for (const s of this.escorts) { if (!s.alive) continue; const [x, y] = P(s.pos); c.fillStyle = '#4fa8ff'; c.beginPath(); c.arc(x, y, 3, 0, 6.3); c.fill(); }
    for (const e of this.enemies) { if (!e.alive) continue; const [x, y] = P(e.pos); if (Math.hypot(x - cx, y - cy) > R) continue; c.fillStyle = '#ff4040'; c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x + 4, y + 4); c.lineTo(x - 4, y + 4); c.closePath(); c.fill(); }
    c.fillStyle = '#fff'; c.font = 'bold 14px Segoe UI'; c.textAlign = 'center';
    c.fillText('NAVIGATOR\'S MAP  (rings = 1 km)   green = you, white = bombers, blue = escorts, red = enemies   M = close', cx, cy + R + 30);
    c.restore();
  },
};
