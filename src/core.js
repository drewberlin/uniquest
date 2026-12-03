// UniQuest core: player, camera, input, water, particles, horn abilities, colliders, dialogue.
// The world (terrain, decoration, NPCs, quests) comes from the module aliased as 'world'.
import * as THREE from 'three';
import { createWorld } from 'world';

/* ---------------- helpers ---------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const wrapA = (d) => ((d + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
const angDamp = (a, b, k, dt) => a + wrapA(b - a) * (1 - Math.exp(-k * dt));
function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const R = rng(7);

const SURF = -1.15;          // root height while floating at the surface
const TO_SEA = -1.1;         // ground deeper than this = swim
const TO_LAND = -0.6;        // ground shallower than this = walk
const PIVOT_H = 1.14;

/* ---------------- renderer / scene ---------------- */
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const TOUCH = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
let pixelRatio = Math.min(window.devicePixelRatio || 1, TOUCH ? 1.5 : 2);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(app.clientWidth, app.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = TOUCH ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const SKY = new THREE.Color(0xc7e8ff);
const DEEP = new THREE.Color(0x2f8fbf);
scene.background = SKY.clone();
scene.fog = new THREE.Fog(SKY.clone(), 70, 260);
const camera = new THREE.PerspectiveCamera(60, app.clientWidth / app.clientHeight, 0.1, 900);

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color(0x8fcaff) }, bot: { value: new THREE.Color(0xffe3f1) } },
  vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 p; void main(){ float t = smoothstep(-0.05,0.55,p.y); gl_FragColor = vec4(mix(bot,top,t),1.0);}'
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 16), skyMat);
scene.add(sky);
scene.add(new THREE.HemisphereLight(0xfff4fb, 0x9ac7b0, 1.15));
const sun = new THREE.DirectionalLight(0xfff0dc, 1.9);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 120 });
sun.shadow.bias = -0.0008;
scene.add(sun, sun.target);

/* ---------------- water ---------------- */
const waveH = (x, z, t) => Math.sin(x * 0.35 + t * 1.3) * 0.08 + Math.cos(z * 0.3 + t * 1.1) * 0.08 + Math.sin((x + z) * 0.6 + t * 2) * 0.03;
const waterGeo = new THREE.PlaneGeometry(420, 420, 105, 105);
waterGeo.rotateX(-Math.PI / 2);
const WTILE = 5;
const waveTex = (() => {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S); x.lineCap = 'round';
  const r = S / 4;
  for (let row = -1; row <= 4; row++) for (let col = -1; col <= 4; col++) {
    const cx = col * 2 * r + (row % 2 ? r : 0), cy = row * r;
    for (const [rr, w, a] of [[r * 0.95, 5, 0.9], [r * 0.66, 3.5, 0.55], [r * 0.38, 2.5, 0.35]]) {
      x.strokeStyle = `rgba(255,255,255,${a})`; x.lineWidth = w;
      x.beginPath(); x.arc(cx, cy, rr, Math.PI * 1.05, Math.PI * 1.95); x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(420 / WTILE, 420 / WTILE); t.anisotropy = 8;
  return t;
})();
const water = new THREE.Mesh(waterGeo, new THREE.MeshStandardMaterial({
  color: 0x52c6e3, transparent: true, opacity: 0.72, roughness: 0.12, metalness: 0.1,
  emissive: 0xffffff, emissiveMap: waveTex, emissiveIntensity: 0.26,
  flatShading: true, side: THREE.DoubleSide, depthWrite: false
}));
water.renderOrder = 2;
scene.add(water);
const farWater = new THREE.Mesh(new THREE.RingGeometry(205, 900, 64, 1), new THREE.MeshStandardMaterial({
  color: 0x52c6e3, transparent: true, opacity: 0.72, roughness: 0.12, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false
}));
farWater.rotation.x = -Math.PI / 2; farWater.renderOrder = 1;
scene.add(farWater);
const waterBase = Float32Array.from(waterGeo.attributes.position.array);
function updateWater(t, cx, cz) {
  const ox = Math.round(cx / 4) * 4, oz = Math.round(cz / 4) * 4;
  water.position.set(ox, 0, oz); farWater.position.set(ox, 0, oz);
  waveTex.offset.set(((ox / WTILE) % 1 + t * 0.02) % 1, ((-oz / WTILE) % 1 + t * 0.012) % 1);
  const p = waterGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const lx = waterBase[i * 3], lz = waterBase[i * 3 + 2];
    const fade = 1 - smooth(150, 205, Math.max(Math.abs(lx), Math.abs(lz)));
    p.array[i * 3 + 1] = waveH(lx + ox, lz + oz, t) * fade;
  }
  p.needsUpdate = true;
}

/* ---------------- particles ---------------- */
const sparkTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const PN = 1000;
const pPos = new Float32Array(PN * 3).fill(-9999), pCol = new Float32Array(PN * 3);
const pVel = new Float32Array(PN * 3), pLife = new Float32Array(PN), pMax = new Float32Array(PN), pGrav = new Float32Array(PN), pBase = new Float32Array(PN * 3);
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.32, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
points.frustumCulled = false; points.renderOrder = 3;
scene.add(points);
let pNext = 0;
function emit(x, y, z, n, o = {}) {
  const cols = (o.colors || [0xffffff]).map(c => new THREE.Color(c));
  for (let k = 0; k < n; k++) {
    const i = pNext; pNext = (pNext + 1) % PN;
    const a = Math.random() * 6.283, u = Math.random() * 2 - 1, s = (o.speed || 3) * (0.4 + Math.random() * 0.6), r = Math.sqrt(1 - u * u);
    const sp = o.spread || 0.5;
    pPos[i * 3] = x + (Math.random() - 0.5) * sp; pPos[i * 3 + 1] = y + (Math.random() - 0.5) * sp; pPos[i * 3 + 2] = z + (Math.random() - 0.5) * sp;
    pVel[i * 3] = Math.cos(a) * r * s; pVel[i * 3 + 1] = Math.abs(u) * s * (o.upOnly ? 1 : Math.sign(u)) + (o.up || 0); pVel[i * 3 + 2] = Math.sin(a) * r * s;
    pLife[i] = pMax[i] = (o.life || 0.9) * (0.6 + Math.random() * 0.5);
    pGrav[i] = o.gravity ?? 0;
    const c = cols[k % cols.length];
    pBase[i * 3] = c.r; pBase[i * 3 + 1] = c.g; pBase[i * 3 + 2] = c.b;
  }
}
function updateParticles(dt) {
  for (let i = 0; i < PN; i++) {
    if (pLife[i] <= 0) continue;
    pLife[i] -= dt;
    if (pLife[i] <= 0) { pPos[i * 3 + 1] = -9999; pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; continue; }
    pVel[i * 3 + 1] -= pGrav[i] * dt; pVel[i * 3] *= 0.985; pVel[i * 3 + 2] *= 0.985;
    pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    const f = pLife[i] / pMax[i];
    pCol[i * 3] = pBase[i * 3] * f; pCol[i * 3 + 1] = pBase[i * 3 + 1] * f; pCol[i * 3 + 2] = pBase[i * 3 + 2] * f;
  }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
}
const MAGIC = [0xff9fd0, 0xc8a2ff, 0x9be7d8, 0xffe7a0, 0x9fd2ff];
const SPLASH = [0xffffff, 0xbdefff, 0x8fdcff];

/* ---------------- shared materials / geometry ---------------- */
const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.55 }, o));
const sph = new THREE.SphereGeometry(1, 20, 14);
function part(geo, mat, pos, scale, parent, rot) {
  const m = new THREE.Mesh(geo, mat); m.position.set(...pos); if (scale) m.scale.set(...scale); if (rot) m.rotation.set(...rot);
  m.castShadow = true; parent.add(m); return m;
}
const dummy = new THREE.Object3D();

/* ---------------- world-facing registries ---------------- */
const colliders = [];      // {x, z, r, top, bottom, on}
const platforms = [];      // {x0, x1, z0, z1, top}
const shells = [];
const liftables = [];
const interactables = [];  // {pos: () => Vector3, r, label, action, enabled: () => bool}
const pingHooks = [];
const trees = [];
const treeMeshes = [];
const weeds = [], clouds = [];
let H = () => 0;

const camBlockers = [];
function addCameraBlocker(min, max) { camBlockers.push(new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max))); }
function addCollider(x, z, r, top, bottom = -99) { const c = { x, z, r, top, bottom, on: true }; colliders.push(c); return c; }
function addPlatform(p) { platforms.push(p); return p; }
function G(x, z, y) {
  let g = H(x, z);
  for (const p of platforms) if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1 && (y === undefined || y >= p.top - 0.45)) g = Math.max(g, p.top);
  return g;
}

const decor = {
  trees(spots) {
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.22, 1.4, 6), M(0xc09570, { flatShading: true }), spots.length);
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.15, 0), M(0xffffff, { flatShading: true, roughness: 0.8 }), spots.length);
    const cols = [0xffc6de, 0xa8e39a, 0xffd9ec, 0x93d89a, 0xe6c9ff];
    const base = trees.length;
    spots.forEach((s, i) => {
      const sc = s.sc || 0.8 + R() * 0.6, ry = R() * 6;
      trees.push({ x: s.x, h: s.h, z: s.z, sc, ry, f: 1, trunk, crown, i });
      dummy.position.set(s.x, s.h + 0.7 * sc, s.z); dummy.scale.setScalar(sc); dummy.rotation.set(0, ry, 0); dummy.updateMatrix();
      trunk.setMatrixAt(i, dummy.matrix);
      dummy.position.y = s.h + 1.9 * sc; dummy.updateMatrix();
      crown.setMatrixAt(i, dummy.matrix); crown.setColorAt(i, new THREE.Color(s.color || cols[(base + i) % cols.length]));
      addCollider(s.x, s.z, 0.35 * sc, s.h + 3 * sc);
    });
    trunk.castShadow = crown.castShadow = true;
    scene.add(trunk, crown); treeMeshes.push(trunk, crown);
  },
  flowers(spots) {
    const f = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.13, 0), M(0xffffff, { flatShading: true, emissive: 0x332233 }), spots.length);
    const fc = [0xff8fc7, 0xfff07a, 0xb9a0ff, 0xffffff, 0x8fd8ff];
    spots.forEach((s, i) => {
      dummy.position.set(s.x, s.h + 0.15, s.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(0.8 + R() * 0.7); dummy.updateMatrix();
      f.setMatrixAt(i, dummy.matrix); f.setColorAt(i, new THREE.Color(fc[i % fc.length]));
    });
    scene.add(f);
  },
  rocks(spots, color = 0xc9c2d8) {
    const r = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.6, 0), M(color, { flatShading: true }), spots.length);
    spots.forEach((s, i) => {
      dummy.position.set(s.x, s.h + 0.1, s.z); dummy.scale.set(0.6 + R(), 0.4 + R() * 0.5, 0.6 + R()); dummy.rotation.set(R(), R() * 6, R()); dummy.updateMatrix();
      r.setMatrixAt(i, dummy.matrix);
    });
    r.castShadow = true; scene.add(r);
  },
  coral(spots) {
    const c = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.45, 0), M(0xffffff, { flatShading: true, roughness: 0.6, emissive: 0x221122 }), spots.length);
    const cc = [0xff9ab8, 0xffb26b, 0xc5a3ff, 0xff7fa0, 0xffe48a, 0x7fe0d2];
    spots.forEach((s, i) => {
      dummy.position.set(s.x, s.h + 0.2, s.z); dummy.scale.set(0.6 + R() * 1.2, 0.5 + R() * 1.5, 0.6 + R() * 1.2); dummy.rotation.set(0, R() * 6, 0); dummy.updateMatrix();
      c.setMatrixAt(i, dummy.matrix); c.setColorAt(i, new THREE.Color(cc[i % cc.length]));
    });
    scene.add(c);
  },
  seaweed(spots) {
    const geo = new THREE.BoxGeometry(0.14, 1, 0.05); geo.translate(0, 0.5, 0);
    const mats = [0x5fc48a, 0x3fae86, 0x8ed67a].map(c => M(c, { flatShading: true }));
    spots.forEach((s, i) => {
      const m = new THREE.Mesh(geo, mats[i % 3]);
      m.position.set(s.x, s.h, s.z); m.scale.y = 1.2 + R() * 2.2; m.rotation.y = R() * 6; m.userData.ph = R() * 6;
      weeds.push(m); scene.add(m);
    });
  },
  clouds(n = 9) {
    const mat = M(0xffffff, { flatShading: true, roughness: 1, emissive: 0x9a98b0 });
    for (let i = 0; i < n; i++) {
      const g = new THREE.Group();
      for (let k = 0; k < 5; k++) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(3 + R() * 3, 0), mat); s.position.set((k - 2) * 3.5, R() * 1.5, R() * 3); g.add(s); }
      const a = R() * 6.28, d = 70 + R() * 90;
      g.position.set(Math.cos(a) * d, 38 + R() * 25, Math.sin(a) * d);
      clouds.push(g); scene.add(g);
    }
  }
};

/* shells */
const shellMat = M(0xffb3cf, { emissive: 0xff8fb8, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.2 });
const spiralGeo = new THREE.ConeGeometry(0.26, 0.6, 9); spiralGeo.rotateX(Math.PI / 2.4);
const glowMat = new THREE.SpriteMaterial({ map: sparkTex, color: 0xffd6ec, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
const beamTex = (() => {
  const c = document.createElement('canvas'); c.width = 16; c.height = 128;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,1)');
  x.fillStyle = g; x.fillRect(0, 0, 16, 128);
  const h = x.createLinearGradient(0, 0, 16, 0); h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(0.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-out'; x.fillStyle = h; x.fillRect(0, 0, 16, 128);
  return new THREE.CanvasTexture(c);
})();
function addShell(x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  part(spiralGeo, shellMat, [0, 0, 0], null, g);
  part(sph, shellMat, [0, -0.05, -0.18], [0.2, 0.17, 0.17], g);
  const glow = new THREE.Sprite(glowMat); glow.scale.setScalar(1.8); g.add(glow);
  const beam = new THREE.Sprite(new THREE.SpriteMaterial({ map: beamTex, color: 0xffc2e2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  beam.center.set(0.5, 0); beam.scale.set(0.9, 14, 1); g.add(beam);
  g.userData = { baseY: y, ph: shells.length * 1.7, ping: 0, beam, glow };
  scene.add(g); shells.push(g);
  return g;
}

/* liftable objects */
function addLiftable(mesh, r, opts = {}) {
  const o = { mesh, r, carried: false, vy: 0, resting: true, collider: addCollider(mesh.position.x, mesh.position.z, r * 0.9, mesh.position.y + r), onDrop: opts.onDrop, onLift: opts.onLift };
  mesh.castShadow = true; scene.add(mesh); liftables.push(o);
  return o;
}
function addInteractable(o) { interactables.push(Object.assign({ r: 3, enabled: () => true }, o)); return o; }
function onPing(fn) { pingHooks.push(fn); }

/* ---------------- HUD ---------------- */
const $ = (id) => document.getElementById(id);
let toastTimer = 0;
function toast(msg, secs = 4) { $('toast').textContent = msg; $('toast').classList.add('on'); toastTimer = secs; }
const seen = {};
const once = (k, msg, secs) => { if (!seen[k]) { seen[k] = 1; toast(msg, secs); } };
function setObjective(text) { const o = $('obj'); if (!o) return; o.textContent = text || ''; o.classList.toggle('on', !!text); }

// dialogue
const dlg = { lines: null, i: 0, done: null };
function say(lines, done) {
  dlg.lines = lines; dlg.i = 0; dlg.done = done || null;
  $('toast').classList.remove('on'); toastTimer = 0;
  showLine();
}
function showLine() {
  const l = dlg.lines[dlg.i];
  $('dlgWho').textContent = l.who || '';
  $('dlgWho').dataset.who = (l.who || '').toLowerCase().split(' ')[0];
  $('dlgText').textContent = l.text;
  $('dlg').classList.add('on');
}
function advance() {
  if (!dlg.lines) return;
  dlg.i++;
  if (dlg.i >= dlg.lines.length) {
    const d = dlg.done; dlg.lines = null; $('dlg').classList.remove('on');
    if (d) d();
  } else showLine();
}
$('dlg').addEventListener('pointerdown', (e) => { e.preventDefault(); advance(); });

// quest marker
const markerTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#ff8fc4'; x.strokeStyle = '#ffffff'; x.lineWidth = 8;
  x.beginPath(); x.arc(64, 54, 40, 0, 6.283); x.fill(); x.stroke();
  x.beginPath(); x.moveTo(44, 86); x.lineTo(84, 86); x.lineTo(64, 122); x.closePath(); x.fill();
  x.fillStyle = '#fff'; x.font = 'bold 64px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('!', 64, 58);
  return new THREE.CanvasTexture(c);
})();
const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTex, depthTest: false, transparent: true, fog: false }));
marker.scale.set(1.3, 1.3, 1); marker.renderOrder = 10; marker.visible = false; scene.add(marker);
let markerTarget = null;
function setMarker(v) { markerTarget = v; marker.visible = !!v; }

/* ---------------- build the world ---------------- */
const api = {
  THREE, scene, camera, R, rng, clamp, lerp, smooth, damp, M, sph, part, emit, MAGIC, SPLASH, sparkTex,
  addCollider, addCameraBlocker, addPlatform, addShell, addLiftable, addInteractable, onPing, decor,
  toast, once, setObjective, say, setMarker,
  get P() { return P; }, get G() { return G; }, PIVOT_H,
  get talking() { return !!dlg.lines; }
};
const W = createWorld(api);
H = W.H;
document.title = W.title || document.title;
if ($('title')) $('title').innerHTML = `UniQuest<small>${W.subtitle || ''}</small>`;

/* terrain mesh */
{
  const SIZE = W.size || 180, SEG = W.segments || 220;
  const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = H(x, z);
    p.setY(i, h);
    W.colorAt(x, z, h, c);
    const j = (R() - 0.5) * 0.04;
    col[i * 3] = c.r + j; col[i * 3 + 1] = c.g + j; col[i * 3 + 2] = c.b + j;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const t = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  t.receiveShadow = true;
  scene.add(t);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), M(0xcbbf98, { roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -9.6;
  scene.add(floor);
}

/* ---------------- the unicorn ---------------- */
const root = new THREE.Group(), yawG = new THREE.Group(), pivot = new THREE.Group();
root.add(yawG); yawG.add(pivot); pivot.position.y = PIVOT_H; pivot.rotation.order = 'YXZ';
scene.add(root);
const coat = M(0xfffafd, { roughness: 0.45 });
part(sph, coat, [0, 0, 0], [0.5, 0.5, 0.9], pivot);
part(new THREE.CylinderGeometry(0.2, 0.28, 0.75, 14), coat, [0, 0.5, 0.78], null, pivot, [0.75, 0, 0]);
const head = new THREE.Group(); head.position.set(0, 0.95, 1.15); pivot.add(head);
part(sph, coat, [0, 0, 0], [0.3, 0.31, 0.42], head);
part(sph, coat, [0, -0.11, 0.3], [0.23, 0.2, 0.26], head);
part(sph, M(0xffc9dc), [0, -0.13, 0.52], [0.09, 0.05, 0.04], head);
const eyeMat = M(0x2a2140, { roughness: 0.2 }), shine = M(0xffffff, { emissive: 0xffffff });
for (const s of [-1, 1]) {
  part(sph, eyeMat, [s * 0.22, 0.06, 0.18], [0.06, 0.075, 0.06], head);
  part(sph, shine, [s * 0.255, 0.09, 0.215], [0.018, 0.018, 0.018], head);
  part(new THREE.ConeGeometry(0.08, 0.22, 8), coat, [s * 0.15, 0.3, -0.1], null, head, [-0.2, 0, s * 0.25]);
  part(sph, M(0xffd6e6), [s * 0.18, -0.06, 0.22], [0.06, 0.035, 0.04], head);
}
const hornMat = M(0xffe2a6, { emissive: 0xffc46b, emissiveIntensity: 0.35, metalness: 0.35, roughness: 0.3 });
const horn = part(new THREE.ConeGeometry(0.08, 0.78, 12), hornMat, [0, 0.5, 0.2], null, head, [0.42, 0, 0]);
const maneMats = [0xff9fd0, 0xc8a2ff, 0x9be7d8, 0x9fd2ff, 0xffd59f].map(c => M(c, { roughness: 0.6 }));
const mane = [];
[[0, 1.27, 1.02, 0.16], [0.03, 1.12, 0.86, 0.17], [0.05, 0.95, 0.72, 0.17], [0.06, 0.78, 0.6, 0.16], [0.06, 0.6, 0.5, 0.14]]
  .forEach(([x, y, z, r], i) => mane.push(part(sph, maneMats[i], [x, y, z], [r * 0.8, r, r * 1.1], pivot)));
const hoofMat = M(0xc9b6ff, { roughness: 0.35, metalness: 0.2 });
const legs = [];
for (const [x, z, off] of [[-0.27, 0.55, 0], [0.27, 0.55, Math.PI], [-0.27, -0.55, Math.PI], [0.27, -0.55, 0]]) {
  const g = new THREE.Group(); g.position.set(x, -0.28, z); pivot.add(g);
  part(new THREE.CylinderGeometry(0.095, 0.08, 0.78, 10), coat, [0, -0.39, 0], null, g);
  part(new THREE.CylinderGeometry(0.1, 0.115, 0.12, 10), hoofMat, [0, -0.81, 0], null, g);
  g.userData = { off, front: z > 0 };
  legs.push(g);
}
const landTail = new THREE.Group(); landTail.position.set(0, 0.25, -0.85); pivot.add(landTail);
[[0, 0, 0, 0.16], [0, -0.15, -0.2, 0.17], [0, -0.38, -0.32, 0.16], [0, -0.62, -0.36, 0.13]]
  .forEach(([x, y, z, r], i) => part(sph, maneMats[(i + 1) % 5], [x, y, z], [r * 0.8, r * 1.1, r], landTail));
const tailRoot = new THREE.Group(); tailRoot.position.set(0, -0.05, -0.62); pivot.add(tailRoot); tailRoot.scale.setScalar(0.001);
const tailMats = [], tailSegs = [];
{
  let parent = tailRoot;
  [0.42, 0.34, 0.26, 0.18].forEach((r, i) => {
    const j = new THREE.Group(); j.position.z = i === 0 ? 0 : -0.36; parent.add(j);
    const mat = M(0x6fd6d0, { metalness: 0.45, roughness: 0.25 }); tailMats.push(mat);
    part(sph, mat, [0, 0, -0.18], [r * 1.05, r * 0.85, 0.3], j);
    tailSegs.push(j); parent = j;
  });
  const finMat = M(0xd9c2ff, { metalness: 0.3, roughness: 0.3, transparent: true, opacity: 0.9 });
  const fin = new THREE.Group(); fin.position.z = -0.34; parent.add(fin);
  for (const s of [-1, 1]) part(sph, finMat, [s * 0.2, 0, -0.14], [0.34, 0.035, 0.2], fin, [0, s * 0.6, 0]);
}
// Pip the starfish sidekick, riding behind the horn
let pip = null;
if (W.pip) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2 + Math.PI / 2, rr = i % 2 ? 0.07 : 0.17;
    if (i === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 });
  geo.center();
  pip = new THREE.Group(); pip.position.set(0.16, 1.36, 0.8); pivot.add(pip);
  const star = part(geo, M(0xffd36e, { emissive: 0xffb84d, emissiveIntensity: 0.25, roughness: 0.4 }), [0, 0, 0], null, pip, [0, -0.6, 0]);
  for (const s of [-1, 1]) part(sph, eyeMat, [s * 0.04, 0.03, 0.06], [0.018, 0.024, 0.012], star);
  part(sph, M(0xff7fae), [0, -0.025, 0.06], [0.025, 0.012, 0.01], star);
}

/* ping ring + water shadow */
const pingRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 72), new THREE.MeshBasicMaterial({ color: 0xffc8f0, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
pingRing.rotation.x = -Math.PI / 2; pingRing.renderOrder = 5; pingRing.visible = false; scene.add(pingRing);
let pingT = 0, pingCool = 0;
const PING_R = 26;
const blobTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(35,25,85,0.9)'); g.addColorStop(0.6, 'rgba(35,25,85,0.6)'); g.addColorStop(1, 'rgba(40,30,90,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = 'rgba(255,255,255,0.7)'; x.lineWidth = 4; x.beginPath(); x.arc(64, 64, 52, 0, 6.283); x.stroke();
  return new THREE.CanvasTexture(c);
})();
const blob = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, fog: false }));
blob.rotation.x = -Math.PI / 2; blob.renderOrder = 4; blob.visible = false;
scene.add(blob);

/* ---------------- input ---------------- */
const keys = {};
let jumpQueued = false, hornQueued = false, tJump = false, tDive = false;
const stick = { id: null, x: 0, y: 0, sx: 0, sy: 0, cx: 0, cy: 0 };
addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) { keys[e.code] = true; return; }
  if (dlg.lines && ['Space', 'KeyE', 'KeyF', 'Enter'].includes(e.code)) { advance(); keys[e.code] = true; return; }
  if (e.code === 'Space' && !keys.Space) jumpQueued = true;
  if ((e.code === 'KeyE' || e.code === 'KeyF') && !keys[e.code]) hornQueued = true;
  keys[e.code] = true;
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
document.body.classList.toggle('touch', isTouch);
const zone = $('stickZone'), base = $('stickBase'), knob = $('stickKnob');
zone.addEventListener('pointerdown', (e) => {
  if (stick.id !== null) return;
  stick.id = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch (_) {}
  const r = zone.getBoundingClientRect();
  stick.cx = e.clientX; stick.cy = e.clientY;
  base.style.left = (e.clientX - r.left) + 'px'; base.style.top = (e.clientY - r.top) + 'px'; base.classList.add('on');
});
zone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stick.id) return;
  let dx = (e.clientX - stick.cx) / 55, dy = (e.clientY - stick.cy) / 55;
  const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
  stick.x = dx; stick.y = -dy;
  knob.style.transform = `translate(${dx * 40}px, ${dy * 40}px)`;
});
const endStick = (e) => { if (e.pointerId !== stick.id) return; stick.id = null; stick.x = stick.y = 0; knob.style.transform = ''; base.classList.remove('on'); };
zone.addEventListener('pointerup', endStick); zone.addEventListener('pointercancel', endStick);
function holdBtn(el, set) {
  el.addEventListener("pointerdown", (e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (_) {} set(true); el.classList.add('down'); });
  const up = () => { set(false); el.classList.remove('down'); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
holdBtn($('bJump'), (v) => { if (v && dlg.lines) { advance(); return; } if (v && !tJump) jumpQueued = true; tJump = v; });
holdBtn($('bDive'), (v) => { tDive = v; });
holdBtn($('bHorn'), (v) => { if (v) { if (dlg.lines) advance(); else hornQueued = true; } });

const cam = { yaw: 0, pitch: 0.32, dist: 8, lastDrag: -10 };
const drags = new Map();
renderer.domElement.addEventListener('pointerdown', (e) => { drags.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { renderer.domElement.setPointerCapture(e.pointerId); } catch (_) {} });
renderer.domElement.addEventListener('pointermove', (e) => {
  const d = drags.get(e.pointerId); if (!d) return;
  cam.yaw -= (e.clientX - d.x) * 0.006; cam.pitch = clamp(cam.pitch + (e.clientY - d.y) * 0.004, -0.35, 1.2);
  d.x = e.clientX; d.y = e.clientY; cam.lastDrag = clock.elapsedTime;
});
const endDrag = (e) => drags.delete(e.pointerId);
renderer.domElement.addEventListener('pointerup', endDrag); renderer.domElement.addEventListener('pointercancel', endDrag);
renderer.domElement.addEventListener('wheel', (e) => { cam.dist = clamp(cam.dist + e.deltaY * 0.01, 4, 16); }, { passive: true });

const latch = { on: false, a: 0, yaw: 0 };
function smoothStick(dt) {
  // touch moves arrive unevenly and wobble by a pixel or two; filter them so her heading (and the camera) stays steady
  const l = Math.hypot(stick.x, stick.y);
  const k = l < 0.12 ? 0 : (l - 0.12) / (0.88 * l);
  stick.sx = damp(stick.sx, stick.x * k, 14, dt); stick.sy = damp(stick.sy, stick.y * k, 14, dt);
  if (Math.abs(stick.sx) < 0.002 && Math.abs(stick.sy) < 0.002 && l === 0) stick.sx = stick.sy = 0;
}
function readInput() {
  if (dlg.lines) return { x: 0, z: 0, mag: 0, jump: false, dive: false };
  let ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.sx;
  let iy = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + stick.sy;
  const l = Math.hypot(ix, iy); if (l > 1) { ix /= l; iy /= l; }
  // keep the steering angle while the input direction holds, so the camera can swing without bending her path
  if (l < 0.15) latch.on = false;
  else {
    const a = Math.atan2(ix, iy);
    if (!latch.on || Math.abs(wrapA(a - latch.a)) > 0.45) { latch.on = true; latch.yaw = cam.yaw; }
    latch.a = a;
  }
  const yaw = latch.on ? latch.yaw : cam.yaw;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  return {
    x: rx * ix + fx * iy, z: rz * ix + fz * iy, mag: Math.min(1, l),
    jump: !!(keys.Space || tJump), dive: !!(keys.ShiftLeft || keys.ShiftRight || keys.KeyC || tDive)
  };
}

/* ---------------- player physics ---------------- */
const P = {
  pos: new THREE.Vector3(W.start.x, 0, W.start.z), vel: new THREE.Vector3(),
  mode: 'land', onGround: true, facing: W.start.facing, form: 0, morph: 0, pitch: 0, gallop: 0, squash: 0, kick: 0
};
P.pos.y = G(P.pos.x, P.pos.z);
cam.yaw = P.facing + Math.PI + (W.startCamOffset || 0);

function blocked(x, z, y) {
  for (const c of colliders) {
    if (!c.on || y >= c.top - 0.05 || y + 1.8 < c.bottom) continue;
    const rr = c.r + 0.45, dn = Math.hypot(x - c.x, z - c.z);
    if (dn < rr) { const dc = Math.hypot(P.pos.x - c.x, P.pos.z - c.z); if (dc >= rr || dn < dc) return true; }
  }
  return false;
}
function canGo(x, z) {
  if (Math.hypot(x, z) > (W.bounds || 84)) return false;
  if (blocked(x, z, P.pos.y)) return false;
  const gN = G(x, z, P.pos.y), gO = G(P.pos.x, P.pos.z, P.pos.y);
  const d = Math.hypot(x - P.pos.x, z - P.pos.z) || 1e-6;
  if ((gN - gO) / d < 1.8) return true;
  const ref = P.mode === 'swim' ? P.pos.y + 0.9 : P.pos.y + (P.onGround ? 0.05 : 0.1);
  return gN < ref;
}
function moveXZ(dt) {
  const nx = P.pos.x + P.vel.x * dt, nz = P.pos.z + P.vel.z * dt;
  if (canGo(nx, nz)) { P.pos.x = nx; P.pos.z = nz; return; }
  if (canGo(nx, P.pos.z)) { P.pos.x = nx; P.vel.z *= 0.5; return; }
  if (canGo(P.pos.x, nz)) { P.pos.z = nz; P.vel.x *= 0.5; return; }
  P.vel.x *= 0.2; P.vel.z *= 0.2;
}
function setFormLabel() { $('form').textContent = P.form ? 'Mermaid form' : 'Unicorn'; $('form').dataset.f = P.form; }
function setForm(f) {
  if (P.form === f) return;
  P.form = f; P.squash = 1;
  emit(P.pos.x, P.pos.y + PIVOT_H, P.pos.z, 46, { colors: MAGIC, speed: 4, life: 0.9, spread: 1.2 });
  setFormLabel();
  if (f && !W.quietHints) once('sea', isTouch ? 'Hold Dive to swim down, hold Jump to swim up' : 'Hold Shift to dive, hold Space to swim up', 5);
}
function splash(n = 30, s = 4) { emit(P.pos.x, 0.1, P.pos.z, n, { colors: SPLASH, speed: s, up: 3, gravity: 14, life: 0.9, spread: 0.8, upOnly: true }); }
function leap() {
  P.mode = 'leap'; P.onGround = false;
  const hs = Math.hypot(P.vel.x, P.vel.z);
  let dx = Math.sin(P.facing), dz = Math.cos(P.facing);
  if (hs > 0.5) { dx = P.vel.x / hs; dz = P.vel.z / hs; }
  const s = Math.max(hs * 1.2, 6);
  P.vel.set(dx * s, 17.5, dz * s);
  splash(40, 5);
}

function step(dt, inp, jumpPressed) {
  const tx = inp.x * inp.mag, tz = inp.z * inp.mag;
  const moving = inp.mag > 0.1;
  const slow = carried ? 0.85 : 1;
  if (P.mode === 'land') {
    const g0 = G(P.pos.x, P.pos.z, P.pos.y);
    const shallow = g0 < -0.1;
    const sp = (shallow ? 4.2 : 7.5) * slow;
    const k = P.onGround ? 10 : 2.5;
    P.vel.x = damp(P.vel.x, tx * sp, k, dt); P.vel.z = damp(P.vel.z, tz * sp, k, dt);
    if (moving) P.facing = angDamp(P.facing, Math.atan2(tx, tz), 10, dt);
    moveXZ(dt);
    if (P.onGround && jumpPressed) { P.vel.y = 9; P.onGround = false; emit(P.pos.x, P.pos.y + 0.1, P.pos.z, 10, { colors: shallow ? SPLASH : [0xfff3d6], speed: 1.5, life: 0.5 }); }
    const g = G(P.pos.x, P.pos.z, P.pos.y);
    if (P.onGround) { if (P.pos.y - g < 0.35) P.pos.y = g; else { P.onGround = false; P.vel.y = 0; } }
    if (!P.onGround) {
      P.vel.y -= 25 * dt; P.pos.y += P.vel.y * dt;
      const g2 = G(P.pos.x, P.pos.z, P.pos.y - P.vel.y * dt);
      if (P.pos.y <= g2) { P.pos.y = g2; P.onGround = true; P.vel.y = 0; emit(P.pos.x, g2 + 0.1, P.pos.z, 8, { colors: [0xfff3d6], speed: 1.2, life: 0.4 }); }
    }
    if (shallow && P.onGround && Math.hypot(P.vel.x, P.vel.z) > 1 && Math.random() < 0.3) emit(P.pos.x, 0.05, P.pos.z, 2, { colors: SPLASH, speed: 1.5, up: 1.5, gravity: 10, life: 0.5, upOnly: true });
    const gw = G(P.pos.x, P.pos.z, P.pos.y);
    if (gw < TO_SEA && P.pos.y < -0.2) { P.mode = 'swim'; P.onGround = false; P.vel.y = Math.min(P.vel.y, 0) * 0.4; splash(30, 4); setForm(1); }
  } else if (P.mode === 'swim') {
    const sp = 9 * slow;
    P.vel.x = damp(P.vel.x, tx * sp, 3.5, dt); P.vel.z = damp(P.vel.z, tz * sp, 3.5, dt);
    if (moving) P.facing = angDamp(P.facing, Math.atan2(tx, tz), 6, dt);
    const atSurface = P.pos.y > SURF - 0.45;
    if (jumpPressed && atSurface) { leap(); return; }
    let tvy;
    if (inp.dive) tvy = -6; else if (inp.jump && !atSurface) tvy = 6.5; else tvy = clamp((SURF - P.pos.y) * 2, -4, 2.5);
    P.vel.y = damp(P.vel.y, tvy, 4, dt);
    moveXZ(dt);
    P.pos.y += P.vel.y * dt;
    if (P.pos.y > SURF + 0.05) {
      if (P.vel.y > 4.5 && inp.jump) { P.pos.y = SURF; leap(); return; }
      P.pos.y = SURF + 0.05; P.vel.y = Math.min(P.vel.y, 0);
    }
    const g = H(P.pos.x, P.pos.z);
    if (P.pos.y < g - 0.9) { P.pos.y = g - 0.9; P.vel.y = Math.max(P.vel.y, 0); }
    if (P.pos.y < SURF - 0.6) {
      if (!W.quietHints) once('leap', 'Swim fast and Jump at the surface for a dolphin leap!', 5);
      if (Math.random() < 0.08) emit(P.pos.x, P.pos.y + PIVOT_H + 0.3, P.pos.z, 1, { colors: [0xdff6ff], speed: 0.3, up: 1.5, life: 1.6, spread: 0.6 });
    }
    if (g > TO_LAND) { P.mode = 'land'; P.onGround = true; P.vel.y = 0; P.pos.y = Math.max(P.pos.y, g); setForm(0); splash(16, 3); }
  } else {
    P.vel.y -= 18 * dt;
    P.vel.x = damp(P.vel.x, P.vel.x + tx * 4, 1.5, dt); P.vel.z = damp(P.vel.z, P.vel.z + tz * 4, 1.5, dt);
    const hs = Math.hypot(P.vel.x, P.vel.z); if (hs > 12) { P.vel.x *= 12 / hs; P.vel.z *= 12 / hs; }
    if (hs > 0.5) P.facing = angDamp(P.facing, Math.atan2(P.vel.x, P.vel.z), 6, dt);
    moveXZ(dt);
    const yPrev = P.pos.y;
    P.pos.y += P.vel.y * dt;
    const g = G(P.pos.x, P.pos.z, yPrev);
    if (P.vel.y < 0 && P.pos.y < SURF && g < TO_SEA) { P.mode = 'swim'; P.vel.y *= 0.35; splash(45, 5); }
    else if (P.pos.y <= g) {
      P.pos.y = g; P.mode = 'land'; P.onGround = true; P.vel.y = 0; setForm(0);
      if (W.onLeapLand) W.onLeapLand(g);
    }
  }
}

/* ---------------- horn ---------------- */
let carried = null;
const fwd = new THREE.Vector3();
function bodyPos(v = new THREE.Vector3()) { return v.set(P.pos.x, P.pos.y + PIVOT_H, P.pos.z); }
function hornContext() {
  if (carried) return { label: 'Drop', kind: 'drop' };
  const b = bodyPos();
  let best = null, bd = Infinity;
  for (const it of interactables) {
    if (!it.enabled()) continue;
    const d = it.pos().distanceTo(b);
    if (d < it.r && d < bd) { bd = d; best = { label: it.label, kind: 'act', it }; }
  }
  if (best) return best;
  for (const o of liftables) {
    const d = o.mesh.position.distanceTo(b);
    if (d < o.r + 2.4 && d < bd) { bd = d; best = { label: 'Lift', kind: 'lift', o }; }
  }
  return best || { label: 'Ping', kind: 'ping' };
}
function useHorn() {
  const ctx = hornContext();
  const hp = horn.getWorldPosition(new THREE.Vector3());
  emit(hp.x, hp.y + 0.3, hp.z, 14, { colors: MAGIC, speed: 2, life: 0.6, spread: 0.3 });
  if (ctx.kind === 'drop') {
    const o = carried; carried = null;
    o.carried = false; o.resting = false; o.vy = 0;
    emit(o.mesh.position.x, o.mesh.position.y, o.mesh.position.z, 30, { colors: MAGIC, speed: 3, life: 0.8, spread: o.r });
  } else if (ctx.kind === 'lift') {
    carried = ctx.o; carried.carried = true; carried.resting = false; carried.collider.on = false;
    emit(carried.mesh.position.x, carried.mesh.position.y, carried.mesh.position.z, 40, { colors: MAGIC, speed: 3, life: 0.9, spread: carried.r * 1.5 });
    if (carried.onLift) carried.onLift();
    if (!W.quietHints) once('lift', 'Lifted! Move to carry it, press the horn again to drop it.', 4);
  } else if (ctx.kind === 'act') {
    ctx.it.action();
  } else if (pingCool <= 0) {
    pingT = 0.001; pingCool = 1.1; seen.horn = 1;
    const b = bodyPos();
    pingRing.position.set(b.x, b.y - 0.6, b.z); pingRing.visible = true;
    let n = 0;
    for (const s of shells) if (s.visible && s.position.distanceTo(b) < PING_R) { s.userData.ping = 6; n++; }
    pingHooks.forEach(fn => fn(b, PING_R));
    if (!W.quietHints) toast(n ? `Ping! ${n} shell${n > 1 ? 's' : ''} nearby` : 'Ping! Nothing shiny nearby…', 2.2);
  }
}
function updateLiftables(dt, t) {
  for (const o of liftables) {
    const m = o.mesh;
    if (o.carried) {
      fwd.set(Math.sin(P.facing), 0, Math.cos(P.facing));
      const tx = P.pos.x + fwd.x * (o.r + 1.4), tz = P.pos.z + fwd.z * (o.r + 1.4);
      const ty = P.pos.y + PIVOT_H + 0.9 + o.r * 0.5 + Math.sin(t * 3) * 0.12;
      m.position.x = damp(m.position.x, tx, 10, dt); m.position.z = damp(m.position.z, tz, 10, dt); m.position.y = damp(m.position.y, ty, 8, dt);
      m.rotation.y += dt * 0.8;
      if (Math.random() < 0.4) emit(m.position.x, m.position.y - o.r * 0.6, m.position.z, 1, { colors: MAGIC, speed: 0.6, life: 0.7, spread: o.r });
    } else if (!o.resting) {
      const rest = H(m.position.x, m.position.z) + o.r * 0.7;
      const inWater = m.position.y < 0;
      o.vy -= (inWater ? 6 : 22) * dt;
      if (inWater) o.vy = Math.max(o.vy, -3);
      const was = m.position.y;
      m.position.y += o.vy * dt;
      if (was >= 0 && m.position.y < 0) emit(m.position.x, 0.1, m.position.z, 25, { colors: SPLASH, speed: 4, up: 3, gravity: 14, life: 0.8, upOnly: true, spread: o.r });
      if (m.position.y <= rest) {
        m.position.y = rest; o.resting = true; o.vy = 0;
        Object.assign(o.collider, { x: m.position.x, z: m.position.z, top: rest + o.r * 0.9, on: true });
        emit(m.position.x, rest - o.r * 0.5, m.position.z, 14, { colors: inWater ? SPLASH : [0xfff3d6], speed: 2, life: 0.6, spread: o.r });
        if (o.onDrop) o.onDrop(o);
      }
    }
  }
}

/* ---------------- model animation ---------------- */
function animateModel(dt, t) {
  root.position.copy(P.pos);
  yawG.rotation.y = P.facing;
  const hs = Math.hypot(P.vel.x, P.vel.z);
  const pt = P.mode === 'land' ? 0 : clamp(Math.atan2(P.vel.y, hs + 0.5), P.mode === 'leap' ? -1.2 : -0.9, P.mode === 'leap' ? 1.2 : 0.9);
  P.pitch = damp(P.pitch, pt, 8, dt);
  pivot.rotation.x = -P.pitch;
  P.morph = clamp(P.morph + (P.form ? 1 : -1) * dt * 3, 0, 1);
  const m = P.morph, inv = Math.max(0.001, 1 - m);
  legs.forEach(l => l.scale.setScalar(inv));
  landTail.scale.setScalar(inv);
  tailRoot.scale.setScalar(Math.max(0.001, m));
  P.squash = Math.max(0, P.squash - dt * 2.5);
  const sq = Math.sin(P.squash * Math.PI) * 0.18;
  pivot.scale.set(1 + sq, 1 - sq * 0.6, 1 + sq);
  const run = Math.min(1, hs / 6);
  P.gallop += hs * dt * 1.6;
  pivot.position.y = PIVOT_H + (P.mode === 'land' && P.onGround ? (0.5 - 0.5 * Math.cos(2 * P.gallop)) * 0.045 * run : 0) + Math.sin(t * 2) * 0.012;
  legs.forEach(l => {
    const r = P.mode === 'land' && !P.onGround ? (l.userData.front ? -0.9 : 0.6) : Math.sin(P.gallop + l.userData.off) * 0.65 * run;
    l.rotation.x = damp(l.rotation.x, r, 18, dt);
  });
  head.rotation.x = Math.sin(P.gallop * 2) * 0.05 * run + (P.mode === 'swim' ? -0.15 : 0);
  landTail.rotation.y = Math.sin(t * 3) * 0.25; landTail.rotation.x = 0.25 + run * 0.35;
  mane.forEach((s, i) => { s.position.x = 0.04 + Math.sin(t * 4 + i) * 0.015 * (1 + run * 2); });
  const swimSp = Math.hypot(hs, P.vel.y);
  const amp = 0.18 + 0.32 * Math.min(1, swimSp / 8), freq = P.mode === 'leap' ? 3 : 2 + 5 * Math.min(1, swimSp / 8);
  P.kick += dt * freq;
  tailSegs.forEach((s, i) => { s.rotation.x = Math.sin(P.kick - i * 0.9) * amp * (0.5 + i * 0.3); });
  tailMats.forEach((mt, i) => mt.color.setHSL(0.48 + 0.1 * Math.sin(t * 1.4 + i * 0.8), 0.6, 0.64));
  hornMat.emissiveIntensity = (carried ? 0.9 : 0.3) + Math.sin(t * 3) * 0.12;
  if (pip) { pip.position.y = 1.36 + Math.abs(Math.sin(t * 4)) * 0.04; pip.rotation.z = Math.sin(t * 2.5) * 0.25; }
  if (Math.random() < (carried ? 0.4 : 0.06)) {
    const hp = horn.getWorldPosition(new THREE.Vector3());
    emit(hp.x, hp.y + 0.2, hp.z, 1, { colors: MAGIC, speed: 0.4, up: 0.4, life: 0.8, spread: 0.2 });
  }
}

/* ---------------- camera helpers ---------------- */
const _tp = new THREE.Vector3(), _ab = new THREE.Vector3(), _ap = new THREE.Vector3();
function distToView(a, b, p) {
  _ab.subVectors(b, a); _ap.subVectors(p, a);
  const t = clamp(_ap.dot(_ab) / _ab.lengthSq(), 0, 1);
  return _ap.sub(_ab.multiplyScalar(t)).length();
}
function updateTrees(dt, a, b) {
  const dirty = new Set();
  for (const tr of trees) {
    let block = false;
    for (const hy of [0.7, 1.9, 2.9]) {
      _tp.set(tr.x, tr.h + hy * tr.sc, tr.z);
      if (distToView(a, b, _tp) < 1.2 * tr.sc + 0.6) { block = true; break; }
    }
    const goal = block ? 0 : 1;
    let f = damp(tr.f, goal, 12, dt);
    if (Math.abs(f - goal) < 0.01) f = goal;
    if (f === tr.f) continue;
    tr.f = f;
    const k = Math.max(0.0001, f) * tr.sc;
    dummy.rotation.set(0, tr.ry, 0); dummy.scale.setScalar(k);
    dummy.position.set(tr.x, tr.h + 0.7 * tr.sc, tr.z); dummy.updateMatrix(); tr.trunk.setMatrixAt(tr.i, dummy.matrix);
    dummy.position.y = tr.h + 1.9 * tr.sc; dummy.updateMatrix(); tr.crown.setMatrixAt(tr.i, dummy.matrix);
    dirty.add(tr.trunk); dirty.add(tr.crown);
  }
  dirty.forEach(m => { m.instanceMatrix.needsUpdate = true; });
}

/* ---------------- loop ---------------- */
const clock = new THREE.Clock();
const LZ = new THREE.Vector3(25, 45, 18).normalize(), LX = new THREE.Vector3(0, 1, 0).cross(LZ).normalize(), LY = new THREE.Vector3().crossVectors(LZ, LX);
const TEXEL = 28 / 1024, _sp = new THREE.Vector3();
const camTarget = new THREE.Vector3(), camWant = new THREE.Vector3(), _ray = new THREE.Ray(), _hit = new THREE.Vector3();
let camDrop = 0, camY = null, camFace = P.facing, wasUnder = false, found = 0, lastCtx = '';
camera.position.set(P.pos.x + Math.sin(cam.yaw) * 8, P.pos.y + 4, P.pos.z + Math.cos(cam.yaw) * 8);
setFormLabel();
$('count').textContent = `0 / ${shells.length}`;
if (W.intro) W.intro(); else toast('Walk into the sea to become a unicorn mermaid!', 6);

let lastNow = -1;
const perf = { n: 0, sum: 0, show: false };
$('title').addEventListener('pointerdown', () => { perf.show = !perf.show; $('fps').style.display = perf.show ? 'block' : 'none'; });
function frame(now) {
  const dt = lastNow < 0 ? 1 / 60 : clamp((now - lastNow) / 1000, 0.001, 0.1);
  lastNow = now;
  clock.getDelta();
  const t = clock.elapsedTime;
  smoothStick(dt);
  const inp = readInput();
  let jp = jumpQueued && !dlg.lines; jumpQueued = false;
  if (hornQueued && !dlg.lines) useHorn();
  hornQueued = false;
  const n = Math.ceil(dt / (1 / 60));
  for (let i = 0; i < n; i++) { step(dt / n, inp, jp); jp = false; }
  animateModel(dt, t);
  updateLiftables(dt, t);
  pingCool -= dt;

  // horn button label
  const ctx = hornContext();
  if (ctx.label !== lastCtx) {
    lastCtx = ctx.label;
    $('bHorn').textContent = ctx.label;
    $('prompt').textContent = `E · ${ctx.label}`;
    $('prompt').classList.toggle('on', ctx.kind !== 'ping');
  }

  // ping ring
  if (pingT > 0) {
    pingT += dt;
    const k = pingT / 0.9;
    pingRing.scale.setScalar(1 + k * PING_R);
    pingRing.material.opacity = Math.max(0, 0.9 * (1 - k));
    if (k >= 1) { pingT = 0; pingRing.visible = false; }
  }

  // shells
  const body = bodyPos();
  for (const s of shells) {
    if (!s.visible) continue;
    const u = s.userData;
    s.rotation.y += dt * 1.5; s.position.y = u.baseY + Math.sin(t * 2 + u.ph) * 0.15;
    if (u.ping > 0) { u.ping -= dt; u.beam.material.opacity = Math.min(1, u.ping) * 0.85; u.glow.scale.setScalar(1.8 + Math.sin(t * 8) * 0.4 + 0.8); }
    else if (u.beam.material.opacity) { u.beam.material.opacity = 0; u.glow.scale.setScalar(1.8); }
    if (s.position.distanceTo(body) < 1.7) {
      s.visible = false; found++;
      emit(s.position.x, s.position.y, s.position.z, 50, { colors: [0xffb3cf, 0xffe7a0, 0xffffff], speed: 4, life: 1 });
      $('count').textContent = `${found} / ${shells.length}`;
      $('shells').classList.remove('pop'); void $('shells').offsetWidth; $('shells').classList.add('pop');
      if (!dlg.lines) toast(found === shells.length ? 'All shells found!' : `Shell found! ${found} of ${shells.length}`, 3);
      if (W.onShell) W.onShell(found, shells.length);
    }
  }
  weeds.forEach(w => { w.rotation.z = Math.sin(t * 1.2 + w.userData.ph) * 0.18; w.rotation.x = Math.cos(t * 0.9 + w.userData.ph) * 0.1; });
  clouds.forEach((c, i) => { c.position.x += dt * (0.6 + i * 0.05); if (c.position.x > 200) c.position.x = -200; });
  if (W.update) W.update(dt, t);
  updateParticles(dt);

  // camera
  const moving = inp.mag > 0.1;
  const hsp = Math.hypot(P.vel.x, P.vel.z);
  camFace = angDamp(camFace, P.facing, 4, dt);
  if (moving && hsp > 1 && t - cam.lastDrag > 1.5 && P.mode !== 'leap') {
    const behind = camFace + Math.PI, off = Math.abs(wrapA(behind - cam.yaw));
    const rate = lerp(1.6, 5, smooth(0.3, 2.0, off)) * smooth(0.03, 0.15, off);
    cam.yaw = angDamp(cam.yaw, behind, rate, dt);
  }
  const airH = (P.mode === 'leap' || (P.mode === 'land' && !P.onGround)) && H(P.pos.x, P.pos.z) < -0.05 ? Math.max(0, P.pos.y) : 0;
  camDrop = damp(camDrop, Math.min(airH * 0.3, 2), 6, dt);
  camY = camY === null ? P.pos.y + PIVOT_H + 0.35 : damp(camY, P.pos.y + PIVOT_H + 0.35 - camDrop, 10, dt);
  camTarget.set(P.pos.x, camY, P.pos.z);
  const cp = Math.cos(cam.pitch);
  camWant.set(camTarget.x + Math.sin(cam.yaw) * cp * cam.dist, camTarget.y + Math.sin(cam.pitch) * cam.dist, camTarget.z + Math.cos(cam.yaw) * cp * cam.dist);
  camWant.y = Math.max(camWant.y, H(camWant.x, camWant.z) + 0.6);
  if (camBlockers.length) {           // pull the camera in front of buildings
    _ray.origin.copy(camTarget); _ray.direction.subVectors(camWant, camTarget);
    let dist = _ray.direction.length(); _ray.direction.normalize();
    for (const bx of camBlockers) if (_ray.intersectBox(bx, _hit)) { const d = _hit.distanceTo(camTarget); if (d < dist) dist = Math.max(1.2, d - 0.4); }
    camWant.copy(camTarget).addScaledVector(_ray.direction, dist);
    if (camera.position.distanceTo(camTarget) > dist + 0.5) camera.position.copy(camWant);
  }
  camera.position.x = camWant.x; camera.position.z = camWant.z;
  camera.position.y = damp(camera.position.y, camWant.y, 9, dt);
  camera.position.y = Math.max(camera.position.y, H(camera.position.x, camera.position.z) + 0.5);
  camera.lookAt(camTarget);
  updateTrees(dt, camera.position, camTarget);

  // shadow on the water
  const gUnder = G(P.pos.x, P.pos.z, P.pos.y), wy = waveH(P.pos.x, P.pos.z, t), height = P.pos.y - wy;
  if (gUnder < -0.05 && height > 0.05 && !(P.mode === 'land' && P.onGround)) {
    blob.visible = true; blob.position.set(P.pos.x, wy + 0.03, P.pos.z);
    blob.scale.setScalar(clamp(1.1 - height * 0.06, 0.55, 1.1));
    blob.material.opacity = clamp(1 - height / 20, 0.6, 1);
  } else blob.visible = false;

  // marker
  if (markerTarget) { marker.position.copy(markerTarget); marker.position.y += 0.4 + Math.abs(Math.sin(t * 3)) * 0.35; }

  const under = camera.position.y < waveH(camera.position.x, camera.position.z, t) - 0.02;
  if (under !== wasUnder) {
    wasUnder = under;
    scene.fog.color.copy(under ? DEEP : SKY); scene.background.copy(under ? DEEP : SKY);
    scene.fog.near = under ? 1 : 70; scene.fog.far = under ? 42 : 260;
    sky.visible = !under;
    document.body.classList.toggle('under', under);
  }
  updateWater(t, P.pos.x, P.pos.z);
  sky.position.copy(camera.position);
  {
    const a = Math.round(P.pos.dot(LX) / TEXEL) * TEXEL, b = Math.round(P.pos.dot(LY) / TEXEL) * TEXEL, c = P.pos.dot(LZ);
    _sp.copy(LX).multiplyScalar(a).addScaledVector(LY, b).addScaledVector(LZ, c);
    sun.target.position.copy(_sp); sun.position.copy(_sp).addScaledVector(LZ, 55);
  }
  perf.n++; perf.sum += dt;
  if (perf.sum > 2) {
    const avg = perf.sum / perf.n;
    if (avg > 1 / 50 && pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); resize(); }
    if (perf.show) $('fps').textContent = `${Math.round(1 / avg)} fps · ${pixelRatio}x`;
    perf.n = 0; perf.sum = 0;
  }
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').classList.remove('on'); }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
function resize() { const w = app.clientWidth, h = app.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);
requestAnimationFrame(frame);

window.__uq = { camera, P, H, G, W, shells, cam, trees, liftables, keys, dlg, get found() { return found; }, get carried() { return carried; }, advance, useHorn };
