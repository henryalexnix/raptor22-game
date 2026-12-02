// =====================================================================
//  bases.js - air bases, taxiways, hangars, the aircraft carrier,
//  the mountain tunnel base, highway strip and island airstrip
//  All runways point NORTH (-Z). You take off heading north.
// =====================================================================
G.GEAR_H = 2.4;   // height of the plane's center above the ground when on its wheels

G.Bases = {
  LAND_POS: { x: -2500, z: 12000 },

  // Decide where things go BEFORE the terrain is made (so it can flatten the ground)
  plan(cfg) {
    let type = cfg.start === 'In the Air' ? 'Air Base' : cfg.start;
    this.type = type;
    const pads = [];
    if (type === 'Aircraft Carrier') {
      this.pos = { x: 0, z: 26500 };
    } else if (type === 'Island Airstrip') {
      this.pos = { x: 15000, z: 19500 };
      pads.push({ x: 15000, z: 19500, w: 380, l: 1250, h: 8, blend: 700 });
    } else {
      this.pos = this.LAND_POS;
      const len = this.runwayLen(type);
      const extra = type === 'Highway Strip' ? 1500 : 350;
      pads.push({ x: this.pos.x + (type === 'Highway Strip' ? 0 : 200), z: this.pos.z, w: type === 'Highway Strip' ? 250 : 750, l: len / 2 + extra, blend: 1500 });
    }
    return pads;
  },

  runwayLen(type) {
    return { 'Air Base': 3000, 'Desert Base': 3000, 'Arctic Base': 2800, 'Mountain Tunnel Base': 2600, 'Highway Strip': 2400, 'Island Airstrip': 1800 }[type] || 3000;
  },

  build(cfg) {
    const type = this.type;
    const g = new THREE.Group();
    G.scene.add(g);
    const base = { type, group: g, extras: {}, isCarrier: false, anims: [] };
    G.base = base;
    if (type === 'Aircraft Carrier') return this.buildCarrier(cfg, base);

    const h = G.Terrain.pads[0].h;
    const len = this.runwayLen(type);
    const x0 = this.pos.x, z0 = this.pos.z;
    base.pos = new THREE.Vector3(x0, h, z0);
    base.h = h; base.len = len; base.width = type === 'Highway Strip' ? 30 : (type === 'Island Airstrip' ? 35 : 45);
    base.lineup = new THREE.Vector3(x0, h + G.GEAR_H, z0 + len / 2 - 80);
    base.approach = { touch: new THREE.Vector3(x0, h, z0 + len / 2 - 350), dir: new THREE.Vector3(0, 0, -1) };
    base.onRunway = (x, z) => Math.abs(x - x0) < base.width / 2 + 6 && Math.abs(z - z0) < len / 2 + 20;
    const style = { 'Desert Base': 'desert', 'Arctic Base': 'arctic', 'Highway Strip': 'highway' }[type] || 'normal';
    g.position.set(x0, h, z0);   // everything below uses LOCAL coords around the runway center

    // ---- runway ----
    this.runway(g, base.width, len, style);
    const L = (x, z) => new THREE.Vector3(x0 + x, h + G.GEAR_H, z0 + z);   // local -> world (plane height)

    if (type === 'Air Base' || type === 'Desert Base' || type === 'Arctic Base') {
      // parallel taxiway + 3 connectors + apron
      const tx = 150;
      this.taxi(g, tx, 0, 18, len - 200, style);
      for (const z of [len / 2 - 80, 0, -len / 2 + 80]) this.taxi(g, tx / 2, z, tx - 20, 18, style, true);
      this.slab(g, 330, len / 2 - 450, 260, 700, style === 'desert' ? 0xb8a888 : style === 'arctic' ? 0xd8dde2 : 0x777777);
      // hangars / shelters along the apron
      const hz = [len / 2 - 250, len / 2 - 450, len / 2 - 650];
      hz.forEach((z, i) => {
        if (style === 'desert') this.shelter(g, 310, z);
        else this.hangar(g, 310, z, style === 'arctic' ? 0xc8ccd0 : 0x8a9096, style === 'arctic');
      });
      this.tower(g, 300, -200, style);
      // parked jets
      for (let i = 0; i < 3; i++) {
        const p = G.Models.f22({}); p.position.set(400, G.GEAR_H, len / 2 - 900 - i * 45); p.rotation.y = Math.PI / 2;
        g.add(p);
      }
      this.vehicles(g, style, 360, len / 2 - 330);
      if (style === 'arctic') this.snowBanks(g, base.width, len);
      if (style === 'desert') this.berms(g, len);
      // taxi path: out of the hangar, along the taxiway, onto the runway
      base.taxiPath = [L(330, hz[0]), L(250, hz[0]), L(tx, hz[0]), L(tx, len / 2 - 80), L(40, len / 2 - 80), L(0, len / 2 - 120), L(0, len / 2 - 150)];
      base.hangarPos = L(330, hz[0]);
      const hl = new THREE.PointLight(0xfff0d0, 250, 80, 1.5); hl.position.set(320, 16, hz[0]); g.add(hl);
      base.startHeading = 270;
    } else if (type === 'Mountain Tunnel Base') {
      this.taxi(g, 0, len / 2 + 120, 30, 260, style);
      this.tunnel(g, len, base);
      this.tower(g, 220, 0, style);
      base.taxiPath = [L(0, len / 2 + 330), L(0, len / 2 + 120), L(0, len / 2 - 60), L(0, len / 2 - 150)];
      base.startHeading = 0;
    } else if (type === 'Highway Strip') {
      this.highway(g, len, base);
      base.taxiPath = [L(85, len / 2 - 300), L(45, len / 2 - 300), L(12, len / 2 - 330), L(0, len / 2 - 365), L(0, len / 2 - 390)];
      base.lineup = L(0, len / 2 - 390);
      base.startHeading = 270;
    } else if (type === 'Island Airstrip') {
      this.slab(g, 110, len / 2 - 300, 120, 140, 0x8a8a80);
      this.hangar(g, 140, len / 2 - 300, 0xe0e0d8, false, 0.7);
      this.taxi(g, 45, len / 2 - 300, 70, 16, style, true);
      this.lighthouse(g, -90, -len / 2 - 60);
      this.palms(g, len);
      base.taxiPath = [L(140, len / 2 - 300), L(90, len / 2 - 300), L(25, len / 2 - 320), L(0, len / 2 - 355), L(0, len / 2 - 380)];
      base.lineup = L(0, len / 2 - 380);
      base.startHeading = 270;
    }
    if (base.taxiPath) base.lineup = base.taxiPath[base.taxiPath.length - 1].clone();
    this.lights(g, base.width, len, cfg);
    this.windsock(g, -60, len / 2 - 400, base);
    return base;
  },

  // ---------- runway with markings ----------
  runway(g, width, len, style) {
    const tex = G.canvasTex(128, 2048, (c, W, H) => {
      const bg = { normal: '#3a3b3d', desert: '#9a8e78', arctic: '#bfc6cc', highway: '#2f3032' }[style];
      c.fillStyle = bg; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 4000; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},0.05)`; c.fillRect(Math.random() * W, Math.random() * H, 3, 6); }
      // tire marks near touchdown zones
      c.fillStyle = 'rgba(0,0,0,0.25)';
      for (let i = 0; i < 40; i++) { c.fillRect(W / 2 - 18 + Math.random() * 36, H * 0.75 + Math.random() * H * 0.15, 2, 30 + Math.random() * 60); }
      c.fillStyle = style === 'arctic' ? '#ffffff' : '#f0f0f0';
      if (style === 'highway') {
        c.fillRect(6, 0, 3, H); c.fillRect(W - 9, 0, 3, H);
        c.fillStyle = '#e8c840';
        for (let y = 0; y < H; y += 40) c.fillRect(W / 2 - 2, y, 4, 22);
        return;
      }
      c.fillRect(3, 0, 3, H); c.fillRect(W - 6, 0, 3, H);
      for (let y = 120; y < H - 120; y += 44) c.fillRect(W / 2 - 1.5, y, 3, 24);       // centerline
      for (const y0 of [8, H - 38]) for (let i = 0; i < 8; i++) c.fillRect(12 + i * 13.5, y0, 7, 30);  // piano keys
      c.font = 'bold 38px Arial'; c.textAlign = 'center';
      c.fillText('36', W / 2, H - 52);
      c.save(); c.translate(W / 2, 52); c.rotate(Math.PI); c.fillText('18', 0, 0); c.restore();
      for (const yy of [H * 0.82, H * 0.18]) { c.fillRect(W / 2 - 40, yy, 14, 50); c.fillRect(W / 2 + 26, yy, 14, 50); }
    });
    const geo = new THREE.PlaneGeometry(width, len);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.position.y = 0.15;
    g.add(m);
    // shoulders
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(width + 24, len + 60).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: style === 'arctic' ? 0xe8ecef : style === 'desert' ? 0xb8aa8a : 0x55585a, polygonOffset: true, polygonOffsetFactor: -1 }));
    sh.position.y = 0.08;
    g.add(sh);
  },

  taxi(g, x, z, w, l, style, across) {
    const tex = G.canvasTex(64, 512, (c, W, H) => {
      c.fillStyle = style === 'desert' ? '#958a74' : style === 'arctic' ? '#b8bec4' : '#404244'; c.fillRect(0, 0, W, H);
      c.fillStyle = '#e8c030';
      c.fillRect(W / 2 - 2, 0, 4, H);
      c.fillRect(2, 0, 2, H); c.fillRect(W - 4, 0, 2, H);
    }, [1, Math.max(1, (across ? w : l) / 60)]);
    const geo = new THREE.PlaneGeometry(across ? l : w, across ? w : l);
    geo.rotateX(-Math.PI / 2);
    if (across) geo.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.position.set(x, 0.14, z);
    g.add(m);
  },

  slab(g, x, z, w, l, color) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: -1 }));
    m.position.set(x, 0.1, z);
    g.add(m);
  },

  hangar(g, x, z, color, snowy, scale = 1) {
    const grp = new THREE.Group();
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 60, 20, 1, true, 0, Math.PI), new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
    roof.rotation.z = Math.PI / 2; roof.rotation.y = Math.PI / 2;
    roof.rotation.set(0, 0, Math.PI / 2);
    roof.rotation.order = 'ZYX';
    grp.add(roof);
    // back wall
    const back = new THREE.Mesh(new THREE.CircleGeometry(22, 20, 0, Math.PI), new THREE.MeshLambertMaterial({ color: 0x6a6e72, side: THREE.DoubleSide }));
    back.rotation.y = Math.PI / 2; back.position.x = 30;
    grp.add(back);
    // inside is dark
    const inside = new THREE.Mesh(new THREE.CircleGeometry(21.5, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0x15171a, side: THREE.DoubleSide }));
    inside.rotation.y = Math.PI / 2; inside.position.x = 29;
    grp.add(inside);
    if (snowy) {
      const sn = new THREE.Mesh(new THREE.CylinderGeometry(22.6, 22.6, 60, 20, 1, true, Math.PI * 0.25, Math.PI * 0.5), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
      sn.rotation.set(0, 0, Math.PI / 2); grp.add(sn);
    }
    grp.position.set(x, 0, z);
    grp.scale.setScalar(scale);
    g.add(grp);
  },

  shelter(g, x, z) {      // hardened aircraft shelter (desert)
    const grp = new THREE.Group();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 45, 16, 1, true, 0, Math.PI), new THREE.MeshLambertMaterial({ color: 0xb09a74, side: THREE.DoubleSide }));
    m.rotation.set(0, 0, Math.PI / 2);
    grp.add(m);
    const inside = new THREE.Mesh(new THREE.CircleGeometry(17.5, 16, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0x15130f, side: THREE.DoubleSide }));
    inside.rotation.y = Math.PI / 2; inside.position.x = 22;
    grp.add(inside);
    // sand on top
    const sand = new THREE.Mesh(new THREE.SphereGeometry(20, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xc8b088 }));
    sand.scale.set(1.3, 0.5, 1); sand.position.y = 10; grp.add(sand);
    grp.position.set(x, 0, z);
    g.add(grp);
  },

  tower(g, x, z, style) {
    const c = style === 'desert' ? 0xd8c8a8 : style === 'arctic' ? 0xd0d4d8 : 0xb8b4ac;
    const t = new THREE.Mesh(new THREE.BoxGeometry(8, 30, 8), new THREE.MeshLambertMaterial({ color: c }));
    t.position.set(x, 15, z); g.add(t);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(8, 6, 6, 8), new THREE.MeshStandardMaterial({ color: 0x334455, metalness: 0.8, roughness: 0.1 }));
    cab.position.set(x, 33, z); g.add(cab);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1, 8), new THREE.MeshLambertMaterial({ color: 0x555555 }));
    roof.position.set(x, 36.5, z); g.add(roof);
    const b = new THREE.Mesh(new THREE.BoxGeometry(40, 8, 20), new THREE.MeshLambertMaterial({ color: c }));
    b.position.set(x + 25, 4, z); g.add(b);
    // rotating radar
    const dish = new THREE.Group(); dish.position.set(x + 40, 12, z);
    dish.add(new THREE.Mesh(new THREE.BoxGeometry(10, 2, 0.4), new THREE.MeshLambertMaterial({ color: 0xdddddd })));
    g.add(dish);
    G.base.anims.push((dt) => (dish.rotation.y += dt * 1.5));
  },

  vehicles(g, style, x, z) {
    const col = style === 'desert' ? 0xb8a070 : style === 'arctic' ? 0xd0d0d0 : 0x4a5a3a;
    for (let i = 0; i < 4; i++) {
      const v = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(3, 2.5, 8), new THREE.MeshLambertMaterial({ color: i === 0 ? 0xe0c020 : col }));
      body.position.y = 1.8; v.add(body);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 2.5), new THREE.MeshLambertMaterial({ color: col }));
      cab.position.set(0, 2.5, -4.5); v.add(cab);
      v.position.set(x + (i % 2) * 15, 0, z + i * 25);
      v.rotation.y = G.rand(-0.5, 0.5);
      g.add(v);
    }
  },

  snowBanks(g, width, len) {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(6, 2.5, len), m);
      b.position.set(s * (width / 2 + 18), 1, 0); b.scale.y = 1;
      g.add(b);
    }
    for (let i = 0; i < 6; i++) {
      const q = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 14, 12, 1, false, 0, Math.PI), new THREE.MeshLambertMaterial({ color: 0x5a6a5a, side: THREE.DoubleSide }));
      q.rotation.set(0, 0, Math.PI / 2); q.position.set(-120, 0, -400 + i * 30);
      g.add(q);
    }
  },

  berms(g, len) {
    const m = new THREE.MeshLambertMaterial({ color: 0xc4ac80 });
    for (let i = 0; i < 12; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(10, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), m);
      b.scale.set(2.5, 0.4, 1); b.position.set(-110 + G.rand(-20, 20), 0, -len / 2 + i * len / 12);
      g.add(b);
    }
    for (let i = 0; i < 5; i++) {
      const tent = new THREE.Mesh(new THREE.ConeGeometry(8, 7, 4), new THREE.MeshLambertMaterial({ color: 0xa89068 }));
      tent.position.set(480, 3.5, -200 + i * 30); tent.rotation.y = Math.PI / 4;
      g.add(tent);
    }
  },

  tunnel(g, len, base) {
    const z = len / 2 + 180;
    const rockGeo = new THREE.IcosahedronGeometry(1, 3);
    const p = rockGeo.attributes.position;
    const n = new G.Noise(42);
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      const d = 1 + n.fbm(v.x * 2, v.z * 2 + v.y, 3) * 0.35;
      p.setXYZ(i, v.x * d, v.y * d, v.z * d);
    }
    rockGeo.computeVertexNormals();
    const rock = new THREE.Mesh(rockGeo, new THREE.MeshLambertMaterial({ color: 0x6e665c, flatShading: true }));
    rock.scale.set(900, 420, 700);
    rock.position.set(0, 60, z + 620);
    g.add(rock);
    // concrete front wall with the tunnel opening
    const wall = new THREE.Mesh(new THREE.BoxGeometry(120, 60, 20), new THREE.MeshLambertMaterial({ color: 0x8a8a84 }));
    wall.position.set(0, 30, z + 10); g.add(wall);
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(36, 18), new THREE.MeshBasicMaterial({ color: 0x050505 }));
    hole.position.set(0, 9, z - 0.6); hole.rotation.y = Math.PI; g.add(hole);
    // tunnel lights (orange strips)
    for (let i = 0; i < 6; i++) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 4), new THREE.MeshBasicMaterial({ color: 0xffa040 }));
      l.position.set(i % 2 ? 16 : -16, 14, z + 2 + Math.floor(i / 2) * 1); g.add(l);
    }
    // big blast doors that slide open
    const dm = new THREE.MeshStandardMaterial({ color: 0x5a5e62, metalness: 0.6, roughness: 0.5 });
    const doors = [];
    for (const s of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(18.5, 19, 1.5), dm);
      d.position.set(s * 9.25, 9.5, z - 2);
      g.add(d); doors.push(d);
      for (let k = 0; k < 4; k++) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2, 19, 0.2), new THREE.MeshBasicMaterial({ color: k % 2 ? 0x111111 : 0xe0b020 }));
        stripe.position.set(s * (2 + k * 2) - s * 9.25, 0, -0.85); d.add(stripe);
      }
    }
    base.extras.doors = doors;
    base.extras.doorsOpen = 0;
    base.anims.push((dt) => {
      const o = base.extras.doorsOpen;
      doors[0].position.x = -9.25 - o * 19;
      doors[1].position.x = 9.25 + o * 19;
    });
    base.extras.tunnelZ = z;
  },

  highway(g, len, base) {
    // road continues past the strip in both directions
    const road = new THREE.Mesh(new THREE.PlaneGeometry(30, 2200).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x2f3032, polygonOffset: true, polygonOffsetFactor: -1 }));
    for (const s of [-1, 1]) { const r = road.clone(); r.position.set(0, 0.1, s * (len / 2 + 1100)); g.add(r); }
    // guard rails
    const railM = new THREE.MeshLambertMaterial({ color: 0xc0c4c8 });
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.8, len + 4000), railM);
      r.position.set(s * 19, 0.8, 0); g.add(r);
    }
    // cars blocking the road (roadblock) + military trucks
    const carCols = [0xc02020, 0x2050c0, 0xe0e0e0, 0x202020, 0xe0c020];
    for (const zEnd of [len / 2 + 250, -len / 2 - 250]) {
      for (let i = 0; i < 5; i++) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(2, 1.5, 4.5), new THREE.MeshLambertMaterial({ color: carCols[i] }));
        c.position.set(-12 + i * 6, 0.9, zEnd + G.rand(-4, 4)); c.rotation.y = G.rand(-0.3, 0.3);
        g.add(c);
      }
    }
    this.vehicles(g, 'normal', 60, len / 2 - 200);
    // camouflage net where the jet hides
    const net = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x3a4a2a, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    net.position.set(85, 9, len / 2 - 300); g.add(net);
    for (const [dx, dz] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 9), railM);
      pole.position.set(85 + dx, 4.5, len / 2 - 300 + dz); g.add(pole);
    }
    // trees along the road
    const geo = new THREE.ConeGeometry(4, 15, 6); geo.translate(0, 7.5, 0);
    const n = 240;
    const trees = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0x24401c }), n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1;
      const x = s * G.rand(32, 90), z = G.rand(-len / 2 - 600, len / 2 + 600);
      if (Math.abs(x - 85) < 30 && Math.abs(z - (len / 2 - 300)) < 40) { m.makeTranslation(0, -100, 0); trees.setMatrixAt(i, m); continue; }
      const sc = G.rand(0.8, 1.4);
      m.makeScale(sc, sc, sc); m.setPosition(x, 0, z);
      trees.setMatrixAt(i, m);
    }
    g.add(trees);
  },

  lighthouse(g, x, z) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(3, 4.5, 28, 12), new THREE.MeshLambertMaterial({ color: 0xf0f0f0 }));
    t.position.set(x, 14, z); g.add(t);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(3.05, 3.6, 5, 12), new THREE.MeshLambertMaterial({ color: 0xc02020 }));
    s.position.set(x, 18, z); g.add(s);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(2.5, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffaa }));
    lamp.position.set(x, 30, z); g.add(lamp);
  },

  palms(g, len) {
    const trunk = new THREE.CylinderGeometry(0.4, 0.6, 12, 5); trunk.translate(0, 6, 0);
    const leaves = new THREE.ConeGeometry(5, 2.5, 7); leaves.translate(0, 12.5, 0);
    const n = 120;
    const tm = new THREE.InstancedMesh(trunk, new THREE.MeshLambertMaterial({ color: 0x8a6a40 }), n);
    const lm = new THREE.InstancedMesh(leaves, new THREE.MeshLambertMaterial({ color: 0x2f8a22 }), n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1;
      const x = s * G.rand(70, 330), z = G.rand(-len / 2 - 100, len / 2 + 100);
      if (Math.abs(x - 140) < 50 && Math.abs(z - (len / 2 - 300)) < 60) { m.makeTranslation(0, -100, 0); }
      else { m.makeRotationZ(G.rand(-0.2, 0.2)); m.setPosition(x, 0, z); }
      tm.setMatrixAt(i, m); lm.setMatrixAt(i, m);
    }
    g.add(tm, lm);
  },

  windsock(g, x, z, base) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 8), new THREE.MeshLambertMaterial({ color: 0xdddddd }));
    pole.position.set(x, 4, z); g.add(pole);
    const sock = new THREE.Mesh(G.Models.cone(0.8, 5, 8), new THREE.MeshLambertMaterial({ color: 0xff6010 }));
    sock.position.set(x, 7.6, z); g.add(sock);
    const w = G.World.wind;
    sock.rotation.y = Math.atan2(-w.x, -w.z) + Math.PI;
    sock.rotation.x = -(1 - Math.min(w.length() / 15, 1)) * 1.2;
  },

  // runway/taxiway lights (glow at night)
  lights(g, width, len, cfg) {
    const pts = [], cols = [];
    const add = (x, z, c) => { pts.push(x, 1, z); cols.push(...c); };
    for (let z = -len / 2; z <= len / 2; z += 60) { add(-width / 2 - 2, z, [1, 1, 0.85]); add(width / 2 + 2, z, [1, 1, 0.85]); }
    for (let x = -width / 2; x <= width / 2; x += 4) { add(x, len / 2 + 3, [0.2, 1, 0.3]); add(x, -len / 2 - 3, [1, 0.2, 0.2]); }
    for (let z = len / 2 + 60; z < len / 2 + 900; z += 60) { add(0, z, [1, 1, 1]); add(-6, z, [1, 1, 1]); add(6, z, [1, 1, 1]); }
    // PAPI lights (red/white glide slope)
    for (let i = 0; i < 4; i++) add(-width / 2 - 15 - i * 9, len / 2 - 350, i < 2 ? [1, 1, 1] : [1, 0.1, 0.1]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const dim = ['Dawn', 'Dusk', 'Night', 'Sunset'].includes(cfg.time) || ['Fog', 'Rain', 'Thunderstorm', 'Snow', 'Overcast'].includes(cfg.weather);
    const p = new THREE.Points(geo, new THREE.PointsMaterial({ size: dim ? 4 : 2, sizeAttenuation: false, vertexColors: true, fog: false }));
    p.visible = true;
    g.add(p);
  },

  // ==================================================================
  //   AIRCRAFT CARRIER
  // ==================================================================
  buildCarrier(cfg, base) {
    const g = base.group;
    const cx = this.pos.x, cz = this.pos.z;
    const DECK = 20;
    g.position.set(cx, 0, cz);
    base.isCarrier = true;
    base.h = DECK; base.len = 320; base.width = 70;
    base.pos = new THREE.Vector3(cx, DECK, cz);
    // deck outline (x, forward). forward = -Z in the world
    const deck = [[14, 165], [30, 125], [37, 40], [37, -140], [26, -166], [-24, -166], [-31, -120], [-42, -30], [-41, 50], [-26, 135], [-12, 165]];
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x6f757c, roughness: 0.8 });
    const deckGeo = G.Models.top(deck, 2, 0);
    const deckMesh = new THREE.Mesh(deckGeo, new THREE.MeshStandardMaterial({ color: 0x3c3f43, roughness: 0.95 }));
    deckMesh.position.y = DECK - 1;
    g.add(deckMesh);
    const hullPts = deck.map(([x, y]) => [x * 0.75, y * 0.97]);
    const hull = new THREE.Mesh(G.Models.top(hullPts, 26, 1), hullMat);
    hull.position.y = DECK - 15;
    g.add(hull);
    // deck markings
    const marks = G.canvasTex(256, 1024, (c, W, H) => {
      const X = (x) => (x + 42) / 84 * W, Y = (f) => (166 - f) / 332 * H;
      c.clearRect(0, 0, W, H);
      c.strokeStyle = '#f0f0f0'; c.lineWidth = 2;
      // angled landing deck
      c.save(); c.translate(X(-12), Y(-150)); c.rotate(-9 * Math.PI / 180);
      c.strokeRect(-W * 0.11, -H * 0.62, W * 0.22, H * 0.62);
      c.setLineDash([14, 10]); c.strokeStyle = '#e8d040'; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -H * 0.62); c.stroke();
      c.setLineDash([]);
      c.strokeStyle = '#ddd'; c.lineWidth = 3;
      for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-W * 0.1, -40 - i * 18); c.lineTo(W * 0.1, -40 - i * 18); c.stroke(); }   // arresting wires
      c.restore();
      // catapult tracks
      c.strokeStyle = '#999'; c.lineWidth = 2;
      for (const x of [8, -8]) { c.beginPath(); c.moveTo(X(x), Y(160)); c.lineTo(X(x), Y(65)); c.stroke(); }
      c.strokeStyle = '#e8d040'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(X(8), Y(60)); c.lineTo(X(26), Y(-120)); c.stroke();
      c.fillStyle = '#f0f0f0'; c.font = 'bold 60px Arial'; c.textAlign = 'center';
      c.fillText('73', X(0), Y(120));
      c.strokeStyle = 'rgba(255,255,255,0.5)';
      c.strokeRect(X(30), Y(10), 16, 50); c.strokeRect(X(30), Y(-60), 16, 50);
    });
    const markPlane = new THREE.Mesh(new THREE.PlaneGeometry(84, 332).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: marks, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
    markPlane.position.set(0, DECK + 0.05, 0);
    g.add(markPlane);
    // the island (tower)
    const island = new THREE.Mesh(new THREE.BoxGeometry(9, 22, 32), hullMat);
    island.position.set(31, DECK + 11, 20); g.add(island);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(10, 3, 18), new THREE.MeshStandardMaterial({ color: 0x223344, metalness: 0.7, roughness: 0.2 }));
    bridge.position.set(31, DECK + 19, 16); g.add(bridge);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1, 22), hullMat);
    mast.position.set(31, DECK + 33, 22); g.add(mast);
    const radar = new THREE.Group(); radar.position.set(31, DECK + 40, 22);
    radar.add(new THREE.Mesh(new THREE.BoxGeometry(7, 2, 0.4), hullMat));
    g.add(radar);
    base.anims.push((dt) => (radar.rotation.y += dt * 2));
    const num = G.canvasTex(128, 64, (c) => { c.fillStyle = '#6f757c'; c.fillRect(0, 0, 128, 64); c.fillStyle = '#fff'; c.font = 'bold 48px Arial'; c.fillText('73', 30, 50); });
    const numP = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), new THREE.MeshBasicMaterial({ map: num }));
    numP.position.set(26.4, DECK + 14, 20); numP.rotation.y = -Math.PI / 2; g.add(numP);
    // jet blast deflector behind catapult 1 (it rises!)
    const jbd = new THREE.Object3D(); jbd.position.set(8, DECK, -40);
    const jp = new THREE.Mesh(new THREE.BoxGeometry(14, 5, 0.4), new THREE.MeshStandardMaterial({ color: 0x8a8f94, metalness: 0.5 }));
    jp.position.y = 2.5; jp.position.z = 0; jbd.add(jp);
    jbd.rotation.x = -Math.PI / 2 + 0.02;
    g.add(jbd);
    base.extras.jbd = jbd;
    // parked jets on deck
    for (let i = 0; i < 4; i++) {
      const p = G.Models.fighter('F-22 Raptor'); p.position.set(28 - i * 0.5, DECK + G.GEAR_H, -100 - i * 16); p.rotation.y = -Math.PI / 2 - 0.5;
      g.add(p);
    }
    // deck crew in colored shirts
    const crewCols = [0xf0d020, 0x20a040, 0x20a040, 0x8040c0, 0xd02020, 0xf0f0f0, 0x8a5a2a, 0xf0d020];
    base.extras.crew = crewCols.map((c, i) => {
      const m = G.Models.crew(c);
      g.add(m);
      return m;
    });
    const crewPos = [[8, -78], [2, -60], [14, -60], [-6, -45], [20, -50], [-10, -70], [16, -38], [-4, -98]];
    base.extras.crew.forEach((m, i) => { m.position.set(crewPos[i][0], DECK, crewPos[i][1]); m.rotation.y = Math.PI; });
    // wake + escort ship
    const wake = new THREE.Mesh(new THREE.PlaneGeometry(50, 900).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, map: G.softTex() }));
    wake.position.set(0, 0.3, 560); g.add(wake);
    const escort = G.Models.ship('destroyer', 'blue'); escort.position.set(900, 0, 600); g.add(escort);

    const W = (x, f) => new THREE.Vector3(cx + x, DECK + G.GEAR_H, cz - f);   // carrier local -> world
    base.catStart = W(8, 60);
    base.catEnd = W(8, 160);
    base.lineup = base.catStart.clone();
    base.taxiPath = [W(24, -60), W(20, -20), W(10, 25), W(8, 50), W(8, 60)];
    base.startHeading = 0;
    base.approach = { touch: new THREE.Vector3(cx - 12, DECK, cz + 110), dir: new THREE.Vector3(0, 0, -1) };
    base.onRunway = (x, z) => this.carrierDeck(x - cx, z - cz) ;
    base.W = W;
    // collision surface for the deck
    const self = this;
    G.carrier = {
      deckHeightAt(x, z) { return self.carrierDeck(x - cx, z - cz) ? DECK : null; },
      isWireZone(x, z) { const f = -(z - cz); return f < -60 && f > -150 && (x - cx) < 10; },
      pos: base.pos,
    };
    this.deckPoly = deck;
    this.lightsCarrier(g, DECK);
    return base;
  },

  carrierDeck(lx, lz) {
    const f = -lz;
    const pts = this.deckPoly;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > f) !== (yj > f) && lx < (xj - xi) * (f - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  },

  lightsCarrier(g, DECK) {
    const pts = [], cols = [];
    for (let f = -160; f < 140; f += 12) { pts.push(-12 - f * 0.16 - 8, DECK + 0.3, -f); cols.push(1, 1, 0.8); pts.push(-12 - f * 0.16 + 8, DECK + 0.3, -f); cols.push(1, 1, 0.8); }
    for (let i = 0; i < 5; i++) { pts.push(-36, DECK + 1, 120 - i * 3); cols.push(1, 0.8, 0.1); }   // "meatball"
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, fog: false })));
  },

  update(dt) {
    if (!G.base) return;
    for (const a of G.base.anims) a(dt);
  },
};
