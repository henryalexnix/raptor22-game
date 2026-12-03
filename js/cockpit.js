// =====================================================================
//  cockpit.js - the 3D cockpit you sit in. Every button does something!
//  Left click buttons. Right-drag to look around. Mouse wheel = zoom.
//  Layout: eye is at (0,0,0), forward is -Z.
// =====================================================================

G.Cockpit = {
  buttons: [],
  look: { yaw: 0, pitch: -8 * G.DEG },
  frame: 0,
  ejectArmed: 0,
  cautionAck: false,
  o2: true, intLights: false, hypoxia: 0,
  ufcText: 'RAPTOR STRIKE',
  eye: new THREE.Vector3(0, 1.0, -4.3),

  init() {
    this.buttons = [];
    this.named = {};
    this.rig = new THREE.Group();          // follows the plane
    this.group = new THREE.Group();        // the cockpit, at the pilot's eye
    this.group.position.copy(this.eye);
    this.rig.add(this.group);
    G.scene.add(this.rig);
    this.mfds = [new G.MFD('LEFT DDI', 'SMS'), new G.MFD('CENTER', 'TSD'), new G.MFD('RIGHT DDI', 'RDR')];
    this.build();
    this.raycaster = new THREE.Raycaster();
    this.flirCam = new THREE.PerspectiveCamera(10, 1, 1, 60000);
    this.flirRT = new THREE.WebGLRenderTarget(192, 192);
    this.flirPixels = new Uint8Array(192 * 192 * 4);
    this.flirImage = document.createElement('canvas');
    this.flirImage.width = this.flirImage.height = 192;
    this.flirCtx = this.flirImage.getContext('2d');
    this.flirData = this.flirCtx.createImageData(192, 192);
    // only hook up the mouse ONCE. (It used to be added again every mission, so one
    // click counted 2, 3, 4... times and switches flipped ON then straight back OFF.)
    if (!this.mouseReady) { this.setupMouse(); this.mouseReady = true; }
  },

  mat(color, o = {}) { return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85, metalness: 0.1 }, o)); },

  labelTex: {},
  label(text, color = '#e8e8e8', bg = '#2a2d31', w = 128, h = 64) {
    const key = text + color + bg + w + h;
    if (this.labelTex[key]) return this.labelTex[key];
    const t = G.canvasTex(w, h, (c) => {
      c.fillStyle = bg; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#555'; c.lineWidth = 3; c.strokeRect(2, 2, w - 4, h - 4);
      c.fillStyle = color; c.font = `bold ${Math.floor(h * 0.42)}px Arial`; c.textAlign = 'center'; c.textBaseline = 'middle';
      const lines = text.split('\n');
      lines.forEach((ln, i) => c.fillText(ln, w / 2, h / 2 + (i - (lines.length - 1) / 2) * h * 0.42));
    });
    this.labelTex[key] = t;
    return t;
  },

  // makes a clickable button
  addButton(parent, { x, y, z = 0.008, w = 0.03, h = 0.022, d = 0.012, text, color, bg, tip, tipFn, action, mesh, name, highlight, isOn }) {
    let m = mesh;
    let led = null;
    if (!m) {
      const side = this.mat(0x2a2d31);
      const front = text ? new THREE.MeshStandardMaterial({ map: this.label(text, color, bg), roughness: 0.6, emissive: 0xffffff, emissiveMap: this.label(text, color, bg), emissiveIntensity: 0.05 }) : this.mat(0x3a3e43);
      m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, side, side, front, side]);
      m.position.set(x, y, z);
      // on/off light in the top corner of toggle buttons: green = ON, dark = OFF
      if (isOn) {
        led = new THREE.Mesh(new THREE.CircleGeometry(0.0034, 12), new THREE.MeshBasicMaterial({ color: 0x0a1a0a }));
        led.position.set(w / 2 - 0.0055, h / 2 - 0.0055, d / 2 + 0.0006);
        m.add(led);
      }
    }
    parent.add(m);
    const b = { mesh: m, tip, tipFn, action, front: m.material[4] || null, highlight, isOn, led, ledOn: null };
    m.userData.button = b;
    this.buttons.push(b);
    if (name || text) this.named[name || text] = b;      // so the tutorial can point at it
    return b;
  },

  // draws the label onto one of the little buttons around a screen
  drawOSB(o, text) {
    const c = o.ctx;
    c.fillStyle = text ? '#33373c' : '#26292d'; c.fillRect(0, 0, 96, 64);
    c.strokeStyle = text ? '#6a7078' : '#3a3e43'; c.lineWidth = 4; c.strokeRect(2, 2, 92, 60);
    if (text) {
      const lines = text.split('\n');
      let size = lines.length > 1 ? 24 : 32;
      c.font = `bold ${size}px Arial`;
      while (lines.some(l => c.measureText(l).width > 86) && size > 12) { size -= 2; c.font = `bold ${size}px Arial`; }
      c.fillStyle = '#f2f2f2'; c.textAlign = 'center'; c.textBaseline = 'middle';
      lines.forEach((l, i) => c.fillText(l, 48, 33 + (i - (lines.length - 1) / 2) * size * 1.05));
    }
    o.tex.needsUpdate = true;
  },

  // ==================================================================
  build() {
    const g = this.group;
    const panelMat = this.mat(0x3b3f45, { roughness: 0.9 });
    const darkMat = this.mat(0x1d1f22, { roughness: 1 });

    // ---- glare shield + main instrument panel ----
    const glare = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 0.3), darkMat);
    glare.position.set(0, -0.08, -0.76); g.add(glare);
    const panel = new THREE.Group();
    panel.position.set(0, -0.30, -0.62);
    panel.rotation.x = -0.28;
    g.add(panel);
    this.panel = panel;
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.5), panelMat);
    panel.add(pm);
    // tub below / around
    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.5, 0.9), darkMat);
    tub.position.set(0, -0.78, -0.35); g.add(tub);
    // solid cockpit walls (two-sided so you can't see through them from inside)
    const wallMat = this.mat(0x30343a, { roughness: 0.95, side: THREE.DoubleSide });
    const wall = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat); m.position.set(x, y, z); g.add(m); return m; };
    for (const s of [-1, 1]) {
      wall(0.04, 0.82, 1.7, s * 0.565, -0.63, -0.1);         // side walls from the floor up to the canopy rail
      wall(0.085, 0.55, 0.12, s * 0.5275, -0.36, -0.66);        // front corners beside the panel
      // padding between console and rail. Its top and bottom sit slightly INSIDE the rail and
      // console, never exactly on them (two surfaces in the same spot flicker grey while flying)
      wall(0.06, 0.18, 1.6, s * 0.51, -0.35, -0.1);
    }
    wall(1.16, 0.04, 1.8, 0, -1.0, -0.1);                     // floor
    wall(1.16, 0.85, 0.04, 0, -0.6, 0.74);                    // back wall behind the seat
    wall(0.95, 0.45, 0.04, 0, -0.75, -0.63);                  // under the instrument panel
    // ejection seat: headrest and back (you see it when you look behind you)
    const seatMat = this.mat(0x22252a, { roughness: 1 });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.12), seatMat); head.position.set(0, 0.05, 0.32); g.add(head);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.7, 0.14), seatMat); back.position.set(0, -0.45, 0.36); g.add(back);
    for (const s of [-1, 1]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.0, 0.06), this.mat(0x555a60)); rail.position.set(s * 0.256, -0.3, 0.34); g.add(rail); }

    // ---- the 3 MFDs with 20 buttons each ----
    const mfdPos = [[-0.245, 0.065], [0, -0.13], [0.245, 0.065]];
    this.mfds.forEach((mfd, i) => {
      const [mx, my] = mfdPos[i];
      const bez = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.02), this.mat(0x26282c));
      bez.position.set(mx, my, 0.01); panel.add(bez);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ map: mfd.tex }));
      scr.position.set(mx, my, 0.0205); panel.add(scr);
      mfd.screen = scr;
      // 20 buttons around the screen. Each one shows a label of what it does on the current page.
      mfd.osb = []; mfd.osbMesh = [];
      const side = this.mat(0x2a2d31);
      for (let k = 0; k < 20; k++) {
        const s = (n) => -0.08 + 0.16 * (n + 1) / 6;
        let bx, by;
        const off = 0.106;
        if (k < 5) { bx = s(k); by = off; }
        else if (k < 10) { bx = off; by = -s(k - 5); }
        else if (k < 15) { bx = s(k - 10); by = -off; }
        else { bx = -off; by = -s(k - 15); }
        const horiz = k < 5 || (k >= 10 && k < 15);
        const cv = document.createElement('canvas'); cv.width = 96; cv.height = 64;
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
        const front = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25, roughness: 0.6 });
        const m = new THREE.Mesh(new THREE.BoxGeometry(horiz ? 0.024 : 0.026, horiz ? 0.017 : 0.021, 0.01), [side, side, side, side, front, side]);
        m.position.set(mx + bx, my + by, 0.024);
        this.addButton(panel, { mesh: m, tipFn: () => mfd.describe(k), action: () => mfd.press(k) });
        const o = { cv, ctx: cv.getContext('2d'), tex, label: null };
        this.drawOSB(o, '');
        mfd.osb.push(o); mfd.osbMesh.push(m);
      }
    });

    // ---- UFC (up-front controller) between the screens ----
    this.ufcCanvas = document.createElement('canvas'); this.ufcCanvas.width = 256; this.ufcCanvas.height = 64;
    this.ufcTex = new THREE.CanvasTexture(this.ufcCanvas);
    const ufcScr = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.042), new THREE.MeshBasicMaterial({ map: this.ufcTex }));
    ufcScr.position.set(0, 0.163, 0.012); panel.add(ufcScr);
    const ufcBtns = [
      ['A/P', 'A/P = AUTOPILOT: the jet flies itself straight and level (move the stick to turn it off)', () => G.Game.setAutopilot('level')],
      ['ALT', 'ALT = ALTITUDE HOLD: keeps your height, you can still turn', () => G.Game.setAutopilot('alt')],
      ['HDG', 'HDG = HEADING HOLD: keeps flying the same direction', () => G.Game.setAutopilot('hdg')],
      ['IFF', 'IFF = show FRIENDLY planes on the radar (on/off)', () => { for (const m of this.mfds) m.iff = !m.iff; G.feed('IFF ' + (this.mfds[0].iff ? 'ON - friendly planes show on radar' : 'OFF'), '#36e8ff'); }],
      ['TCN', 'TCN = NAVIGATE HOME: points the HUD diamond at your base', () => { G.Game.setWaypointHome(); this.ufc('TCN HOME'); }],
      ['ECM', 'ECM = JAMMER: makes radar missiles miss more, but enemies can see you (on/off)', () => G.Game.toggleECM()],
      ['NVG', 'NVG = NIGHT VISION goggles (on/off)', () => G.Game.toggleNVG()],
      ['COM1', 'COM1 = RADIO the tower (they tell you the way home)', () => G.Game.callTower()],
      ['COM2', 'COM2 = RADIO your wingmen (changes their orders)', () => G.Game.wingCommand('cycle')],
      ['BRT', 'BRT = HUD BRIGHTNESS and color', () => G.HUD.cycleBrightness()],
    ];
    // keypad buttons that stay ON get a green light while they're on
    const ufcOn = {
      'A/P': () => G.player.autopilot === 'level', ALT: () => G.player.autopilot === 'alt', HDG: () => G.player.autopilot === 'hdg',
      IFF: () => !!this.mfds[0].iff, ECM: () => !!G.player.ecm, NVG: () => !!G.Game.nvg,
    };
    ufcBtns.forEach(([t, tip, act], i) => {
      this.addButton(panel, { x: -0.08 + (i % 5) * 0.04, y: i < 5 ? 0.115 : 0.08, z: 0.01, w: 0.034, h: 0.026, text: t, tip, isOn: ufcOn[t],
        action: () => { act(); if (ufcOn[t]) this.ufc(t + (ufcOn[t]() ? ' ON' : ' OFF')); else if (t !== 'TCN') this.ufc(t); } });
    });

    // ---- left side strip: arm, jettison, gear, flaps, hook ----
    const L = -0.425;
    // A flip switch. Its label shows the name AND what it's set to right now (like ARMED / SAFE).
    // Click anywhere on the switch or its label to flip it. Click again to flip it back.
    const sw = (parent, x, y, text, tip, action, getState, stateText, labelW = 0.07) => {
      const baseMat = this.mat(0x2a2d31);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.006), baseMat);
      base.position.set(x, y, 0.004); parent.add(base);
      const cv = document.createElement('canvas'); cv.width = 160; cv.height = 64;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(labelW, 0.03), new THREE.MeshBasicMaterial({ map: tex }));
      lab.position.set(x, y + 0.037, 0.004); parent.add(lab);
      const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.035, 8), this.mat(0xcccccc, { metalness: 0.7, roughness: 0.3 }));
      lever.geometry.translate(0, 0.0175, 0);
      const piv = new THREE.Group(); piv.position.set(x, y, 0.008); piv.add(lever);
      piv.rotation.x = 1.2;
      parent.add(piv);
      const b = this.addButton(parent, { x, y: y + 0.012, z: 0.012, w: labelW, h: 0.085, d: 0.012, tip, action, name: text, highlight: baseMat });
      b.mesh.material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      b.lever = piv; b.getState = getState;
      b.stateText = stateText || (() => (getState() ? ['ON', '#3dff6e'] : ['OFF', '#ffb02e']));
      b.labelCtx = cv.getContext('2d'); b.labelTex = tex; b.labelName = text; b.labelLast = null;
      return b;
    };
    this.switches = [];
    this.switches.push(sw(panel, L, 0.105, 'MASTER ARM', 'MASTER ARM: click to switch weapons ON (ARMED) or OFF (SAFE)', () => { G.player.masterArm = !G.player.masterArm; G.feed('Master Arm ' + (G.player.masterArm ? 'ARMED - weapons ready' : 'SAFE - weapons off'), '#ffb02e'); }, () => G.player.masterArm,
      () => (G.player.masterArm ? ['ARMED', '#3dff6e'] : ['SAFE', '#ffb02e'])));
    this.addButton(panel, { x: L, y: 0.043, w: 0.06, h: 0.024, text: 'JETT', color: '#111', bg: '#e0b020', tip: 'Emergency jettison (drops pylon weapons)', action: () => G.player.jettison() });
    // GEAR HANDLE (with the red light in it)
    const gearPiv = new THREE.Group(); gearPiv.position.set(L, -0.062, 0.01); panel.add(gearPiv);
    const rod = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.06, 0.008), this.mat(0xcccccc, { metalness: 0.6 })); rod.position.y = 0.03; gearPiv.add(rod);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 16).rotateX(Math.PI / 2), this.mat(0xf0f0f0));
    wheel.position.y = 0.062; gearPiv.add(wheel);
    this.gearLight = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 8), new THREE.MeshBasicMaterial({ color: 0x330000 }));
    this.gearLight.position.set(0, 0.062, 0.008); gearPiv.add(this.gearLight);
    this.gearPiv = gearPiv;
    const gcv = document.createElement('canvas'); gcv.width = 160; gcv.height = 64;
    const gtex = new THREE.CanvasTexture(gcv); gtex.colorSpace = THREE.SRGBColorSpace;
    const glab = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.028), new THREE.MeshBasicMaterial({ map: gtex }));
    glab.position.set(L, -0.08, 0.004); panel.add(glab);
    const gb = this.addButton(panel, { x: L, y: -0.04, w: 0.07, h: 0.09, d: 0.03, tip: 'LANDING GEAR handle: click to raise / lower the wheels (or press G)', action: () => G.Game.toggleGear(), name: 'GEAR' });
    gb.mesh.material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    gb.lever = new THREE.Group(); gb.getState = () => G.player.gear;
    gb.stateText = () => (G.player.gear ? ['DOWN', '#3dff6e'] : ['UP', '#ffb02e']);
    gb.labelCtx = gcv.getContext('2d'); gb.labelTex = gtex; gb.labelName = 'GEAR'; gb.labelLast = null;
    // 3 green gear lights
    this.gearLights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.Mesh(new THREE.CircleGeometry(0.006, 10), new THREE.MeshBasicMaterial({ color: 0x002200 }));
      l.position.set(L - 0.02 + i * 0.02, -0.101, 0.003); panel.add(l); this.gearLights.push(l);
    }
    this.switches.push(gb);
    this.switches.push(sw(panel, L, -0.16, 'FLAPS', 'FLAPS: click to go UP / HALF / FULL (or press K)', () => G.Game.cycleFlaps(), () => G.player.flaps > 0,
      () => [['UP', 'HALF', 'FULL'][Math.round(G.player.flaps * 2)], G.player.flaps > 0 ? '#3dff6e' : '#cccccc']));
    this.switches.push(sw(panel, L, -0.228, 'HOOK', 'TAIL HOOK: for catching the wire on a carrier (or press H)', () => G.Game.toggleHook(), () => G.player.hook,
      () => (G.player.hook ? ['DOWN', '#3dff6e'] : ['UP', '#cccccc'])));

    // ---- right side strip: caution lights, RWR scope, lights, speed brake ----
    const R = 0.425;
    this.lights = {};
    const lamp = (key, x, y, text, color, tip, action) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.025, 0.01), [this.mat(0x222), this.mat(0x222), this.mat(0x222), this.mat(0x222),
        new THREE.MeshBasicMaterial({ map: this.label(text, '#000', color, 128, 64), color: 0x333333 }), this.mat(0x222)]);
      m.position.set(x, y, 0.008);
      const b = this.addButton(panel, { mesh: m, tip, action: action || (() => {}), name: key });
      this.lights[key] = { mesh: m, on: false };
      return b;
    };
    lamp('caution', R, 0.15, 'MASTER\nCAUTION', '#ffb020', 'MASTER CAUTION light: flashes when something is wrong. Click to stop the flashing', () => { this.cautionAck = true; G.Audio.click(); });
    lamp('fireL', R - 0.03, 0.12, 'L FIRE', '#ff3020', 'LEFT ENGINE FIRE light: click it to put the fire out', () => this.extinguish(0));
    lamp('fireR', R + 0.03, 0.12, 'R FIRE', '#ff3020', 'RIGHT ENGINE FIRE light: click it to put the fire out', () => this.extinguish(1));
    lamp('lock', R - 0.03, 0.092, 'LOCK', '#30ff60', 'LOCK light: on when you have a target locked. Click to lock (same as T)', () => G.player.cycleTarget());
    lamp('shoot', R + 0.03, 0.092, 'SHOOT', '#30ff60', 'SHOOT light: on when your target is in range', () => G.feed(this.lights.shoot.on ? 'Target in range - SHOOT!' : 'Not in range yet', '#3dff6e'));
    lamp('msl', R, 0.064, 'MISSILE', '#ff3020', 'MISSILE WARNING light: a missile is coming! Click to drop flares', () => G.player.dropFlares());
    this.rwrCanvas = document.createElement('canvas'); this.rwrCanvas.width = this.rwrCanvas.height = 128;
    this.rwrTex = new THREE.CanvasTexture(this.rwrCanvas);
    const rwr = new THREE.Mesh(new THREE.CircleGeometry(0.042, 24), new THREE.MeshBasicMaterial({ map: this.rwrTex }));
    rwr.position.set(R, 0.0, 0.006); panel.add(rwr);
    this.addButton(panel, { mesh: rwr, tip: 'RADAR WARNING scope: shows enemies aiming at you (M = missile). Click to show it big on the right screen', action: () => (this.mfds[2].page = 'RWR') });
    this.switches.push(sw(panel, R - 0.029, -0.1, 'LIGHTS', 'Outside lights on the jet (on/off)', () => { G.player.lightsOn = !G.player.lightsOn; G.feed('Outside lights ' + (G.player.lightsOn ? 'ON' : 'OFF'), '#36e8ff'); }, () => G.player.lightsOn, null, 0.056));
    this.switches.push(sw(panel, R + 0.029, -0.1, 'SPD BRK', 'SPEED BRAKE: slows you down fast (or press B)', () => G.Game.toggleAirbrake(), () => G.player.airbrake,
      () => (G.player.airbrake ? ['OUT', '#3dff6e'] : ['IN', '#cccccc']), 0.056));
    this.addButton(panel, { x: R, y: -0.172, w: 0.07, h: 0.028, text: 'FLARE', color: '#fff', bg: '#a02020', tip: 'FLARES: fool enemy missiles (or press X)', action: () => G.player.dropFlares() });
    this.addButton(panel, { x: R, y: -0.215, w: 0.07, h: 0.028, text: 'BAY', color: '#111', bg: '#c8c8c8', tip: 'WEAPON BAY DOORS: open / close (or press O). Green light = held open', isOn: () => !!G.player.bays.manual, action: () => G.Game.toggleBay() });

    // ---- standby instruments (little round gauges) ----
    this.gauges = [];
    const gauge = (x, y, kind) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const tex = new THREE.CanvasTexture(cv);
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.038, 24), new THREE.MeshBasicMaterial({ map: tex }));
      m.position.set(x, y, 0.006); panel.add(m);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.038, 0.044, 24), this.mat(0x1a1a1a));
      ring.position.set(x, y, 0.007); panel.add(ring);
      this.gauges.push({ cv, ctx: cv.getContext('2d'), tex, kind });
    };
    gauge(-0.29, -0.115, 'speed'); gauge(-0.185, -0.115, 'attitude'); gauge(-0.185, -0.205, 'vsi');
    gauge(0.185, -0.115, 'alt'); gauge(0.29, -0.115, 'clock'); gauge(0.185, -0.205, 'g');

    // ---- HUD combiner glass ----
    const hudFrame = this.mat(0x15161a);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.23, 0.01), hudFrame); p.position.set(s * 0.155, 0.06, -0.62); g.add(p); }
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.22), new THREE.MeshBasicMaterial({ color: 0x80ffb0, transparent: true, opacity: 0.05, depthWrite: false }));
    glass.position.set(0, 0.06, -0.62); g.add(glass);
    const hudTop = new THREE.Mesh(new THREE.BoxGeometry(0.334, 0.012, 0.03), hudFrame); hudTop.position.set(0, 0.175, -0.62); g.add(hudTop);

    // ---- windscreen frame / canopy bow ----
    const frameMat = this.mat(0x2b2e33, { roughness: 0.7 });
    // Both frame arches are full half-circles whose ends sit exactly on the two canopy rails
    // (rails are at x = +-0.5, y = -0.25), so they connect all the way across.
    const arch = (r, thick) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, thick, 8, 40, Math.PI), frameMat);
      m.scale.set(1, 1.15, 1);
      return m;
    };
    const bow = arch(0.5, 0.013);
    bow.position.set(0, -0.25, -0.75);                   // windscreen frame in front of you
    g.add(bow);
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 1.2), frameMat);
      rail.position.set(s * 0.5, -0.25, -0.2); g.add(rail);
    }
    this.canopyGroup = new THREE.Group(); this.canopyGroup.position.set(0, -0.25, 0.5);
    const cbow = arch(0.5, 0.015);
    cbow.position.set(0, 0, -0.7);                       // canopy arch over your head (opens with the canopy)
    this.canopyGroup.add(cbow);
    g.add(this.canopyGroup);

    // ---- side consoles: throttle (left), stick (center), switches ----
    const lc = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.7), panelMat); lc.position.set(-0.43, -0.5, -0.15); g.add(lc);
    const rc = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.7), panelMat); rc.position.set(0.43, -0.5, -0.15); g.add(rc);
    const leftTop = new THREE.Group(); leftTop.position.set(-0.43, -0.449, -0.15); leftTop.rotation.x = -Math.PI / 2; g.add(leftTop);
    const rightTop = new THREE.Group(); rightTop.position.set(0.43, -0.449, -0.15); rightTop.rotation.x = -Math.PI / 2; g.add(rightTop);
    // throttle
    this.throttle = new THREE.Group(); this.throttle.position.set(-0.36, -0.44, -0.2); g.add(this.throttle);
    const tRod = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.02), this.mat(0x222)); tRod.position.y = 0.05; this.throttle.add(tRod);
    const tGrip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.07), this.mat(0x333)); tGrip.position.y = 0.11; this.throttle.add(tGrip);
    // console switches
    this.switches.push(sw(leftTop, 0.04, 0.2, 'ENG L', 'Left engine master switch', () => this.mfds[0].toggleEngine(0), () => G.player.engOn[0]));
    this.switches.push(sw(leftTop, 0.04, 0.1, 'ENG R', 'Right engine master switch', () => this.mfds[0].toggleEngine(1), () => G.player.engOn[1]));
    this.addButton(leftTop, { x: 0.05, y: -0.05, w: 0.07, h: 0.035, text: 'APU', tip: 'Auxiliary power unit', action: () => { G.Audio.burst(1500, 2.5, 0.25, 'bandpass'); this.ufc('APU START'); setTimeout(() => G.feed('APU running', '#9bb3d0'), 1500); } });
    this.addButton(leftTop, { x: 0.05, y: -0.12, w: 0.07, h: 0.035, text: 'AUTO\nTHR', tip: 'AUTO THROTTLE: holds your current speed. Green light = ON', isOn: () => !!G.Game.autoThrottle, action: () => G.Game.toggleAutoThrottle() });
    this.switches.push(sw(rightTop, -0.04, 0.2, 'CANOPY', 'CANOPY: open / close the glass bubble (only when stopped on the ground)', () => G.Game.toggleCanopy(), () => G.player.canopyTarget > 0,
      () => (G.player.canopyTarget > 0 ? ['OPEN', '#ffb02e'] : ['CLOSED', '#3dff6e'])));
    this.switches.push(sw(rightTop, -0.04, 0.1, 'INT LT', 'COCKPIT LIGHTS: two lamps light up the panel (great at night)', () => { this.intLights = !this.intLights; G.feed('Cockpit lights ' + (this.intLights ? 'ON' : 'OFF'), '#36e8ff'); }, () => this.intLights));
    this.switches.push(sw(rightTop, -0.04, 0.0, 'OXYGEN', 'Oxygen (turn OFF up high = bad idea!)', () => { this.o2 = !this.o2; G.feed('Oxygen ' + (this.o2 ? 'ON' : 'OFF'), this.o2 ? '#3dff6e' : '#ff4040'); }, () => this.o2));
    this.addButton(rightTop, { x: -0.05, y: -0.1, w: 0.07, h: 0.035, text: 'CAM', tip: 'Change camera view (V)', action: () => G.Cam.next() });
    this.addButton(rightTop, { x: -0.05, y: -0.16, w: 0.07, h: 0.035, text: 'SMOKE', color: '#fff', bg: '#2050c0', tip: 'AIR SHOW SMOKE trail (on/off). Green light = ON', isOn: () => !!G.player.smoke, action: () => { G.player.smoke = !G.player.smoke; G.feed('Smoke trail ' + (G.player.smoke ? 'ON' : 'OFF'), '#36e8ff'); } });
    // control stick
    this.stick = new THREE.Group(); this.stick.position.set(0, -0.62, -0.3); g.add(this.stick);
    const sRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.26, 10), this.mat(0x222)); sRod.position.y = 0.13; this.stick.add(sRod);
    const sGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.018, 0.09, 10), this.mat(0x111)); sGrip.position.y = 0.29; this.stick.add(sGrip);
    const trig = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.02, 0.01), this.mat(0xaa0000)); trig.position.set(0, 0.29, -0.022); this.stick.add(trig);
    // EJECT handle (yellow & black)
    // (it sits on top of the cockpit tub between your knees - it used to be buried inside the tub)
    const ej = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.011, 8, 20, Math.PI), new THREE.MeshStandardMaterial({ map: G.canvasTex(64, 8, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#111' : '#f0c020'; c.fillRect(i * 8, 0, 8, 8); } }), emissive: 0x302400 }));
    ej.position.set(0, -0.525, -0.12); ej.rotation.x = -0.35;
    g.add(ej);
    this.addButton(g, { mesh: ej, tip: 'EJECT handle! Click it twice to eject', action: () => this.pressEject(), name: 'EJECT' });

    // cockpit flood lights (INT LT switch): two lamps on the canopy rails that shine on the panel
    this.floods = []; this.lamps = [];
    for (const s of [-1, 1]) {
      const l = new THREE.PointLight(0xffd6a8, 0, 2.5, 1);
      l.position.set(s * 0.4, -0.15, -0.4); g.add(l); this.floods.push(l);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.03, 10), new THREE.MeshBasicMaterial({ color: 0x2a2a24 }));
      lamp.position.set(s * 0.47, -0.21, -0.4); lamp.rotation.z = s * 1.0; g.add(lamp); this.lamps.push(lamp);
    }
    // little light so the panel isn't pitch black at night
    this.panelLight = new THREE.PointLight(0x9fb8ff, 0.05, 1.5);
    this.panelLight.position.set(0, -0.1, -0.2); g.add(this.panelLight);
  },

  ufc(text) { this.ufcText = text; this.ufcTime = 3; },

  extinguish(i) {
    const P = G.player;
    if (P.engFire[i]) { P.engFire[i] = false; P.engOn[i] = false; G.feed((i ? 'Right' : 'Left') + ' fire OUT. Engine off.', '#3dff6e'); G.Audio.burst(3000, 1, 0.3, 'highpass'); }
    else G.feed('No fire in that engine', '#9bb3d0');
  },

  pressEject() {
    if (this.ejectArmed > 0) { G.player.eject(); this.ejectArmed = 0; }
    else { this.ejectArmed = 3; G.bigMessage('EJECT ARMED - CLICK AGAIN', 2, '#ff4040'); G.Audio.warning(); }
  },

  setVisible(v) { this.rig.visible = v; },

  // ==================================================================
  setupMouse() {
    const el = G.renderer.domElement;
    this.mouse = new THREE.Vector2(-9, -9);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('mousedown', (e) => {
      if (G.Game.state !== 'playing') return;
      G.Audio.init();
      if (e.button === 2) { this.dragging = true; this.lastX = e.clientX; this.lastY = e.clientY; return; }
      if (e.button === 0 && G.Cam.mode === 'cockpit') {
        const b = this.pick(e);
        if (b) { b.action(); G.Audio.click(); this.pressAnim(b); }
      }
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 2) this.dragging = false; });
    window.addEventListener('mousemove', (e) => {
      // Touchpad friendly: hold SHIFT and slide your finger to look around (no clicking needed)
      if (!this.dragging && e.shiftKey && G.Game.state === 'playing') {
        if (G.Cam.mode === 'cockpit') {
          this.look.yaw = G.clamp(this.look.yaw - e.movementX * 0.005, -2.6, 2.6);
          this.look.pitch = G.clamp(this.look.pitch - e.movementY * 0.005, -1.2, 1.3);
        } else G.Cam.orbit(e.movementX, e.movementY);
      }
      if (this.dragging) {
        if (G.Cam.mode === 'cockpit') {
          this.look.yaw = G.clamp(this.look.yaw - (e.clientX - this.lastX) * 0.005, -2.6, 2.6);
          this.look.pitch = G.clamp(this.look.pitch - (e.clientY - this.lastY) * 0.005, -1.2, 1.3);
        } else { G.Cam.orbit(e.clientX - this.lastX, e.clientY - this.lastY); }
        this.lastX = e.clientX; this.lastY = e.clientY;
      }
      this.mouseX = e.clientX; this.mouseY = e.clientY;
      this.hoverDirty = true;
    });
    el.addEventListener('wheel', (e) => {
      if (G.Game.state !== 'playing') return;
      G.Cam.zoom(e.deltaY > 0 ? 1 : -1);
    }, { passive: true });
  },

  pick(e) {
    const rect = G.renderer.domElement.getBoundingClientRect();
    const m = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(m, G.camera);
    const hits = this.raycaster.intersectObjects(this.buttons.map(b => b.mesh), false);
    return hits.length ? hits[0].object.userData.button : null;
  },

  // button pushes in, then pops back. (Remembers where it started, so clicking
  // really fast can't push it further and further into the panel until it vanishes.)
  pressAnim(b) {
    const m = b.mesh;
    if (m.userData.z0 === undefined) m.userData.z0 = m.position.z;
    m.position.z = m.userData.z0 - 0.004;
    clearTimeout(m.userData.popT);
    m.userData.popT = setTimeout(() => (m.position.z = m.userData.z0), 120);
  },

  // ==================================================================
  update(dt) {
    const P = G.player;
    if (!P) return;
    this.rig.position.copy(P.pos);
    this.rig.quaternion.copy(P.quat);
    const inCockpit = G.Cam.mode === 'cockpit';
    this.rig.visible = inCockpit;
    this.frame++;
    if (this.ejectArmed > 0) this.ejectArmed -= dt;
    if (this.ufcTime > 0) this.ufcTime -= dt;

    // hover tooltip
    const tip = document.getElementById('tooltip');
    if (inCockpit && this.hoverDirty && !this.dragging) {
      this.hoverDirty = false;
      const b = this.pick({ clientX: this.mouseX, clientY: this.mouseY });
      if (this.hover && this.hover !== b) {
        if (this.hover.front) this.hover.front.emissiveIntensity = this.hover.front.userData.base || this.labelGlow();
        if (this.hover.highlight) this.hover.highlight.emissive.setHex(0x000000);
      }
      this.hover = b;
      if (b) {
        tip.classList.remove('hidden'); tip.textContent = b.tipFn ? b.tipFn() : b.tip;
        tip.style.left = (this.mouseX + 16) + 'px'; tip.style.top = (this.mouseY + 12) + 'px';
        if (b.front && b.front.emissiveIntensity !== undefined) { if (b.front.userData.base === undefined) b.front.userData.base = b.front.emissiveIntensity; b.front.emissiveIntensity = 0.7; }
        if (b.highlight) b.highlight.emissive.setHex(0x3a5a80);
        G.renderer.domElement.style.cursor = 'pointer';
      } else { tip.classList.add('hidden'); G.renderer.domElement.style.cursor = 'default'; }
    }
    if (!inCockpit) { tip.classList.add('hidden'); }

    // stick + throttle move with your hands
    this.stick.rotation.x = -P.ctrl.pitch * 0.25;
    this.stick.rotation.z = -P.ctrl.roll * 0.25;
    this.throttle.position.z = -0.12 - P.throttle * 0.22;
    this.gearPiv.rotation.x = P.gear ? 0.5 : -0.4;
    for (const s of this.switches) {
      s.lever.rotation.x = s.getState() ? -0.5 : 0.5;
      // switch label: name on top, current setting underneath in color
      const [st, colr] = s.stateText();
      if (st !== s.labelLast) {
        s.labelLast = st;
        const c = s.labelCtx;
        c.fillStyle = '#1e2124'; c.fillRect(0, 0, 160, 64);
        c.strokeStyle = '#555'; c.lineWidth = 3; c.strokeRect(2, 2, 156, 60);
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = '#e8e8e8'; c.font = 'bold 22px Arial'; c.fillText(s.labelName, 80, 18);
        c.fillStyle = colr; c.font = 'bold 26px Arial'; c.fillText(st, 80, 45);
        s.labelTex.needsUpdate = true;
      }
    }
    // green on/off lights on toggle buttons
    for (const b of this.buttons) {
      if (!b.led) continue;
      const on = !!b.isOn();
      if (on !== b.ledOn) { b.ledOn = on; b.led.material.color.setHex(on ? 0x30ff50 : 0x0a1a0a); }
    }
    // labels on the buttons around the 3 screens change when the page changes
    if (this.frame % 4 === 0) for (const m of this.mfds) {
      const B = m.buttons();
      for (let k = 0; k < 20; k++) {
        const t = B[k] ? B[k][0] : '';
        if (t !== m.osb[k].label) { m.osb[k].label = t; this.drawOSB(m.osb[k], t); }
      }
    }
    this.canopyGroup.rotation.x = P.canopyOpen * 0.9;

    // lights
    const gearMoving = P.gearPos > 0.01 && P.gearPos < 0.99;
    this.gearLight.material.color.setHex(gearMoving && (this.frame % 30 < 15) ? 0xff2020 : 0x330000);
    for (const l of this.gearLights) l.material.color.setHex(P.gearPos > 0.99 ? 0x30ff40 : gearMoving ? 0xffaa00 : 0x002200);
    const W = P.warnings;
    const anyWarn = W.pullUp || W.missile || W.fire || W.bingo || W.stall || P.hp < 50;
    if (!anyWarn) this.cautionAck = false;
    const blink = this.frame % 30 < 15;
    this.setLamp('caution', anyWarn && (!this.cautionAck ? blink : true));
    this.setLamp('fireL', P.engFire[0] && blink);
    this.setLamp('fireR', P.engFire[1] && blink);
    this.setLamp('lock', !!P.lock || !!P.irLock);
    this.setLamp('shoot', G.HUD.inRange);
    this.setLamp('msl', !!W.missile && blink);

    // night lighting
    const night = G.World.isNight || G.World.gloomy < 0.5;
    for (const l of this.floods) l.intensity = this.intLights ? 2.5 : 0;
    for (const lp of this.lamps) lp.material.color.setHex(this.intLights ? 0xfff0b0 : 0x2a2a24);
    this.panelLight.intensity = night ? 0.25 : 0.02;
    const glow = this.labelGlow();
    if (glow !== this.lastGlow) { this.lastGlow = glow; for (const b of this.buttons) if (b.front && b !== this.hover) b.front.emissiveIntensity = glow; }

    // oxygen off up high = you pass out slowly
    if (!this.o2 && P.pos.y > 4500 && P.alive) { this.hypoxia += dt / 25; if (this.hypoxia > 0.3 && this.frame % 120 === 0) G.feed('Feeling dizzy... turn the OXYGEN on!', '#ff4040'); }
    else this.hypoxia = Math.max(0, this.hypoxia - dt / 5);
    if (this.hypoxia >= 1 && P.gloc <= 0) { P.gloc = 4; G.bigMessage('HYPOXIA - PASSED OUT!', 3, '#ff4040'); this.hypoxia = 0.6; }

    // screens: update a different one each frame to keep things fast
    // Chromebook mode redraws the screens half as often (saves a lot of work)
    const slow = G.choice.graphics === 0 ? 2 : 1;
    if (this.frame % slow === 0) this.mfds[Math.floor(this.frame / slow) % 3].draw();
    if (this.frame % (4 * slow) === 0) this.drawUFC();
    if (this.frame % (3 * slow) === 1) this.drawRWRScope();
    if (this.frame % (5 * slow) === 0) for (const gg of this.gauges) this.drawGauge(gg);
    if (this.mfds.some(m => m.page === 'FLIR') && this.frame % 4 === 2) this.renderFLIR();
  },

  labelGlow() { if (this.intLights) return 0.6; return (G.World.isNight || G.World.gloomy < 0.5) ? 0.3 : 0.05; },

  setLamp(key, on) {
    const l = this.lights[key];
    if (l.on === on) return;
    l.on = on;
    l.mesh.material[4].color.setHex(on ? 0xffffff : 0x333333);
  },

  drawUFC() {
    const c = this.ufcCanvas.getContext('2d');
    const P = G.player;
    c.fillStyle = '#031006'; c.fillRect(0, 0, 256, 64);
    c.fillStyle = '#5dff7d'; c.font = 'bold 22px Consolas'; c.textAlign = 'center'; c.textBaseline = 'middle';
    let t = this.ufcTime > 0 ? this.ufcText : (P.autopilot ? 'A/P ' + P.autopilot.toUpperCase() + ' ' + Math.round(P.apAlt * G.FT) : 'RAPTOR 1');
    c.fillText(t, 128, 22);
    c.font = '16px Consolas';
    c.fillText(G.WEAPONS[P.selected].short + '  ' + (P.selected === 'gun' ? P.gunAmmo : P.stores[P.selected]) + '   FLR ' + P.flaresLeft, 128, 48);
    this.ufcTex.needsUpdate = true;
  },

  drawRWRScope() {
    const c = this.rwrCanvas.getContext('2d'), P = G.player;
    c.fillStyle = '#020604'; c.fillRect(0, 0, 128, 128);
    c.strokeStyle = '#3dff6e'; c.lineWidth = 2;
    c.beginPath(); c.arc(64, 64, 58, 0, 6.3); c.stroke();
    c.beginPath(); c.arc(64, 64, 29, 0, 6.3); c.stroke();
    c.font = 'bold 18px Consolas'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const t of P.rwr) {
      const r = t.missile ? 14 : t.d < 15000 ? 32 : 50;
      c.fillStyle = t.missile || t.launch ? '#ff3030' : '#3dff6e';
      c.fillText(t.sym, 64 + Math.sin(t.bearing * G.DEG) * r, 64 - Math.cos(t.bearing * G.DEG) * r);
    }
    this.rwrTex.needsUpdate = true;
    if (P.rwr.length && !P.rwrMute && this.frame % 40 === 0) G.Audio.rwr();
  },

  drawGauge(gg) {
    const c = gg.ctx, P = G.player;
    c.fillStyle = '#0b0b0b'; c.fillRect(0, 0, 128, 128);
    c.strokeStyle = '#eee'; c.fillStyle = '#eee'; c.lineWidth = 2;
    c.font = 'bold 13px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const needle = (v, max, label, txt) => {
      for (let i = 0; i <= 10; i++) { const a = -Math.PI * 1.25 + i / 10 * Math.PI * 1.5 + Math.PI / 2; c.beginPath(); c.moveTo(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52); c.lineTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44); c.stroke(); }
      const a = -Math.PI * 1.25 + G.clamp(v / max, 0, 1) * Math.PI * 1.5 + Math.PI / 2;
      c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(64, 64); c.lineTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); c.stroke();
      c.fillText(label, 64, 88); c.fillText(txt, 64, 104);
    };
    if (gg.kind === 'attitude') {
      c.save(); c.beginPath(); c.arc(64, 64, 56, 0, 6.3); c.clip();
      c.translate(64, 64); c.rotate(-P.rollDeg * G.DEG);
      const off = P.pitchDeg * 1.5;
      c.fillStyle = '#3a78c8'; c.fillRect(-100, -200 + off, 200, 200);
      c.fillStyle = '#7a5530'; c.fillRect(-100, off, 200, 200);
      c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(-60, off); c.lineTo(60, off); c.stroke();
      for (const p of [-20, -10, 10, 20]) { c.beginPath(); c.moveTo(-15, off - p * 1.5); c.lineTo(15, off - p * 1.5); c.stroke(); }
      c.restore();
      c.strokeStyle = '#ffb020'; c.lineWidth = 4; c.beginPath(); c.moveTo(30, 64); c.lineTo(52, 64); c.moveTo(76, 64); c.lineTo(98, 64); c.stroke();
    } else if (gg.kind === 'speed') needle(P.speed * G.KTS, 900, 'KNOTS', Math.round(P.speed * G.KTS));
    else if (gg.kind === 'alt') needle((P.pos.y * G.FT) % 10000, 10000, 'FEET', Math.round(P.pos.y * G.FT));
    else if (gg.kind === 'vsi') needle(P.vel.y * G.FT * 60 + 6000, 12000, 'VSI', Math.round(P.vel.y * G.FT * 60));
    else if (gg.kind === 'g') needle(P.gSmooth + 3, 15, 'G', P.gSmooth.toFixed(1));
    else if (gg.kind === 'clock') {
      const t = new Date();
      const hand = (a, len, w) => { c.lineWidth = w; c.beginPath(); c.moveTo(64, 64); c.lineTo(64 + Math.sin(a) * len, 64 - Math.cos(a) * len); c.stroke(); };
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; c.beginPath(); c.moveTo(64 + Math.sin(a) * 50, 64 - Math.cos(a) * 50); c.lineTo(64 + Math.sin(a) * 44, 64 - Math.cos(a) * 44); c.stroke(); }
      hand((t.getHours() % 12 + t.getMinutes() / 60) / 12 * Math.PI * 2, 28, 4);
      hand(t.getMinutes() / 60 * Math.PI * 2, 40, 3);
      c.strokeStyle = '#f44'; hand(t.getSeconds() / 60 * Math.PI * 2, 44, 1);
    }
    gg.tex.needsUpdate = true;
  },

  // targeting pod: renders a zoomed view of the target into a picture
  renderFLIR() {
    const P = G.player;
    const flirMfd = this.mfds.find(m => m.page === 'FLIR');
    let target = P.lock && P.lock.alive ? P.lock : null;
    let aim;
    if (target) aim = target.pos.clone();
    else {
      const f = P.fwd; f.y = Math.min(f.y, 0) - 0.25; f.normalize();
      aim = P.pos.clone().addScaledVector(f, 5000);
      aim.y = G.groundHeight(aim.x, aim.z);
    }
    this.flirTarget = target;
    const cam = this.flirCam;
    cam.position.copy(P.pos).add(new THREE.Vector3(0, -2.5, 0));
    cam.fov = 30 / flirMfd.flirZoom;
    cam.updateProjectionMatrix();
    cam.lookAt(aim);
    const wasVis = this.rig.visible, pv = P.mesh.visible;
    this.rig.visible = false; P.mesh.visible = false;
    const r = G.renderer;
    r.setRenderTarget(this.flirRT);
    r.render(G.scene, cam);
    r.readRenderTargetPixels(this.flirRT, 0, 0, 192, 192, this.flirPixels);
    r.setRenderTarget(null);
    this.rig.visible = wasVis; P.mesh.visible = pv;
    // flip upside down while copying
    const d = this.flirData.data, src = this.flirPixels;
    for (let y = 0; y < 192; y++) d.set(src.subarray((191 - y) * 768, (192 - y) * 768), y * 768);
    this.flirCtx.putImageData(this.flirData, 0, 0);
  },
};
