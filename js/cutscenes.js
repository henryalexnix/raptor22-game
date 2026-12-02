// =====================================================================
//  cutscenes.js - takeoff movies! Each base has its own:
//   Air Base: roll out of the hangar, taxi on the taxiway, tower view
//   Carrier: deck crew guides you to the catapult, blast shield rises,
//            the shooter salutes, steam, CATAPULT LAUNCH
//   Mountain Tunnel: giant blast doors open, you roll out of the mountain
//   Desert: out of a sand shelter, dust storm takeoff
//   Arctic: snow spray everywhere
//   Highway: hiding under a camo net in the trees, takeoff from a road
//   Island: helicopter camera circling the island
// =====================================================================

G.Cutscene = {
  active: false,

  start(mode, onDone) {
    const base = G.base;
    const P = G.player;
    this.active = true;
    this.onDone = onDone;
    this.t = 0;
    this.mode = mode;            // 'full' | 'short' | 'taxi' (taxi only, for takeoff training)
    this.type = base.type;
    this.carrier = base.isCarrier;
    P.mode = 'cutscene';
    P.gear = true; P.gearPos = 1; P.throttle = 0.2;
    document.getElementById('cutsceneBars').classList.remove('hidden');
    this.events = [];
    this.phases = [];
    // ---- build the timeline ----
    if (mode !== 'short' && base.taxiPath) {
      this.curve = new THREE.CatmullRomCurve3(base.taxiPath, false, 'catmullrom', 0.3);
      this.taxiLen = this.curve.getLength();
      const speed = this.carrier ? 6 : 15;
      const pre = this.type === 'Mountain Tunnel Base' ? 5 : 2;
      this.phases.push({ name: 'pre', dur: pre });
      this.phases.push({ name: 'taxi', dur: this.taxiLen / speed + 1, speed });
    }
    if (mode !== 'taxi') {
      this.phases.push({ name: 'hold', dur: this.carrier ? 8 : 4 });
      this.phases.push({ name: 'roll', dur: this.carrier ? 2.4 : 8 });
      this.phases.push({ name: 'climb', dur: 6 });
    } else this.phases.push({ name: 'hold', dur: 3 });
    let tt = 0;
    for (const ph of this.phases) { ph.t0 = tt; tt += ph.dur; }
    this.total = tt;
    this.lineup = base.lineup.clone();
    this.scriptRadio();
    this.place(this.phases[0], 0);
  },

  // radio chatter for each base
  scriptRadio() {
    const T = this.type, at = (t, who, msg) => this.events.push({ t, fn: () => G.radio(who, msg, 4) });
    const ph = (n) => (this.phases.find(p => p.name === n) || { t0: -99 }).t0;
    if (this.carrier) {
      at(ph('taxi') + 1, 'AIR BOSS', 'Raptor 1, follow the yellow shirt to catapult one.');
      at(ph('hold') + 0.5, 'CAT OFFICER', 'Raptor 1, you\'re on the cat. Run it up!');
      at(ph('hold') + 4, 'RAPTOR 1', 'Raptor 1 ready. Salute!');
      at(ph('roll') + 0.1, 'SHOOTER', 'LAUNCH!');
    } else {
      const tower = { 'Mountain Tunnel Base': 'MOUNTAIN CONTROL', 'Highway Strip': 'ROAD BASE', 'Island Airstrip': 'ISLAND TOWER', 'Desert Base': 'SANDBOX TOWER', 'Arctic Base': 'POLAR TOWER' }[T] || 'TOWER';
      if (T === 'Mountain Tunnel Base') at(0.3, tower, 'Blast doors opening. Raptor 1, roll out when ready.');
      else if (T === 'Highway Strip') at(0.5, tower, 'Road is closed and clear. Raptor 1, pull out from the trees.');
      else at(ph('taxi') + 0.5, tower, 'Raptor 1, taxi to runway three six via the taxiway.');
      const w = G.World.wind;
      at(ph('hold') + 0.3, tower, `Raptor 1, wind ${Math.round(G.headingOf(w.clone().negate()) || 0)} at ${Math.round(w.length() * G.KTS)} knots, runway three six, cleared for takeoff.`);
      at(ph('roll') + 0.3, 'RAPTOR 1', 'Raptor 1, rolling!');
    }
  },

  phaseAt(t) {
    for (const ph of this.phases) if (t < ph.t0 + ph.dur) return ph;
    return this.phases[this.phases.length - 1];
  },

  update(dt) {
    if (!this.active) return;
    this.t += dt;
    for (const e of this.events) if (!e.done && this.t >= e.t) { e.done = true; e.fn(); }
    if (this.t >= this.total) { this.finish(); return; }
    const ph = this.phaseAt(this.t);
    this.place(ph, this.t - ph.t0, dt);
    const P = G.player;
    P.updateEffects(dt);
    P.updateBays(dt);
    P.gearPos += G.clamp((P.gear ? 1 : 0) - P.gearPos, -dt / 3, dt / 3);
    P.syncMesh(dt);
    this.special(ph, this.t - ph.t0, dt);
  },

  // where the plane is at each moment
  place(ph, lt, dt = 0) {
    const P = G.player;
    const north = new THREE.Quaternion();
    if (ph.name === 'pre' || ph.name === 'taxi') {
      let s = ph.name === 'pre' ? 0 : Math.min(this.taxiLen, Math.max(0, lt - 0.5) * ph.speed);
      const u = s / this.taxiLen;
      const p = this.curve.getPointAt(u);
      const tan = this.curve.getTangentAt(Math.min(u + 0.001, 1));
      P.pos.copy(p);
      P.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-tan.x, -tan.z));
      P.vel.copy(tan).multiplyScalar(ph.name === 'taxi' ? ph.speed : 0);
      P.throttle = ph.name === 'taxi' ? 0.3 : 0.15;
    } else if (ph.name === 'hold') {
      P.pos.copy(this.lineup);
      P.quat.copy(north);
      P.vel.set(0, 0, 0);
      P.throttle = lt > ph.dur - (this.carrier ? 3 : 1.5) ? 1 : 0.5;
    } else if (ph.name === 'roll') {
      const a = this.carrier ? 31 : 11;
      const v = a * lt, s = 0.5 * a * lt * lt;
      P.pos.copy(this.lineup).add(new THREE.Vector3(0, 0, -s));
      let pitch = 0;
      if (!this.carrier && v > 72) pitch = Math.min(10, (v - 72) * 0.9) * G.DEG;
      P.quat.setFromEuler(new THREE.Euler(pitch, 0, 0));
      if (!this.carrier && v > 84) P.pos.y += (v - 84) * (v - 84) * 0.02;
      P.vel.set(0, 0, -v);
      P.throttle = 1;
      this.rollEnd = { pos: P.pos.clone(), v, pitch };
    } else if (ph.name === 'climb') {
      const r = this.rollEnd || { pos: this.lineup.clone(), v: 80, pitch: 0 };
      const pitch = Math.min(14 * G.DEG, r.pitch + lt * 0.08);
      const v = r.v + lt * 6;
      const dip = this.carrier ? -Math.sin(Math.min(lt, 1.5) / 1.5 * Math.PI) * 3 : 0;
      P.quat.setFromEuler(new THREE.Euler(pitch, 0, 0));
      const dist = r.v * lt + 3 * lt * lt;
      const climb = (Math.sin(pitch) * dist * 0.8);
      P.pos.copy(r.pos).add(new THREE.Vector3(0, climb + dip, -dist));
      P.vel.set(0, Math.sin(pitch) * v * 0.8, -v);
      if (lt > 1.5) P.gear = false;
      P.throttle = 1;
    }
    G.Audio.updateEngine(P.throttle, P.vel.length(), false);
  },

  // ---------- base-specific action + camera shots ----------
  special(ph, lt, dt) {
    const P = G.player, base = G.base;
    const F = P.fwd, R = P.right, U = new THREE.Vector3(0, 1, 0);
    const cam = { pos: null, look: P.pos.clone(), fov: 55 };
    const T = this.type;

    // ---------- CARRIER ----------
    if (this.carrier) {
      const crew = base.extras.crew;
      const jbd = base.extras.jbd;
      if (ph.name === 'pre' || ph.name === 'taxi') {
        // the yellow shirt walks backwards in front of the jet waving you on
        const d = crew[0];
        const front = P.pos.clone().addScaledVector(F, 18);
        d.position.set(front.x - base.group.position.x, base.h, front.z - base.group.position.z);
        d.rotation.y = Math.atan2(-F.x, -F.z) + Math.PI;
        const wave = Math.sin(this.t * 6) * 0.8;
        d.userData.arms[0].rotation.z = -2.2 + wave; d.userData.arms[1].rotation.z = 2.2 - wave;
        if (ph.name === 'pre' || lt < 8) { cam.pos = d.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(3, 1.5, -6)); cam.look = P.pos.clone().add(new THREE.Vector3(0, 1, 0)); cam.fov = 50; }
        else if (lt < 16) { cam.pos = base.W(31, -10).add(new THREE.Vector3(0, 22, 0)); cam.fov = 40; }
        else { cam.pos = P.pos.clone().addScaledVector(R, -22).addScaledVector(F, 10).add(new THREE.Vector3(0, 1, 0)); cam.fov = 50; }
        jbd.rotation.x = -Math.PI / 2 + 0.02;
      } else if (ph.name === 'hold') {
        jbd.rotation.x = G.lerp(-Math.PI / 2 + 0.02, -0.5, G.clamp(lt / 2.5, 0, 1));    // blast deflector rises
        // steam from the catapult track
        if (Math.random() < 0.7) G.World.smoke.spawn(P.pos.clone().add(new THREE.Vector3(G.rand(-1, 1), -2.2, -G.rand(0, 90))), new THREE.Vector3(G.rand(-1, 1), 2, 0), 3, 2, [0.95, 0.95, 0.95]);
        // the shooter: salute, kneel, point forward
        const sh = crew[0];
        sh.position.set(P.pos.x - base.group.position.x - 14, base.h, P.pos.z - base.group.position.z - 6);
        sh.rotation.y = Math.PI / 2;
        const arms = sh.userData.arms;
        if (lt < 4) { arms[1].rotation.z = 2.6 + Math.sin(this.t * 10) * 0.3; arms[0].rotation.z = 0; }        // "run it up" circle
        else if (lt < 6.5) { arms[1].rotation.z = 2.8; arms[0].rotation.x = 0; }                                 // salute back
        else { sh.position.y = base.h - 0.5; arms[1].rotation.z = 1.4; arms[1].rotation.x = -1.2; }             // kneel & point
        if (lt < 3) { cam.pos = P.pos.clone().addScaledVector(F, -35).add(new THREE.Vector3(6, 6, 0)); cam.fov = 50; }
        else if (lt < 6.5) { cam.pos = P.pos.clone().addScaledVector(R, -6).addScaledVector(F, 8).add(new THREE.Vector3(0, 1.8, 0)); cam.look = P.pos.clone().addScaledVector(F, 4.5).add(new THREE.Vector3(0, 1.0, 0)); cam.fov = 40; }
        else { cam.pos = sh.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(-4, 1.6, 4)); cam.look = P.pos.clone(); cam.fov = 45; }
      } else if (ph.name === 'roll') {
        cam.pos = base.catEnd.clone().add(new THREE.Vector3(-18, 2, 6)); cam.fov = 45;
        for (let i = 0; i < 3; i++) G.World.smoke.spawn(P.pos.clone().add(new THREE.Vector3(0, -2.2, 8)), new THREE.Vector3(G.rand(-2, 2), 3, 5), 4, 2.5, [0.95, 0.95, 0.95]);
      } else {
        cam.pos = base.catEnd.clone().add(new THREE.Vector3(-30, 6, 30)); cam.fov = 40 - lt * 3;
      }
      if (lt > 0.1 && ph.name === 'roll' && !this.catSound) { this.catSound = true; G.Audio.catapult(); }
      this.setCam(cam);
      return;
    }

    // ---------- LAND BASES ----------
    const dust = T === 'Desert Base' ? [0.78, 0.66, 0.48] : T === 'Arctic Base' ? [1, 1, 1] : null;
    if (ph.name === 'pre' || ph.name === 'taxi') {
      if (T === 'Mountain Tunnel Base') {
        base.extras.doorsOpen = G.clamp(this.t / 4, 0, 1);
        if (this.t < 4) G.Cam.shake(0.05);
        const portal = new THREE.Vector3(base.pos.x, base.h, base.pos.z + base.extras.tunnelZ);
        if (ph.name === 'pre' || lt < 10) { cam.pos = portal.clone().add(new THREE.Vector3(30, 6, -90)); cam.look = portal.clone().add(new THREE.Vector3(0, 8, 0)); cam.fov = 50; }
        else if (lt < 20) { cam.pos = P.pos.clone().addScaledVector(R, 14).addScaledVector(F, 6).add(new THREE.Vector3(0, 1.5, 0)); cam.fov = 55; }
        else { cam.pos = portal.clone().add(new THREE.Vector3(0, 60, 40)); cam.fov = 45; }
      } else if (T === 'Island Airstrip') {
        const a = this.t * 0.12;
        cam.pos = base.pos.clone().add(new THREE.Vector3(Math.cos(a) * 600, 220, Math.sin(a) * 600 + 300));
        cam.look = P.pos.clone(); cam.fov = 35;
      } else if (T === 'Highway Strip') {
        if (ph.name === 'pre' || lt < 6) { cam.pos = P.pos.clone().add(new THREE.Vector3(-30, 1.8, -25)); cam.fov = 50; }
        else if (lt < 14) { cam.pos = P.pos.clone().addScaledVector(R, -15).add(new THREE.Vector3(0, 1.2, 0)); cam.fov = 55; }
        else { cam.pos = base.pos.clone().add(new THREE.Vector3(25, 3, base.len / 2 - 500)); cam.fov = 40; }
      } else {
        // hangar exit -> side tracking -> tower view
        const hp = base.hangarPos || base.taxiPath[0];
        if (ph.name === 'pre' || lt < 7) { cam.pos = hp.clone().add(new THREE.Vector3(-70, 3, 18)); cam.look = P.pos.clone(); cam.fov = 45; }
        else if (lt < 18) { cam.pos = P.pos.clone().addScaledVector(R, 12).addScaledVector(F, 4).add(new THREE.Vector3(0, 0.6, 0)); cam.look = P.pos.clone().add(new THREE.Vector3(0, 1, 0)); cam.fov = 55; }
        else { cam.pos = base.pos.clone().add(new THREE.Vector3(260, 30, base.len / 2 - 420)); cam.fov = 28; }
      }
    } else if (ph.name === 'hold') {
      cam.pos = P.pos.clone().addScaledVector(F, 13).addScaledVector(R, -5).add(new THREE.Vector3(0, 0.8, 0));
      cam.look = P.pos.clone().addScaledVector(F, -3).add(new THREE.Vector3(0, 1, 0)); cam.fov = 45;
      if (lt > 2) { cam.pos = P.pos.clone().addScaledVector(F, -28).add(new THREE.Vector3(0, 2.5, 0)); cam.look = P.pos.clone().addScaledVector(F, 30); cam.fov = 50; }
    } else if (ph.name === 'roll') {
      if (lt < 3.5) { cam.pos = P.pos.clone().addScaledVector(F, -26).add(new THREE.Vector3(3, 2, 0)); cam.look = P.pos.clone().addScaledVector(F, 20); cam.fov = 55; }
      else {
        if (!this.passCam) this.passCam = this.lineup.clone().add(new THREE.Vector3(55, 3, -400));
        cam.pos = this.passCam; cam.fov = 35;
      }
      if (dust && P.vel.length() > 20) for (let i = 0; i < 3; i++) G.World.smoke.spawn(P.pos.clone().add(new THREE.Vector3(G.rand(-3, 3), -2, 8)), new THREE.Vector3(G.rand(-6, 6), G.rand(1, 6), 10), G.rand(4, 9), 3, dust);
    } else {
      if (!this.passCam) this.passCam = this.lineup.clone().add(new THREE.Vector3(55, 3, -400));
      cam.pos = lt < 3 ? this.passCam : P.pos.clone().addScaledVector(F, -45).add(new THREE.Vector3(-10, -4, 0));
      cam.look = P.pos.clone(); cam.fov = lt < 3 ? 30 : 55;
    }
    this.setCam(cam);
  },

  setCam(cam) {
    G.Cam.override = cam;
  },

  skip() {
    if (!this.active) return;
    this.finish();
  },

  finish() {
    if (!this.active) return;
    this.active = false;
    G.Cam.override = null;
    document.getElementById('cutsceneBars').classList.add('hidden');
    document.getElementById('subtitle').innerHTML = '';
    const P = G.player;
    if (G.base.extras.jbd) G.base.extras.jbd.rotation.x = -0.5;
    if (G.base.extras.doors) G.base.extras.doorsOpen = 1;
    if (this.mode === 'taxi') {
      P.placeOnGround(G.base.lineup, 0);
    } else {
      // hand over the controls in the air
      const r = this.rollEnd;
      let pos = P.pos.clone();
      if (this.t < this.total - 0.1) {   // skipped: jump to a safe spot after takeoff
        pos = this.lineup.clone().add(new THREE.Vector3(0, 120, -1600));
      }
      P.placeInAir(pos, 0, Math.max(120, r ? r.v + 30 : 130));
      P.quat.setFromEuler(new THREE.Euler(8 * G.DEG, 0, 0));
      P.vel.set(0, 12, -Math.max(120, r ? r.v + 30 : 130));
      P.throttle = 0.95;
      P.gear = false; P.tookOff = true;
      G.feed('You have control!', '#3dff6e');
    }
    G.Cam.setMode('cockpit');
    if (this.onDone) this.onDone();
  },
};
