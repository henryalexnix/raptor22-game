// =====================================================================
//  mfd.js - the 3 cockpit screens (MFDs) and all their pages.
//  Each screen has 20 buttons around the edge (OSBs):
//    0-4 top (left->right), 5-9 right (top->bottom),
//    10-14 bottom (left->right), 15-19 left (top->bottom)
//  Bottom middle (12) is always MENU, just like a real jet.
// =====================================================================

// What every button label means (shown when you hover the mouse over a button)
G.OSB_INFO = {
  MENU: 'MENU - go to the menu to pick a different page',
  RDR: 'RDR = RADAR page: see enemies and lock targets', SMS: 'SMS = STORES page: your weapons, bay doors and Master Arm',
  TSD: 'TSD = MAP page (Tactical Situation Display)', FUEL: 'FUEL page: how much fuel you have left', ENG: 'ENG = ENGINES page',
  FCS: 'FCS = FLIGHT CONTROL SYSTEM page: shows your wings and tail moving', HSI: 'HSI = COMPASS page: points toward your waypoint',
  DMG: 'DMG = DAMAGE report page', MSN: 'MSN = MISSION objectives page', FLIR: 'FLIR = TARGETING CAMERA page (zoomed video of your target)',
  WING: 'WING = WINGMEN page: give orders to your wingmen', RWR: 'RWR = RADAR WARNING page: shows who is aiming at you', CHK: 'CHK = CHECKLISTS page',
  RWS: 'Radar mode: search (click to change)', TWS: 'Radar mode: track while scan (click to change)',
  'RNG+': 'Radar sees farther', 'RNG-': 'Radar range shorter (zoom in)', LOCK: 'LOCK the next target (same as T)', UNLK: 'UNLOCK the target',
  AZ: 'Radar scan width (wide / narrow)', IFF: 'IFF: show friendly planes on the radar',
  'AIM-9X': 'Select AIM-9X Sidewinder: heat-seeking missile, short range (key 2)', 'AIM-120': 'Select AIM-120 AMRAAM: radar missile, long range (key 3)',
  'GBU-32': 'Select GBU-32 JDAM: big guided bomb (key 4)', 'GBU-39': 'Select GBU-39: small gliding bomb (key 5)',
  'AGM-88': 'Select AGM-88 HARM: hunts SAM radars (key 6)', 'AGM-84': 'Select AGM-84 Harpoon: anti-ship missile (key 7)', GUN: 'Select the GUN (key 1)',
  BAY: 'BAY doors: open / close the weapon bay', ARM: 'MASTER ARM: weapons ON or SAFE (off)', JETT: 'JETTISON: drop the weapons on the wing pylons',
  RIPL: 'RIPPLE: fire 2 at once', FLR: 'Drop FLARES',
  'ZM+': 'Zoom in', 'ZM-': 'Zoom out', 'N-UP': 'Map: north is up (click to change)', TRK: 'Map: turns with you (click to change)',
  'WPT>': 'Next waypoint', 'WPT<': 'Previous waypoint', 'WPT+': 'Next waypoint', 'WPT-': 'Previous waypoint', DCLT: 'DECLUTTER: hide extra symbols', HOME: 'Navigate HOME',
  'BNGO+': 'Raise the BINGO (low fuel) warning', 'BNGO-': 'Lower the BINGO warning', DUMP: 'DUMP fuel (makes a cool vapor trail)',
  'L ENG': 'Left engine on / off', 'R ENG': 'Right engine on / off', FIRE: 'FIRE EXTINGUISHER: put out an engine fire',
  GLIM: 'G-LIMITER: stops you pulling more than 9 G', 'RST G': 'Reset the max G record', FLAP: 'FLAPS up / half / full',
  'HDG+': 'Autopilot heading +10 degrees', 'HDG-': 'Autopilot heading -10 degrees', 'A/P': 'Turn on heading-hold autopilot',
  RESET: 'Reset the warning lights', NEXT: 'Point to the next objective', ZM: 'Camera zoom', WHOT: 'Camera: hot things look white', BHOT: 'Camera: hot things look black',
  TRCK: 'Track (lock) a target', ATTK: 'Wingmen: ATTACK your target', COVR: 'Wingmen: COVER (protect) you', FORM: 'Wingmen: fly in FORMATION', AUTO: 'Wingmen: fight on their own',
  AUD: 'Warning beeps on / off', ECM: 'ECM jammer on / off', 'T/O': 'Takeoff checklist', LAND: 'Landing checklist', CMBT: 'Combat checklist',
};
G.PAGE_NAMES = { RDR: 'RADAR', SMS: 'WEAPONS', TSD: 'MAP', FUEL: 'FUEL', ENG: 'ENGINES', FCS: 'FLIGHT CONTROLS', HSI: 'COMPASS', DMG: 'DAMAGE', MSN: 'MISSION', FLIR: 'TARGET CAMERA', WING: 'WINGMEN', RWR: 'RADAR WARNING', CHK: 'CHECKLISTS', MENU: 'MENU' };

G.MFD = class {
  static MENU_POS = { RDR: 15, SMS: 16, TSD: 17, FUEL: 18, ENG: 19, FCS: 5, HSI: 6, DMG: 7, MSN: 8, FLIR: 9, WING: 0, RWR: 1, CHK: 2 };

  describe(k) {
    const B = this.buttons();
    if (!B[k]) return this.name + ' - this button does nothing on the ' + (G.PAGE_NAMES[this.page] || this.page) + ' page';
    const lab = B[k][0], first = lab.split('\n')[0];
    const info = G.OSB_INFO[first] || G.OSB_INFO[first.split(' ')[0]] || lab.replace('\n', ' ');
    return info + (lab.includes('\n') ? '  (now: ' + lab.split('\n')[1] + ')' : '');
  }

  constructor(name, startPage) {
    this.name = name;
    this.page = startPage;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = 512;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mapZoom = 40000; this.northUp = false; this.declutter = false;
    this.flirZoom = 4; this.flirWhite = true;
    this.chk = 'TO';
    this.flash = 0;
  }

  // labels + actions for each page
  buttons() {
    const P = G.player;
    const B = {};
    B[12] = ['MENU', () => (this.page = 'MENU')];
    const pg = this.page;
    if (pg === 'MENU') {
      for (const [pg, k] of Object.entries(G.MFD.MENU_POS)) B[k] = [pg, () => (this.page = pg)];
      delete B[12];
    } else if (pg === 'RDR') {
      B[0] = [P.radarMode === 'TWS' ? 'TWS' : 'RWS', () => (P.radarMode = P.radarMode === 'TWS' ? 'RWS' : 'TWS')];
      B[5] = ['RNG+', () => (P.radarRangeSetting = Math.min(160000, (P.radarRangeSetting || 80000) * 2))];
      B[6] = ['RNG-', () => (P.radarRangeSetting = Math.max(10000, (P.radarRangeSetting || 80000) / 2))];
      B[7] = ['LOCK', () => P.cycleTarget()];
      B[8] = ['UNLK', () => (P.lock = null)];
      B[15] = ['AZ ' + (P.radarAz || 60), () => (P.radarAz = (P.radarAz || 60) === 60 ? 30 : 60)];
      B[16] = ['IFF', () => (this.iff = !this.iff)];
    } else if (pg === 'SMS') {
      const sel = (k) => [G.WEAPONS[k].short + '\n' + (k === 'gun' ? P.gunAmmo : (P.stores[k] || 0)), () => P.selectWeapon(k)];
      B[15] = sel('aim9'); B[16] = sel('aim120'); B[17] = sel('gbu32'); B[18] = sel('gbu39'); B[19] = sel('agm88');
      B[5] = sel('agm84'); B[6] = sel('gun');
      B[7] = ['BAY\n' + (P.bays.manual ? 'OPEN' : 'AUTO'), () => { P.bays.manual = !P.bays.manual; G.Audio.clunk(); }];
      B[8] = ['ARM\n' + (P.masterArm ? 'ON' : 'SAFE'), () => (P.masterArm = !P.masterArm)];
      B[9] = ['JETT', () => P.jettison()];
      B[0] = ['RIPL\n' + (P.ripple ? 'ON' : 'OFF'), () => (P.ripple = !P.ripple)];
      B[1] = ['FLR', () => P.dropFlares()];
    } else if (pg === 'TSD') {
      B[5] = ['ZM+', () => (this.mapZoom = Math.max(5000, this.mapZoom / 2))];
      B[6] = ['ZM-', () => (this.mapZoom = Math.min(80000, this.mapZoom * 2))];
      B[7] = [this.northUp ? 'N-UP' : 'TRK', () => (this.northUp = !this.northUp)];
      B[15] = ['WPT>', () => G.Game.nextWaypoint(1)];
      B[16] = ['WPT<', () => G.Game.nextWaypoint(-1)];
      B[17] = ['DCLT', () => (this.declutter = !this.declutter)];
      B[18] = ['HOME', () => G.Game.setWaypointHome()];
    } else if (pg === 'FUEL') {
      B[5] = ['BNGO+', () => (P.bingo = Math.min(5000, P.bingo + 250))];
      B[6] = ['BNGO-', () => (P.bingo = Math.max(250, P.bingo - 250))];
      B[7] = [P.dumping ? 'DUMP\nON' : 'DUMP', () => { P.dumping = !P.dumping; G.feed(P.dumping ? 'Dumping fuel!' : 'Fuel dump off', '#ffb02e'); }];
    } else if (pg === 'ENG') {
      B[15] = ['L ENG\n' + (P.engOn[0] ? 'ON' : 'OFF'), () => this.toggleEngine(0)];
      B[5] = ['R ENG\n' + (P.engOn[1] ? 'ON' : 'OFF'), () => this.toggleEngine(1)];
      B[16] = ['FIRE\nEXT', () => this.fireExt()];
    } else if (pg === 'FCS') {
      B[5] = ['GLIM\n' + (P.gLimiterOn ? '9G' : 'OFF'), () => { P.gLimiterOn = !P.gLimiterOn; G.feed(P.gLimiterOn ? 'G-limiter ON (9G)' : 'G-limiter OFF - careful!', '#ffb02e'); }];
      B[6] = ['RST G', () => { P.maxG = 1; P.minG = 1; }];
      B[7] = ['FLAP', () => G.Game.cycleFlaps()];
    } else if (pg === 'HSI') {
      B[5] = ['WPT+', () => G.Game.nextWaypoint(1)];
      B[6] = ['WPT-', () => G.Game.nextWaypoint(-1)];
      B[7] = ['HOME', () => G.Game.setWaypointHome()];
      B[15] = ['HDG+', () => (P.apHdg = (Math.round(P.apHdg) + 10) % 360)];
      B[16] = ['HDG-', () => (P.apHdg = (Math.round(P.apHdg) + 350) % 360)];
      B[17] = ['A/P\nHDG', () => G.Game.setAutopilot('hdg')];
    } else if (pg === 'DMG') {
      B[5] = ['FIRE\nEXT', () => this.fireExt()];
      B[6] = ['RESET', () => { this.flash = 0; G.Cockpit.cautionAck = true; }];
    } else if (pg === 'MSN') {
      B[5] = ['NEXT\nOBJ', () => G.Game.nextWaypoint(1)];
    } else if (pg === 'FLIR') {
      B[5] = ['ZM ' + this.flirZoom + 'X', () => (this.flirZoom = this.flirZoom >= 16 ? 2 : this.flirZoom * 2)];
      B[6] = [this.flirWhite ? 'WHOT' : 'BHOT', () => (this.flirWhite = !this.flirWhite)];
      B[7] = ['TRCK', () => P.cycleTarget()];
    } else if (pg === 'WING') {
      B[15] = ['ATTK', () => G.Game.wingCommand('attack')];
      B[16] = ['COVR', () => G.Game.wingCommand('cover')];
      B[17] = ['FORM', () => G.Game.wingCommand('form')];
      B[18] = ['AUTO', () => G.Game.wingCommand('auto')];
    } else if (pg === 'RWR') {
      B[5] = ['AUD\n' + (P.rwrMute ? 'OFF' : 'ON'), () => (P.rwrMute = !P.rwrMute)];
      B[6] = ['FLR', () => P.dropFlares()];
      B[7] = ['ECM\n' + (P.ecm ? 'ON' : 'OFF'), () => G.Game.toggleECM()];
    } else if (pg === 'CHK') {
      B[15] = ['T/O', () => (this.chk = 'TO')];
      B[16] = ['LAND', () => (this.chk = 'LAND')];
      B[17] = ['CMBT', () => (this.chk = 'CMBT')];
    }
    return B;
  }

  toggleEngine(i) {
    const P = G.player;
    P.engOn[i] = !P.engOn[i];
    G.feed((i ? 'Right' : 'Left') + ' engine ' + (P.engOn[i] ? 'starting' : 'SHUT DOWN'), '#ffb02e');
    G.Audio.clunk();
  }
  fireExt() {
    const P = G.player;
    if (P.engFire[0] || P.engFire[1]) {
      for (let i = 0; i < 2; i++) if (P.engFire[i]) { P.engFire[i] = false; P.engOn[i] = false; }
      G.feed('Fire extinguished! Engine shut down.', '#3dff6e');
      G.Audio.burst(3000, 1, 0.3, 'highpass');
    } else G.feed('No engine fire', '#9bb3d0');
  }

  press(i) {
    const B = this.buttons();
    G.Audio.click();
    if (B[i]) B[i][1]();
  }

  // ================= DRAWING =================
  draw() {
    const c = this.ctx, P = G.player;
    if (!P) return;
    const col = G.config.hudRGB;
    c.fillStyle = '#020604'; c.fillRect(0, 0, 512, 512);
    c.save();
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 2;
    c.font = 'bold 20px Consolas, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const fn = this['draw' + this.page];
    if (fn) fn.call(this, c, P, col);
    c.restore();
    this.drawLabels(c, col);
    // power-off look when both engines off
    if (P.engRPM[0] < 0.3 && P.engRPM[1] < 0.3 && P.mode !== 'cutscene') { c.fillStyle = 'rgba(0,0,0,0.85)'; c.fillRect(0, 0, 512, 512); }
    this.tex.needsUpdate = true;
  }

  drawLabels(c, col) {
    const B = this.buttons();
    c.font = 'bold 17px Consolas, monospace';
    c.textBaseline = 'middle';
    const pos = (i) => {
      const s = (k) => 512 * (k + 1) / 6;
      if (i < 5) return [s(i), 20, 'center'];
      if (i < 10) return [500, s(i - 5), 'right'];
      if (i < 15) return [s(i - 10), 492, 'center'];
      return [12, s(i - 15), 'left'];
    };
    for (const k in B) {
      const [x, y, al] = pos(+k);
      c.textAlign = al;
      const lines = B[k][0].split('\n');
      const sel = (this.page === 'SMS' && B[k][0].startsWith(G.WEAPONS[G.player.selected].short + '\n'));
      lines.forEach((ln, j) => {
        const yy = y + (j - (lines.length - 1) / 2) * 18;
        if (sel) { c.fillStyle = col; const w = c.measureText(ln).width + 6; c.fillRect(al === 'left' ? x - 3 : al === 'right' ? x - w + 3 : x - w / 2, yy - 9, w, 18); c.fillStyle = '#000'; }
        else c.fillStyle = col;
        c.fillText(ln, x, yy);
      });
    }
  }

  title(c, t) { c.font = 'bold 22px Consolas, monospace'; c.textAlign = 'center'; c.fillText(t, 256, 52); c.font = 'bold 18px Consolas, monospace'; }

  drawMENU(c, P) {
    this.title(c, 'MENU - PICK A PAGE');
    // legend: what each short name means
    c.font = '16px Consolas'; c.textAlign = 'left';
    const order = ['RDR', 'SMS', 'TSD', 'FUEL', 'ENG', 'FCS', 'HSI', 'DMG', 'MSN', 'FLIR', 'WING', 'RWR', 'CHK'];
    order.forEach((k, i) => c.fillText(k.padEnd(5) + '= ' + G.PAGE_NAMES[k], 120, 92 + i * 26));
    c.textAlign = 'center';
  }

  // ---------- RADAR ----------
  drawRDR(c, P, col) {
    const range = P.radarRangeSetting || 80000;
    const L = 70, R = 442, T = 70, Bt = 440;
    c.strokeRect(L, T, R - L, Bt - T);
    c.setLineDash([4, 6]);
    for (let i = 1; i < 4; i++) { const y = T + (Bt - T) * i / 4; c.beginPath(); c.moveTo(L, y); c.lineTo(R, y); c.stroke(); }
    for (const a of [-30, 0, 30]) { const x = 256 + a / 60 * (R - L) / 2; c.beginPath(); c.moveTo(x, T); c.lineTo(x, Bt); c.stroke(); }
    c.setLineDash([]);
    c.font = '15px Consolas'; c.textAlign = 'left';
    c.fillText((range / 1000).toFixed(0) + ' KM', L + 4, T + 12);
    c.fillText((P.radarMode || 'RWS'), L + 4, Bt - 12);
    // sweep line
    const az = P.radarAz || 60;
    const sweep = Math.sin(performance.now() / 600) * az;
    const sx = 256 + sweep / 60 * (R - L) / 2;
    c.globalAlpha = 0.5; c.beginPath(); c.moveTo(sx, T); c.lineTo(sx, Bt); c.stroke(); c.globalAlpha = 1;
    for (const ct of P.contacts) {
      if (ct.d > range) continue;
      const x = 256 + ct.az / 60 * (R - L) / 2, y = Bt - ct.d / range * (Bt - T);
      const u = ct.u;
      if (u.team === 'blue' && !this.iff && !(u.role === 'bomber')) { if (!u.isPlayer) { c.beginPath(); c.arc(x, y, 7, 0, 6.3); c.stroke(); } continue; }
      if (u.team === 'blue') { c.beginPath(); c.arc(x, y, 7, 0, 6.3); c.stroke(); continue; }
      if (u.kind !== 'air') { c.strokeRect(x - 5, y - 5, 10, 10); continue; }
      c.fillStyle = '#ff5050'; c.fillRect(x - 6, y - 6, 12, 12);
      // heading tick
      c.strokeStyle = '#ff5050'; c.beginPath(); c.moveTo(x, y);
      const rel = P.relBearing(u.vel.clone().add(P.pos).sub(P.pos)) * G.DEG;
      c.lineTo(x + Math.sin(rel) * 14, y - Math.cos(rel) * 14); c.stroke();
      c.font = '13px Consolas'; c.textAlign = 'center'; c.fillStyle = '#ff5050';
      c.fillText(Math.round(u.pos.y / 300), x, y + 16);
      if (u === P.lock) { c.strokeStyle = col; c.beginPath(); c.moveTo(x, y - 13); c.lineTo(x + 13, y); c.lineTo(x, y + 13); c.lineTo(x - 13, y); c.closePath(); c.stroke(); }
      c.fillStyle = col; c.strokeStyle = col;
    }
    if (P.lock) {
      const d = P.lock.pos.distanceTo(P.pos);
      c.textAlign = 'center'; c.font = 'bold 16px Consolas';
      c.fillText(`${P.lock.name}  ${(d / 1000).toFixed(1)}KM  ${Math.round(P.lock.speed * G.KTS || 0)}KT`, 256, 462);
    }
  }

  // ---------- STORES (weapons) ----------
  drawSMS(c, P, col) {
    this.title(c, 'STORES');
    c.save(); c.translate(256, 270); const s = 15;
    c.beginPath();
    const fus = [[0, 9.5], [1.0, 5], [2.2, 1.2], [2.3, -4], [1.7, -9.2], [-1.7, -9.2], [-2.3, -4], [-2.2, 1.2], [-1.0, 5]];
    fus.forEach(([x, y], i) => (i ? c.lineTo(x * s, -y * s) : c.moveTo(x * s, -y * s))); c.closePath(); c.stroke();
    for (const m of [1, -1]) { c.beginPath(); [[1.8, 3], [6.8, -2.6], [6.8, -3.9], [1.8, -6]].forEach(([x, y], i) => (i ? c.lineTo(x * s * m, -y * s) : c.moveTo(x * s * m, -y * s))); c.stroke(); }
    // bay boxes (filled when open)
    c.globalAlpha = 0.3 + P.bays.main.open * 0.5;
    c.strokeRect(-1 * s, -3 * s, 2 * s, 4.7 * s);
    if (P.bays.main.open > 0.1) c.fillRect(-1 * s, -3 * s, 2 * s, 4.7 * s);
    c.globalAlpha = 1;
    c.font = 'bold 14px Consolas';
    c.fillStyle = P.bays.main.open > 0.1 ? '#000' : col;
    c.fillText('MAIN', 0, -0.6 * s);
    c.fillText(P.bays.main.open > 0.95 ? 'OPEN' : P.bays.main.open > 0.05 ? 'MOVE' : 'SHUT', 0, 0.6 * s);
    c.fillStyle = col;
    P.bays.side.forEach((b, i) => { const x = (i ? 1.6 : -2.3) * s; c.strokeRect(x, -1.5 * s, 0.7 * s, 2.5 * s); if (b.open > 0.1) c.fillRect(x, -1.5 * s, 0.7 * s, 2.5 * s); });
    c.restore();
    c.textAlign = 'center'; c.font = 'bold 18px Consolas';
    c.fillText('SEL: ' + G.WEAPONS[P.selected].short, 256, 400);
    c.fillText('FLARES ' + P.flaresLeft + '   ' + (P.masterArm ? 'ARMED' : 'SAFE'), 256, 425);
    if (!P.masterArm) { c.fillStyle = '#ffb02e'; c.fillText('MASTER ARM SAFE', 256, 92); }
  }

  // ---------- MAP ----------
  drawTSD(c, P, col) {
    const Z = this.mapZoom;            // meters shown across half the screen
    const cx = 256, cy = this.northUp ? 256 : 330;
    const scale = 190 / Z;
    const rot = this.northUp ? 0 : -P.heading * G.DEG;
    c.save();
    c.beginPath(); c.rect(40, 40, 432, 432); c.clip();
    c.translate(cx, cy); c.rotate(rot);
    // terrain picture
    const size = G.Terrain.size;
    c.globalAlpha = 0.55;
    c.drawImage(G.Terrain.mapCanvas, (-size / 2 - P.pos.x) * scale, (-size / 2 - P.pos.z) * scale, size * scale, size * scale);
    c.globalAlpha = 1;
    const toMap = (p) => [(p.x - P.pos.x) * scale, (p.z - P.pos.z) * scale];
    // waypoint route
    const wps = G.Game.waypoints;
    if (wps.length && !this.declutter) {
      c.setLineDash([6, 6]); c.beginPath();
      c.moveTo(0, 0);
      for (let i = G.Game.wpIndex; i < wps.length; i++) { const [x, y] = toMap(wps[i].pos); c.lineTo(x, y); }
      c.stroke(); c.setLineDash([]);
      wps.forEach((w, i) => {
        const [x, y] = toMap(w.pos);
        c.save(); c.translate(x, y); c.rotate(-rot);
        c.beginPath(); c.arc(0, 0, i === G.Game.wpIndex ? 9 : 6, 0, 6.3);
        if (i === G.Game.wpIndex) c.fill(); else c.stroke();
        c.font = '13px Consolas'; c.fillText(w.name, 0, -16);
        c.restore();
      });
    }
    // home base
    if (G.base) { const [x, y] = toMap(G.base.pos); c.save(); c.translate(x, y); c.rotate(-rot); c.strokeRect(-8, -8, 16, 16); c.font = '13px Consolas'; c.fillText('HOME', 0, 20); c.restore(); }
    // units
    for (const u of G.units) {
      if (!u.alive) continue;
      if (u.team === 'red' && u.kind === 'air' && !P.canSee(u)) continue;   // only enemies you've detected
      const [x, y] = toMap(u.pos);
      if (Math.abs(x) > 400 || Math.abs(y) > 400) continue;
      c.save(); c.translate(x, y); c.rotate(-rot);
      if (u.team === 'blue') { c.strokeStyle = '#4fa8ff'; c.beginPath(); c.arc(0, 0, 6, 0, 6.3); c.stroke(); }
      else if (u.kind === 'air') { c.fillStyle = '#ff5050'; c.beginPath(); c.moveTo(0, -7); c.lineTo(6, 6); c.lineTo(-6, 6); c.closePath(); c.fill(); }
      else if (!this.declutter) {
        c.strokeStyle = '#ff5050'; c.strokeRect(-5, -5, 10, 10);
        if (u.isSam) { c.beginPath(); c.arc(0, 0, 24000 * scale, 0, 6.3); c.globalAlpha = 0.3; c.stroke(); c.globalAlpha = 1; }
      }
      c.restore();
    }
    c.restore();
    // ownship
    c.save(); c.translate(cx, cy); if (this.northUp) c.rotate(P.heading * G.DEG);
    c.beginPath(); c.moveTo(0, -12); c.lineTo(8, 10); c.lineTo(0, 5); c.lineTo(-8, 10); c.closePath(); c.fill();
    c.restore();
    c.textAlign = 'left'; c.font = '15px Consolas';
    c.fillText((Z / 1000).toFixed(0) + ' KM', 48, 470);
    c.textAlign = 'right'; c.fillText(this.northUp ? 'NORTH UP' : 'TRACK UP', 464, 470);
  }

  // ---------- FUEL ----------
  drawFUEL(c, P, col) {
    this.title(c, 'FUEL');
    const frac = P.fuel / P.maxFuel;
    c.strokeRect(186, 90, 140, 300);
    c.globalAlpha = 0.6; c.fillRect(188, 90 + 300 * (1 - frac), 136, 300 * frac); c.globalAlpha = 1;
    const by = 90 + 300 * (1 - P.bingo / P.maxFuel);
    c.strokeStyle = '#ffb02e'; c.beginPath(); c.moveTo(170, by); c.lineTo(342, by); c.stroke();
    c.fillStyle = '#ffb02e'; c.textAlign = 'left'; c.font = '14px Consolas'; c.fillText('BINGO', 345, by);
    c.fillStyle = col; c.strokeStyle = col; c.textAlign = 'center'; c.font = 'bold 20px Consolas';
    const lbs = Math.round(P.fuel * 2.2046);
    c.fillText(G.config.unlimitedFuel ? 'UNLIMITED' : lbs + ' LBS', 256, 410);
    const flow = (P.fuelFlow || 0) * 3600 * 2.2046;
    c.font = '16px Consolas';
    c.fillText('FLOW ' + Math.round(flow) + ' PPH', 256, 435);
    const endur = P.fuelFlow > 0 ? P.fuel / P.fuelFlow : 0;
    c.fillText('TIME ' + (G.config.unlimitedFuel ? '--:--' : G.fmtTime(endur)) + '  RNG ' + (G.config.unlimitedFuel ? '---' : Math.round(endur * P.speed / 1852)) + ' NM', 256, 458);
    if (P.dumping) { c.fillStyle = '#ffb02e'; c.fillText('DUMPING', 256, 80); }
  }

  // ---------- ENGINES ----------
  drawENG(c, P, col) {
    this.title(c, 'ENGINES');
    const gauge = (x, y, v, label, max, unit) => {
      c.beginPath(); c.arc(x, y, 46, Math.PI * 0.75, Math.PI * 2.25); c.stroke();
      const a = Math.PI * 0.75 + G.clamp(v / max, 0, 1) * Math.PI * 1.5;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 40, y + Math.sin(a) * 40); c.stroke();
      c.font = 'bold 16px Consolas'; c.fillText(Math.round(v) + unit, x, y + 28);
      c.font = '13px Consolas'; c.fillText(label, x, y - 58);
    };
    const ab = P.throttle > 0.86;
    for (let i = 0; i < 2; i++) {
      const x = i ? 352 : 160;
      const rpm = P.engRPM[i] * (65 + P.throttle * 35);
      c.fillStyle = col;
      if (P.engFire[i]) { c.fillStyle = '#ff3030'; c.font = 'bold 22px Consolas'; c.fillText('FIRE', x, 100); c.fillStyle = col; }
      gauge(x, 170, rpm, (i ? 'R' : 'L') + ' RPM %', 110, '%');
      gauge(x, 300, P.engRPM[i] * (420 + P.throttle * 500) + (P.engFire[i] ? 300 : 0), 'EGT C', 1100, '');
      c.font = '15px Consolas';
      c.fillText('NOZ ' + Math.round(P.engRPM[i] * (ab ? 90 : 20 + P.throttle * 20)) + '%', x, 380);
      c.fillText('OIL ' + Math.round(P.engRPM[i] * 45) + ' PSI', x, 402);
      c.fillText('DMG ' + Math.round((i ? P.damage.engR : P.damage.engL) * 100) + '%', x, 424);
    }
    c.font = 'bold 18px Consolas';
    c.fillText(ab ? 'AFTERBURNER' : 'THR ' + Math.round(P.throttle * 100) + '%', 256, 455);
  }

  // ---------- FLIGHT CONTROLS ----------
  drawFCS(c, P, col) {
    this.title(c, 'FLIGHT CONTROLS');
    c.save(); c.translate(256, 250); const s = 17;
    c.beginPath();
    [[0, 8], [2.2, 1.2], [2.3, -4], [1.7, -8.2], [-1.7, -8.2], [-2.3, -4], [-2.2, 1.2]].forEach(([x, y], i) => (i ? c.lineTo(x * s, -y * s) : c.moveTo(x * s, -y * s)));
    c.closePath(); c.stroke();
    // ailerons / stabs / rudders shown moving live
    const bar = (x, y, v, horizontal) => {
      c.strokeRect(x - 25, y - 6, 50, 12);
      const w = G.clamp(v, -1, 1) * 24;
      c.fillRect(x, y - 5, w, 10);
    };
    bar(-5 * s, 2.2 * s, -P.ctrl.roll); bar(5 * s, 2.2 * s, P.ctrl.roll);
    bar(-3 * s, 7.5 * s, -P.ctrl.pitch); bar(3 * s, 7.5 * s, -P.ctrl.pitch);
    bar(0, 9.4 * s, P.ctrl.yaw);
    c.restore();
    c.textAlign = 'left'; c.font = '16px Consolas';
    c.fillText('G   ' + P.gSmooth.toFixed(1), 60, 400);
    c.fillText('MAX ' + P.maxG.toFixed(1) + ' MIN ' + P.minG.toFixed(1), 60, 422);
    c.fillText('AOA ' + P.aoa.toFixed(1) + '°', 300, 400);
    c.fillText('FLAP ' + ['UP', 'HALF', 'FULL'][Math.round(P.flaps * 2)], 300, 422);
    c.fillText('GEAR ' + (P.gearPos > 0.99 ? 'DOWN' : P.gearPos < 0.01 ? 'UP' : 'MOVING'), 300, 444);
    c.fillText('SPDBRK ' + (P.airbrake ? 'OUT' : 'IN'), 60, 444);
  }

  // ---------- HSI (compass) ----------
  drawHSI(c, P, col) {
    const cx = 256, cy = 270, r = 170;
    const hdg = P.heading;
    c.save(); c.translate(cx, cy);
    c.beginPath(); c.arc(0, 0, r, 0, 6.3); c.stroke();
    c.rotate(-hdg * G.DEG);
    for (let a = 0; a < 360; a += 10) {
      const len = a % 30 ? 10 : 18;
      c.save(); c.rotate(a * G.DEG);
      c.beginPath(); c.moveTo(0, -r); c.lineTo(0, -r + len); c.stroke();
      if (a % 30 === 0) { c.font = 'bold 18px Consolas'; c.fillText({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[a] || String(a / 10), 0, -r + 34); }
      c.restore();
    }
    // autopilot heading bug
    c.save(); c.rotate(P.apHdg * G.DEG); c.fillStyle = '#36e8ff'; c.fillRect(-8, -r - 4, 16, 10); c.restore();
    // course arrow to waypoint
    const wp = G.Game.currentWaypoint();
    if (wp) {
      const to = wp.pos.clone().sub(P.pos);
      const brg = G.headingOf(to);
      c.save(); c.rotate(brg * G.DEG);
      c.lineWidth = 4; c.strokeStyle = '#ff40ff';
      c.beginPath(); c.moveTo(0, r - 30); c.lineTo(0, -r + 50); c.stroke();
      c.beginPath(); c.moveTo(-12, -r + 70); c.lineTo(0, -r + 48); c.lineTo(12, -r + 70); c.stroke();
      c.restore();
    }
    c.restore();
    // plane symbol
    c.beginPath(); c.moveTo(cx, cy - 20); c.lineTo(cx, cy + 20); c.moveTo(cx - 20, cy); c.lineTo(cx + 20, cy); c.moveTo(cx - 8, cy + 15); c.lineTo(cx + 8, cy + 15); c.stroke();
    c.font = 'bold 20px Consolas';
    c.fillText(String(Math.round(hdg)).padStart(3, '0') + '°', 256, 74);
    c.font = '15px Consolas'; c.textAlign = 'left';
    if (wp) { const d = wp.pos.distanceTo(P.pos); c.fillText(wp.name, 60, 450); c.fillText((d / 1852).toFixed(1) + ' NM', 60, 470); }
    c.textAlign = 'right';
    c.fillText('A/P ' + (P.autopilot ? P.autopilot.toUpperCase() : 'OFF'), 450, 450);
    c.fillText('HDG ' + String(Math.round(P.apHdg)).padStart(3, '0'), 450, 470);
  }

  // ---------- DAMAGE ----------
  drawDMG(c, P, col) {
    this.title(c, 'DAMAGE');
    const zc = (v) => (v > 0.6 ? '#ff3030' : v > 0.2 ? '#ffb02e' : col);
    c.save(); c.translate(256, 250); const s = 16;
    const D = P.damage;
    c.strokeStyle = col;
    c.beginPath(); [[0, 8], [2.2, 1.2], [2.3, -4], [1.7, -8.2], [-1.7, -8.2], [-2.3, -4], [-2.2, 1.2]].forEach(([x, y], i) => (i ? c.lineTo(x * s, -y * s) : c.moveTo(x * s, -y * s))); c.closePath(); c.stroke();
    c.fillStyle = zc(D.wings); for (const m of [1, -1]) { c.beginPath(); [[2.3, 2], [6.8, -2.6], [6.8, -3.9], [2.3, -5.5]].forEach(([x, y], i) => (i ? c.lineTo(x * s * m, -y * s) : c.moveTo(x * s * m, -y * s))); c.fill(); }
    c.fillStyle = zc(D.engL); c.fillRect(-1.5 * s, 4 * s, 1.1 * s, 3.5 * s);
    c.fillStyle = zc(D.engR); c.fillRect(0.4 * s, 4 * s, 1.1 * s, 3.5 * s);
    c.fillStyle = zc(D.radar); c.beginPath(); c.arc(0, -6.5 * s, 0.8 * s, 0, 6.3); c.fill();
    c.fillStyle = zc(D.fuel); c.fillRect(-0.8 * s, -1 * s, 1.6 * s, 3 * s);
    c.restore();
    c.fillStyle = col; c.textAlign = 'left'; c.font = '15px Consolas';
    const rows = [['L ENG', D.engL], ['R ENG', D.engR], ['HYD', D.hyd], ['RADAR', D.radar], ['WINGS', D.wings], ['FUEL', D.fuel]];
    rows.forEach(([n, v], i) => { c.fillStyle = zc(v); c.fillText(n + ' ' + (v > 0.6 ? 'FAIL' : v > 0.2 ? 'DEGR' : 'OK'), i < 3 ? 60 : 280, 410 + (i % 3) * 22); });
    c.fillStyle = P.hp < 40 ? '#ff3030' : col; c.textAlign = 'center'; c.font = 'bold 20px Consolas';
    c.fillText('AIRFRAME ' + Math.max(0, Math.round(P.hp)) + '%', 256, 80);
  }

  // ---------- MISSION ----------
  drawMSN(c, P, col) {
    this.title(c, 'MISSION');
    const M = G.mission;
    if (!M) return;
    c.textAlign = 'left'; c.font = 'bold 18px Consolas';
    c.fillText(M.name.toUpperCase(), 50, 90);
    c.font = '16px Consolas';
    let y = 130;
    for (const o of M.objectives) {
      c.fillStyle = o.done ? '#3dff6e' : o.failed ? '#ff4040' : col;
      c.fillText((o.done ? '[X] ' : o.failed ? '[!] ' : '[ ] ') + o.text, 50, y, 400);
      y += 28;
    }
    c.fillStyle = col;
    c.fillText('TIME  ' + G.fmtTime(G.Game.missionTime), 50, 400);
    if (G.config.timeLimitS) c.fillText('LIMIT ' + G.fmtTime(G.config.timeLimitS - G.Game.missionTime), 50, 422);
    c.fillText('KILLS ' + G.Game.kills + '   SCORE ' + G.Game.score, 50, 444);
  }

  // ---------- TARGETING POD (live camera!) ----------
  drawFLIR(c, P, col) {
    const img = G.Cockpit.flirImage;
    if (img) {
      c.save();
      c.filter = this.flirWhite ? 'grayscale(1) contrast(1.4) brightness(1.1)' : 'grayscale(1) invert(1) contrast(1.4)';
      c.drawImage(img, 40, 40, 432, 432);
      c.restore();
    }
    c.strokeStyle = col; c.lineWidth = 2;
    c.beginPath(); c.moveTo(256, 200); c.lineTo(256, 240); c.moveTo(256, 272); c.lineTo(256, 312); c.moveTo(200, 256); c.lineTo(240, 256); c.moveTo(272, 256); c.lineTo(312, 256); c.stroke();
    c.font = '15px Consolas'; c.textAlign = 'left';
    c.fillText('FLIR ' + this.flirZoom + 'X', 48, 60);
    const t = G.Cockpit.flirTarget;
    if (t) {
      c.textAlign = 'center';
      c.strokeRect(226, 226, 60, 60);
      c.fillText((t.name || 'GROUND') + '  ' + (t.pos.distanceTo(P.pos) / 1000).toFixed(1) + ' KM', 256, 450);
    } else { c.textAlign = 'center'; c.fillText('NO TRACK - SLEW AHEAD', 256, 450); }
  }

  // ---------- WINGMEN ----------
  drawWING(c, P, col) {
    this.title(c, 'WINGMEN');
    const wings = G.units.filter(u => u.role === 'wingman');
    c.textAlign = 'left'; c.font = '17px Consolas';
    if (!wings.length) c.fillText('NO WINGMEN THIS MISSION', 90, 150);
    wings.forEach((w, i) => {
      c.fillStyle = w.alive ? col : '#ff4040';
      const d = w.pos.distanceTo(P.pos);
      c.fillText(`${w.callsign}  ${w.alive ? Math.round(w.hp / w.maxHp * 100) + '%' : 'DOWN'}  ${(d / 1000).toFixed(1)}KM`, 90, 120 + i * 30);
      if (w.alive) { c.font = '14px Consolas'; c.fillText(`   ${w.wingMode.toUpperCase()}  MSL ${w.radarLeft + w.irLeft}  ${w.target ? 'ENGAGED ' + w.target.name : ''}`, 90, 138 + i * 30); c.font = '17px Consolas'; }
    });
    c.fillStyle = col; c.font = '15px Consolas';
    c.fillText('ATTK = attack my target', 90, 360); c.fillText('COVR = protect me', 90, 382);
    c.fillText('FORM = fly in formation', 90, 404); c.fillText('AUTO = fight on their own', 90, 426);
  }

  // ---------- RADAR WARNING ----------
  drawRWR(c, P, col) {
    const cx = 256, cy = 260, r = 170;
    c.beginPath(); c.arc(cx, cy, r, 0, 6.3); c.stroke();
    c.beginPath(); c.arc(cx, cy, r / 2, 0, 6.3); c.stroke();
    c.beginPath(); c.moveTo(cx - 10, cy); c.lineTo(cx + 10, cy); c.moveTo(cx, cy - 10); c.lineTo(cx, cy + 10); c.stroke();
    for (const t of P.rwr) {
      const rr = t.missile ? r * 0.25 : t.d < 15000 ? r * 0.55 : r * 0.85;
      const x = cx + Math.sin(t.bearing * G.DEG) * rr, y = cy - Math.cos(t.bearing * G.DEG) * rr;
      c.fillStyle = t.missile || t.launch ? '#ff3030' : col;
      c.font = 'bold 22px Consolas';
      c.fillText(t.sym, x, y);
      if (t.launch || t.missile) { c.strokeStyle = '#ff3030'; c.beginPath(); c.arc(x, y, 16, 0, 6.3); c.stroke(); c.strokeStyle = col; }
    }
    c.fillStyle = col; c.font = '15px Consolas';
    c.fillText(P.rwr.length ? P.rwr.length + ' THREATS' : 'CLEAR', 256, 460);
  }

  // ---------- CHECKLISTS ----------
  drawCHK(c, P, col) {
    const lists = {
      TO: [['CANOPY CLOSED', P.canopyOpen < 0.05], ['FLAPS HALF', P.flaps === 0.5], ['ENGINES RUNNING', P.engOn[0] && P.engOn[1]], ['LIGHTS ON', P.lightsOn], ['MASTER ARM', P.masterArm], ['THROTTLE MIL+', P.throttle > 0.8]],
      LAND: [['GEAR DOWN', P.gearPos > 0.99], ['FLAPS FULL', P.flaps === 1], ['HOOK ' + (G.base.isCarrier ? 'DOWN' : 'UP'), G.base.isCarrier ? P.hook : !P.hook], ['SPEED < 170 KT', P.speed * G.KTS < 170], ['MASTER ARM SAFE', !P.masterArm], ['BAY DOORS SHUT', P.bays.main.open < 0.05]],
      CMBT: [['MASTER ARM ON', P.masterArm], ['GEAR UP', P.gearPos < 0.01], ['ECM ON', P.ecm], ['LIGHTS OFF', !P.lightsOn], ['FLARES > 20', P.flaresLeft > 20], ['TARGET LOCKED', !!P.lock]],
    };
    this.title(c, { TO: 'TAKEOFF CHECKLIST', LAND: 'LANDING CHECKLIST', CMBT: 'COMBAT CHECKLIST' }[this.chk]);
    c.textAlign = 'left'; c.font = '18px Consolas';
    lists[this.chk].forEach(([t, ok], i) => {
      c.fillStyle = ok ? '#3dff6e' : col;
      c.fillText((ok ? '✓ ' : '□ ') + t, 90, 130 + i * 40);
    });
  }
};
