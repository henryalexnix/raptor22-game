// =====================================================================
//  settings.js - the CUSTOM MATCH BUILDER and all the weapon loadouts
//  Want a new option? Just add it to one of the lists below!
// =====================================================================

G.SETTINGS_DEF = [
  { id: 'mission', label: 'Mission', options: [
      'Dogfight', 'Destroy the Bombers', 'Protect the Bombers', 'Ground Strike', 'SAM Hunt',
      'Ship Attack', 'Base Defense', 'Ace Showdown', 'Recon Run', 'Ring Race', 'Survival',
      'Takeoff Training', 'Landing Training', 'Free Flight'] },
  { id: 'start', label: 'Take Off From', options: [
      'Air Base', 'Aircraft Carrier', 'Mountain Tunnel Base', 'Desert Base', 'Arctic Base',
      'Highway Strip', 'Island Airstrip', 'In the Air'] },
  { id: 'cutscene', label: 'Takeoff Cutscene', options: ['Full (taxi + takeoff)', 'Short (takeoff only)', 'Off (you fly it)'] },
  { id: 'map', label: 'Terrain', options: ['Mountains', 'Desert', 'Arctic', 'Islands', 'Forest Valley', 'Canyon'] },
  { id: 'time', label: 'Time of Day', options: ['Dawn', 'Morning', 'Noon', 'Afternoon', 'Sunset', 'Dusk', 'Night'], def: 2 },
  { id: 'weather', label: 'Weather', options: ['Clear', 'Scattered Clouds', 'Overcast', 'Rain', 'Thunderstorm', 'Snow', 'Fog'], def: 1 },
  { id: 'wind', label: 'Wind', options: ['Calm', 'Light', 'Strong', 'Hurricane'], def: 1 },
  { id: 'enemyCount', label: 'Number of Enemies', options: ['1', '2', '3', '4', '6', '8', '12', '16'], def: 3 },
  { id: 'enemyType', label: 'Enemy Aircraft', options: ['MiG-21 Fishbed', 'MiG-29 Fulcrum', 'Su-27 Flanker', 'Su-57 Felon', 'J-20 Dragon', 'Attack Drones', 'Mixed'], def: 1 },
  { id: 'enemySkill', label: 'Enemy Skill', options: ['Rookie', 'Regular', 'Veteran', 'Ace', 'Legendary'], def: 1 },
  { id: 'enemyMissiles', label: 'Enemy Weapons', options: ['Guns Only', 'Short-Range Missiles', 'All Missiles'], def: 2 },
  { id: 'wingmen', label: 'Wingmen', options: ['0', '1', '2', '3'], def: 1 },
  { id: 'wingSkill', label: 'Wingman Skill', options: ['Rookie', 'Veteran', 'Ace'], def: 1 },
  { id: 'bombers', label: 'Number of Bombers', options: ['2', '4', '6', '8'], def: 1 },
  { id: 'bomberType', label: 'Bomber Type', options: ['Heavy (B-52 / Tu-95)', 'Stealth (B-2 / H-20)', 'Supersonic (B-1 / Tu-160)'] },
  { id: 'sams', label: 'Enemy SAM Sites', options: ['None', 'Few', 'Many', 'Swarm'], def: 1 },
  { id: 'flight', label: 'Flight Model', options: ['Arcade', 'Realistic', 'Simulation'], def: 1 },
  { id: 'damage', label: 'Damage', options: ['Invincible', 'Normal', 'Hardcore (1 hit)'], def: 1 },
  { id: 'fuel', label: 'Starting Fuel', options: ['25%', '50%', '75%', '100%', 'Unlimited'], def: 3 },
  { id: 'ammo', label: 'Ammo', options: ['Normal', 'Double', 'Unlimited'] },
  { id: 'gfx', label: 'G-Force Blackouts', options: ['Off', 'Normal', 'Strong'], def: 1 },
  { id: 'timeLimit', label: 'Time Limit', options: ['None', '5 min', '10 min', '20 min'] },
  { id: 'airStart', label: 'Air Start Altitude', options: ['Low (500 m)', 'Medium (3,000 m)', 'High (8,000 m)'], def: 1 },
  { id: 'hudColor', label: 'HUD Color', options: ['Green', 'Amber', 'Cyan', 'White'] },
  { id: 'units', label: 'Units', options: ['Knots & Feet', 'km/h & Meters', 'Knots & Meters'] },
  { id: 'voice', label: 'Voice & Radio', options: ['On', 'Beeps Only', 'Off'] },
  { id: 'graphics', label: 'Graphics', options: ['Chromebook (fastest)', 'Low', 'Medium', 'High'], def: 2 },
  { id: 'seed', label: 'World Layout', options: ['Random', 'Layout A', 'Layout B', 'Layout C'] },
];

// ---------- Weapons ----------
G.WEAPONS = {
  gun:    { name: 'M61A2 Vulcan 20mm', short: 'GUN' },
  aim9:   { name: 'AIM-9X Sidewinder', short: 'AIM-9X', kind: 'air', seeker: 'ir', range: 10000, minRange: 300, speed: 900, turn: 60, bay: 'side', dmg: 110, cone: 50, color: '#ffd84d' },
  aim120: { name: 'AIM-120D AMRAAM', short: 'AIM-120', kind: 'air', seeker: 'radar', range: 50000, minRange: 1000, speed: 1250, turn: 42, bay: 'main', dmg: 110, cone: 60, color: '#ffffff' },
  gbu32:  { name: 'GBU-32 JDAM (1000 lb bomb)', short: 'GBU-32', kind: 'ground', bomb: true, bay: 'main', dmg: 400, radius: 70, color: '#8a9a5b' },
  gbu39:  { name: 'GBU-39 Small Diameter Bomb', short: 'GBU-39', kind: 'ground', bomb: true, glide: true, bay: 'main', dmg: 200, radius: 35, color: '#b0b0b0' },
  agm88:  { name: 'AGM-88 HARM (radar hunter)', short: 'AGM-88', kind: 'ground', seeker: 'arm', range: 60000, speed: 950, turn: 20, bay: 'main', dmg: 250, radius: 30, color: '#e0e0e0' },
  agm84:  { name: 'AGM-84 Harpoon (anti-ship)', short: 'AGM-84', kind: 'ship', seeker: 'radar', range: 90000, speed: 300, turn: 8, bay: 'ext', dmg: 600, radius: 30, color: '#c8c8c8' },
};
G.WEAPON_KEYS = ['gun', 'aim9', 'aim120', 'gbu32', 'gbu39', 'agm88', 'agm84'];

G.LOADOUTS = [
  { name: 'Air Superiority', desc: 'The classic F-22 load: 6 AMRAAMs in the main bay and 2 Sidewinders in the side bays.', s: { aim120: 6, aim9: 2 } },
  { name: 'Dogfighter', desc: 'Light and agile. 2 AMRAAMs, 2 Sidewinders, extra flares.', s: { aim120: 2, aim9: 2 }, flares: 120 },
  { name: 'Long Range Sniper', desc: '6 AMRAAMs inside plus 4 more on wing pylons.', s: { aim120: 10, aim9: 2 } },
  { name: 'Heat Seekers', desc: '8 Sidewinders. Get close and let them fly!', s: { aim9: 8 } },
  { name: 'Guns Only', desc: 'No missiles. Just you and the 20mm cannon. Real top-gun stuff.', s: {} },
  { name: 'No Weapons (Training)', desc: 'Completely unarmed. Good for practice flights.', s: {}, gun: 0, flares: 30 },
  { name: 'Strike', desc: '2 big JDAM bombs, 2 AMRAAMs and 2 Sidewinders.', s: { gbu32: 2, aim120: 2, aim9: 2 } },
  { name: 'Precision Strike', desc: '8 Small Diameter Bombs that glide to their targets.', s: { gbu39: 8, aim9: 2 } },
  { name: 'Wild Weasel (SEAD)', desc: '4 HARM missiles that hunt down enemy radar & SAM sites.', s: { agm88: 4, aim120: 2, aim9: 2 } },
  { name: 'Anti-Ship', desc: '4 Harpoon missiles on pylons for sinking ships.', s: { agm84: 4, aim120: 2, aim9: 2 } },
  { name: 'Heavy Bomber', desc: '6 JDAM bombs (2 inside, 4 on pylons) and 2 Sidewinders.', s: { gbu32: 6, aim9: 2 } },
  { name: 'EVERYTHING!!!', desc: 'Not realistic AT ALL. Every weapon, tons of them. Go wild.', s: { aim120: 10, aim9: 6, gbu32: 6, gbu39: 8, agm88: 4, agm84: 4 }, flares: 200, gun: 960 },
  { name: 'Custom', desc: 'Pick exactly what you want below.', custom: true },
];
G.CUSTOM_MAX = { aim9: [0, 2, 4, 6, 8], aim120: [0, 2, 4, 6, 8, 10], gbu32: [0, 2, 4, 6], gbu39: [0, 4, 8, 12], agm88: [0, 2, 4], agm84: [0, 2, 4], gun: [0, 480, 960], flares: [30, 60, 120, 200] };

// ---------- current choices ----------
G.choice = {};         // setting id -> option index
G.loadoutIndex = 0;
G.customLoadout = { aim9: 1, aim120: 3, gbu32: 1, gbu39: 0, agm88: 0, agm84: 0, gun: 1, flares: 1 };

// Chromebooks and other low-power computers get the fastest graphics automatically
G.isLowEnd = function () {
  return /CrOS/.test(navigator.userAgent) || (navigator.deviceMemory !== undefined && navigator.deviceMemory <= 4);
};

G.resetSettings = function () {
  for (const s of G.SETTINGS_DEF) G.choice[s.id] = s.def || 0;
  if (G.isLowEnd()) G.choice.graphics = 0;
  G.loadoutIndex = 0;
};
G.loadSettings = function () {
  G.resetSettings();
  try {
    const saved = JSON.parse(G.store.get('raptorSettings2') || 'null');
    if (saved) {
      for (const s of G.SETTINGS_DEF) if (saved.c && saved.c[s.id] !== undefined && saved.c[s.id] < s.options.length) G.choice[s.id] = saved.c[s.id];
      if (saved.l !== undefined && saved.l < G.LOADOUTS.length) G.loadoutIndex = saved.l;
      if (saved.cl) Object.assign(G.customLoadout, saved.cl);
    }
  } catch (e) {}
};
G.saveSettings = function () {
  G.store.set('raptorSettings2', JSON.stringify({ c: G.choice, l: G.loadoutIndex, cl: G.customLoadout }));
};

// Turns the choices into an easy-to-use config object for the game
G.buildConfig = function () {
  const c = {};
  for (const s of G.SETTINGS_DEF) c[s.id] = s.options[G.choice[s.id]];
  c.enemyCount = parseInt(c.enemyCount);
  c.wingmen = parseInt(c.wingmen);
  c.bombers = parseInt(c.bombers);
  c.enemySkillN = G.choice.enemySkill / 4;          // 0..1
  c.wingSkillN = G.choice.wingSkill / 2;            // 0..1
  c.cutsceneMode = ['full', 'short', 'off'][G.choice.cutscene];
  c.fuelFrac = [0.25, 0.5, 0.75, 1, 1][G.choice.fuel];
  c.unlimitedFuel = c.fuel === 'Unlimited';
  c.timeLimitS = [0, 300, 600, 1200][G.choice.timeLimit];
  c.airStartAlt = [500, 3000, 8000][G.choice.airStart];
  c.samCount = [0, 3, 6, 12][G.choice.sams];
  c.hudRGB = ['#3dff6e', '#ffb02e', '#36e8ff', '#f4f4f4'][G.choice.hudColor];
  c.seedNum = G.choice.seed === 0 ? Math.floor(Math.random() * 99999) : [0, 1234, 5678, 9012][G.choice.seed];
  // loadout
  const lo = G.LOADOUTS[G.loadoutIndex];
  const stores = {};
  for (const k of G.WEAPON_KEYS) if (k !== 'gun') stores[k] = 0;
  let gun = 480, flares = 60;
  if (lo.custom) {
    for (const k of Object.keys(stores)) stores[k] = G.CUSTOM_MAX[k][G.customLoadout[k]];
    gun = G.CUSTOM_MAX.gun[G.customLoadout.gun];
    flares = G.CUSTOM_MAX.flares[G.customLoadout.flares];
  } else {
    Object.assign(stores, lo.s);
    if (lo.gun !== undefined) gun = lo.gun;
    if (lo.flares) flares = lo.flares;
  }
  if (c.ammo === 'Double') { for (const k in stores) stores[k] *= 2; gun *= 2; flares *= 2; }
  c.stores = stores; c.gunAmmo = gun; c.flares = flares;
  c.unlimitedAmmo = c.ammo === 'Unlimited';
  c.loadoutName = lo.name;
  return c;
};

// ---------- Builder screen ----------
G.Builder = {
  init() {
    G.loadSettings();
    this.render();
  },

  render() {
    const list = document.getElementById('settingsList');
    list.innerHTML = '';
    const relevant = this.relevance();
    for (const s of G.SETTINGS_DEF) {
      const row = document.createElement('div');
      row.className = 'setting' + (relevant[s.id] === false ? ' off' : '');
      row.title = relevant[s.id] === false ? 'Not used in this mission' : '';
      row.innerHTML = `<span class="label">${s.label}</span>
        <span class="chooser"><button class="arrow">◀</button><span class="value">${s.options[G.choice[s.id]]}</span><button class="arrow">▶</button></span>`;
      const [l, r] = row.querySelectorAll('.arrow');
      l.onclick = () => this.change(s.id, -1);
      r.onclick = () => this.change(s.id, 1);
      row.querySelector('.value').onclick = () => this.change(s.id, 1);
      list.appendChild(row);
    }
    // loadouts
    const ll = document.getElementById('loadoutList');
    ll.innerHTML = '';
    G.LOADOUTS.forEach((lo, i) => {
      const b = document.createElement('button');
      b.className = 'loadout-btn' + (i === G.loadoutIndex ? ' sel' : '');
      b.textContent = lo.name;
      b.onclick = () => { G.loadoutIndex = i; G.Audio.click && G.Audio.click(); this.render(); };
      ll.appendChild(b);
    });
    const lo = G.LOADOUTS[G.loadoutIndex];
    const cust = document.getElementById('customLoadout');
    cust.classList.toggle('hidden', !lo.custom);
    if (lo.custom) {
      cust.innerHTML = '';
      const names = { aim9: 'AIM-9X Sidewinder', aim120: 'AIM-120 AMRAAM', gbu32: 'GBU-32 JDAM', gbu39: 'GBU-39 SDB', agm88: 'AGM-88 HARM', agm84: 'AGM-84 Harpoon', gun: 'Gun rounds', flares: 'Flares' };
      for (const k of Object.keys(G.CUSTOM_MAX)) {
        const row = document.createElement('div');
        row.className = 'setting';
        row.innerHTML = `<span class="label">${names[k]}</span><span class="chooser"><button class="arrow">◀</button><span class="value" style="min-width:60px">${G.CUSTOM_MAX[k][G.customLoadout[k]]}</span><button class="arrow">▶</button></span>`;
        const [l, r] = row.querySelectorAll('.arrow');
        const n = G.CUSTOM_MAX[k].length;
        l.onclick = () => { G.customLoadout[k] = (G.customLoadout[k] + n - 1) % n; this.render(); };
        r.onclick = () => { G.customLoadout[k] = (G.customLoadout[k] + 1) % n; this.render(); };
        cust.appendChild(row);
      }
    }
    const cfg = G.buildConfig();
    document.getElementById('loadoutDesc').textContent = lo.desc;
    this.drawPreview(cfg);
    G.saveSettings();
  },

  // which settings matter for the chosen mission (others get greyed out)
  relevance() {
    const m = G.SETTINGS_DEF[0].options[G.choice.mission];
    const r = {};
    const noEnemies = ['Takeoff Training', 'Landing Training', 'Ring Race'].includes(m);
    if (noEnemies) { r.enemyCount = r.enemyType = r.enemySkill = r.enemyMissiles = false; }
    if (!['Destroy the Bombers', 'Protect the Bombers', 'Base Defense'].includes(m)) { r.bombers = r.bomberType = false; }
    if (G.choice.start === 7 || m === 'Landing Training') r.cutscene = false;
    if (G.choice.start !== 7) r.airStart = false;
    if (G.choice.wingmen === 0) r.wingSkill = false;
    return r;
  },

  change(id, dir) {
    const s = G.SETTINGS_DEF.find(x => x.id === id);
    G.choice[id] = (G.choice[id] + dir + s.options.length) % s.options.length;
    this.render();
  },

  randomize() {
    for (const s of G.SETTINGS_DEF) {
      if (['hudColor', 'units', 'voice', 'graphics'].includes(s.id)) continue;
      G.choice[s.id] = Math.floor(Math.random() * s.options.length);
    }
    if (G.choice.damage === 0 && Math.random() < 0.7) G.choice.damage = 1;
    G.loadoutIndex = Math.floor(Math.random() * (G.LOADOUTS.length - 1));
    this.render();
  },

  // top-down drawing of the F-22 with the weapons it carries
  drawPreview(cfg) {
    const cv = document.getElementById('loadoutPreview');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2 + 10);
    const s = 11;
    const P = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x * s, -y * s) : ctx.moveTo(x * s, -y * s)); ctx.closePath(); };
    ctx.fillStyle = '#5d6a78'; ctx.strokeStyle = '#9fb3c8'; ctx.lineWidth = 1.5;
    // wings
    for (const m of [1, -1]) {
      P([[1.8 * m, 3], [6.8 * m, -2.6], [6.8 * m, -3.9], [1.8 * m, -6]]); ctx.fill(); ctx.stroke();
      P([[1.4 * m, -5.8], [4.4 * m, -8.3], [4.4 * m, -9.3], [1.4 * m, -9.6]]); ctx.fill(); ctx.stroke();
    }
    P([[0, 9.5], [0.6, 7], [1.0, 5], [1.6, 3], [2.2, 1], [2.3, -4], [1.9, -7], [1.6, -9.4], [-1.6, -9.4], [-1.9, -7], [-2.3, -4], [-2.2, 1], [-1.6, 3], [-1, 5], [-0.6, 7]]);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c9a54a'; ctx.beginPath(); ctx.ellipse(0, -5 * s, 0.5 * s, 1.8 * s, 0, 0, Math.PI * 2); ctx.fill();
    // bays
    ctx.strokeStyle = '#f0b040'; ctx.setLineDash([3, 3]);
    ctx.strokeRect(-1 * s, -1 * s, 2 * s, 4.5 * s);
    ctx.strokeRect(-2.3 * s, -2.5 * s, 0.7 * s, 2.5 * s); ctx.strokeRect(1.6 * s, -2.5 * s, 0.7 * s, 2.5 * s);
    ctx.setLineDash([]);
    ctx.restore();
    // list
    ctx.font = 'bold 13px Segoe UI'; ctx.textAlign = 'left';
    let y = 18;
    const st = cfg.stores;
    ctx.fillStyle = '#f0b040'; ctx.fillText(cfg.loadoutName.toUpperCase(), 10, y); y += 20;
    for (const k of G.WEAPON_KEYS) {
      const n = k === 'gun' ? cfg.gunAmmo : st[k];
      if (!n) continue;
      ctx.fillStyle = G.WEAPONS[k].color || '#ccc';
      ctx.fillText(`${k === 'gun' ? n + ' rds' : n + ' x'}  ${G.WEAPONS[k].short}`, 10, y); y += 17;
    }
    ctx.fillStyle = '#9bb3d0'; ctx.fillText(cfg.flares + ' flares', 10, y);
  },
};
