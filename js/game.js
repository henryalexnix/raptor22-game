// =====================================================================
//  game.js - the main game: starting missions, the game loop,
//  keyboard controls, cameras, winning/losing, ejecting
// =====================================================================

// ---------------------------------------------------------------------
//  CAMERAS
// ---------------------------------------------------------------------
G.Cam = {
  mode: 'cockpit', modes: ['cockpit', 'chase', 'far', 'flyby', 'weapon'],
  override: null, shakeAmt: 0, fov: 70, orbitYaw: 0, orbitPitch: 0,
  offset: null, flyPos: null,

  setMode(m) { this.mode = m; this.offset = null; this.flyPos = null; },
  next() {
    const i = this.modes.indexOf(this.mode);
    this.setMode(this.modes[(i + 1) % this.modes.length]);
    this.orbitYaw = 0; this.orbitPitch = 0;
    G.feed('Camera: ' + this.mode.toUpperCase(), '#9bb3d0');
  },
  orbit(dx, dy) { this.orbitYaw -= dx * 0.006; this.orbitPitch = G.clamp(this.orbitPitch + dy * 0.004, -1.2, 1.2); },
  zoom(d) { this.fov = G.clamp(this.fov + d * 5, 25, 90); },
  shake(a) { this.shakeAmt = Math.min(2, this.shakeAmt + a); },

  update(dt) {
    const cam = G.camera, P = G.player;
    let fov = this.fov;
    if (this.override) {
      cam.position.copy(this.override.pos);
      cam.up.set(0, 1, 0);
      cam.lookAt(this.override.look);
      fov = this.override.fov;
      P.mesh.visible = true;
    } else if (G.Game.ejectSeat) {
      const s = G.Game.ejectSeat;
      cam.position.copy(s.pos).add(new THREE.Vector3(12, 4, 12));
      cam.up.set(0, 1, 0); cam.lookAt(s.pos);
      fov = 55;
    } else {
      let mode = this.mode;
      const w = G.Weapons.lastPlayerWeapon;
      if (mode === 'weapon' && !(w && (w.alive || (this.weaponHold = (this.weaponHold || 0) - dt) > 0))) mode = 'chase';
      if (mode === 'cockpit' && !P.alive && P.mode !== 'ejected') mode = 'chase';
      P.mesh.visible = !P.meshGone && !(mode === 'cockpit');
      const F = P.fwd, U = P.up, R = P.right;
      if (mode === 'cockpit') {
        const eye = G.Cockpit.eye.clone();
        eye.y -= G.clamp(P.gSmooth - 1, -2, 8) * 0.006;       // your head sinks under G force
        cam.position.copy(eye.applyQuaternion(P.quat).add(P.pos));
        cam.quaternion.copy(P.quat).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(G.Cockpit.look.pitch, G.Cockpit.look.yaw, 0, 'YXZ')));
      } else if (mode === 'chase' || mode === 'far') {
        const dist = mode === 'far' ? 90 : 26;
        let want = F.clone().multiplyScalar(-dist).addScaledVector(U, dist * 0.22);
        want.applyAxisAngle(U, this.orbitYaw).applyAxisAngle(R, -this.orbitPitch);
        if (!this.offset) this.offset = want.clone();
        this.offset.lerp(want, 1 - Math.exp(-dt * 6));
        cam.position.copy(P.pos).add(this.offset);
        const gh = G.groundHeight(cam.position.x, cam.position.z) + 2;
        if (cam.position.y < gh) cam.position.y = gh;
        cam.up.copy(U).lerp(new THREE.Vector3(0, 1, 0), 0.4).normalize();
        cam.lookAt(P.pos.clone().addScaledVector(F, 8));
      } else if (mode === 'flyby') {
        const sp = Math.max(P.speed, 30);
        if (!this.flyPos || this.flyPos.distanceTo(P.pos) > 1600 || (P.pos.clone().sub(this.flyPos).dot(F) > 500)) {
          this.flyPos = P.pos.clone().addScaledVector(F, sp * 3 + 150).addScaledVector(R, 35).add(new THREE.Vector3(0, 8, 0));
          const gh = G.groundHeight(this.flyPos.x, this.flyPos.z) + 3;
          if (this.flyPos.y < gh) this.flyPos.y = gh;
        }
        cam.position.copy(this.flyPos); cam.up.set(0, 1, 0); cam.lookAt(P.pos);
        fov = 40;
      } else if (mode === 'weapon') {
        if (w.alive) { this.weaponHold = 2.5; this.lastWPos = w.pos.clone(); this.lastWDir = w.vel.clone().normalize(); }
        const d = this.lastWDir || F;
        cam.position.copy(this.lastWPos).addScaledVector(d, -14).add(new THREE.Vector3(0, 3, 0));
        cam.up.set(0, 1, 0); cam.lookAt(this.lastWPos.clone().addScaledVector(d, 40));
      }
    }
    // camera shake (explosions, catapult, hits)
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt * 0.25;
      cam.position.add(new THREE.Vector3(G.rand(-s, s), G.rand(-s, s), G.rand(-s, s)));
      this.shakeAmt *= Math.exp(-dt * 5);
    }
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  },
};

// ---------------------------------------------------------------------
//  THE GAME
// ---------------------------------------------------------------------
// the green instruction box for tutorials
G.Tutorial = {
  show(n, total, text) {
    const el = document.getElementById('tutorialBox');
    el.classList.remove('hidden');
    el.innerHTML = `<div class="tstep">FLIGHT SCHOOL - STEP ${n} OF ${total}</div>${text}`;
    G.Audio.speak(text, 'radio', true);     // interrupt: stop talking about the old step first
  },
  hide() { document.getElementById('tutorialBox').classList.add('hidden'); },
  // live coach line at the bottom of the tutorial box (used while landing)
  coach(html, stats, changed) {
    const box = document.getElementById('tutorialBox');
    let el = document.getElementById('coachLine');
    if (!el) { el = document.createElement('div'); el.id = 'coachLine'; box.appendChild(el); }
    el.innerHTML = `<div class="ctitle">COACH - DO THIS NOW:</div>${html}<div class="cstats">${stats}</div>`;
    // say it out loud when the advice changes (not over and over)
    const now = performance.now();
    if (changed && now - (this.lastSay || 0) > 2500) {
      this.lastSay = now;
      G.Audio.speak(html, 'radio', true);
      G.Audio.tone(1100, 0.08, 0.05, 'sine');
    }
  },
};

G.Game = {
  state: 'menu', keys: {}, waypoints: [], wpIndex: 0, missionTime: 0, kills: 0, score: 0, grace: Infinity,

  boot() {
    // renderer (draws the 3D world)
    // smooth edges (antialias) are skipped on Chromebooks to keep the game fast
    const r = new THREE.WebGLRenderer({ antialias: !G.isLowEnd(), logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    r.setSize(window.innerWidth, window.innerHeight);
    r.domElement.id = 'game3d';
    r.domElement.style.display = 'none';
    document.body.prepend(r.domElement);
    G.renderer = r;
    G.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 200000);
    window.addEventListener('resize', () => {
      r.setSize(window.innerWidth, window.innerHeight);
      G.camera.aspect = window.innerWidth / window.innerHeight; G.camera.updateProjectionMatrix();
    });
    G.Builder.init();
    G.HUD.init();
    this.setupMenus();
    this.setupKeys();
    this.clock = new THREE.Clock();
    const loop = () => { requestAnimationFrame(loop); this.frame(); };
    loop();
  },

  show(id) {
    for (const s of ['menu', 'builder', 'briefing', 'controls', 'loading', 'pause', 'endScreen', 'tutorialMenu']) document.getElementById(s).classList.toggle('hidden', s !== id);
  },

  setupMenus() {
    const $ = (id) => document.getElementById(id);
    const click = (id, fn) => ($(id).onclick = () => { G.Audio.init(); G.Audio.click(); fn(); });
    click('btnQuick', () => this.quickMission());
    click('btnBuilder', () => { this.show('builder'); G.Builder.render(); });
    click('btnControls', () => { this.controlsFrom = 'menu'; this.show('controls'); });
    click('btnControlsBack', () => this.show(this.controlsFrom || 'menu'));
    click('btnBack', () => this.show('menu'));
    click('btnRandom', () => G.Builder.randomize());
    click('btnReset', () => { G.resetSettings(); G.Builder.render(); });
    click('btnLaunch', () => this.briefing(G.buildConfig()));
    click('btnBriefBack', () => { this.show('builder'); G.Builder.render(); });
    click('btnStart', () => this.startMission(this.pendingCfg));
    click('btnResume', () => this.pause(false));
    const again = () => (this.mode === 'bomber' ? G.Bomber.start() : this.startMission(G.config));
    click('btnRestart', again);
    click('btnBomber', () => G.Bomber.start());
    click('btnQuit', () => this.quit());
    click('btnEndRestart', again);
    click('btnEndBuilder', () => this.quit());
    const full = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); };
    click('btnFull', full);
    click('btnFull2', full);
    if (G.isLowEnd()) document.getElementById('lowEndNote').textContent = 'Low-power computer detected (like a Chromebook): using the fastest graphics. You can change it in the Match Builder.';
    click('btnTutorial', () => this.show('tutorialMenu'));
    click('btnTut1', () => this.startTutorial(0));
    click('btnTut2', () => this.startTutorial(1));
    click('btnTut3', () => this.startTutorial(2));
    click('btnTut4', () => this.startTutorial(3));
    click('btnTutBack', () => this.show('menu'));
    click('btnEndNext', () => this.startTutorial(G.config.tutorialIndex + 1));
  },

  // sets up a safe, simple world for each flight school lesson
  startTutorial(i) {
    const save = Object.assign({}, G.choice), saveL = G.loadoutIndex, saveC = Object.assign({}, G.customLoadout);
    G.resetSettings();
    for (const k of ['voice', 'hudColor', 'units', 'graphics']) G.choice[k] = save[k];
    const set = (id, val) => { const s = G.SETTINGS_DEF.find(x => x.id === id); G.choice[id] = Math.max(0, s.options.indexOf(val)); };
    set('time', 'Noon'); set('weather', i === 0 ? 'Scattered Clouds' : 'Clear'); set('wind', 'Calm');
    set('damage', 'Invincible'); set('fuel', i === 3 ? '100%' : 'Unlimited'); set('gfx', i === 3 ? 'Normal' : 'Off'); set('sams', 'None');   // lesson 4 needs real fuel (leak) and blackouts
    set('enemySkill', 'Rookie'); set('enemyMissiles', 'Guns Only'); set('seed', 'Layout A'); set('flight', 'Realistic');
    set('map', i === 1 ? 'Desert' : 'Forest Valley');
    set('start', i === 2 ? 'Air Base' : 'In the Air'); set('cutscene', 'Off (you fly it)'); set('airStart', 'Medium (3,000 m)');
    set('wingmen', i === 1 ? '1' : '0');
    G.loadoutIndex = G.LOADOUTS.findIndex(l => l.custom);
    Object.assign(G.customLoadout, { aim9: 1, aim120: 2, gbu32: 1, gbu39: 0, agm88: 0, agm84: 0, gun: 1, flares: 2 });
    const cfg = G.buildConfig();
    cfg.mission = G.Missions.TUTORIALS[i];
    cfg.tutorialIndex = i;
    Object.assign(G.choice, save); G.loadoutIndex = saveL; Object.assign(G.customLoadout, saveC);
    this.briefing(cfg);
  },

  quickMission() {
    const save = Object.assign({}, G.choice), saveL = G.loadoutIndex;
    G.choice.mission = 0;
    G.choice.start = G.randInt(0, 6);
    G.choice.time = G.randInt(0, 5);
    G.choice.weather = G.randInt(0, 4);
    G.choice.map = G.randInt(0, 5);
    G.choice.enemyCount = G.randInt(1, 3);
    G.choice.cutscene = 0;
    G.loadoutIndex = 0;
    const cfg = G.buildConfig();
    Object.assign(G.choice, save); G.loadoutIndex = saveL;
    this.briefing(cfg);
  },

  briefing(cfg) {
    this.pendingCfg = cfg;
    document.getElementById('briefTitle').textContent = cfg.mission.toUpperCase();
    document.getElementById('briefText').textContent = G.Missions.BRIEFS[cfg.mission];
    const rows = [
      ['Take off from', cfg.start], ['Terrain', cfg.map], ['Time', cfg.time], ['Weather', cfg.weather],
      ['Enemies', cfg.enemyCount + ' x ' + cfg.enemyType], ['Enemy skill', cfg.enemySkill], ['Wingmen', cfg.wingmen],
      ['SAM sites', cfg.sams], ['Loadout', cfg.loadoutName], ['Flight model', cfg.flight],
    ];
    document.getElementById('briefSummary').innerHTML = rows.map(([a, b]) => `<div><b>${a}:</b> ${b}</div>`).join('');
    this.show('briefing');
  },

  // ================= START A MISSION =================
  startMission(cfg) {
    this.show('loading');
    document.getElementById('loadingText').textContent = 'Building the world...';
    document.getElementById('gameUI').classList.add('hidden');
    setTimeout(() => {
      try { this.build(cfg); }
      catch (e) {
        console.error(e);
        document.getElementById('loadingText').textContent = 'Oops! Something broke: ' + e.message;
      }
    }, 50);
  },

  build(cfg) {
    if (this.mode === 'bomber') G.Bomber.stop();
    G.config = cfg;
    G.Audio.init();
    G.Audio.voiceMode = cfg.voice;
    G.Audio.stopEngine();
    if (window.speechSynthesis) speechSynthesis.cancel();
    // throw away the old world
    if (G.scene) G.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    G.scene = new THREE.Scene();
    G.units = [];
    G.carrier = null; G.base = null; G.mission = null;
    G.Models._mats = {};
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();   // menu buttons must not keep keyboard focus (Space/Enter would click them again)
    this.ended = false; this.kills = 0; this.score = 0; this.missionTime = 0; this.ejectSeat = null; this.autoThrottle = 0;
    this.grace = Infinity; this.graceSet = false; this.lastWingCmd = null; this.homeWP = null;
    G.Tutorial.hide();
    // Chromebook mode draws the 3D world at 75% size (much faster, slightly softer picture)
    G.renderer.setPixelRatio([0.75, 1, 1, Math.min(window.devicePixelRatio, 2)][G.choice.graphics]);

    const pads = G.Bases.plan(cfg);
    G.World.build(cfg);
    G.Terrain.build(cfg, pads);
    G.Bases.build(cfg);
    G.Weapons.init();
    G.player = new G.Player(cfg);
    G.Cockpit.init();
    G.Cockpit.look = { yaw: 0, pitch: -8 * G.DEG };
    G.Cam.setMode('cockpit');
    G.Cam.fov = 70;
    G.HUD.colorIndex = G.choice.hudColor; G.HUD.brightness = 1;
    document.getElementById('killFeed').innerHTML = '';
    G.renderer.domElement.style.filter = '';
    this.nvg = false;

    const M = G.Missions.setup(cfg);
    this.waypoints = M.waypoints;
    this.wpIndex = 0;

    // ---- where do we start? ----
    const P = G.player;
    const base = G.base;
    let cut = cfg.cutsceneMode;
    if (cfg.mission === 'Landing Training') {
      const t = base.approach.touch;
      const dist = base.isCarrier ? 7000 : 10000;
      let alt = t.y + (base.isCarrier ? 380 : 600);
      // make sure we don't start inside a mountain on the way in
      for (let d = 0; d <= dist; d += 250) alt = Math.max(alt, G.groundHeight(t.x, t.z + d) + 250 * (d / dist) + 150 * (d / dist));
      P.placeInAir(new THREE.Vector3(t.x, alt, t.z + dist), 0, 135);
      P.throttle = 0.45;
      P.quat.setFromEuler(new THREE.Euler(-2 * G.DEG, 0, 0));
      cut = 'none';
    } else if (cfg.start === 'In the Air') {
      const dir = M.T.clone().sub(base.pos).setY(0).normalize();
      const p = base.pos.clone().addScaledVector(dir, 3000);
      p.y = Math.max(cfg.airStartAlt, G.groundHeight(p.x, p.z) + 400);
      P.placeInAir(p, G.headingOf(dir), 230);
      cut = 'none';
    }
    this.state = 'playing';
    G.renderer.domElement.style.display = 'block';
    document.getElementById('gameUI').classList.remove('hidden');
    this.show(null);
    G.Audio.startEngine();
    if (cut === 'full' || cut === 'short') {
      const mode = cfg.mission === 'Takeoff Training' ? (cut === 'full' ? 'taxi' : null) : cut;
      if (mode) G.Cutscene.start(mode, () => this.afterTakeoff());
      else this.placeOnRunway();
    } else if (cut === 'off') this.placeOnRunway();
    if (cfg.mission === 'Takeoff Training' && cut === 'short') this.placeOnRunway();
    G.bigMessage(cfg.mission.toUpperCase(), 3);
  },

  placeOnRunway() {
    const P = G.player;
    if (G.base.isCarrier) { P.placeOnCatapult(G.base.catStart); if (G.base.extras.jbd) G.base.extras.jbd.rotation.x = -0.5; }
    else { P.placeOnGround(G.base.lineup, 0); if (G.base.extras.doors) G.base.extras.doorsOpen = 1; }
    P.flaps = 0.5;
    G.Cam.setMode('cockpit');
  },

  afterTakeoff() {},

  // ================= MAIN LOOP =================
  frame() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (this.state !== 'playing' && this.state !== 'paused' && this.state !== 'ended') return;
    if (this.mode === 'bomber') {           // FORTRESS GUNNERS mode has its own update + HUD
      if (this.state === 'playing' || this.state === 'ended') G.Bomber.update(dt);
      G.renderer.render(G.scene, G.camera);
      G.Bomber.drawHUD(dt);
      return;
    }
    if (this.state === 'playing' || this.state === 'ended') this.update(dt);
    G.renderer.render(G.scene, G.camera);
    G.HUD.draw(dt);
  },

  input() {
    const k = this.keys;
    const inp = {
      pitch: (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0),
      roll: (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0),
      yaw: (k.KeyE ? 1 : 0) - (k.KeyQ ? 1 : 0),
      throttleUp: !!k.KeyR, throttleDown: !!k.KeyF,
      fire: !!k.Space,
    };
    return inp;
  },

  update(dt) {
    const P = G.player;
    if (G.Cutscene.active) G.Cutscene.update(dt);
    else {
      const inp = this.input();
      // auto throttle
      if (this.autoThrottle) {
        if (inp.throttleUp || inp.throttleDown) { this.autoThrottle = 0; G.feed('Auto throttle OFF', '#ffb02e'); }
        else P.throttle = G.clamp(P.throttle + (this.autoThrottle - P.speed) * 0.01 * dt * 10, 0, 1);
      }
      P.brakes = !!this.keys.KeyZ;
      P.update(dt, inp);
      if (this.state === 'playing') this.missionTime += dt;
      // 25 calm seconds after you get airborne before anyone can fire missiles at you
      if (!this.graceSet && P.mode === 'flying') { this.graceSet = true; this.grace = this.missionTime + 25; }
    }
    for (const u of G.units) u.update(dt);
    G.Weapons.update(dt);
    G.Bases.update(dt);
    if (this.state === 'playing' && !G.Cutscene.active && G.mission && G.mission.update && !this.ended) {
      G.mission.update(dt);
      if (G.config.timeLimitS && this.missionTime > G.config.timeLimitS) {
        if (G.mission.survival || G.config.mission === 'Free Flight') this.win('Time is up!');
        else this.fail('You ran out of time!');
      }
    }
    this.updateEject(dt);
    // air show smoke
    if (P.smoke && P.alive && P.mode === 'flying') {
      const c = [[1, 0.2, 0.2], [1, 1, 1], [0.2, 0.4, 1]][Math.floor(this.missionTime * 2) % 3];
      G.World.smoke.spawn(new THREE.Vector3(0, 0, 10).applyQuaternion(P.quat).add(P.pos), new THREE.Vector3(), 4, 10, c);
    }
    G.Cockpit.update(dt);
    G.Cam.update(dt);
    G.World.update(dt, G.camera.position);
    const rpm = (P.engRPM[0] + P.engRPM[1]) / 2;
    G.Audio.updateEngine(P.alive ? P.throttle : 0, P.speed, G.Cam.mode === 'cockpit', P.alive ? rpm : 0);
    // blackout / redout overlay
    const bo = document.getElementById('blackout');
    const black = Math.max(P.blackout, G.Cockpit.hypoxia * 0.85, P.gloc > 0 ? 1 : 0);
    if (P.redout > black) { bo.style.background = '#a00000'; bo.style.opacity = P.redout * 0.8; }
    else { bo.style.background = '#000'; bo.style.opacity = black; }
  },

  // ================= KEYS =================
  setupKeys() {
    window.addEventListener('keydown', (e) => {
      if (this.state !== 'playing' && this.state !== 'paused') return;
      G.Audio.init();
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.repeat) { this.keys[e.code] = true; return; }
      this.keys[e.code] = true;
      const P = G.player;
      if (e.code === 'Escape' || e.code === 'KeyP') { this.pause(this.state === 'playing'); return; }
      if (this.state !== 'playing') return;
      if (this.mode === 'bomber') { G.Bomber.onKey(e.code); return; }
      if (e.code === 'Enter' && G.Cutscene.active) { G.Cutscene.skip(); return; }
      if (G.Cutscene.active) return;
      switch (e.code) {
        case 'Space': P.pressFire(); break;
        case 'KeyG': this.toggleGear(); break;
        case 'KeyH': this.toggleHook(); break;
        case 'KeyK': this.cycleFlaps(); break;
        case 'KeyB': this.toggleAirbrake(); break;
        case 'KeyO': this.toggleBay(); break;
        case 'KeyX': P.dropFlares(); break;
        case 'KeyT': P.cycleTarget(); break;
        case 'KeyV': G.Cam.next(); break;
        case 'KeyN': this.toggleNVG(); break;
        case 'KeyC': G.Cockpit.look = { yaw: 0, pitch: -8 * G.DEG }; G.Cam.orbitYaw = 0; G.Cam.orbitPitch = 0; G.Cam.fov = 70; break;
        case 'Digit1': P.selectWeapon('gun'); break;
        case 'Digit2': P.selectWeapon('aim9'); break;
        case 'Digit3': P.selectWeapon('aim120'); break;
        case 'Digit4': P.selectWeapon('gbu32'); break;
        case 'Digit5': P.selectWeapon('gbu39'); break;
        case 'Digit6': P.selectWeapon('agm88'); break;
        case 'Digit7': P.selectWeapon('agm84'); break;
        case 'Numpad7': case 'BracketLeft': this.wingCommand('attack'); break;
        case 'Numpad8': case 'BracketRight': this.wingCommand('cover'); break;
        case 'Numpad9': case 'Backslash': this.wingCommand('form'); break;
      }
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; });
  },

  // ================= COCKPIT / KEY ACTIONS =================
  toggleGear() {
    const P = G.player;
    if (P.mode === 'ground' || P.mode === 'cat' || P.mode === 'trapped') { G.feed('Can\'t raise the gear on the ground!', '#ffb02e'); return; }
    P.gear = !P.gear; G.Audio.clunk();
    G.feed('Gear ' + (P.gear ? 'DOWN' : 'UP'), '#9bb3d0');
  },
  toggleHook() { const P = G.player; P.hook = !P.hook; G.Audio.clunk(); G.feed('Hook ' + (P.hook ? 'DOWN' : 'UP'), '#9bb3d0'); },
  cycleFlaps() { const P = G.player; P.flaps = P.flaps >= 1 ? 0 : P.flaps + 0.5; G.feed('Flaps ' + ['UP', 'HALF', 'FULL'][P.flaps * 2], '#9bb3d0'); },
  toggleAirbrake() { const P = G.player; P.airbrake = !P.airbrake; G.feed('Speed brake ' + (P.airbrake ? 'OUT' : 'IN'), '#9bb3d0'); },
  toggleBay() { const P = G.player; P.bays.manual = !P.bays.manual; G.Audio.clunk(); G.feed('Weapon bay doors ' + (P.bays.manual ? 'OPEN' : 'CLOSED'), '#9bb3d0'); },
  toggleECM() { const P = G.player; P.ecm = !P.ecm; G.feed('ECM jammer ' + (P.ecm ? 'ON (missiles miss more, but enemies see you)' : 'OFF'), '#36e8ff'); },
  toggleNVG() {
    this.nvg = !this.nvg;
    G.renderer.domElement.style.filter = this.nvg ? 'brightness(2.6) contrast(1.15) sepia(1) hue-rotate(65deg) saturate(3.5)' : '';
    G.feed('Night vision ' + (this.nvg ? 'ON' : 'OFF'), '#3dff6e');
  },
  toggleCanopy() {
    const P = G.player;
    const opening = !P.canopyTarget;
    // you can always close it; opening needs you on the ground and nearly stopped (under ~15 knots)
    if (opening && (!(P.mode === 'ground' || P.mode === 'cat') || P.speed > 8)) {
      G.feed(P.mode === 'flying' ? 'Can\'t open the canopy while flying!' : 'Slow down first (pull throttle to idle with F, brakes Z) to open the canopy', '#ffb02e');
      return;
    }
    P.canopyTarget = opening ? 1 : 0;
    G.feed('Canopy ' + (opening ? 'OPENING' : 'CLOSING'), '#36e8ff');
    G.Audio.burst(300, 1.5, 0.15);
  },
  toggleAutoThrottle() {
    const P = G.player;
    this.autoThrottle = this.autoThrottle ? 0 : Math.max(P.speed, 100);
    G.feed(this.autoThrottle ? 'Auto throttle holding ' + G.HUD.fmtSpd(this.autoThrottle) + ' ' + G.HUD.spdUnit() : 'Auto throttle OFF', '#36e8ff');
  },
  setAutopilot(mode) {
    const P = G.player;
    if (P.mode !== 'flying') { G.feed('Autopilot only works in the air', '#ffb02e'); return; }
    if (P.autopilot === mode) { P.autopilot = null; G.feed('Autopilot OFF', '#ffb02e'); return; }
    P.autopilot = mode; P.apAlt = P.pos.y;
    if (mode !== 'hdg' || !P.apHdgSet) P.apHdg = Math.round(P.heading);
    G.feed('Autopilot: ' + { level: 'LEVEL FLIGHT', alt: 'ALTITUDE HOLD', hdg: 'HEADING HOLD ' + P.apHdg + '°' }[mode], '#36e8ff');
  },
  callTower() {
    const P = G.player, b = G.base;
    const d = P.pos.distanceTo(b.pos);
    const who = b.isCarrier ? 'MOTHER' : 'TOWER';
    if (d < 15000) G.radio(who, b.isCarrier ? 'Raptor 1, Charlie now. Hook down, gear down, call the ball.' : 'Raptor 1, cleared to land runway three six. Wind is ' + Math.round(G.World.wind.length() * G.KTS) + ' knots.');
    else G.radio(who, `Raptor 1, you are ${(d / 1852).toFixed(0)} miles out. Fly heading ${String(Math.round(G.headingOf(b.pos.clone().sub(P.pos)))).padStart(3, '0')} for home.`);
    this.setWaypointHome();
  },
  wingCommand(cmd) {
    const wings = G.units.filter(u => u.role === 'wingman' && u.alive);
    if (!wings.length) { G.feed('No wingmen', '#9bb3d0'); return; }
    if (cmd === 'cycle') { const order = ['auto', 'attack', 'cover', 'form']; cmd = order[(order.indexOf(wings[0].wingMode) + 1) % 4]; }
    for (const w of wings) { w.wingMode = cmd; w.target = null; w.thinkT = 0; }
    this.lastWingCmd = cmd;
    const msg = { attack: 'Copy, attacking your target!', cover: 'Roger, covering you, lead.', form: 'Rejoining formation.', auto: 'Copy, weapons free, engaging at will.' }[cmd];
    G.radio(wings[0].callsign.toUpperCase(), msg, 3);
  },
  currentWaypoint() {
    if (this.homeWP) return this.homeWP;
    return this.waypoints[this.wpIndex] || null;
  },
  nextWaypoint(d) {
    this.homeWP = null;
    if (!this.waypoints.length) return;
    this.wpIndex = (this.wpIndex + d + this.waypoints.length) % this.waypoints.length;
    G.feed('Waypoint: ' + this.waypoints[this.wpIndex].name, '#36e8ff');
  },
  setWaypointHome() {
    this.homeWP = { name: 'HOME', pos: G.base.pos.clone().add(new THREE.Vector3(0, 300, 0)) };
    G.feed('Navigating HOME', '#36e8ff');
  },

  // ================= KILLS / WIN / LOSE =================
  onKill(u, src) {
    if (u.team === 'red') {
      const value = u.role === 'bomber' ? 300 : u.isBoss ? 1000 : u.kind === 'air' ? 200 : u.type === 'ship' ? 400 : 100;
      if (src && src.isPlayer) {
        this.kills++; this.score += value;
        G.feed('SPLASH! ' + u.name + ' destroyed  +' + value, '#3dff6e');
        if (u.kind === 'air' && Math.random() < 0.6) G.radio('AWACS', G.pick(['Splash one! Good kill!', 'Good kill, Raptor 1!', 'Target destroyed!']), 2);
      } else if (src && src.team === 'blue') {
        this.score += value / 2;
        G.feed(u.name + ' destroyed by ' + (src.callsign || 'friendly'), '#9fd0ff');
        if (src.role === 'wingman') G.radio(src.callsign.toUpperCase(), 'Splash one!', 2);
      } else G.feed(u.name + ' destroyed', '#9bb3d0');
    } else if (u.team === 'blue') {
      G.feed((u.callsign || u.name) + ' is DOWN!', '#ff6060');
      if (u.role === 'wingman') G.radio(u.callsign.toUpperCase(), 'I\'m hit! Ejecting!', 3);
    }
  },

  win(msg) {
    if (this.ended) return;
    this.ended = true;
    G.bigMessage('MISSION COMPLETE', 4, '#3dff6e');
    G.radio('AWACS', 'Mission complete. Great job, Raptor 1!');
    setTimeout(() => this.endScreen(true, msg), 4000);
  },
  fail(msg, delay = 3) {
    if (this.ended) return;
    this.ended = true;
    if (G.mission && G.mission.survival) {
      G.bigMessage('GAME OVER', 4, '#ffb02e');
      setTimeout(() => this.endScreen(true, `You survived to wave ${G.mission.wave}!`, 'SURVIVAL OVER'), delay * 1000);
      return;
    }
    G.bigMessage('MISSION FAILED', 4, '#ff4040');
    setTimeout(() => this.endScreen(false, msg), delay * 1000);
  },
  endScreen(ok, msg, title) {
    if (this.state !== 'playing' && this.state !== 'ended') return;
    this.state = 'ended';
    document.getElementById('endTitle').textContent = title || (ok ? 'MISSION COMPLETE' : 'MISSION FAILED');
    document.getElementById('endTitle').style.color = ok ? '#3dff6e' : '#ff4040';
    const ti = G.config.tutorialIndex;
    document.getElementById('btnEndNext').classList.toggle('hidden', !(ok && ti !== undefined && ti < 3));
    G.Tutorial.hide();
    const P = G.player;
    document.getElementById('endText').textContent =
      `${msg}\n\nMission: ${G.config.mission}\nTime: ${G.fmtTime(this.missionTime)}\nKills: ${this.kills}\nScore: ${Math.round(this.score)}\nTop G-force: ${P.maxG.toFixed(1)} G\nAircraft health: ${Math.max(0, Math.round(P.hp))}%`;
    this.show('endScreen');
  },

  pause(on) {
    if (this.state === 'ended') return;
    this.state = on ? 'paused' : 'playing';
    this.show(on ? 'pause' : null);
    if (on && window.speechSynthesis) speechSynthesis.cancel();
    if (on && document.pointerLockElement) document.exitPointerLock();
    if (G.Audio.ctx) { if (on) G.Audio.ctx.suspend(); else G.Audio.ctx.resume(); }
    this.keys = {};
  },

  quit() {
    const wasBomber = this.mode === 'bomber';
    if (wasBomber) G.Bomber.stop();
    this.state = 'menu';
    G.Audio.stopEngine();
    if (G.Audio.ctx && G.Audio.ctx.state === 'suspended') G.Audio.ctx.resume();
    if (window.speechSynthesis) speechSynthesis.cancel();
    G.Cutscene.active = false;
    G.Tutorial.hide();
    document.getElementById('cutsceneBars').classList.add('hidden');
    document.getElementById('gameUI').classList.add('hidden');
    G.renderer.domElement.style.display = 'none';
    G.renderer.domElement.style.filter = '';
    document.getElementById('blackout').style.opacity = 0;
    if (wasBomber) { this.show('menu'); return; }
    this.show('builder');
    G.Builder.render();
  },

  // ================= EJECTION! =================
  startEjection(P, wasMode) {
    const up = P.up;
    const seat = new THREE.Group();
    seat.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 0.7), new THREE.MeshStandardMaterial({ color: 0x333333 })));
    const pilot = G.Models.crew(0x4a5a3a); pilot.position.y = -0.4; seat.add(pilot);
    const pos = P.pos.clone().addScaledVector(up, 2);
    seat.position.copy(pos);
    G.scene.add(seat);
    this.ejectSeat = { mesh: seat, pos, vel: P.vel.clone().multiplyScalar(0.7).addScaledVector(up, 45), t: 0, chute: null };
    // canopy flies off
    G.Weapons.junk(P.parts.canopy, P.parts.canopy.getWorldPosition(new THREE.Vector3()), P.vel.clone().addScaledVector(up, 25), P.quat);
    P.parts.canopy.visible = false;
    G.World.fire.spawn(pos, new THREE.Vector3(), 5, 0.4, [1, 0.7, 0.3]);
    G.Audio.burst(800, 1.2, 0.8);
    G.bigMessage('EJECT! EJECT! EJECT!', 3, '#ff4040');
    this.ejectedPlane = { vel: P.vel.clone(), wasFlying: wasMode === 'flying' };
    G.Cam.setMode('chase');
    setTimeout(() => { if (G.mission && G.mission.ejectWins) this.win('You ejected safely. Lesson complete!'); else this.fail('You ejected! The pilot is safe, but the jet is lost.', 0.1); }, 9000);
  },
  updateEject(dt) {
    const s = this.ejectSeat;
    if (!s) return;
    s.t += dt;
    if (!s.chute && s.t > 1.8) {
      const ch = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xff8030, side: THREE.DoubleSide }));
      ch.position.y = 7; s.mesh.add(ch); s.chute = ch;
      G.Audio.burst(1200, 0.5, 0.3, 'highpass');
    }
    if (s.chute) { s.vel.lerp(new THREE.Vector3(G.World.wind.x, -6, G.World.wind.z), 1 - Math.exp(-dt * 2)); }
    else { s.vel.y -= 9.81 * dt; s.vel.multiplyScalar(1 - dt * 0.5); G.World.smoke.spawn(s.pos, new THREE.Vector3(), 2, 1.5, [0.7, 0.7, 0.7]); }
    s.pos.addScaledVector(s.vel, dt);
    const gh = G.groundHeight(s.pos.x, s.pos.z);
    if (s.pos.y < gh + 0.5) { s.pos.y = gh + 0.5; s.vel.set(0, 0, 0); }
    s.mesh.position.copy(s.pos);
    // the empty jet keeps going and crashes
    const P = G.player, ep = this.ejectedPlane;
    if (P.mode === 'ejected' && !P.meshGone) {
      if (ep.wasFlying) {
        ep.vel.y -= 9.81 * dt * 0.4;
        P.pos.addScaledVector(ep.vel, dt);
        P.quat.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15 * dt, 0, 0.4 * dt)));
        P.mesh.position.copy(P.pos); P.mesh.quaternion.copy(P.quat);
        if (P.pos.y < G.groundHeight(P.pos.x, P.pos.z) + 1) { G.World.explode(P.pos.clone(), 3, { ground: true }); P.mesh.visible = false; P.meshGone = true; }
      }
    }
  },
};
