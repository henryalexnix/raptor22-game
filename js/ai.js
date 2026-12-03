// =====================================================================
//  ai.js - computer-controlled jets (enemies + your wingmen), bombers,
//  SAM sites, flak guns, tanks, buildings and ships
// =====================================================================

G.PERF = {
  // rcs = how big the jet looks on radar (square meters). Bigger = your radar sees it from farther away.
  // Stealth jets (Su-57, J-20) are tiny on radar, so you only find them up close.
  'MiG-21 Fishbed': { cruise: 240, max: 330, turn: 0.42, hp: 70, ir: 2, radar: 0, sig: 1.0, rcs: 3, rwr: '21' },
  'MiG-29 Fulcrum': { cruise: 260, max: 380, turn: 0.52, hp: 90, ir: 2, radar: 2, sig: 1.0, rcs: 5, rwr: '29' },
  'Su-27 Flanker':  { cruise: 265, max: 400, turn: 0.50, hp: 110, ir: 2, radar: 4, sig: 1.2, rcs: 12, rwr: '27' },
  'Su-57 Felon':    { cruise: 280, max: 420, turn: 0.58, hp: 120, ir: 2, radar: 4, sig: 0.35, rcs: 0.3, rwr: '57' },
  'J-20 Dragon':    { cruise: 285, max: 430, turn: 0.48, hp: 110, ir: 2, radar: 4, sig: 0.4, rcs: 0.15, rwr: '20' },
  'Attack Drones':  { cruise: 220, max: 280, turn: 0.62, hp: 40, ir: 0, radar: 0, sig: 0.6, rcs: 0.08, rwr: 'D' },
  'F-22 Raptor':    { cruise: 270, max: 420, turn: 0.58, hp: 130, ir: 2, radar: 6, sig: 0.15, rcs: 0.01, rwr: '22' },
};

G.units = [];
G.burntMat = null;

// =====================================================================
//   AI AIRCRAFT
// =====================================================================
G.AIPlane = class {
  constructor(o) {
    this.team = o.team; this.kind = 'air'; this.alive = true;
    this.role = o.role || 'fighter';
    this.skill = o.skill !== undefined ? o.skill : 0.5;
    this.typeName = o.type;
    this.callsign = o.callsign || o.type;
    this.name = o.callsign || o.type;
    if (this.role === 'bomber') {
      this.mesh = G.Models.bomber(o.bomberKind, o.team);
      const sup = o.bomberKind.startsWith('Supersonic');
      this.perf = { cruise: sup ? 250 : 190, max: sup ? 320 : 230, turn: 0.12, hp: 320, ir: 0, radar: 0, sig: o.bomberKind.startsWith('Stealth') ? 0.3 : 2.5, rcs: o.bomberKind.startsWith('Stealth') ? 0.1 : o.bomberKind.startsWith('Super') ? 10 : 100, rwr: 'B' };
      this.radius = this.mesh.userData.radius || 25;
      this.typeName = o.team === 'blue'
        ? { Heavy: 'B-52', Stealth: 'B-2', Supersonic: 'B-1' }[o.bomberKind.split(' ')[0]]
        : { Heavy: 'Tu-95', Stealth: 'H-20', Supersonic: 'Tu-160' }[o.bomberKind.split(' ')[0]];
      this.name = o.callsign || this.typeName;
    } else {
      this.mesh = G.Models.fighter(o.type, o.team);
      this.perf = Object.assign({}, G.PERF[o.type] || G.PERF['MiG-29 Fulcrum']);
      this.radius = o.type === 'Attack Drones' ? 6 : 9;
    }
    this.parts = this.mesh.userData.parts || {};
    if (this.parts.gear) for (const g of this.parts.gear) g.visible = false;
    if (this.parts.hook) this.parts.hook.visible = false;
    G.scene.add(this.mesh);
    this.hp = this.maxHp = this.perf.hp * (this.role === 'boss' ? 3 : 1);
    this.signature = this.perf.sig;
    this.rcs = this.perf.rcs !== undefined ? this.perf.rcs : 5;
    this.rwrSym = this.perf.rwr;
    this.pos = o.pos.clone();
    this.dir = new THREE.Vector3(Math.sin(o.heading * G.DEG), 0, -Math.cos(o.heading * G.DEG));
    this.speed = o.speed || this.perf.cruise;
    this.vel = this.dir.clone().multiplyScalar(this.speed);
    this.quat = new THREE.Quaternion();
    this.bank = 0;
    this.target = null; this.state = 'patrol';
    const em = G.config.enemyMissiles;
    const isRed = this.team === 'red';
    this.irLeft = isRed && em === 'Guns Only' ? 0 : this.perf.ir;
    this.radarLeft = isRed && em !== 'All Missiles' ? 0 : this.perf.radar;
    if (o.ammoMult) { this.irLeft *= o.ammoMult; this.radarLeft *= o.ammoMult; }
    this.flares = Math.round(6 + this.skill * 20);
    this.cooldown = G.rand(12, 22) - this.skill * 4;    // nobody shoots the second they see you
    this.harmless = !!o.harmless;                         // tutorial drones: never shoot
    this.passive = !!o.passive;                           // tutorial drones: just fly along
    if (o.cruise) { this.perf.cruise = o.cruise; this.perf.max = o.cruise + 40; }
    this.gunCool = 0;
    this.evadeT = 0;
    this.thinkT = 0;
    this.route = o.route || null; this.routeI = 0;
    this.slot = o.slot || null;
    this.wingMode = 'auto';
    this.alt = o.pos.y;
    this.t = Math.random() * 10;
    this.bombsLeft = this.role === 'bomber' ? 6 : 0;
    this.onArrive = o.onArrive;
    this.group = o.group || null; this.gslot = o.gslot || null;       // bomber box formation
    this.isBoss = o.boss;
    if (this.harmless) { this.irLeft = 0; this.radarLeft = 0; }
    // wingmen carry only a few missiles so YOU get to do the fighting too
    if (this.role === 'wingman') { this.radarLeft = 2; this.irLeft = 1; }
    if (o.boss) { this.hp = this.maxHp = 450; this.perf.turn *= 1.15; this.perf.max *= 1.05; this.flares = 60; this.irLeft = 6; this.radarLeft = Math.min(4, this.radarLeft + 2); }
    G.units.push(this);
  }

  get fwd() { return this.dir; }

  update(dt) {
    if (!this.alive) { this.updateDead(dt); return; }
    this.t += dt;
    this.launching = Math.max(0, (this.launching || 0) - dt);
    if (this.role === 'bomber') this.thinkBomber(dt);
    else this.thinkFighter(dt);
    this.fly(dt);
  }

  // ---------- flying toward a wanted direction ----------
  fly(dt) {
    let want = (this.wantDir || this.dir).clone().normalize();
    // don't fly into mountains!
    const ahead = this.pos.clone().addScaledVector(this.dir, this.speed * 4);
    const gAhead = Math.max(G.groundHeight(ahead.x, ahead.z), G.groundHeight(this.pos.x, this.pos.z));
    const agl = this.pos.y - gAhead;
    const minAlt = this.role === 'bomber' ? 400 : 180;
    if (agl < minAlt) want.y = Math.max(want.y, G.clamp((minAlt - agl) / 300, 0.15, 0.8));
    if (this.pos.y > 14000) want.y = Math.min(want.y, -0.1);
    want.y = G.clamp(want.y, -0.7, 0.8);
    want.normalize();
    const turn = this.perf.turn * (0.75 + this.skill * 0.5) * (this.damaged ? 0.7 : 1);
    const ang = Math.acos(G.clamp(this.dir.dot(want), -1, 1));
    const old = this.dir.clone();
    if (ang > 1e-4) this.dir.lerp(want, Math.min(1, turn * dt / ang)).normalize();
    // speed
    const ws = this.wantSpeed || this.perf.cruise;
    this.speed += G.clamp(ws - this.speed, -20 * dt, 15 * dt);
    this.speed -= this.dir.y * 9.81 * dt * 0.5;
    this.speed = G.clamp(this.speed, 120, this.perf.max);
    this.vel.copy(this.dir).multiplyScalar(this.speed);
    this.pos.addScaledVector(this.vel, dt);
    // bank into turns (just for looks)
    const turnRate = ang > 1e-4 ? Math.min(ang, turn * dt) / dt : 0;
    const side = new THREE.Vector3().crossVectors(old, this.dir).y;
    // smooth the turn rate first so the wings don't flick back and forth
    const signedRate = turnRate * Math.sign(-side);
    this.turnSmooth = (this.turnSmooth || 0) + (signedRate - (this.turnSmooth || 0)) * Math.min(1, dt * 1.5);
    let wantBank = G.clamp(Math.atan(this.turnSmooth * this.speed / 9.81), -1.4, 1.4);
    if (Math.abs(wantBank) < 0.05) wantBank = 0;                 // ignore tiny wobbles
    if (this.formBank != null) wantBank = this.formBank;         // in formation: bank like the leader
    let diff = wantBank - this.bank;
    diff = ((diff + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;   // take the short way around
    this.bank += diff * Math.min(1, dt * 2);
    this.bank = ((this.bank + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), this.dir, new THREE.Vector3(0, 1, 0));
    this.quat.setFromRotationMatrix(m);
    this.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -this.bank));
    // hit the ground anyway?
    // wingmen are good pilots: they never fly into the ground
    if (this.role === 'wingman' && this.alive) { const gh = G.groundHeight(this.pos.x, this.pos.z); if (this.pos.y < gh + 60) { this.pos.y = gh + 60; this.dir.y = Math.max(this.dir.y, 0.25); this.dir.normalize(); } }
    if (this.pos.y < G.groundHeight(this.pos.x, this.pos.z) + 3) { this.die(null, true); return; }
    this.mesh.position.copy(this.pos);
    this.mesh.quaternion.copy(this.quat);
    // afterburner only when speeding up hard or going really fast (not just cruising)
    if (this.parts.ab) {
      this.abOn = (ws > this.speed + 12) || this.speed > this.perf.cruise * 1.25;
      for (const a of this.parts.ab) {
        a.fl.visible = this.abOn;
        a.fl.scale.z = 0.6 + Math.random() * 0.15;
        if (a.glowDisc) a.glowDisc.material.opacity = this.abOn ? 0.7 : 0.25;
      }
    }
    if (this.parts.props) for (const p of this.parts.props) p.rotation.z += dt * 30;
    if (this.hp < this.maxHp * 0.5) G.World.smoke.spawn(this.pos, new THREE.Vector3(), 5, 3, [0.15, 0.15, 0.15]);
  }

  // ---------- fighter brain ----------
  thinkFighter(dt) {
    this.formBank = null;
    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = 0.5 - this.skill * 0.3;
      this.pickTarget();
    }
    this.cooldown -= dt; this.gunCool -= dt;
    // missile coming at me? -> break turn and pop flares
    const threat = G.Weapons.list.find(m => m.alive && m.target === this && m.pos.distanceTo(this.pos) < 4500);
    if (threat && !this.passive && Math.random() < dt * (0.5 + this.skill * 2.5)) this.evadeT = 2 + this.skill * 2;
    if (this.evadeT > 0 && threat) {
      this.evadeT -= dt;
      const away = threat.pos.clone().sub(this.pos).normalize();
      const perp = new THREE.Vector3().crossVectors(away, new THREE.Vector3(0, 1, 0)).normalize();
      this.wantDir = perp.addScaledVector(away, -0.3).setY(-0.25);
      this.wantSpeed = this.perf.max;
      if (this.flares > 0 && Math.random() < dt * (0.8 + this.skill * 3)) {
        this.flares--;
        G.Weapons.flare(this.pos.clone().addScaledVector(this.dir, -8), this.vel.clone().multiplyScalar(0.6), this);
      }
      return;
    }
    // formation flying for wingmen
    if (this.role === 'wingman' && (!this.target || this.wingMode === 'form')) {
      const P = G.player;
      if (!P || !P.alive) { this.wantDir = this.dir; return; }
      // Smooth formation flying: aim at a point a little AHEAD of our spot (so we don't
      // flip-flop when we get close), match the leader's speed, and copy his bank angle.
      const fwd = P.fwd;
      const slot = new THREE.Vector3(this.slot.x, this.slot.y, this.slot.z).applyQuaternion(P.quat).add(P.pos);
      slot.y = Math.max(slot.y, G.groundHeight(slot.x, slot.z) + 150);      // keep the spot above the hills
      const d = slot.distanceTo(this.pos);
      const ahead = slot.clone().addScaledVector(fwd, 150 + Math.min(d, 800));
      this.wantDir = ahead.sub(this.pos).normalize();
      const along = slot.clone().sub(this.pos).dot(fwd);          // + means our spot is in front of us
      this.wantSpeed = G.clamp(P.speed + G.clamp(along * 0.25, -60, 120), 120, this.perf.max);
      // close to our spot: bank exactly like the leader. A bit further: blend in.
      this.formBank = d < 1200 ? G.clamp(P.rollDeg, -75, 75) * G.DEG : null;
      return;
    }
    if (!this.target) {
      // patrol along route or toward the action
      let goal = this.route ? this.route[this.routeI % this.route.length] : (G.player ? G.player.pos : new THREE.Vector3());
      if (this.route && this.pos.distanceTo(goal) < 1500) this.routeI++;
      this.wantDir = goal.clone().sub(this.pos).normalize();
      this.wantSpeed = this.perf.cruise;
      return;
    }
    // ---- attack! ----
    const T = this.target;
    const to = T.pos.clone().sub(this.pos);
    const d = to.length();
    const tv = T.vel || new THREE.Vector3();
    const lead = G.clamp(d / 1000, 0, 2.5);
    const aim = T.pos.clone().addScaledVector(tv, lead);
    this.wantDir = aim.sub(this.pos).normalize();
    // rookies are sloppy
    if (this.skill < 0.5) this.wantDir.add(new THREE.Vector3(Math.sin(this.t), Math.cos(this.t * 0.7) * 0.3, Math.cos(this.t)).multiplyScalar((0.5 - this.skill) * 0.3)).normalize();
    this.wantSpeed = d > 3000 ? this.perf.max * 0.9 : Math.max(this.perf.cruise * 0.8, (T.speed || 200));
    const offAng = Math.acos(G.clamp(to.clone().normalize().dot(this.dir), -1, 1)) / G.DEG;
    // detect stealthy targets only up close
    const detectRange = 60000 * (T.isPlayer ? T.stealthSig : (T.signature || 1));
    if (this.cooldown <= 0 && d < detectRange && this.canLaunchAt(T)) {
      if (this.radarLeft > 0 && d > 2500 && d < 18000 * (0.5 + this.skill * 0.5) && offAng < 25) this.shoot('r77', T);
      else if (this.irLeft > 0 && d > 500 && d < 7000 && offAng < 30) this.shoot('r73', T);
    }
    if (d < 1000 && offAng < 7 && this.gunCool <= 0 && !this.harmless) {
      this.gunCool = 0.09;
      const spread = 0.025 * (1.2 - this.skill);
      const dir = this.dir.clone().add(new THREE.Vector3(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)).multiplyScalar(spread)).normalize();
      G.Weapons.bullet(this.pos.clone().addScaledVector(this.dir, 10), this.vel.clone().addScaledVector(dir, 1000), this, 3);
      if (G.player && this.pos.distanceTo(G.player.pos) < 1500 && Math.random() < 0.3) G.Audio.gun();
    }
  }

  // stops everyone firing at you at once
  canLaunchAt(T) {
    if (this.team === 'red' && G.Game.missionTime < G.Game.grace) return false;    // a few calm seconds after takeoff
    // wingmen: only one of their missiles in the air at a time
    if (this.role === 'wingman' && G.Weapons.list.some(m => m.alive && m.owner === this)) return false;
    if (T.isPlayer) {
      const flying = G.Weapons.list.filter(m => m.alive && m.target === T && m.team === 'red').length;
      const max = 1 + Math.floor(this.skill * 2.5);          // rookies: 1 at a time ... legendary: 3
      if (flying >= max) return false;
    }
    return true;
  }

  shoot(type, T) {
    if (type === 'r77') this.radarLeft--; else this.irLeft--;
    this.cooldown = G.rand(8, 16) * (1.4 - this.skill * 0.6) * (this.role === 'wingman' ? 3 : 1);   // wingmen wait much longer between shots
    this.launching = 2;
    if (this.team === 'blue') {
      const k = type;      // wingmen fire older, easier-to-dodge missiles than yours
      G.Weapons.launch(k, this, this.pos.clone().addScaledVector(this.dir, 4).add(new THREE.Vector3(0, -2, 0)), this.vel.clone(), T, 'side');
      G.radio(this.callsign, type === 'r77' ? 'Fox three!' : 'Fox two!', 2);
    } else {
      G.Weapons.launch(type, this, this.pos.clone().addScaledVector(this.dir, 4).add(new THREE.Vector3(0, -2, 0)), this.vel.clone(), T, 'ext');
    }
  }

  pickTarget() {
    if (this.passive) { this.target = null; return; }
    if (this.role === 'wingman') {
      const P = G.player;
      if (this.wingMode === 'form') { this.target = null; return; }
      if (this.wingMode === 'attack' && P && P.lock && P.lock.alive && P.lock.kind === 'air') { this.target = P.lock; return; }
      let cands = G.units.filter(u => u.alive && u.team === 'red' && u.kind === 'air');
      if (this.wingMode === 'cover') cands = cands.filter(u => u.target === P);
      this.target = this.nearest(cands, this.wingMode === 'auto' ? 15000 : 40000);
      return;
    }
    // red fighters: hunt the player, wingmen, friendly bombers
    const blues = G.units.filter(u => u.alive && u.team === 'blue' && u.kind === 'air');
    if (G.player && G.player.alive) blues.push(G.player);
    let best = null, bs = 1e12;
    for (const u of blues) {
      let s = u.pos.distanceTo(this.pos);
      if (u.isPlayer) s *= 0.7;
      if (u.role === 'bomber' && G.mission && G.mission.redHuntBombers) s *= 0.35;
      if (s < bs) { bs = s; best = u; }
    }
    this.target = best && bs < 90000 ? best : null;
  }

  nearest(list, maxD) {
    let best = null, bd = maxD;
    for (const u of list) { const d = u.pos.distanceTo(this.pos); if (d < bd) { bd = d; best = u; } }
    return best;
  }

  // ---------- bomber brain ----------
  thinkBomber(dt) {
    if (!this.route) { this.wantDir = this.dir; return; }
    const goal = this.route[Math.min(this.routeI, this.route.length - 1)];
    const flat = goal.clone().setY(this.pos.y).sub(this.pos);
    this.wantDir = goal.clone().sub(this.pos).normalize();
    this.wantDir.y = G.clamp((goal.y - this.pos.y) / 2000, -0.15, 0.15);
    this.wantSpeed = this.perf.cruise;
    // in a box formation: everyone but the leader holds their spot next to the leader
    const lead = this.group && this.group.find(b => b.alive);
    if (lead && lead !== this) {
      const fwd = lead.dir.clone().setY(0).normalize(), right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const rel = this.gslot.clone().sub(lead.gslot);
      const slot = lead.pos.clone().addScaledVector(right, rel.x).addScaledVector(fwd, -rel.z); slot.y += rel.y;
      const d = slot.distanceTo(this.pos);
      this.wantDir = slot.clone().addScaledVector(fwd, 250 + Math.min(d, 800)).sub(this.pos).normalize();
      this.wantSpeed = G.clamp(lead.speed + G.clamp(slot.clone().sub(this.pos).dot(fwd) * 0.2, -50, 60), 120, this.perf.max);
    }
    if (flat.length() < 1200 || (lead && lead !== this && lead.routeI > this.routeI)) {
      if (this.onArrive) this.onArrive(this, this.routeI);
      this.routeI++;
      if (this.routeI >= this.route.length) this.routeI = this.route.length - 1;
    }
  }

  dropBombs(n = 6) {
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        if (!this.alive) return;
        G.Weapons.launch('bomb', this, this.pos.clone().add(new THREE.Vector3(G.rand(-3, 3), -4, G.rand(-6, 6))), this.vel.clone().multiplyScalar(0.9), null, 'drop');
      }, i * 250);
    }
  }

  // ---------- getting hit ----------
  damageBy(amount, src) {
    if (!this.alive) return;
    if (this.isBoss && amount > 20) amount *= 0.6;          // the Baron's jet is armoured: missiles only wound him
    this.hp -= amount;
    if (this.hp < this.maxHp * 0.4) this.damaged = true;
    if (src && src.isPlayer && this.team === 'red' && amount > 2) G.HUD.hitMarker();
    if (this.hp <= 0) this.die(src);
  }

  die(src, ground) {
    if (!this.alive) return;
    this.alive = false;
    G.World.explode(this.pos.clone(), this.role === 'bomber' ? 2.5 : 1.3);
    this.deadT = 0;
    this.spin = G.rand(-3, 3);
    if (ground) { this.mesh.visible = false; this.removed = true; }
    G.Game.onKill(this, src);
  }
  updateDead(dt) {
    if (this.removed) return;
    this.deadT += dt;
    this.vel.y -= 9.81 * dt;
    this.pos.addScaledVector(this.vel, dt);
    this.mesh.position.copy(this.pos);
    this.mesh.rotateZ(this.spin * dt); this.mesh.rotateX(0.4 * dt);
    G.World.fire.spawn(this.pos, new THREE.Vector3(), 7, 0.4, [1, 0.5, 0.15]);
    G.World.smoke.spawn(this.pos, new THREE.Vector3(), 9, 5, [0.08, 0.08, 0.08]);
    if (this.pos.y < G.groundHeight(this.pos.x, this.pos.z) + 2 || this.deadT > 40) {
      G.World.explode(this.pos.clone(), 1.8, { ground: true });
      this.mesh.visible = false; this.removed = true;
      G.scene.remove(this.mesh);
    }
  }
};

// =====================================================================
//   GROUND UNITS (SAMs, flak, tanks, buildings, ships)
// =====================================================================
G.GroundUnit = class {
  constructor(o) {
    this.type = o.type; this.team = o.team || 'red'; this.alive = true;
    this.kind = o.type === 'ship' ? 'ship' : 'ground';
    this.skill = o.skill !== undefined ? o.skill : 0.5;
    const names = { sam: 'SAM site', aaa: 'Flak gun', tank: 'Tank', bunker: 'Bunker', factory: 'Factory', fuel: 'Fuel depot', radar: 'Radar station', ship: 'Frigate' };
    this.name = names[o.type] || o.type;
    if (o.type === 'sam') this.mesh = G.Models.samSite();
    else if (o.type === 'tank' || o.type === 'aaa') this.mesh = G.Models.tank();
    else if (o.type === 'ship') this.mesh = G.Models.ship(o.big ? 'cruiser' : 'frigate', this.team);
    else this.mesh = G.Models.building(o.type);
    this.parts = this.mesh.userData.parts || {};
    this.pos = o.pos.clone();
    if (this.kind !== 'ship') this.pos.y = G.groundHeight(this.pos.x, this.pos.z);
    else this.pos.y = 0;
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = o.rot !== undefined ? o.rot : Math.random() * 6.28;
    G.scene.add(this.mesh);
    this.vel = new THREE.Vector3();
    if (o.type === 'ship') { const h = this.mesh.rotation.y; this.vel.set(-Math.sin(h) * 6, 0, -Math.cos(h) * 6); }
    this.hp = this.maxHp = { sam: 60, aaa: 45, tank: 45, bunker: 220, factory: 300, fuel: 120, radar: 150, ship: 650 }[o.type] || 100;
    this.radius = { factory: 25, fuel: 25, bunker: 16, radar: 10, ship: 60 }[o.type] || 9;
    this.isSam = o.type === 'sam' || o.type === 'ship';
    this.rwrSym = o.type === 'ship' ? 'N' : o.type === 'aaa' ? 'A' : 'S';
    this.missiles = o.type === 'ship' ? 5 : 3;
    this.cool = G.rand(2, 6);
    this.lockT = 0;
    this.signature = 1;
    G.units.push(this);
  }

  update(dt) {
    if (!this.alive) { this.updateDead(dt); return; }
    this.launching = Math.max(0, (this.launching || 0) - dt);
    if (this.type === 'ship') {
      this.pos.addScaledVector(this.vel, dt);
      this.mesh.position.copy(this.pos);
      this.mesh.position.y = Math.sin(performance.now() / 1500) * 0.4;
    }
    if (this.parts.dish) this.parts.dish.rotation.y += dt * (this.tracking ? 4 : 1.2);
    if (this.team !== 'red') return;
    const P = G.player;
    if (!P || !P.alive) { this.tracking = null; return; }
    const d = P.pos.distanceTo(this.pos);
    const agl = P.agl;
    // SAMs: radar can't see you if you fly really low (under the radar!) or if a hill is
    // between you and it. Climb back up into its view and it can lock and shoot again.
    if (this.isSam) {
      const range = this.type === 'ship' ? 20000 : 24000;
      this.canSeeP = d < range && this.radarSees(P, agl);
      if (this.canSeeP && this.missiles > 0) {
        this.tracking = P;
        this.lockT += dt;
        this.cool -= dt;
        if (this.parts.launcher) {
          const to = P.pos.clone().sub(this.pos);
          this.mesh.rotation.y += ((Math.atan2(-to.x, -to.z) - this.mesh.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI) * Math.min(1, dt);
        }
        const calm = G.Game.missionTime < G.Game.grace;
        const inAir = G.Weapons.list.filter(m => m.alive && m.target === P && m.team === 'red').length;
        // only ONE SAM missile chases you at a time, from all the SAM sites together
        const samInAir = G.Weapons.list.some(m => m.alive && m.type === 'sam' && m.target === P);
        if (this.lockT > 10 - this.skill * 4 && this.cool <= 0 && !calm && !samInAir && inAir < 1 + Math.floor(this.skill * 2)) {
          this.cool = 28 - this.skill * 8;
          this.missiles--;
          this.launching = 3;
          const p = this.pos.clone().add(new THREE.Vector3(0, 6, 0));
          G.Weapons.launch('sam', this, p, new THREE.Vector3(0, 80, 0), P, 'ext');
          G.Audio.speak('SAM launch', 'betty');
          G.feed('SAM LAUNCH!', '#ff5050');
        }
      } else { this.tracking = null; this.lockT = 0; }      // lost you: it has to start locking all over again
    }
    // flak guns (and ship guns) shoot tracers at you when close
    if (this.type === 'aaa' || this.type === 'ship') {
      this.gunCool = (this.gunCool || 0) - dt;
      if (d < 3000 && agl > 20 && this.gunCool <= 0) {
        this.gunCool = 0.12;
        const t = d / 900;
        const aim = P.pos.clone().addScaledVector(P.vel, t).add(new THREE.Vector3(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)).multiplyScalar(40 * (1.3 - this.skill)));
        const dir = aim.sub(this.pos).normalize();
        G.Weapons.bullet(this.pos.clone().add(new THREE.Vector3(0, 4, 0)), dir.multiplyScalar(900), this, 2);
        // flak bursts
        if (Math.random() < 0.15) {
          const bp = P.pos.clone().add(new THREE.Vector3(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)).multiplyScalar(150));
          G.World.smoke.spawn(bp, new THREE.Vector3(), 12, 2.5, [0.1, 0.1, 0.1]);
          G.World.fire.spawn(bp, new THREE.Vector3(), 8, 0.15, [1, 0.6, 0.2]);
          if (bp.distanceTo(P.pos) < 40) P.damageBy(4, this);
        }
      }
    }
  }

  // Can this SAM's radar see the player? Not if you're hugging the terrain:
  //  - below about 100 m (330 ft) above the ground anywhere, or
  //  - close to BUMPY ground (hills/mountains): the radar can't pick you out of the ground
  //    clutter. The bumpier it is, the higher you can be (up to about 300 m / 1000 ft).
  //  - and never if a hill blocks the view.
  radarSees(P, agl) {
    let floor = this.type === 'ship' ? 40 : 100;
    if (this.type !== 'ship') floor = Math.max(floor, Math.min(300, G.terrainRoughness(P.pos.x, P.pos.z) * 0.8));
    this.radarFloor = floor;
    if (agl < floor) return false;
    const from = this.pos.clone().add(new THREE.Vector3(0, 12, 0));
    for (let i = 1; i < 14; i++) {
      const p = from.clone().lerp(P.pos, i / 14);
      if (G.groundHeight(p.x, p.z) > p.y + 5) return false;    // a hill is in the way
    }
    return true;
  }

  damageBy(amount, src) {
    if (!this.alive) return;
    this.hp -= amount;
    if (src && src.isPlayer && this.team === 'red' && amount > 2) G.HUD.hitMarker();
    if (this.hp <= 0) this.die(src);
  }

  die(src) {
    if (!this.alive) return;
    this.alive = false;
    this.tracking = null; this.canSeeP = false;
    const big = ['fuel', 'factory', 'ship'].includes(this.type);
    G.World.explode(this.pos.clone().add(new THREE.Vector3(0, 5, 0)), big ? 4 : 1.8, { ground: true });
    if (!G.burntMat) G.burntMat = new THREE.MeshLambertMaterial({ color: 0x1a1816 });
    this.mesh.traverse(o => { if (o.isMesh) o.material = G.burntMat; });
    if (this.kind !== 'ship') this.mesh.scale.y = 0.4;
    this.burn = big ? 60 : 25;
    G.Game.onKill(this, src);
  }

  updateDead(dt) {
    if (this.burn > 0) {
      this.burn -= dt;
      if (Math.random() < 0.6) G.World.smoke.spawn(this.pos.clone().add(new THREE.Vector3(G.rand(-4, 4), 6, G.rand(-4, 4))), new THREE.Vector3(0, 12, 0), 14, 7, [0.07, 0.07, 0.07]);
      if (Math.random() < 0.4) G.World.fire.spawn(this.pos.clone().add(new THREE.Vector3(G.rand(-4, 4), 3, G.rand(-4, 4))), new THREE.Vector3(0, 6, 0), 7, 0.6, [1, 0.5, 0.1]);
    }
    if (this.type === 'ship' && this.mesh.position.y > -30) {     // sinking
      this.mesh.position.y -= dt * 0.8;
      this.mesh.rotation.z += dt * 0.02;
    }
  }
};
