// =====================================================================
//  hud.js - the green Head-Up Display: pitch ladder, flight path marker,
//  speed/altitude, target boxes, missile warnings, gun & bomb pippers
// =====================================================================

G.HUD = {
  brightness: 1, colorIndex: 0, hitT: 0, inRange: false,

  init() {
    this.cv = document.getElementById('hud');
    this.c = this.cv.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.colorIndex = G.choice.hudColor;
  },
  resize() { this.cv.width = window.innerWidth; this.cv.height = window.innerHeight; },
  hitMarker() { this.hitT = 0.25; },
  cycleBrightness() {
    this.brightness -= 0.25;
    if (this.brightness < 0.3) {
      this.brightness = 1;
      this.colorIndex = (this.colorIndex + 1) % 4;
      G.config.hudRGB = ['#3dff6e', '#ffb02e', '#36e8ff', '#f4f4f4'][this.colorIndex];
    }
  },

  proj(p) {
    const v = p.clone().project(G.camera);
    return { x: (v.x + 1) / 2 * this.cv.width, y: (1 - v.y) / 2 * this.cv.height, behind: v.z > 1 || v.z < -1 };
  },

  fmtSpd(ms) { const u = G.config.units; return u.startsWith('km') ? Math.round(ms * 3.6) : Math.round(ms * G.KTS); },
  fmtAlt(m) { return G.config.units.startsWith('Knots & Feet') ? Math.round(m * G.FT) : Math.round(m); },
  spdUnit() { return G.config.units.startsWith('km') ? 'KMH' : 'KT'; },
  altUnit() { return G.config.units.startsWith('Knots & Feet') ? 'FT' : 'M'; },

  draw(dt) {
    const c = this.c, W = this.cv.width, H = this.cv.height;
    c.clearRect(0, 0, W, H);
    const P = G.player;
    if (!P || G.Game.state !== 'playing') return;
    if (G.Cutscene.active) return;
    if (P.mode === 'ejected') return;
    this.hitT -= dt;
    const col = G.config.hudRGB;
    c.globalAlpha = this.brightness;
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 2;
    c.font = 'bold 16px Consolas, monospace'; c.textBaseline = 'middle';
    c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 3;
    const camPos = G.camera.getWorldPosition(new THREE.Vector3());
    const cockpit = G.Cam.mode === 'cockpit';
    const bore = this.proj(camPos.clone().addScaledVector(P.fwd, 2000));
    const S = H * 0.36;      // HUD size

    if (P.alive) {
      if (cockpit && Math.abs(G.Cockpit.look.yaw) < 0.5 && G.Cockpit.look.pitch > -0.5) this.drawMainHUD(c, P, camPos, bore, S, col);
      else this.drawSimpleHUD(c, P, W, H, col);
      this.drawTargets(c, P, camPos, W, H, col);
      this.drawWeaponCues(c, P, camPos, bore, S, col);
      this.drawWarnings(c, P, W, H);
    }
    // objective + timer top-left
    c.globalAlpha = 1; c.shadowBlur = 4;
    c.textAlign = 'left'; c.font = 'bold 15px Segoe UI, sans-serif'; c.fillStyle = '#fff';
    const M = G.mission;
    if (M && !M.tutorial) {
      const obj = M.objectives.find(o => !o.done && !o.failed);
      c.fillText('▶ ' + (obj ? obj.text : 'All objectives complete!'), 16, 22);
      let t = 'TIME ' + G.fmtTime(G.Game.missionTime);
      if (G.config.timeLimitS) t += '   LEFT ' + G.fmtTime(G.config.timeLimitS - G.Game.missionTime);
      if (M.status) t += '   ' + M.status();
      c.fillStyle = '#c8d8e8'; c.fillText(t, 16, 44);
    }
    this.drawTutorialArrow(c, W, H, camPos);
    if (G.Game.autoThrottle) { c.fillStyle = '#36e8ff'; c.fillText('AUTO THROTTLE ' + this.fmtSpd(G.Game.autoThrottle) + ' ' + this.spdUnit(), 16, 66); }
    if (this.hitT > 0) {
      c.strokeStyle = '#fff'; c.lineWidth = 3; const x = W / 2, y = H / 2;
      c.beginPath(); c.moveTo(x - 14, y - 14); c.lineTo(x - 6, y - 6); c.moveTo(x + 14, y - 14); c.lineTo(x + 6, y - 6); c.moveTo(x - 14, y + 14); c.lineTo(x - 6, y + 6); c.moveTo(x + 14, y + 14); c.lineTo(x + 6, y + 6); c.stroke();
    }
    // view hint
    // frames per second (how smooth the game is running)
    const now = performance.now();
    if (this.lastT) this.fps = G.lerp(this.fps || 60, 1000 / Math.max(1, now - this.lastT), 0.05);
    this.lastT = now;
    if (this.fps < 22) this.slowT = (this.slowT || 0) + dt; else this.slowT = 0;
    if (this.slowT > 8 && !this.slowWarned && G.choice.graphics > 0) {
      this.slowWarned = true;
      G.feed('Running slow? Pick Graphics: Chromebook (fastest) in the Match Builder', '#ffb02e');
    }
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.font = '12px Segoe UI'; c.textAlign = 'right';
    c.fillText('VIEW: ' + G.Cam.mode.toUpperCase() + ' (V)   ' + Math.round(this.fps || 0) + ' FPS', W - 14, H - 14);
  },

  // ---------------- tutorial: big bouncing arrow at the button to press ----------------
  drawTutorialArrow(c, W, H, camPos) {
    const M = G.mission;
    if (!M || !M.tutorial || !M.steps) return;
    const s = M.steps[M.stepI];
    if (!s || !s.point || !s.started) return;
    const target = s.point();
    if (!target) return;
    c.save();
    c.globalAlpha = 1; c.shadowBlur = 6; c.shadowColor = '#000';
    const yel = '#ffe040';
    if (G.Cam.mode !== 'cockpit') {
      c.fillStyle = yel; c.font = 'bold 22px Segoe UI'; c.textAlign = 'center';
      c.fillText('Press V until you are back in the COCKPIT', W / 2, H * 0.75);
      c.restore(); return;
    }
    G.Cockpit.rig.updateMatrixWorld(true);
    const wp = target.getWorldPosition(new THREE.Vector3());
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(G.camera.getWorldQuaternion(new THREE.Quaternion()));
    const pr = this.proj(wp);
    const inFront = wp.clone().sub(camPos).dot(camFwd) > 0;
    const onScreen = inFront && pr.x > 20 && pr.x < W - 20 && pr.y > 20 && pr.y < H - 20;
    const t = performance.now() / 1000;
    if (onScreen) {
      const r = 22 + Math.sin(t * 6) * 4;
      c.strokeStyle = yel; c.lineWidth = 4;
      c.beginPath(); c.arc(pr.x, pr.y, r, 0, Math.PI * 2); c.stroke();
      // arrow coming down from above, bouncing
      const b = Math.abs(Math.sin(t * 4)) * 14;
      const tipY = pr.y - r - 6 - b;
      c.fillStyle = yel;
      c.beginPath();
      c.moveTo(pr.x, tipY);
      c.lineTo(pr.x - 18, tipY - 24); c.lineTo(pr.x - 7, tipY - 24); c.lineTo(pr.x - 7, tipY - 60);
      c.lineTo(pr.x + 7, tipY - 60); c.lineTo(pr.x + 7, tipY - 24); c.lineTo(pr.x + 18, tipY - 24);
      c.closePath(); c.fill();
      c.font = 'bold 16px Segoe UI'; c.textAlign = 'center';
      c.fillText(s.pointLabel || 'CLICK HERE', pr.x, tipY - 70);
    } else {
      this.edgeArrow(c, wp, camPos, W, H, yel, 'LOOK HERE');
      c.fillStyle = yel; c.font = 'bold 18px Segoe UI'; c.textAlign = 'center';
      c.fillText('Look toward the arrow: RIGHT mouse drag, or hold SHIFT and slide (C = center view)', W / 2, H * 0.75);
    }
    c.restore();
  },

  // ---------------- full HUD on the glass ----------------
  drawMainHUD(c, P, camPos, bore, S0, col) {
    // the HUD only shows inside the glass in front of you
    G.Cockpit.rig.updateMatrixWorld(true);
    const pts = [[-0.15, -0.05], [0.15, -0.05], [-0.15, 0.17], [0.15, 0.17]].map(([x, y]) => this.proj(G.Cockpit.group.localToWorld(new THREE.Vector3(x, y, -0.62))));
    const x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x));
    const y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
    const S = (y1 - y0) / 1.15;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    c.save();
    c.beginPath(); c.rect(x0, y0, x1 - x0, y1 - y0); c.clip();
    // pitch ladder
    const hdg = P.heading * G.DEG;
    const right = new THREE.Vector3(Math.cos(hdg), 0, Math.sin(hdg));
    for (let p = -90; p <= 90; p += 5) {
      const pr = p * G.DEG;
      const dir = new THREE.Vector3(Math.sin(hdg) * Math.cos(pr), Math.sin(pr), -Math.cos(hdg) * Math.cos(pr));
      const pt = camPos.clone().addScaledVector(dir, 1000);
      const a = this.proj(pt); if (a.behind) continue;
      if (Math.abs(a.y - cy) > S * 0.7) continue;
      const b = this.proj(pt.clone().addScaledVector(right, 60));
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      c.save(); c.translate(a.x, a.y); c.rotate(ang);
      if (p === 0) {
        c.beginPath(); c.moveTo(-S * 0.7, 0); c.lineTo(-S * 0.06, 0); c.moveTo(S * 0.06, 0); c.lineTo(S * 0.7, 0); c.stroke();
      } else {
        const w = S * 0.18, gap = S * 0.06;
        if (p < 0) c.setLineDash([8, 6]);
        c.beginPath();
        c.moveTo(-gap - w, 0); c.lineTo(-gap, 0); c.lineTo(-gap, p > 0 ? 8 : -8);
        c.moveTo(gap + w, 0); c.lineTo(gap, 0); c.lineTo(gap, p > 0 ? 8 : -8);
        c.stroke(); c.setLineDash([]);
        c.font = 'bold 14px Consolas'; c.textAlign = 'right'; c.fillText(String(Math.abs(p)), -gap - w - 4, 0);
        c.textAlign = 'left'; c.fillText(String(Math.abs(p)), gap + w + 4, 0);
      }
      c.restore();
    }
    c.restore();

    // boresight "W"
    c.beginPath(); c.moveTo(bore.x - 22, bore.y); c.lineTo(bore.x - 11, bore.y); c.lineTo(bore.x - 5, bore.y + 8); c.lineTo(bore.x, bore.y); c.lineTo(bore.x + 5, bore.y + 8); c.lineTo(bore.x + 11, bore.y); c.lineTo(bore.x + 22, bore.y); c.stroke();
    // flight path marker
    if (P.speed > 20) {
      const f = this.proj(camPos.clone().addScaledVector(P.vel.clone().normalize(), 2000));
      if (!f.behind) {
        c.beginPath(); c.arc(f.x, f.y, 8, 0, 6.3); c.stroke();
        c.beginPath(); c.moveTo(f.x - 22, f.y); c.lineTo(f.x - 8, f.y); c.moveTo(f.x + 8, f.y); c.lineTo(f.x + 22, f.y); c.moveTo(f.x, f.y - 8); c.lineTo(f.x, f.y - 16); c.stroke();
        this.fpm = f;
      }
    }
    // heading tape
    const ty = cy - S * 0.55;
    c.save(); c.beginPath(); c.rect(cx - S * 0.35, ty - 22, S * 0.7, 40); c.clip();
    const H0 = P.heading;
    for (let h = Math.floor(H0 / 5) * 5 - 30; h <= H0 + 30; h += 5) {
      const x = cx + (h - H0) * S * 0.012;
      c.beginPath(); c.moveTo(x, ty + 8); c.lineTo(x, ty + (h % 10 === 0 ? 0 : 4)); c.stroke();
      if (h % 10 === 0) { c.font = 'bold 13px Consolas'; c.textAlign = 'center'; c.fillText(String(((h + 360) % 360) / 10 | 0).padStart(2, '0'), x, ty - 10); }
    }
    c.restore();
    c.beginPath(); c.moveTo(cx, ty + 10); c.lineTo(cx - 5, ty + 18); c.lineTo(cx + 5, ty + 18); c.closePath(); c.fill();
    // waypoint heading caret
    const wp = G.Game.currentWaypoint();
    if (wp) {
      let d = ((G.headingOf(wp.pos.clone().sub(P.pos)) - H0 + 540) % 360) - 180;
      const x = cx + G.clamp(d, -28, 28) * S * 0.012;
      c.beginPath(); c.moveTo(x, ty + 22); c.lineTo(x - 5, ty + 30); c.lineTo(x + 5, ty + 30); c.closePath(); c.stroke();
    }
    // HEADING number box (which way you're pointing: 000 = north, 090 = east, 180 = south, 270 = west)
    c.font = 'bold 18px Consolas'; c.textAlign = 'center';
    c.strokeRect(cx - 30, ty + 20, 60, 24);
    c.fillText(String(Math.round(H0) % 360).padStart(3, '0'), cx, ty + 32);
    // target heading (tutorial / heading autopilot) shown as a cyan marker
    const tgtHdg = G.mission && G.mission.hdgTarget != null ? G.mission.hdgTarget : (P.autopilot === 'hdg' ? P.apHdg : null);
    if (tgtHdg != null) {
      let d = ((tgtHdg - H0 + 540) % 360) - 180;
      const x = cx + G.clamp(d, -28, 28) * S * 0.012;
      c.save(); c.fillStyle = '#36e8ff'; c.strokeStyle = '#36e8ff';
      c.fillRect(x - 7, ty - 2, 14, 10);
      c.font = 'bold 14px Consolas';
      c.fillText((Math.abs(d) > 28 ? (d > 0 ? 'TURN RIGHT ▶ ' : '◀ TURN LEFT ') : 'TARGET ') + String(Math.round(tgtHdg)).padStart(3, '0'), cx, ty + 58);
      c.restore();
    }

    // speed + altitude boxes
    c.font = 'bold 20px Consolas';
    const lx = cx - S * 0.55, rx = cx + S * 0.55;
    c.strokeRect(lx - 40, cy - 16, 80, 32); c.textAlign = 'center'; c.fillText(this.fmtSpd(P.speed), lx, cy);
    c.strokeRect(rx - 48, cy - 16, 96, 32); c.fillText(this.fmtAlt(P.pos.y), rx, cy);
    c.font = 'bold 14px Consolas';
    c.fillText(this.spdUnit(), lx, cy - 26); c.fillText(this.altUnit(), rx, cy - 26);
    c.textAlign = 'left';
    c.fillText('M ' + P.mach.toFixed(2), lx - 40, cy + 34);
    c.fillText('G ' + P.gSmooth.toFixed(1), lx - 40, cy + 52);
    c.fillText('α ' + P.aoa.toFixed(0), lx - 40, cy + 70);
    c.fillText('THR ' + (P.throttle > 0.86 ? 'AB' : Math.round(P.throttle * 100)), lx - 40, cy + 88);
    const agl = P.agl;
    if (agl < 1500) c.fillText('R ' + this.fmtAlt(Math.max(0, agl)), rx - 48, cy + 34);
    c.fillText('VS ' + this.fmtAlt(P.vel.y * 60), rx - 48, cy + 52);
    if (P.autopilot) c.fillText('A/P ' + P.autopilot.toUpperCase(), rx - 48, cy + 70);
    if (P.gearPos > 0.01) c.fillText(P.gearPos > 0.99 ? 'GEAR' : 'GEAR ~', rx - 48, cy + 88);
    // bottom: weapon
    c.textAlign = 'center'; c.font = 'bold 16px Consolas';
    const w = G.WEAPONS[P.selected];
    const cnt = P.selected === 'gun' ? P.gunAmmo : P.stores[P.selected];
    const wt = P.weaponWait();
    c.fillText((P.masterArm ? '' : 'SAFE  ') + w.short + ' ' + cnt + (wt > 0 ? (P.gunJam > 0 && P.selected === 'gun' ? '  JAMMED ' : '  READYING ') + wt.toFixed(1) : '  READY'), cx, cy + S * 0.5);
    if (P.lock) {
      const d = P.lock.pos.distanceTo(P.pos);
      c.fillText((d / 1852).toFixed(1) + ' NM  ' + P.lock.name, cx, cy + S * 0.5 + 20);
    }
    if (G.World.wind.length() > 10) { c.font = '12px Consolas'; c.fillText('WIND ' + Math.round(G.World.wind.length() * G.KTS) + 'KT', cx, cy + S * 0.5 + 38); }
  },

  // ---------------- simple HUD for outside views ----------------
  drawSimpleHUD(c, P, W, H, col) {
    c.textAlign = 'left'; c.font = 'bold 18px Consolas';
    const x = 20, y = H - 150;
    c.fillText('SPD ' + this.fmtSpd(P.speed) + ' ' + this.spdUnit(), x, y);
    c.fillText('ALT ' + this.fmtAlt(P.pos.y) + ' ' + this.altUnit(), x, y + 22);
    c.fillText('THR ' + (P.throttle > 0.86 ? 'AFTERBURNER' : Math.round(P.throttle * 100) + '%'), x, y + 44);
    c.fillText('G ' + P.gSmooth.toFixed(1) + '   M ' + P.mach.toFixed(2), x, y + 66);
    const w = G.WEAPONS[P.selected];
    const wt2 = P.weaponWait();
    c.fillText(w.short + ' ' + (P.selected === 'gun' ? P.gunAmmo : P.stores[P.selected]) + (wt2 > 0 ? ' (wait ' + wt2.toFixed(1) + ')' : ' READY') + '   FLR ' + P.flaresLeft, x, y + 88);
    c.fillText('FUEL ' + (G.config.unlimitedFuel ? '∞' : Math.round(P.fuel / P.maxFuel * 100) + '%') + '   HP ' + Math.max(0, Math.round(P.hp)) + '%', x, y + 110);
    if (P.gearPos > 0.01) c.fillText('GEAR DOWN', x + 260, y + 110);
  },

  // ---------------- target boxes ----------------
  drawTargets(c, P, camPos, W, H, col) {
    const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(G.camera.getWorldQuaternion(new THREE.Quaternion()));
    c.font = 'bold 12px Consolas'; c.textAlign = 'center';
    for (const u of G.units) {
      if (!u.alive) continue;
      const d = u.pos.distanceTo(P.pos);
      const isLock = u === P.lock;
      const maxD = u.kind === 'air' ? 30000 : 15000;
      if (d > maxD && !isLock) continue;
      if (u.team === 'red' && !isLock && !P.canSee(u)) continue;     // stealthy or too far: you can't see it yet
      const to = u.pos.clone().sub(camPos);
      if (to.dot(camFwd) < 0) {
        if (isLock) this.edgeArrow(c, u.pos, camPos, W, H, col, 'LOCK');
        continue;
      }
      const s = this.proj(u.pos);
      if (s.behind) continue;
      const enemy = u.team === 'red';
      c.strokeStyle = enemy ? (isLock ? col : '#ff5050') : '#4fa8ff';
      c.fillStyle = c.strokeStyle;
      const r = u.kind === 'air' ? 14 : 11;
      if (isLock) {
        c.lineWidth = 2.5;
        c.beginPath(); c.moveTo(s.x, s.y - 20); c.lineTo(s.x + 20, s.y); c.lineTo(s.x, s.y + 20); c.lineTo(s.x - 20, s.y); c.closePath(); c.stroke();
        c.strokeRect(s.x - 13, s.y - 13, 26, 26);
        c.fillText(u.name.toUpperCase(), s.x, s.y - 30);
        c.fillText((d / 1000).toFixed(1) + ' KM', s.x, s.y + 32);
        c.lineWidth = 2;
      } else if (enemy) {
        if (u.kind === 'air') c.strokeRect(s.x - r, s.y - r, r * 2, r * 2);
        else { c.beginPath(); c.moveTo(s.x, s.y - r); c.lineTo(s.x + r, s.y + r); c.lineTo(s.x - r, s.y + r); c.closePath(); c.stroke(); }
        if (d < 12000) c.fillText((d / 1000).toFixed(1), s.x, s.y + r + 10);
      } else {
        c.beginPath(); c.arc(s.x, s.y, 10, 0, 6.3); c.stroke();
        if (d < 8000) c.fillText(u.callsign || u.name, s.x, s.y - 18);
      }
    }
    c.strokeStyle = col; c.fillStyle = col;
    // waypoint diamond
    const wp = G.Game.currentWaypoint();
    if (wp) {
      const to = wp.pos.clone().sub(camPos);
      if (to.dot(camFwd) > 0) {
        const s = this.proj(wp.pos);
        c.strokeStyle = '#36e8ff'; c.fillStyle = '#36e8ff';
        c.beginPath(); c.moveTo(s.x, s.y - 10); c.lineTo(s.x + 10, s.y); c.lineTo(s.x, s.y + 10); c.lineTo(s.x - 10, s.y); c.closePath(); c.stroke();
        c.fillText(wp.name + ' ' + (wp.pos.distanceTo(P.pos) / 1000).toFixed(1) + 'KM', s.x, s.y + 22);
      } else this.edgeArrow(c, wp.pos, camPos, W, H, '#36e8ff', wp.name);
    }
    // rings (race / recon)
    // incoming missiles
    for (const m of P.incoming) {
      const to = m.pos.clone().sub(camPos);
      if (to.dot(camFwd) > 0) {
        const s = this.proj(m.pos);
        c.strokeStyle = '#ff3030'; c.lineWidth = 2;
        c.beginPath(); c.arc(s.x, s.y, 16, 0, 6.3); c.stroke();
        c.fillStyle = '#ff3030'; c.fillText('MSL', s.x, s.y - 24);
      } else this.edgeArrow(c, m.pos, camPos, W, H, '#ff3030', 'MSL');
    }
  },

  edgeArrow(c, worldPos, camPos, W, H, color, text) {
    const camQ = G.camera.getWorldQuaternion(new THREE.Quaternion()).invert();
    const l = worldPos.clone().sub(camPos).applyQuaternion(camQ);
    const a = Math.atan2(-l.y, l.x);
    const r = Math.min(W, H) * 0.42;
    const x = W / 2 + Math.cos(a) * r, y = H / 2 + Math.sin(a) * r;
    c.save(); c.translate(x, y); c.rotate(a);
    c.fillStyle = color;
    c.beginPath(); c.moveTo(16, 0); c.lineTo(-8, -10); c.lineTo(-8, 10); c.closePath(); c.fill();
    c.restore();
    c.fillStyle = color; c.font = 'bold 12px Consolas'; c.textAlign = 'center';
    c.fillText(text, x - Math.cos(a) * 24, y - Math.sin(a) * 24);
  },

  // ---------------- weapon cues ----------------
  drawWeaponCues(c, P, camPos, bore, S, col) {
    this.inRange = false;
    c.strokeStyle = col; c.fillStyle = col;
    const k = P.selected, w = G.WEAPONS[k];
    if (P.mode !== 'flying') return;
    if (k === 'gun') {
      // lead-computing gun pipper
      const T = P.lock && P.lock.kind === 'air' ? P.lock : null;
      const d = T ? G.clamp(T.pos.distanceTo(P.pos), 200, 2500) : 800;
      const t = d / 1050;
      const pt = P.pos.clone().addScaledVector(P.vel.clone().add(P.fwd.multiplyScalar(1050)), t);
      pt.y -= 4.9 * t * t;
      if (T) pt.addScaledVector(T.vel, -t);
      const s = this.proj(pt.clone().add(camPos.clone().sub(P.pos)));
      if (!s.behind) {
        c.beginPath(); c.arc(s.x, s.y, 22, 0, 6.3); c.stroke();
        c.beginPath(); c.arc(s.x, s.y, 2.5, 0, 6.3); c.fill();
        if (T) { c.beginPath(); c.arc(s.x, s.y, 27, -Math.PI / 2, -Math.PI / 2 + (1 - d / 2500) * Math.PI * 2); c.stroke(); }
        this.inRange = T && d < 1200;
      }
      return;
    }
    if (w.bomb) {
      // CCIP: where the bomb would hit if dropped now
      const imp = G.Weapons.predictImpact(P.pos, P.vel, w.glide);
      if (imp) {
        const s = this.proj(imp);
        if (!s.behind) {
          c.beginPath(); c.arc(s.x, s.y, 12, 0, 6.3); c.stroke(); c.beginPath(); c.arc(s.x, s.y, 2, 0, 6.3); c.fill();
          if (this.fpm) { c.setLineDash([4, 4]); c.beginPath(); c.moveTo(this.fpm.x, this.fpm.y); c.lineTo(s.x, s.y); c.stroke(); c.setLineDash([]); }
        }
        if (P.lock && P.lock.kind !== 'air') {
          const err = imp.distanceTo(P.lock.pos);
          const reach = (w.glide ? 3 : 1.5) * Math.max(500, P.pos.y - P.lock.pos.y) + P.speed * 4;
          this.inRange = err < reach;
        }
      }
      return;
    }
    // missiles
    const T = k === 'aim9' ? (P.irLock || P.lock) : P.lock;
    if (k === 'aim9' && P.irLock) {
      const s = this.proj(P.irLock.pos);
      if (!s.behind) { c.beginPath(); c.arc(s.x, s.y, 26, 0, 6.3); c.stroke(); }
    }
    if (T) {
      const d = T.pos.distanceTo(P.pos);
      this.inRange = d < w.range && d > w.minRange;
      // launch zone scale on the right of the HUD
      const x = bore.x + S * 0.42, y0 = bore.y - S * 0.25, h = S * 0.5;
      c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y0 + h); c.stroke();
      const yr = (r) => y0 + h - G.clamp(r / (w.range * 1.3), 0, 1) * h;
      c.beginPath(); c.moveTo(x, yr(w.range)); c.lineTo(x + 10, yr(w.range)); c.moveTo(x, yr(w.minRange || 0)); c.lineTo(x + 10, yr(w.minRange || 0)); c.stroke();
      c.beginPath(); c.moveTo(x - 4, yr(d)); c.lineTo(x - 14, yr(d) - 6); c.lineTo(x - 14, yr(d) + 6); c.closePath(); c.fill();
    }
  },


  drawWarnings(c, P, W, H) {
    const Wn = P.warnings;
    const blink = (performance.now() % 500) < 300;
    c.textAlign = 'center'; c.font = 'bold 34px Consolas';
    let y = H * 0.66;
    const big = (t, color) => { if (!blink) { y += 40; return; } c.fillStyle = color; c.fillText(t, W / 2, y); y += 40; };
    if (Wn.pullUp) big('PULL UP', '#ff3030');
    // ---- MISSILE WARNING that turns into FLARES NOW at the right moment ----
    // Flares work once a missile is within about 3 km. The warning switches to FLARES NOW
    // 1.5 seconds BEFORE the closest missile gets that close (and stays while it's inside).
    const FLARE_ZONE = 3000;
    let threat = null;
    for (const m of G.Weapons.list) {
      if (!m.alive || !m.isMissile || m.target !== P || m.lostLock) continue;
      const rel = P.pos.clone().sub(m.pos); const dist = rel.length();
      const closing = m.vel.clone().sub(P.vel).dot(rel.divideScalar(Math.max(dist, 1)));
      const tZone = (dist - FLARE_ZONE) / Math.max(closing, 100);      // seconds until flares start working
      if (!threat || tZone < threat.tZone) threat = { dist, tZone };
    }
    const flareNow = !!threat && (threat.dist <= FLARE_ZONE || threat.tZone <= 1.5);
    // same spot, size, color and blinking as the MISSILE warning - only the words change
    if (threat || Wn.missile) big(flareNow ? 'FLARES NOW' : 'MISSILE', '#ff3030');
    if (Wn.stall) big('STALL', '#ffb02e');
    if (Wn.fire) big('ENGINE FIRE', '#ff3030');
    if (this.inRange && P.selected !== 'gun') { c.fillStyle = G.config.hudRGB; c.font = 'bold 26px Consolas'; if (blink) c.fillText('SHOOT', W / 2, H * 0.6); }
    c.font = 'bold 18px Consolas';
    if (Wn.bingo) { c.fillStyle = '#ffb02e'; c.fillText('BINGO FUEL', W / 2, H * 0.9); }
    // are you hiding from a SAM that's in range?
    if (P.mode === 'flying') {
      const near = G.units.filter(u => u.alive && u.isSam && u.team === 'red' && u.pos.distanceTo(P.pos) < 24000);
      if (near.length && near.every(u => !u.canSeeP)) {
        c.fillStyle = '#3dff6e';
        c.fillText('HIDDEN FROM SAM RADAR - hugging the terrain', W / 2, H * 0.86);
      } else if (near.some(u => u.canSeeP)) {
        c.fillStyle = '#ff9040';
        const flo = Math.max(...near.filter(u => u.canSeeP).map(u => u.radarFloor || 100));
        c.fillText('SAM RADAR SEES YOU - get within ' + G.HUD.fmtAlt(flo) + ' ' + G.HUD.altUnit() + ' of the ground (or behind a hill) to hide', W / 2, H * 0.86);
      }
    }
    if (P.mode === 'cat') { c.fillStyle = '#fff'; c.fillText('ON THE CATAPULT: throttle up (R), then press SPACE to launch', W / 2, H * 0.8); }
    if (P.mode === 'ground' && P.speed < 1 && P.throttle < 0.1 && !P.tookOff) { c.fillStyle = '#fff'; c.fillText('Hold R to throttle up, then pull back (S / ↓) at 150 knots to take off', W / 2, H * 0.8); }
  },
};
