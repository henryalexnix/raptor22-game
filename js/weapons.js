// =====================================================================
//  weapons.js - missiles, bombs, bullets, flares and how they fly/hit
// =====================================================================

G.Weapons = {
  list: [], bullets: [], flares: [], junkList: [],
  lastPlayerWeapon: null,

  init() {
    this.list = []; this.bullets = []; this.flares = []; this.junkList = [];
    this.lastPlayerWeapon = null;
    const MAX = 900;
    this.maxBullets = MAX;
    this.tracerPos = new Float32Array(MAX * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.tracerPos, 3));
    this.tracers = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffd070, transparent: true, opacity: 0.9, fog: false }));
    this.tracers.frustumCulled = false;
    G.scene.add(this.tracers);
  },

  // ---------------- launching ----------------
  launch(type, owner, pos, vel, target, bay) {
    const spec = G.WEAPONS[type] || this.ENEMY[type];
    const mesh = G.Models.weapon(type);
    mesh.position.copy(pos);
    mesh.quaternion.copy(owner.quat || owner.mesh.quaternion);
    G.scene.add(mesh);
    const w = {
      type, spec, mesh, owner, target, alive: true, t: 0,
      pos: pos.clone(), vel: vel.clone(),
      isMissile: !spec.bomb, isBomb: !!spec.bomb,
      phase: bay === 'main' || spec.bomb ? 'drop' : 'motor',
      dropTime: bay === 'main' ? 0.4 : 0.05,
      motorTime: type === 'aim9' || type === 'r73' ? 3 : type === 'agm84' ? 60 : 6,
      maxLife: type === 'agm84' ? 300 : spec.bomb ? 120 : 45,
      speed: vel.length(),
      team: owner.team,
      lostLock: false,
    };
    if (w.phase === 'drop' && !spec.bomb) w.vel.addScaledVector(new THREE.Vector3(0, -1, 0).applyQuaternion(mesh.quaternion), 6);   // ejector kicks it out
    if (spec.bomb) { G.Audio.bombDrop(); if (owner.isPlayer) G.feed(spec.short + ' away!', owner.cfg.hudRGB); }
    else if (owner.isPlayer || (G.player && owner.pos.distanceTo(G.player.pos) < 4000)) {
      setTimeout(() => G.Audio.missileLaunch(), bay === 'main' ? 400 : 0);
    }
    if (owner.isPlayer) {
      this.lastPlayerWeapon = w;
      const callout = { aim9: 'Fox two!', aim120: 'Fox three!', agm88: 'Magnum!', agm84: 'Bruiser away!' }[type];
      if (callout) G.radio('RAPTOR 1', callout, 2);
      // no lock? air-to-air missiles look for something in front of them
      if (!target && spec.kind === 'air') w.searching = true;
      if (!target && type === 'agm88') w.target = this.nearestSam(pos, owner.fwd);
    }
    this.list.push(w);
    return w;
  },

  // enemy weapons
  ENEMY: {
    r73: { short: 'R-73', kind: 'air', seeker: 'ir', speed: 820, turn: 35, dmg: 55, range: 9000 },
    r77: { short: 'R-77', kind: 'air', seeker: 'radar', speed: 1100, turn: 25, dmg: 60, range: 35000 },
    sam: { short: 'SAM', kind: 'air', seeker: 'radar', speed: 1000, turn: 22, dmg: 65, range: 25000 },
    bomb: { short: 'BOMB', bomb: true, dmg: 150, radius: 60 },
  },

  nearestSam(pos, fwd) {
    let best = null, bd = 1e9;
    for (const u of G.units) {
      if (!u.alive || !u.isSam) continue;
      const to = u.pos.clone().sub(pos); const d = to.length();
      if (fwd && to.normalize().dot(fwd) < 0.3) continue;
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  },

  bullet(pos, vel, owner, dmg) {
    if (this.bullets.length >= this.maxBullets) this.bullets.shift();
    this.bullets.push({ pos: pos.clone(), vel, owner, team: owner.team, life: 2.2, dmg });
  },

  flare(pos, vel, owner) {
    const f = { pos: pos.clone(), vel, life: 4, alive: true, isFlare: true, team: owner.team, kind: 'air' };
    this.flares.push(f);
  },

  // Every burning flare near a plane keeps trying to pull missiles away from it.
  // Heat seekers fall for flares a lot; radar missiles less (that's the chaff).
  // Works best when the missile is close (under 3 km), so time your flares!
  updateDecoys(dt) {
    for (const m of this.list) {
      if (!m.alive || !m.isMissile || m.phase === 'drop') continue;
      const T = m.target;
      if (!T || T.isFlare || !T.pos) continue;
      const dM = m.pos.distanceTo(T.pos);
      if (dM > 6000) continue;
      const ir = m.spec.seeker === 'ir';
      const ours = m.team === 'blue';           // our missiles are newer and harder to fool
      let rate = (ir ? 0.22 : 0.1) * (ours ? 0.3 : 1) * (dM < 3000 ? 1.6 : 1);
      for (const f of this.flares) {
        if (!f.alive || f.team !== T.team || f.pos.distanceTo(T.pos) > 600) continue;
        if (Math.random() < rate * dt) {
          m.target = f; m.decoyed = true;
          if (T.isPlayer) { G.feed('Your flares fooled a missile!', '#3dff6e'); G.Audio.tone(1200, 0.12, 0.06, 'sine'); }
          break;
        }
      }
    }
  },

  junk(mesh, pos, vel, quat) {
    const m = mesh.clone(); m.visible = true; m.scale.setScalar(1);
    m.position.copy(pos); m.quaternion.copy(quat);
    G.scene.add(m);
    this.junkList.push({ mesh: m, vel, spin: G.rand(-2, 2), t: 0 });
  },

  // ---------------- updating everything ----------------
  update(dt) {
    this.updateDecoys(dt);
    for (const w of this.list) if (w.alive) this.updateWeapon(w, dt);
    this.list = this.list.filter(w => {
      if (!w.alive) { G.scene.remove(w.mesh); return false; }
      return true;
    });
    this.updateBullets(dt);
    // flares burn and fall
    for (const f of this.flares) {
      f.life -= dt;
      f.vel.y -= 9.81 * dt; f.vel.multiplyScalar(1 - dt * 0.6);
      f.pos.addScaledVector(f.vel, dt);
      G.World.fire.spawn(f.pos, new THREE.Vector3(), 5, 0.12, [1, 0.9, 0.6]);
      if (Math.random() < 0.5) G.World.smoke.spawn(f.pos, new THREE.Vector3(), 2.5, 1.5, [0.85, 0.85, 0.85]);
      if (f.life <= 0) f.alive = false;
    }
    this.flares = this.flares.filter(f => f.alive);
    for (const j of this.junkList) {
      j.t += dt; j.vel.y -= 9.81 * dt; j.mesh.position.addScaledVector(j.vel, dt); j.mesh.rotation.x += j.spin * dt;
      if (j.mesh.position.y < G.groundHeight(j.mesh.position.x, j.mesh.position.z) || j.t > 30) { G.scene.remove(j.mesh); j.dead = true; }
    }
    this.junkList = this.junkList.filter(j => !j.dead);
  },

  updateWeapon(w, dt) {
    w.t += dt;
    const spec = w.spec;
    if (w.t > w.maxLife) { this.detonate(w, false); return; }
    const prev = w.pos.clone();

    if (w.isBomb) {
      // ---- bombs fall, guided ones steer toward the target ----
      w.vel.y -= 9.81 * dt * (spec.glide ? 0.45 : 1);
      w.vel.multiplyScalar(1 - dt * (spec.glide ? 0.01 : 0.02));
      const tgt = w.target && w.target.alive !== false ? (w.target.pos || w.target) : w.aimPoint;
      if (tgt && w.t > 0.5) {
        // guided bomb: tail fins turn it toward the target (no engine, so speed is kept, not added)
        const want = tgt.clone().sub(w.pos).normalize();
        const sp = w.vel.length();
        const dir = w.vel.clone().divideScalar(Math.max(sp, 1));
        const ang = Math.acos(G.clamp(dir.dot(want), -1, 1));
        const maxTurn = (spec.glide ? 0.5 : 0.35) * dt;
        if (ang > 1e-4) dir.lerp(want, Math.min(1, maxTurn / ang)).normalize();
        w.vel.copy(dir).multiplyScalar(sp);
      }
      if (spec.glide && w.mesh.userData.wing) w.mesh.userData.wing.scale.x = Math.min(1, w.t * 2) * 8 + 1;
    } else {
      // ---- missiles ----
      if (w.phase === 'drop') {
        w.vel.y -= 9.81 * dt;
        if (w.t > w.dropTime) { w.phase = 'motor'; w.speed = w.vel.length(); }
      } else {
        const motor = w.t < w.motorTime;
        const top = spec.speed + (w.owner.speed || 0) * 0.3;
        if (motor) w.speed = Math.min(top, w.speed + 380 * dt);
        else w.speed = Math.max(150, w.speed - 25 * dt);
        // target already destroyed? look for a new one in front of the missile
        if (w.target && w.target.alive === false && !w.target.isFlare && spec.kind === 'air' && w.team === 'blue') {
          w.target = null; w.searching = true; w.searchUntil = w.t + 3;
        }
        // search for a target if launched without a lock
        if (w.searching && w.t < (w.searchUntil || 4)) {
          const fwd = w.vel.clone().normalize();
          let best = null, bAng = 0.97;
          for (const u of G.units) {
            if (!u.alive || u.team === w.team || u.kind !== 'air') continue;
            const to = u.pos.clone().sub(w.pos); if (to.length() > spec.range * 0.6) continue;
            const c = to.normalize().dot(fwd); if (c > bAng) { bAng = c; best = u; }
          }
          if (best) { w.target = best; w.searching = false; }
        }
        // ECM: radar missiles can lose lock
        if (w.target && w.target.ecm && spec.seeker === 'radar' && !w.ecmRolled && w.pos.distanceTo(w.target.pos) < 5000) {
          w.ecmRolled = true; if (Math.random() < 0.3) { w.lostLock = true; if (w.target.isPlayer) G.feed('ECM fooled a missile!', '#36e8ff'); }
        }
        let dir = w.vel.clone().normalize();
        const tgt = !w.lostLock && w.target && w.target.alive !== false ? w.target : null;
        // lost its target (fooled by flares, or missed)? it self-destructs a few seconds later
        if (!tgt && !w.searching && w.type !== 'agm84') w.maxLife = Math.min(w.maxLife, w.t + 4);
        if (tgt) {
          const to = tgt.pos.clone().sub(w.pos);
          const dist = to.length();
          const tv = tgt.vel || new THREE.Vector3();
          const close = Math.max(100, w.speed - tv.dot(to.clone().normalize()));
          const tGo = Math.min(dist / close, 8);
          let aim = tgt.pos.clone().addScaledVector(tv, tGo);
          if (w.type === 'agm84' && dist > 2500) aim.y = Math.max(15, G.groundHeight(aim.x, aim.z) + 15);
          const want = aim.sub(w.pos).normalize();
          // lost it? (target behind the missile)
          if (want.dot(dir) < -0.1 && dist > 300) w.lostLock = true;
          const maxTurn = spec.turn * 9.81 / Math.max(w.speed, 100) * dt * (motor ? 1 : 0.7);
          const angle = Math.acos(G.clamp(dir.dot(want), -1, 1));
          if (angle > 0.0001) {
            const t = Math.min(1, maxTurn / angle);
            dir.lerp(want, t).normalize();
          }
          // proximity fuse
          if (this.closest(prev, w.pos, tgt.pos) < (tgt.isFlare ? 8 : 14)) {
            if (tgt.isFlare) { tgt.alive = false; this.detonate(w, false); return; }
            this.hit(w, tgt); return;
          }
        } else if (w.type === 'agm84') {
          dir.y = (Math.max(15, G.groundHeight(w.pos.x, w.pos.z) + 15) - w.pos.y) * 0.01;
          dir.normalize();
        }
        w.vel.copy(dir).multiplyScalar(w.speed);
        // smoke trail
        if (motor) {
          const tail = w.pos.clone().addScaledVector(dir, -2);
          G.World.fire.spawn(tail, new THREE.Vector3(), 2.2, 0.08, [1, 0.8, 0.5]);
          G.World.smoke.spawn(tail, new THREE.Vector3(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)), 2.2, w.type === 'sam' ? 6 : 3.5, [0.82, 0.82, 0.82]);
        }
      }
    }
    w.pos.addScaledVector(w.vel, dt);
    if (w.vel.lengthSq() > 1) w.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), w.vel.clone().normalize());
    w.mesh.position.copy(w.pos);
    // hit the ground / water / ship?
    const gh = G.groundHeight(w.pos.x, w.pos.z);
    if (w.pos.y <= gh) { w.pos.y = gh + 1; this.detonate(w, true); return; }
    if (w.isBomb || w.type === 'agm88' || w.type === 'agm84') {
      for (const u of G.units) {
        if (!u.alive || u.team === w.team || u.kind === 'air') continue;
        if (u.pos.distanceTo(w.pos) < (u.radius || 10)) { this.detonate(w, true); return; }
      }
    }
  },

  closest(a, b, p) {      // closest distance from point p to segment a-b
    const ab = b.clone().sub(a), ap = p.clone().sub(a);
    const t = G.clamp(ap.dot(ab) / Math.max(ab.lengthSq(), 1e-6), 0, 1);
    return a.clone().addScaledVector(ab, t).distanceTo(p);
  },

  hit(w, target) {
    w.alive = false;
    G.World.explode(w.pos, w.spec.bomb ? 2 : 0.8);
    if (target.damageBy) target.damageBy(w.spec.dmg * G.rand(0.85, 1.15), w.owner);
    if (w.spec.radius) this.areaDamage(w, target);
  },

  detonate(w, ground) {
    if (!w.alive) return;
    w.alive = false;
    const size = w.spec.bomb ? (w.type === 'gbu32' ? 3 : 1.8) : (w.spec.radius ? 1.5 : 0.7);
    G.World.explode(w.pos.clone(), size, { ground });
    if (w.spec.radius) this.areaDamage(w, null);
  },

  areaDamage(w, skip) {
    const R = w.spec.radius || 30;
    const all = G.units.concat(G.player ? [G.player] : []);
    for (const u of all) {
      if (!u.alive || u === skip) continue;
      const d = u.pos.distanceTo(w.pos);
      if (d < R + (u.radius || 0)) {
        const f = 1 - d / (R + (u.radius || 0)) * 0.6;
        if (u.team !== w.team || u.isPlayer === false) u.damageBy(w.spec.dmg * f, w.owner);
      }
    }
  },

  updateBullets(dt) {
    const all = G.units.concat(G.player && G.player.alive ? [G.player] : []);
    const tp = this.tracerPos;
    let n = 0;
    for (const b of this.bullets) {
      if (b.life <= 0) continue;
      b.life -= dt;
      const prev = b.pos.clone();
      b.vel.y -= 9.81 * dt;
      b.pos.addScaledVector(b.vel, dt);
      for (const u of all) {
        if (!u.alive || u.team === b.team) continue;
        if (Math.abs(u.pos.x - b.pos.x) > 400 || Math.abs(u.pos.z - b.pos.z) > 400) continue;
        if (this.closest(prev, b.pos, u.pos) < (u.radius || 8)) {
          u.damageBy(b.dmg, b.owner);
          b.life = 0;
          G.World.fire.spawn(b.pos, new THREE.Vector3(), 4, 0.2, [1, 0.8, 0.3]);
          if (Math.random() < 0.3) G.World.smoke.spawn(b.pos, new THREE.Vector3(), 4, 1.5, [0.3, 0.3, 0.3]);
          break;
        }
      }
      if (b.life > 0 && b.pos.y < G.groundHeight(b.pos.x, b.pos.z)) {
        b.life = 0;
        G.World.smoke.spawn(b.pos, new THREE.Vector3(0, 6, 0), 4, 1.2, [0.5, 0.45, 0.4]);
      }
      if (b.life > 0 && n < this.maxBullets) {
        const tail = b.pos.clone().addScaledVector(b.vel, -0.025);
        tp.set([b.pos.x, b.pos.y, b.pos.z, tail.x, tail.y, tail.z], n * 6);
        n++;
      }
    }
    this.bullets = this.bullets.filter(b => b.life > 0);
    this.tracers.geometry.setDrawRange(0, n * 2);
    this.tracers.geometry.attributes.position.needsUpdate = true;
  },

  // predicted bomb impact point (for the HUD's CCIP pipper)
  predictImpact(pos, vel, glide) {
    const p = pos.clone(), v = vel.clone();
    const dt = 0.25;
    for (let i = 0; i < 400; i++) {
      v.y -= 9.81 * dt * (glide ? 0.45 : 1);
      v.multiplyScalar(1 - dt * 0.02);
      p.addScaledVector(v, dt);
      if (p.y <= G.groundHeight(p.x, p.z)) return p;
    }
    return null;
  },
};
