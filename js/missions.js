// =====================================================================
//  missions.js - every mission type: what spawns, the objectives,
//  and how you win or lose
// =====================================================================

G.Missions = {
  BRIEFS: {
    'Dogfight': 'Enemy fighters are coming. Take off, find them on radar, and shoot them all down. Use AMRAAMs from far away, Sidewinders up close, and the gun when you are right on their tail.',
    'Destroy the Bombers': 'Enemy bombers with fighter escorts are flying straight at your base! Shoot down EVERY bomber before they get there. If even one reaches the base, the mission fails.',
    'Protect the Bombers': 'Our bombers are going to hit an enemy target. Enemy fighters will try to shoot them down. Stay close and protect them! At least half the bombers must make it.',
    'Ground Strike': 'Destroy the enemy factory, fuel depot, bunkers and tanks. Watch out for flak guns and SAM missiles. Bombs work best: lock a target (T), fly over it, and release!',
    'SAM Hunt': 'Enemy SAM sites are shooting down our planes. Hunt them all down. HARM missiles (AGM-88) home in on their radars. Fly LOW (under 70 m) and their radar can\'t see you!',
    'Ship Attack': 'An enemy fleet is at sea. Sink every ship! Harpoon missiles (AGM-84) are made for this. Ships shoot SAMs and guns, so be careful.',
    'Base Defense': 'Waves of enemy fighters and bombers are attacking your base. Survive 3 waves and keep the base standing!',
    'Ace Showdown': 'The enemy\'s best pilot, the BLACK BARON, has challenged you to a duel. He is very good and has lots of flares. Shoot him down!',
    'Recon Run': 'Fly through all the checkpoints near the enemy area to take pictures. Stay LOW (under 600 m above the ground) or enemy radar will spot you and send fighters!',
    'Ring Race': 'Fly through all the rings as fast as you can! The clock starts at the first ring. Try to beat your best time.',
    'Survival': 'Endless waves of enemies. Each wave is bigger. How long can you last?',
    'Takeoff Training': 'Learn to take off. Throttle up (R), roll down the runway, pull back gently (S or ↓) at about 150 knots, raise the gear (G) and climb.',
    'Landing Training': 'Learn to land. Slow down, lower the gear (G) and flaps (K), line up with the runway and touch down gently. On a carrier, put the HOOK down (H)!',
    'Free Flight': 'No enemies, no rules. Just fly and explore! Try loops, rolls, flying through canyons, and going supersonic.',
    'Tutorial 1: Flying Basics': 'Flight school, lesson 1. You start in the air. Learn to climb, dive, roll, turn, use the throttle and afterburner, go supersonic, change cameras, use the cockpit screens and autopilot, and fly through rings.\n\nFollow the green instruction box at the top of the screen. You can\'t get hurt, and if you crash you get put back in the sky.',
    'Tutorial 2: Weapons & Combat': 'Flight school, lesson 2. Learn Master Arm, radar lock, AMRAAMs, Sidewinders, the gun, bombs, how to beat a missile with flares, how to command your wingman, and finish with a real (easy) dogfight.\n\nYou can\'t get hurt in this lesson.',
    'Tutorial 3: Takeoff, Navigation & Landing': 'Flight school, lesson 3. Start on the runway: use checklists, set flaps, take off, raise the gear, navigate to waypoints with the map and compass, check fuel, fly home and LAND.\n\nYou can\'t get hurt in this lesson.',
    'Tutorial 4: Emergencies & Damage': 'Flight school, lesson 4. Learn what to do when things go wrong: put out an engine fire, fly on one engine and restart it, deal with damaged controls and a fuel leak, clear a jammed gun, recover from a stall, feel a G-force blackout, and eject when the jet is lost.\n\nYou can\'t get hurt in this lesson.',
  },
  TUTORIALS: ['Tutorial 1: Flying Basics', 'Tutorial 2: Weapons & Combat', 'Tutorial 3: Takeoff, Navigation & Landing', 'Tutorial 4: Emergencies & Damage'],

  setup(cfg) {
    const m = { name: cfg.mission, objectives: [], waypoints: [], spawnedAir: false, done: false, kills: 0, t: 0 };
    G.mission = m;
    const home = G.base.pos.clone();
    m.home = home;
    // target area: a land spot about 22 km away toward the middle of the map
    const toC = new THREE.Vector3(-home.x, 0, -home.z).normalize();
    let T = home.clone().addScaledVector(toC, 21000).add(new THREE.Vector3(G.rand(-4000, 4000), 0, G.rand(-3000, 3000)));
    if (T.length() > 19000) T.setLength(19000);
    T = this.findLand(T, 6000);
    T.y = G.groundHeight(T.x, T.z);
    m.T = T;
    const fn = this['m_' + cfg.mission.replace(/[^a-zA-Z]/g, '')];
    if (fn) fn.call(this, m, cfg);
    return m;
  },

  findLand(near, radius) {
    for (let i = 0; i < 80; i++) {
      const p = near.clone().add(new THREE.Vector3(G.rand(-1, 1) * radius * (i / 80), 0, G.rand(-1, 1) * radius * (i / 80)));
      const h = G.Terrain.height(p.x, p.z);
      if (h < 10 || h > 1300) continue;
      const sl = Math.abs(G.Terrain.height(p.x + 150, p.z) - h) + Math.abs(G.Terrain.height(p.x, p.z + 150) - h);
      if (sl < 60) return p;
    }
    return near;
  },

  fighterType(cfg) {
    if (cfg.enemyType === 'Mixed') return G.pick(['MiG-21 Fishbed', 'MiG-29 Fulcrum', 'Su-27 Flanker', 'Su-57 Felon', 'J-20 Dragon']);
    return cfg.enemyType;
  },

  spawnFighters(cfg, n, center, headingTo, opts = {}) {
    const list = [];
    for (let i = 0; i < n; i++) {
      const p = center.clone().add(new THREE.Vector3(G.rand(-2500, 2500), 0, G.rand(-2500, 2500)));
      p.y = Math.max(G.groundHeight(p.x, p.z) + 1200, G.rand(2500, 5500));
      const hdg = G.headingOf(headingTo.clone().sub(p));
      list.push(new G.AIPlane(Object.assign({ type: this.fighterType(cfg), team: 'red', skill: cfg.enemySkillN, pos: p, heading: hdg }, opts)));
    }
    return list;
  },

  // A tight bomber "combat box": vees of 3, elements stacked up/down and stepped back.
  // offsets: x = right, y = up, z = behind the leader (metres)
  boxSlots(n) {
    const vee = [[0, 0, 0], [-85, -15, 60], [85, 15, 60]];
    const elem = [[0, 0, 0], [-200, 35, 150], [200, -35, 150], [0, -60, 300], [-400, 70, 300], [400, -70, 300], [-200, -25, 450], [200, 25, 450]];
    const out = [];
    for (let e = 0; out.length < n; e++) {
      const E = elem[e % elem.length], back = Math.floor(e / elem.length) * 600;
      for (const v of vee) if (out.length < n) out.push(new THREE.Vector3(E[0] + v[0], E[1] + v[1], E[2] + v[2] + back));
    }
    return out;
  },
  // spawn n bombers in a box around leadPos flying toward heading; opts(i) gives extra AIPlane options
  spawnBomberBox(n, leadPos, heading, opts) {
    const slots = this.boxSlots(n), group = [];
    const fwd = new THREE.Vector3(Math.sin(heading * G.DEG), 0, -Math.cos(heading * G.DEG)), right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    slots.forEach((s, i) => {
      const p = leadPos.clone().addScaledVector(right, s.x).addScaledVector(fwd, -s.z);
      p.y += s.y;
      group.push(new G.AIPlane(Object.assign({ role: 'bomber', pos: p, heading, group, gslot: s }, opts(i))));
    });
    return group;
  },

  spawnWingmen(cfg) {
    const P = G.player;
    const slots = [{ x: 45, y: 0, z: 35 }, { x: -45, y: 0, z: 35 }, { x: 90, y: 0, z: 70 }];
    for (let i = 0; i < cfg.wingmen; i++) {
      const s = slots[i];
      const p = new THREE.Vector3(s.x, s.y + 60, s.z + 900).applyQuaternion(P.quat).add(P.pos);
      // never start inside a hill: be well above the highest ground around the spawn point
      let gMax = 0;
      for (const [ox, oz] of [[0, 0], [400, 0], [-400, 0], [0, 400], [0, -400]]) gMax = Math.max(gMax, G.groundHeight(p.x + ox, p.z + oz));
      p.y = Math.max(p.y, gMax + 300);
      const w = new G.AIPlane({ type: 'F-22 Raptor', team: 'blue', role: 'wingman', skill: cfg.wingSkillN, pos: p, heading: P.heading, speed: P.speed + 30, slot: s, callsign: 'Raptor ' + (i + 2), ammoMult: 1 });
      if (G.mission && G.mission.tutorial) w.wingMode = 'form';     // in lessons he waits for your orders
    }
    if (cfg.wingmen) setTimeout(() => G.radio('RAPTOR 2', cfg.wingmen > 1 ? 'Raptor flight joining up on you, lead!' : 'Raptor 2 joining up on your wing!'), 500);
  },

  ground(type, pos, opts = {}) { return new G.GroundUnit(Object.assign({ type, pos, skill: G.config.enemySkillN }, opts)); },

  sams(cfg, center, radius) {
    for (let i = 0; i < cfg.samCount; i++) {
      const a = Math.random() * 6.28, r = G.rand(radius * 0.3, radius);
      const p = this.findLand(center.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)), 1500);
      this.ground('sam', p);
    }
  },

  allDead(filter) { return G.units.filter(filter).every(u => !u.alive); },
  countAlive(filter) { return G.units.filter(u => u.alive && filter(u)).length; },
  airborne() { return G.player && G.player.mode === 'flying'; },

  // called once the player is in the air (after takeoff)
  common(m, cfg) {
    // wingmen join once you're safely up (not the instant your wheels leave the ground)
    const P0 = G.player, agl0 = P0 ? P0.pos.y - G.groundHeight(P0.pos.x, P0.pos.z) : 0;
    if (this.airborne() && m.airT === undefined) m.airT = G.Game.missionTime;
    if (!m.wingmenSpawned && this.airborne() && G.Game.missionTime > 1 && (agl0 > 250 || G.Game.missionTime - m.airT > 20)) {
      m.wingmenSpawned = true;
      if (!['Takeoff Training', 'Landing Training', 'Ring Race'].includes(cfg.mission)) this.spawnWingmen(cfg);
    }
  },

  // =================== MISSIONS ===================
  m_Dogfight(m, cfg) {
    const n = cfg.enemyCount;
    m.objectives.push({ text: `Shoot down all ${n} enemy fighters` });
    m.waypoints.push({ name: 'BULLSEYE', pos: m.T.clone().setY(4000) });
    m.status = () => `ENEMIES ${this.countAlive(u => u.team === 'red' && u.kind === 'air')}`;
    m.update = (dt) => {
      this.common(m, cfg);
      if (!m.spawnedAir && this.airborne()) {
        m.spawnedAir = true;
        const c = G.player.pos.clone().addScaledVector(G.player.fwd.setY(0).normalize(), 22000);
        this.spawnFighters(cfg, n, c, G.player.pos);
        G.radio('AWACS', `Raptor 1, ${n} bandit${n > 1 ? 's' : ''}, bearing ${Math.round(G.headingOf(c.clone().sub(G.player.pos)))}, 22 kilometers. Weapons free!`);
      }
      if (m.spawnedAir && this.allDead(u => u.team === 'red' && u.kind === 'air')) { m.objectives[0].done = true; G.Game.win('All bandits destroyed!'); }
    };
  },

  m_DestroytheBombers(m, cfg) {
    const nb = cfg.bombers, ne = cfg.enemyCount;
    m.objectives.push({ text: `Shoot down all ${nb} bombers` }, { text: `Destroy the ${ne} escort fighters (bonus)` });
    const dir = m.T.clone().sub(m.home).setY(0).normalize();
    const start = m.home.clone().addScaledVector(dir, 42000);
    const bombers = this.spawnBomberBox(nb, start.clone().setY(4500), G.headingOf(dir.clone().negate()), () => ({ bomberKind: cfg.bomberType, team: 'red', route: [m.home.clone().setY(4500)],
      onArrive: (b) => { if (b.arrived) return; b.arrived = true; b.dropBombs(8); setTimeout(() => G.Game.fail('A bomber hit your base!'), 2500); } }));
    m.bombers = bombers;
    this.spawnFighters(cfg, ne, start, m.home, { route: [m.home.clone().setY(5000)] });
    m.waypoints.push({ name: 'BOMBERS', pos: start.clone().setY(4500) });
    m.status = () => `BOMBERS ${bombers.filter(b => b.alive).length}`;
    G.radio('AWACS', `Raptor 1, ${nb} enemy bombers inbound to your base! Intercept them!`, 5);
    m.update = (dt) => {
      this.common(m, cfg);
      const alive = bombers.filter(b => b.alive);
      if (alive.length) m.waypoints[0].pos.copy(alive[0].pos);
      if (!alive.length) { m.objectives[0].done = true; m.objectives[1].done = this.allDead(u => u.team === 'red' && u.kind === 'air'); G.Game.win('Every bomber destroyed. The base is safe!'); }
    };
  },

  m_ProtecttheBombers(m, cfg) {
    const nb = cfg.bombers;
    const need = Math.ceil(nb / 2);
    m.objectives.push({ text: `Escort the bombers to the target` }, { text: `Keep at least ${need} of ${nb} bombers alive` });
    m.redHuntBombers = true;
    for (let i = 0; i < 3; i++) this.ground(G.pick(['factory', 'fuel', 'bunker']), m.T.clone().add(new THREE.Vector3(i * 120 - 120, 0, G.rand(-80, 80))));
    m.waypoints.push({ name: 'TARGET', pos: m.T.clone().setY(3500) });
    m.status = () => `BOMBERS ${m.bombers ? m.bombers.filter(b => b.alive).length : nb}/${nb}`;
    m.update = (dt) => {
      this.common(m, cfg);
      if (!m.bombers && this.airborne() && G.Game.missionTime > 2) {
        const P = G.player;
        const back = P.fwd.setY(0).normalize();
        const lp = P.pos.clone().addScaledVector(back, -1500);
        lp.y = Math.max(3500, G.groundHeight(lp.x, lp.z) + 1500);
        m.bombers = this.spawnBomberBox(nb, lp, G.headingOf(m.T.clone().sub(lp)), (i) => ({ bomberKind: cfg.bomberType, team: 'blue', callsign: 'Hammer ' + (i + 1),
          route: [m.T.clone().setY(3500), m.home.clone().setY(3500)],
          onArrive: (b, idx) => { if (idx === 0 && !b.bombed) { b.bombed = true; b.dropBombs(6); setTimeout(() => { for (const u of G.units) if (u.team === 'red' && u.kind === 'ground' && u.alive && u.pos.distanceTo(m.T) < 600) u.damageBy(999, b); }, 6000); } } }));
        G.radio('HAMMER 1', 'Hammer flight is with you, Raptor. Keep those fighters off us!');
        m.waveT = 25;
      }
      if (!m.bombers) return;
      m.waveT -= dt;
      if (m.waveT <= 0 && (m.waves || 0) < 2) {
        m.waves = (m.waves || 0) + 1; m.waveT = 70;
        const lead = m.bombers.find(b => b.alive) || G.player;
        const c = lead.pos.clone().addScaledVector(lead.vel.clone().setY(0).normalize(), 18000);
        this.spawnFighters(cfg, Math.max(1, Math.ceil(cfg.enemyCount / 2)), c, lead.pos);
        G.radio('AWACS', 'Bandits closing on the bombers! Engage!');
      }
      const alive = m.bombers.filter(b => b.alive);
      m.waypoints[0].pos.copy(alive.length ? alive[0].pos : m.T);
      if (alive.length < need) { m.objectives[1].failed = true; G.Game.fail('Too many bombers were shot down.'); return; }
      if (m.bombers.some(b => b.bombed) && G.Game.missionTime > (m.bombT || (m.bombT = G.Game.missionTime + 12))) {
        m.objectives[0].done = true; m.objectives[1].done = true; G.Game.win('Target destroyed and the bombers are heading home!');
      }
    };
  },

  m_GroundStrike(m, cfg) {
    const T = m.T;
    const kinds = ['factory', 'fuel', 'bunker', 'bunker', 'radar', 'tank', 'tank', 'tank'];
    const targets = kinds.map((k, i) => this.ground(k, this.findLand(T.clone().add(new THREE.Vector3(Math.cos(i) * (150 + i * 60), 0, Math.sin(i) * (150 + i * 60))), 300), { strike: true }));
    targets.forEach(t => (t.strike = true));
    for (let i = 0; i < 3; i++) this.ground('aaa', this.findLand(T.clone().add(new THREE.Vector3(G.rand(-900, 900), 0, G.rand(-900, 900))), 400));
    this.sams(cfg, T, 7000);
    m.objectives.push({ text: `Destroy all ${targets.length} ground targets` }, { text: 'Destroy SAM sites & flak (bonus)' });
    m.waypoints.push({ name: 'TARGET', pos: T.clone().setY(T.y + 1500) });
    m.status = () => `TARGETS ${targets.filter(t => t.alive).length}`;
    m.update = (dt) => {
      this.common(m, cfg);
      if (!m.spawnedAir && this.airborne() && G.Game.missionTime > 30) {
        m.spawnedAir = true;
        this.spawnFighters(cfg, Math.ceil(cfg.enemyCount / 2), T.clone(), G.player.pos, { route: [T.clone().setY(4000), T.clone().add(new THREE.Vector3(5000, 4000, 0))] });
      }
      if (targets.every(t => !t.alive)) { m.objectives[0].done = true; m.objectives[1].done = this.allDead(u => u.team === 'red' && u.kind === 'ground'); G.Game.win('All targets destroyed!'); }
    };
  },

  m_SAMHunt(m, cfg) {
    const T = m.T;
    const n = Math.max(3, cfg.samCount);
    const sams = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.28, r = G.rand(2000, 9000);
      sams.push(this.ground('sam', this.findLand(T.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)), 1500)));
    }
    this.ground('radar', T.clone());
    for (let i = 0; i < 2; i++) this.ground('aaa', this.findLand(T.clone().add(new THREE.Vector3(G.rand(-3000, 3000), 0, G.rand(-3000, 3000))), 500));
    m.objectives.push({ text: `Destroy all ${n} SAM sites` });
    m.waypoints.push({ name: 'SAM AREA', pos: T.clone().setY(T.y + 1500) });
    m.status = () => `SAMS ${sams.filter(s => s.alive).length}`;
    m.update = (dt) => {
      this.common(m, cfg);
      if (!m.spawnedAir && this.airborne() && G.Game.missionTime > 45) { m.spawnedAir = true; this.spawnFighters(cfg, Math.ceil(cfg.enemyCount / 2), T.clone(), G.player.pos); }
      if (sams.every(s => !s.alive)) { m.objectives[0].done = true; G.Game.win('The skies are safe. All SAMs destroyed!'); }
    };
  },

  m_ShipAttack(m, cfg) {
    const a = Math.atan2(-m.home.z, -m.home.x) + G.rand(-0.6, 0.6);
    let c = new THREE.Vector3(Math.cos(a) * 26500, 0, Math.sin(a) * 26500);
    for (let i = 0; i < 30 && G.Terrain.height(c.x, c.z) > -20; i++) c.multiplyScalar(1.03);
    const n = Math.min(6, 2 + Math.floor(cfg.enemyCount / 3));
    const ships = [];
    for (let i = 0; i < n; i++) ships.push(this.ground('ship', c.clone().add(new THREE.Vector3((i % 3) * 600 - 600, 0, Math.floor(i / 3) * 700)), { rot: a + Math.PI / 2, big: i === 0 }));
    m.objectives.push({ text: `Sink all ${n} enemy ships` });
    m.waypoints.push({ name: 'FLEET', pos: c.clone().setY(1500) });
    m.status = () => `SHIPS ${ships.filter(s => s.alive).length}`;
    m.update = (dt) => {
      this.common(m, cfg);
      const s0 = ships.find(s => s.alive); if (s0) m.waypoints[0].pos.copy(s0.pos).setY(1500);
      if (!m.spawnedAir && this.airborne() && G.Game.missionTime > 40) { m.spawnedAir = true; this.spawnFighters(cfg, Math.ceil(cfg.enemyCount / 2), c.clone(), G.player.pos); }
      if (ships.every(s => !s.alive)) { m.objectives[0].done = true; G.Game.win('The enemy fleet is sunk!'); }
    };
  },

  m_BaseDefense(m, cfg) {
    m.baseHP = 100; m.wave = 0; m.waveT = 20;
    m.objectives.push({ text: 'Survive 3 attack waves' }, { text: 'Keep the base above 0% health' });
    m.waypoints.push({ name: 'HOME', pos: m.home.clone().setY(m.home.y + 1500) });
    m.status = () => `WAVE ${m.wave}/3   BASE ${m.baseHP}%`;
    m.update = (dt) => {
      this.common(m, cfg);
      const reds = this.countAlive(u => u.team === 'red' && u.kind === 'air');
      m.waveT -= dt;
      if ((reds === 0 && m.wave > 0 && m.waveT > 8) || (m.wave === 0 && this.airborne() && m.waveT < 0)) m.waveT = Math.min(m.waveT, 8);
      if (m.waveT <= 0 && m.wave < 3 && (reds === 0 || m.wave === 0)) {
        m.wave++; m.waveT = 999;
        const a = Math.random() * 6.28;
        const start = m.home.clone().add(new THREE.Vector3(Math.cos(a) * 30000, 0, Math.sin(a) * 30000));
        this.spawnFighters(cfg, cfg.enemyCount, start, m.home, { route: [m.home.clone().setY(4000)] });
        const nb = Math.max(1, Math.floor(cfg.bombers / 2));
        const bp = start.clone().setY(start.y + 4500);
        this.spawnBomberBox(nb, bp, G.headingOf(m.home.clone().sub(bp)), () => ({ bomberKind: cfg.bomberType, team: 'red', route: [m.home.clone().setY(4500)],
          onArrive: (b) => { if (b.arrived) return; b.arrived = true; b.dropBombs(6); m.baseHP -= 35; G.feed('BASE HIT! ' + Math.max(0, m.baseHP) + '% left', '#ff4040'); if (m.baseHP <= 0) setTimeout(() => G.Game.fail('Your base was destroyed.'), 2000); } }));
        G.bigMessage('WAVE ' + m.wave, 3);
        G.radio('TOWER', `Wave ${m.wave} incoming from bearing ${Math.round(G.headingOf(start.clone().sub(m.home)))}!`);
      }
      if (m.wave === 3 && reds === 0) { m.objectives[0].done = true; m.objectives[1].done = true; G.Game.win('All 3 waves defeated. The base is saved!'); }
    };
  },

  m_AceShowdown(m, cfg) {
    m.objectives.push({ text: 'Shoot down the Black Baron' });
    m.status = () => (m.boss ? `BARON ${Math.max(0, Math.round(m.boss.hp / m.boss.maxHp * 100))}%` : '');
    m.update = (dt) => {
      this.common(m, cfg);
      if (!m.boss && this.airborne() && G.Game.missionTime > 3) {
        const P = G.player;
        const c = P.pos.clone().addScaledVector(P.fwd.setY(0).normalize(), 18000);
        c.y = Math.max(P.pos.y + 500, 3000);
        const type = cfg.enemyType === 'Mixed' || cfg.enemyType === 'Attack Drones' ? 'Su-57 Felon' : cfg.enemyType;
        m.boss = new G.AIPlane({ type, team: 'red', skill: 1, pos: c, heading: G.headingOf(P.pos.clone().sub(c)), boss: true, callsign: 'Black Baron' });
        this.spawnFighters(cfg, cfg.enemyCount - 1, c, P.pos);
        G.radio('BLACK BARON', 'So, you are the famous Raptor pilot. Let us see what you can do!', 5);
        m.waypoints.push({ name: 'BARON', pos: c.clone() });
      }
      if (m.boss) { m.waypoints[0] && m.waypoints[0].pos.copy(m.boss.pos); if (!m.boss.alive) { m.objectives[0].done = true; G.Game.win('You defeated the Black Baron! You are the top ace!'); } }
    };
  },

  m_ReconRun(m, cfg) {
    const pts = [];
    const dir = m.T.clone().sub(m.home).setY(0).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    let p = m.T.clone().addScaledVector(dir, -8000);
    for (let i = 0; i < 6; i++) {
      p = p.clone().addScaledVector(dir, 2800).addScaledVector(side, (i % 2 ? 1 : -1) * G.rand(800, 2000));
      p.y = G.groundHeight(p.x, p.z) + 180;
      pts.push(p);
    }
    m.rings = pts.map((q, i) => { const r = G.Models.ring(0x36e8ff, 80); r.position.copy(q); r.lookAt(i < pts.length - 1 ? pts[i + 1] : q.clone().add(dir)); G.scene.add(r); return r; });
    m.ringI = 0;
    pts.forEach((q, i) => m.waypoints.push({ name: 'CP' + (i + 1), pos: q }));
    this.sams(cfg, m.T, 6000);
    m.objectives.push({ text: 'Fly through all 6 checkpoints' }, { text: 'Stay under 600 m above the ground (don\'t get spotted)' });
    m.status = () => `CHECKPOINT ${m.ringI}/6`;
    m.spotT = 0;
    m.update = (dt) => {
      this.common(m, cfg);
      const P = G.player;
      const ring = pts[m.ringI];
      if (ring && P.pos.distanceTo(ring) < 120) {
        m.rings[m.ringI].material.color.setHex(0x3dff6e);
        m.ringI++; G.Game.wpIndex = m.ringI;
        G.Audio.tone(900, 0.2, 0.1, 'sine'); G.feed('Checkpoint ' + m.ringI + ' photographed!', '#3dff6e');
      }
      if (P.pos.distanceTo(m.T) < 14000 && P.agl > 600) m.spotT += dt; else m.spotT = Math.max(0, m.spotT - dt);
      if (m.spotT > 5 && !m.spotted) {
        m.spotted = true; m.objectives[1].failed = true;
        G.bigMessage('SPOTTED!', 3, '#ff4040');
        G.radio('AWACS', 'They spotted you! Enemy fighters scrambling!');
        this.spawnFighters(cfg, cfg.enemyCount, m.T.clone().addScaledVector(dir, 12000), P.pos);
      }
      if (m.ringI >= pts.length) { m.objectives[0].done = true; if (!m.spotted) m.objectives[1].done = true; G.Game.win(m.spotted ? 'Pictures taken (but they saw you!)' : 'Perfect recon run. They never saw you!'); }
    };
  },

  m_RingRace(m, cfg) {
    const pts = [];
    let pos = m.home.clone(), hdg = 0;
    pos.z -= 4000;
    for (let i = 0; i < 15; i++) {
      // pick the next direction that goes through the LOWEST ground (valleys!)
      let best = null, bestH = 1e9, bestHdg = hdg;
      for (let k = -3; k <= 3; k++) {
        const h2 = hdg + k * 15;
        const q = pos.clone().add(new THREE.Vector3(Math.sin(h2 * G.DEG) * 2600, 0, -Math.cos(h2 * G.DEG) * 2600));
        if (q.length() > 23000) continue;
        const gh = G.groundHeight(q.x, q.z) + Math.abs(k) * 15;
        if (gh < bestH) { bestH = gh; best = q; bestHdg = h2; }
      }
      if (!best) { hdg += 90; i--; continue; }
      hdg = bestHdg;
      let maxH = 0;
      for (let s = 0; s <= 1; s += 0.1) { const q = pos.clone().lerp(best, s); maxH = Math.max(maxH, G.groundHeight(q.x, q.z)); }
      best.y = Math.max(G.groundHeight(best.x, best.z) + 120, maxH + 60);
      pts.push(best); pos = best;
    }
    m.rings = pts.map((q, i) => { const r = G.Models.ring(i === 0 ? 0xffd040 : 0x40ff80, 70); r.position.copy(q); r.lookAt(i < pts.length - 1 ? pts[i + 1] : q.clone().add(new THREE.Vector3(0, 0, -1))); G.scene.add(r); return r; });
    m.ringI = 0; m.raceT = 0;
    pts.forEach((q, i) => m.waypoints.push({ name: 'RING ' + (i + 1), pos: q }));
    const best = Number(G.store.get('raptorRace_' + cfg.map + cfg.seedNum)) || 0;
    m.objectives.push({ text: 'Fly through all 15 rings' + (best ? ` (best ${G.fmtTime(best)})` : '') });
    m.status = () => `RING ${m.ringI}/15   RACE ${m.ringI ? G.fmtTime(m.raceT) : '--:--'}`;
    m.update = (dt) => {
      const P = G.player;
      if (m.ringI > 0) m.raceT += dt;
      const ring = pts[m.ringI];
      if (ring && P.pos.distanceTo(ring) < 85) {
        m.rings[m.ringI].visible = false;
        m.ringI++; G.Game.wpIndex = m.ringI;
        G.Audio.tone(700 + m.ringI * 40, 0.2, 0.1, 'sine');
      }
      if (m.ringI >= pts.length) {
        m.objectives[0].done = true;
        const key = 'raptorRace_' + cfg.map + cfg.seedNum;
        const old = Number(G.store.get(key)) || 0;
        const rec = !old || m.raceT < old;
        if (rec) G.store.set(key, m.raceT.toFixed(2));
        G.Game.win(`Race time: ${G.fmtTime(m.raceT)}${rec ? '  NEW RECORD!' : '  (best ' + G.fmtTime(old) + ')'}`);
      }
    };
  },

  m_Survival(m, cfg) {
    m.wave = 0; m.waveT = 10;
    m.objectives.push({ text: 'Survive as many waves as you can' });
    m.status = () => `WAVE ${m.wave}`;
    m.update = (dt) => {
      this.common(m, cfg);
      if (!this.airborne() && m.wave === 0) return;
      const reds = this.countAlive(u => u.team === 'red' && u.kind === 'air');
      if (reds === 0) m.waveT -= dt;
      if (m.waveT <= 0) {
        m.wave++; m.waveT = 8;
        const P = G.player;
        const a = Math.random() * 6.28;
        const c = P.pos.clone().add(new THREE.Vector3(Math.cos(a) * 16000, 0, Math.sin(a) * 16000));
        const save = cfg.enemySkillN;
        cfg.enemySkillN = Math.min(1, save + m.wave * 0.05);
        this.spawnFighters(cfg, Math.min(12, m.wave + 1), c, P.pos);
        cfg.enemySkillN = save;
        G.bigMessage('WAVE ' + m.wave, 2.5);
        if (m.wave > 1) { P.hp = Math.min(100, P.hp + 20); for (const k in cfg.stores) P.stores[k] = Math.max(P.stores[k], Math.min(cfg.stores[k], P.stores[k] + 2)); G.feed('Repaired +20% and rearmed!', '#3dff6e'); }
      }
    };
    m.survival = true;
  },

  m_TakeoffTraining(m, cfg) {
    const ringPos = G.base.pos.clone().add(new THREE.Vector3(0, 1000, -9000));
    ringPos.y = Math.max(ringPos.y, G.groundHeight(ringPos.x, ringPos.z) + 400);
    m.objectives.push({ text: 'Throttle up to full power (hold R)' }, { text: 'Take off (pull back at ~150 knots)' }, { text: 'Raise the landing gear (G)' }, { text: 'Climb to 1,000 m / 3,300 ft' }, { text: 'Fly through the ring' });
    const ring = G.Models.ring(0xffd040, 90); ring.position.copy(ringPos); G.scene.add(ring);
    m.waypoints.push({ name: 'RING', pos: ringPos });
    m.update = (dt) => {
      const P = G.player, O = m.objectives;
      if (P.throttle > 0.95 || P.mode === 'flying') O[0].done = true;
      if (P.mode === 'flying' && P.agl > 20) O[1].done = true;
      if (O[1].done && P.gearPos < 0.05) O[2].done = true;
      if (P.pos.y - G.base.pos.y > 1000) O[3].done = true;
      if (P.pos.distanceTo(ringPos) < 110) { O[4].done = true; }
      if (O.every(o => o.done)) G.Game.win('Great takeoff, pilot! You\'re a natural.');
    };
  },

  m_LandingTraining(m, cfg) {
    const carrier = G.base.isCarrier;
    m.objectives.push({ text: 'Lower the landing gear (G)' }, { text: 'Lower the flaps (K)' });
    if (carrier) m.objectives.push({ text: 'Put the tail hook down (H)' });
    m.objectives.push({ text: carrier ? 'Land on the carrier and catch a wire' : 'Touch down on the runway' }, { text: 'Come to a complete stop' });
    m.waypoints.push({ name: carrier ? 'CARRIER' : 'RUNWAY', pos: G.base.approach.touch.clone() });
    m.update = (dt) => {
      const P = G.player, O = m.objectives;
      O[0].done = P.gearPos > 0.99;
      O[1].done = P.flaps > 0;
      if (carrier) O[2].done = P.hook;
      const land = O[O.length - 2], stop = O[O.length - 1];
      if ((P.mode === 'ground' || P.mode === 'trapped') && G.base.onRunway(P.pos.x, P.pos.z)) land.done = true;
      if (land.done && P.mode === 'ground' && P.speed < 1) { stop.done = true; G.Game.win(carrier ? 'Carrier landing complete! That\'s the hardest thing in aviation!' : 'Perfect landing. Welcome home!'); }
      if (land.done && !G.base.onRunway(P.pos.x, P.pos.z) && P.mode === 'ground') { G.Game.fail('You rolled off the runway!'); }
    };
  },

  m_FreeFlight(m, cfg) {
    m.objectives.push({ text: 'Fly anywhere you want! (ESC to quit)' });
    m.update = (dt) => { this.common(m, cfg); };
  },

  // =====================================================================
  //   TUTORIALS - step by step lessons. Each step has:
  //     goal  = short text (top-left of the screen)
  //     text  = the full instructions in the green box
  //     start = runs once when the step begins (optional)
  //     check = returns true when you've done it
  // =====================================================================
  tutorial(m, cfg, steps) {
    m.tutorial = true; m.stepI = 0; m.stepT = 0; m.steps = steps;
    m.objectives = steps.map(s => ({ text: s.goal }));
    m.status = () => `STEP ${Math.min(m.stepI + 1, steps.length)}/${steps.length}`;
    m.update = (dt) => {
      this.common(m, cfg);
      const s = steps[m.stepI];
      if (!s) return;
      if (!s.started) {
        s.started = true; m.stepT = 0;
        // clear your leftover missiles so each lesson is done with the right weapon
        for (const w of G.Weapons.list) if (w.owner === G.player && !w.isBomb) w.alive = false;
        if (s.start) s.start(m);
        G.Tutorial.show(m.stepI + 1, steps.length, typeof s.text === 'function' ? s.text(m) : s.text);
      }
      m.stepT += dt;
      if (s.coach) this.coach(m, s.coach, dt);
      if (m.stepT > (s.minTime || 0.5) && s.check(m, dt)) {
        m.objectives[m.stepI].done = true;
        G.Audio.hush();                      // step done: stop the old instructions right away
        if (s.end) s.end(m);
        m.stepI++;
        G.Audio.tone(880, 0.12, 0.1, 'sine'); setTimeout(() => G.Audio.tone(1320, 0.18, 0.1, 'sine'), 120);
        if (m.stepI >= steps.length) { G.Tutorial.hide(); G.Game.win(m.doneText); }
        else G.feed('Nice! Step ' + m.stepI + ' done', '#3dff6e');
      }
    };
    // crashed? no problem in training - you get put back in the sky
    m.respawn = () => {
      const P = G.player;
      G.World.explode(P.pos.clone(), 1.5);
      G.bigMessage('OOPS! TRY AGAIN', 2.5, '#ffb02e');
      const p = P.pos.clone();
      p.y = Math.max(p.y, G.groundHeight(p.x, p.z)) + 1500;
      P.alive = true; P.hp = 100; P.meshGone = false; P.mesh.visible = true;
      P.engOn = [true, true]; P.engFire = [false, false];
      for (const k in P.damage) P.damage[k] = 0;
      P.blackout = 0; P.gloc = 0;
      P.placeInAir(p, P.heading, 220);
    };
  },

  // ---------------------------------------------------------------------
  //  LANDING COACH: watches what you're doing and tells you the next thing
  //  to fix, about twice a second (turn, too high, too low, gear, flare...)
  // ---------------------------------------------------------------------
  coach(m, mode, dt) {
    m.coachT = (m.coachT || 0) - dt;
    if (m.coachT > 0) return;
    m.coachT = 0.4;
    const P = G.player, b = G.base, K = this.K;
    const kt = Math.round(P.speed * G.KTS);
    const fa = (v) => G.HUD.fmtAlt(v) + ' ' + G.HUD.altUnit();
    let key, msg, stats;
    if (mode === 'approach') {
      const w = m.waypoints[0];
      if (!w) return;
      const to = w.pos.clone().sub(P.pos);
      const d = Math.hypot(to.x, to.z);
      const turn = ((G.headingOf(to) - P.heading + 540) % 360) - 180;     // + = target is to the right
      if (Math.abs(turn) > 15) { key = turn > 0 ? 'R' : 'L'; msg = `Turn <b>${turn > 0 ? 'RIGHT' : 'LEFT'}</b> toward the APPROACH marker: bank with ${K(turn > 0 ? 'D' : 'A')} and pull ${K('S')}. Level the wings when the cyan diamond is straight ahead.`; }
      else if (P.pos.y - w.pos.y > 300) { key = 'down'; msg = `On course! Now come down to about ${fa(w.pos.y - b.h)} above the runway: nose down a little (${K('W')}) and take some throttle off (${K('F')}).`; }
      else if (w.pos.y - P.pos.y > 200) { key = 'up'; msg = `A bit low. Climb gently (${K('S')}) toward the APPROACH marker.`; }
      else if (kt > 280) { key = 'fast'; msg = `Good line! Slow down to about 250 knots: throttle back (${K('F')}).`; }
      else { key = 'ok'; msg = `<b>Good!</b> Keep flying straight at the APPROACH marker.`; }
      stats = `To marker ${(d / 1000).toFixed(1)} km · Speed ${kt} kt`;
    } else {
      const touch = b.approach.touch;
      const dz = P.pos.z - touch.z;            // + = still before the touchdown spot (runway is ahead, north)
      const dx = P.pos.x - touch.x;            // + = you're right of the runway centerline
      const alt = P.pos.y - b.h - G.GEAR_H;    // height above the runway
      const wantAlt = Math.max(0, dz) * Math.tan(3 * G.DEG);   // a gentle 3 degree slope down to the runway
      if (P.mode === 'ground' || P.mode === 'trapped') {
        if (P.speed > 1) { key = 'roll'; msg = `<b>TOUCHDOWN!</b> Throttle to idle (${K('F')}) and HOLD ${K('Z')} for the brakes. Steer straight with ${K('Q')} / ${K('E')}.`; }
        else { key = 'stop'; msg = '<b>Stopped. Great landing!</b>'; }
        stats = `Speed ${kt} kt`;
      } else if (dz < -250) {
        key = 'go'; msg = `You flew past the landing spot. <b>GO AROUND:</b> full throttle (${K('R')}), climb (${K('S')}), then turn around and come back in from the south.`;
        stats = `Height ${fa(alt)} · Speed ${kt} kt`;
      } else {
        const err = alt - wantAlt;
        const sink = -P.vel.y;
        const hdg = ((P.heading + 540) % 360) - 180;                         // 0 = pointing straight up the runway
        // which way to point to slide back onto the centerline (steers harder the further off you are)
        const wantHdg = G.clamp(-dx / Math.max(dz, 600) / G.DEG * 2.5, -30, 30);
        const turn = wantHdg - hdg;                                          // + = turn right
        const side = Math.abs(dx) > 40 ? ` You're ${fa(Math.abs(dx)).replace(' FT', ' feet').replace(' M', ' meters')} ${dx > 0 ? 'RIGHT' : 'LEFT'} of the runway.` : '';
        if (alt < 12 && dz < 1500) { key = 'flare'; msg = `<b>FLARE!</b> Raise the nose just a little (${K('S')}) and pull the throttle to idle (${K('F')}). Let it settle onto the runway.`; }
        else if (sink > 12 && alt < 300) { key = 'sink'; msg = `<b>Coming down too fast!</b> Pull back gently (${K('S')}) and add a little throttle (${K('R')}).`; }
        else if (!P.gear && dz < 9000) { key = 'gear'; msg = `Lower the landing <b>GEAR</b> now: press ${K('G')}.`; }
        else if (Math.abs(turn) > 6 && dz > 400) { key = turn > 0 ? 'R' : 'L'; msg = `Line up with the runway: turn a little <b>${turn > 0 ? 'RIGHT' : 'LEFT'}</b> (bank with ${K(turn > 0 ? 'D' : 'A')}, then level the wings).${side}`; }
        else if (err > 50) { key = 'high'; msg = `<b>Too HIGH.</b> Push the nose down a little (${K('W')}) and pull back some throttle (${K('F')}).`; }
        else if (err < -35) { key = 'low'; msg = `<b>Too LOW.</b> Raise the nose a little (${K('S')}) and add throttle (${K('R')}).`; }
        else if (kt > 190) { key = 'fast'; msg = `<b>Too FAST</b> (${kt} kt). Throttle back (${K('F')}) and open the speed brake (${K('B')}).`; }
        else if (P.flaps < 1) { key = 'flaps'; msg = `Set the <b>FLAPS</b> to FULL: press ${K('K')} until the switch says FULL.`; }
        else if (kt < 130) { key = 'slow'; msg = `<b>Too SLOW</b> (${kt} kt). Add throttle (${K('R')}) so you don't stall.`; }
        else { key = 'good'; msg = `<b>Looking good!</b> Keep the runway in the middle of the HUD and keep coming down slowly. Aim for about 150 knots.`; }
        stats = `To runway ${(Math.max(0, dz) / 1000).toFixed(1)} km · Height ${fa(alt)} (aim ${fa(wantAlt)}) · Speed ${kt} kt`;
      }
    }
    G.Tutorial.coach(msg, stats, key !== m.coachKey);
    m.coachKey = key;
  },

  // things the tutorial arrow can point at
  osb(mfdI, k) { return () => G.Cockpit.mfds[mfdI].osbMesh[k]; },
  pageVia(mfdI, page) {        // first point at MENU, then at the page's button
    return () => {
      const s = G.Cockpit.mfds[mfdI];
      if (s.page === page) return null;
      return s.page === 'MENU' ? s.osbMesh[G.MFD.MENU_POS[page]] : s.osbMesh[12];
    };
  },
  btn(name) { return () => { const b = G.Cockpit.named[name]; return b ? b.mesh : null; }; },

  // things that help the tutorial steps
  aheadPoint(dist, agl = 800) {
    const P = G.player;
    const f = P.fwd.setY(0).normalize();
    const p = P.pos.clone().addScaledVector(f, dist);
    p.y = Math.max(P.pos.y, G.groundHeight(p.x, p.z) + agl);
    return { p, f };
  },
  drone(dist, cruise = 180, type = 'Attack Drones') {
    const { p, f } = this.aheadPoint(dist);
    const d = new G.AIPlane({ type, team: 'red', skill: 0, pos: p, heading: G.headingOf(f), passive: true, harmless: true, cruise, route: [p.clone().addScaledVector(f, 80000)], callsign: 'Target Drone' });
    d.rcs = 5;    // training drones carry a radar reflector so they're easy to find
    return d;
  },
  restock(k, n) { const P = G.player; P.stores[k] = Math.max(P.stores[k] || 0, n); },
  removeUnit(u) { if (!u) return; u.alive = false; u.removed = true; u.mesh.visible = false; G.scene.remove(u.mesh); },
  hdgDiff(a, b) { return Math.abs(((a - b + 540) % 360) - 180); },
  K: (k) => `<b class="key">${k}</b>`,

  // -------------------- TUTORIAL 1: FLYING --------------------
  m_TutorialFlyingBasics(m, cfg) {
    const K = this.K, P = () => G.player, keys = () => G.Game.keys;
    m.doneText = 'You know how to fly the F-22! Next: Tutorial 2 - Weapons & Combat.';
    this.tutorial(m, cfg, [
      { goal: 'Look at the HUD', minTime: 7, check: () => true,
        text: `Welcome to flight school, pilot! You're flying an <b>F-22 Raptor</b>.<br>The green <b>HUD</b> in front of you shows your <b>speed</b> (left box) and <b>altitude</b> (right box). The little <b>W</b> is where your nose points.` },
      { goal: 'Pull up and climb 300 m', start: (m) => (m.alt0 = P().pos.y), check: (m) => P().pos.y > m.alt0 + 300,
        text: `Hold ${K('S')} (or ${K('↓')}) to pull the nose <b>UP</b>. Climb 300 meters (about 1,000 feet).` },
      { goal: 'Point the nose down', check: () => P().pitchDeg < -6,
        text: `Now hold ${K('W')} (or ${K('↑')}) to push the nose <b>DOWN</b> below the horizon.` },
      { goal: 'Fly level', start: (m) => (m.lvl = 0), check: (m, dt) => { m.lvl = Math.abs(P().pitchDeg) < 4 && Math.abs(P().rollDeg) < 15 ? m.lvl + dt : 0; return m.lvl > 1.5; },
        text: `Level off: get the nose back on the horizon (the long line on the HUD) and keep the wings flat.` },
      { goal: 'Roll all the way around to the right', start: (m) => (m.roll = 0), check: (m, dt) => { m.roll += (P().rollRate || 0) * dt; return m.roll > 5.8; },
        text: `<b>ROLL!</b> Hold ${K('D')} (or ${K('→')}) to roll right. Keep holding until you go all the way around!` },
      { goal: 'Roll all the way around to the left', start: (m) => (m.roll = 0), check: (m, dt) => { m.roll += (P().rollRate || 0) * dt; return m.roll < -5.8; },
        text: `Now do a full roll the other way with ${K('A')} (or ${K('←')}).` },
      { goal: 'Turn right to the target heading',
        start: (m) => {
          m.hdg = Math.round(((P().heading + 90) % 360) / 5) * 5 % 360;
          m.hdgTarget = m.hdg;                      // shows a cyan marker on the HUD heading tape
          P().apHdg = m.hdg;                        // and on the compass page
          G.Cockpit.mfds[1].page = 'HSI';           // bottom screen shows the compass
        },
        check: (m) => this.hdgDiff(P().heading, m.hdg) < 10,
        end: (m) => { m.hdgTarget = null; },
        point: () => G.Cockpit.mfds[1].screen, pointLabel: 'COMPASS - SHOWS YOUR HEADING',
        text: (m) => `<b>TURNING &amp; HEADING:</b> your <b>HEADING</b> is the direction you're pointing (000 = north, 090 = east, 180 = south, 270 = west). It's the number in the box at the <b>top of the HUD</b>, and the <b>compass</b> on the bottom screen (yellow arrow) shows it too.<br>Turn to heading <b style="color:#36e8ff">${String(m.hdg).padStart(3, '0')}</b> (the cyan marker): roll right about halfway (${K('D')}), then hold ${K('S')} to pull around. Roll level (${K('A')}) when the numbers match!` },
      { goal: 'Use the rudder: Q and E', start: (m) => { m.q = false; m.e = false; }, check: (m) => { m.q = m.q || keys().KeyQ; m.e = m.e || keys().KeyE; return m.q && m.e; },
        text: `The <b>rudder</b> slides the nose a little left and right. Press ${K('Q')} and ${K('E')}. (On the ground it steers the front wheel.)` },
      { goal: 'Slow down below 300 knots', check: () => P().speed * G.KTS < 300,
        text: `<b>THROTTLE:</b> ${K('R')} = more power, ${K('F')} = less. Hold ${K('F')} to slow down below <b>300 knots</b> (left box on the HUD). Jets coast a long way! To slow down faster, climb a little or press ${K('B')} for the speed brake.` },
      { goal: 'Afterburner! Get faster than 500 knots', check: () => P().speed * G.KTS > 500,
        text: `Hold ${K('R')} all the way up. At the top the <b>AFTERBURNER</b> lights (flames out the back!). Get faster than <b>500 knots</b>.` },
      { goal: 'Go supersonic (Mach 1)', check: () => P().mach >= 1,
        text: `Go faster than the speed of sound! Keep the afterburner on and dive gently. Watch <b>M</b> on the left of the HUD reach <b>1.00</b>.` },
      { goal: 'Speed brake out (B), then in (B)', start: (m) => (m.ab = false), check: (m) => { if (P().airbrake) m.ab = true; return m.ab && !P().airbrake; },
        text: `Too fast? Press ${K('B')} to open the <b>speed brake</b> (slows you down fast). Then press ${K('B')} again to close it.` },
      { goal: 'Cycle the cameras (V)', start: (m) => (m.cam = false), check: (m) => { if (G.Cam.mode !== 'cockpit') m.cam = true; return m.cam && G.Cam.mode === 'cockpit'; },
        text: `Press ${K('V')} to change the camera: chase, far, flyby, missile cam... Keep pressing ${K('V')} until you're back in the <b>cockpit</b>.` },
      { goal: 'Look around, then center (C)', start: (m) => (m.look = false), check: (m) => { if (Math.abs(G.Cockpit.look.yaw) > 0.6) m.look = true; return m.look && Math.abs(G.Cockpit.look.yaw) < 0.05; },
        text: `Look around the cockpit: hold the <b>RIGHT mouse button</b> and drag, <b>or</b> hold ${K('SHIFT')} and slide your finger on the touchpad (easier on a Chromebook). Look to the side, then press ${K('C')} to center your view.` },
      { goal: 'Use the screen buttons: MENU, then FCS', check: () => G.Cockpit.mfds[0].page === 'FCS', point: this.pageVia(0, 'FCS'),
        text: `<b>COCKPIT SCREENS:</b> each screen has little buttons around it, and each button is labeled with what it does. Hover your mouse over any button to see what it means.<br>On the <b>LEFT screen</b>, click the <b>MENU</b> button (bottom middle). Then click <b>FCS</b> (Flight Control System: it shows your wings and tail moving). <b>Follow the yellow arrow!</b>` },
      { goal: 'Turn on the autopilot (A/P)', check: () => P().autopilot === 'level', point: this.btn('A/P'),
        text: `Click the <b>A/P</b> (autopilot) button on the small keypad between the two top screens. The jet will fly itself straight and level! <b>Follow the yellow arrow.</b>` },
      { goal: 'Take back control', check: () => !P().autopilot,
        text: `Move the stick (${K('W')} ${K('A')} ${K('S')} ${K('D')}) to switch the autopilot off. You have control!` },
      { goal: 'Fly through the 3 rings', start: (m) => {
          m.rings = [3500, 7000, 10500].map((d, i) => { const { p } = this.aheadPoint(d, 300); p.y = Math.max(G.player.pos.y, p.y); const r = G.Models.ring(0xffd040, 90); r.position.copy(p); r.lookAt(G.player.pos.clone().setY(p.y)); G.scene.add(r); return r; });
          m.ringI = 0; m.waypoints.length = 0; m.rings.forEach((r, i) => m.waypoints.push({ name: 'RING ' + (i + 1), pos: r.position.clone() })); G.Game.wpIndex = 0; G.Game.homeWP = null;
        },
        check: (m) => {
          const r = m.rings[m.ringI];
          if (r && P().pos.distanceTo(r.position) < 110) { r.material.color.setHex(0x3dff6e); m.ringI++; G.Game.wpIndex = m.ringI; G.Audio.tone(700 + m.ringI * 100, 0.2, 0.1, 'sine'); }
          return m.ringI >= 3;
        },
        text: `Final test! Fly through the <b>3 yellow rings</b>. The <b>cyan diamond</b> on the HUD points to the next one. If it's off screen, follow the cyan arrow.` },
    ]);
  },

  // -------------------- TUTORIAL 2: WEAPONS --------------------
  m_TutorialWeaponsCombat(m, cfg) {
    const K = this.K, P = () => G.player;
    m.doneText = 'You are combat ready! Next: Tutorial 3 - Takeoff, Navigation & Landing.';
    const dead = (u) => u && !u.alive;
    this.tutorial(m, cfg, [
      { goal: 'Turn MASTER ARM to ARMED', start: () => (P().masterArm = false), check: () => P().masterArm, point: this.btn('MASTER ARM'),
        text: `Weapons only fire when <b>MASTER ARM</b> is <b style="color:#3dff6e">ARMED</b>. Right now it says <b style="color:#ffb02e">SAFE</b>. Click the <b>MASTER ARM</b> switch (top left of the panel, the yellow arrow shows you). Click it again any time to go back to SAFE.` },
      { goal: 'Select the AIM-120 (press 3)', start: () => { P().selected = 'gun'; G.Cockpit.mfds[0].page = 'SMS'; }, check: () => P().selected === 'aim120', point: this.osb(0, 16),
        text: `The <b>left screen</b> is the <b>SMS</b> (your weapons). Press ${K('3')}, or click the button labeled <b>AIM-120</b> next to the left screen, to pick the <b>AIM-120 AMRAAM</b> (long range radar missile).` },
      { goal: 'Lock the target drone (T)', start: (m) => { m.d = this.drone(14000); G.Cockpit.mfds[2].page = 'RDR'; }, check: () => P().lock === m.d, point: this.osb(2, 7),
        text: `A <b>target drone</b> is ahead of you. The <b>right screen</b> is your <b>RADAR</b>, and the drone is the red square. Press ${K('T')}, or click the <b>LOCK</b> button next to the radar screen. A diamond appears around it on the HUD.` },
      { goal: 'Shoot it down with the AIM-120', start: () => this.restock('aim120', 3), check: () => { this.restock('aim120', 1); return dead(m.d); },
        text: `Fly toward it. When the HUD flashes <b>SHOOT</b>, press ${K('SPACE')}. Watch the <b>bay doors</b> open and the missile drop out! (Press ${K('V')} for the missile camera if you want.) If you miss, lock it again and fire another.` },
      { goal: 'Kill a drone with a Sidewinder (2)', start: (m) => { m.d = this.drone(6000); this.restock('aim9', 2); }, check: () => { this.restock('aim9', 1); return dead(m.d); },
        text: `Press ${K('2')} for the <b>AIM-9X Sidewinder</b>, a heat seeker. Point at the new drone. When you hear the <b>growl</b> and see a <b>circle</b> on it, press ${K('SPACE')}. The side bay swings the missile out first!` },
      { goal: 'Gun kill (1, hold SPACE)', start: (m) => { m.d = this.drone(2500, 150); }, check: () => { if (P().gunAmmo < 100) P().gunAmmo = 960; return dead(m.d); },
        text: `Press ${K('1')} for the <b>gun</b>. Get close behind the drone (under 1 km). Lock it with ${K('T')}, put the <b>pipper circle</b> on it and <b>HOLD</b> ${K('SPACE')}. Slow down with ${K('F')} so you don't fly past it.` },
      { goal: 'Bomb the tank (4, T, SPACE)', start: (m) => {
          const { p } = this.aheadPoint(9000); const land = this.findLand(p, 3000);
          m.tank = this.ground('tank', land); this.restock('gbu32', 2);
        }, check: () => { this.restock('gbu32', 1); return dead(m.tank); },
        text: `Ground attack! Press ${K('4')} for the <b>GBU-32 JDAM</b> bomb. Press ${K('T')} to lock the <b>tank</b> on the ground (red triangle). Fly toward it a few thousand feet up and press ${K('SPACE')} when it says <b>SHOOT</b>. The bomb steers itself!` },
      { goal: 'Beat a missile with flares (X)', minTime: 1,
        start: (m) => { m.msl = null; m.mslT = 4; m.beat = false; },
        check: (m, dt) => {
          const Pl = P();
          if (Pl.flaresLeft < 10) Pl.flaresLeft = 60;
          if (!m.msl) {
            m.mslT -= dt;
            if (m.mslT <= 0) {
              const f = Pl.fwd.setY(0).normalize();
              const pos = Pl.pos.clone().addScaledVector(f, -3500).add(new THREE.Vector3(200, 100, 0));
              if (!m.launcher || !m.launcher.alive) m.launcher = new G.AIPlane({ type: 'MiG-29 Fulcrum', team: 'red', skill: 0, pos, heading: Pl.heading, passive: true, harmless: true, callsign: 'Training Bandit', route: [pos.clone().addScaledVector(f, 90000)] });
              else m.launcher.pos.copy(pos);
              m.msl = G.Weapons.launch('r73', m.launcher, pos.clone(), Pl.vel.clone(), Pl, 'ext');
              G.bigMessage('MISSILE! PRESS X!', 2.5, '#ff4040');
            }
            return false;
          }
          if (m.msl.target !== Pl || m.msl.lostLock) m.beat = true;
          if (m.beat) { m.beatT = (m.beatT || 0) + dt; if (m.beatT > 1.5) { G.bigMessage('MISSILE DEFEATED!', 2, '#3dff6e'); return true; } }
          if (!m.msl.alive) {
            if (m.beat || m.msl.pos.distanceTo(Pl.pos) > 80) return true;
            G.feed('It hit you! (Training missile - no damage.) Try again!', '#ffb02e');
            m.msl = null; m.mslT = 4;
          }
          return false;
        },
        end: (m) => { this.removeUnit(m.launcher); m.launcher = null; },
        text: `<b>DEFENSE!</b> An enemy behind you is about to fire a heat-seeking missile (it's a training one, no damage). When <b>MISSILE</b> flashes, press ${K('X')} a few times for <b>flares</b> and <b>turn hard</b>! Flares work best when the missile is close.` },
      { goal: 'Wingman: attack ([) then form up (\\)', start: (m) => { m.cmds = {}; G.Game.lastWingCmd = null; }, check: (m) => { const c = G.Game.lastWingCmd; if (c) m.cmds[c] = true; return m.cmds.attack && m.cmds.form; },
        text: `You have a wingman, <b>Raptor 2</b>! Press ${K('[')} to tell him to <b>attack</b> your target, then ${K('\\')} to make him <b>form up</b> on your wing. (${K(']')} = cover me.) You can also use the <b>WING</b> page on a screen.` },
      { goal: 'Final test: shoot down 2 MiG-21s', start: (m) => {
          const { p, f } = this.aheadPoint(16000, 1500);
          m.bandits = [0, 1].map(i => new G.AIPlane({ type: 'MiG-21 Fishbed', team: 'red', skill: 0, pos: p.clone().add(new THREE.Vector3(i * 400, 0, 0)), heading: G.headingOf(f.clone().negate()) }));
          m.bandits.forEach(b => { b.irLeft = 0; b.radarLeft = 0; });
          this.restock('aim120', 4); this.restock('aim9', 2);
        }, check: (m) => { this.restock('aim120', 1); this.restock('aim9', 1); if (P().gunAmmo < 100) P().gunAmmo = 480; return m.bandits.every(b => !b.alive); },
        text: `<b>FINAL TEST:</b> Two MiG-21s are coming (they only have guns). Use everything you learned: lock with ${K('T')}, pick a weapon, and shoot them down! Drop flares if anything gets close.` },
    ]);
  },

  // -------------------- TUTORIAL 3: TAKEOFF, NAV & LANDING --------------------
  m_TutorialTakeoffNavigationLanding(m, cfg) {
    const K = this.K, P = () => G.player, base = G.base;
    m.doneText = 'You graduated flight school! Now try any mission in the Custom Match Builder.';
    const setWP = (name, pos) => { m.waypoints.length = 0; m.waypoints.push({ name, pos }); G.Game.wpIndex = 0; G.Game.homeWP = null; };
    const reached = (d = 900) => { const w = m.waypoints[0]; if (!w) return false; const a = P().pos, b = w.pos; return Math.hypot(a.x - b.x, a.z - b.z) < d; };
    const above = (x, z, agl) => new THREE.Vector3(x, G.groundHeight(x, z) + agl, z);
    this.tutorial(m, cfg, [
      { goal: 'Open the checklist: MENU, then CHK', start: () => { P().flaps = 0; }, check: () => G.Cockpit.mfds.some(s => s.page === 'CHK'), point: this.pageVia(1, 'CHK'),
        text: `You're on the runway, ready to go! Real pilots use checklists. On the <b>bottom middle screen</b> click <b>MENU</b> (bottom middle button), then click <b>CHK</b> (Checklists). Follow the yellow arrow!` },
      { goal: 'Set flaps to HALF (K)', check: () => P().flaps === 0.5, point: this.btn('FLAPS'),
        text: `Flaps help you take off slower. Press ${K('K')} once, or click the <b>FLAPS</b> switch (left side of the panel), until it says <b>HALF</b>.` },
      { goal: 'Full throttle (hold R)', check: () => P().throttle > 0.95,
        text: `Hold ${K('R')} all the way up to full afterburner. The brakes let go and you start rolling!` },
      { goal: 'Take off (pull back at ~150 knots)', check: () => P().mode === 'flying' && P().agl > 15,
        text: `Keep it straight down the middle (${K('Q')}/${K('E')} steer). At about <b>150 knots</b> gently pull back ${K('S')} to lift off. Don't pull too hard!` },
      { goal: 'Gear up (G) and flaps up (K)', check: () => !P().gear && P().flaps === 0,
        text: `You're flying! Press ${K('G')} to raise the <b>landing gear</b> and ${K('K')} until flaps are <b>UP</b> (check the FCS or CHK page).` },
      { goal: 'Fly to waypoint 1', start: () => { const b = base.pos; setWP('WAYPOINT 1', above(b.x + 1500, b.z - 8000, 700)); }, check: () => reached(),
        text: `<b>NAVIGATION:</b> The <b>center screen</b> is the map (TSD). The cyan <b>WAYPOINT 1</b> is your goal. Follow the cyan diamond (or arrow) on the HUD and fly over it.` },
      { goal: 'Open the compass: MENU, then HSI', check: () => G.Cockpit.mfds.some(s => s.page === 'HSI'), point: this.pageVia(0, 'HSI'),
        text: `On the <b>left screen</b> click <b>MENU</b>, then <b>HSI</b> (the compass page). It has a pink arrow pointing to your waypoint. Follow the yellow arrow!` },
      { goal: 'Fly to waypoint 2', start: () => { const w = m.waypoints[0].pos; setWP('WAYPOINT 2', above(w.x + 7000, w.z - 1000, 700)); }, check: () => reached(),
        text: `Now fly to <b>WAYPOINT 2</b>. Steer so the pink arrow on the HSI points straight up.` },
      { goal: 'Check fuel: MENU, then FUEL', check: () => G.Cockpit.mfds.some(s => s.page === 'FUEL'), point: this.pageVia(2, 'FUEL'),
        text: `Always watch your fuel! On the <b>right screen</b> click <b>MENU</b>, then <b>FUEL</b>. The orange line is <b>BINGO</b>: when your fuel gets there, it's time to go home.` },
      { goal: 'Navigate home: click TCN', check: () => !!G.Game.homeWP, point: this.btn('TCN'),
        text: `Let's go home. Click the <b>TCN</b> button (it means "navigate home") on the keypad between the top screens. (<b>COM1</b> calls the tower and works too.)` },
      { goal: 'Fly to the approach point', coach: 'approach', start: () => { setWP('APPROACH', above(base.pos.x, base.pos.z + base.len / 2 + 9000, 500)); G.Game.homeWP = null; }, check: () => reached(1200),
        text: `To land, you come in from the south, lined up with the runway. Fly to the <b>APPROACH</b> point. You can set the A/P to help.` },
      { goal: 'Slow below 200 knots', coach: 'landing', start: () => setWP('RUNWAY', base.approach.touch.clone()), check: () => P().speed * G.KTS < 200,
        text: `Turn toward the <b>RUNWAY</b> marker and slow down below <b>200 knots</b>: throttle back with ${K('F')} and use the speed brake ${K('B')}.` },
      { goal: 'Gear DOWN (G) and FULL flaps (K)', coach: 'landing', check: () => P().gear && P().flaps === 1,
        text: `Press ${K('G')} for <b>gear down</b> (3 green lights on the left of the panel) and ${K('K')} until flaps are <b>FULL</b>.` },
      { goal: 'Land and stop on the runway', coach: 'landing', check: () => P().mode === 'ground' && base.onRunway(P().pos.x, P().pos.z) && P().speed < 1,
        text: `Line up with the runway and come down slowly. Aim for about <b>150 knots</b> and a gentle descent. After touchdown pull the throttle back (${K('F')}) and hold ${K('Z')} for <b>brakes</b>.` },
      { goal: 'Open the canopy', check: () => P().canopyTarget > 0, point: this.btn('CANOPY'),
        text: `You made it! Open the canopy: look down to the right (right mouse drag, or hold ${K('SHIFT')} and slide), then click the <b>CANOPY</b> switch on the side console. The arrow shows where to look.` },
    ]);
  },

  // -------------------- TUTORIAL 4: EMERGENCIES & DAMAGE --------------------
  m_TutorialEmergenciesDamage(m, cfg) {
    const K = this.K, P = () => G.player;
    m.doneText = 'You can handle emergencies like a real fighter pilot!';
    m.ejectWins = true;              // ejecting at the end of this lesson counts as passing
    const anyPage = (pg) => G.Cockpit.mfds.some(s => s.page === pg);
    this.tutorial(m, cfg, [
      { goal: 'Get ready for emergencies', minTime: 7, check: () => true,
        text: `Real jets break, and enemies can hit you. In this lesson you'll practice what to do when things go wrong: <b>engine fire</b>, flying on one engine, <b>damaged controls</b>, a <b>fuel leak</b>, a <b>gun jam</b>, a <b>stall</b>, <b>blacking out</b> from G-force, and <b>ejecting</b>. Don't worry, you can't get hurt here.` },

      { goal: 'Put out the engine fire', start: () => { P().engFire[0] = true; P().hp = 100; },
        check: () => !P().engFire[0], point: this.btn('fireL'),
        text: `<b>ENGINE FIRE!</b> Your <b>LEFT engine</b> is burning: the <b>L FIRE</b> light is flashing, the screen says ENGINE FIRE and smoke is pouring out. Put it out fast: click the flashing <b>L FIRE</b> light (the yellow arrow shows it). It fires the extinguisher. (You can also use MENU, ENG, FIRE EXT.)` },

      { goal: 'Restart the left engine (ENG L)', start: () => { P().engOn[0] = false; },
        check: () => P().engOn[0] && P().engRPM[0] > 0.9, point: this.btn('ENG L'),
        text: `The fire is out, but putting it out also <b>shut that engine OFF</b>. You're flying on <b>one engine</b> now, with only half the power. Keep your speed up with more throttle (${K('R')}). Now restart it: flip the <b>ENG L</b> switch on the left side console (look down to the left). It takes a few seconds to spin back up.` },

      { goal: 'Check damage: MENU, then DMG', start: () => { P().damage.hyd = 0.75; },
        check: () => anyPage('DMG') && m.stepT > 2, point: this.pageVia(0, 'DMG'),
        end: () => { P().damage.hyd = 0; G.feed('(Hydraulics repaired for the rest of the lesson)', '#9bb3d0'); },
        text: `You took a hit in the <b>HYDRAULICS</b>, the fluid that moves your controls. Try rolling (${K('A')} / ${K('D')}): it's <b>slow and heavy</b> now! When something's broken, check the <b>DAMAGE</b> page: on the left screen click <b>MENU</b>, then <b>DMG</b>. Red = broken, yellow = damaged.` },

      { goal: 'Fuel leak: check FUEL, then go home (TCN)', start: () => { P().damage.fuel = 0.8; m.sawFuel = false; G.Game.homeWP = null; },
        check: () => { if (anyPage('FUEL')) m.sawFuel = true; return m.sawFuel && !!G.Game.homeWP; },
        point: () => (!m.sawFuel ? this.pageVia(2, 'FUEL')() : this.btn('TCN')()),
        end: () => { P().damage.fuel = 0; G.Game.homeWP = null; },
        text: `<b>FUEL LEAK!</b> A hole in a fuel tank means you're losing fuel fast. Open the <b>FUEL</b> page (right screen: <b>MENU</b>, then <b>FUEL</b>) and look at the fuel going down. With a leak you must head home: click the <b>TCN</b> button to point the HUD toward your base.` },

      { goal: 'Gun jam: wait, then shoot the drone', start: (m) => { m.d = this.drone(2500, 150); P().forceJam = true; P().masterArm = true; },
        check: () => { if (P().gunAmmo < 100) P().gunAmmo = 480; return m.d && !m.d.alive; },
        text: `Weapons can <b>malfunction</b>. Press ${K('1')} for the <b>GUN</b>, get behind the target drone ahead and <b>HOLD</b> ${K('SPACE')}. Your gun is going to <b>JAM</b>! When it does, the HUD says JAMMED. Wait the 3 seconds for it to clear, then shoot again.` },

      { goal: 'Stall, then recover', start: () => { m.sawStall = false; },
        minTime: 3, check: () => { if (P().stalled && P().speed * G.KTS < 200) m.sawStall = true; return m.sawStall && !P().stalled && P().speed * G.KTS > 250; },
        text: `<b>STALL:</b> fly too slow with the nose too high and the wings stop lifting, so the jet starts to fall. Try it safely: pull the throttle to <b>idle</b> (${K('F')}) and hold the nose <b>up</b> (${K('S')}) until <b>STALL</b> flashes. Then <b>RECOVER</b>: push the nose <b>down</b> (${K('W')}) and go <b>full throttle</b> (${K('R')}) until you're faster than <b>250 knots</b>.` },

      { goal: 'Feel a G-force blackout', start: () => { m.sawDark = false; P().throttle = 1; if (P().speed < 220) P().vel.setLength(240); },
        check: () => { if (P().blackout > 0.35) m.sawDark = true; return m.sawDark && P().blackout < 0.05 && P().gloc <= 0; },
        text: `<b>G-FORCE:</b> pulling really hard pushes the blood out of your head. Go fast, then pull back <b>hard</b> (${K('S')}) and keep pulling. Watch the screen get <b>dark</b> around the edges, which means you're about to black out! <b>Let go</b> before it goes completely black. (If you do pass out, you'll wake up in a few seconds.)` },

      { goal: 'EJECT! (click the handle twice)', start: () => {
          const p = P(); p.hp = 22; p.damage.engR = 0.8; p.damage.wings = 0.5; p.engFire[1] = false;
          G.Cam.setMode('cockpit');
          G.bigMessage('YOU\'VE BEEN HIT!', 2.5, '#ff4040'); G.Audio.explosion(200);
        },
        check: () => P().mode === 'ejected', point: this.btn('EJECT'),
        text: `<b>You've been hit HARD!</b> Smoke, warning lights, a damaged engine and wing. When a jet is going down and can't be saved, the pilot <b>EJECTS</b>. Look down (right mouse drag, or ${K('SHIFT')} + slide) and find the <b>yellow-and-black EJECT handle</b> between your knees. Click it <b>twice</b>. The seat rockets you out and a parachute opens!` },
    ]);
  },
};
