// =====================================================================
//  player.js - YOUR F-22: flight physics, throttle, gear, weapons bays,
//  locking targets, firing, flares, damage, crashing and landing
// =====================================================================

G.Player = class {
  constructor(cfg) {
    this.cfg = cfg;
    this.team = 'blue'; this.kind = 'air'; this.isPlayer = true; this.name = 'Raptor 1';
    this.radius = 9; this.signature = 0.15;
    this.stores = Object.assign({}, cfg.stores);
    this.mesh = G.Models.f22(this.stores);
    this.parts = this.mesh.userData.parts;
    G.scene.add(this.mesh);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.quat = new THREE.Quaternion();
    this.gunAmmo = cfg.gunAmmo; this.flaresLeft = cfg.flares;
    this.maxFuel = 8200; this.fuel = this.maxFuel * cfg.fuelFrac;
    this.bingo = 1500;
    this.hp = 100; this.alive = true;
    this.throttle = 0; this.gear = true; this.gearPos = 1; this.flaps = 0; this.hook = false; this.hookPos = 0;
    this.airbrake = false; this.brakes = false; this.masterArm = true; this.lightsOn = true;
    this.canopyOpen = 0; this.canopyTarget = 0;
    this.engOn = [true, true]; this.engRPM = [1, 1]; this.engFire = [false, false];
    this.damage = { engL: 0, engR: 0, hyd: 0, radar: 0, wings: 0, fuel: 0 };
    this.ecm = false; this.nvg = false;
    this.selected = this.firstWeapon();
    this.lock = null; this.lockTime = 0; this.irLock = null; this.irTime = 0;
    this.bays = { main: { open: 0, hold: 0 }, side: [{ open: 0, hold: 0 }, { open: 0, hold: 0 }], manual: false, gun: 0 };
    this.queue = []; this.reload = {}; this.armT = 0;
    this.ctrl = { pitch: 0, roll: 0, yaw: 0 };
    this.g = 1; this.gSmooth = 1; this.maxG = 1; this.minG = 1; this.aoa = 0; this.mach = 0;
    this.gLimit = 9; this.gLimiterOn = true;
    this.blackout = 0; this.redout = 0; this.gloc = 0;
    this.mode = 'ground';
    this.groundSpeed = 0;
    this.autopilot = null; this.apAlt = 0; this.apHdg = 0;
    this.warnings = {};
    this.contacts = []; this.rwr = [];
    this.gunTimer = 0; this.gunSound = 0;
    this.dumping = false;
    this.lastMach = 0;
    this.kills = 0;
    this.t = 0;
    this.incoming = [];
    const fm = cfg.flight;
    this.fm = {
      arcade: fm === 'Arcade', sim: fm === 'Simulation',
      // the F-22 is very agile: lots of lift (tight turns) and a fast roll
      clMax: fm === 'Arcade' ? 3.0 : fm === 'Realistic' ? 2.4 : 2.0,
      rollRate: fm === 'Arcade' ? 4.4 : 3.9,
      pitchMax: fm === 'Arcade' ? 1.4 : 1.15,
    };
  }

  firstWeapon() {
    for (const k of ['aim120', 'aim9', 'gbu32', 'gbu39', 'agm88', 'agm84']) if (this.stores[k] > 0) return k;
    return 'gun';
  }

  // ---------------- placing the jet ----------------
  placeOnGround(pos, headingDeg) {
    this.pos.copy(pos);
    this.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -headingDeg * G.DEG);
    this.vel.set(0, 0, 0); this.groundSpeed = 0;
    this.mode = 'ground'; this.gear = true; this.gearPos = 1; this.throttle = 0;
    this.brakes = true;
  }
  placeInAir(pos, headingDeg, speed) {
    this.pos.copy(pos);
    this.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -headingDeg * G.DEG);
    this.vel.set(0, 0, -speed).applyQuaternion(this.quat);
    this.mode = 'flying'; this.gear = false; this.gearPos = 0; this.throttle = 0.7; this.brakes = false;
    this.liftoffT = this.t;
  }
  placeOnCatapult(pos) {
    this.placeOnGround(pos, 0);
    this.mode = 'cat'; this.brakes = false; this.catSpeed = 0;
  }

  get fwd() { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.quat); }
  get up() { return new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat); }
  get right() { return new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat); }
  get speed() { return this.vel.length(); }
  get alt() { return this.pos.y; }
  get agl() { return this.pos.y - G.groundHeight(this.pos.x, this.pos.z) - (this.gearPos > 0.5 ? G.GEAR_H : 1); }
  get heading() { return G.headingOf(this.fwd); }
  get pitchDeg() { return Math.asin(G.clamp(this.fwd.y, -1, 1)) / G.DEG; }
  get rollDeg() {
    const f = this.fwd, r = this.right;
    const flatRight = new THREE.Vector3(-f.z, 0, f.x).normalize();
    let a = Math.acos(G.clamp(r.dot(flatRight), -1, 1)) / G.DEG;
    return r.y > 0 ? -a : a;
  }
  get mass() {
    let m = 19700 + this.fuel;
    for (const k in this.stores) m += (this.stores[k] || 0) * ({ aim9: 85, aim120: 160, gbu32: 460, gbu39: 130, agm88: 360, agm84: 690 }[k] || 0);
    return m;
  }
  get stealthSig() { return (this.bays.main.open > 0.2 || this.bays.manual ? 0.5 : 0.15) * (this.ecm ? 2 : 1); }

  // =================================================================
  update(dt, inp) {
    this.t += dt;
    if (this.mode === 'dead') { this.updateDead(dt); this.syncMesh(dt); return; }
    if (this.mode === 'ejected' || this.mode === 'cutscene') { this.syncMesh(dt); return; }

    // pilot passed out from G's -> no control
    if (this.gloc > 0) { this.gloc -= dt; inp = { pitch: 0, roll: 0, yaw: 0 }; if (this.gloc <= 0) G.bigMessage('YOU WOKE UP!', 2); }

    // ---- throttle ----
    if (inp.throttleUp) this.throttle = Math.min(1, this.throttle + dt * 0.45);
    if (inp.throttleDown) this.throttle = Math.max(0, this.throttle - dt * 0.45);
    if (this.fuel <= 0 && !this.cfg.unlimitedFuel) this.throttle = 0;

    // ---- autopilot takes over the stick ----
    if (this.autopilot && (Math.abs(inp.pitch) > 0.3 || Math.abs(inp.roll) > 0.3)) { this.autopilot = null; G.feed('Autopilot OFF', '#ffb02e'); }
    if (this.autopilot) inp = this.autopilotInput(inp);

    // smooth the controls a little (feels like real hydraulics)
    const k = Math.min(1, dt * (this.fm.arcade ? 8 : 6));
    this.ctrl.pitch += (inp.pitch - this.ctrl.pitch) * k;
    this.ctrl.roll += (inp.roll - this.ctrl.roll) * k;
    this.ctrl.yaw += (inp.yaw - this.ctrl.yaw) * k;

    // engines spin up/down
    for (let i = 0; i < 2; i++) {
      const target = this.engOn[i] ? 1 : 0;
      this.engRPM[i] += (target - this.engRPM[i]) * Math.min(1, dt * 0.6);
    }

    // ---- moving parts (gear, hook, canopy, bays) ----
    const gTarget = this.gear ? 1 : 0;
    this.gearPos += G.clamp(gTarget - this.gearPos, -dt / 3, dt / 3);
    this.hookPos += G.clamp((this.hook ? 1 : 0) - this.hookPos, -dt, dt);
    this.canopyOpen += G.clamp(this.canopyTarget - this.canopyOpen, -dt / 3, dt / 3);
    this.updateBays(dt);

    if (this.mode === 'cat') this.updateCatapult(dt);
    else if (this.mode === 'ground' || this.mode === 'trapped') this.updateGround(dt);
    else this.updateFlight(dt);

    this.updateFuel(dt);
    this.updateWeapons(dt, inp);
    this.updateSensors(dt);
    this.updateWarnings(dt);
    this.updateEffects(dt);
    this.syncMesh(dt);
  }

  // ---------------- THRUST ----------------
  thrust() {
    const t = this.throttle;
    const MIL = 116000, AB = 156000;
    let per = t <= 0.85 ? (0.04 + t / 0.85 * 0.96) * MIL : MIL + (t - 0.85) / 0.15 * (AB - MIL);
    const rho = 1.225 * Math.exp(-this.pos.y / 8500);
    const altF = Math.pow(rho / 1.225, 0.7);
    let total = 0;
    total += per * this.engRPM[0] * (1 - this.damage.engL * 0.7);
    total += per * this.engRPM[1] * (1 - this.damage.engR * 0.7);
    return total * altF;
  }

  // ---------------- AIR PHYSICS ----------------
  updateFlight(dt) {
    const m = this.mass;
    const fwd = this.fwd, up = this.up, right = this.right;
    const wind = G.World.wind;
    const air = this.vel.clone().sub(wind);
    const as = Math.max(air.length(), 1);
    const vhat = air.clone().divideScalar(as);
    const rho = 1.225 * Math.exp(-this.pos.y / 8500);
    const q = 0.5 * rho * as * as;
    const S = 78;
    this.mach = as / (340 - this.pos.y * 0.004);

    // angle of attack and sideslip (in the plane's own frame)
    const inv = this.quat.clone().invert();
    const vl = air.clone().applyQuaternion(inv);
    const aoa = Math.atan2(-vl.y, -vl.z);
    const beta = Math.atan2(vl.x, -vl.z);
    this.aoa = aoa / G.DEG;

    // lift curve (stalls past the critical angle)
    const clA = 3.6;
    const flapCL = this.flaps * 0.35;
    const stallAoa = this.fm.clMax / clA;
    let cl;
    if (Math.abs(aoa) < stallAoa) cl = clA * aoa;
    else cl = Math.sign(aoa) * this.fm.clMax * Math.max(0.45, 1 - (Math.abs(aoa) - stallAoa) * 1.6);
    cl += flapCL;
    this.stalled = Math.abs(aoa) > stallAoa * 1.05 && !this.fm.arcade;

    // drag
    let cd0 = 0.021 + this.gearPos * 0.025 + this.flaps * 0.03 + (this.airbrake ? 0.06 : 0) + (this.bays.main.open > 0.1 ? 0.01 : 0) + this.damage.wings * 0.02;
    if (this.mach > 0.9) cd0 += G.smooth(0.9, 1.1, this.mach) * 0.022;
    const cd = cd0 + 0.12 * cl * cl;

    const liftDir = up.clone().sub(vhat.clone().multiplyScalar(up.dot(vhat))).normalize();
    const F = new THREE.Vector3();
    F.addScaledVector(liftDir, q * S * cl * (1 - this.damage.wings * 0.3));
    F.addScaledVector(vhat, -q * S * cd);
    F.addScaledVector(right, -q * S * 0.9 * beta);
    F.addScaledVector(fwd, this.thrust());
    F.y -= m * 9.81;
    const acc = F.divideScalar(m);

    // load factor (G force the pilot feels)
    const aNoG = acc.clone(); aNoG.y += 9.81;
    this.g = aNoG.dot(up) / 9.81;
    this.gSmooth += (this.g - this.gSmooth) * Math.min(1, dt * 5);
    this.maxG = Math.max(this.maxG, this.gSmooth); this.minG = Math.min(this.minG, this.gSmooth);

    // ---- fly-by-wire: stick asks for G, computer moves the nose ----
    const gLim = this.gLimiterOn ? this.gLimit : 12;
    const nCmd = this.ctrl.pitch >= 0 ? 1 + this.ctrl.pitch * (gLim - 1) : 1 + this.ctrl.pitch * 4;
    const clReq = nCmd * m * 9.81 / Math.max(q * S, 1);
    // the F-22 can fly at very high angles of attack (nose way above where it's going)
    const aoaMax = this.fm.arcade ? stallAoa * 0.95 : (this.fm.sim ? stallAoa * 1.6 : stallAoa * 1.35);
    const aoaReq = G.clamp((clReq - flapCL) / clA, -0.25, aoaMax);
    const ff = acc.dot(liftDir) / as;
    let pitchRate = ff + (aoaReq - aoa) * 4.5;
    const authority = G.clamp(q / 9000, 0.12, 1);
    // THRUST VECTORING: the F-22's engine nozzles tilt up and down, so the nose still swings
    // around fast even when you're slow (more throttle = more nozzle power)
    const rpm = (this.engRPM[0] + this.engRPM[1]) / 2;
    const tv = 0.5 * Math.min(1, this.throttle / 0.85) * rpm;
    const pitchAuth = Math.max(authority, tv);
    pitchRate = G.clamp(pitchRate, -this.fm.pitchMax * pitchAuth - 0.1, this.fm.pitchMax * pitchAuth + 0.1);
    // stability: arcade auto-coordinates turns
    const rollRate = this.ctrl.roll * this.fm.rollRate * authority * (1 - this.damage.hyd * 0.6);
    let yawRate = this.ctrl.yaw * 0.35 * authority + beta * 2.5;   // nose follows the airflow (no sideslip)
    // turbulence in storms/wind
    const tb = G.World.turbulence;
    if (tb > 0) { pitchRate += (Math.random() - 0.5) * tb * 0.25; }

    const dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitchRate * dt, -yawRate * dt, -rollRate * dt, 'XYZ'));
    this.quat.multiply(dq).normalize();
    this.pitchRate = pitchRate; this.rollRate = rollRate;

    this.vel.addScaledVector(acc, dt);
    this.pos.addScaledVector(this.vel, dt);

    // ---- touching the ground? ----
    this.checkGroundContact();
    // ceiling
    if (this.pos.y > 20000) this.vel.y = Math.min(this.vel.y, 0);
  }

  checkGroundContact() {
    const gh = G.groundHeight(this.pos.x, this.pos.z);
    const bottom = this.gearPos > 0.95 ? G.GEAR_H : 1.0;
    if (this.pos.y - bottom > gh) return;
    const vs = -this.vel.y;
    const roll = Math.abs(this.rollDeg), pitch = this.pitchDeg;
    const onWater = gh <= 0.01 && G.Terrain.height(this.pos.x, this.pos.z) <= 0 && !(G.carrier && G.carrier.deckHeightAt(this.pos.x, this.pos.z) !== null);
    const limitVS = this.fm.arcade ? 9 : 6;
    if (this.gearPos > 0.95 && vs < limitVS && roll < 20 && pitch > -6 && pitch < 22 && !onWater) {
      // touchdown!
      this.mode = 'ground';
      this.pos.y = gh + G.GEAR_H;
      const flat = this.fwd; flat.y = 0; flat.normalize();
      this.groundSpeed = Math.max(0, this.vel.dot(flat));
      this.vel.y = 0;
      this.touchdownVS = vs;
      G.Audio.clunk();
      if (G.base.isCarrier && G.carrier.deckHeightAt(this.pos.x, this.pos.z) !== null && this.hookPos > 0.9 && G.carrier.isWireZone(this.pos.x, this.pos.z)) {
        this.mode = 'trapped';
        const wire = G.randInt(1, 4);
        G.bigMessage('TRAP! WIRE ' + wire, 3, '#3dff6e');
        G.radio('LSO', wire === 3 ? 'Perfect! You caught the three wire!' : 'Nice trap, Raptor 1. Wire ' + wire + '.');
      } else if (vs > 3.5) G.feed('Hard landing: ' + vs.toFixed(1) + ' m/s', '#ffb02e');
      else G.feed('Smooth landing!', '#3dff6e');
    } else {
      this.crash(onWater ? 'You crashed into the water' : 'You crashed into the ground');
    }
  }

  // ---------------- GROUND ROLLING ----------------
  updateGround(dt) {
    const m = this.mass;
    const gh = G.groundHeight(this.pos.x, this.pos.z);
    // fell off a cliff, the deck or the runway end?
    if (this.pos.y - G.GEAR_H > gh + 1.5) { this.mode = 'flying'; return; }
    const rho = 1.225 * Math.exp(-this.pos.y / 8500);
    const v = this.groundSpeed;
    const q = 0.5 * rho * v * v;
    const S = 78;
    // steering (rudder pedals = nosewheel steering)
    const steer = this.ctrl.yaw * (v < 30 ? 0.6 : 0.12) * Math.min(1, v / 3 + 0.2);
    if (v > 0.1) this.quat.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -steer * dt));
    // nose rotation for takeoff
    const pitch = this.pitchDeg;
    let pitchRate = 0;
    if (v > 62 && this.ctrl.pitch > 0.1) pitchRate = 0.18 * this.ctrl.pitch;
    else if (pitch > 0.2) pitchRate = -0.12;
    if (pitch > 14 && pitchRate > 0) pitchRate = 0;
    if (pitch < 0 && pitchRate < 0) pitchRate = 0;
    if (pitchRate) this.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchRate * dt));
    // remove any roll
    const f = this.fwd;
    const hdg = Math.atan2(f.x, -f.z);
    const p = Math.asin(G.clamp(f.y, -1, 1));
    this.quat.setFromEuler(new THREE.Euler(p, -hdg, 0, 'YXZ'));

    const aoa = Math.max(0, p) + 0.02;
    const cl = 3.6 * aoa + this.flaps * 0.35;
    const lift = q * S * cl;
    const drag = q * S * (0.03 + this.gearPos * 0.025 + this.flaps * 0.03 + (this.airbrake ? 0.06 : 0));
    let fric = m * 9.81 * 0.015;
    // throttle at idle on the ground = gentle braking, so the jet rolls to a stop
    // instead of creeping forward forever on idle power
    const idle = this.throttle < 0.05 && this.mode !== 'trapped';
    const braking = this.brakes || idle;
    if (this.brakes) fric += m * 9.81 * 0.45;
    else if (idle) fric += m * 9.81 * 0.06;
    let a = (this.thrust() - drag - fric * Math.sign(v)) / m;
    if (idle && v < 0.5) a = Math.min(a, 0);
    if (this.mode === 'trapped') a = -26;
    if (braking && v < 0.5 && this.thrust() < m * 9.81 * 0.45) a = 0;
    this.groundSpeed = Math.max(0, v + a * dt);
    if (this.mode === 'trapped' && this.groundSpeed <= 0.5) { this.mode = 'ground'; this.groundSpeed = 0; }

    const flat = new THREE.Vector3(Math.sin(hdg), 0, -Math.cos(hdg));
    this.vel.copy(flat).multiplyScalar(this.groundSpeed);
    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = G.groundHeight(this.pos.x, this.pos.z) + G.GEAR_H;
    this.g = 1; this.gSmooth = 1; this.aoa = p / G.DEG; this.mach = v / 340;

    // rough ground off the runway = bumpy + slow
    if (!G.base.onRunway(this.pos.x, this.pos.z) && v > 5 && !this.offRunwayWarned) {
      this.offRunwayWarned = true; G.feed('Off the runway!', '#ffb02e');
    }
    if (G.base.onRunway(this.pos.x, this.pos.z)) this.offRunwayWarned = false;
    if (!G.base.onRunway(this.pos.x, this.pos.z) && v > 20) this.groundSpeed -= dt * 6;

    // LIFT OFF
    if (lift > m * 9.81 && this.mode === 'ground') {
      this.mode = 'flying';
      this.liftoffT = this.t;
      this.vel.y = 1.5;
      this.pos.y += 0.3;
      this.brakes = false;
      if (!this.tookOff) { this.tookOff = true; G.feed('Wheels up! Raise the gear (G)', '#3dff6e'); }
    }
    // canopy open at speed = ripped off!
    if (this.canopyOpen > 0.2 && v > 50) { this.canopyTarget = 0; this.canopyOpen = 0; G.feed('Canopy closed (too fast!)', '#ffb02e'); }
  }

  // ---------------- CATAPULT ----------------
  updateCatapult(dt) {
    this.pos.y = G.groundHeight(this.pos.x, this.pos.z) + G.GEAR_H;
    if (!this.catLaunching) { this.vel.set(0, 0, 0); return; }
    this.catSpeed += 34 * dt + this.thrust() / this.mass * dt;
    this.pos.z -= this.catSpeed * dt;
    this.vel.set(0, 0, -this.catSpeed);
    if (this.pos.z <= G.base.catEnd.z) {
      this.mode = 'flying';
      this.liftoffT = this.t;
      this.catLaunching = false;
      this.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 8 * G.DEG));
      this.vel.set(0, 2, -this.catSpeed);
      this.tookOff = true;
      G.feed('Off the cat! Gear up (G)', '#3dff6e');
    }
  }
  launchCatapult() {
    if (this.mode !== 'cat' || this.catLaunching) return;
    if (this.throttle < 0.6) { G.bigMessage('THROTTLE UP FIRST (R)', 2); return; }
    this.catLaunching = true;
    G.Audio.catapult();
    G.radio('SHOOTER', 'Launch! Have a good flight, Raptor 1.');
  }

  // ---------------- AUTOPILOT ----------------
  autopilotInput(inp) {
    const out = { pitch: 0, roll: 0, yaw: inp.yaw };
    const roll = this.rollDeg;
    let wantRoll = 0;
    if (this.autopilot === 'hdg') {
      let d = ((this.apHdg - this.heading + 540) % 360) - 180;
      wantRoll = G.clamp(d * 1.5, -35, 35);
    }
    if (this.autopilot === 'alt') wantRoll = roll;   // pilot rolls, AP holds altitude
    if (this.autopilot === 'alt') out.roll = inp.roll; else out.roll = G.clamp((wantRoll - roll) * 0.04, -1, 1);
    const wantVS = G.clamp((this.apAlt - this.pos.y) * 0.08, -40, 40);
    out.pitch = G.clamp((wantVS - this.vel.y) * 0.04, -0.6, 0.6);
    return out;
  }

  // ---------------- FUEL ----------------
  updateFuel(dt) {
    const t = this.throttle;
    let burn = (0.25 + (t <= 0.85 ? t / 0.85 * 1.3 : 1.3 + (t - 0.85) / 0.15 * 4.5)) * (this.engRPM[0] + this.engRPM[1]) / 2;
    if (this.damage.fuel > 0) burn += this.damage.fuel * 3;
    if (this.dumping) { burn += 25; if (this.fuel < 1000) { this.dumping = false; G.feed('Fuel dump stopped', '#ffb02e'); } }
    this.fuelFlow = burn;
    if (!this.cfg.unlimitedFuel) this.fuel = Math.max(0, this.fuel - burn * dt);
    if (this.fuel <= 0 && !this.cfg.unlimitedFuel && !this.flameoutShown) { this.flameoutShown = true; this.engOn = [false, false]; G.radio('BETTY', 'Engine flame out. Fuel empty.'); }
  }

  // ---------------- WEAPON BAY DOORS ----------------
  updateBays(dt) {
    const B = this.bays;
    const door = (b, speed) => {
      b.hold -= dt;
      const want = (b.hold > 0 || B.manual) ? 1 : 0;
      b.open += G.clamp(want - b.open, -dt * speed, dt * speed);
    };
    door(B.main, 3.2);
    door(B.side[0], 4); door(B.side[1], 4);
    B.gun = Math.max(0, B.gun - dt * 3);
    const P = this.parts;
    for (const d of P.bayDoors) d.rotation.z = d.userData.sign * B.main.open * 1.75;
    P.sideDoors.forEach((d, i) => (d.rotation.z = d.userData.sign * B.side[i].open * 1.6));
    P.gunDoor.rotation.z = -Math.min(1, B.gun) * 0.9;
    for (const w of P.weapons) {
      if (w.used) continue;
      if (w.bay === 'main') w.mesh.visible = B.main.open > 0.15;
      else if (w.bay === 'side') {
        const o = B.side[w.side].open;
        w.mesh.visible = o > 0.15;
        const ext = G.smooth(0.6, 1, o);
        w.mesh.position.x = (w.side === 0 ? -1 : 1) * (2.05 + ext * 0.45);
        w.mesh.position.y = -1.0 - ext * 0.35;
      }
    }
  }

  // ---------------- WEAPONS ----------------
  selectWeapon(k) {
    if (k !== 'gun' && !(this.stores[k] > 0)) { G.feed('No ' + G.WEAPONS[k].short + ' loaded', '#ff6060'); G.Audio.tone(200, 0.15); return; }
    if (k !== this.selected && k !== 'gun') this.armT = 1.0;      // a new weapon takes a second to get ready
    this.selected = k;
    this.lock = null; this.irLock = null;
    G.feed(G.WEAPONS[k].name + ' selected', this.cfg.hudRGB);
    G.Audio.click();
  }
  cycleWeapon() {
    const avail = G.WEAPON_KEYS.filter(k => k === 'gun' || this.stores[k] > 0);
    const i = avail.indexOf(this.selected);
    this.selectWeapon(avail[(i + 1) % avail.length]);
  }

  // targets the selected weapon can shoot at
  validTargets() {
    const w = G.WEAPONS[this.selected];
    const kind = !w || !w.kind ? 'air' : w.kind;
    return G.units.filter(u => u.alive && u.team === 'red' && (kind === 'air' ? u.kind === 'air' : kind === 'ship' ? u.kind === 'ship' : u.kind !== 'air'));
  }

  cycleTarget() {
    const fwd = this.fwd;
    const list = this.validTargets().map(u => {
      const to = u.pos.clone().sub(this.pos);
      const d = to.length();
      const ang = Math.acos(G.clamp(to.normalize().dot(fwd), -1, 1)) / G.DEG;
      return { u, d, ang };
    }).filter(o => o.d < this.lockRange(o.u) && o.ang < 75).sort((a, b) => a.ang - b.ang);
    if (!list.length) { this.lock = null; G.feed('No targets found - stealthy jets only show up when close', '#ffb02e'); return; }
    let idx = 0;
    if (this.lock) { const i = list.findIndex(o => o.u === this.lock); idx = (i + 1) % list.length; }
    this.lock = list[idx].u; this.lockTime = 0;
    G.Audio.lockTone(true);
  }

  // How far your radar can see a target. It depends on how big the target looks on radar
  // (its "rcs"): a MiG-29 shows up around 40 km, a stealthy J-20 only around 16 km.
  radarRange(u) {
    const setting = this.radarRangeSetting || 80000;
    const health = 1 - this.damage.radar * 0.7;
    if (u.kind !== 'air') return Math.min(setting, 45000) * health;
    const rcs = u.rcs !== undefined ? u.rcs : 5;
    return Math.min(setting, 40000 * Math.pow(rcs / 5, 0.25)) * health;
  }
  // Close enough to spot with your eyes / the jet's heat sensor, even if it's stealthy
  static get EYEBALL() { return 9000; }
  // Can you see this enemy at all (radar or eyes)? Undetected enemies don't show on the HUD or map.
  canSee(u) {
    const d = u.pos.distanceTo(this.pos);
    return d < Math.max(this.radarRange(u), u.kind === 'air' ? G.Player.EYEBALL : 0);
  }
  lockRange(u) { return Math.max(this.radarRange(u), u.kind === 'air' ? G.Player.EYEBALL : 0); }

  pressFire() {
    if (!this.alive || this.mode === 'dead') return;
    if (this.mode === 'cat') { this.launchCatapult(); return; }
    if (!this.masterArm) { G.feed('MASTER ARM is SAFE - turn it on (cockpit switch)', '#ffb02e'); G.Audio.tone(200, 0.15); return; }
    if (this.selected === 'gun') return;           // gun fires while held
    if (this.mode !== 'flying' && G.WEAPONS[this.selected].kind) { G.feed('Weapons are locked on the ground', '#ffb02e'); return; }
    const k = this.selected;
    if (!(this.stores[k] > 0)) { G.feed('Out of ' + G.WEAPONS[k].short, '#ff6060'); this.cycleWeapon(); return; }
    // the next missile/bomb needs a moment to get ready (no more spamming!)
    const wait = this.weaponWait();
    if (wait > 0) {
      if (!this.waitMsgT || this.t - this.waitMsgT > 0.6) { this.waitMsgT = this.t; G.feed(G.WEAPONS[k].short + ' getting ready... ' + wait.toFixed(1) + 's', '#ffb02e'); G.Audio.tone(220, 0.08, 0.06); }
      return;
    }
    this.reload[k] = { aim9: 1.2, aim120: 2.0, gbu32: 1.5, gbu39: 1.0, agm88: 2.5, agm84: 2.5 }[k] || 1.5;
    const salvo = this.ripple ? 2 : 1;
    for (let s = 0; s < salvo; s++) {
      if (!(this.stores[k] > 0)) break;
      if (!this.cfg.unlimitedAmmo) this.stores[k]--;
      const vis = this.parts.weapons.find(w => !w.used && w.type === k);
      if (vis) vis.used = true;
      const bay = vis ? vis.bay : G.WEAPONS[k].bay === 'ext' ? 'ext' : G.WEAPONS[k].bay;
      const side = vis && vis.bay === 'side' ? vis.side : (this.sideToggle = !this.sideToggle) ? 0 : 1;
      let target = this.selected === 'aim9' ? (this.irLock || this.lock) : this.lock;
      this.queue.push({ type: k, vis, bay, side, target, delay: s * 0.35 });
      if (bay === 'main') this.bays.main.hold = 1.6 + s * 0.4;
      if (bay === 'side') this.bays.side[side].hold = 1.2;
    }
  }

  // seconds until the selected weapon can fire again (0 = ready)
  weaponWait() {
    if (this.selected === 'gun') return Math.max(0, this.gunJam || 0);
    return Math.max(0, this.armT || 0, (this.reload && this.reload[this.selected]) || 0);
  }

  updateWeapons(dt, inp) {
    this.armT = Math.max(0, (this.armT || 0) - dt);
    for (const k in this.reload) this.reload[k] = Math.max(0, this.reload[k] - dt);
    // launch queued weapons once their bay door is open
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const q = this.queue[i];
      q.delay -= dt;
      let ready = q.delay <= 0;
      if (q.bay === 'main') ready = ready && this.bays.main.open > 0.95;
      if (q.bay === 'side') ready = ready && this.bays.side[q.side].open > 0.98;
      if (!ready) continue;
      this.queue.splice(i, 1);
      let pos;
      if (q.vis) { pos = q.vis.mesh.getWorldPosition(new THREE.Vector3()); q.vis.mesh.visible = false; q.vis.mesh.parent && (q.vis.mesh.scale.setScalar(0.0001)); }
      else pos = new THREE.Vector3(q.bay === 'side' ? (q.side ? 2.4 : -2.4) : 0, -1.3, -0.6).applyQuaternion(this.quat).add(this.pos);
      // VERY rare: the missile stays stuck on its launcher and never leaves
      if (Math.random() < 0.01) { G.feed('MALFUNCTION: ' + G.WEAPONS[q.type].short + ' stuck on the launcher - didn\'t fire', '#ff9040'); G.Audio.tone(300, 0.25, 0.08, 'sawtooth'); continue; }
      G.Weapons.launch(q.type, this, pos, this.vel.clone(), q.target, q.bay);
      if (q.bay === 'main') this.bays.main.hold = Math.max(this.bays.main.hold, 1.0);
    }
    // ---- GUN ----
    this.gunTimer -= dt;
    this.gunJam = Math.max(0, (this.gunJam || 0) - dt);
    // rare gun jam: about 1 in 70 times you start shooting, it jams for 3 seconds
    const startedFiring = inp.fire && !this.wasFiring && this.selected === 'gun' && this.mode === 'flying';
    this.wasFiring = !!inp.fire;
    if (startedFiring && this.gunJam <= 0 && (this.forceJam || Math.random() < 0.015)) {
      this.forceJam = false;
      this.gunJam = 3;
      G.feed('GUN JAMMED! Clearing it... (3 seconds)', '#ff9040'); G.Audio.tone(180, 0.3, 0.1, 'sawtooth');
    }
    if (inp.fire && this.gunJam <= 0 && this.selected === 'gun' && this.masterArm && this.mode === 'flying' && (this.gunAmmo > 0 || this.cfg.unlimitedAmmo)) {
      this.bays.gun = Math.min(1.3, this.bays.gun + dt * 8);
      if (this.bays.gun > 0.9 && this.gunTimer <= 0) {
        this.gunTimer = 0.04;
        if (!this.cfg.unlimitedAmmo) this.gunAmmo = Math.max(0, this.gunAmmo - 4);
        const muzzle = new THREE.Vector3(1.9, 0.5, -2.2).applyQuaternion(this.quat).add(this.pos);
        const dir = this.fwd.add(new THREE.Vector3(G.rand(-1, 1), G.rand(-1, 1), G.rand(-1, 1)).multiplyScalar(0.004)).normalize();
        G.Weapons.bullet(muzzle, this.vel.clone().addScaledVector(dir, 1050), this, 6);
        this.gunSound -= 1;
        if (this.gunSound <= 0) { G.Audio.gun(); this.gunSound = 2; }
        G.World.fire.spawn(muzzle, this.vel, 1.5, 0.05, [1, 0.8, 0.4]);
      }
    }
    // ---- target lock timers ----
    if (this.lock && (!this.lock.alive || this.lock.pos.distanceTo(this.pos) > this.lockRange(this.lock) * 1.1)) { this.lock = null; }
    if (this.lock) this.lockTime += dt;
    // Sidewinder seeker: growls when it sees a hot target
    if (this.selected === 'aim9' && this.mode === 'flying') {
      const fwd = this.fwd;
      let best = null, bestAng = 50;
      const cands = this.lock ? [this.lock] : G.units;
      for (const u of cands) {
        if (!u.alive || u.team !== 'red' || u.kind !== 'air') continue;
        const to = u.pos.clone().sub(this.pos); const d = to.length();
        if (d > 11000) continue;
        const ang = Math.acos(G.clamp(to.normalize().dot(fwd), -1, 1)) / G.DEG;
        if (ang < bestAng) { bestAng = ang; best = u; }
      }
      if (best !== this.irLock) { this.irLock = best; this.irTime = 0; }
      if (this.irLock) { this.irTime += dt; if (Math.random() < dt * 12) G.Audio.growl(); }
    } else this.irLock = null;
  }

  dropFlares() {
    if (this.flaresLeft <= 0 && !this.cfg.unlimitedAmmo) { G.feed('No flares left!', '#ff6060'); return; }
    if (!this.cfg.unlimitedAmmo) this.flaresLeft = Math.max(0, this.flaresLeft - 2);
    for (const s of [-1, 1]) {
      const p = new THREE.Vector3(s * 1.5, -0.5, 6).applyQuaternion(this.quat).add(this.pos);
      const v = this.vel.clone().multiplyScalar(0.7).add(new THREE.Vector3(s * 15, -20, 0).applyQuaternion(this.quat));
      G.Weapons.flare(p, v, this);
    }
    G.Audio.flare();
  }

  jettison() {
    let any = false;
    for (const w of this.parts.weapons) {
      if (w.used || w.bay !== 'ext') continue;
      w.used = true; any = true;
      const pos = w.mesh.getWorldPosition(new THREE.Vector3());
      w.mesh.visible = false;
      G.Weapons.junk(w.mesh, pos, this.vel.clone(), this.quat);
      this.stores[w.type] = Math.max(0, this.stores[w.type] - 1);
    }
    G.feed(any ? 'External stores jettisoned!' : 'Nothing on the pylons to jettison', '#ffb02e');
    G.Audio.clunk();
  }

  // ---------------- SENSORS: radar + warning receiver ----------------
  updateSensors(dt) {
    this.sensT = (this.sensT || 0) - dt;
    if (this.sensT > 0) return;
    this.sensT = 0.25;
    const fwd = this.fwd;
    this.contacts = [];
    for (const u of G.units) {
      if (!u.alive) continue;
      const to = u.pos.clone().sub(this.pos); const d = to.length();
      const az = Math.atan2(to.clone().applyQuaternion(this.quat.clone().invert()).x, -to.clone().applyQuaternion(this.quat.clone().invert()).z) / G.DEG;
      const range = u.team === 'blue' ? 120000 : this.lockRange(u);
      if (d < range && Math.abs(az) < (this.radarAz || 60)) this.contacts.push({ u, d, az, alt: u.pos.y });
    }
    // RWR: who is looking at us / shooting at us?
    this.rwr = [];
    for (const u of G.units) {
      if (!u.alive || u.team !== 'red') continue;
      if (u.target === this || (u.isSam && u.tracking === this)) {
        const to = u.pos.clone().sub(this.pos);
        this.rwr.push({ u, bearing: this.relBearing(to), d: to.length(), sym: u.rwrSym || 'U', launch: u.launching });
      }
    }
    this.incoming = G.Weapons.list.filter(m => m.alive && m.target === this && m.isMissile);
    for (const m of this.incoming) this.rwr.push({ bearing: this.relBearing(m.pos.clone().sub(this.pos)), d: m.pos.distanceTo(this.pos), sym: 'M', missile: true });
  }
  relBearing(to) {
    const l = to.clone().applyQuaternion(this.quat.clone().invert());
    return Math.atan2(l.x, -l.z) / G.DEG;
  }

  // ---------------- WARNINGS ----------------
  updateWarnings(dt) {
    const W = {};
    const vs = this.vel.y;
    if (this.mode === 'flying') {
      const agl = this.agl;
      const tti = vs < -5 ? agl / -vs : 99;
      const justTookOff = this.t - (this.liftoffT || -99) < 12;
      const landingSetup = this.gearPos > 0.9;           // gear down = you're probably landing, so don't nag
      if (!justTookOff) {
        if (!landingSetup && vs < -5 && tti < 5 && agl < 1500) W.pullUp = true;      // diving at the ground
        if (!landingSetup && agl < 40 && vs < -3) W.pullUp = true;                     // very low and sinking
        if (landingSetup && vs < -15 && agl < 300) W.pullUp = true;                    // landing, but falling way too fast
      }
      if (this.stalled && this.speed < 110) W.stall = true;
    }
    if (this.fuel < this.bingo && !this.cfg.unlimitedFuel) W.bingo = true;
    if (this.incoming.length) W.missile = true;
    if (this.engFire[0] || this.engFire[1]) W.fire = true;
    if (this.lock && this.selected !== 'gun') W.lock = true;
    this.warnT = (this.warnT || 0) - dt;
    if (this.warnT <= 0 && this.alive) {
      if (W.pullUp) { G.Audio.warning(); G.Audio.speak('Pull up', 'betty'); this.warnT = 1; }
      else if (W.missile) { G.Audio.tone(1300, 0.1, 0.08); setTimeout(() => G.Audio.tone(1300, 0.1, 0.08), 150); G.Audio.speak('Missile', 'betty'); this.warnT = 0.6; }
      else if (W.stall) { G.Audio.tone(500, 0.3, 0.08, 'sawtooth'); this.warnT = 0.6; }
      else if (W.fire) { G.Audio.speak('Engine fire', 'betty'); G.Audio.warning(); this.warnT = 2; }
      else if (W.bingo && !this.bingoSaid) { this.bingoSaid = true; G.Audio.speak('Bingo. Bingo.', 'betty'); }
    }
    this.warnings = W;
    // G-force blackout
    const mode = this.cfg.gfx;
    if (mode !== 'Off' && this.mode === 'flying') {
      const lim = mode === 'Strong' ? 6.5 : 8;
      if (this.gSmooth > lim) this.blackout += (this.gSmooth - lim) * dt * 0.22;
      else this.blackout -= dt * 0.25;
      if (this.gSmooth < -2.5) this.redout += dt * 0.4; else this.redout -= dt * 0.4;
      this.blackout = G.clamp(this.blackout, 0, 1); this.redout = G.clamp(this.redout, 0, 0.8);
      if (this.blackout >= 1 && this.gloc <= 0) { this.gloc = 3.5; G.bigMessage('G-LOC!', 2, '#ff4040'); }
    } else { this.blackout = Math.max(0, this.blackout - dt); this.redout = 0; }
    // sonic boom
    if (this.lastMach < 1 && this.mach >= 1) { G.Audio.burst(90, 1.2, 0.8); G.feed('SUPERSONIC! Mach 1', '#36e8ff'); }
    this.lastMach = this.mach;
  }

  // ---------------- DAMAGE ----------------
  damageBy(amount, src) {
    if (!this.alive) return;
    const dm = this.cfg.damage;
    if (dm === 'Invincible') { G.Cam.shake(0.5); return; }
    if (dm.startsWith('Hardcore')) amount = 999;
    this.hp -= amount;
    G.Cam.shake(Math.min(1.5, amount / 30));
    G.Audio.burst(500, 0.4, 0.6);
    if (amount > 8) {
      const sys = G.pick(['engL', 'engR', 'hyd', 'radar', 'wings', 'fuel']);
      this.damage[sys] = Math.min(1, this.damage[sys] + amount / 80);
      if ((sys === 'engL' || sys === 'engR') && Math.random() < 0.5) {
        this.engFire[sys === 'engL' ? 0 : 1] = true;
        G.radio('BETTY', 'Warning. Engine fire.');
      }
      G.feed('HIT! ' + { engL: 'Left engine', engR: 'Right engine', hyd: 'Hydraulics', radar: 'Radar', wings: 'Wing', fuel: 'Fuel tank' }[sys] + ' damaged', '#ff6060');
    }
    if (this.hp <= 0) this.die(src && src.name ? 'Shot down by ' + src.name : 'You were shot down');
  }

  die(reason) {
    if (!this.alive) return;
    if (G.mission && G.mission.respawn) { G.mission.respawn(reason); return; }
    this.alive = false; this.hp = 0;
    this.mode = 'dead';
    this.deathSpin = G.rand(1.5, 3) * (Math.random() < 0.5 ? -1 : 1);
    G.World.explode(this.pos, 1.5);
    G.Game.fail(reason, 3.5);
  }
  crash(reason) {
    if (!this.alive) return;
    if (G.mission && G.mission.respawn) { G.mission.respawn(reason); return; }
    this.alive = false; this.hp = 0; this.mode = 'dead';
    G.World.explode(this.pos.clone(), 3, { ground: true });
    this.mesh.visible = false; this.meshGone = true;
    this.vel.set(0, 0, 0);
    G.Game.fail(reason, 3);
  }
  updateDead(dt) {
    if (this.meshGone) return;
    this.vel.y -= 9.81 * dt;
    this.pos.addScaledVector(this.vel, dt);
    this.quat.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3 * dt, 0, this.deathSpin * dt)));
    G.World.fire.spawn(this.pos, new THREE.Vector3(), 6, 0.4, [1, 0.5, 0.15]);
    G.World.smoke.spawn(this.pos, new THREE.Vector3(0, 2, 0), 8, 4, [0.1, 0.1, 0.1]);
    if (this.pos.y < G.groundHeight(this.pos.x, this.pos.z) + 1) {
      G.World.explode(this.pos.clone(), 2.5, { ground: true });
      this.mesh.visible = false; this.meshGone = true;
    }
  }

  eject() {
    if (!this.alive && this.mode !== 'dead') return;
    if (this.mode === 'ejected') return;
    const was = this.mode;
    this.alive = false;
    this.mode = 'ejected';
    G.Cockpit.setVisible(false);
    G.Game.startEjection(this, was);
  }

  // ---------------- VISUAL EFFECTS ----------------
  updateEffects(dt) {
    const P = this.parts;
    // afterburner flames
    const ab = this.throttle > 0.86 ? (this.throttle - 0.86) / 0.14 : 0;
    P.ab.forEach((a, i) => {
      const rpm = this.engRPM[i];
      const on = ab * rpm;
      a.fl.visible = on > 0.02;
      const flick = 0.9 + Math.random() * 0.2;
      a.fl.scale.set(1, 1, (0.4 + on * 0.9) * flick);
      a.outer.material.opacity = 0.35 + on * 0.4;
      a.glowDisc.material.opacity = 0.2 + this.throttle * 0.6 * rpm;
    });
    // contrails high up, wingtip vapor at high G, fuel dump spray
    const f = this.fwd;
    if (this.mode === 'flying') {
      const back = this.vel.clone().multiplyScalar(0.1);
      if (this.pos.y > 8500) for (const s of [-1, 1]) G.World.smoke.spawn(new THREE.Vector3(s * 0.75, 0, 11).applyQuaternion(this.quat).add(this.pos), back, 3, 8, [0.95, 0.95, 0.95]);
      if (this.gSmooth > 5.5) for (const t of [P.tipL, P.tipR]) G.World.smoke.spawn(t.getWorldPosition(new THREE.Vector3()), back, 1.2, 0.6, [1, 1, 1]);
      if (this.dumping) for (const t of [P.tipL, P.tipR]) G.World.smoke.spawn(t.getWorldPosition(new THREE.Vector3()), back, 2.5, 2, [0.9, 0.9, 0.95]);
      if (this.mach > 0.95 && this.mach < 1.05) G.World.smoke.spawn(this.pos.clone().addScaledVector(f, -2), this.vel.clone().multiplyScalar(0.95), 9, 0.15, [1, 1, 1]);
    }
    // damage smoke + engine fire
    if (this.hp < 60 && this.alive) G.World.smoke.spawn(new THREE.Vector3(0, 0, 9).applyQuaternion(this.quat).add(this.pos), new THREE.Vector3(), 4, 3, [0.15, 0.15, 0.15]);
    for (let i = 0; i < 2; i++) if (this.engFire[i]) {
      const p = new THREE.Vector3(i ? -0.75 : 0.75, 0, 9).applyQuaternion(this.quat).add(this.pos);
      G.World.fire.spawn(p, new THREE.Vector3(), 3, 0.3, [1, 0.5, 0.1]);
      this.hp -= dt * 1.5;
      if (this.hp <= 0) this.die('Your engine fire spread');
    }
    // strobe light
    P.strobe.visible = this.lightsOn && (this.t % 1.2) < 0.08;
    for (const l of P.lights) l.visible = this.lightsOn;
  }

  syncMesh(dt) {
    const m = this.mesh;
    m.position.copy(this.pos);
    m.quaternion.copy(this.quat);
    const P = this.parts;
    // control surfaces move with your stick
    const pc = this.ctrl.pitch, rc = this.ctrl.roll, yc = this.ctrl.yaw;
    P.stabL.rotation.x = -pc * 0.35 - rc * 0.15; P.stabR.rotation.x = -pc * 0.35 + rc * 0.15;
    P.ailL.rotation.x = -rc * 0.4 + this.flaps * 0.3; P.ailR.rotation.x = rc * 0.4 + this.flaps * 0.3;
    const brake = this.airbrake ? 0.5 : 0;
    P.rudL.rotation.y = -yc * 0.4 + brake; P.rudR.rotation.y = -yc * 0.4 - brake;
    // landing gear
    for (const gr of P.gear) {
      const up = (1 - this.gearPos) * gr.userData.up;
      if (gr.userData.axis === 'x') gr.rotation.x = up; else gr.rotation.z = up;
      gr.visible = this.gearPos > 0.03;
    }
    P.hook.rotation.x = -this.hookPos * 0.6;
    P.hook.visible = this.hookPos > 0.02;
    // canopy bubble lifts up and tilts back when opened
    if (P.canopy && this.mode !== 'ejected') {
      const o = this.canopyOpen;
      P.canopy.position.set(0, 0.92 + o * 0.7, -4.5 + o * 0.6);
      P.canopy.rotation.x = o * 0.35;
    }
  }
};
