// =====================================================================
//  world.js - sky, sun, time of day, weather, clouds, rain, lightning,
//  smoke & fire particles and explosions
// =====================================================================

G.TIMES = {
  'Dawn':      { elev: 4,   az: 95,  top: 0x3b4f86, hor: 0xf2a77a, sun: 0xffb27a, si: 1.6, amb: 0.55, stars: 0.3 },
  'Morning':   { elev: 22,  az: 115, top: 0x3d78c4, hor: 0xbcd6ea, sun: 0xfff0d8, si: 2.6, amb: 0.9,  stars: 0 },
  'Noon':      { elev: 68,  az: 180, top: 0x2f6bc0, hor: 0xb4d2ec, sun: 0xffffff, si: 3.0, amb: 1.0,  stars: 0 },
  'Afternoon': { elev: 35,  az: 235, top: 0x3a72c0, hor: 0xc4d8ea, sun: 0xfff4e0, si: 2.8, amb: 0.95, stars: 0 },
  'Sunset':    { elev: 3,   az: 265, top: 0x34437a, hor: 0xff8a4a, sun: 0xff9050, si: 1.6, amb: 0.5,  stars: 0.2 },
  'Dusk':      { elev: -5,  az: 275, top: 0x141c3c, hor: 0x8a5a6a, sun: 0x8a90c0, si: 0.5, amb: 0.3,  stars: 0.7 },
  'Night':     { elev: -35, az: 0,   top: 0x02040c, hor: 0x0e1628, sun: 0x8090c0, si: 0.35, amb: 0.18, stars: 1 },
};

G.World = {
  build(cfg) {
    const scene = G.scene;
    const T = Object.assign({}, G.TIMES[cfg.time]);
    const W = cfg.weather;
    const gloomy = { 'Overcast': 0.55, 'Rain': 0.45, 'Thunderstorm': 0.3, 'Snow': 0.6, 'Fog': 0.6 }[W] || 1;
    this.gloomy = gloomy;

    // sun direction
    const el = T.elev * G.DEG, az = T.az * G.DEG;
    this.sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    // at night, the "sun" light is the moon
    const lightDir = T.elev < 0 ? new THREE.Vector3(0.3, 0.8, 0.4).normalize() : this.sunDir;

    const grey = new THREE.Color(0x8a9098);
    const top = new THREE.Color(T.top).lerp(grey.clone().multiplyScalar(T.amb), 1 - gloomy);
    const hor = new THREE.Color(T.hor).lerp(grey.clone().multiplyScalar(Math.min(1, T.amb + 0.2)), 1 - gloomy);
    this.horizon = hor;

    // lights
    this.sun = new THREE.DirectionalLight(T.sun, T.si * (0.4 + gloomy * 0.6));
    this.sun.position.copy(lightDir).multiplyScalar(1000);
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(top.clone().lerp(new THREE.Color(0xffffff), 0.5), 0x9a9080, T.amb * 1.9);
    scene.add(this.hemi);
    scene.add(new THREE.AmbientLight(0xffffff, 0.25 + T.amb * 0.35));
    this.baseHemi = this.hemi.intensity;

    // fog
    const fogDensity = { 'Clear': 0.000022, 'Scattered Clouds': 0.000028, 'Overcast': 0.00005, 'Rain': 0.00009, 'Thunderstorm': 0.00012, 'Snow': 0.00014, 'Fog': 0.0006 }[W];
    scene.fog = new THREE.FogExp2(hor.getHex(), fogDensity);
    scene.background = hor.clone();

    // sky dome (a big ball around everything with a gradient painted inside)
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: top }, hor: { value: hor }, sunDir: { value: this.sunDir },
        sunCol: { value: new THREE.Color(T.sun) }, sunVis: { value: T.elev > -3 ? gloomy * gloomy : 0 },
        flash: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w*0.99999; }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunVis; uniform float flash;
        varying vec3 vDir;
        void main(){
          float h = clamp(vDir.y, -1.0, 1.0);
          vec3 c = mix(hor, top, pow(max(h,0.0), 0.55));
          if (h < 0.0) c = hor * 0.9;
          float d = max(dot(normalize(vDir), sunDir), 0.0);
          c += sunCol * (pow(d, 900.0) * 3.0 + pow(d, 12.0) * 0.35) * sunVis;
          c += vec3(flash);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.skyMat = skyMat;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(90000, 32, 16), skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    // stars + moon at night
    this.stars = null;
    if (T.stars > 0 && gloomy > 0.5) {
      const n = 2500, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const v = new THREE.Vector3(G.rand(-1, 1), G.rand(0.02, 1), G.rand(-1, 1)).normalize().multiplyScalar(80000);
        pos.set([v.x, v.y, v.z], i * 3);
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: T.stars }));
      scene.add(this.stars);
      if (cfg.time === 'Night') {
        const moon = new THREE.Mesh(new THREE.SphereGeometry(1400, 16, 12), new THREE.MeshBasicMaterial({ color: 0xf0f0e0, fog: false }));
        moon.position.set(0.3, 0.6, 0.4).normalize().multiplyScalar(75000);
        scene.add(moon); this.moon = moon;
      }
    }

    this.buildClouds(cfg, W, hor);
    this.buildPrecip(W);
    this.lightningTimer = G.rand(4, 10);
    this.storm = W === 'Thunderstorm';

    // wind
    const windSpeed = { 'Calm': 0, 'Light': 5, 'Strong': 14, 'Hurricane': 32 }[cfg.wind];
    const wa = Math.random() * Math.PI * 2;
    this.wind = new THREE.Vector3(Math.cos(wa) * windSpeed, 0, Math.sin(wa) * windSpeed);
    this.turbulence = windSpeed / 32 + (this.storm ? 0.5 : 0);

    // particles for smoke and fire
    const gq = G.choice.graphics;
    this.smoke = new G.Particles([1200, 2500, 4000, 4000][gq], false);
    this.fire = new G.Particles([800, 1500, 2500, 2500][gq], true);
    this.explosions = [];
    this.flashes = [];
    this.isNight = T.elev < 0;
  },

  buildClouds(cfg, W, hor) {
    const count = Math.round({ 'Clear': 4, 'Scattered Clouds': 45, 'Overcast': 110, 'Rain': 110, 'Thunderstorm': 120, 'Snow': 90, 'Fog': 30 }[W] * [0.35, 0.7, 1, 1][G.choice.graphics]);
    const dark = { 'Rain': 0.65, 'Thunderstorm': 0.45, 'Overcast': 0.8, 'Snow': 0.85 }[W] || 1;
    const lit = this.isNight || G.TIMES[cfg.time].elev < 0 ? 0.25 : 1;
    const col = new THREE.Color(1, 1, 1).multiplyScalar(dark * lit).lerp(hor, 0.25);
    const tex = G.softTex();
    this.clouds = new THREE.Group();
    const mat = new THREE.SpriteMaterial({ map: tex, color: col, transparent: true, opacity: 0.85, depthWrite: false, fog: true });
    const matDark = new THREE.SpriteMaterial({ map: tex, color: col.clone().multiplyScalar(0.75), transparent: true, opacity: 0.9, depthWrite: false, fog: true });
    const baseAlt = W === 'Fog' ? 300 : (W === 'Scattered Clouds' || W === 'Clear' ? 2200 : 1500);
    for (let i = 0; i < count; i++) {
      const cx = G.rand(-28000, 28000), cz = G.rand(-28000, 28000);
      const cy = baseAlt + G.rand(0, 900);
      const puffs = G.randInt(6, 14);
      const size = G.rand(500, 1300);
      for (let k = 0; k < puffs; k++) {
        const sp = new THREE.Sprite(k < puffs / 3 ? matDark : mat);
        sp.position.set(cx + G.rand(-1, 1) * size, cy + G.rand(-0.15, 0.3) * size, cz + G.rand(-1, 1) * size);
        const s = size * G.rand(0.8, 1.6);
        sp.scale.set(s, s * 0.6, 1);
        this.clouds.add(sp);
      }
    }
    G.scene.add(this.clouds);
    this.cloudBase = baseAlt; this.cloudTop = baseAlt + 1400;
    this.inCloudPossible = count > 50;
  },

  buildPrecip(W) {
    this.precip = null;
    if (W !== 'Rain' && W !== 'Thunderstorm' && W !== 'Snow') return;
    const snow = W === 'Snow';
    const n = snow ? 4000 : 5000;
    const pos = new Float32Array(n * 3 * (snow ? 1 : 2));
    const box = 220;
    for (let i = 0; i < n; i++) {
      const x = G.rand(-box, box), y = G.rand(-box, box), z = G.rand(-box, box);
      if (snow) pos.set([x, y, z], i * 3);
      else pos.set([x, y, z, x, y - 3, z], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const obj = snow
      ? new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.6, transparent: true, opacity: 0.85, fog: false }))
      : new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaabbcc, transparent: true, opacity: 0.45, fog: false }));
    obj.frustumCulled = false;
    G.scene.add(obj);
    this.precip = { obj, snow, box, offset: new THREE.Vector3() };
  },

  update(dt, camPos) {
    // sky follows the camera so it never ends
    this.sky.position.copy(camPos);
    if (this.stars) this.stars.position.copy(camPos);
    // rain/snow box follows camera
    if (this.precip) {
      const p = this.precip;
      const fall = p.snow ? 6 : 40;
      p.offset.y -= fall * dt;
      p.offset.x += this.wind.x * dt; p.offset.z += this.wind.z * dt;
      const b = p.box * 2;
      const wrap = (v) => ((v % b) + b) % b - p.box;
      p.obj.position.set(camPos.x - wrap(camPos.x - p.offset.x), camPos.y - wrap(camPos.y - p.offset.y), camPos.z - wrap(camPos.z - p.offset.z));
    }
    // lightning
    if (this.storm) {
      this.lightningTimer -= dt;
      if (this.lightningTimer < 0) {
        this.lightningTimer = G.rand(3, 12);
        this.flashT = 0.35;
        G.Audio.thunder();
      }
      if (this.flashT > 0) {
        this.flashT -= dt;
        const f = Math.random() < 0.5 ? this.flashT * 3 : 0;
        this.hemi.intensity = this.baseHemi + f * 4;
        this.skyMat.uniforms.flash.value = f * 0.6;
      } else { this.hemi.intensity = this.baseHemi; this.skyMat.uniforms.flash.value = 0; }
    }
    this.smoke.update(dt, this.wind);
    this.fire.update(dt, this.wind);
    // explosions
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.t += dt;
      if (e.light) e.light.intensity = Math.max(0, e.power * 8000 * (1 - e.t / 0.6));
      if (e.t > 0.6 && e.light) { G.scene.remove(e.light); e.light = null; }
      if (e.t > 3) this.explosions.splice(i, 1);
    }
  },

  // ---------- BOOM ----------
  explode(pos, size = 1, opts = {}) {
    const n = Math.floor(30 * Math.min(size, 3));
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(G.rand(-1, 1), G.rand(-0.6, 1), G.rand(-1, 1)).normalize().multiplyScalar(G.rand(5, 30) * size);
      this.fire.spawn(pos, v, G.rand(8, 18) * size, G.rand(0.4, 1.1), [1, G.rand(0.45, 0.8), 0.2]);
    }
    for (let i = 0; i < n * 0.8; i++) {
      const v = new THREE.Vector3(G.rand(-1, 1), G.rand(0, 1.2), G.rand(-1, 1)).multiplyScalar(G.rand(3, 14) * size);
      const g = G.rand(0.12, 0.3);
      this.smoke.spawn(pos, v, G.rand(14, 30) * size, G.rand(3, 7), [g, g, g]);
    }
    if (opts.ground) {
      for (let i = 0; i < 20; i++) {
        const v = new THREE.Vector3(G.rand(-1, 1) * 10, G.rand(15, 50), G.rand(-1, 1) * 10).multiplyScalar(size * 0.6);
        this.smoke.spawn(pos, v, G.rand(10, 20) * size, G.rand(2, 5), [0.35, 0.3, 0.25]);
      }
    }
    const light = new THREE.PointLight(0xffaa55, 0, 800 * size, 2);
    light.position.copy(pos);
    G.scene.add(light);
    this.explosions.push({ t: 0, light, power: size });
    const d = G.camera ? G.camera.getWorldPosition(new THREE.Vector3()).distanceTo(pos) : 0;
    G.Audio.explosion(d);
    if (G.Cam) G.Cam.shake(Math.max(0, 1 - d / 1500) * size);
  },
};

// =====================================================================
//  Particle system (smoke, fire, sparks) - thousands of soft dots
// =====================================================================
G.Particles = class {
  constructor(max, additive) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.startSize = new Float32Array(max);
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: G.softTex() }, scale: { value: 600 } },
      vertexShader: `
        attribute float size; attribute float alpha; attribute vec3 color;
        varying float vA; varying vec3 vC; uniform float scale;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main(){
          vA = alpha; vC = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * scale / max(-mv.z, 0.1);
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `
        uniform sampler2D map; varying float vA; varying vec3 vC;
        #include <logdepthbuf_pars_fragment>
        void main(){
          #include <logdepthbuf_fragment>
          vec4 t = texture2D(map, gl_PointCoord);
          gl_FragColor = vec4(vC, t.a * vA);
        }`,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.additive = additive;
    G.scene.add(this.points);
  }
  spawn(p, v, size, life, color) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
    this.col[i * 3] = color[0]; this.col[i * 3 + 1] = color[1]; this.col[i * 3 + 2] = color[2];
    this.startSize[i] = size; this.size[i] = size;
    this.life[i] = life; this.maxLife[i] = life;
    this.alpha[i] = 1;
  }
  update(dt, wind) {
    const drag = Math.exp(-dt * 1.5);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const t = 1 - this.life[i] / this.maxLife[i];
      this.vel[i * 3] = this.vel[i * 3] * drag + wind.x * (1 - drag);
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag + (this.additive ? 0 : 1.5 * (1 - drag));
      this.vel[i * 3 + 2] = this.vel[i * 3 + 2] * drag + wind.z * (1 - drag);
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.startSize[i] * (this.additive ? (1 - t * 0.5) : (1 + t * 2.5));
      this.alpha[i] = this.additive ? (1 - t) : (1 - t) * 0.75;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
};
