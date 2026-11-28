// ============================================================
//  DEAD CUTE: LAST STAND  —  chibi co-op zombie FPS (L4D-style)
//  three.js, landscape mobile + desktop.  Billboard sprites now,
//  drop Tripo GLBs into assets/models/<id>.glb to replace them.
// ============================================================
import * as THREE from '../lib/three.module.min.js';
import { GLTFLoader } from '../lib/GLTFLoader.js';
import * as SkeletonUtils from '../lib/SkeletonUtils.js';
import { MeshoptDecoder } from '../lib/meshopt_decoder.module.js';
import { RoomEnvironment } from '../lib/RoomEnvironment.js';
import { Rig, survivorPose, zombiePose } from './rig.js';
import * as FX from './fx.js';
import { WCFG, ICFG, initWeapons3D, weaponProto, itemProto, cloneWeapon, loadRaw } from './weapons3d.js';
import { SURVIVORS, WEAPONS, ITEMS, INFECTED, DIFFICULTY } from './data.js';
import { initAudio, sfx as sfx0, startAmbience, setTension, setVolume, setMix, loop as sfxLoop, stopLoops, voice, stopVoice, voLen } from './audio.js';
import { STORY, CAST } from './story.js';
import { Peer } from 'peerjs';
function sfx(n, v, r) { sfx0(n, v, r); if (NET.mode === 'host' && G && G.netLive && NET_SFX.has(n)) NET.ev.push({ e: 'sfx', n, v, r }); }

const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 + ((a.y || 0) - (b.y || 0)) ** 2;
const dist2h = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
const TAU = Math.PI * 2;
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

// ---------------- renderer / scene ----------------
const renderer = new THREE.WebGLRenderer({ antialias: !isTouch, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.3 : 1.75));
renderer.setSize(innerWidth, innerHeight, false); renderer.autoClear = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
$('game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const FOG = 0x3b3148;
scene.background = new THREE.Color(FOG);
scene.fog = new THREE.Fog(FOG, 18, 95);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 260);
camera.rotation.order = 'YXZ';
scene.add(camera);
FX.initFX(scene);
// persistent dynamic lights (never added/removed mid-game -> no shader recompiles)
const muzzleLight = new THREE.PointLight(0xffb060, 0, 9, 1.5); camera.add(muzzleLight); muzzleLight.position.set(0.25, -0.15, -0.8);
const botFlashLight = new THREE.PointLight(0xffb060, 0, 8, 1.5); scene.add(botFlashLight);
const expLight = new THREE.PointLight(0xffa040, 0, 24, 1.3); scene.add(expLight);
const fireLights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xff8a30, 0, 15, 1.4); scene.add(l); l.userData.busy = null; return l; });
// first-person weapon layer
const vmScene = new THREE.Scene(); const vmCam = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.01, 20);
vmScene.add(new THREE.HemisphereLight(0xfff0e0, 0x403848, 1.7)); { const d = new THREE.DirectionalLight(0xffe2c0, 1.8); d.position.set(1, 2, 1.5); vmScene.add(d); }
const vmFlashLight = new THREE.PointLight(0xffb050, 0, 2.5, 1.5); vmScene.add(vmFlashLight);
const vmRoot = new THREE.Group(); vmScene.add(vmRoot);
const vmFlash = new THREE.Sprite(new THREE.SpriteMaterial({ map: FX.TEXFX.star, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); vmFlash.visible = false;
const shellGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.022, 6); shellGeo.rotateZ(Math.PI / 2); const shellMat = new THREE.MeshStandardMaterial({ color: 0xd8a93a, metalness: 0.9, roughness: 0.3 });
const shells = []; for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(shellGeo, shellMat); m.visible = false; vmScene.add(m); shells.push({ m, v: new THREE.Vector3(), t: 9 }); }
let vm = { id: null, model: null, dual: null, ready: false, kind: 'rifle' }; let vmSwayX = 0, vmSwayY = 0, lastYaw = 0, lastPitch = 0;
// keep the 3D view filling the whole screen (rotation, app frame resize, fullscreen)
let fitW = 0, fitH = 0;
function fitRenderer(force) {
  const el = $('game'); const w = Math.max(1, el.clientWidth || innerWidth), h = Math.max(1, el.clientHeight || innerHeight);
  if (!force && w === fitW && h === fitH) return; fitW = w; fitH = h;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); vmCam.aspect = w / h; vmCam.updateProjectionMatrix();
}
addEventListener('resize', () => fitRenderer()); addEventListener('orientationchange', () => setTimeout(() => fitRenderer(true), 250));
if (window.visualViewport) visualViewport.addEventListener('resize', () => fitRenderer());
try { new ResizeObserver(() => fitRenderer()).observe($('game')); } catch (e) {}
document.addEventListener('fullscreenchange', () => setTimeout(() => fitRenderer(true), 100)); document.addEventListener('webkitfullscreenchange', () => setTimeout(() => fitRenderer(true), 100));
function toggleFullscreen() {
  const d = document, el = d.documentElement;
  const isFs = d.fullscreenElement || d.webkitFullscreenElement;
  try {
    if (isFs) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else { const req = el.requestFullscreen || el.webkitRequestFullscreen; if (!req) throw 0; const r = req.call(el, { navigationUI: 'hide' }); if (r && r.then) r.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => toast('Full screen is blocked here — open the game link in Safari/Chrome or add it to your Home Screen')); }
  } catch (e) { toast('Full screen is blocked here — open the game link in Safari/Chrome or add it to your Home Screen'); }
}

scene.add(new THREE.HemisphereLight(0xb8a6ff, 0x3a2a22, 1.25));
{ const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55; vmScene.environment = scene.environment; vmScene.environmentIntensity = 0.9; }
const sun = new THREE.DirectionalLight(0xffb070, 1.6); sun.position.set(-30, 40, 20); scene.add(sun);
const flashlight = new THREE.SpotLight(0xfff2d0, 26, 34, 0.42, 0.5, 1.4);
flashlight.position.set(0.25, -0.2, 0); camera.add(flashlight); camera.add(flashlight.target); flashlight.target.position.set(0, -0.1, -1);

// ---------------- textures ----------------
const texLoader = new THREE.TextureLoader();
const TEX = {};
function loadTex(path) {
  if (TEX[path]) return TEX[path];
  const p = new Promise(res => texLoader.load(path, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; res(t); }, undefined, () => res(null)));
  TEX[path] = p; return p;
}
const SPR = {}; // name -> {tex, aspect}
async function preloadSprites() {
  const names = new Set([...SURVIVORS.map(s => s.sprite), ...Object.values(INFECTED).map(z => z.sprite)]);
  const jobs = [...names].map(async n => { const t = await loadTex(`assets/sprites/${n}.png`); SPR[n] = { tex: t, aspect: t ? t.image.width / t.image.height : 0.6 }; });
  const wjobs = Object.values(WEAPONS).map(async w => { const t = await loadTex(`assets/weapons/${w.img}.png`); SPR['w_' + w.img] = { tex: t, aspect: t ? t.image.width / t.image.height : 2 }; });
  const ijobs = Object.values(ITEMS).map(async it => { const t = await loadTex(`assets/items/${it.img}.png`); SPR['i_' + it.img] = { tex: t, aspect: t ? t.image.width / t.image.height : 1 }; });
  let done = 0; const all = [...jobs, ...wjobs, ...ijobs];
  all.forEach(p => p.then(() => { done++; $('loadbar').style.width = (done / all.length * 100) + '%'; }));
  await Promise.all(all);
}
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(rep[0], rep[1]); t.anisotropy = 4; return t;
}

// ---------------- optional GLB models (Tripo) ----------------
const GLB = {}; const gltfLoader = new GLTFLoader(); gltfLoader.setMeshoptDecoder(MeshoptDecoder);

let MODEL_LIST = null, MODEL_URLS = {};
const modelListP = fetch('assets/models/models.json').then(r => r.ok ? r.json() : { available: [] }).then(j => { MODEL_LIST = new Set(j.available || []); MODEL_URLS = j.urls || {}; }).catch(() => { MODEL_LIST = new Set(); });
initWeapons3D(gltfLoader, name => MODEL_URLS[name] || `assets/models/${name}.glb`, modelListP);
async function tryGLB(id) {
  await modelListP; if (!MODEL_LIST.has(id)) return null;
  if (GLB[id] !== undefined) return GLB[id];
  GLB[id] = new Promise(res => gltfLoader.load(MODEL_URLS[id] || `assets/models/${id}.glb`, g => res(g), undefined, () => res(null)));
  return GLB[id];
}

// ============================================================
//  WORLD
// ============================================================
const colliders = []; // {x0,x1,z0,z1,h,y0, id}
const interactables = []; // {pos, kind, data, mesh, label}
const LEVEL_END = -418;
let gate = null, endDoor = null, startDoor = null;
const worldGroup = new THREE.Group(); scene.add(worldGroup);

function addBox(x, y, z, w, h, d, mat, collide = true, castH) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y + h / 2, z); worldGroup.add(m);
  let c = null; if (collide) { c = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0: y, h: y + (castH ?? h), mesh: m }; colliders.push(c); }
  return { mesh: m, col: c };
}
const MAT = {};
function buildMaterials() {
  MAT.asphalt = new THREE.MeshLambertMaterial({ map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#3d3c42'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${Math.random() > .5 ? 255 : 0},${Math.random() > .5 ? 255 : 0},255,${Math.random() * .06})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } g.strokeStyle = 'rgba(20,20,20,.6)'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += rand(-30, 30); y += rand(-30, 30); g.lineTo(x, y); } g.stroke(); } }, [6, 90]) });
  MAT.line = new THREE.MeshBasicMaterial({ color: 0xe8c65a });
  MAT.sidewalk = new THREE.MeshLambertMaterial({ map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#8d8790'; g.fillRect(0, 0, w, h); g.strokeStyle = '#6d6770'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke(); }, [2, 120]) });
  const wins = (base, lit) => canvasTex(256, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let y = 16; y < h; y += 52) for (let x = 14; x < w; x += 48) { const on = Math.random() < lit; g.fillStyle = on ? '#ffd889' : '#2a2638'; g.fillRect(x, y, 26, 32); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, y + 28, 26, 4); } }, [2, 2]);
  MAT.bld = ['#7a5a6e', '#5b6e86', '#8a6a4e', '#6b7b5a', '#83545a', '#5d5a7a'].map(c => new THREE.MeshLambertMaterial({ map: wins(c, 0.18) }));
  MAT.concrete = new THREE.MeshLambertMaterial({ color: 0x8a8480 });
  MAT.dark = new THREE.MeshLambertMaterial({ color: 0x2b2a30 });
  MAT.red = new THREE.MeshLambertMaterial({ color: 0xb8312f });
  MAT.door = new THREE.MeshLambertMaterial({ color: 0xc23a2e, emissive: 0x220000 });
  MAT.sand = new THREE.MeshLambertMaterial({ color: 0xb69b6a });
  MAT.metal = new THREE.MeshLambertMaterial({ color: 0x9aa3ad });
  MAT.fence = new THREE.MeshLambertMaterial({ map: canvasTex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#c9ced6'; g.lineWidth = 3; for (let i = -64; i < 128; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); } }, [16, 2]), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide });
  MAT.glow = new THREE.MeshBasicMaterial({ color: 0xffe39a });
  MAT.tile = new THREE.MeshLambertMaterial({ map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#d9d4cb'; g.fillRect(0, 0, w, h); g.strokeStyle = '#b4ada2'; g.lineWidth = 3; for (let i = 0; i <= w; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }, [8, 8]) });
  MAT.counter = new THREE.MeshLambertMaterial({ color: 0x8a5a3a }); MAT.shelfSide = new THREE.MeshLambertMaterial({ color: 0xc23a2e }); MAT.shelfTop = new THREE.MeshLambertMaterial({ color: 0xe9e4da });
  MAT.products = [0, 1, 2, 3, 4, 5].map(i => new THREE.MeshLambertMaterial({ map: productTex(i) }));
  MAT.glass = new THREE.MeshLambertMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false });
  MAT.shadow = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false });
}
const shadowGeo = new THREE.CircleGeometry(0.5, 16); shadowGeo.rotateX(-Math.PI / 2);

function car(x, z, rot = 0, color) {
  const g = new THREE.Group(); const col = color ?? [0xd64545, 0x3f7cc9, 0xe3c14c, 0x6fbf73, 0xe7e7e7, 0x8e5bc2][(Math.random() * 6) | 0];
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.8, 4.4), new THREE.MeshLambertMaterial({ color: col })); body.position.y = 0.65; g.add(body);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 2.2), new THREE.MeshLambertMaterial({ color: 0x2c3442 })); cab.position.set(0, 1.4, -0.2); g.add(cab);
  const wg = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12); wg.rotateZ(Math.PI / 2);
  [[-1, -1.4], [1, -1.4], [-1, 1.4], [1, 1.4]].forEach(([wx, wz]) => { const w = new THREE.Mesh(wg, MAT.dark); w.position.set(wx * 1.0, 0.38, wz); g.add(w); });
  g.position.set(x, 0, z); g.rotation.y = rot; worldGroup.add(g);
  const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot)); const hw = (2.1 * c + 4.4 * s) / 2, hd = (2.1 * s + 4.4 * c) / 2;
  const cc = { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, y0: 0, h: 1.75, mesh: g }; colliders.push(cc); return { g, col: cc };
}
function sandbags(x, z, w, rot = 0) { const b = addBox(x, 0, z, rot ? 1 : w, 0.9, rot ? w : 1, MAT.sand); return b; }
function lamp(x, z, light) {
  addBox(x, 0, z, 0.25, 6, 0.25, MAT.dark, true);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 8), MAT.glow); bulb.position.set(x + (x > 0 ? -0.8 : 0.8), 6, z); worldGroup.add(bulb);
  if (light) { const pl = new THREE.PointLight(0xffc070, 18, 18, 1.6); pl.position.copy(bulb.position); pl.position.y -= 0.5; worldGroup.add(pl); }
}
function room(z0, z1, doorSide) { // safe room spanning z0 (near street) .. z1
  const zc = (z0 + z1) / 2, len = Math.abs(z1 - z0);
  addBox(-6.2, 0, zc, 0.4, 4, len, MAT.concrete); addBox(6.2, 0, zc, 0.4, 4, len, MAT.concrete);
  addBox(0, 0, z1, 12.8, 4, 0.4, MAT.concrete);
  addBox(-3.8, 0, z0, 4.8, 4, 0.4, MAT.concrete); addBox(3.8, 0, z0, 4.8, 4, 0.4, MAT.concrete); addBox(0, 2.8, z0, 2.8, 1.2, 0.4, MAT.concrete, false);
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.2, len), MAT.concrete); ceil.position.set(0, 4.1, zc); worldGroup.add(ceil);
  const pl = new THREE.PointLight(0xffe2b0, 14, 14, 1.4); pl.position.set(0, 3.6, zc); worldGroup.add(pl);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), MAT.glow); bulb.position.set(0, 3.8, zc); worldGroup.add(bulb);
  const door = addBox(0, 0, z0, 2.8, 2.8, 0.25, MAT.door);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#c23a2e'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.fillText('SAFE ROOM', w / 2, 46); }) }));
  sign.position.set(0, 3.4, z0 + (doorSide > 0 ? 0.22 : -0.22)); if (doorSide < 0) sign.rotation.y = Math.PI; worldGroup.add(sign);
  vaultDoor(door, z0, doorSide);
  return door;
}


// ---------- Stage 1 walk-in shops ----------
const SHOPS1 = [
  { side: -1, z0: -54, z1: -70, depth: 12, name: 'PHARMACY', color: '#2fa36f', kind: 'pharmacy' },
  { side: 1, z0: -224, z1: -242, depth: 12, name: 'GUNS & AMMO', color: '#c23a2e', kind: 'guns' },
];
function signTex(text, bg, fg = '#fff', w = 512, h = 96) { return canvasTex(w, h, (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 6; g.strokeRect(4, 4, W - 8, H - 8); g.fillStyle = fg; g.font = `900 ${Math.round(H * 0.56)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H / 2 + 3, W - 30); }); }
function productTex(seed = 0) { return canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#e9e4da'; g.fillRect(0, 0, w, h); const cols = ['#e04848', '#3f7cc9', '#f2c14e', '#5dbb63', '#a05cc8', '#ff8a3d', '#2fb5b0']; for (let r = 0; r < 4; r++) { g.fillStyle = '#8a7f72'; g.fillRect(0, r * 32 + 28, w, 4); for (let i = 0; i < 6; i++) { g.fillStyle = cols[(i * 3 + r * 5 + seed) % cols.length]; const bw = 14 + ((i + r + seed) % 3) * 3; g.fillRect(4 + i * 20, r * 32 + 28 - (12 + ((i * 7 + r) % 4) * 4), bw, 12 + ((i * 7 + r) % 4) * 4); } } }); }
function shelfUnit(x, y, z, len, rotY = 0, seed = 0, h = 1.9) { // collider shelf with products, len along local x
  const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, 0.7), [MAT.shelfSide, MAT.shelfSide, MAT.shelfTop, MAT.shelfTop, MAT.products[seed % MAT.products.length], MAT.products[(seed + 1) % MAT.products.length]]);
  m.position.set(x, y + h / 2, z); m.rotation.y = rotY; worldGroup.add(m);
  const along = Math.abs(Math.sin(rotY)) > 0.5; const hw = (along ? 0.7 : len) / 2, hd = (along ? len : 0.7) / 2;
  colliders.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, y0: y, h: y + h, mesh: m });
  tryGLB('m_shelf').then(g => { if (!g || !m.parent) return; const lodS = new THREE.LOD(); lodS.position.copy(m.position).setY(y); lodS.rotation.y = rotY; worldGroup.add(lodS);
    // double-sided gondola: two shelf models back to back, each fitted to half the depth
    const box = new THREE.Box3().setFromObject(g.scene), sz = box.getSize(new THREE.Vector3()); const longZ = sz.z > sz.x; const lx = longZ ? sz.z : sz.x, lz = longZ ? sz.x : sz.z;
    const cx = box.min.x + sz.x / 2, cz = box.min.z + sz.z / 2; const hold = new THREE.Group();
    for (const side of [0, 1]) { const mdl = g.scene.clone(true); const w = new THREE.Group(); w.add(mdl); mdl.rotation.y = longZ ? Math.PI / 2 : 0; if (longZ) mdl.position.set(-cz, -box.min.y, cx); else mdl.position.set(-cx, -box.min.y, -cz);
      w.scale.set(len / lx, h / sz.y, 0.36 / lz); const f = new THREE.Group(); f.add(w); f.rotation.y = side ? Math.PI : 0; w.position.z = 0.18; hold.add(f); }
    lodS.addLevel(hold, 0); m.removeFromParent(); m.position.set(0, h / 2, 0); m.rotation.set(0, 0, 0); lodS.addLevel(m, PROP_LOD); });
  return m;
}
function shopBuilding(sh) {
  const sd = sh.side, xin = sd * 16, xb = sd * (16 + sh.depth), zc = (sh.z0 + sh.z1) / 2, len = sh.z0 - sh.z1, H = 4.2, xm = (xin + xb) / 2, dep = sh.depth;
  const wallM = new THREE.MeshLambertMaterial({ color: sh.kind === 'guns' ? 0x9a8f86 : 0xe3ddd0 });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(dep, len), MAT.tile); fl.rotation.x = -Math.PI / 2; fl.position.set(xm, 0.02, zc); worldGroup.add(fl);
  addBox(xb + sd * 0.2, 0, zc, 0.4, H, len + 0.4, wallM); addBox(xm, 0, sh.z0 - 0.2, dep, H, 0.4, wallM); addBox(xm, 0, sh.z1 + 0.2, dep, H, 0.4, wallM);
  colliders.push({ x0: sd < 0 ? -40 : xb + 0.4, x1: sd < 0 ? xb - 0.4 : 40, z0: sh.z1, z1: sh.z0, y0: 0, h: 30 });
  // shop front: 3 m doorway, broken shop windows you can vault through (sill 1 m)
  const dw = 3;
  for (const [a, b] of [[sh.z0, zc + dw / 2], [zc - dw / 2, sh.z1]]) {
    const L = a - b, zm = (a + b) / 2, wl = L - 1.2;
    addBox(xin, 0, a - 0.3, 0.45, H, 0.6, wallM); addBox(xin, 0, b + 0.3, 0.45, H, 0.6, wallM);
    addBox(xin, 0, zm, 0.45, 1.0, wl, wallM); addBox(xin, 2.8, zm, 0.45, H - 2.8, wl, wallM);
    for (let i = 0; i < 4; i++) { const sh2 = new THREE.Mesh(new THREE.PlaneGeometry(rand(0.3, 0.8), rand(0.3, 0.9)), MAT.glass); sh2.position.set(xin, rand(1.1, 2.6), zm + rand(-wl / 2, wl / 2)); sh2.rotation.set(0, Math.PI / 2, rand(-1, 1)); worldGroup.add(sh2); }
  }
  addBox(xin, 3.0, zc, 0.45, H - 3.0, dw, wallM, false);
  const ceil = new THREE.Mesh(new THREE.BoxGeometry(dep, 0.2, len), MAT.concrete); ceil.position.set(xm, H, zc); worldGroup.add(ceil);
  const hh = rand(10, 18); const up = new THREE.Mesh(new THREE.BoxGeometry(16, hh, len), MAT.bld[(Math.random() * MAT.bld.length) | 0]); up.position.set(sd * 24, H + hh / 2, zc); worldGroup.add(up);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.1), new THREE.MeshBasicMaterial({ map: signTex(sh.name, sh.color) })); sign.position.set(xin - sd * 0.25, 3.55, zc); sign.rotation.y = -sd * Math.PI / 2; worldGroup.add(sign);
  const pl = new THREE.PointLight(sh.kind === 'guns' ? 0xffd2a0 : 0xd8fff0, 12, 14, 1.5); pl.position.set(xm, 3.6, zc); worldGroup.add(pl);
  if (sh.kind === 'pharmacy') {
    const cr = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g) => { g.fillStyle = '#2fa36f'; g.fillRect(22, 4, 20, 56); g.fillRect(4, 22, 56, 20); }), transparent: true })); cr.position.set(xin - sd * 0.26, 3.55, zc + 3.8); cr.rotation.y = -sd * Math.PI / 2; worldGroup.add(cr);
    addBox(xb - sd * 1.2, 0, zc, 1.0, 0.95, len - 4, MAT.counter); // back counter
    shelfUnit(xm + sd * 1.5, 0, zc - 3.5, 5, Math.PI / 2, 1); shelfUnit(xm - sd * 1.5, 0, zc + 3.5, 5, Math.PI / 2, 4);
    addProp('p_cabinet', xb - sd * 0.5, sh.z0 - 1.2, sd < 0 ? Math.PI / 2 : -Math.PI / 2, 0.6);
  } else {
    addBox(xm, 0, zc, 1.0, 0.95, 6, MAT.counter); // gun counter
    shelfUnit(xb - sd * 0.6, 0, zc - 4.8, 4.5, Math.PI / 2, 2, 2.2); shelfUnit(xb - sd * 0.6, 0, zc + 4.8, 4.5, Math.PI / 2, 5, 2.2);
    addProp('p_weapon_table', xb - sd * 1.4, zc, sd < 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  addRoom({ x0: Math.min(xin, xb), x1: Math.max(xin, xb), z0: sh.z1, z1: sh.z0, y0: 0, y1: H, parent: null, doors: [{ din: V3(sd * 17.6, 0, zc), dout: V3(sd * 14.2, 0, zc) }] });
  sh.center = V3(xm, 0, zc);
}
function buildLevel() {
  buildMaterials();
  const L = 470, zc = -205;
  const road = new THREE.Mesh(new THREE.PlaneGeometry(24, L), MAT.asphalt); road.rotation.x = -Math.PI / 2; road.position.set(0, 0, zc); worldGroup.add(road);
  for (let z = 0; z > -440; z -= 8) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 3.5), MAT.line); l.rotation.x = -Math.PI / 2; l.position.set(0, 0.01, z); worldGroup.add(l); }
  [-14, 14].forEach(x => { const s = new THREE.Mesh(new THREE.BoxGeometry(4, 0.18, L), MAT.sidewalk); s.position.set(x, 0.09, zc); worldGroup.add(s); });
  // building walls on both sides (with walk-in shops cut out)
  [-1, 1].forEach(side => {
    const gaps = SHOPS1.filter(g => g.side === side);
    let z = 14;
    while (z > -440) {
      const len = rand(12, 26), h = rand(8, 24), x = side * (16 + 8); const mat = MAT.bld[(Math.random() * MAT.bld.length) | 0];
      let pieces = [[z - len, z]];
      for (const g of gaps) pieces = pieces.flatMap(([a, b]) => (b <= g.z1 || a >= g.z0) ? [[a, b]] : [[a, g.z1], [g.z0, b]].filter(([u, v]) => v - u > 0.5));
      for (const [a, b] of pieces) {
        const bm = new THREE.Mesh(new THREE.BoxGeometry(16, h, b - a - 0.4), mat); bm.position.set(x, h / 2, (a + b) / 2); worldGroup.add(bm);
        if (Math.random() < 0.5 && b - a > 4) { const aw = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.15, (b - a) * 0.7), new THREE.MeshLambertMaterial({ color: [0xc94c4c, 0x3f8f7a, 0xd9a440, 0x5960b8][(Math.random() * 4) | 0] })); aw.position.set(side * 15.3, 3.2, (a + b) / 2); worldGroup.add(aw); }
      }
      z -= len;
    }
    let segs = [[-480, 30]];
    for (const g of gaps) segs = segs.flatMap(([a, b]) => (b <= g.z1 || a >= g.z0) ? [[a, b]] : [[a, g.z1], [g.z0, b]]);
    segs.forEach(([a, b]) => colliders.push({ x0: side < 0 ? -40 : 16, x1: side < 0 ? -16 : 40, z0: a, z1: b, y0: 0, h: 30 }));
  });
  SHOPS1.forEach(shopBuilding);
  // closed shop roller-shutters along the street, kiosk props outside the walk-in shops
  [[-1, -30], [-1, -122], [-1, -300], [1, -104], [1, -142], [1, -322], [-1, -372], [1, -392]].forEach(([sd, z]) => { mallProp('m_garage_door', sd * 15.9, 0, z, sd < 0 ? Math.PI / 2 : -Math.PI / 2, { w: 4.4, lod: 60 }, null); colliders.push({ x0: sd < 0 ? -16 : 15.1, x1: sd < 0 ? -15.1 : 16, z0: z - 2.2, z1: z + 2.2, y0: 0, h: 4 }); });
  mallProp('m_vending', -15.1, 0, -51.8, Math.PI / 2, { h: 2.0 }, null); colliders.push({ x0: -15.9, x1: -14.6, z0: -52.4, z1: -51.2, y0: 0, h: 2 });
  mallProp('m_atm', 15.2, 0, -246, -Math.PI / 2, { h: 1.9 }, null); colliders.push({ x0: 14.7, x1: 15.9, z0: -246.5, z1: -245.5, y0: 0, h: 1.9 });
  [[-12.5, -57, 0.4], [-13.4, -67, 2.1], [13, -228, 1.2]].forEach(([x, z, r]) => mallProp('m_cart', x, 0, z, r, { h: 1.1 }, null));
  colliders.push({ x0: -40, x1: 40, z0: 11.8, z1: 30, y0: 0, h: 30 }); // behind start
  colliders.push({ x0: -40, x1: 40, z0: -480, z1: -428.2, y0: 0, h: 30 });
  const back = new THREE.Mesh(new THREE.BoxGeometry(32, 14, 1), MAT.bld[0]); back.position.set(0, 7, -428.7); worldGroup.add(back);

  // --- start safe room (z 10 .. 1) door at z=1 facing -z
  startDoor = room(1, 11, -1);
  // --- end safe room (z -410 .. -420)
  endDoor = room(-410, -420, 1);

  // --- street dressing
  const cars = [[-8, -18, 0.2], [9, -27, -0.3], [-3, -44, 1.3], [7, -58, 0.1], [-9, -72, -0.1], [10, -130, 0.4], [-7, -142, 1.1], [2, -152, -0.6], [-10, -205, 0.2], [8, -218, 1.4], [-4, -252, 0.3], [9, -288, -0.2], [-9, -300, 1.6], [4, -315, 0.5], [-10, -360, 0.1], [10, -372, -0.4], [-2, -392, 1.2]];
  cars.forEach(c => car(...c));
  // crashed bus
  const bus = addBox(-5, 0, -100, 3, 3.2, 11, new THREE.MeshLambertMaterial({ color: 0xe0b23a })); bus.mesh.rotation.y = 0.0;
  addBox(-5, 3.2, -100, 3.05, 0.2, 11.05, MAT.dark, false);
  // gas station (right) z -80..-100
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(9, 0.6, 14), new THREE.MeshLambertMaterial({ color: 0xe9e4da })); canopy.position.set(8, 5, -88); worldGroup.add(canopy);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(9.05, 0.25, 14.05), MAT.red); stripe.position.set(8, 4.7, -88); worldGroup.add(stripe);
  [[5, -84], [5, -92], [11, -84], [11, -92]].forEach(([x, z]) => addBox(x, 0, z, 0.35, 4.8, 0.35, MAT.metal));
  [[8, -84], [8, -92]].forEach(([x, z]) => { addBox(x, 0, z, 1.2, 1.7, 0.8, MAT.red); });
  const gl = new THREE.PointLight(0xfff0d0, 20, 22, 1.5); gl.position.set(8, 4.3, -88); worldGroup.add(gl);
  // barricades
  sandbags(-3, -120, 6); sandbags(6, -122, 5); sandbags(-11, -186, 4, 1); sandbags(4, -240, 6); sandbags(-6, -330, 6); sandbags(7, -332, 5);
  // lamps
  for (let z = -10; z > -410; z -= 30) { lamp(-12.6, z, Math.abs(z) % 60 === 10); lamp(12.6, z - 15, false); }
  // crates/debris
  for (let i = 0; i < 40; i++) { const z = rand(-20, -400); if (Math.abs(z + 170) < 8 || Math.abs(z + 345) < 14) continue; const s = rand(0.6, 1.1); addBox(rand(-11, 11), 0, z, s, s, s, new THREE.MeshLambertMaterial({ color: [0x8a6a44, 0x6e6e6e, 0x4a5a3a][(Math.random() * 3) | 0] })); }

  // --- crescendo gate at z=-175 (chain-link fence + generator panel)
  const fence = new THREE.Mesh(new THREE.PlaneGeometry(32, 4), MAT.fence); fence.position.set(0, 2, -175); worldGroup.add(fence);
  const posts = []; for (let x = -15; x <= 15; x += 5) posts.push(addBox(x, 0, -175, 0.2, 4.2, 0.2, MAT.metal, false).mesh);
  const gcol = { x0: -16, x1: 16, z0: -175.3, z1: -174.7, y0: 0, h: 4, mesh: fence, nobullet: true }; colliders.push(gcol);
  gate = { fence, posts, col: gcol, open: false };
  const panel = addBox(10.5, 0, -170, 1.2, 1.6, 0.8, new THREE.MeshLambertMaterial({ color: 0x4b6b3a }));
  const plight = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3030 })); plight.position.set(10.5, 1.75, -169.6); worldGroup.add(plight);
  interactables.push({ pos: new THREE.Vector3(10.5, 0, -169.2), kind: 'generator', hold: 1.5, label: 'Start generator (opens gate, triggers horde!)', light: plight });
  // alarm car before gate
  const ac = car(-6, -160, 0.3, 0xf2f2f2); ac.g.userData.alarm = true; alarmCar = ac;
  // finale arena marker: wrecked tanker
  addBox(-9, 0, -380, 3, 3, 9, new THREE.MeshLambertMaterial({ color: 0xb0b6bc }));
}
let alarmCar = null;

// ============================================================
//  ENTITIES
// ============================================================
const survivors = []; const zombies = []; const pickups = []; const projectiles = []; const hazards = []; const particles = []; const tracers = [];
let player = null;
let G = null; // game state

function makeBillboard(sprite, h, tint = 1) {
  const s = SPR[sprite]; const w = h * (s ? s.aspect : 0.6);
  const geo = new THREE.PlaneGeometry(w, h); geo.translate(0, h / 2, 0);
  const mat = new THREE.MeshBasicMaterial({ map: s?.tex || null, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, fog: true });
  mat.color.setScalar(tint);
  const mesh = new THREE.Mesh(geo, mat); mesh.rotation.order = 'YXZ';
  const root = new THREE.Group(); root.add(mesh);
  const sh = new THREE.Mesh(shadowGeo, MAT.shadow); sh.scale.setScalar(w * 1.1); sh.position.y = 0.03; root.add(sh);
  worldGroup.add(root);
  return { root, mesh, mat, w, h };
}
const GLB_LOD = 42;
async function upgradeToGLB(ent, id, h) {
  if (ent.glbState) return; ent.glbState = 'loading';
  const g = await tryGLB(id); if (!g || ent.removed) { ent.glbState = 'none'; return; }
  if (!g.userData.box) { g.userData.box = new THREE.Box3().setFromObject(g.scene); g.scene.traverse(o => { if (o.isMesh && o.material) { o.material.envMapIntensity = 0.8; } }); }
  const model = SkeletonUtils.clone(g.scene);
  const box = g.userData.box; const sy = box.max.y - box.min.y || 1; const sc = h / sy;
  model.scale.setScalar(sc); model.position.y = -box.min.y * sc;
  model.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
  const holder = new THREE.Group(); holder.rotation.order = 'YXZ'; holder.add(model); ent.vis.root.add(holder);
  ent.glb = holder; ent.model = model; ent.rig = new Rig(model); ent.glbState = 'ready'; ent.glbH = h;
  ent.anim = { ph: Math.random() * 6, seed: Math.random() * 10, yaw: 0 };
  ent.vis.mesh.visible = false;
  if (ent.def && ent.gunMesh) { // survivor: 3D gun in hand (sprite plane fallback)
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }));
    gm.geometry.translate(0.2, -0.12, 0); gm.geometry.rotateY(-Math.PI / 2); gm.visible = false;
    const pivot = new THREE.Group(); pivot.rotation.order = 'YXZ'; holder.add(pivot); pivot.add(gm); ent.gunPivot = pivot;
    ent.gun3d = gm; setGunMesh(ent);
  }
}
const _hp = new THREE.Vector3();
function animateSurvivor(s, dt) {
  const A = s.anim, sp = Math.hypot(s.vel.x, s.vel.z);
  A.ph += dt * (2.5 + sp * 1.7);
  const w = curWeapon(s);
  const pose = survivorPose({ ph: A.ph, amp: Math.min(1, sp / 6.5), t: G.time + A.seed, aim: s.pitch, recoil: Math.max(0, 1 - (G.time - (s.shotT || -9)) * 10),
    shove: G.time - (s.shoveT || -9) < 0.3 ? (G.time - s.shoveT) / 0.3 : 0, reload: s.reloadT > 0 ? 0.5 + Math.sin(G.time * 12) * 0.5 : 0,
    melee: w && w.melee && G.time - (s.shotT || -9) < 0.4 ? (G.time - s.shotT) / 0.4 : 0, incap: s.incap || s.dead, pinned: !!s.pinnedBy });
  s.rig.apply(pose);
  const h = s.glb; h.rotation.y = s.yaw + Math.PI; h.rotation.x = (s.incap || s.dead) ? -1.45 : 0; h.position.y = (s.incap || s.dead) ? 0.12 : 0;
  if (s.gunPivot) {
    setBotGun(s);
    const hand = s.rig.hand; const show = !s.dead && !!hand && (s.slot === 'primary' || s.slot === 'secondary'); s.gunPivot.visible = show;
    if (show) {
      hand.updateWorldMatrix(true, false); _hp.setFromMatrixPosition(hand.matrixWorld); h.worldToLocal(_hp); s.gunPivot.position.copy(_hp);
      const wc = s.inv[s.slot] && WCFG[s.inv[s.slot].id];
      if (wc && wc.kind === 'melee') { const sw = G.time - (s.shotT || -9) < 0.4 ? Math.sin((G.time - s.shotT) / 0.4 * Math.PI) : 0; s.gunPivot.rotation.set(-1.2 + sw * 1.9, 0, 0); }
      else s.gunPivot.rotation.set(-(s.incap ? -0.3 : s.pitch) * 0.85, 0, 0);
    }
  }
}
const MALL_TYPES = new Set(['riot', 'clown', 'shopper', 'janitor']);
const COMMON_SET = new Set(['walker_m', 'walker_f', 'hazmat', 'shopper', 'janitor', 'riot', 'clown', 'tourist', 'chef', 'dealer', 'bellhop', 'lifeguard', 'waiter']);
const zAI = z => z.d.ai || z.type;
function animateZombie(z, dt) {
  const A = z.anim, sp = z.dead ? 0 : Math.hypot(z.vel.x, z.vel.z);
  A.ph += dt * (2 + sp * 1.9);
  let special = null, spv = 0;
  if (zAI(z) === 'juggernaut' && z.ab.throwT > 0) { special = 'throw'; spv = 1 - z.ab.throwT / 1.0; }
  if (zAI(z) === 'abomination' && z.ab.act) { const a = z.ab.act; special = a.kind === 'slam' ? 'slam' : a.kind === 'throw' ? 'throw' : a.kind === 'summon' ? 'roar' : null; spv = a.kind === 'slam' ? a.t / 1.3 : a.t / 0.9; }
  const attack = G.time - (z.atkT || -9) < 0.4 ? (G.time - z.atkT) / 0.4 : 0;
  const crouch = z.type === 'wailer' && z.state === 'idle';
  const pose = zombiePose(COMMON_SET.has(z.type) && !MALL_TYPES.has(z.type) ? 'common' : zAI(z), { ph: A.ph, amp: Math.min(1.1, sp / 5), t: G.time, attack, special, sp: spv, crouch, dead: z.dead, seed: A.seed,
    leap: z.ab.leaping, climb: !!z.climb, pinning: !!z.pinning, charge: z.ab.charging || (z.ab.act && z.ab.act.kind === 'charge') });
  z.rig.apply(pose);
  // facing: toward target when close / attacking, else along velocity
  let ty = A.yaw; const t = z.target;
  if (z.ab.charging && z.ab.dir) ty = Math.atan2(z.ab.dir.x, z.ab.dir.z);
  else if (t && (dist2(t.pos, z.pos) < 16 || sp < 0.5) && z.state !== 'idle') ty = Math.atan2(t.pos.x - z.pos.x, t.pos.z - z.pos.z);
  else if (sp > 0.4) ty = Math.atan2(z.vel.x, z.vel.z);
  if (z.type === 'wailer' && crouch) ty = A.yaw;
  let d = ((ty - A.yaw + Math.PI * 3) % TAU) - Math.PI; A.yaw += d * Math.min(1, dt * 8);
  const h = z.glb; h.rotation.y = A.yaw; h.rotation.x = z.dead ? -Math.min(1.45, z.deathT * 4) : (z.ab.leaping ? -0.5 : 0);
  h.position.y = crouch ? -0.14 * z.glbH : z.type === 'pouncer' && !z.ab.leaping && !z.pinning ? -0.12 * z.glbH : 0;
  if (z.dead) z.model.traverse(o => { if (o.isMesh) { o.material = o.userData.fadeMat || (o.userData.fadeMat = Object.assign(o.material.clone(), { transparent: true })); o.material.opacity = Math.max(0, 1 - Math.max(0, z.deathT - 0.8) / 0.8); } });
}

// ---------- Survivor ----------
function newSurvivor(def, isPlayer, x, z) {
  const s = {
    def, id: def.id, name: def.name, isPlayer, human: isPlayer, pos: new THREE.Vector3(x, 0, z), vel: new THREE.Vector3(), yaw: Math.PI, pitch: 0, vy: 0, onGround: true,
    hp: 100, temp: 0, incap: false, incapHp: 0, incapCount: 0, dead: false, pinnedBy: null, biled: 0, adren: 0,
    inv: { primary: null, secondary: { id: 'pistol', mag: 15 }, throwable: null, medkit: 'medkit', pills: null },
    slot: 'secondary', fireCd: 0, reloadT: 0, pumpT: 0, healT: 0, healTarget: null, reviveT: 0, reviveTarget: null, shoveCd: 0, shoveFatigue: 0,
    upgrade: null, upgradeAmmo: 0, hurtT: 0, stats: { kills: 0, specials: 0, dmg: 0, revives: 0, heads: 0, shots: 0, hits: 0 },
    ai: { t: 0, target: null, wander: 0, stuck: 0 }, label: null,
  };
  s.vis = makeBillboard(def.sprite, 1.5);
  if (isPlayer) s.vis.root.visible = false;
  // held weapon plane (for bots)
  const gm = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.32), new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }));
  gm.position.set(0.32, 0.55, 0.06); s.vis.mesh.add(gm); s.gunMesh = gm;
  // name tag
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(256, 64, (g, w, h) => { g.font = 'bold 34px system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(def.name, w / 2, 44); g.fillStyle = def.color; g.fillText(def.name, w / 2, 44); }), depthTest: false, transparent: true }));
  tag.scale.set(1.2, 0.3, 1); tag.position.y = 1.85; s.vis.root.add(tag); s.tag = tag;
  survivors.push(s); setGunMesh(s);
  if (!isPlayer) upgradeToGLB(s, def.id, 1.5);
  return s;
}
function backToGun(s) { if (s.isPlayer) selectSlot(s.inv.primary ? 'primary' : 'secondary'); else s.slot = s.inv.primary ? 'primary' : 'secondary'; }
function curWeapon(s) { const it = s.inv[s.slot]; return (s.slot === 'primary' || s.slot === 'secondary') && it ? WEAPONS[it.id] : null; }
function setGunMesh(s) {
  const w = s.inv.primary ? WEAPONS[s.inv.primary.id] : WEAPONS[s.inv.secondary.id];
  const sp = SPR['w_' + w.img]; s.gunMesh.material.map = sp?.tex || null; s.gunMesh.material.needsUpdate = true;
  if (s.gun3d) { s.gun3d.material.map = sp?.tex || null; s.gun3d.material.needsUpdate = true; const len = w.slot === 'primary' ? 0.85 : 0.42; s.gun3d.scale.set(len, len / (sp ? sp.aspect : 2), 1); }
  s.gunMesh.scale.set(1, sp ? (0.75 / sp.aspect) / 0.32 : 1, 1);
}
function totalHp(s) { return s.hp + s.temp; }
function giveWeapon(s, id) {
  const w = WEAPONS[id];
  if (w.slot === 'primary') { s.inv.primary = { id, mag: w.mag, reserve: Math.round(w.reserve * DIFFICULTY[G.diff].ammo) }; s.slot = 'primary'; }
  else { s.inv.secondary = { id, mag: w.mag ?? 0, fuel: w.fuel }; s.slot = 'secondary'; }
  s.reloadT = 0; s.upgrade = null; setGunMesh(s);
  if (s.isPlayer) { if (G.zoom) toggleZoom(); updateViewmodel(); toast(`Picked up ${w.name}`); }
}

// ---------- Infected ----------
function spawnZombie(type, x, z, opts = {}) {
  const d = INFECTED[type]; if (!d) return null;
  const DD = DIFFICULTY[G.diff]; const hpMul = d.boss ? DD.bossHp : DD.zHp;
  const zb = {
    type, d, pos: new THREE.Vector3(x, opts.y || 0, z), vel: new THREE.Vector3(), vy: 0, dropper: Math.random() < 0.45, hp: d.hp * hpMul, maxHp: d.hp * hpMul, state: opts.state || 'chase', target: null,
    atkCd: rand(0, 1), stun: 0, burn: 0, flash: 0, t: rand(0, 10), ab: { cd: rand(2, 5), phase: 0 }, pinning: null, speedMul: rand(0.9, 1.12) * DIFFICULTY[G.diff].speed, alerted: opts.state !== 'idle',
  };
  zb.vis = makeBillboard(d.sprite, d.h, d.common ? 0.82 : 0.95);
  zb.vis.root.position.copy(zb.pos);
  zombies.push(zb); zb.nid = ++G.zSeq;
  zb.glbId = type === 'walker_m' ? 'walker_male' : type === 'walker_f' ? 'walker_female' : ['riot', 'clown', 'shopper', 'janitor'].includes(type) ? d.sprite : type;
  if (d.special && !opts.quiet) { sfx(type === 'rider' ? 'laugh' : type === 'pouncer' ? 'screech' : 'groan', 0.6); }
  if (d.boss && STORY.boss[type] && G.running && !isClient()) { G.seenBoss = G.seenBoss || {}; if (!G.seenBoss[type]) { G.seenBoss[type] = 1; setTimeout(() => { if (G.running && !zb.dead) { bossReveal(zb, type); if (isHost()) netEv({ e: 'boss', k: type }); } }, 350); } }
  return zb;
}

// ---------- Pickups ----------
function addPickup(kind, id, x, z, opts = {}) {
  const py = opts.y || 0;
  let img, name, scale = 0.7;
  if (kind === 'weapon') { const w = WEAPONS[id]; img = 'w_' + w.img; name = w.name; scale = w.slot === 'primary' ? 1.1 : 0.7; }
  else { const it = ITEMS[id]; img = 'i_' + it.img; name = it.name; scale = id === 'ammo' ? 1.1 : 0.55; }
  const sp = SPR[img];
  const mat = new THREE.SpriteMaterial({ map: sp?.tex || null, transparent: true, color: sp?.tex ? 0xffffff : 0xff00ff });
  const spr = new THREE.Sprite(mat); const asp = sp ? sp.aspect : 1; spr.scale.set(scale * Math.max(1, asp) , scale * Math.max(1, asp) / asp, 1);
  spr.position.set(x, py + 0.55 + spr.scale.y / 2, z); worldGroup.add(spr);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 24), new THREE.MeshBasicMaterial({ color: kind === 'weapon' ? 0x7fd0ff : id === 'ammo' ? 0xffd34d : 0x7dff9a, transparent: true, opacity: 0.6 }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, py + 0.05, z); worldGroup.add(ring);
  const p = { kind, id, pos: new THREE.Vector3(x, py, z), spr, ring, name, count: opts.count ?? 1, infinite: opts.infinite, baseY: spr.position.y };
  p.nid = opts.nid ?? ++G.pickSeq; if (opts.nid != null && opts.nid > G.pickSeq) G.pickSeq = opts.nid;
  pickups.push(p); attach3DPickup(p);
  if (opts.nid == null) netEv({ e: 'padd', nid: p.nid, kind, id, x: r2(x), y: r2(py), z: r2(z), inf: opts.infinite ? 1 : 0 });
  return p;
}
function removePickup(p) { netEv({ e: 'pdel', nid: p.nid }); worldGroup.remove(p.spr); worldGroup.remove(p.ring); if (p.model) worldGroup.remove(p.model); pickups.splice(pickups.indexOf(p), 1); }

function placeProps() {
  addProp('p_weapon_table', -4.6, 6.3, Math.PI / 2); addProp('p_weapon_table', 4.6, 6.3, -Math.PI / 2);
  addProp('p_weapon_table', 8, -79.6, 0); addProp('p_weapon_table', 7.5, -96.6, Math.PI);
  addProp('p_cabinet', -13.4, -149.2, Math.PI / 2, 0.6);
  [[4.5, -84], [12.4, -93], [-9, -167], [9, -180], [-7, -358], [7, -366], [-11, -246]].forEach(([x, z]) => addBarrel('gas', x, z));
  [[-11.5, -118], [11, -203], [0.5, -339], [-10.5, -386], [10.5, -398], [-3, -128], [11.5, -286]].forEach(([x, z]) => addBarrel('propane', x, z));
}
function placePickups() {
  placeProps();
  const L = DIFFICULTY[G.diff].loot; // 0 easy … 3 expert
  const pick = (arr, n) => arr.slice().sort(() => Math.random() - 0.5).slice(0, n);
  const T2inf = L <= 1; // gas-station cache is a 'weapon spawn' (unlimited) on easy/normal only
  // start safe room: T1 weapons + kits + ammo (always)
  [['smg', -4.5, 7], ['smg_silenced', -4.5, 5.5], ['pump_shotgun', 4.5, 7], ['chrome_shotgun', 4.5, 5.5]].forEach(([id, x, z]) => addPickup('weapon', id, x, z, { infinite: true }));
  [[-2, 9.5], [-0.7, 9.5], [0.7, 9.5], [2, 9.5]].forEach(([x, z]) => addPickup('item', 'medkit', x, z));
  addPickup('item', 'ammo', 0, 7.5, { infinite: true });
  // street
  if (L <= 2) addPickup('item', 'pills', -10, -36); addPickup('item', 'molotov', 11, -40); if (L <= 2) addPickup('weapon', 'machete', -11, -50);
  // gas station T2 cache
  const cache = [['ak47', 6, -80.5], ['m16', 7.5, -80.5], ['scar', 9, -80.5], ['auto_shotgun', 10.5, -80.5], ['combat_shotgun', 6, -95.5], ['hunting_rifle', 7.5, -95.5], ['sniper_semi', 9, -95.5]];
  pick(cache, [7, 7, 5, 3][L]).forEach(([id, x, z]) => addPickup('weapon', id, x, z, { infinite: T2inf }));
  if (L <= 2) addPickup('item', 'ammo', 11, -88, { infinite: true });
  addPickup('item', 'frag', 4, -88); if (L <= 2) addPickup('item', 'pipebomb', 4, -89.5); if (L <= 1) addPickup('item', 'adrenaline', 4.5, -86);
  if (L <= 2) addPickup('item', 'ammo_fire', 12, -95); if (L <= 1) addPickup('item', 'ammo_boom', 12, -82); if (L <= 1) addPickup('item', 'pills', 5, -97);
  // medical cabinet before gate
  pick([[-12.5, -148], [-12.5, -149.2]], L >= 3 ? 1 : 2).forEach(([x, z]) => addPickup('item', 'medkit', x, z)); if (L <= 2) addPickup('item', 'pills', -12.5, -150.4);
  addPickup('weapon', 'magnum', 12, -150); if (L <= 2) addPickup('weapon', 'katana', 12, -146); if (L <= 1) addPickup('weapon', 'fireaxe', -11.5, -156); if (L <= 2) addPickup('weapon', 'chainsaw', 11.5, -158);
  // PHARMACY (walk-in shop, left side)
  { const c = SHOPS1[0].center; const sd = -1; const cx = c.x + sd * 4.6; // back counter top
    pick([[cx, -59], [cx, -61], [cx, -63], [cx, -65]], [4, 3, 2, 1][L]).forEach(([x, z]) => addPickup('item', 'medkit', x, z, { y: 0.95 }));
    pick([[cx, -60], [cx, -64], [c.x, -57.5]], [3, 2, 2, 1][L]).forEach(([x, z]) => addPickup('item', 'pills', x, z, { y: x === c.x ? 0 : 0.95 }));
    if (L <= 1) addPickup('item', 'adrenaline', cx, -66, { y: 0.95 }); if (L <= 2) addPickup('item', 'defib', c.x + 2, -67); }
  // GUNS & AMMO (walk-in shop, right side, before the Juggernaut)
  { const c = SHOPS1[1].center;
    pick([['ak47', c.x - 0.1, -231.5], ['scar', c.x - 0.1, -232.8], ['auto_shotgun', c.x - 0.1, -234.2], ['hunting_rifle', c.x - 0.1, -235.6], ['m16', c.x + 0.1, -230.2]], [4, 3, 2, 1][L]).forEach(([id, x, z]) => addPickup('weapon', id, x, z, { y: 0.95 }));
    addPickup('item', 'ammo', c.x + 4, -233, { infinite: L <= 2 }); if (L <= 2) addPickup('item', 'ammo_boom', c.x + 3.5, -229); if (L <= 1) addPickup('item', 'ammo_fire', c.x + 3.5, -237);
    if (L <= 2) addPickup('weapon', 'magnum', c.x - 3, -228); if (L <= 1) addPickup('item', 'pipebomb', c.x - 3, -238); }
  // after gate
  if (L <= 1) addPickup('item', 'ammo', 0, -190, { infinite: true });
  if (L <= 2) addPickup('item', 'defib', -2, -192); addPickup('item', 'molotov', 2, -192); if (L <= 2) addPickup('weapon', 'sniper_bolt', 9, -196); if (L <= 1) addPickup('weapon', 'bat', -9, -196); if (L <= 1) addPickup('item', 'lurejar', 3, -194);
  if (L <= 2) addPickup('item', 'pills', 10, -262); if (L <= 1) addPickup('item', 'frag', -10, -270);
  // pre-finale armory (always has ammo)
  addPickup('item', 'ammo', 0, -326, { infinite: true }); addPickup('weapon', 'm60', -3, -324); if (L <= 2) addPickup('weapon', 'launcher', 3, -324);
  pick([[-11, -322], [-11, -323.2], [11, -322], [11, -323.2]], [4, 4, 3, 2][L]).forEach(([x, z]) => addPickup('item', 'medkit', x, z));
  addPickup('item', 'pills', -9, -326); if (L <= 2) addPickup('item', 'pills', 9, -326); if (L <= 2) addPickup('item', 'pipebomb', 5, -326); addPickup('item', 'molotov', -5, -326);
  if (L <= 2) addPickup('weapon', 'ak47', 7, -322); if (L <= 1) addPickup('weapon', 'auto_shotgun', -7, -322);
}

// ============================================================
//  PHYSICS HELPERS
// ============================================================
// spatial grid broadphase for colliders
const GC = 8, GRID = new Map(), NOCOLS = []; let gridN = -1;
const gkey = (i, j) => (i + 500) * 2000 + (j + 500);
function buildGrid() { GRID.clear(); for (const c of colliders) { const i0 = Math.floor((c.x0 - 2) / GC), i1 = Math.floor((c.x1 + 2) / GC), j0 = Math.floor((c.z0 - 2) / GC), j1 = Math.floor((c.z1 + 2) / GC); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = gkey(i, j); let a = GRID.get(k); if (!a) GRID.set(k, a = []); a.push(c); } } gridN = colliders.length; }
function nearCols(x, z) { if (gridN !== colliders.length) buildGrid(); return GRID.get(gkey(Math.floor(x / GC), Math.floor(z / GC))) || NOCOLS; }
const STEP = 0.5; // step-up height (curbs, stairs)
function pushOut(pos, r, hgt = 1.7) {
  let hit = null;
  for (const c of nearCols(pos.x, pos.z)) {
    if (c.disabled || c.ramp) continue;
    if (pos.y >= c.h - STEP || pos.y + hgt <= (c.y0 || 0)) continue; // on top / passes underneath (upper floors)
    const cx = clamp(pos.x, c.x0, c.x1), cz = clamp(pos.z, c.z0, c.z1);
    const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      hit = c;
      if (d2 > 1e-6) { const d = Math.sqrt(d2); pos.x = cx + dx / d * r; pos.z = cz + dz / d * r; }
      else { const l = pos.x - c.x0, rr = c.x1 - pos.x, f = pos.z - c.z0, b = c.z1 - pos.z; const m = Math.min(l, rr, f, b);
        if (m === l) pos.x = c.x0 - r; else if (m === rr) pos.x = c.x1 + r; else if (m === f) pos.z = c.z0 - r; else pos.z = c.z1 + r; }
    }
  }
  return hit;
}
// when blocked by a wall, pick the way round it (along the face we're touching) that leads toward the goal
function slideDir(p, c, goal) {
  const inX = p.x > c.x0 && p.x < c.x1, inZ = p.z > c.z0 && p.z < c.z1;
  if (inX === inZ) return null;
  if (inX) { const a = Math.abs(p.x - c.x0) + Math.abs(goal.x - c.x0), b = Math.abs(p.x - c.x1) + Math.abs(goal.x - c.x1); return { x: a < b ? -1 : 1, z: 0, e: a < b ? c.x0 : c.x1 }; }
  const a = Math.abs(p.z - c.z0) + Math.abs(goal.z - c.z0), b = Math.abs(p.z - c.z1) + Math.abs(goal.z - c.z1); return { x: 0, z: a < b ? -1 : 1, e: a < b ? c.z0 : c.z1 };
}
function rampH(c, x, z) { const t = clamp(((c.axis === 'x' ? x : z) - c.a0) / (c.a1 - c.a0), 0, 1); return c.ya + (c.yb - c.ya) * t; }
// highest walkable surface at (x,z) that is not more than `step` above y
function groundAt(x, z, y, step = STEP) { let g = 0; for (const c of nearCols(x, z)) { if (c.disabled || x <= c.x0 || x >= c.x1 || z <= c.z0 || z >= c.z1) continue; const top = c.ramp ? rampH(c, x, z) : c.h; if (top > g && y >= top - step) g = top; } return g; }
const _ro = new THREE.Vector3(), _rd = new THREE.Vector3();
function rayBox(o, d, c, maxT) {
  let tmin = 0, tmax = maxT;
  const ax = [[o.x, d.x, c.x0, c.x1], [o.y, d.y, c.y0 || 0, c.h], [o.z, d.z, c.z0, c.z1]];
  for (const [oo, dd, lo, hi] of ax) {
    if (Math.abs(dd) < 1e-8) { if (oo < lo || oo > hi) return Infinity; continue; }
    let t1 = (lo - oo) / dd, t2 = (hi - oo) / dd; if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return Infinity;
  }
  return tmin;
}
function rayWorld(o, d, maxT, bulletsOnly = true) {
  let best = maxT;
  for (const c of colliders) { if (c.disabled || c.ramp || (bulletsOnly && c.nobullet)) continue; const t = rayBox(o, d, c, best); if (t < best) best = t; }
  if (d.y < -1e-4) { const tg = -o.y / d.y; if (tg > 0 && tg < best) best = tg; }
  return best;
}
function rayZombie(o, d, z) {
  const r = z.d.r * 1.25; const px = o.x - z.pos.x, pz = o.z - z.pos.z;
  const a = d.x * d.x + d.z * d.z; if (a < 1e-8) return null;
  const b = 2 * (px * d.x + pz * d.z), c = px * px + pz * pz - r * r; const disc = b * b - 4 * a * c; if (disc < 0) return null;
  const sq = Math.sqrt(disc); let t = (-b - sq) / (2 * a); if (t < 0) t = (-b + sq) / (2 * a); if (t < 0) return null;
  let h = z.d.h; let base = z.pos.y; if (z.crouch) h *= 0.7;
  const y = o.y + d.y * t - base; if (y < 0 || y > h) return null;
  return { t, head: y > h * 0.55, leg: y < h * 0.28 };
}
function los(a, b, ha = 1.2, hb = 1.0) {
  _ro.set(a.x, a.y + ha, a.z); _rd.set(b.x - a.x, (b.y + hb) - (a.y + ha), b.z - a.z); const L = _rd.length(); _rd.divideScalar(L);
  return rayWorld(_ro, _rd, L, true) >= L - 0.05;
}

// ============================================================
//  COMBAT
// ============================================================
const tmpV = new THREE.Vector3();
function fireHitscan(shooter, origin, dir, w) {
  const pellets = w.pellets || 1; let anyHit = false;
  for (let p = 0; p < pellets; p++) {
    const d = dir.clone(); const sp = w.spread * (shooter.isPlayer && G.zoom ? (G.scope ? 0.15 : 0.45) : 1) * (shooter.isPlayer && player.vel.lengthSq() > 4 ? 1.5 : 1);
    if (sp > 0) { d.x += rand(-sp, sp); d.y += rand(-sp, sp) * 0.8; d.z += rand(-sp, sp); d.normalize(); }
    let wallT = rayWorld(origin, d, w.range);
    if (shooter.human) for (const b of [...barrels]) { const bt = rayBarrel(origin, d, b); if (bt !== null && bt < wallT) { b.hp -= w.dmg; FX.sparks(origin.clone().addScaledVector(d, bt), null, 4); if (b.hp <= 0) blowBarrel(b, shooter); wallT = bt; } }
    const hits = [];
    for (const z of zombies) { if (z.dead) continue; const h = rayZombie(origin, d, z); if (h && h.t < wallT) hits.push({ z, ...h }); }
    hits.sort((a, b) => a.t - b.t);
    let pierce = w.pierce || 1, endT = wallT;
    for (const h of hits) {
      let dmg = w.dmg; if (w.pellets > 1) dmg *= clamp(1.25 - h.t / w.range, 0.25, 1);
      const zd = h.z.d; const zone = h.head ? 'head' : h.leg ? 'leg' : 'body';
      dmg *= zone === 'head' ? (zd.boss ? 1.25 : zd.common ? 2.6 : 1.75) : zone === 'leg' ? (zd.boss ? 0.85 : zd.common ? 0.6 : 0.75) : 1;
      // riot guards: body armour stops shots from the front — flank them or go for the head
      if (zd.armored && zone !== 'head') { const tg = h.z.target; let fx = h.z.vel.x, fz = h.z.vel.z; if (tg) { fx = tg.pos.x - h.z.pos.x; fz = tg.pos.z - h.z.pos.z; } const fl = Math.hypot(fx, fz) || 1; if ((d.x * fx + d.z * fz) / fl < -0.25) { dmg *= 0.1; FX.sparks(origin.clone().addScaledVector(d, h.t), null, 4); if (shooter.isPlayer && Math.random() < 0.3) sfx('hit', 0.3, 2); } }
      if (zone === 'head' && shooter.human) shooter.stats.heads++;
      if (zone === 'leg' && !zd.boss) h.z.limp = 2.5;
      if (zone === 'body' && !zd.boss && w.dmg * (w.pellets || 1) >= 40) h.z.stun = Math.max(h.z.stun, zd.common ? 0.14 : 0.06);
      if (shooter.upgrade === 'ammo_fire' && !h.z.d.fireproof) h.z.burn = 6;
      if (shooter.upgrade === 'ammo_boom') { dmg *= 1.3; h.z.stun = Math.max(h.z.stun, 0.6); }
      damageZombie(h.z, dmg, shooter, h.head, d);
      if (zone === 'head' && h.z.dead && h.z.d.common) FX.gooSplat(new THREE.Vector3(h.z.pos.x, h.z.pos.y + h.z.d.h * 0.8, h.z.pos.z), 0x3d5a22, 14);
      anyHit = true; endT = h.t; if (--pierce <= 0) break;
    }
    if (hits.length && shooter.stats) shooter.stats.hits += 1 / pellets;
    if (hits.length === 0 && wallT < w.range && (p < 3 || Math.random() < 0.3)) FX.sparks(origin.clone().addScaledVector(d, wallT - 0.05), null, w.pellets > 1 ? 2 : 5);
    if ((p === 0 && (shooter.isPlayer || Math.random() < 0.25)) || (shooter.isPlayer && Math.random() < 0.3)) addTracer(origin, d, Math.min(endT, w.range));
  }
  if (shooter.upgrade && shooter.upgradeAmmo > 0) { if (--shooter.upgradeAmmo <= 0) shooter.upgrade = null; }
  return anyHit;
}
function damageZombie(z, dmg, src, head, dir) {
  if (z.dead) return;
  if (isClient()) { z.flash = 0.12; spawnPuff(new THREE.Vector3(z.pos.x, z.pos.y + z.d.h * (head ? 0.75 : 0.45), z.pos.z), z.d.common ? 0x6a8a3a : 0x8a3a6a, head ? 6 : 3); if (src === player) { hitMarker(head); sfx('hit', 0.35); } return; }
  z.hp -= dmg; z.flash = 0.12; z.alerted = true; if (z.state === 'idle') z.state = 'chase';
  if (src && src.pos && !z.target) z.target = src;
  spawnPuff(new THREE.Vector3(z.pos.x, z.pos.y + z.d.h * (head ? 0.75 : 0.45), z.pos.z), z.d.common ? 0x6a8a3a : 0x8a3a6a, head ? 6 : 3);
  if (src === player) { hitMarker(head); sfx('hit', 0.35); }
  if (dir && z.d.common && dmg > 30) { z.vel.x += dir.x * 2; z.vel.z += dir.z * 2; }
  if (z.type === 'wailer' && z.state === 'idle') startleWailer(z, src);
  if (z.hp <= 0) killZombie(z, src);
}
function killZombie(z, src) {
  z.dead = true; z.deathT = 0; releasePin(z);
  if (src?.stats) { src.stats.kills++; if (z.d.special || z.d.boss) src.stats.specials++; }
  G.kills++;
  if (z.type === 'bloater') { sfx('vomit', 0.7); spawnPuff(z.pos.clone().setY(1), 0x9acd32, 30, 4); survivors.forEach(s => { if (!s.dead && dist2(s.pos, z.pos) < 16) bile(s); }); }
  if (z.type === 'spewer') addHazard('acid', z.pos.x, z.pos.z, 2, 4, null, z.pos.y);
  if (z.d.boss) { sfx('roar', 0.8, 0.7); if (z.d.final) { if (STG.onFinalBossDead) STG.onFinalBossDead(z); else if (G.stage === 1 && endDoor) onFinalBossDead(); } if (!z.d.final) { G.tension = 0.3; toast(`${z.d.name} down!`); } }
  else sfx('zdeath', 0.25 + (z.d.special ? 0.4 : 0));
  if (G.boss === z) G.boss = null;
}
function releasePin(z) { if (z.pinning) { z.pinning.pinnedBy = null; z.pinning = null; } }
function explode(x, y, z, radius, dmg, src) {
  netEv({ e: 'boom', x: r2(x), y: r2(y), z: r2(z), R: radius });
  sfx('explosion', 1); shake(0.6);
  FX.explosionFX(new THREE.Vector3(x, Math.max(0.1, y), z), radius); expLight.position.set(x, y + 1.5, z); expLight.intensity = 90;
  for (const b of [...barrels]) if (!b.dead && dist2(b.pos, { x, y, z }) < radius * radius) setTimeout(() => blowBarrel(b, src), 150);
  for (const zb of zombies) { if (zb.dead) continue; const d = Math.sqrt(dist2(zb.pos, { x, y: Math.max(0, y - 0.5), z })); if (d < radius) { const f = 1 - d / radius * 0.6; damageZombie(zb, (zb.d.boss ? dmg * 0.4 : dmg) * f, src); zb.stun = 1.2; const dx = zb.pos.x - x, dz = zb.pos.z - z, l = Math.max(0.1, Math.hypot(dx, dz)); zb.vel.x += dx / l * 9 * f; zb.vel.z += dz / l * 9 * f; } }
  // explosive barrels chain
}

// ---------- Survivor damage / health ----------
function hurt(s, amt, src, common) {
  if (s.dead || G.over || G.won || isClient()) return;
  const D = DIFFICULTY[G.diff]; amt *= common ? D.commonDmg : D.dmgTaken;
  if (s.incap) { s.incapHp -= amt; if (s.incapHp <= 0) die(s); return; }
  s.stats.dmg += amt; G.intensity = Math.min(1, G.intensity + amt / 60);
  if (s.hp > 1) { const take = Math.min(s.hp - 1, amt); s.hp -= take; amt -= take; }
  if (amt > 0) { const take = Math.min(s.temp, amt); s.temp -= take; amt -= take; }
  if (amt > 0) { s.hp -= amt; }
  if (s.hp <= 0 && s.temp <= 0) incapacitate(s);
  if (s.isPlayer) { s.hurtT = 0.4; sfx('hurt', 0.5); if (src && src.pos) damageIndicator(src.pos); }
}
function incapacitate(s) {
  if (s.incapCount >= 2) { die(s); return; }
  s.incap = true; s.incapHp = 300; s.incapCount++; s.hp = 0; s.temp = 0; s.healT = 0; s.reviveT = 0;
  if (s.pinnedBy && s.pinnedBy.type !== 'lasher' && s.pinnedBy.type !== 'rammer' && s.pinnedBy.type !== 'pouncer') { const z = s.pinnedBy; releasePin(z); }
  callout(`${s.name} is down!`, '#ff6b6b');
  if (s.isPlayer) { toast('You are incapacitated! Teammates can revive you.'); }
}
function die(s) {
  s.dead = true; s.incap = false; s.hp = 0; s.temp = 0; if (s.pinnedBy) releasePin(s.pinnedBy);
  callout(`${s.name} died`, '#ff3b3b');
  s.body = { pos: s.pos.clone() };
  if (survivors.every(x => x.dead || x.incap)) setTimeout(() => survivors.every(x => x.dead || x.incap) && gameOver(), 1500);
}
function revive(s, by) { if (isClient()) return; s.incap = false; s.hp = 1; s.temp = 30; s.incapHp = 0; if (by) by.stats.revives++; callout(`${by ? by.name : ''} revived ${s.name}`, '#8dff9e'); }
function healWithKit(s) { const missing = 100 - s.hp; s.hp = Math.min(100, s.hp + missing * 0.8 + 1); s.temp = 0; s.incapCount = 0; sfx('heal', 0.6); }
function bile(s) { s.biled = 15; if (s.isPlayer) { $('bile').style.opacity = 1; } G.mobQueue += Math.round(30 * DIFFICULTY[G.diff].horde); sfx('horde', 0.7); }

// ============================================================
//  PROJECTILES & HAZARDS
// ============================================================
const projGeo = new THREE.SphereGeometry(0.14, 8, 8);
function throwProjectile(kind, from, dir, src) {
  if (isClient()) { if (src === player) NET.lock.throwable = G.time + 0.8; return; }
  let mesh;
  const img = { frag: 'i_frag_grenade', molotov: 'i_molotov', pipebomb: 'i_pipe_bomb', lurejar: 'i_lure_jar' }[kind];
  if (ICFG[kind]) { mesh = new THREE.Group(); const fb = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR[img]?.tex || null })); fb.scale.set(0.3, 0.3, 1); mesh.add(fb); itemProto(kind).then(pr => { if (pr) { const m = pr.clone(true); m.position.y = -(pr.userData.h || 0.2) / 2; mesh.add(m); fb.visible = false; } }); }
  else if (img && SPR[img]?.tex) { mesh = new THREE.Sprite(new THREE.SpriteMaterial({ map: SPR[img].tex })); mesh.scale.set(0.35, 0.35, 1); }
  else mesh = new THREE.Mesh(kind === 'rock' ? new THREE.DodecahedronGeometry(kind === 'rock' ? 0.6 : 0.15) : projGeo, new THREE.MeshLambertMaterial({ color: kind === 'rock' ? 0x7a6e66 : kind === 'acid' ? 0x9cff3a : kind === 'gl' ? 0x556b2f : 0x3a5a2a, emissive: kind === 'acid' ? 0x335500 : 0 }));
  mesh.position.copy(from); worldGroup.add(mesh);
  const speed = kind === 'gl' ? 38 : kind === 'rock' ? 22 : kind === 'acid' ? 16 : 17;
  const v = dir.clone().multiplyScalar(speed); if (kind !== 'gl') v.y += kind === 'rock' ? 4 : 4.5;
  projectiles.push({ kind, mesh, pos: from.clone(), vel: v, src, t: 0, bounces: 0, fuse: kind === 'frag' ? 2.0 : kind === 'pipebomb' ? 6 : 0, landed: false });
}
function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i]; p.t += dt;
    if (!p.landed) {
      p.vel.y -= (p.kind === 'gl' ? 9 : 20) * dt;
      const np = p.pos.clone().addScaledVector(p.vel, dt);
      const d = np.clone().sub(p.pos); const L = d.length(); d.normalize();
      const wt = rayWorld(p.pos, d, L, false);
      let hitZ = null; if (p.kind === 'gl' || p.kind === 'molotov' || p.kind === 'lurejar') for (const z of zombies) { if (!z.dead && rayZombie(p.pos, d, z)?.t < L) { hitZ = z; break; } }
      let hitS = null; if (p.kind === 'rock' || p.kind === 'acid') for (const s of survivors) { if (!s.dead && dist2(s.pos, np) < 1.2 && np.y < s.pos.y + 1.8) { hitS = s; break; } }
      if (hitS || wt < L || hitZ) { if (p.light) { p.light.intensity = 0; p.light.userData.busy = null; p.light = null; } }
      if (hitS) { if (p.kind === 'rock') { hurt(hitS, 24, p.src); knock(hitS, p.vel, 6); spawnPuff(np, 0x7a6e66, 12); } else { addHazard('acid', np.x, np.z, 3.2, 7, null, hitS.pos.y); sfx('spit', 0.6); } removeProj(i); continue; }
      if (wt < L || hitZ) {
        if (wt < L) np.copy(p.pos).addScaledVector(d, Math.max(0, wt - 0.05));
        if (p.kind === 'gl') { explode(np.x, np.y, np.z, 5, 600, p.src); removeProj(i); continue; }
        if (p.kind === 'molotov') { addHazard('fire', np.x, np.z, 3.6, 9, p.src, groundAt(np.x, np.z, np.y + 0.4)); sfx('fire', 0.9); removeProj(i); continue; }
        if (p.kind === 'lurejar') { G.lure = { pos: new THREE.Vector3(np.x, groundAt(np.x, np.z, np.y + 0.4), np.z), t: 15 }; spawnPuff(np, 0x9acd32, 25, 3); G.mobQueue += 25; sfx('horde', 0.6); removeProj(i); continue; }
        if (p.kind === 'acid') { addHazard('acid', np.x, np.z, 3.2, 7, null, groundAt(np.x, np.z, np.y + 0.4)); sfx('spit', 0.5); removeProj(i); continue; }
        if (p.kind === 'rock') { spawnPuff(np, 0x7a6e66, 14); shake(0.3); removeProj(i); continue; }
        // frag / pipebomb bounce
        { const gy = groundAt(np.x, np.z, np.y + 0.3); if (np.y <= gy + 0.25) { np.y = gy + 0.15; p.vel.y = Math.abs(p.vel.y) * 0.35; p.vel.x *= 0.6; p.vel.z *= 0.6; } else { p.vel.x *= -0.4; p.vel.z *= -0.4; } }
        if (++p.bounces > 4 || p.vel.length() < 1) p.landed = true;
      }
      p.pos.copy(np); const pgy = groundAt(p.pos.x, p.pos.z, p.pos.y + 0.3); if (p.pos.y < pgy + 0.15) { p.pos.y = pgy + 0.15; p.vel.y = Math.abs(p.vel.y) * 0.3; p.vel.x *= 0.7; p.vel.z *= 0.7; if (p.vel.length() < 1.2) p.landed = true; }
      p.mesh.position.copy(p.pos); if (p.mesh.isGroup) { p.mesh.rotation.x += dt * 9; p.mesh.rotation.z += dt * 4; }
    }
    if (p.kind === 'molotov') { p.acc = (p.acc || 0) + dt * 40; while (p.acc >= 1) { p.acc--; FX.flame(p.pos.clone().add(new THREE.Vector3(rand(-0.05, 0.05), 0.12, rand(-0.05, 0.05))), 0.45, 0.6); } if (Math.random() < dt * 15) FX.ember(p.pos.clone()); if (!p.light) p.light = grabFireLight(p); if (p.light) { p.light.position.copy(p.pos); p.light.intensity = 10 + Math.random() * 6; } }
    if (p.kind === 'gl' && Math.random() < 0.7) FX.smokePuff(p.pos.clone(), 0.25, 0x8a8a8a);
    if (p.kind === 'acid' && Math.random() < 0.7) FX.gooSplat(p.pos.clone(), 0x9cff3a, 1);
    if (p.kind === 'pipebomb') { if (((p.t * (p.t > 4 ? 8 : 3)) | 0) !== (((p.t - dt) * (p.t > 4 ? 8 : 3)) | 0)) { sfx('beep', 0.5); FX.emit({ pos: p.pos.clone().setY(p.pos.y + 0.2), tex: 'glow', color: 0xff2020, life: 0.12, size0: 0.5, size1: 0.3, floor: false }); } G.lure = { pos: p.pos.clone().setY(groundAt(p.pos.x, p.pos.z, p.pos.y + 0.3)), t: 0.3 }; }
    if (p.fuse && p.t >= p.fuse) { explode(p.pos.x, p.pos.y, p.pos.z, p.kind === 'pipebomb' ? 7 : 5, 900, p.src); removeProj(i); continue; }
    if (p.t > 12) removeProj(i);
  }
}
function removeProj(i) { const p = projectiles[i]; if (p.light) { p.light.intensity = 0; p.light.userData.busy = null; } worldGroup.remove(p.mesh); projectiles.splice(i, 1); }
function grabFireLight(owner) { const l = fireLights.find(x => !x.userData.busy) || fireLights.reduce((a, b) => (a.userData.t0 || 0) < (b.userData.t0 || 0) ? a : b); l.userData.busy = owner; l.userData.t0 = G.time; return l; }
function addHazard(kind, x, z, r, life, src, y = 0) {
  netEv({ e: 'haz', k: kind, x: r2(x), y: r2(y), z: r2(z), r, l: life });
  const mat = new THREE.MeshBasicMaterial({ color: kind === 'fire' ? 0xff6a10 : 0x9cff3a, transparent: true, opacity: kind === 'fire' ? 0.35 : 0.5, depthWrite: false, blending: kind === 'fire' ? THREE.AdditiveBlending : THREE.NormalBlending, map: FX.TEXFX.goo });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2.2, r * 2.2), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.05, z); worldGroup.add(m);
  const h = { kind, pos: new THREE.Vector3(x, y, z), r, life, t: 0, mesh: m, light: null, src };
  if (kind === 'fire') { h.light = grabFireLight(h); h.light.position.set(x, y + 1.4, z); FX.scorch(x, z, r * 0.9, y); for (let i = 0; i < 14; i++) { const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * r; FX.flame(new THREE.Vector3(x + Math.cos(a) * rr, y + 0.1, z + Math.sin(a) * rr), 1.3, 3); } }
  hazards.push(h); return h;
}
function updateHazards(dt) {
  for (let i = hazards.length - 1; i >= 0; i--) {
    const h = hazards[i]; h.t += dt; const k = h.t / h.life; const near = dist2(h.pos, camera.position) < 3600;
    h.mesh.material.opacity = (h.kind === 'fire' ? 0.35 : 0.5) * (1 - k * k) * (0.85 + Math.sin(h.t * 23) * 0.15);
    if (h.light && h.light.userData.busy === h) { h.light.intensity = 30 * (1 - k * 0.7) * (0.65 + Math.random() * 0.5); }
    if (h.kind === 'fire' && near) {
      h.acc = (h.acc || 0) + dt * 70 * Math.min(1.4, h.r / 3.2); const n = Math.min(12, Math.floor(h.acc)); h.acc -= n;
      for (let j = 0; j < n; j++) { const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * h.r * 0.95; FX.flame(new THREE.Vector3(h.pos.x + Math.cos(a) * rr, h.pos.y + 0.08, h.pos.z + Math.sin(a) * rr), rand(0.8, 1.5) * (1 - k * 0.6), 2.4); }
      if (Math.random() < dt * 20) FX.ember(new THREE.Vector3(h.pos.x + rand(-h.r, h.r) * 0.6, h.pos.y + 0.3, h.pos.z + rand(-h.r, h.r) * 0.6));
      if (Math.random() < dt * 4) FX.smokePuff(new THREE.Vector3(h.pos.x + rand(-1, 1), h.pos.y + 1.6, h.pos.z + rand(-1, 1)), 1.1);
    }
    if (h.kind === 'acid' && near && Math.random() < 0.5) { const a = Math.random() * TAU, rr = Math.random() * h.r; FX.emit({ pos: new THREE.Vector3(h.pos.x + Math.cos(a) * rr, h.pos.y + 0.06, h.pos.z + Math.sin(a) * rr), tex: 'goo', additive: false, color: 0x9cff3a, vel: new THREE.Vector3(0, 0.6, 0), life: 0.5, size0: 0.05, size1: 0.18, floor: false }); }
    if (!isClient()) for (const z of zombies) { if (z.dead || dist2h(z.pos, h.pos) > h.r * h.r || Math.abs(z.pos.y - h.pos.y) > 1.2) continue; if (h.kind === 'fire' && !z.d.fireproof) { z.burn = 4; damageZombie(z, (z.d.boss ? 70 : 90) * dt, h.src); } }
    if (!isClient()) for (const s of survivors) { if (s.dead || dist2h(s.pos, h.pos) > h.r * h.r || Math.abs(s.pos.y - h.pos.y) > 1.2) continue; const ramp = h.kind === 'acid' ? Math.min(1, h.t / 1.5) : 1; hurt(s, (h.kind === 'fire' ? 5 : (s.incap ? 8 : 12) * ramp) * dt); }
    if (h.t >= h.life) { worldGroup.remove(h.mesh); if (h.light && h.light.userData.busy === h) { h.light.intensity = 0; h.light.userData.busy = null; } hazards.splice(i, 1); }
  }
}

// ============================================================
//  PARTICLES / FX
// ============================================================
const puffGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
const puffMats = {};
function spawnPuff(p, color, n = 4, spd = 2) {
  if (p.distanceToSquared(camera.position) < 2.0) return;
  FX.gooSplat(p, color, Math.min(n, 12)); return;
  const mat = puffMats[color] || (puffMats[color] = new THREE.MeshBasicMaterial({ color }));
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(puffGeo, mat); m.position.copy(p); worldGroup.add(m); particles.push({ mesh: m, vel: new THREE.Vector3(rand(-1, 1) * spd, rand(0.5, 2) * spd, rand(-1, 1) * spd), life: rand(0.3, 0.7), t: 0 }); }
}
function spawnFlame(h) {
  if (particles.length > 260) return;
  const mat = puffMats.flame || (puffMats.flame = new THREE.MeshBasicMaterial({ color: 0xffb030, transparent: true, opacity: 0.85 }));
  const m = new THREE.Mesh(puffGeo, mat); const a = Math.random() * TAU, r = Math.random() * h.r; m.position.set(h.pos.x + Math.cos(a) * r, 0.2, h.pos.z + Math.sin(a) * r); m.scale.setScalar(rand(1.5, 3)); worldGroup.add(m);
  particles.push({ mesh: m, vel: new THREE.Vector3(0, rand(1.5, 3), 0), life: rand(0.3, 0.6), t: 0, flame: true });
}
const tracerMat = new THREE.LineBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.8 });
function addTracer(o, d, L) {
  const start = o.clone().addScaledVector(d, 0.6); const end = o.clone().addScaledVector(d, L);
  const g = new THREE.BufferGeometry().setFromPoints([start, end]); const l = new THREE.Line(g, tracerMat); worldGroup.add(l); tracers.push({ l, t: 0 });
}
function updateFX(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.t += dt;
    if (p.light) { p.light.intensity *= 0.85; if (p.t > p.life) { worldGroup.remove(p.light); particles.splice(i, 1); } continue; }
    p.vel.y -= (p.flame ? -2 : 9) * dt; p.mesh.position.addScaledVector(p.vel, dt); if (p.mesh.position.y < 0.05) { p.mesh.position.y = 0.05; p.vel.multiplyScalar(0.5); }
    p.mesh.scale.multiplyScalar(p.flame ? 0.96 : 0.985);
    if (p.t > p.life) { worldGroup.remove(p.mesh); particles.splice(i, 1); }
  }
  for (let i = tracers.length - 1; i >= 0; i--) { const t = tracers[i]; t.t += dt; if (t.t > 0.05) { worldGroup.remove(t.l); t.l.geometry.dispose(); tracers.splice(i, 1); } }
}
let shakeAmt = 0; function shake(a) { shakeAmt = Math.max(shakeAmt, a); }
function knock(s, dir, f) { const l = Math.hypot(dir.x, dir.z) || 1; s.vel.x += dir.x / l * f; s.vel.z += dir.z / l * f; s.vy = 4; s.onGround = false; }

// ============================================================
//  INPUT
// ============================================================
const keys = {}; const input = { mx: 0, mz: 0, lookX: 0, lookY: 0, fire: false, use: false, jump: false, shove: false };
const SET = (() => { const d = { look: 1, lookY: 1, aim: 1, invertY: false, master: 0.8, sfx: 1, music: 0.7 }; try { return Object.assign(d, JSON.parse(localStorage.getItem('dc_settings') || '{}')); } catch (e) { return d; } })();
function saveSettings() { try { localStorage.setItem('dc_settings', JSON.stringify(SET)); } catch (e) {} }
let sens = SET.look;
// shared look input: dx/dy in px, k = device factor
function addLook(dx, dy, kx, ky) { const z = G && G.zoom ? SET.aim : 1; input.lookX += dx * kx * SET.look * z; input.lookY += dy * ky * SET.look * SET.lookY * z * (SET.invertY ? -1 : 1); }
addEventListener('keydown', e => {
  keys[e.code] = true; if (!G || !G.running) return;
  if (e.code === 'Escape' && !document.pointerLockElement && !CINE.on) togglePause();
  if (G.paused) return;
  if (e.code === 'KeyR') startReload(player);
  if (e.code === 'Digit1') selectSlot('primary'); if (e.code === 'Digit2') selectSlot('secondary'); if (e.code === 'Digit3') selectSlot('throwable'); if (e.code === 'Digit4') selectSlot('medkit'); if (e.code === 'Digit5') selectSlot('pills');
  if (e.code === 'KeyQ') selectSlot(player.lastSlot || 'secondary');
  if (e.code === 'KeyF') { flashlight.visible = !flashlight.visible; sfx('ui', 0.4); }
  if (e.code === 'KeyZ') toggleZoom();
  if (e.code === 'KeyV') input.shove = true;
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('mousedown', e => {
  if (!G || !G.running || G.paused || isTouch) return;
  if (!document.pointerLockElement) { renderer.domElement.requestPointerLock(); return; }
  if (e.button === 0) { input.fire = true; input.fireTap = true; } if (e.button === 2) input.shove = true; if (e.button === 1) toggleZoom();
});
addEventListener('mouseup', e => { if (e.button === 0) input.fire = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => { if (Math.abs(e.movementX) > 250 || Math.abs(e.movementY) > 250) return; if (document.pointerLockElement && G && !G.paused) { addLook(e.movementX, e.movementY, 0.0022, 0.0022); } });
addEventListener('wheel', e => { if (!G || !G.running) return; const order = ['primary', 'secondary', 'throwable', 'medkit', 'pills']; const avail = order.filter(s => player.inv[s]); let i = avail.indexOf(player.slot); i = (i + (e.deltaY > 0 ? 1 : -1) + avail.length) % avail.length; selectSlot(avail[i]); });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && G && G.running && !G.paused && !G.over && !G.won && !isTouch && !CINE.on) togglePause(true); });

// ---- touch controls ----
function setupTouch() {
  $('touch').style.display = 'block'; document.body.classList.add('touch');
  const stick = $('stick'), knob = $('knob'); let stickId = null, sx = 0, sy = 0; let lookId = null, lx = 0, ly = 0;
  const area = $('game');
  area.addEventListener('touchstart', e => {
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * 0.4 && stickId === null) { stickId = t.identifier; sx = t.clientX; sy = t.clientY; stick.style.left = (sx - 60) + 'px'; stick.style.top = (sy - 60) + 'px'; stick.style.opacity = 1; }
      else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
    }
    e.preventDefault();
  }, { passive: false });
  area.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) { let dx = t.clientX - sx, dy = t.clientY - sy; const l = Math.hypot(dx, dy), m = 50; if (l > m) { dx *= m / l; dy *= m / l; } knob.style.transform = `translate(${dx}px,${dy}px)`; input.mx = dx / m; input.mz = dy / m; }
      if (t.identifier === lookId) { addLook(t.clientX - lx, t.clientY - ly, 0.0055, 0.0045); lx = t.clientX; ly = t.clientY; }
    }
    e.preventDefault();
  }, { passive: false });
  const end = e => { for (const t of e.changedTouches) { if (t.identifier === stickId) { stickId = null; input.mx = input.mz = 0; knob.style.transform = ''; stick.style.opacity = 0.45; } if (t.identifier === lookId) lookId = null; } };
  area.addEventListener('touchend', end); area.addEventListener('touchcancel', end);
  const btn = (id, down, up) => { const b = $(id); b.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); b.classList.add('on'); down(); }, { passive: false }); b.addEventListener('touchend', e => { e.preventDefault(); b.classList.remove('on'); up && up(); }); };
  // fire button also works as look-drag
  const fb = $('bFire'); let fireId = null, fx = 0, fy = 0;
  fb.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); const t = e.changedTouches[0]; fireId = t.identifier; fx = t.clientX; fy = t.clientY; input.fire = true; input.fireTap = true; fb.classList.add('on'); }, { passive: false });
  fb.addEventListener('touchmove', e => { e.preventDefault(); e.stopPropagation(); for (const t of e.changedTouches) if (t.identifier === fireId) { addLook(t.clientX - fx, t.clientY - fy, 0.0055, 0.0045); fx = t.clientX; fy = t.clientY; } }, { passive: false });
  fb.addEventListener('touchend', e => { e.preventDefault(); input.fire = false; fb.classList.remove('on'); });
  btn('bJump', () => input.jump = true); btn('bReload', () => startReload(player)); btn('bShove', () => input.shove = true);
  btn('bUse', () => { input.use = true; input.useTap = true; }, () => input.use = false); btn('bHeal', () => { input.healTap = true; }); btn('bZoom', () => toggleZoom()); btn('bLight', () => flashlight.visible = !flashlight.visible);
  btn('bPause', () => togglePause()); btn('bSet', () => openSettings()); btn('bFull', () => toggleFullscreen());
}

// ============================================================
//  PLAYER UPDATE
// ============================================================
function selectSlot(slot) {
  if (!player.inv[slot] || player.slot === slot || player.incap || player.dead) return;
  if (player.healTarget) cancelHeal(player, 'Healing cancelled');
  player.lastSlot = player.slot; player.slot = slot; player.reloadT = 0; player.healT = 0; player.fireCd = Math.max(player.fireCd, 0.35); if (G.zoom) toggleZoom();
  updateViewmodel(); vmSwap = 0.35; sfx('ui', 0.3);
}
function toggleZoom() {
  const w = curWeapon(player);
  if (!G.zoom && (!w || w.melee || player.incap)) { toast('Aim works with guns'); return; }
  G.zoom = !G.zoom; G.scope = G.zoom && !!w.scope;
  $('scope').style.display = G.scope ? 'block' : 'none'; $('vm').style.visibility = G.scope ? 'hidden' : 'visible';
  $('cross').style.opacity = G.zoom && !G.scope ? 0.35 : 1; $('bZoom')?.classList.toggle('on', G.zoom); sfx('ui', 0.25);
}
function startReload(s) {
  if (isClient() && s === player) NET.ctr.reload++;
  const w = curWeapon(s); const it = s.inv[s.slot]; if (!w || w.melee || !it || s.reloadT > 0) return;
  if (it.mag >= w.mag) return; if (w.reserve !== Infinity && (it.reserve ?? 0) <= 0) return;
  s.reloadT = w.shellReload ? w.reload : w.reload * (s.adren > 0 ? 0.6 : 1); s.reloadTotal = s.reloadT; s.reloading = true;
  if (s.isPlayer || dist2(s.pos, player.pos) < 400) sfx(s.slot === 'secondary' ? 'reload_p' : 'reload', s.isPlayer ? 0.6 : 0.2);
}
function finishReload(s) {
  const w = curWeapon(s); const it = s.inv[s.slot]; if (!w || !it) return;
  if (w.shellReload) { if (it.mag < w.mag && it.reserve > 0) { it.mag++; it.reserve--; if (it.mag < w.mag && it.reserve > 0) { s.reloadT = w.reload; s.reloadTotal = w.reload; return; } } s.reloading = false; if (w.pump) { s.pumpT = 0.4; sfx('pump', s.isPlayer ? 0.5 : 0.15); } return; }
  const need = w.mag - it.mag; const take = w.reserve === Infinity ? need : Math.min(need, it.reserve); it.mag += take; if (w.reserve !== Infinity) it.reserve -= take; s.reloading = false;
}
const eyeH = 1.32;
function eyePos(s) { return new THREE.Vector3(s.pos.x, s.pos.y + (s.incap ? 0.45 : eyeH), s.pos.z); }
function aimDir(s) { const pt = s.pitch + (s.recoil || 0); return new THREE.Vector3(-Math.sin(s.yaw) * Math.cos(pt), Math.sin(pt), -Math.cos(s.yaw) * Math.cos(pt)); }

function useWeapon(s, dt, wantFire, firstPress) {
  if (s.reloadT > 0) {
    if (curWeapon(s)?.shellReload && wantFire && s.inv[s.slot].mag > 0) { s.reloadT = 0; s.reloading = false; }
    else { s.reloadT -= dt; if (s.reloadT <= 0) finishReload(s); return; }
  }
  s.fireCd -= dt; s.pumpT -= dt;
  const slot = s.slot;
  if (slot === 'throwable') { if (wantFire && firstPress && s.fireCd <= 0) { throwProjectile(s.inv.throwable, eyePos(s).addScaledVector(aimDir(s), 0.5), aimDir(s), s); s.inv.throwable = null; s.fireCd = 0.6; sfx('swing', s.isPlayer ? 0.5 : 0.2); backToGun(s); if (s.isPlayer) toast('Thrown!'); } return; }
  if (slot === 'pills') { if (wantFire && firstPress) { if (isClient() && s === player) NET.lock.pills = G.time + 0.8; const kind = s.inv.pills; if (kind === 'pills') { s.temp = Math.min(100 - s.hp, s.temp + 50); sfx('pills', 0.7); } else { s.temp = Math.min(100 - s.hp, s.temp + 25); s.adren = 15; sfx('defib', 0.3); } s.inv.pills = null; backToGun(s); if (s.isPlayer) toast(kind === 'pills' ? '+50 temporary health' : 'Adrenaline rush! Faster move & heal'); } return; }
  if (slot === 'medkit') {
    const kind = s.inv.medkit;
    if (kind === 'defib') { if (wantFire && firstPress) { const body = survivors.find(o => o.dead && o.body && dist2(o.body.pos, s.pos) < 6.25); if (body) { s.healT += 0; useDefib(s, body); } else if (s.isPlayer) toast('Find a fallen teammate\'s body to use the defibrillator'); } return; }
    if (s.human) {
      // tap FIRE: heal yourself (or the teammate you're looking at); tap again to cancel. USE heals the nearest hurt teammate (see handleUse)
      if (firstPress && wantFire) {
        if (s.healTarget) { cancelHeal(s, 'Healing cancelled'); return; }
        const tm = lookedAtSurvivor(2.8, s); const t = tm && !tm.incap && !tm.dead && tm.hp < 100 ? tm : s;
        startHeal(s, t);
      }
      continueHeal(s, dt); return;
    }
    if (wantFire) {
      if (!s.healTarget) s.healTarget = s;
      continueHeal(s, dt);
    } else if (s.healTarget === s) { s.healT = 0; s.healTarget = null; }
    return;
  }
  const w = curWeapon(s); const it = s.inv[slot]; if (!w) return;
  if (!wantFire || s.fireCd > 0 || s.pumpT > 0) return;
  if (!w.auto && !w.melee && !firstPress && s.human) return;
  if (w.melee) {
    if (w.chainsaw) { if (it.fuel <= 0) { if (s.isPlayer && firstPress) toast('Out of fuel'); return; } it.fuel -= w.rof; }
    s.fireCd = w.rof; s.shotT = G.time; s.shotN = (s.shotN || 0) + 1; meleeAttack(s, w); if (s.isPlayer) vmKick = 1; return;
  }
  if (it.mag <= 0) { if (s.isPlayer && firstPress) sfx('dry', 0.5); startReload(s); return; }
  it.mag--; s.shotT = G.time; s.shotN = (s.shotN || 0) + 1; s.fireCd = w.rof * (s.human ? 1 : 1.25); if (w.pump) s.pumpT = 0; s.stats.shots++;
  const o = eyePos(s), d = aimDir(s);
  if (w.projectile) throwProjectile(w.projectile, o.clone().addScaledVector(d, 0.6), d, s);
  else fireHitscan(s, o, d, w);
  G.noise = { pos: s.pos.clone(), r: w.snd === 'smg_s' ? 10 : 28 };
  const vol = s.isPlayer ? 0.75 : clamp(1 - Math.sqrt(dist2(s.pos, player.pos)) / 40, 0, 0.4);
  sfx(w.snd, vol, rand(0.95, 1.05));
  if (w.pump) setTimeout(() => sfx('pump', s.isPlayer ? 0.4 : 0.1), 280);
  if (!s.isPlayer) botMuzzle(s, w);
  if (s.isPlayer) { vmMuzzle(w); s.recoil = Math.min(0.09, (s.recoil || 0) + w.kick * 0.011); input.lookX += rand(-1, 1) * w.kick * 0.002; if (it.mag === 0) startReload(s); }
  else if (it.mag === 0) startReload(s);
}
function meleeAttack(s, w) {
  const d = aimDir(s); let hit = false;
  for (const z of zombies) {
    if (z.dead) continue; const dx = z.pos.x - s.pos.x, dz = z.pos.z - s.pos.z; const L = Math.hypot(dx, dz); if (L > w.range + z.d.r) continue;
    const ang = Math.acos(clamp((dx * d.x + dz * d.z) / (L * Math.hypot(d.x, d.z) + 1e-6), -1, 1)); if (ang > w.arc / 2) continue;
    damageZombie(z, z.d.boss ? w.dmg * 0.35 : w.dmg, s, false, d); hit = true; if (w.knock && !z.d.boss) { z.vel.x += dx / L * w.knock * 3; z.vel.z += dz / L * w.knock * 3; z.stun = 0.6; }
  }
  if (s.isPlayer || hit) sfx(w.snd, s.isPlayer ? 0.6 : 0.2);
  G.noise = { pos: s.pos.clone(), r: w.chainsaw ? 30 : 6 };
}
function shove(s) {
  if (s.shoveCd > 0) return; s.shoveN = (s.shoveN || 0) + 1; if (isClient() && s === player) NET.ctr.shove++; s.shoveT = G.time; s.shoveFatigue += 1; s.shoveCd = s.shoveFatigue > 4 ? 1.2 : 0.55;
  const d = aimDir(s); sfx('swing', s.isPlayer ? 0.5 : 0.15); if (s.isPlayer) vmShove = 1;
  for (const z of zombies) {
    if (z.dead || z.d.boss || z.type === 'rammer') continue; const dx = z.pos.x - s.pos.x, dz = z.pos.z - s.pos.z; const L = Math.hypot(dx, dz); if (L > 2.3) continue;
    if ((dx * d.x + dz * d.z) / (L * Math.hypot(d.x, d.z) + 1e-6) < 0.3) continue;
    z.stun = 1.1; z.vel.x += dx / L * 7; z.vel.z += dz / L * 7; if (z.pinning) releasePin(z); if (z.ab.leaping) { z.ab.leaping = false; }
    if (z.d.common) damageZombie(z, 8, s);
  }
  // free a teammate (shove the victim frees pounced/ridden/tongued)
  for (const o of survivors) if (o !== s && o.pinnedBy && dist2(o.pos, s.pos) < 5 && o.pinnedBy.type !== 'rammer') { const z = o.pinnedBy; releasePin(z); z.stun = 1.5; callout(`${s.name} freed ${o.name}`, '#8dff9e'); }
}
function startHeal(s, t) { if (isClient()) return;
  if (t === s && s.hp >= 100) { if (s.isPlayer) toast('You are at full health — stand next to a hurt teammate and press USE to heal them'); return; }
  if (t.hp >= 100) { if (s.isPlayer) toast(`${t.name} is already at full health`); return; }
  s.healTarget = t; s.healT = 0; t.beingHealed = s; sfx('ui', 0.3);
  if (s.isPlayer) toast(t === s ? 'Healing yourself… (tap FIRE to cancel)' : `Healing ${t.name}… (tap FIRE to cancel)`);
}
function cancelHeal(s, msg) { if (isClient()) return; if (s.healTarget) s.healTarget.beingHealed = null; s.healTarget = null; s.healT = 0; if (msg && s.isPlayer) toast(msg); }
function continueHeal(s, dt) { if (isClient()) return; return continueHeal0(s, dt); }
function continueHeal0(s, dt) {
  const t = s.healTarget; if (!t) return;
  if (t.dead || t.incap || s.incap || s.pinnedBy || (t !== s && dist2(t.pos, s.pos) > 16) || s.inv.medkit !== 'medkit') { cancelHeal(s, s.isPlayer ? 'Healing interrupted' : null); return; }
  s.healT += dt * (s.adren > 0 ? 1.7 : 1);
  if (s.healT >= 5) { healWithKit(t); t.beingHealed = null; if (t !== s) { callout(`${s.name} healed ${t.name}`, '#8dff9e'); s.stats.revives += 0; } s.inv.medkit = null; s.healT = 0; s.healTarget = null; backToGun(s); if (s.isPlayer) toast(t === s ? 'Healed!' : `${t.name} healed!`); }
}
function useDefib(s, target) { if (isClient()) return; target.dead = false; target.incap = false; target.hp = 50; target.temp = 0; target.incapCount = 0; target.pos.copy(target.body.pos); target.body = null; s.inv.medkit = null; sfx('defib', 0.8); callout(`${s.name} shocked ${target.name} back to life!`, '#8dff9e'); backToGun(s); }
function lookedAtSurvivor(range, who = player) {
  const o = eyePos(who), d = aimDir(who); let best = null, bd = range;
  for (const s of survivors) { if (s === who) continue; const to = s.pos.clone().setY(s.pos.y + 0.8).sub(o); const L = to.length(); if (L > bd) continue; if (to.normalize().dot(d) > 0.85) { best = s; bd = L; } }
  return best;
}

let prevFire = false, prevUse = false, useHoldT = 0;
function updatePlayer(dt) {
  const s = player;
  // look
  if (CINE.on) input.lookX = input.lookY = 0;
  s.yaw -= input.lookX; s.pitch -= input.lookY * (G.zoom ? (G.scope ? 0.4 : 0.7) : 1); if (G.zoom) input.lookX *= G.scope ? 0.4 : 0.7; input.lookX = input.lookY = 0; s.pitch = clamp(s.pitch, -1.45, 1.45);
  if (s.dead) { // spectate a living teammate
    const alive = survivors.find(o => !o.dead && o !== s); if (alive) { camera.position.lerp(eyePos(alive).add(new THREE.Vector3(0, 1.5, 2.5)), 0.05); camera.lookAt(eyePos(alive)); }
    return;
  }
  let mx = input.mx, mz = input.mz; if (keys.KeyW) mz -= 1; if (keys.KeyS) mz += 1; if (keys.KeyA) mx -= 1; if (keys.KeyD) mx += 1;
  const pinned = !!s.pinnedBy;
  if (s.incap || pinned || s.healTarget || s.beingHealed || CINE.on) { mx = mz = 0; }
  const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
  let speed = keys.ShiftLeft ? 3.2 : 6.6; if (totalHp(s) < 40) speed = 4.6; if (s.adren > 0) speed = 8; if (s.biled > 0) speed *= 0.95; if (G.zoom) speed *= 0.6;
  const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
  // right vector = (cos yaw, -sin yaw)
  const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
  const wantX = (fx * -mz + rx * mx) * speed, wantZ = (fz * -mz + rz * mx) * speed;
  const acc = s.onGround ? 14 : 3;
  s.vel.x += (wantX - s.vel.x) * Math.min(1, acc * dt); s.vel.z += (wantZ - s.vel.z) * Math.min(1, acc * dt);
  if ((keys.Space || input.jump) && !s.incap && !pinned && !s.mantle) { if (!tryMantle(s, fx, fz) && s.onGround) { s.vy = 6.2; s.onGround = false; } }
  input.jump = false;
  moveBody(s, dt, 0.4);
  // actions
  const tapF = input.fireTap; input.fireTap = false;
  const fire = (input.fire || tapF) && !s.incap && !pinned; const first = fire && (!prevFire || tapF);
  if (isClient()) { NET.fireHeld = !!input.fire && !pinned; if ((input.fire || tapF) && (!prevFire || tapF)) NET.ctr.fire++; }
  if (s.incap) { // incapped: can still shoot pistol
    if (input.fire && s.inv.secondary && !WEAPONS[s.inv.secondary.id].melee) { s.slot = 'secondary'; useWeapon(s, dt, true, !prevFire); }
  } else if (!pinned && !CINE.on) useWeapon(s, dt, fire, first);
  prevFire = input.fire;
  if ((input.shove) && !s.incap && !pinned) shove(s); input.shove = false;
  s.shoveCd -= dt; s.shoveFatigue = Math.max(0, s.shoveFatigue - dt * 0.8);
  // use / interact
  const tapU = input.useTap; input.useTap = false;
  const use = (keys.KeyE || input.use || tapU) && !s.incap && !pinned && !CINE.on;
  const healTap = (input.healTap || (keys.KeyH && !prevHealKey)) && !s.incap && !pinned; input.healTap = false; prevHealKey = !!keys.KeyH;
  if (isClient()) { NET.useHeld = !!use; if (use && (!prevUse || tapU)) NET.ctr.use++; if (healTap) NET.ctr.heal++; }
  handleUse(s, dt, use, use && (!prevUse || tapU), healTap); prevUse = use;
  // camera
  const e = eyePos(s); const bob = s.onGround ? Math.sin(G.time * 11) * Math.min(1, Math.hypot(s.vel.x, s.vel.z) / 6) * 0.035 : 0;
  camera.position.set(e.x + rand(-1, 1) * shakeAmt * 0.15, e.y + bob + rand(-1, 1) * shakeAmt * 0.15, e.z);
  s.recoil = (s.recoil || 0) * Math.pow(0.004, dt);
  camera.rotation.set(s.pitch + s.recoil, s.yaw, s.incap ? 0.25 : pinned ? Math.sin(G.time * 8) * 0.08 : 0);
  shakeAmt *= 0.88;
  const fov = G.zoom ? (G.scope ? 22 : 50) : 72; if (Math.abs(camera.fov - fov) > 0.1) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 14); camera.updateProjectionMatrix(); }
}
let prevHealKey = false;
function handleUse(s, dt, held, pressed, healTap = false) {
  let prompt = '', progress = 0;
  // revive teammate
  const inc = survivors.find(o => o !== s && o.incap && !o.dead && dist2(o.pos, s.pos) < 4.4);
  if (inc) {
    prompt = `Hold USE to revive ${inc.name}`;
    if (held) { s.reviveT += dt * (s.adren > 0 ? 2.5 : 1); progress = s.reviveT / 5; if (s.reviveT >= 5) { revive(inc, s); s.reviveT = 0; } } else s.reviveT = 0;
  } else {
    s.reviveT = 0;
    // a hurt teammate nearby + a medkit: offered on its own HEAL button so it never blocks USE
    let mate = null;
    if (s.human && s.inv.medkit === 'medkit' && !s.healTarget) { let md = 9; for (const o of survivors) { if (o === s || o.dead || o.incap || o.hp >= 100 || o.beingHealed) continue; const d2 = dist2(o.pos, s.pos); if (d2 < md) { md = d2; mate = o; } } }
    const doHeal = () => { if (s.slot !== 'medkit') { s.lastSlot = s.slot; s.slot = 'medkit'; updateViewmodel(); } startHeal(s, mate); };
    if (mate && healTap) { doHeal(); mate = null; }
    if (s.healTarget && s.isPlayer) prompt = s.healTarget === s ? 'Healing yourself…' : `Healing ${s.healTarget.name}…`;
    // defib body
    const body = s.inv.medkit === 'defib' && survivors.find(o => o.dead && o.body && dist2(o.body.pos, s.pos) < 6.25);
    // interactables
    let best = null, bd = 6.25; const d = aimDir(s);
    for (const p of pickups) { const dd = dist2(p.pos, s.pos); if (dd < bd) { best = p; bd = dd; } }
    for (const it of interactables) { if (it.done || (it.avail && !it.avail())) continue; const dd = dist2(it.pos, s.pos); if (dd < bd) { best = it; bd = dd; } }
    if (body && !best) { prompt = `Press 4 then FIRE to defibrillate ${body.name}`; }
    if (!best && mate) { prompt = `USE / HEAL: heal ${mate.name} (${Math.ceil(totalHp(mate))} HP)`; if (pressed) { doHeal(); mate = null; } }
    if (best && !s.healTarget) {
      if (best.hold) { prompt = `Hold USE: ${best.label}`; if (held && !s.useHoldT && s.isPlayer) sfx0('button', 0.45); if (held) { s.useHoldT = (s.useHoldT || 0) + dt; progress = s.useHoldT / best.hold; if (s.useHoldT >= best.hold) { s.useHoldT = 0; if (!isClient()) { best.done = true; if (best.onUse) best.onUse(best, s); else startCrescendo(best); } } } else s.useHoldT = 0; }
      else { prompt = pickupPrompt(best, s); if (pressed) { if (isClient() && s.isPlayer) sfx0(best.kind === 'weapon' ? 'pickup_gun' : 'pickup_item', 0.7); takePickup(s, best); } }
      if (mate && s.isPlayer) prompt += `   ·   ✚ HEAL: ${mate.name} (${Math.ceil(totalHp(mate))} HP)`;
    }
    if (s.isPlayer) { const hb = $('bHeal'); const show = !!mate && !s.healTarget; if (hb && hb.dataset.on !== String(show)) { hb.dataset.on = String(show); hb.style.display = show ? 'flex' : 'none'; } if (show && hb) { const t = `✚ ${mate.name}`; if (hb.textContent !== t) hb.textContent = t; } }
  }
  if (s.isPlayer) { $('prompt').textContent = prompt; $('prompt').style.display = prompt ? 'block' : 'none'; $('progress').style.display = progress > 0 ? 'block' : 'none'; $('progressFill').style.width = (progress * 100) + '%'; if (s.healT > 0) { $('progress').style.display = 'block'; $('progressFill').style.width = (s.healT / 5 * 100) + '%'; } }
}
function pickupPrompt(p, s) {
  if (p.kind === 'weapon') { const w = WEAPONS[p.id]; const cur = w.slot === 'primary' ? s.inv.primary : s.inv.secondary; return cur && cur.id === p.id ? `USE: refill ${w.name}` : `USE: take ${w.name}`; }
  if (p.id === 'ammo') return 'USE: refill ammo'; return `USE: take ${p.name}`;
}
function takePickup(s, p) { if (isClient()) return;
  let took = true;
  if (p.kind === 'weapon') {
    const w = WEAPONS[p.id];
    if (w.slot === 'primary') { const old = s.inv.primary; if (old && old.id === p.id) { old.reserve = Math.round(w.reserve * DIFFICULTY[G.diff].ammo); old.mag = w.mag; } else { if (old && !p.infinite) dropWeapon(s, old.id, p.pos); giveWeapon(s, p.id); } }
    else { const old = s.inv.secondary; if (old.id === 'pistol' && p.id === 'pistol') { giveWeapon(s, 'dual_pistols'); } else { if (!p.infinite) dropWeapon(s, old.id, p.pos); giveWeapon(s, p.id); } }
  } else {
    const it = ITEMS[p.id];
    if (p.id === 'ammo') { const pr = s.inv.primary; if (!pr) { if (s.isPlayer) toast('No primary weapon to refill'); took = false; } else { const w = WEAPONS[pr.id]; if (w.noRefill) { if (s.isPlayer) toast('Cannot refill this weapon'); took = false; } else { pr.reserve = Math.round(w.reserve * DIFFICULTY[G.diff].ammo); if (s.isPlayer) toast('Ammo refilled'); } } }
    else if (it.slot === 'upgrade') { if (!s.inv.primary) took = false; else { s.upgrade = p.id; s.upgradeAmmo = WEAPONS[s.inv.primary.id].mag; if (s.isPlayer) toast(`${it.name} loaded!`); } }
    else { if (s.inv[it.slot] === p.id) took = false; else { const old = s.inv[it.slot]; s.inv[it.slot] = p.id; if (old && !p.infinite) addPickup('item', old, p.pos.x + 0.4, p.pos.z, { y: p.pos.y }); if (s.isPlayer) toast(`Picked up ${it.name}`); } }
  }
  if (took) { sfx(p.kind === 'weapon' ? 'pickup_gun' : p.id === 'ammo' ? 'pickup' : 'pickup_item', s.isPlayer ? 0.7 : 0.15); if (!p.infinite && p.id !== 'ammo') removePickup(p); if (s.isPlayer) updateViewmodel(); }
}
function dropWeapon(s, id, at) { if (id === 'pistol') return; addPickup('weapon', id, at.x + rand(-0.6, 0.6), at.z + rand(-0.6, 0.6), { y: at.y || 0 }); }

function moveBody(s, dt, r) {
  if (s.mantle) { // climbing up onto a car / ledge
    const m = s.mantle; m.t += dt / m.dur; const k = Math.min(1, m.t), ky = ease(Math.min(1, k / 0.6)), kx = ease(Math.max(0, (k - 0.3) / 0.7));
    s.pos.y = m.y0 + (m.y1 - m.y0) * ky; s.pos.x = m.x0 + (m.x1 - m.x0) * kx; s.pos.z = m.z0 + (m.z1 - m.z0) * kx;
    if (k >= 1) { s.mantle = null; s.onGround = true; s.vy = 0; s.pos.y = m.y1; } return;
  }
  s.vel.x *= s.onGround ? 1 : 0.995; s.vel.z *= s.onGround ? 1 : 0.995;
  const wade = STG.wade && STG.wade(s.pos) ? 0.6 : 1;
  s.pos.x += s.vel.x * dt * wade; s.pos.z += s.vel.z * dt * wade;
  s.vy -= 18 * dt; s.pos.y += s.vy * dt;
  const gnd = groundAt(s.pos.x, s.pos.z, s.pos.y);
  if (s.pos.y <= gnd) { if (s.vy < -14 && !s.incap) hurt(s, (-s.vy - 14) * 4, null); s.pos.y = gnd; s.vy = 0; s.onGround = true; }
  else if (s.onGround && s.vy <= 0 && s.pos.y - gnd < 0.45) { s.pos.y = gnd; s.vy = 0; } // stick to ramps / steps going down
  else s.onGround = false;
  return pushOut(s.pos, r);
}
// vault up onto cars, counters, crates, window sills (L4D-style mantle)
function tryMantle(s, fx, fz) {
  if (s.mantle || s.incap || s.pinnedBy) return false;
  for (const d of [0.7, 1.05]) {
    const px = s.pos.x + fx * d, pz = s.pos.z + fz * d;
    const top = groundAt(px, pz, s.pos.y, 2.35); const rise = top - s.pos.y;
    if (rise < 0.55 || rise > 2.35) continue;
    let blocked = false;
    for (const c of nearCols(px, pz)) { if (c.disabled || c.ramp) continue; if (px > c.x0 - 0.3 && px < c.x1 + 0.3 && pz > c.z0 - 0.3 && pz < c.z1 + 0.3 && (c.y0 || 0) < top + 1.6 && c.h > top + 0.1) { blocked = true; break; } }
    if (blocked) continue;
    s.mantle = { t: 0, dur: 0.32 + rise * 0.17, x0: s.pos.x, z0: s.pos.z, y0: s.pos.y, x1: px + fx * 0.3, z1: pz + fz * 0.3, y1: top };
    s.vel.set(0, 0, 0); s.vy = 0; if (s.isPlayer) { sfx('swing', 0.25, 0.6); shake(0.08); }
    return true;
  }
  return false;
}

// ============================================================
//  NAVIGATION (multi-floor: rooms with doors, escalators, atrium voids)
// ============================================================
const NAV = { on: false, FH: 1000, rooms: [], escs: [], voids: [] };
function resetNav() { NAV.on = false; NAV.FH = 1000; NAV.rooms.length = 0; NAV.escs.length = 0; NAV.voids.length = 0; }
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
function floorOf(y) { return Math.round(y / NAV.FH); }
// room: {x0,x1,z0,z1,y0,y1,parent,doors:[{din,dout,isOpen?,hit?}]}
function addRoom(r) { r.depth = 0; for (let p = r.parent; p; p = p.parent) r.depth++; r.doors = r.doors || []; NAV.rooms.push(r); NAV.on = true; return r; }
function roomOf(p) { let best = null; for (const r of NAV.rooms) if (p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1 && p.y > r.y0 - 0.6 && p.y < r.y1 && (!best || r.depth > best.depth)) best = r; return best; }
function underRoom(a, r) { for (let x = r; x; x = x.parent) if (x === a) return true; return false; }
const doorOpen = d => !d.isOpen || d.isOpen();
function navRooms(e, tgt) {
  const re = roomOf(e.pos), rg = roomOf(tgt);
  if (re === rg) { e.door = null; e.blockedDoor = null; return tgt; }
  let room, out;
  if (re && !underRoom(re, rg)) { room = re; out = true; } else { room = rg; while (room.parent !== re) room = room.parent; out = false; }
  let d = null;
  if (e.door && e.door.room === room && e.door.out === out && e.door.stage === 2) d = e.door.d;
  if (!d) { let bd = 1e9; for (const dd of room.doors) { const a = out ? dd.din : dd.dout, b = out ? dd.dout : dd.din; const c = Math.sqrt(dist2h(e.pos, a)) + Math.sqrt(dist2h(b, tgt)) + Math.abs(a.y - e.pos.y) * 4 + (doorOpen(dd) ? 0 : 500); if (c < bd) { bd = c; d = dd; } } }
  if (!d) return tgt;
  const a = out ? d.din : d.dout, b = out ? d.dout : d.din;
  if (e.door && e.door.d === d && e.door.stage === 2) { if (dist2h(e.pos, b) > 49 && dist2h(e.pos, a) > 49) e.door = null; else return b; }
  e.blockedDoor = doorOpen(d) ? null : d;
  if (dist2h(e.pos, a) < 1.4 && Math.abs(e.pos.y - a.y) < 1 && doorOpen(d)) { e.door = { room, out, d, stage: 2 }; return b; }
  e.door = { room, out, d, stage: 1 };
  return a;
}
function segRect(ax, az, bx, bz, r) {
  let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
  for (let k = 0; k < 2; k++) {
    const p = k ? az : ax, d = k ? dz : dx, lo = k ? r.z0 : r.x0, hi = k ? r.z1 : r.x1;
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    let u = (lo - p) / d, v = (hi - p) / d; if (u > v) { const t = u; u = v; v = t; }
    t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false;
  }
  return true;
}
function navVoid(e, tgt) {
  if (tgt.drop) return tgt;
  for (const v of NAV.voids) {
    if (Math.abs(e.pos.y - v.y) > 1.2 || Math.abs(tgt.y - v.y) > 1.2) continue;
    if (!segRect(e.pos.x, e.pos.z, tgt.x, tgt.z, v.R)) continue;
    if (e.pos.x > v.R.x0 && e.pos.x < v.R.x1 && e.pos.z > v.R.z0 && e.pos.z < v.R.z1) { const ex = e._ex || (e._ex = V3(0, 0, 0)); ex.set(e.pos.x < 0 ? v.x0 - 1.4 : v.x1 + 1.4, v.y, e.pos.z); return ex; } // on a landing bridge: step out onto the walkway first
    let best = null, bd = 1e9;
    for (const c of v.corners) { const d0 = dist2h(e.pos, c); if (d0 < 2.2 || segRect(e.pos.x, e.pos.z, c.x, c.z, v.R)) continue; const d = Math.sqrt(d0) + Math.sqrt(dist2h(c, tgt)); if (d < bd) { bd = d; best = c; } }
    if (best) return best;
  }
  return tgt;
}
// escalator: {lo, hi (floor numbers), up:[V3...], down:[V3...]} — first point is the approach on the start floor
function navGoal(e, goal) {
  if (e.escPath) {
    let p = e.escPath[e.escI];
    if (dist2h(e.pos, p) < 1.4 && Math.abs(e.pos.y - p.y) < 0.9) { e.escI++; p = e.escPath[e.escI]; }
    e.escT = (e.escT || 0) + 1;
    if (!p || e.escT > 1500) e.escPath = null; else return p;
  }
  let tgt = goal;
  const fe = floorOf(e.pos.y), fg = floorOf(goal.y);
  if (fe !== fg && NAV.escs.length) {
    const v = fg < fe && e.dropper && e.d ? NAV.voids.find(v => Math.abs(v.y - e.pos.y) < 1.2) : null;
    if (v && !(e.pinning)) { // leap off the balcony to get at prey below
      const dv = e._dv || (e._dv = V3(0, 0, 0)); dv.set(clamp(goal.x, v.x0 + 1.5, v.x1 - 1.5), e.pos.y, clamp(goal.z, v.z0 + 1.5, v.z1 - 1.5)); dv.drop = true;
      const r0 = roomOf(e.pos); if (!r0 || r0 === roomOf(dv)) return dv; tgt = dv;
    } else {
      const up = fg > fe; let best = null, bd = 1e9;
      for (const es of NAV.escs) { if ((up ? es.lo : es.hi) !== fe) continue; const path = up ? es.up : es.down; const d = Math.sqrt(dist2h(e.pos, path[0])) + Math.sqrt(dist2h(path[path.length - 1], goal)) * 0.6; if (d < bd) { bd = d; best = path; } }
      if (best) {
        if (dist2h(e.pos, best[0]) < 1.6 && Math.abs(e.pos.y - best[0].y) < 0.9) { e.escPath = best; e.escI = 1; e.escT = 0; return best[1]; }
        tgt = best[0];
      }
    }
  }
  if (NAV.rooms.length) tgt = navRooms(e, tgt);
  if (NAV.voids.length) tgt = navVoid(e, tgt);
  return tgt;
}
function botCatchUp(s, leader) {
  // drop in behind the leader, out of the player's view if possible
  const bx = -Math.sin(leader.yaw), bz = -Math.cos(leader.yaw);
  for (const d of [3, 2, 1.2]) { const x = leader.pos.x - bx * d + rand(-0.8, 0.8), z = leader.pos.z - bz * d + rand(-0.8, 0.8); const y = groundAt(x, z, leader.pos.y + 0.4); if (Math.abs(y - leader.pos.y) < 0.6) { s.pos.set(x, y, z); s.vel.set(0, 0, 0); s.vy = 0; s.escPath = null; s.door = null; return; } }
  s.pos.copy(leader.pos); s.vel.set(0, 0, 0); s.vy = 0; s.escPath = null; s.door = null;
}

// ============================================================
//  MINIMAP (heading-up radar: walls, floors, team, specials, objective)
// ============================================================
let mmCtx = null, mmSize = 0;
const MM_RANGE = 42;
function drawMinimap() {
  const cv = $('minimap'); if (!cv || !G || !player) return;
  const css = cv.clientWidth || 130; const dpr = Math.min(2, window.devicePixelRatio || 1); const W = Math.round(css * dpr);
  if (cv.width !== W) { cv.width = cv.height = W; } if (!mmCtx) mmCtx = cv.getContext('2d');
  const g = mmCtx, R = W / 2, sc = R / MM_RANGE; const P = player.dead ? (survivors.find(s => !s.dead) || player) : player;
  const px = P.pos.x, pz = P.pos.z, py = P.pos.y, yaw = player.yaw;
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  // world -> map: forward (-sin yaw, -cos yaw) is up
  const tx = (x, z) => { const dx = x - px, dz = z - pz; return [R + (dx * cs - dz * sn) * sc, R + (dx * sn + dz * cs) * sc]; };
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, W);
  g.save(); g.beginPath(); g.arc(R, R, R - 1, 0, TAU); g.clip();
  g.fillStyle = 'rgba(18,16,28,0.82)'; g.fillRect(0, 0, W, W);
  const poly = (c, fill) => { const a = tx(c.x0, c.z0), b = tx(c.x1, c.z0), d = tx(c.x1, c.z1), e = tx(c.x0, c.z1); g.fillStyle = fill; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(d[0], d[1]); g.lineTo(e[0], e[1]); g.closePath(); g.fill(); };
  const RR = MM_RANGE * 1.5;
  // walkable floors on my level (slabs / ramps) first, then obstacles
  for (const c of colliders) { if (c.disabled || c.x1 < px - RR || c.x0 > px + RR || c.z1 < pz - RR || c.z0 > pz + RR) continue;
    if (c.ramp) { if (Math.abs(c.ya - py) < 1 || Math.abs(c.yb - py) < 1) poly(c, 'rgba(255,211,77,0.55)'); continue; }
    if (c.slab && Math.abs(c.h - py) < 0.8) poly(c, 'rgba(120,110,150,0.45)'); }
  for (const c of colliders) { if (c.disabled || c.ramp || c.slab || c.x1 < px - RR || c.x0 > px + RR || c.z1 < pz - RR || c.z0 > pz + RR) continue;
    if ((c.y0 || 0) > py + 1.2 || c.h < py + 0.3) continue;
    poly(c, c.rail ? 'rgba(160,200,255,0.45)' : c.h - py < 2.4 ? 'rgba(150,140,130,0.75)' : 'rgba(205,200,215,0.9)'); }
  // infected you can hear: specials & bosses
  for (const z of zombies) { if (z.dead || !(z.d.special || z.d.boss) || z.state === 'idle' || dist2h(z.pos, P.pos) > MM_RANGE * MM_RANGE) continue; const [x, y] = tx(z.pos.x, z.pos.z); g.fillStyle = z.d.boss ? '#ff2a2a' : '#ff7a3a'; g.beginPath(); g.arc(x, y, (z.d.boss ? 5 : 3.2) * dpr, 0, TAU); g.fill(); }
  // teammates
  for (const s of survivors) { if (s === P || s.dead) continue; let [x, y] = tx(s.pos.x, s.pos.z); const dd = Math.hypot(x - R, y - R); if (dd > R - 6 * dpr) { x = R + (x - R) / dd * (R - 6 * dpr); y = R + (y - R) / dd * (R - 6 * dpr); }
    g.fillStyle = s.incap || s.pinnedBy ? '#ff5050' : s.def.color; g.beginPath(); g.arc(x, y, 3.6 * dpr, 0, TAU); g.fill(); g.strokeStyle = '#000'; g.lineWidth = dpr; g.stroke();
    if (s.incap || s.pinnedBy) { const k = (G.time * 1.6) % 1; g.strokeStyle = s.pinnedBy ? `rgba(255,60,60,${1 - k})` : `rgba(255,192,48,${1 - k})`; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(x, y, (5 + k * 12) * dpr, 0, TAU); g.stroke(); }
    if (Math.abs(s.pos.y - py) > 2) { g.fillStyle = '#fff'; g.font = `bold ${8 * dpr}px sans-serif`; g.textAlign = 'center'; g.fillText(s.pos.y > py ? '▲' : '▼', x, y - 5 * dpr); } }
  // objective
  if (G.obj) { let [x, y] = tx(G.obj.x, G.obj.z); const dd = Math.hypot(x - R, y - R), lim = R - 9 * dpr; const edge = dd > lim; if (edge) { x = R + (x - R) / dd * lim; y = R + (y - R) / dd * lim; }
    const pulse = 1 + Math.sin(G.time * 5) * 0.15; g.fillStyle = '#ffd34d'; g.strokeStyle = '#000'; g.lineWidth = 1.5 * dpr; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = (i % 2 ? 3 : 7) * dpr * pulse; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); g.stroke();
    const dy = G.obj.y - py; if (Math.abs(dy) > 2) { g.fillStyle = '#ffd34d'; g.font = `bold ${10 * dpr}px sans-serif`; g.textAlign = 'center'; g.fillText(dy > 0 ? '▲' : '▼', x, y - 9 * dpr); } }
  // me: view cone + arrow
  const fov = (camera.fov * camera.aspect) * Math.PI / 360; g.fillStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.moveTo(R, R); g.arc(R, R, R, -Math.PI / 2 - fov, -Math.PI / 2 + fov); g.closePath(); g.fill();
  g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1.5 * dpr; g.beginPath(); g.moveTo(R, R - 7 * dpr); g.lineTo(R + 5 * dpr, R + 5 * dpr); g.lineTo(R, R + 2 * dpr); g.lineTo(R - 5 * dpr, R + 5 * dpr); g.closePath(); g.fill(); g.stroke();
  g.restore();
  g.strokeStyle = 'rgba(255,211,77,0.8)'; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(R, R, R - 1, 0, TAU); g.stroke();
  g.fillStyle = '#ffd34d'; g.font = `bold ${9 * dpr}px sans-serif`; g.textAlign = 'center';
  // north tick
  { const a = tx(px, pz - 1000); const dx = a[0] - R, dy = a[1] - R, l = Math.hypot(dx, dy) || 1; g.fillText('N', R + dx / l * (R - 8 * dpr), R + dy / l * (R - 8 * dpr) + 3 * dpr); }
  // floor label
  if (STG && STG.floorName) { g.fillStyle = '#fff'; g.font = `bold ${10 * dpr}px sans-serif`; g.textAlign = 'center'; g.fillText(STG.floorName(py), R, W - 6 * dpr); }
}

// ============================================================
//  BOT AI
// ============================================================
function nearestThreat(s, maxD) {
  let best = null, bs = -Infinity;
  for (const z of zombies) {
    if (z.dead || (z.state === 'idle' && z.type !== 'wailer' && dist2(z.pos, s.pos) > 100)) continue;
    if (z.type === 'wailer' && z.state === 'idle') continue; // bots leave the Wailer alone
    const d2 = dist2(z.pos, s.pos); if (d2 > maxD * maxD) continue;
    let score = -Math.sqrt(d2); if (z.pinning) score += 60; else if (z.d.special) score += 18; if (z.d.boss) score += 25; if (z.target === s && d2 < 9) score += 15;
    if (score > bs && los(s.pos, z.pos, 1.2, z.d.h * 0.5)) { bs = score; best = z; }
  }
  return best;
}
function updateBot(s, dt) {
  if (s.dead) return;
  const ai = s.ai; ai.t -= dt;
  if (s.incap) { // shoot pistol from the ground
    const t = nearestThreat(s, 18); if (t) { aimAt(s, t, dt); s.slot = 'secondary'; useWeapon(s, dt, true, true); } s.vel.set(0, 0, 0); return;
  }
  if (s.pinnedBy) { s.vel.set(0, 0, 0); return; }
  if (s.beingHealed) { s.vel.set(0, 0, 0); if (!s.beingHealed.healTarget || s.beingHealed.healTarget !== s) s.beingHealed = null; else { s.yaw = Math.atan2(-(s.beingHealed.pos.x - s.pos.x), -(s.beingHealed.pos.z - s.pos.z)); return; } }
  if (s.healTarget && s.healTarget !== s && survivors.some(o => o !== s && !o.dead && ((o.pinnedBy && !o.pinnedBy.dead) || (o.incap && o !== s.healTarget)))) cancelHeal(s); // drop the medkit — someone's in trouble
  if (s.healTarget && s.healTarget !== s) { s.vel.set(0, 0, 0); s.slot = 'medkit'; continueHeal(s, dt); return; }
  // decide destination
  const leader = !player.dead ? player : survivors.find(o => !o.dead && o.human && o !== s) || null; // no human left alive → carry on with the mission
  let dest = null, wantStop = false;
  const downed = survivors.find(o => o !== s && o.incap && !o.dead);
  // a teammate pinned/pulled by a special is the most urgent thing on the map: nearest one first
  let pinnedMate = null; { let bd = 1e9; for (const o of survivors) { if (o === s || o.dead || !o.pinnedBy || o.pinnedBy.dead) continue; const d2 = dist2(o.pos, s.pos); if (d2 < bd) { bd = d2; pinnedMate = o; } } }
  const pinner = pinnedMate ? pinnedMate.pinnedBy : null;
  let threat = (ai.t <= 0 || !ai.target || ai.target.dead) ? (ai.target = nearestThreat(s, 32)) : ai.target; if (ai.t <= 0) ai.t = 0.35;
  if (pinner && (dist2(pinner.pos, s.pos) < 1600 || los(s.pos, pinner.pos, 1.5, 1))) { threat = ai.target = pinner; ai.t = 0.35; } // focus fire on the special
  const closeThreat = threat && dist2(threat.pos, s.pos) < 36;
  // healing logic
  if (s.inv.pills && totalHp(s) < 45) { s.slot = 'pills'; useWeapon(s, dt, true, true); }
  const wantHeal = s.inv.medkit === 'medkit' && s.hp < 38 && !closeThreat && !downed;
  // bots heal a badly hurt player who has no kit
  if (!wantHeal && s.inv.medkit === 'medkit' && !closeThreat && !downed && !player.dead && !player.incap && player.hp < 35 && player.inv.medkit !== 'medkit' && !player.beingHealed && !player.healTarget && dist2(player.pos, s.pos) < 9) { startHeal(s, player); callout(`${s.name} is healing you — hold still`, '#8dff9e'); }
  // defib
  const body = s.inv.medkit === 'defib' && survivors.find(o => o.dead && o.body);
  if (pinnedMate) { // run to the rescue: shove the special off, shoot it point-blank
    // go to whichever is closer — the victim (a shove on them breaks any grab) or the special itself — and shove the moment we're in reach
    s.reviveT = 0; const ram = pinner.type === 'rammer';
    const dv = dist2(pinnedMate.pos, s.pos), dp = dist2(pinner.pos, s.pos);
    const goal = ram ? pinner.pos : (dp < dv ? pinner.pos : pinnedMate.pos), d2 = Math.min(dv, ram ? 1e9 : dp);
    if (d2 > 1.6) dest = goal; else wantStop = true;
    if (!ram && (dv < 4.4 || dp < 4.8)) { const tg = dp < 4.8 ? pinner : pinnedMate; s.yaw = Math.atan2(-(tg.pos.x - s.pos.x), -(tg.pos.z - s.pos.z)); if (s.shoveCd > 0.35) s.shoveCd = 0.35; shove(s); }
    // stuck behind something (slot rows, counters…)? after a moment, squeeze through to the victim
    if (dest && !ram) { // not getting any closer (sliding along slot rows, counters…)? squeeze through to the victim
      if (s.rsFor !== pinnedMate || s.rsBest == null) { s.rsFor = pinnedMate; s.rsBest = d2; s.rsT = 0; }
      if (d2 < s.rsBest - 0.8) { s.rsBest = d2; s.rsT = 0; } else if ((s.rsT += dt) > 0.9) { botCatchUp(s, pinnedMate); s.rsBest = null; }
    } else s.rsBest = null;
    if (!s.rescueCall || G.time - s.rescueCall > 6) { s.rescueCall = G.time; if (Math.random() < 0.6) callout(`${s.name}: “Hang on ${pinnedMate.isPlayer ? 'buddy' : pinnedMate.name}, I'm coming!”`, s.def.color); }
  } else if (downed && (() => { // nearest bot always goes for the revive (unless the boss is literally on top of them); others only if no boss nearby
      const bossNear = threat && threat.d.boss && !threat.dead ? dist2(threat.pos, downed.pos) : 1e9; if (bossNear < 4) return false;
      const reviver = survivors.filter(o => !o.dead && !o.incap && !o.human && !o.pinnedBy).sort((a, b) => dist2(a.pos, downed.pos) - dist2(b.pos, downed.pos))[0];
      return reviver === s || bossNear > 20; })()) {
    dest = downed.pos; if (dist2(downed.pos, s.pos) < 3.5) { wantStop = true; s.reviveT += dt; s.slot = s.inv.primary ? 'primary' : 'secondary'; if (s.reviveT >= 5) { revive(downed, s); s.reviveT = 0; } } else s.reviveT = 0;
  } else { s.reviveT = 0;
    if (pinnedMate && dist2(pinnedMate.pos, s.pos) < 9 && pinnedMate.pinnedBy.type !== 'rammer') { shove(s); s.yaw = Math.atan2(-(pinnedMate.pos.x - s.pos.x), -(pinnedMate.pos.z - s.pos.z)); }
    if (body) { dest = body.body.pos; if (dist2(body.body.pos, s.pos) < 4) useDefib(s, body); }
    else if (wantHeal) { wantStop = true; s.slot = 'medkit'; useWeapon(s, dt, true, false); }
    else {
      if (!leader) { // nobody to follow: push the objective (and work its controls)
        const ob = G.obj; let dl = 0;
        if (ob) { const boss = G.bossFinal && !G.bossFinal.dead && ob === G.bossFinal.pos; const d2 = dist2(ob, s.pos); if (d2 > (boss ? 140 : 2.5)) dest = new THREE.Vector3(ob.x + (survivors.indexOf(s) - 1.5) * 0.8, ob.y, ob.z); }
        const it = interactables.find(i => !i.done && (!i.avail || i.avail()) && i.hold && dist2(i.pos, s.pos) < 6.25);
        if (it) { dest = null; wantStop = true; s.yaw = Math.atan2(-(it.pos.x - s.pos.x), -(it.pos.z - s.pos.z)); handleUse(s, dt, true, false); }
      } else {
      // follow formation
      const idx = survivors.indexOf(s); const ang = player.yaw + Math.PI + (idx - 2) * 0.7;
      let fx = leader.pos.x + Math.sin(ang) * -3.2, fz = leader.pos.z + Math.cos(ang) * -3.2;
      if (NAV.on && groundAt(fx, fz, leader.pos.y + 0.3) < leader.pos.y - 0.6) { fx = leader.pos.x; fz = leader.pos.z; } // don't stand in the atrium void
      const dl = dist2(leader.pos, s.pos);
      if (dl > 12 || (dl > 4 && Math.abs(leader.pos.y - s.pos.y) > 1.2)) dest = new THREE.Vector3(fx, leader.pos.y, fz); else if (dl < 4) dest = null;
      // grab better weapons / ammo / items nearby
      for (const p of pickups) {
        if (dist2(p.pos, s.pos) > 30) continue;
        let want = false;
        if (p.kind === 'weapon') { const w = WEAPONS[p.id]; const cur = s.inv.primary ? WEAPONS[s.inv.primary.id] : null; if (w.slot === 'primary' && w.tier <= 2 && (!cur || w.tier > cur.tier) && !w.scope && (p.infinite || (player.inv.primary && WEAPONS[player.inv.primary.id].tier >= 2) || player.dead)) want = true; }
        else if (p.id === 'ammo' && s.inv.primary && s.inv.primary.reserve < WEAPONS[s.inv.primary.id].reserve * 0.5) want = true;
        else if (p.id === 'medkit' && !s.inv.medkit) want = true; else if (p.id === 'pills' && !s.inv.pills) want = true;
        if (want && (p.infinite || !p.claimed || p.claimed === s)) { p.claimed = s; dest = p.pos; if (dist2(p.pos, s.pos) < 2.2) { takePickup(s, p); dest = null; } break; }
      }
      if (dl > 1600) { botCatchUp(s, leader); } // teleport catch-up
      }
    }
  }
  // combat
  let acted = wantStop && s.slot === 'medkit';
  if (threat && s.slot !== 'medkit') { acted = true;
    if (s.slot !== 'primary' && s.slot !== 'secondary' || (s.inv.primary && s.slot === 'secondary' && s.inv.primary.mag + s.inv.primary.reserve > 0)) s.slot = s.inv.primary && (s.inv.primary.mag + s.inv.primary.reserve > 0) ? 'primary' : 'secondary';
    const w = curWeapon(s); aimAt(s, threat, dt);
    const inRange = dist2(threat.pos, s.pos) < (w.melee ? (w.range + 0.6) ** 2 : w.range * w.range) || (!w.melee && threat === pinner && dist2(threat.pos, s.pos) < 1600 && los(s.pos, threat.pos, 1.5, 1));
    useWeapon(s, dt, inRange, true);
    if (dist2(threat.pos, s.pos) < 2.4 && threat.d.common && Math.random() < 0.05) shove(s);
    if (w.melee && !dest && dist2(threat.pos, s.pos) > 4) dest = threat.pos;
    // throw grenade at big hordes or bosses
    if (s.inv.throwable && (threat.d.boss || zombies.filter(z => !z.dead && z.d.common && dist2(z.pos, s.pos) < 200).length > 12) && Math.random() < 0.01) { s.slot = 'throwable'; s.pitch = 0.25; useWeapon(s, dt, true, true); }
  } else if (!wantStop) {
    if (s.slot !== 'medkit') s.slot = s.inv.primary ? 'primary' : 'secondary';
    const it = s.inv[s.slot]; const w = curWeapon(s); if (w && !w.melee && it && it.mag < w.mag * 0.5) startReload(s);
    if (dest) s.yaw = Math.atan2(-(dest.x - s.pos.x), -(dest.z - s.pos.z));
  }
  if (!acted && (s.slot === 'primary' || s.slot === 'secondary')) useWeapon(s, dt, false, false);
  if (!s.inv[s.slot]) s.slot = s.inv.primary ? 'primary' : 'secondary';
  // movement with zombie avoidance
  let vx = 0, vz = 0;
  if (dest && NAV.on && !wantStop) dest = navGoal(s, dest);
  if (dest && !wantStop) { const dx = dest.x - s.pos.x, dz = dest.z - s.pos.z; const L = Math.hypot(dx, dz); if (L > 1.2) { const sp = totalHp(s) < 40 ? 4.6 : 6.4; vx = dx / L * sp; vz = dz / L * sp; } }
  for (const o of survivors) { if (o === s || o.dead) continue; const dx = s.pos.x - o.pos.x, dz = s.pos.z - o.pos.z; const d2 = dx * dx + dz * dz; if (d2 < 2.2 && d2 > 0.001) { vx += dx / d2 * 1.5; vz += dz / d2 * 1.5; } }
  for (const h of hazards) { const dx = s.pos.x - h.pos.x, dz = s.pos.z - h.pos.z; const d = Math.hypot(dx, dz); if (d < h.r + 1.5) { vx += dx / (d + 0.1) * 6; vz += dz / (d + 0.1) * 6; } }
  if (threat && threat.d.boss && dist2(threat.pos, s.pos) < 36) { const dx = s.pos.x - threat.pos.x, dz = s.pos.z - threat.pos.z; const d = Math.hypot(dx, dz) + 0.1; vx += dx / d * 5; vz += dz / d * 5; }
  s.vel.x += (vx - s.vel.x) * Math.min(1, 10 * dt); s.vel.z += (vz - s.vel.z) * Math.min(1, 10 * dt);
  if (s.slide && s.slide.t > 0 && dest && !wantStop) { s.slide.t -= dt; const sp = Math.hypot(vx, vz) || 5; vx = s.slide.x * sp; vz = s.slide.z * sp; s.vel.x = vx; s.vel.z = vz; }
  const before = s.pos.clone(); const bhit = moveBody(s, dt, 0.4);
  if (bhit && dest && !wantStop && (!s.slide || s.slide.t <= 0) && bhit.h - s.pos.y > 1.1) { const sd = slideDir(s.pos, bhit, dest); if (sd && (vx * sd.x + vz * sd.z) > -0.1 && ((sd.x === 0 && Math.abs(vz) < Math.abs(vx) * 3) || (sd.z === 0 && Math.abs(vx) < Math.abs(vz) * 3) || true)) { const into = sd.x === 0 ? Math.abs(vx) : Math.abs(vz); if (into > 0.5) s.slide = { x: sd.x, z: sd.z, t: 0.45 }; } }
  if (dest && Math.hypot(vx, vz) > 1 && before.distanceToSquared(s.pos) < 0.0004 && !s.mantle) { ai.stuck += dt; if (ai.stuck > 0.6) { const vl = Math.hypot(vx, vz); if (!tryMantle(s, vx / vl, vz / vl)) { if (s.onGround) s.vy = 6; s.vel.x += rand(-4, 4); } ai.stuck = 0; ai.stuckN = (ai.stuckN || 0) + 1; if (ai.stuckN > 6 && dist2(leader.pos, s.pos) > 64) { botCatchUp(s, leader); ai.stuckN = 0; } } } else { ai.stuck = 0; if (!dest) ai.stuckN = 0; }
}
function aimAt(s, z, dt) {
  const ty = z.pos.y + z.d.h * (z.d.common ? 0.7 : 0.55);
  const dx = z.pos.x - s.pos.x, dz = z.pos.z - s.pos.z, dy = ty - (s.pos.y + (s.incap ? 0.45 : eyeH));
  const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
  let dyaw = ((yaw - s.yaw + Math.PI * 3) % TAU) - Math.PI; s.yaw += dyaw * Math.min(1, dt * 9) + rand(-0.025, 0.025); s.pitch += (pitch - s.pitch) * Math.min(1, dt * 9);
}

// ============================================================
//  INFECTED AI
// ============================================================
function pickTarget(z) {
  let best = null, bd = Infinity;
  for (const s of survivors) {
    if (s.dead) continue; let d = dist2(s.pos, z.pos); if (s.biled > 0) d *= 0.05; if (s.incap) d *= 1.6; if (s.pinnedBy && z.d.special) d *= 6;
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}
function updateZombie(z, dt) {
  z.t += dt;
  if (z.dead) { z.deathT += dt; z.vis.mesh.rotation.x = -Math.min(1.45, z.deathT * 5); z.vis.mat.opacity = 1 - z.deathT / 1.6; z.vis.mat.transparent = true; return z.deathT > 1.6; }
  if (z.burn > 0) { z.burn -= dt; damageZombie(z, (z.d.boss ? 30 : z.maxHp * 0.25) * dt, null); if (Math.random() < dt * 30 && dist2(z.pos, camera.position) < 1600) FX.flame(new THREE.Vector3(z.pos.x + rand(-0.3, 0.3), z.pos.y + rand(0.2, z.d.h * 0.8), z.pos.z + rand(-0.3, 0.3)), 0.55 * Math.max(1, z.d.r * 1.5), 1.6); if (z.dead) return false; }
  if (z.limp > 0) z.limp -= dt;
  z.flash -= dt; z.vis.mat.color.setRGB(z.flash > 0 ? 1 : (z.d.common ? 0.82 : 0.95), z.flash > 0 ? 0.35 : (z.d.common ? 0.82 : 0.95), z.flash > 0 ? 0.35 : (z.d.common ? 0.82 : 0.95));
  const d = z.d;
  if (z.leap) { updateLeap(z, dt); return false; }
  if (z.stun > 0) { z.stun -= dt; z.vel.multiplyScalar(Math.pow(0.02, dt)); moveZ(z, dt); return false; }
  // idle commons wander until alerted
  if (z.state === 'idle') {
    if (z.type === 'wailer') { updateWailer(z, dt); return false; }
    const t = pickTarget(z); if (t && dist2(t.pos, z.pos) < 150) { z.state = 'chase'; sfx('groan', 0.3); }
    if (G.noise && dist2(G.noise.pos, z.pos) < G.noise.r * G.noise.r) z.state = 'chase';
    if (Math.random() < 0.004) sfx('groan', clamp(0.2 - Math.sqrt(dist2(z.pos, player.pos)) / 150, 0, 0.2));
    z.vel.multiplyScalar(0.9); moveZ(z, dt); return false;
  }
  if (!z.target || z.target.dead || Math.random() < 0.01) z.target = pickTarget(z);
  const t = z.target; if (!t) return false;
  // lure overrides commons
  let goal = t.pos; if (d.common && G.lure && dist2(G.lure.pos, z.pos) < 1600 && !(t.biled > 0)) goal = G.lure.pos;
  if (d.common) commonAI(z, dt, t, goal);
  else switch (zAI(z)) {
    case 'bloater': bloaterAI(z, dt, t); break; case 'lasher': lasherAI(z, dt, t); break; case 'pouncer': pouncerAI(z, dt, t); break;
    case 'rammer': rammerAI(z, dt, t); break; case 'rider': riderAI(z, dt, t); break; case 'spewer': spewerAI(z, dt, t); break;
    case 'juggernaut': juggernautAI(z, dt, t); break; case 'wailer': updateWailer(z, dt); break; case 'abomination': abominationAI(z, dt, t); break;
    default: if (d.bossAI) d.bossAI(z, dt, t);
  }
  if (d.boss && z.type !== 'wailer') bossStuckCheck(z, t, dt);
  // infected outside a closed mall shutter bash it
  if (z.blockedDoor && z.blockedDoor.hit && dist2h(z.pos, z.blockedDoor.dout) < 9) { z.blockedDoor.hit(z, dt); z.atkT = G.time - (z.t % 0.8 < 0.1 ? 0 : 1); }
  // clown: squeaky shoes drag every idle infected nearby into the chase
  if (d.honker) { z.honkT = (z.honkT || 0) - dt; if (z.honkT <= 0) { z.honkT = 0.7; if (dist2(z.pos, player.pos) < 900) sfx('beep', 0.12, 2.4); for (const o of zombies) if (!o.dead && o.state === 'idle' && o.type !== 'wailer' && dist2(o.pos, z.pos) < 324) { o.state = 'chase'; o.target = t; } } }
  return false;
}
function steer(z, goal, speed, dt, stopDist = 0.9) {
  const g = NAV.on ? navGoal(z, goal) : goal; z._goal = g;
  const dx = g.x - z.pos.x, dz = g.z - z.pos.z; const L = Math.hypot(dx, dz);
  let vx = 0, vz = 0; if (L > (g === goal ? stopDist : 0.15)) { vx = dx / L * speed; vz = dz / L * speed; }
  if (z.slide && z.slide.t > 0) { z.slide.t -= dt; vx = z.slide.x * speed; vz = z.slide.z * speed; }
  // separation (cheap)
  if (z.d.common) for (let i = 0; i < 6; i++) { const o = zombies[(Math.random() * zombies.length) | 0]; if (o === z || o.dead) continue; const ox = z.pos.x - o.pos.x, oz = z.pos.z - o.pos.z; const d2 = ox * ox + oz * oz; if (d2 < 0.6 && d2 > 1e-4 && Math.abs(z.pos.y - o.pos.y) < 1) { vx += ox / d2 * 0.8; vz += oz / d2 * 0.8; } }
  z.vel.x += (vx - z.vel.x) * Math.min(1, 6 * dt); z.vel.z += (vz - z.vel.z) * Math.min(1, 6 * dt);
  moveZ(z, dt); return g === goal ? L : Math.hypot(goal.x - z.pos.x, goal.z - z.pos.z) + 2;
}
function moveZ(z, dt) {
  if (z.climb) { // hauling itself up a car / ledge / railing
    const c = z.climb; z.pos.y += 3.2 * dt; z.vy = 0; z.pos.x += c.dx * 0.5 * dt; z.pos.z += c.dz * 0.5 * dt; c.t += dt;
    if (z.pos.y >= c.top || c.t > 1.6) { z.pos.y = Math.min(z.pos.y, c.top); z.pos.x += c.dx * 0.45; z.pos.z += c.dz * 0.45; z.climb = null; z.onG = true; }
    return;
  }
  const bx = z.pos.x, bz = z.pos.z; const wade = STG.wade && STG.wade(z.pos) ? 0.65 : 1; z.pos.x += z.vel.x * dt * wade; z.pos.z += z.vel.z * dt * wade;
  // big bosses squeeze onto escalators with a slimmer body so they can step off the top lip
  const onEsc = z.d.boss && z.escPath; const hit = pushOut(z.pos, onEsc ? Math.min(z.d.r, 0.6) : z.d.r, onEsc ? 0.8 : z.d.h);
  // gravity / floors / ramps
  z.vy -= 18 * dt; z.pos.y += z.vy * dt; const gy = groundAt(z.pos.x, z.pos.z, z.pos.y);
  if (z.pos.y <= gy) { if (z.vy < -11 && !z.d.boss) z.stun = Math.max(z.stun, 0.6); z.pos.y = gy; z.vy = 0; z.onG = true; }
  else if (z.onG && z.vy <= 0 && z.pos.y - gy < 0.45) { z.pos.y = gy; z.vy = 0; }
  else z.onG = false;
  // climb low obstacles in the way (cars, counters, window sills; railings only to drop down to prey below)
  if (hit && z.onG && !z.d.boss && !z.pinning) {
    const rise = hit.h - z.pos.y, vl = Math.hypot(z.vel.x, z.vel.z);
    const ok = rise > 0.45 && rise < 2.4 && vl > 1 && !hit.noclimb && (!hit.rail || (z.dropper && z.target && z.target.pos.y < z.pos.y - 2));
    if (ok) { z.climbT = (z.climbT || 0) + dt; if (z.climbT > 0.2) { z.climb = { top: hit.h, dx: z.vel.x / vl, dz: z.vel.z / vl, t: 0 }; z.climbT = 0; } } else z.climbT = 0;
  }
  if (hit && !z.climb && z._goal && (!z.slide || z.slide.t <= 0) && !(hit.h - z.pos.y > 0.45 && hit.h - z.pos.y < 2.4 && !hit.noclimb && !hit.rail)) { const sd = slideDir(z.pos, hit, z._goal); if (sd) { const into = sd.x === 0 ? Math.abs(z.vel.x) : Math.abs(z.vel.z); if (into > 0.6) z.slide = { x: sd.x, z: sd.z, t: 0.4 }; } }
  // nudge if wedged
  const moved = (z.pos.x - bx) ** 2 + (z.pos.z - bz) ** 2;
  if (z.vel.lengthSq() > 4 && moved < 1e-4 && !z.climb) { z.stuckT = (z.stuckT || 0) + dt; if (z.stuckT > 0.7) { z.vel.x += rand(-5, 5); z.vel.z += rand(-5, 5); z.stuckT = 0; } }
}
function meleeHit(z, t, dmg, cd) { if (z.atkCd <= 0) { hurt(t, dmg, z, z.d.common); z.atkCd = cd; z.atkT = G.time; } }
function commonAI(z, dt, t, goal) {
  z.atkCd -= dt;
  const L = steer(z, goal, d_speed(z), dt, goal === t.pos ? 0.9 : 0.5);
  if (goal === t.pos && L < 1.25 && Math.abs(t.pos.y - z.pos.y) < 1.2) meleeHit(z, t, z.d.dmg, 1.0);
  if (Math.random() < 0.002) sfx('groan', clamp(0.25 - Math.sqrt(dist2(z.pos, player.pos)) / 120, 0, 0.25));
}
function d_speed(z) { return z.d.speed * z.speedMul * (z.burn > 0 ? 1.15 : 1) * (z.limp > 0 ? 0.5 : 1); }
function retreatOrApproach(z, t, dt, want) { const L = Math.sqrt(dist2(z.pos, t.pos)); if (L > want + 2) steer(z, t.pos, z.d.speed, dt); else if (L < want - 3) { const away = { x: z.pos.x + (z.pos.x - t.pos.x), z: z.pos.z + (z.pos.z - t.pos.z) }; steer(z, away, z.d.speed * 0.8, dt); } else { z.vel.multiplyScalar(0.9); moveZ(z, dt); } return L; }
function bloaterAI(z, dt, t) {
  z.ab.cd -= dt; z.atkCd -= dt; const L = steer(z, t.pos, z.d.speed, dt, 1);
  if (L < 5 && z.ab.cd <= 0 && los(z.pos, t.pos, 1.4, 1)) { z.ab.cd = 20; sfx('vomit', 0.8); spawnPuff(z.pos.clone().setY(1.3), 0x9acd32, 20, 3); survivors.forEach(s => { if (!s.dead && dist2(s.pos, z.pos) < 30 && los(z.pos, s.pos, 1.3, 1)) bile(s); }); }
  if (L < 1.3) meleeHit(z, t, z.d.dmg, 1.2);
}
function lasherAI(z, dt, t) {
  z.ab.cd -= dt;
  if (z.pinning) { const v = z.pinning; const dx = z.pos.x - v.pos.x, dz = z.pos.z - v.pos.z; const L = Math.hypot(dx, dz); if (L > 1.4) { v.pos.x += dx / L * 2.6 * dt; v.pos.z += dz / L * 2.6 * dt; pushOut(v.pos, 0.4); } else { z.atkCd -= dt; if (z.atkCd <= 0) { hurt(v, 5, z); z.atkCd = 0.5; } }
    if (v.incap === false && L > 1.4) { z.atkCd -= dt; if (z.atkCd <= 0) { hurt(v, 2, z); z.atkCd = 1; } }
    drawTongue(z, v); if (v.dead || !los(z.pos, v.pos, 1.5, 1) && L > 3) { releasePin(z); z.ab.cd = 12; } z.vel.set(0, 0, 0); return; }
  hideTongue(z);
  const L = retreatOrApproach(z, t, dt, 16);
  if (L < 26 && z.ab.cd <= 0 && !t.pinnedBy && !t.incap && los(z.pos, t.pos, 1.5, 1)) { z.pinning = t; t.pinnedBy = z; z.ab.cd = 14; sfx('tongue', 0.7); callout(`${t.name} grabbed by Lasher!`, '#ff9de0'); }
}
const tongueMat = new THREE.MeshBasicMaterial({ color: 0xff7fae });
function drawTongue(z, v) { if (!z.tongue) { z.tongue = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), tongueMat); worldGroup.add(z.tongue); } const a = new THREE.Vector3(z.pos.x, z.pos.y + 1.15, z.pos.z), b = new THREE.Vector3(v.pos.x, v.pos.y + 1.0, v.pos.z); const mid = a.clone().add(b).multiplyScalar(0.5); z.tongue.position.copy(mid); z.tongue.scale.y = a.distanceTo(b); z.tongue.lookAt(b); z.tongue.rotateX(Math.PI / 2); z.tongue.visible = true; }
function hideTongue(z) { if (z.tongue) z.tongue.visible = false; }
function pouncerAI(z, dt, t) {
  z.ab.cd -= dt;
  if (z.pinning) { const v = z.pinning; z.pos.set(v.pos.x + 0.3, v.pos.y + 0.2, v.pos.z + 0.3); z.atkCd -= dt; if (z.atkCd <= 0) { hurt(v, 5, z); z.atkCd = 0.4; } if (v.dead) releasePin(z); return; }
  if (z.ab.leaping) { z.ab.lt += dt; z.pos.addScaledVector(z.vel, dt); z.ab.vy -= 16 * dt; z.ab.gy = groundAt(z.pos.x, z.pos.z, z.pos.y); z.pos.y = Math.max(z.ab.gy, z.pos.y + z.ab.vy * dt); pushOut(z.pos, z.d.r);
    for (const s of survivors) if (!s.dead && !s.pinnedBy && !s.incap && dist2(s.pos, z.pos) < 1.3 && Math.abs(s.pos.y - z.pos.y) < 1.6) { z.pinning = s; s.pinnedBy = z; z.ab.leaping = false; callout(`${s.name} pounced!`, '#ff9de0'); sfx('screech', 0.7); hurt(s, 5, z); return; }
    if (z.pos.y <= z.ab.gy + 0.01 && z.ab.lt > 0.2) { z.ab.leaping = false; z.ab.cd = 2.5; } return; }
  z.crouch = true; const L = Math.sqrt(dist2(z.pos, t.pos));
  if (L < 15 && L > 2 && z.ab.cd <= 0 && !t.pinnedBy && los(z.pos, t.pos, 1, 1)) { z.ab.leaping = true; z.ab.lt = 0; const dx = t.pos.x - z.pos.x, dz = t.pos.z - z.pos.z; const sp = Math.max(10, L * 1.7); z.vel.set(dx / L * sp, 0, dz / L * sp); z.ab.vy = 5.5; sfx('screech', 0.6); return; }
  steer(z, t.pos, z.d.speed, dt);
}
function rammerAI(z, dt, t) {
  z.ab.cd -= dt;
  if (z.pinning) { const v = z.pinning; if (z.ab.charging) { z.pos.addScaledVector(z.ab.dir, 12 * dt); const b = z.pos.clone(); pushOut(z.pos, z.d.r); v.pos.set(z.pos.x + z.ab.dir.x * 0.8, z.pos.y, z.pos.z + z.ab.dir.z * 0.8); z.ab.ct += dt; if (b.distanceToSquared(z.pos) > 1e-4 || z.ab.ct > 2) { z.ab.charging = false; hurt(v, 10, z); shake(0.4); } }
    else { z.atkCd -= dt; if (z.atkCd <= 0) { hurt(v, 15, z); z.atkCd = 1; shake(0.15); } v.pos.set(z.pos.x + z.ab.dir.x * 0.9, z.pos.y, z.pos.z + z.ab.dir.z * 0.9); } if (v.dead) releasePin(z); return; }
  if (z.ab.charging) {
    z.ab.ct += dt; const b = z.pos.clone(); z.pos.addScaledVector(z.ab.dir, 12 * dt); pushOut(z.pos, z.d.r);
    for (const s of survivors) if (!s.dead && dist2(s.pos, z.pos) < 1.6) { if (!z.pinning && !s.pinnedBy && !s.incap) { z.pinning = s; s.pinnedBy = z; callout(`${s.name} rammed!`, '#ff9de0'); sfx('roar', 0.5, 1.5); } else if (s !== z.pinning) { hurt(s, 8, z); knock(s, z.ab.dir, 9); } }
    if (b.distanceToSquared(z.pos) < 1e-4 || z.ab.ct > 2.2) { z.ab.charging = false; z.ab.cd = 9; z.stun = 0.8; shake(0.25); } return;
  }
  const L = Math.sqrt(dist2(z.pos, t.pos));
  if (L < 18 && L > 4 && z.ab.cd <= 0 && los(z.pos, t.pos, 1, 1)) { z.ab.charging = true; z.ab.ct = 0; z.ab.dir = new THREE.Vector3(t.pos.x - z.pos.x, 0, t.pos.z - z.pos.z).normalize(); sfx('roar', 0.6, 1.4); return; }
  steer(z, t.pos, z.d.speed, dt, 1.2); z.atkCd -= dt; if (L < 1.6) meleeHit(z, t, z.d.dmg, 1.4);
}
function riderAI(z, dt, t) {
  z.ab.cd -= dt;
  if (z.pinning) { const v = z.pinning; z.ab.wt -= dt; if (z.ab.wt <= 0) { z.ab.wd = rand(0, TAU); z.ab.wt = rand(0.8, 1.6); }
    v.vel.x = Math.cos(z.ab.wd) * 2.6; v.vel.z = Math.sin(z.ab.wd) * 2.6; if (!v.isPlayer) moveBody(v, dt, 0.4); else { v.pos.x += v.vel.x * dt; v.pos.z += v.vel.z * dt; pushOut(v.pos, 0.4); }
    z.pos.set(v.pos.x, v.pos.y + 0.9, v.pos.z); z.atkCd -= dt; if (z.atkCd <= 0) { hurt(v, 4, z); z.atkCd = 1; } if (v.dead || v.incap) releasePin(z); return; }
  z.pos.y = Math.max(groundAt(z.pos.x, z.pos.z, z.pos.y), z.pos.y - 6 * dt);
  const L = steer(z, t.pos, z.d.speed, dt, 0.5);
  if (L < 2.4 && z.ab.cd <= 0 && !t.pinnedBy && !t.incap) { z.pinning = t; t.pinnedBy = z; z.ab.wt = 0; sfx('laugh', 0.7); callout(`${t.name} is being ridden!`, '#ff9de0'); }
  if (Math.random() < 0.01) sfx('laugh', 0.3);
}
function spewerAI(z, dt, t) {
  z.ab.cd -= dt; const L = retreatOrApproach(z, t, dt, 14);
  if (L < 22 && z.ab.cd <= 0 && los(z.pos, t.pos, 1.6, 0.5)) { z.ab.cd = 12; const from = z.pos.clone().setY(1.6); const dir = new THREE.Vector3(t.pos.x - z.pos.x, 0, t.pos.z - z.pos.z); const fl = dir.length(); dir.normalize(); dir.y = 0.05 + fl * 0.012; dir.normalize(); throwProjectile('acid', from, dir, z); sfx('spit', 0.7); }
}
function juggernautAI(z, dt, t) {
  z.ab.cd -= dt; z.atkCd -= dt; const L = Math.sqrt(dist2(z.pos, t.pos));
  if (z.ab.throwT > 0) { z.ab.throwT -= dt; z.vel.multiplyScalar(0.8); moveZ(z, dt); if (z.ab.throwT <= 0) { const from = z.pos.clone().setY(3.2); const dir = new THREE.Vector3(t.pos.x - z.pos.x, 0, t.pos.z - z.pos.z); const fl = dir.length(); dir.normalize(); dir.y = 0.08 + fl * 0.01; dir.normalize(); throwProjectile('rock', from, dir, z); } return; }
  if (L > 12 && L < 40 && z.ab.cd <= 0 && !z.escPath && los(z.pos, t.pos, 3, 1)) { z.ab.cd = 7; z.ab.throwT = 1.0; sfx('roar', 0.7); return; }
  steer(z, t.pos, z.d.speed * (z.burn > 0 ? 1.2 : 1), dt, 1.6);
  if (L < 2.6 && z.atkCd <= 0) { z.atkCd = 1.5; z.atkT = G.time; hurt(t, t.incap ? 50 : z.d.dmg, z); knock(t, new THREE.Vector3(t.pos.x - z.pos.x, 0, t.pos.z - z.pos.z), 11); shake(0.6); sfx('explosion', 0.3, 1.6); }
  // smash cars out of the way
  if (Math.random() < 0.01) sfx('roar', 0.35, 0.8);
}
// ---------- boss mobility: never let a boss get stranded on the wrong floor ----------
function bossStuckCheck(z, t, dt) {
  if (z.ab.act || z.leap || z.ab.throwT > 0) return;
  z.skT = (z.skT || 0) + dt; if (!z.skP) z.skP = z.pos.clone();
  if (z.skT < 2.5) return;
  const mv = Math.hypot(z.pos.x - z.skP.x, z.pos.z - z.skP.z) + Math.abs(z.pos.y - z.skP.y);
  const diffFloor = Math.abs(t.pos.y - z.pos.y) > 2.5, far = dist2h(z.pos, t.pos) > 16;
  z.skN = mv < 1.2 && far ? (z.skN || 0) + 1 : 0; z.offT = diffFloor ? (z.offT || 0) + z.skT : 0; z.skP.copy(z.pos); z.skT = 0;
  if ((z.skN >= 2 && (diffFloor || far)) || z.offT > 26) bossLeap(z, t);
}
function bossLeap(z, t) {
  const dx = z.pos.x - t.pos.x, dz = z.pos.z - t.pos.z, L = Math.hypot(dx, dz) || 1; let dest = null; const tmp = V3(0, 0, 0);
  for (const [r, a] of [[4, 0], [4, 0.7], [4, -0.7], [3, 1.6], [3, -1.6], [5, 3.1], [2, 0]]) {
    const ca = Math.cos(a), sa = Math.sin(a), ux = (dx * ca - dz * sa) / L, uz = (dx * sa + dz * ca) / L;
    const x = t.pos.x + ux * r, zz = t.pos.z + uz * r, y = groundAt(x, zz, t.pos.y + 0.6);
    if (Math.abs(y - t.pos.y) > 0.7) continue; tmp.set(x, y, zz); pushOut(tmp, z.d.r, 1.7); if (Math.hypot(tmp.x - x, tmp.z - zz) > 0.3) continue;
    dest = tmp.clone(); break;
  }
  if (!dest) dest = t.pos.clone();
  const span = Math.hypot(dest.x - z.pos.x, dest.z - z.pos.z);
  z.leap = { a: z.pos.clone(), b: dest, t: 0, dur: clamp(span / 13, 0.9, 1.9), h: Math.max(3, dest.y - z.pos.y + 3.5) };
  z.escPath = null; z.vel.set(0, 0, 0); z.vy = 0; z.skN = 0; z.offT = 0; z.climb = null;
  sfx('roar_long', clamp(1 - Math.sqrt(dist2(z.pos, player.pos)) / 70, 0.3, 1), 1.1);
  if (dist2(z.pos, player.pos) < 3600) callout(`The ${z.d.name} LEAPS after you!`, '#ff5050');
}
function updateLeap(z, dt) {
  const l = z.leap; l.t += dt / l.dur; const k = Math.min(1, l.t);
  z.pos.set(l.a.x + (l.b.x - l.a.x) * k, l.a.y + (l.b.y - l.a.y) * k + Math.sin(Math.PI * k) * l.h, l.a.z + (l.b.z - l.a.z) * k);
  z.yaw = Math.atan2(l.b.x - l.a.x, l.b.z - l.a.z);
  if (k < 1) return;
  z.pos.copy(l.b); z.leap = null; z.onG = true; z.vy = 0; z.stun = 0.5; z.skP = z.pos.clone(); z.skT = 0;
  const pd = Math.sqrt(dist2(z.pos, player.pos)); shake(clamp(0.9 - pd / 40, 0, 0.9)); sfx('explosion', clamp(0.8 - pd / 60, 0.1, 0.8), 0.6);
  spawnPuff(z.pos.clone().setY(z.pos.y + 0.3), 0x7a6e66, 26, 5);
  for (const s of survivors) if (!s.dead && dist2(s.pos, z.pos) < 16 && Math.abs(s.pos.y - z.pos.y) < 2) { hurt(s, 14, z); knock(s, V3(s.pos.x - z.pos.x, 0, s.pos.z - z.pos.z), 10); }
}
function updateWailer(z, dt) {
  if (z.state === 'idle') {
    z.crouch = true; z.vis.mesh.scale.y = 0.75;
    let startle = 0; for (const s of survivors) { if (s.dead) continue; const d2 = dist2(s.pos, z.pos); if (d2 < 64) startle += (64 - d2) / 64 * dt * 0.5 * (s.isPlayer && flashlight.visible ? 1.6 : 1); }
    if (G.noise && dist2(G.noise.pos, z.pos) < 400) startle += dt * 0.6;
    z.ab.anger = (z.ab.anger || 0) + startle; z.ab.anger = Math.max(0, z.ab.anger - dt * 0.05);
    z.ab.cryT = (z.ab.cryT || 0) - dt; if (z.ab.cryT <= 0) { z.ab.cryT = 5; sfx('cry', clamp(0.9 - Math.sqrt(dist2(z.pos, player.pos)) / 40, 0, 0.9)); }
    G.wailerNear = clamp(1 - Math.sqrt(dist2(z.pos, player.pos)) / 30, 0, 1);
    if (z.ab.anger >= 1) startleWailer(z, survivors.filter(s => !s.dead).sort((a, b) => dist2(a.pos, z.pos) - dist2(b.pos, z.pos))[0]);
    return;
  }
  z.crouch = false; z.vis.mesh.scale.y = 1; G.wailerNear = 0;
  const t = z.target; if (!t || t.dead || t.incap && z.ab.hit) { // flee after incapping
    z.ab.flee = (z.ab.flee || 0) + dt; steer(z, { x: z.pos.x, z: z.pos.z - 40 }, 7, dt); if (z.ab.flee > 6) { z.dead = true; z.deathT = 1.5; } return; }
  const L = steer(z, t.pos, z.d.speed, dt, 0.8); z.atkCd -= dt;
  if (L < 1.4 && z.atkCd <= 0) { z.atkCd = 1; z.atkT = G.time; const D = DIFFICULTY[G.diff]; if (D.wailerKill) die(t); else if (D.wailerIncap) { incapacitate(t); } else hurt(t, 60, z); z.ab.hit = true; shake(0.6); sfx('screech', 0.9); }
}
function startleWailer(z, by) { if (z.state !== 'idle' || !by) return; z.state = 'chase'; z.target = by; sfx('screech', 1); sfx('horde', 0.4); callout('THE WAILER IS STARTLED!', '#ff5050'); G.tension = 1; }
function abominationAI(z, dt, t) {
  z.ab.cd -= dt; z.atkCd -= dt; const enraged = z.hp < z.maxHp * 0.5; const L = Math.sqrt(dist2(z.pos, t.pos));
  if (z.ab.act) {
    const a = z.ab.act; a.t += dt;
    if (a.kind === 'slam') { a.ring.material.opacity = 0.25 + 0.4 * (a.t / 1.3); if (a.t >= 1.3) { worldGroup.remove(a.ring); shake(0.9); sfx('explosion', 0.8, 0.7); spawnPuff(z.pos.clone().setY(0.4), 0x7a6e66, 30, 6); for (const s of survivors) if (!s.dead && dist2(s.pos, z.pos) < 49) { hurt(s, 28, z); knock(s, new THREE.Vector3(s.pos.x - z.pos.x, 0, s.pos.z - z.pos.z), 12); } z.ab.act = null; } }
    else if (a.kind === 'charge') { const b = z.pos.clone(); z.pos.addScaledVector(a.dir, 13 * dt); pushOut(z.pos, z.d.r); for (const s of survivors) if (!s.dead && dist2(s.pos, z.pos) < 4 && !a.hit.has(s)) { a.hit.add(s); hurt(s, 25, z); knock(s, a.dir, 14); } if (b.distanceToSquared(z.pos) < 1e-4 || a.t > 2.2) { z.ab.act = null; z.stun = 1.2; shake(0.5); } }
    else if (a.kind === 'throw') { if (a.t >= 0.9) { const from = z.pos.clone().setY(4); const dir = new THREE.Vector3(t.pos.x - z.pos.x, 0, t.pos.z - z.pos.z); const fl = dir.length(); dir.normalize(); dir.y = 0.07 + fl * 0.01; dir.normalize(); throwProjectile('rock', from, dir, z); if (enraged) { const d2 = dir.clone(); d2.x += 0.15; throwProjectile('rock', from, d2.normalize(), z); } z.ab.act = null; } }
    else if (a.kind === 'summon') { if (a.t >= 1.2) { G.mobQueue += 22; z.ab.act = null; } }
    return;
  }
  if (z.ab.cd <= 0) {
    z.ab.cd = enraged ? 3.2 : 4.5; const r = Math.random(); const same = Math.abs(t.pos.y - z.pos.y) < 2 && !z.escPath;
    if (L < 7 && same) { const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 7, 32), new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.25, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(z.pos.x, 0.08, z.pos.z); worldGroup.add(ring); z.ab.act = { kind: 'slam', t: 0, ring }; sfx('roar', 0.8, 0.6); return; }
    if (r < 0.4 && L > 8 && same) { z.ab.act = { kind: 'charge', t: 0, dir: new THREE.Vector3(t.pos.x - z.pos.x, 0, t.pos.z - z.pos.z).normalize(), hit: new Set() }; sfx('roar', 0.8, 0.9); return; }
    if (r < 0.75 && !z.escPath) { z.ab.act = { kind: 'throw', t: 0 }; sfx('roar', 0.6, 1.1); return; }
    if (z.escPath) { z.ab.cd = 1; } else {
    z.ab.act = { kind: 'summon', t: 0 }; sfx('horde', 0.9); callout(`${z.d.name} calls the horde!`, '#ff5050'); return; }
  }
  steer(z, t.pos, z.d.speed * (enraged ? 1.3 : 1), dt, 2.2);
  if (L < 3 && z.atkCd <= 0) { z.atkCd = 1.3; z.atkT = G.time; hurt(t, z.d.dmg, z); knock(t, new THREE.Vector3(t.pos.x - z.pos.x, 0, t.pos.z - z.pos.z), 10); shake(0.5); }
}

// ============================================================
//  DIRECTOR
// ============================================================
function teamCentroid() { const a = survivors.filter(s => !s.dead); const c = new THREE.Vector3(); a.forEach(s => c.add(s.pos)); return a.length ? c.divideScalar(a.length) : c; }
function furthestZ() { return Math.min(...survivors.filter(s => !s.dead).map(s => s.pos.z)); }
function spawnPointNear(minD, maxD, preferAhead = 0.6) {
  const c = teamCentroid();
  for (let i = 0; i < 20; i++) {
    const ahead = Math.random() < preferAhead; const dz = rand(minD, maxD) * (ahead ? -1 : 1); const x = rand(-11, 11), z = clamp(c.z + dz, LEVEL_END + 15, -2);
    if (!gate.open && ((c.z > -175 && z < -176) || (c.z < -175 && z > -174))) continue;
    if (c.z > -12 && z > -14) continue; // never inside start room
    const p = new THREE.Vector3(x, 0, z); let ok = true;
    for (const s of survivors) if (!s.dead && dist2(s.pos, p) < minD * minD * 0.6) ok = false;
    if (ok && !survivors.some(s => s.human && !s.dead && los(s.pos, p, 1.3, 1) && dist2(s.pos, p) < 900)) return p;
    if (ok && i > 14) return p;
  }
  return new THREE.Vector3(rand(-10, 10), 0, clamp(c.z - maxD, LEVEL_END + 15, -15));
}
function spawnMob(n) {
  const alive = zombies.filter(z => !z.dead && z.d.common).length; n = Math.min(n, DIFFICULTY[G.diff].cap - alive); if (n <= 0) return 0;
  const p = STG.spawnPoint(28, 45, 0.6);
  for (let i = 0; i < n; i++) { const q = STG.scatter(p); spawnZombie(STG.commonType(), q.x, q.z, { y: q.y }); }
  return n;
}
const SPECIALS = ['bloater', 'lasher', 'pouncer', 'rammer', 'rider', 'spewer'];
function spawnSpecial(type) {
  const alive = zombies.filter(z => !z.dead && z.d.special); if (alive.length >= DIFFICULTY[G.diff].maxSpec) return;
  type = type || SPECIALS.filter(t => !alive.some(z => z.type === t))[(Math.random() * 6) | 0] || SPECIALS[(Math.random() * 6) | 0];
  const p = STG.spawnPoint(20, 34, 0.55); spawnZombie(type, p.x, p.z, { y: p.y });
}
function populateWanderers() {
  const wd = DIFFICULTY[G.diff].horde; for (let z = -20; z > -405; z -= 6) { if (z < -330 && z > -350) continue; const n = Math.floor((Math.random() < 0.6 ? 1 : 2) * wd + Math.random()); for (let i = 0; i < n; i++) { const r = Math.random(); spawnZombie(r < 0.47 ? 'walker_m' : r < 0.94 ? 'walker_f' : 'hazmat', rand(-11, 11), z + rand(-3, 3), { state: 'idle' }); } }
  const w = spawnZombie('wailer', 3, -232, { state: 'idle' }); w.vis.mesh.scale.y = 0.75;
}
function updateDirector(dt) {
  const D = DIFFICULTY[G.diff];
  G.intensity = Math.max(0, G.intensity - dt * 0.03);
  const fz = furthestZ(); G.progress = STG.progress(); const started = STG.started();
  if (G.relax > 0) G.relax -= dt; else if (G.intensity > 0.85) G.relax = rand(20, 30);
  // queued mobs (bile, lure, abomination)
  G.mobQueue = Math.min(G.mobQueue, 120); if (G.mobQueue > 0) { G.mobQueue -= Math.max(0, spawnMob(Math.min(G.mobQueue, 8))); }
  // regular mobs
  G.mobT -= dt; if (G.mobT <= 0 && G.relax <= 0 && started && !G.noMobs) { G.mobT = rand(55, 85) / D.horde; G.mobQueue += Math.round(rand(30, 45) * D.horde); sfx('horde', 0.55); G.tension = 0.8; callout('Here they come!', '#ffd34d'); }
  // specials
  G.specT -= dt; if (G.specT <= 0 && started && G.relax <= 0) { G.specT = rand(18, 30) / D.specRate; spawnSpecial(); if (D.specPairs && Math.random() < 0.6) spawnSpecial(); }
  STG.director(dt, D, fz);
  // tension music
  const near = zombies.filter(z => !z.dead && z.state !== 'idle' && dist2(z.pos, player.pos) < 400).length;
  G.tension = Math.max(G.tension - dt * 0.05, clamp(near / 25, 0, 1), G.boss && !G.boss.dead ? 0.9 : 0);
  setTension(G.tension);
  // lure / noise decay
  if (G.lure) { G.lure.t -= dt; if (G.lure.t <= 0) G.lure = null; }
  G.noise = null;
  // car alarm
  if (alarmCar && !G.alarmed) { for (const s of survivors) if (s.human && s.fireCd > 0 && dist2(s.pos, alarmCar.g.position) < 9 && Math.random() < 0.01) triggerAlarm(); }
}

// ============================================================
//  STAGE 1 — THE STREETS
// ============================================================
const STAGE1 = {
  id: 1, name: 'The Streets',
  build() { buildLevel(); },
  loot() { placePickups(); },
  wanderers() { populateWanderers(); },
  spawnPoint: (a, b, c) => spawnPointNear(a, b, c),
  scatter: p => ({ x: clamp(p.x + rand(-7, 7), -11, 11), y: 0, z: p.z + rand(-9, 9) }),
  commonType() { const r = Math.random(); return r < 0.45 ? 'walker_m' : r < 0.9 ? 'walker_f' : 'hazmat'; },
  started: () => furthestZ() < -15,
  progress: () => clamp(-furthestZ() / -LEVEL_END, 0, 1),
  director(dt, D, fz) {
    // crescendo
    if (G.crescendo > 0) { G.crescendo -= dt; G.crescT -= dt; if (G.crescT <= 0) { G.crescT = 3; spawnMob(Math.round(10 * D.horde)); if (Math.random() < 0.25) spawnSpecial(); } $('objective').textContent = `Hold out! Gate opens in ${Math.ceil(G.crescendo)}s`; if (G.crescendo <= 0) openGate(); }
    // scripted juggernaut
    if (!G.jugSpawned && fz < -262) { G.jugSpawned = true; const j = spawnZombie('juggernaut', 0, -305); G.boss = j; sfx('roar_long', 1); callout('JUGGERNAUT!', '#ff3b3b'); G.tension = 1; shake(0.5); }
    // finale
    if (!G.finale && fz < -342) startFinale();
    if (G.finale && G.bossFinal && !G.bossFinal.dead) { G.finT -= dt; if (G.finT <= 0) { G.finT = 20 / D.horde; G.mobQueue += Math.round(22 * D.horde); if (Math.random() < 0.6) spawnSpecial(); } }
    // objective marker for the minimap
    if (!G.finale) { if (!gate.open) G.obj = fz > -78 && !G.sawGas ? V3(8, 0, -88) : V3(10.5, 0, -169.2); else G.obj = V3(0, 0, -390); if (fz < -82) G.sawGas = true; }
    else G.obj = G.bossFinal && !G.bossFinal.dead ? G.bossFinal.pos : V3(0, 0, -414);
  },
  winCheck() {
    if (G.finale && G.bossFinal?.dead && !G.won) { const living = survivors.filter(s => !s.dead); if (living.length && living.every(s => s.pos.z < -411 && !s.incap)) victory(); else if (player.pos.z < -411) { survivors.forEach(s => { if (!s.dead && !s.human && !s.incap && s.pos.z > -411 && dist2(s.pos, player.pos) > 25) { s.pos.set(rand(-3, 3), 0, -414); } }); $('objective').textContent = 'Waiting for teammates… (revive anyone down)'; } }
  },
  begin(checkpoint) {
    const startZ = checkpoint || 6.5;
    SURVIVORS.forEach((d, i) => { const s = newSurvivor(d, i === G.charIdx, [-1.5, 1.5, -1.5, 1.5][i], startZ + [0, 0, 1.5, 1.5][i]); if (i === G.charIdx) player = s; });
    if (checkpoint) { survivors.forEach(s => { giveWeapon(s, ['ak47', 'auto_shotgun', 'm16', 'scar'][survivors.indexOf(s)]); s.slot = 'primary'; s.inv.medkit = 'medkit'; s.inv.pills = 'pills'; }); gate.open = true; openGate(); G.checkpoint = checkpoint; zombies.forEach(z => { if (z.pos.z > checkpoint - 20) { z.dead = true; z.deathT = 2; } }); if (checkpoint <= -330) { G.jugSpawned = true; } }
    else startDoor.col.disabled = false;
    $('objective').textContent = checkpoint ? 'Continue to the evac safe room' : 'Grab weapons and leave the safe room';
    if (!checkpoint) setTimeout(() => { if (G.running && G.stage === 1) { startDoor.col.disabled = true; openDoor(startDoor, -1); sfx('door_open', 0.9); $('objective').textContent = 'Reach the gas station supplies, then the gate'; } }, 3500);
  },
};
// ============================================================
//  STAGE 2 — SUNNY PLAZA MALL (parking lot → shutter defence → 3 floors → rooftop chopper finale)
// ============================================================
const M = { FH: 5, X: 30, Z0: 0, Z1: -70, VOID: { x0: -10, x1: 10, z0: -50, z1: -14 }, ROOF: 15, ENT: [-12, 0, 12] };
const MALL_BANDS = [[0, -14], [-14, -28], [-28, -42], [-42, -56]];
const MALL_SHOPS = { // [floor][side 0=left 1=right][band]
  0: [['FASHION', 'clothes', '#d8487c'], ['PHARMACY', 'pharmacy', '#2fa36f'], ['TOYLAND', 'toys', '#f29a2e'], ['SHOES', 'clothes', '#7a5cc8'], ['SUPERMART', 'market', '#3f8fd8'], ['SPORTS', 'sports', '#3aa35a'], ['PHONE+', 'tech', '#2b2b38'], ['BOOKS', 'market', '#8a5a3a']],
  1: [['GUN & AMMO', 'guns', '#c23a2e'], ['HARDWARE', 'hardware', '#e0a020'], ['KIDS', 'toys', '#3fb7c9'], ['CAFE', 'food', '#6b4a32'], ['ELECTRO', 'tech', '#3050b8'], ['BEAUTY', 'clothes', '#e86aa8'], ['MUSIC', 'tech', '#5a3a8a'], ['GAMES', 'tech', '#20a080']],
  2: [['BURGER', 'food', '#e04a2a'], ['NOODLES', 'food', '#c8302a'], ['BUBBLE TEA', 'food', '#8a5ad8'], ['PIZZA', 'food', '#e08a20'], ['CINEMA', 'cinema', '#20202a'], ['ARCADE', 'tech', '#e020a0'], ['KARAOKE', 'cinema', '#a02060'], ['DESSERTS', 'food', '#f070a0']],
};
const MALLPROP_IDS = ['m_escalator', 'm_kiosk', 'm_clothes_rack', 'm_shelf', 'm_foodcourt_table', 'm_bench', 'm_fountain', 'm_cart', 'm_vending', 'm_atm', 'm_shutter', 'm_checkout', 'm_directory', 'm_helicopter', 'm_generator', 'm_barricade'];
// procedural placeholder now; swaps to your Tripo GLB automatically once it is uploaded with the same id
// procedural placeholder until the GLB arrives; then the Tripo model near (LOD) and the cheap placeholder far away
// fit: number = target height, or { h } / { w } (longest horizontal side), plus optional { rot, lod, onGLB }
const PROP_LOD = 32;
function mallProp(id, x, y, z, rotY, fit, fallback) {
  const o = typeof fit === 'number' ? { h: fit } : fit;
  const holder = new THREE.LOD(); holder.position.set(x, y, z); holder.rotation.y = rotY; worldGroup.add(holder);
  const fb = fallback ? fallback() : new THREE.Group(); holder.addLevel(fb, 0);
  tryGLB(id).then(g => {
    if (!g || !holder.parent) return;
    const box = new THREE.Box3().setFromObject(g.scene); const sz = box.getSize(new THREE.Vector3());
    const sc = o.w ? o.w / Math.max(sz.x, sz.z) : o.h / (sz.y || 1);
    const m = g.scene.clone(true); m.scale.setScalar(sc);
    const inner = new THREE.Group(); inner.rotation.y = o.rot || 0; inner.add(m);
    m.position.set(-(box.min.x + sz.x / 2) * sc, -box.min.y * sc, -(box.min.z + sz.z / 2) * sc);
    holder.levels.length = 0; holder.children.length = 0; holder.addLevel(inner, 0);
    if (o.lod !== false && fallback) holder.addLevel(fb, o.lod || PROP_LOD); else fb.removeFromParent();
    if (o.onGLB) o.onGLB(holder, inner, sz.clone().multiplyScalar(sc));
  });
  return holder;
}
const pm = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
const lm = c => new THREE.MeshLambertMaterial({ color: c });
function grp(...ms) { const g = new THREE.Group(); ms.forEach(m => g.add(m)); return g; }
// ---- procedural mall props ----
const FB = {
  bench: () => grp(pm(new THREE.BoxGeometry(2, 0.12, 0.6), lm(0xb07a44), 0, 0.45, 0), pm(new THREE.BoxGeometry(2, 0.5, 0.1), lm(0xb07a44), 0, 0.75, -0.28), pm(new THREE.BoxGeometry(0.1, 0.45, 0.5), lm(0x3a3a40), -0.9, 0.22, 0), pm(new THREE.BoxGeometry(0.1, 0.45, 0.5), lm(0x3a3a40), 0.9, 0.22, 0)),
  planter: () => grp(pm(new THREE.CylinderGeometry(0.6, 0.5, 0.8, 12), lm(0xe9e4da), 0, 0.4, 0), pm(new THREE.CylinderGeometry(0.08, 0.1, 1.6, 6), lm(0x8a5a3a), 0, 1.4, 0), pm(new THREE.ConeGeometry(0.9, 0.7, 7), lm(0x3aa35a), 0, 2.3, 0)),
  kiosk: () => grp(pm(new THREE.BoxGeometry(2.2, 1.0, 1.4), lm(0xc23a2e), 0, 0.5, 0), pm(new THREE.BoxGeometry(2.3, 0.08, 1.5), lm(0xe9e4da), 0, 1.04, 0), pm(new THREE.BoxGeometry(0.08, 1.4, 0.08), lm(0x8a5a3a), -1.05, 1.75, 0.65), pm(new THREE.BoxGeometry(0.08, 1.4, 0.08), lm(0x8a5a3a), 1.05, 1.75, 0.65), pm(new THREE.BoxGeometry(2.5, 0.12, 1.7), new THREE.MeshLambertMaterial({ map: canvasTex(64, 16, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#fff' : '#d23a3a'; g.fillRect(i * 8, 0, 8, h); } }) }), 0, 2.5, 0)),
  fountain: () => grp(pm(new THREE.CylinderGeometry(3, 3.1, 0.7, 24), lm(0xe9e4da), 0, 0.35, 0), pm(new THREE.CylinderGeometry(2.7, 2.7, 0.05, 24), new THREE.MeshLambertMaterial({ color: 0x4aa8e0, emissive: 0x0a3050 }), 0, 0.62, 0), pm(new THREE.CylinderGeometry(0.35, 0.5, 1.6, 10), lm(0xe9e4da), 0, 1.2, 0), pm(new THREE.CylinderGeometry(1.3, 0.9, 0.3, 16), lm(0xe9e4da), 0, 2.0, 0), pm(new THREE.CylinderGeometry(1.1, 1.1, 0.05, 16), new THREE.MeshLambertMaterial({ color: 0x4aa8e0, emissive: 0x0a3050 }), 0, 2.15, 0)),
  cart: () => grp(pm(new THREE.BoxGeometry(0.6, 0.45, 0.9), new THREE.MeshLambertMaterial({ map: MAT.fence.map, transparent: true, alphaTest: 0.3, color: 0xcfd6de, side: THREE.DoubleSide }), 0, 0.75, 0), pm(new THREE.BoxGeometry(0.6, 0.05, 0.08), lm(0xd23a3a), 0, 1.05, 0.5), pm(new THREE.BoxGeometry(0.5, 0.5, 0.05), lm(0x9aa3ad), 0, 0.3, 0)),
  vending: () => grp(pm(new THREE.BoxGeometry(1.1, 2.0, 0.8), lm(0xd23a3a), 0, 1.0, 0), pm(new THREE.PlaneGeometry(0.75, 1.2), new THREE.MeshBasicMaterial({ map: productTex(3) }), -0.1, 1.25, 0.41)),
  table: () => grp(pm(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 14), lm(0xf2f0ea), 0, 0.75, 0), pm(new THREE.CylinderGeometry(0.06, 0.06, 0.75, 6), lm(0x9aa3ad), 0, 0.37, 0), ...[0, 1, 2, 3].map(i => pm(new THREE.BoxGeometry(0.42, 0.45, 0.42), lm(0xf08a2a), Math.cos(i * Math.PI / 2) * 0.95, 0.23, Math.sin(i * Math.PI / 2) * 0.95))),
  rack: () => grp(pm(new THREE.BoxGeometry(1.8, 0.05, 0.05), lm(0x9aa3ad), 0, 1.5, 0), pm(new THREE.BoxGeometry(0.05, 1.5, 0.05), lm(0x9aa3ad), -0.9, 0.75, 0), pm(new THREE.BoxGeometry(0.05, 1.5, 0.05), lm(0x9aa3ad), 0.9, 0.75, 0), ...[0, 1, 2, 3, 4].map(i => pm(new THREE.BoxGeometry(0.3, 0.7, 0.45), lm([0xe04848, 0x3f7cc9, 0xf2c14e, 0x5dbb63, 0xa05cc8][i]), -0.65 + i * 0.32, 1.12, 0))),
  mannequin: () => grp(pm(new THREE.CylinderGeometry(0.16, 0.2, 0.9, 8), lm(0xf2f0ea), 0, 1.15, 0), pm(new THREE.SphereGeometry(0.15, 8, 8), lm(0xf2f0ea), 0, 1.75, 0), pm(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 6), lm(0x9aa3ad), 0, 0.35, 0), pm(new THREE.CylinderGeometry(0.25, 0.25, 0.04, 10), lm(0x9aa3ad), 0, 0.02, 0)),
  directory: () => grp(pm(new THREE.BoxGeometry(1.2, 2.2, 0.25), lm(0x6a4aa0), 0, 1.1, 0), pm(new THREE.PlaneGeometry(1.0, 1.5), new THREE.MeshBasicMaterial({ map: canvasTex(64, 96, (g, w, h) => { g.fillStyle = '#f4f0e8'; g.fillRect(0, 0, w, h); const c = ['#e04848', '#3f7cc9', '#f2c14e', '#5dbb63', '#a05cc8']; for (let i = 0; i < 14; i++) { g.fillStyle = c[i % 5]; g.fillRect(4 + (i % 3) * 20, 6 + ((i / 3) | 0) * 18, 16, 14); } }) }), 0, 1.25, 0.13)),
  atm: () => grp(pm(new THREE.BoxGeometry(0.9, 1.8, 0.7), lm(0x8a939c), 0, 0.9, 0), pm(new THREE.BoxGeometry(0.92, 0.5, 0.72), lm(0x2f5fb8), 0, 1.75, 0), pm(new THREE.PlaneGeometry(0.5, 0.35), new THREE.MeshBasicMaterial({ color: 0x5ab4ff }), 0, 1.3, 0.36)),
  checkout: () => grp(pm(new THREE.BoxGeometry(2.4, 0.95, 0.9), lm(0xc23a2e), 0, 0.47, 0), pm(new THREE.BoxGeometry(1.4, 0.06, 0.6), lm(0x2a2a30), 0.4, 0.98, 0), pm(new THREE.BoxGeometry(0.45, 0.35, 0.4), lm(0x3a3a44), -0.8, 1.15, 0)),
  generator: () => grp(pm(new THREE.BoxGeometry(1.4, 1.0, 0.9), lm(0xf2c11e), 0, 0.55, 0), pm(new THREE.BoxGeometry(1.0, 0.6, 0.7), lm(0x2a2a30), 0, 0.55, 0), pm(new THREE.SphereGeometry(0.1, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3030 }), 0.5, 0.9, 0.46)),
  barricade: () => grp(pm(new THREE.BoxGeometry(2.2, 0.9, 0.12), lm(0x8a939c), 0, 0.6, 0), pm(new THREE.BoxGeometry(1.2, 0.3, 1.0), lm(0x9a7a4a), 0.7, 0.15, -0.5), pm(new THREE.BoxGeometry(1.2, 0.3, 1.0), lm(0x9a7a4a), 0.7, 0.45, -0.5), ...[0, 1, 2].map(i => pm(new THREE.CapsuleGeometry(0.22, 0.5, 3, 6), lm(0xb69b6a), -0.6 + i * 0.4, 0.25, -0.45))),
};
FB.bench.rot = Math.PI / 2;
function chopperModel() {
  const g = new THREE.Group(); const w = lm(0xf4f2ee), o = lm(0xf07a2a), dk = lm(0x2a2a30);
  const body = pm(new THREE.SphereGeometry(1.4, 16, 12), w, 0, 1.6, 0); body.scale.set(1, 0.9, 1.5); g.add(body);
  const glass = pm(new THREE.SphereGeometry(1.15, 14, 10), new THREE.MeshLambertMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.7 }), 0, 1.85, -1.1); glass.scale.set(1, 0.8, 0.9); g.add(glass);
  const stripe = pm(new THREE.TorusGeometry(1.32, 0.12, 6, 18), o, 0, 1.6, 0.2); stripe.rotation.y = Math.PI / 2; stripe.scale.set(1, 0.9, 1); g.add(stripe);
  g.add(pm(new THREE.CylinderGeometry(0.22, 0.4, 4.2, 8), w, 0, 2.0, 3.6)).rotation.x = Math.PI / 2;
  g.add(pm(new THREE.BoxGeometry(0.15, 1.2, 0.8), o, 0, 2.5, 5.6));
  [-0.9, 0.9].forEach(x => { g.add(pm(new THREE.BoxGeometry(0.12, 0.12, 3.2), dk, x, 0.15, 0)); g.add(pm(new THREE.BoxGeometry(0.08, 0.6, 0.08), dk, x, 0.45, -0.8)); g.add(pm(new THREE.BoxGeometry(0.08, 0.6, 0.08), dk, x, 0.45, 0.8)); });
  const mast = pm(new THREE.CylinderGeometry(0.12, 0.12, 0.6, 6), dk, 0, 3.0, 0); g.add(mast);
  const rotor = new THREE.Group(); rotor.position.set(0, 3.3, 0); [0, 1].forEach(i => { const b = pm(new THREE.BoxGeometry(8.5, 0.05, 0.32), dk); b.rotation.y = i * Math.PI / 2; rotor.add(b); }); g.add(rotor);
  const tail = new THREE.Group(); tail.position.set(0.2, 2.5, 5.7); [0, 1].forEach(i => { const b = pm(new THREE.BoxGeometry(0.05, 1.5, 0.15), dk); b.rotation.x = i * Math.PI / 2; tail.add(b); }); g.add(tail);
  g.userData.rotor = rotor; g.userData.tail = tail; return g;
}
// rectangle subtraction for floor slabs with holes
function subRects(rects, h) { const out = []; for (const r of rects) { if (h.x1 <= r.x0 || h.x0 >= r.x1 || h.z1 <= r.z0 || h.z0 >= r.z1) { out.push(r); continue; } if (h.x0 > r.x0) out.push({ x0: r.x0, x1: h.x0, z0: r.z0, z1: r.z1 }); if (h.x1 < r.x1) out.push({ x0: h.x1, x1: r.x1, z0: r.z0, z1: r.z1 }); const xa = Math.max(r.x0, h.x0), xb = Math.min(r.x1, h.x1); if (h.z0 > r.z0) out.push({ x0: xa, x1: xb, z0: r.z0, z1: h.z0 }); if (h.z1 < r.z1) out.push({ x0: xa, x1: xb, z0: h.z1, z1: r.z1 }); } return out; }
function slab(r, Y, mat, th = 0.35) { const m = new THREE.Mesh(new THREE.BoxGeometry(r.x1 - r.x0, th, r.z1 - r.z0), mat); m.position.set((r.x0 + r.x1) / 2, Y - th / 2, (r.z0 + r.z1) / 2); worldGroup.add(m); const c = { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y0: Y - th, h: Y, slab: true, noclimb: true, mesh: m }; colliders.push(c); return c; }
function wallXZ(x0, x1, z0, z1, y0, y1, mat, opts = {}) { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); if (mat) worldGroup.add(m); const c = Object.assign({ x0, x1, z0, z1, y0, h: y1, mesh: m }, opts); colliders.push(c); return c; }
function railX(x, z0, z1, Y) { wallXZ(x - 0.1, x + 0.1, Math.min(z0, z1), Math.max(z0, z1), Y, Y + 1.1, MAT.railGlass, { rail: true, nobullet: true }); const t = pm(new THREE.BoxGeometry(0.16, 0.08, Math.abs(z1 - z0)), MAT.railTop, x, Y + 1.12, (z0 + z1) / 2); worldGroup.add(t); }
function railZ(z, x0, x1, Y) { wallXZ(Math.min(x0, x1), Math.max(x0, x1), z - 0.1, z + 0.1, Y, Y + 1.1, MAT.railGlass, { rail: true, nobullet: true }); const t = pm(new THREE.BoxGeometry(Math.abs(x1 - x0), 0.08, 0.16), MAT.railTop, (x0 + x1) / 2, Y + 1.12, z); worldGroup.add(t); }
function railXgaps(x, z0, z1, Y, gaps) { let segs = [[z1, z0]]; for (const [a, b] of gaps) segs = segs.flatMap(([u, v]) => (v <= a || u >= b) ? [[u, v]] : [[u, a], [b, v]].filter(([p, q]) => q - p > 0.3)); segs.forEach(([u, v]) => railX(x, u, v, Y)); }
// escalator: ramp along z between (zLo,yLo) and (zHi,yHi), centred on x
function escalator(cx, zLo, zHi, yLo, yHi, opts = {}) {
  const W = 3.6, x0 = cx - W / 2, x1 = cx + W / 2, L = Math.abs(zHi - zLo), zc = (zLo + zHi) / 2, rise = yHi - yLo;
  colliders.push({ ramp: true, axis: 'z', a0: zLo, a1: zHi, ya: yLo, yb: yHi, x0, x1, z0: Math.min(zLo, zHi), z1: Math.max(zLo, zHi), y0: yLo, h: yHi, nobullet: true });
  const ang = Math.atan2(rise, L) * Math.sign(zLo - zHi);
  const steps = new THREE.Mesh(new THREE.BoxGeometry(W, 0.3, Math.hypot(L, rise)), MAT.escSteps); steps.position.set(cx, (yLo + yHi) / 2 - 0.15, zc); steps.rotation.x = ang; worldGroup.add(steps);
  const under = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, 0.9, Math.hypot(L, rise)), MAT.escBody); under.position.set(cx, (yLo + yHi) / 2 - 0.75, zc); under.rotation.x = ang; worldGroup.add(under);
  [x0 - 0.1, x1 + 0.1].forEach(x => {
    colliders.push({ x0: x - 0.1, x1: x + 0.1, z0: Math.min(zLo, zHi), z1: Math.max(zLo, zHi), y0: yLo, h: yHi + 1.1, rail: true, nobullet: true, noclimb: true });
    const gl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, Math.hypot(L, rise)), MAT.railGlass); gl.position.set(x, (yLo + yHi) / 2 + 0.55, zc); gl.rotation.x = ang; worldGroup.add(gl);
    const hr = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, Math.hypot(L, rise) + 0.6), MAT.dark); hr.position.set(x, (yLo + yHi) / 2 + 1.1, zc); hr.rotation.x = ang; worldGroup.add(hr);
  });
  if (opts.glb !== false) { const proc = worldGroup.children.slice(-6); tryGLB('m_escalator').then(g => { if (!g) return;
      // measured profile: walk surface from 5% (bottom, +z end) to 74.8% (top landing, -z end) of height; slope spans the last 75% of length
      const m = g.scene.clone(true); const b = new THREE.Box3().setFromObject(g.scene), sz = b.getSize(new THREE.Vector3());
      const yB = b.min.y + 0.05 * sz.y, yT = b.min.y + 0.748 * sz.y, zTop = b.min.z + 0.25 * sz.z, zBot = b.max.z;
      const sy = rise / (yT - yB), sz2 = L / (zBot - zTop), sx = (W + 0.25) / sz.x;
      m.scale.set(sx, sy, sz2); m.position.set(cx - (b.min.x + sz.x / 2) * sx, yLo - yB * sy, zLo - zBot * sz2); worldGroup.add(m); proc.forEach(o => o.visible = false); }); }
  colliders.push({ x0, x1, z0: zHi - 0.1 * Math.sign(zLo - zHi) - 0.1, z1: zHi - 0.1 * Math.sign(zLo - zHi) + 0.1, y0: yLo, h: yHi - 0.4, noclimb: true }); // closes the underside
}
function mallLight(x, y, z, c = 0xfff0d8, i = 16, d = 26) { const pl = new THREE.PointLight(c, i, d, 1.3); pl.position.set(x, y, z); worldGroup.add(pl); return pl; }

function buildMall() {
  buildMaterials();
  MAT.mallWall = lm(0xe8e1d4); MAT.mallTrim = lm(0x6a4aa0); MAT.mallFloor = MAT.tile; MAT.slabSide = lm(0xf4f0e8);
  MAT.railGlass = new THREE.MeshLambertMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.28, depthWrite: false });
  MAT.railTop = lm(0x9aa3ad); MAT.escSteps = new THREE.MeshLambertMaterial({ map: canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#5a5e66'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a3d44'; for (let i = 0; i < h; i += 8) g.fillRect(0, i, w, 3); g.fillStyle = '#f2c14e'; g.fillRect(0, 0, 4, h); g.fillRect(w - 4, 0, 4, h); }, [1, 8]) });
  MAT.escBody = lm(0xc8ccd2);
  const { FH, X, VOID: V } = M;
  // ---------- parking lot ----------
  const lot = new THREE.Mesh(new THREE.PlaneGeometry(64, 76), MAT.asphalt); lot.rotation.x = -Math.PI / 2; lot.position.set(0, 0, 34); worldGroup.add(lot);
  for (const zr of [12, 24, 36]) for (let x = -26; x <= 26; x += 3.2) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 4.6), MAT.line); l.rotation.x = -Math.PI / 2; l.position.set(x, 0.01, zr); worldGroup.add(l); }
  const sw = new THREE.Mesh(new THREE.BoxGeometry(64, 0.18, 5), MAT.sidewalk); sw.position.set(0, 0.09, 2.5); worldGroup.add(sw);
  colliders.push({ x0: -40, x1: -31, z0: -80, z1: 80, y0: 0, h: 30 }, { x0: 31, x1: 40, z0: -80, z1: 80, y0: 0, h: 30 }, { x0: -40, x1: 40, z0: 67, z1: 80, y0: 0, h: 30 });
  [-1, 1].forEach(sd => { const f = new THREE.Mesh(new THREE.PlaneGeometry(76, 3.5), MAT.fence); f.position.set(sd * 31, 1.75, 34); f.rotation.y = Math.PI / 2; worldGroup.add(f);
    for (let z = 74; z > -6; z -= 14) { const b = new THREE.Mesh(new THREE.BoxGeometry(14, rand(10, 22), 13), MAT.bld[(Math.random() * MAT.bld.length) | 0]); b.position.set(sd * 42, b.geometry.parameters.height / 2, z); worldGroup.add(b); } });
  const backB = new THREE.Mesh(new THREE.BoxGeometry(64, 16, 2), MAT.bld[2]); backB.position.set(0, 8, 71); worldGroup.add(backB);
  G.s2.door = room(56, 66, -1);
  const lotCars = [[-22, 12, 0], [-15.6, 12, 0.05], [-6, 12, -0.08], [9.6, 12, 0], [19, 12, 0.1], [-19, 24, Math.PI], [-12.8, 24, Math.PI + 0.1], [3, 24, Math.PI], [13, 24, Math.PI - 0.06], [25, 24, Math.PI], [-24, 36, 0.1], [-9, 36, 0], [6, 36, 0.05], [16, 36, -0.1], [-3, 46, 1.4], [20, 47, 0.9]];
  lotCars.forEach(([x, z, r], i) => { const c = car(x, z, r); if (i === 6) { c.g.userData.alarm = true; alarmCar = c; } });
  [[-28, 6], [26, 30], [-27, 44], [27, 8]].forEach(([x, z], i) => lamp(x, z, i < 2));
  [[-8, 6, 0.3], [4, 18, 1.2], [-13, 30, 2.2], [11, 41, 0.6], [22, 5, 2.8], [-24, 18, 1.9]].forEach(([x, z, r]) => mallProp('m_cart', x, 0, z, r, 1.1, FB.cart));
  sandbags(-6, 4.5, 4); sandbags(6, 4.5, 4); addBox(0, 0, 5.5, 2.4, 1.0, 1.2, MAT.dark);
  // ---------- mall shell ----------
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(60, 70), MAT.tile); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0.015, -35); worldGroup.add(fl);
  wallXZ(-X - 0.6, -X, -70, 0.3, 0, 15.2, MAT.mallWall); wallXZ(X, X + 0.6, -70, 0.3, 0, 15.2, MAT.mallWall); wallXZ(-X - 0.6, X + 0.6, -70.6, -70, 0, 15.2, MAT.mallWall);
  wallXZ(-X, X, -0.3, 0.3, FH, 15.2, MAT.mallWall);
  // ground floor storefront with 3 entrances
  const ents = M.ENT; let xs = [-X]; ents.forEach(e => xs.push(e - 2.5, e + 2.5)); xs.push(X);
  for (let i = 0; i < xs.length; i += 2) { wallXZ(xs[i], xs[i + 1], -0.3, 0.3, 0, FH, MAT.mallWall); const gl = pm(new THREE.PlaneGeometry(xs[i + 1] - xs[i] - 1, 3), MAT.glass, (xs[i] + xs[i + 1]) / 2, 1.9, 0.32); worldGroup.add(gl); }
  ents.forEach(e => wallXZ(e - 2.5, e + 2.5, -0.3, 0.3, 3.6, FH, MAT.mallTrim));
  const front = pm(new THREE.BoxGeometry(61.2, 1.2, 0.4), MAT.mallTrim, 0, FH + 0.6, 0.5); worldGroup.add(front);
  const sign = pm(new THREE.PlaneGeometry(22, 3.4), new THREE.MeshBasicMaterial({ map: canvasTex(1024, 160, (g, w, h) => { g.fillStyle = '#2a1a3a'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd34d'; g.font = '900 104px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('☀ SUNNY PLAZA', w / 2, h / 2 + 6); }) }), 0, 11.5, 0.75); worldGroup.add(sign);
  // ---------- floor slabs (with atrium void + escalator bridges), roof ----------
  const foot = [{ x0: -X, x1: X, z0: -70, z1: 0 }];
  const voidR = { x0: V.x0, x1: V.x1, z0: V.z0, z1: V.z1 };
  for (const Y of [FH, FH * 2]) {
    subRects(foot, voidR).forEach(r => slab(r, Y, MAT.tile));
    const bz = Y === FH ? [-28, -31.5] : [-41.5, -45];
    [-1, 1].forEach(sd => slab({ x0: sd < 0 ? -10 : 6, x1: sd < 0 ? -6 : 10, z0: bz[1], z1: bz[0] }, Y, MAT.tile));
    // atrium railings (gaps where bridges join)
    railXgaps(-10, V.z1, V.z0, Y, [bz.slice().reverse()]); railXgaps(10, V.z1, V.z0, Y, [bz.slice().reverse()]);
    railZ(V.z1, V.x0, V.x1, Y); railZ(V.z0, V.x0, V.x1, Y);
    [-1, 1].forEach(sd => { railX(sd * 6, bz[0], bz[1], Y); if (Y === FH * 2) railZ(bz[1], sd * 6, sd * 10, Y); });
    // slab edge fascia
    [[V.x0, V.z0, V.x1, V.z0], [V.x0, V.z1, V.x1, V.z1]].forEach(([a, b, c]) => { const f = pm(new THREE.BoxGeometry(c - a, 0.6, 0.1), MAT.slabSide, (a + c) / 2, Y - 0.3, b); worldGroup.add(f); });
  }
  // roof: skylight over the void, hole for the roof stairs
  const stairs = { x0: 13, x1: 16.6, z0: -68, z1: -58 };
  subRects(subRects(foot, voidR), stairs).forEach(r => slab(r, M.ROOF, MAT.concrete, 0.5));
  const sky = pm(new THREE.PlaneGeometry(20, 36), new THREE.MeshLambertMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }), 0, M.ROOF - 0.05, -32); sky.rotation.x = -Math.PI / 2; worldGroup.add(sky);
  for (let i = -8; i <= 8; i += 4) worldGroup.add(pm(new THREE.BoxGeometry(0.15, 0.2, 36), MAT.dark, i, M.ROOF, -32));
  railX(-10, -14, -50, M.ROOF); railX(10, -14, -50, M.ROOF); railZ(-14, -10, 10, M.ROOF); railZ(-50, -10, 10, M.ROOF);
  railX(-X + 0.3, 0, -70, M.ROOF); railX(X - 0.3, 0, -70, M.ROOF); railZ(-0.3, -X, X, M.ROOF); railZ(-69.7, -X, X, M.ROOF);
  railZ(-58, 13, 16.6, M.ROOF);
  const pad = pm(new THREE.CircleGeometry(5, 32), new THREE.MeshBasicMaterial({ map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#3a3a44'; g.beginPath(); g.arc(w / 2, h / 2, w / 2, 0, TAU); g.fill(); g.strokeStyle = '#ffd34d'; g.lineWidth = 12; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 14, 0, TAU); g.stroke(); g.fillStyle = '#fff'; g.font = '900 150px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', w / 2, h / 2 + 8); }) }), 0, M.ROOF + 0.03, -61); pad.rotation.x = -Math.PI / 2; worldGroup.add(pad);
  [[-20, -8], [22, -30], [-22, -60], [24, -64]].forEach(([x, z]) => addBox(x, M.ROOF, z, 3, 1.8, 2.2, MAT.metal));
  // ---------- escalators: two scissor stacks in the atrium ----------
  NAV.FH = FH;
  [-1, 1].forEach(sd => {
    const cx = sd * 8; escalator(cx, -18, -28, 0, FH); escalator(cx, -31.5, -41.5, FH, FH * 2);
    const w1 = sd * 11.3;
    NAV.escs.push({ lo: 0, hi: 1, up: [V3(cx, 0, -16.2), V3(cx, FH, -29.8), V3(w1, FH, -29.8)], down: [V3(w1, FH, -29.8), V3(cx, FH, -29.8), V3(cx, 0, -16.2)] });
    NAV.escs.push({ lo: 1, hi: 2, up: [V3(w1, FH, -29.8), V3(cx, FH, -30.4), V3(cx, FH * 2, -43.3), V3(w1, FH * 2, -43.3)], down: [V3(w1, FH * 2, -43.3), V3(cx, FH * 2, -43.3), V3(cx, FH, -30.4), V3(w1, FH, -29.8)] });
  });
  // roof stairs (locked until the chopper arrives)
  escalator(14.8, -58, -68, FH * 2, M.ROOF, { glb: false });
  G.s2.roofDoorCol = wallXZ(13, 16.6, -57.6, -57.3, FH * 2, FH * 2 + 3, new THREE.MeshLambertMaterial({ color: 0xc23a2e, emissive: 0x220000 }), { noclimb: true });
  const rs = pm(new THREE.PlaneGeometry(3.4, 0.7), new THREE.MeshBasicMaterial({ map: signTex('ROOF ACCESS', '#c23a2e') }), 14.8, FH * 2 + 3.4, -57.2); worldGroup.add(rs);
  NAV.voids.push(...[FH, FH * 2].map(Y => ({ y: Y, x0: V.x0, x1: V.x1, z0: V.z0, z1: V.z1, R: { x0: V.x0 - 0.7, x1: V.x1 + 0.7, z0: V.z0 - 0.7, z1: V.z1 + 0.7 }, corners: [V3(V.x0 - 2.2, Y, V.z1 + 2.2), V3(V.x1 + 2.2, Y, V.z1 + 2.2), V3(V.x0 - 2.2, Y, V.z0 - 2.2), V3(V.x1 + 2.2, Y, V.z0 - 2.2)] })));
  // ---------- mall room + shutters ----------
  const MALL = addRoom({ x0: -X, x1: X, z0: -70, z1: 0.3, y0: 0, y1: 14.4, parent: null, doors: [] });
  G.s2.mall = MALL; G.s2.shutters = [];
  const names = ['WEST', 'MAIN', 'EAST'];
  ents.forEach((e, i) => {
    const grille = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.6), new THREE.MeshLambertMaterial({ map: MAT.fence.map.clone(), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, color: 0xd8dde4 })); grille.material.map.repeat.set(5, 3.6); grille.material.map.needsUpdate = true;
    grille.geometry.translate(0, -1.8, 0); grille.position.set(e, 3.6, 0); grille.scale.y = 0.02; worldGroup.add(grille);
    worldGroup.add(pm(new THREE.BoxGeometry(5.2, 0.5, 0.6), MAT.metal, e, 3.85, 0));
    const col = { x0: e - 2.5, x1: e + 2.5, z0: -0.2, z1: 0.2, y0: 0, h: 3.6, nobullet: true, noclimb: true, disabled: true }; colliders.push(col);
    const sh = { x: e, name: names[i], prog: 0, closing: false, hp: 1, maxHp: 2400 / DIFFICULTY[G.diff].horde, mesh: grille, col, bangT: 0 };
    sh.hp = sh.maxHp;
    const pnl = new THREE.Group(); pnl.add(pm(new THREE.BoxGeometry(0.6, 1.0, 0.3), MAT.dark, 0, 1.3, 0)); const lamp = pm(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3030 }), 0, 1.95, 0.1); pnl.add(lamp); pnl.add(pm(new THREE.BoxGeometry(0.1, 0.8, 0.1), MAT.metal, 0, 0.4, 0)); pnl.position.set(e + 3.3, 0, -0.6); worldGroup.add(pnl);
    sh.lamp = lamp;
    sh.panel = { pos: V3(e + 3.3, 0, -1.4), kind: 'shutter', hold: 1.2, label: `Close the ${names[i]} security shutter`, avail: () => !sh.closing && sh.prog < 0.98, onUse: () => closeShutter(sh) };
    interactables.push(sh.panel);
    MALL.doors.push({ din: V3(e, 0, -2.6), dout: V3(e, 0, 2.6), isOpen: () => sh.prog < 0.55, hit: (z, dt) => bangShutter(sh, z, dt), sh });
    G.s2.shutters.push(sh);
  });
  MALL.doors.push({ din: V3(14.8, FH * 2, -56.2), dout: V3(14.8, M.ROOF, -69.1), isOpen: () => G.s2.roofOpen });
  // ---------- shops on every floor ----------
  [0, 1, 2].forEach(f => {
    const Y = f * FH, Yt = Y + FH - (f === 2 ? 0.2 : 0.35);
    [-1, 1].forEach(sd => {
      // service block behind back hall, with a roller-shutter service bay the infected burst out of
      wallXZ(sd < 0 ? -X : 18, sd < 0 ? -18 : X, -70, -56, Y, Y + FH, MAT.mallWall); serviceBay(sd * 17.6, Y, -63, sd);
      MALL_BANDS.forEach(([a, b], bi) => {
        const [nm, kind, colr] = MALL_SHOPS[f][(sd < 0 ? 0 : 4) + bi]; const c = (a + b) / 2;
        const xf = sd * 18, xb = sd * X, xm = (xf + xb) / 2;
        // shop front: glass with a 5 m opening
        [[a, c + 2.5], [c - 2.5, b]].forEach(([u, v]) => { wallXZ(xf - 0.15, xf + 0.15, v, u, Y, Yt, MAT.mallWall); });
        wallXZ(xf - 0.15, xf + 0.15, c - 2.5, c + 2.5, Y + 3.4, Yt, MAT.mallWall, { nobullet: false });
        if (b > -56) wallXZ(sd < 0 ? -X : 18, sd < 0 ? -18 : X, b - 0.15, b + 0.15, Y, Yt, MAT.mallWall); // divider
        const sg = pm(new THREE.PlaneGeometry(4.6, 0.85), new THREE.MeshBasicMaterial({ map: signTex(nm, colr) }), xf - sd * 0.17, Y + 3.9, c); sg.rotation.y = -sd * Math.PI / 2; worldGroup.add(sg);
        const flr = pm(new THREE.PlaneGeometry(11.6, 13.6), new THREE.MeshLambertMaterial({ color: new THREE.Color(colr).lerp(new THREE.Color(0xffffff), 0.75) }), xm, Y + 0.03, c); flr.rotation.x = -Math.PI / 2; worldGroup.add(flr);
        dressShop(kind, sd, xf, xb, xm, Y, a, b, c, bi + f * 3);
        const r = addRoom({ x0: Math.min(xf, xb), x1: Math.max(xf, xb), z0: b, z1: a, y0: Y, y1: Y + 4.4, parent: MALL, doors: [{ din: V3(sd * 19.8, Y, c), dout: V3(sd * 16.4, Y, c) }] });
        r.name = nm; r.kind = kind; r.center = V3(xm, Y, c); r.deep = V3(sd * 27, Y, c); G.s2.shops.push(r);
      });
    });
  });
  // ---------- atrium & halls dressing ----------
  mallProp('m_fountain', 0, 0, -36, 0, { w: 6.2, lod: 80, onGLB: (hd, inner, sz) => fountainFX(hd, sz) }, FB.fountain); colliders.push({ x0: -2.9, x1: 2.9, z0: -38.9, z1: -33.1, y0: 0, h: 0.7 });
  [[-3, -22], [3, -22], [-3, -46], [3, -46]].forEach(([x, z]) => { mallProp('m_bench', x, 0, z, Math.PI / 2, { w: 3.0 }, FB.bench); colliders.push({ x0: x - 0.45, x1: x + 0.45, z0: z - 1.5, z1: z + 1.5, y0: 0, h: 0.55 }); });
  [[-5, -30], [5, -40], [-5, -42], [5, -26]].forEach(([x, z]) => { mallProp('m_planter', x, 0, z, 0, 2.6, FB.planter); colliders.push({ x0: x - 0.6, x1: x + 0.6, z0: z - 0.6, z1: z + 0.6, y0: 0, h: 0.8 }); });
  [[-13.5, -8, 0], [13.5, -52, Math.PI], [-13.5, -36, 0.3]].forEach(([x, z, r]) => { mallProp('m_kiosk', x, 0, z, r, { h: 2.7 }, FB.kiosk); colliders.push({ x0: x - 1.2, x1: x + 1.2, z0: z - 0.8, z1: z + 0.8, y0: 0, h: 1.05 }); });
  [[-6, -6], [6, -6]].forEach(([x, z]) => { mallProp('m_directory', x, 0, z, 0, { h: 2.4, lod: 45 }, FB.directory); colliders.push({ x0: x - 0.6, x1: x + 0.6, z0: z - 0.2, z1: z + 0.2, y0: 0, h: 2.2 }); });
  [[17, 0, -62, -Math.PI / 2], [-17, FH, -62, Math.PI / 2], [17, FH * 2, -10, -Math.PI / 2]].forEach(([x, y, z, r]) => { mallProp('m_vending', x, y, z, r, 2.0, FB.vending); colliders.push({ x0: x - 0.5, x1: x + 0.5, z0: z - 0.6, z1: z + 0.6, y0: y, h: y + 2 }); });
  [[-17.3, 0, -10, Math.PI / 2], [17.3, FH, -48, -Math.PI / 2]].forEach(([x, y, z, r]) => { mallProp('m_atm', x, y, z, r, 1.9, FB.atm); colliders.push({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.5, z1: z + 0.5, y0: y, h: y + 1.9 }); });
  // food court on level 2 (finale fort) + barricades
  for (let i = 0; i < 8; i++) { const x = [-14, -8, -1, 6][i % 4], z = i < 4 ? -59.5 : -65.5; mallProp('m_foodcourt_table', x, FH * 2, z, rand(0, 6), { w: 2.3 }, FB.table); colliders.push({ x0: x - 0.6, x1: x + 0.6, z0: z - 0.6, z1: z + 0.6, y0: FH * 2, h: FH * 2 + 0.78 }); }
  [[-7, -52.5, 0], [7, -52.5, 0], [-16.5, -54, Math.PI / 2]].forEach(([x, z, r]) => { mallProp('m_barricade', x, FH * 2, z, r, { w: 2.3 }, FB.barricade); colliders.push(r ? { x0: x - 0.6, x1: x + 0.6, z0: z - 1.1, z1: z + 1.1, y0: FH * 2, h: FH * 2 + 1.0 } : { x0: x - 1.1, x1: x + 1.1, z0: z - 0.6, z1: z + 0.6, y0: FH * 2, h: FH * 2 + 1.0 }); });
  mallProp('m_generator', 3, FH * 2, -68.6, Math.PI, { w: 1.5 }, FB.generator); colliders.push({ x0: 2.3, x1: 3.7, z0: -69.1, z1: -68.1, y0: FH * 2, h: FH * 2 + 1.1 });
  const radioT = addBox(-4, FH * 2, -68.6, 2.2, 0.9, 0.9, MAT.counter); const radio = pm(new THREE.BoxGeometry(0.7, 0.4, 0.35), lm(0x3a4a3a), -4, FH * 2 + 1.1, -68.6); worldGroup.add(radio);
  G.s2.radioLamp = pm(new THREE.SphereGeometry(0.07, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3030 }), -3.75, FH * 2 + 1.35, -68.4); worldGroup.add(G.s2.radioLamp);
  interactables.push({ pos: V3(-4, FH * 2, -67.3), kind: 'radio', hold: 2, label: 'Radio for the rescue chopper (starts the FINALE!)', avail: () => G.s2.phase >= 2 && G.s2.phase < 3, onUse: () => startMallFinale() });
  // lights: atrium, halls, food court, lot
  mallLight(-6, 13.6, -22, 0xfff0d8, 22, 34); mallLight(6, 13.6, -42, 0xfff0d8, 22, 34); mallLight(0, 3.6, -6, 0xffe8c8, 14, 22); mallLight(0, FH + 3.6, -60, 0xffe8c8, 12, 22); mallLight(0, FH * 2 + 3.6, -62, 0xffd0a0, 18, 26); mallLight(0, 3.6, -62, 0xd8e8ff, 10, 20);
  // stage spawn points
  const SP = G.s2.spawns = { lot: [], inside: [] };
  for (let z = 6; z <= 50; z += 7) { SP.lot.push(V3(-28, 0, z), V3(28, 0, z)); } [-18, -6, 6, 18].forEach(x => SP.lot.push(V3(x, 0, 52)));
  G.s2.shops.forEach(r => SP.inside.push(r.deep));
  G.s2.bays.forEach(b => SP.inside.push(b.pos, b.pos)); [0, 1, 2].forEach(f => SP.inside.push(V3(-16, f * FH, -1.5), V3(16, f * FH, -1.5)));
}
function dressShop(kind, sd, xf, xb, xm, Y, a, b, c, seed) {
  const rot = sd < 0 ? Math.PI / 2 : -Math.PI / 2; const xd = xb - sd * 1.2; // near back wall
  const along = (x, z, len, h = 1.9, s2 = seed) => shelfUnit(x, Y, z, len, Math.PI / 2, s2, h);
  switch (kind) {
    case 'clothes': for (const dz of [-3.5, 0, 3.5]) mallProp('m_clothes_rack', xm + sd * 1.5, Y, c + dz, rot, { w: 2.1 }, FB.rack); mallProp('m_clothes_rack', xm - sd * 2.5, Y, c - 3, rot, { w: 2.1 }, FB.rack); [[-2, 4.2], [1, -4.5]].forEach(([dx, dz]) => mallProp('m_mannequin', xm + dx, Y, c + dz, rot, 1.9, FB.mannequin)); along(xd, c, 8, 2.2); break;
    case 'market': case 'pharmacy': along(xm - sd * 1.5, c - 3, 5); along(xm + sd * 1.8, c + 3, 5, 1.9, seed + 2); along(xd, c, 10, 2.2, seed + 1); mallProp('m_checkout', xf + sd * 2.4, Y, c - 4.5, sd < 0 ? Math.PI / 2 : -Math.PI / 2, { w: 2.4 }, FB.checkout); colliders.push({ x0: xf + sd * 2.4 - 0.45, x1: xf + sd * 2.4 + 0.45, z0: c - 5.7, z1: c - 3.3, y0: Y, h: Y + 0.95 }); if (kind === 'pharmacy') addProp('p_cabinet', xd + sd * 0.4, c + 5.8, rot, Y + 0.6); break;
    case 'toys': case 'sports': along(xm, c - 3.5, 5, 1.6, seed + 3); along(xm, c + 3.5, 5, 1.6, seed + 4); along(xd, c, 9, 2.2); if (kind === 'sports') addProp('p_weapon_table', xm + sd * 2.5, c, rot, Y); break;
    case 'tech': for (const dz of [-3.5, 3.5]) { addBox(xm, Y, c + dz, 1.4, 0.95, 3, MAT.counter); } along(xd, c, 10, 2.2, seed + 5); break;
    case 'guns': addBox(xm, Y, c, 1.0, 0.95, 7, MAT.counter); along(xd, c - 4.5, 4, 2.3, 2); along(xd, c + 4.5, 4, 2.3, 5); addProp('p_weapon_table', xd - sd * 0.8, c, rot, Y); break;
    case 'hardware': along(xm, c - 3.5, 5, 2.0, 2); along(xm, c + 3.5, 5, 2.0, 0); mallProp('m_generator', xd, Y, c, rot, { w: 1.5 }, FB.generator); break;
    case 'food': addBox(xd, Y, c, 1.2, 1.0, 9, MAT.counter); mallProp('m_foodcourt_table', xm + sd * 1.5, Y, c - 3, 0, { w: 2.3 }, FB.table); mallProp('m_foodcourt_table', xm + sd * 1.5, Y, c + 3, 1, { w: 2.3 }, FB.table); break;
    case 'cinema': for (let r = 0; r < 3; r++) addBox(xm + sd * (r * 2 - 1), Y, c, 0.9, 0.6 + r * 0.25, 9, lm(0x8a2a3a)); break;
  }
}
// ---------- shutter logic ----------
function closeShutter(sh) { sh.closing = true; sh.panel.done = true; sh.hp = Math.max(sh.hp, sh.maxHp * 0.6); sfx('button', 0.6); sfx('shutter', 1); callout(`${sh.name} shutter coming down…`, '#ffd34d'); if (G.s2.phase === 0) startShutterEvent(); }
function bangShutter(sh, z, dt) {
  if (sh.prog < 0.55) return; sh.hp -= (z.d.armored ? 9 : 5) * dt; sh.bangT -= dt;
  if (sh.bangT <= 0) { sh.bangT = rand(0.35, 0.8); if (dist2(sh.panel.pos, player.pos) < 900) sfx('hit', 0.25, 0.5); sh.mesh.position.z = rand(-0.05, 0.05); }
  if (sh.hp < sh.maxHp * 0.35 && !sh.warned) { sh.warned = true; callout(`The ${sh.name} shutter is buckling!`, '#ff9a3a'); }
  if (sh.hp <= 0) { sh.closing = false; sh.prog = 0.3; sh.panel.done = false; sh.warned = false; sh.hp = sh.maxHp * 0.6; callout(`The ${sh.name} shutter BROKE! Close it again!`, '#ff5050'); sfx('explosion', 0.5, 1.4); shake(0.3); }
}
function startShutterEvent() {
  G.s2.phase = 1; G.s2.crescT = 0; G.tension = 1; sfx('horde', 1); sfx('alarm', 0.5);
  callout('The horde heard you! Close all 3 security shutters!', '#ffd34d'); beat('s2_shutters');
}
function startMallFinale() {
  const D = DIFFICULTY[G.diff];
  G.s2.phase = 3; G.s2.finT = 150; G.s2.waveT = 6; G.checkpoint = 2; G.finale = true; G.s2.radioLamp.material.color.set(0x30ff60);
  sfx('radio', 1); beat('s2_finale'); setTimeout(() => G.running && sfx('alarm', 0.5), 2600); sfx('horde', 0.8); G.tension = 1; shake(0.3);
  callout('“Chopper inbound — two and a half minutes. HOLD THAT FOOD COURT!”', '#8dff9e');
}
function chopperArrives() {
  G.s2.phase = 4; G.s2.roofOpen = true; G.s2.roofDoorCol.disabled = true; G.s2.roofDoorCol.mesh.visible = false;
  const h = G.s2.chopper = { g: null, t: 0 };
  h.g = mallProp('m_helicopter', 0, 40, -150, Math.PI, { h: 4.4, rot: -Math.PI / 2, lod: false, onGLB: (hd, inner, sz) => rotorFX(hd, sz) }, chopperModel);
  sfx('door', 1); callout('THE CHOPPER IS HERE! The roof door is open — GET TO THE HELIPAD!', '#8dff9e');
  G.mobQueue += Math.round(30 * DIFFICULTY[G.diff].horde);
}
function inMall(p) { const r = roomOf(p); return !!r && underRoom(G.s2.mall, r); }
function mallPoint(minD, maxD) {
  const c = teamCentroid(); const S = G.s2.spawns; let pool;
  if (G.s2.phase <= 0) pool = S.lot.concat(S.inside.filter(p => p.y < 1 && Math.random() < 0.3));
  else if (G.s2.phase === 1) pool = S.lot.filter(p => p.z > 14);
  else pool = S.inside.concat(G.s2.shutters.some(s => s.prog < 0.55) ? S.lot : []);
  const cand = pool.filter(p => { const d = Math.sqrt(dist2(p, c)); return d > minD * 0.7 && d < maxD * 1.6 && survivors.every(s => s.dead || dist2(s.pos, p) > 144); });
  const hidden = cand.filter(p => !survivors.some(s => s.human && !s.dead && los(s.pos, p, 1.5, 1) && dist2(s.pos, p) < 1600));
  const list = hidden.length ? hidden : cand.length ? cand : pool;
  const pick = list[(Math.random() * list.length) | 0]; const bay = G.s2.bays.find(b => b.pos === pick); if (bay) { bay.rattle = 1.2; if (dist2(bay.pos, player.pos) < 900) sfx('hit', 0.5, 0.45); }
  return pick.clone();
}
const STAGE2 = {
  id: 2, name: 'The Mall', winText: 'RESCUED FROM SUNNY PLAZA — YOU SURVIVED!', startYaw: 0,
  build() { G.s2 = { phase: 0, shops: [], bays: [], roofOpen: false }; buildMall(); tryGLB('m_helicopter'); ['riot_guard', 'clown', 'shopper', 'janitor'].forEach(id => tryGLB(id)); },
  floorName: y => y < 2.5 ? 'GROUND' : y < 7.5 ? 'LEVEL 1' : y < 12.5 ? 'LEVEL 2' : 'ROOF',
  loot() {
    const L = DIFFICULTY[G.diff].loot; const pick = (arr, n) => arr.slice().sort(() => Math.random() - 0.5).slice(0, n); const FH = M.FH;
    const shop = n => G.s2.shops.find(r => r.name === n);
    // safe room
    [['smg', -4.5, 62], ['pump_shotgun', 4.5, 62], ['smg_silenced', -4.5, 60.5], ['chrome_shotgun', 4.5, 60.5]].forEach(([id, x, z]) => addPickup('weapon', id, x, z, { infinite: true }));
    addProp('p_weapon_table', -4.6, 61.3, Math.PI / 2); addProp('p_weapon_table', 4.6, 61.3, -Math.PI / 2);
    pick([[-2, 64.5], [-0.7, 64.5], [0.7, 64.5], [2, 64.5]], [4, 4, 3, 2][L]).forEach(([x, z]) => addPickup('item', 'medkit', x, z)); addPickup('item', 'ammo', 0, 62.5, { infinite: true });
    // lot
    if (L <= 2) addPickup('item', 'pills', -12.8, 21); addPickup('item', 'molotov', 9.6, 15); if (L <= 1) addPickup('item', 'pipebomb', 13, 27);
    // ground floor
    { const r = shop('PHARMACY'), x = r.center.x, z = r.center.z, sd = Math.sign(x); pick([[x, z], [x - sd * 1.5, z + 3], [x + sd * 1.8, z - 3], [x + sd * 3.5, z]], [4, 3, 2, 1][L]).forEach(([a, b]) => addPickup('item', 'medkit', a, b)); pick([[x, z + 3], [x, z - 3], [x - sd * 3.5, z]], [3, 2, 2, 1][L]).forEach(([a, b]) => addPickup('item', 'pills', a, b)); if (L <= 1) addPickup('item', 'adrenaline', x - sd * 3.5, z + 3); if (L <= 2) addPickup('item', 'defib', x + sd * 3.5, z + 4); }
    { const r = shop('SPORTS'), x = r.center.x - 1.5, z = r.center.z; addPickup('weapon', 'bat', x, z - 1.5); if (L <= 2) addPickup('weapon', 'katana', x, z); addPickup('weapon', 'machete', x, z + 1.5); }
    { const r = shop('SUPERMART'), x = r.center.x, z = r.center.z; addPickup('item', 'molotov', x, z); if (L <= 2) addPickup('item', 'pills', x - 2, z + 1); if (L <= 1) addPickup('item', 'lurejar', x + 2, z - 1); }
    // level 1
    { const r = shop('GUN & AMMO'), x = r.center.x, z = r.center.z, y = FH + 0.95; pick([['ak47', z - 2.8], ['m16', z - 1.4], ['scar', z], ['auto_shotgun', z + 1.4], ['combat_shotgun', z + 2.8], ['hunting_rifle', z + 2.2]], [6, 5, 4, 3][L]).forEach(([id, zz]) => addPickup('weapon', id, x, zz, { y })); addPickup('item', 'ammo', x - 3, z + 5.4, { y: FH, infinite: L <= 2 }); if (L <= 2) addPickup('item', 'ammo_fire', x - 3, z - 5.4, { y: FH }); if (L <= 1) addPickup('item', 'ammo_boom', x + 3, z - 5.4, { y: FH }); if (L <= 2) addPickup('weapon', 'sniper_semi', x + 2.6, z + 5, { y: FH }); addPickup('weapon', 'magnum', x + 2.6, z, { y: FH }); }
    { const r = shop('HARDWARE'), x = r.center.x, z = r.center.z, y = FH; if (L <= 2) addPickup('weapon', 'chainsaw', x, z, { y }); addPickup('weapon', 'fireaxe', x - 2, z + 1, { y }); addPickup('item', 'pipebomb', x + 2, z - 1, { y }); if (L <= 2) addPickup('item', 'frag', x + 2, z + 1, { y }); [[x - 3, z - 5.5], [x - 1.6, z - 5.5]].forEach(([a, b]) => addBarrel('gas', a, b, y)); }
    { const r = shop('CAFE'); if (L <= 2) addPickup('item', 'pills', r.center.x, r.center.z, { y: FH }); }
    // level 2 food court: finale supplies
    { const y = FH * 2; addPickup('item', 'ammo', 0, -64, { y, infinite: true }); addPickup('weapon', 'm60', -2, -64, { y }); if (L <= 1) addPickup('weapon', 'launcher', 2, -64, { y }); if (L <= 2) addPickup('weapon', 'ak47', -9, -62.5, { y }); if (L <= 1) addPickup('weapon', 'auto_shotgun', 9, -62.5, { y });
      pick([[-6, -69], [-7.3, -69], [6, -69], [7.3, -69]], [4, 4, 3, 2][L]).forEach(([x, z]) => addPickup('item', 'medkit', x, z, { y })); pick([[-12, -69], [12, -69], [-10.5, -69]], [3, 2, 2, 1][L]).forEach(([x, z]) => addPickup('item', 'pills', x, z, { y }));
      addPickup('item', 'molotov', -15, -63, { y }); addPickup('item', 'molotov', 11, -63, { y }); if (L <= 2) addPickup('item', 'pipebomb', 0, -60, { y });
      [[-11, -55], [11, -55], [-3, -55.5]].forEach(([x, z]) => addBarrel('gas', x, z, y)); [[-15, -57], [-9, -57], [4, -55.5]].forEach(([x, z]) => addBarrel('propane', x, z, y)); }
    [[-20, 10], [21, 31]].forEach(([x, z]) => addBarrel('propane', x, z));
  },
  wanderers() {
    const wd = DIFFICULTY[G.diff].horde; const S = G.s2.spawns;
    for (let i = 0; i < Math.round(16 * wd); i++) { const p = V3(rand(-28, 28), 0, rand(4, 46)); if (p.z > 44 && Math.abs(p.x) < 9) continue; spawnZombie(STAGE2.commonType(), p.x, p.z, { state: 'idle' }); }
    for (const r of G.s2.shops) { const n = Math.floor((Math.random() < 0.55 ? 1 : 2) * wd + Math.random() * 0.5); for (let i = 0; i < n; i++) spawnZombie(STAGE2.commonType(), r.center.x + rand(-3, 3), r.center.z + rand(-4, 4), { state: 'idle', y: r.center.y }); }
    for (const f of [0, 1, 2]) for (let i = 0; i < Math.round(8 * wd); i++) { const x = Math.random() < 0.5 ? rand(-17, -11) : rand(11, 17), z = rand(-66, -4); spawnZombie(STAGE2.commonType(), x, z, { state: 'idle', y: f * M.FH }); }
    const toy = G.s2.shops.find(r => r.name === 'TOYLAND'); const w = spawnZombie('wailer', toy.center.x + 2, toy.center.z, { state: 'idle' }); w.vis.mesh.scale.y = 0.75;
  },
  spawnPoint: (a, b) => mallPoint(a, b),
  scatter: p => ({ x: p.x + rand(-1.6, 1.6), y: p.y, z: p.z + rand(-1.6, 1.6) }),
  commonType() { const r = Math.random(); return r < 0.3 ? 'shopper' : r < 0.45 ? 'janitor' : r < 0.66 ? 'walker_m' : r < 0.87 ? 'walker_f' : r < 0.95 ? 'riot' : 'clown'; },
  started: () => !!G.s2 && G.humans.some(h => h.pos.z < 54),
  progress() { const s = G.s2; return s.phase === 0 ? clamp((56 - player.pos.z) / 56, 0, 1) * 0.2 : s.phase === 1 ? 0.25 + 0.1 * s.shutters.filter(x => x.prog > 0.98).length : s.phase === 2 ? 0.55 + clamp(player.pos.y / 10, 0, 1) * 0.2 : s.phase === 3 ? 0.75 + 0.2 * (1 - s.finT / 150) : 0.97; },
  director(dt, D) {
    const s = G.s2;
    // shutter animation
    for (const sh of s.shutters) { if (sh.closing && sh.prog < 1) sh.prog = Math.min(1, sh.prog + dt / 7); if (!sh.closing && sh.prog > 0 && sh.hp > 0 && sh.prog < 0.31) sh.prog = Math.max(0, sh.prog - dt * 0.5); sh.mesh.scale.y = Math.max(0.02, sh.prog); sh.col.disabled = sh.prog < 0.55; sh.mesh.position.z *= 0.8; sh.lamp.material.color.set(sh.prog > 0.98 ? 0x30ff60 : sh.closing ? 0xffc030 : 0xff3030); }
    for (const b of s.bays) if (b.rattle > 0) { b.rattle -= dt; b.holder.position.x = b.base + Math.sin(G.time * 70) * 0.05 * Math.min(1, b.rattle); }
    const pin = inMall(player.pos);
    if (s.phase === 0) { G.obj = V3(0, 0, -2); $('objective').textContent = 'Cross the parking lot and get into the mall'; if (G.humans.some(h => inMall(h.pos) && h.pos.z < -3)) startShutterEvent(); }
    if (s.phase === 1) {
      const open = s.shutters.filter(x => x.prog < 0.98); const p = open.slice().sort((a, b) => dist2(a.panel.pos, player.pos) - dist2(b.panel.pos, player.pos))[0];
      G.obj = p ? p.panel.pos : V3(0, 0, -6);
      $('objective').textContent = `Close the security shutters! ${3 - open.length}/3 down` + (open.length ? ` — ${open.map(x => x.name).join(', ')} still open` : '');
      s.crescT -= dt; if (s.crescT <= 0 && open.length) { s.crescT = 3.2; spawnMob(Math.round((5 + 2 * open.length) * D.horde)); if (Math.random() < 0.18) spawnSpecial(); }
      if (!open.length) { s.phase = 2; G.checkpoint = 1; sfx('door', 1); callout('All shutters down! The mall is sealed — clear the ones that got in.', '#8dff9e'); G.relax = 20; }
    }
    if (s.phase === 2) {
      const f = floorOf(player.pos.y);
      if (f < 2) { let best = null, bd = 1e9; for (const es of NAV.escs) if (es.lo === f) { const d = dist2h(es.up[0], player.pos); if (d < bd) { bd = d; best = es.up[0]; } } G.obj = best; }
      else G.obj = V3(-4, M.FH * 2, -67.3);
      $('objective').textContent = f < 2 ? `Head up the escalators to LEVEL 2 — find the radio in the food court` : 'Use the radio in the food court';
      if (!s.jug && G.humans.some(h => h.pos.y > 4)) { s.jug = true; const j = spawnZombie('juggernaut', -14, -63, { y: M.FH }); G.boss = j; sfx('roar_long', 1); callout('JUGGERNAUT on Level 1!', '#ff3b3b'); G.tension = 1; shake(0.5); }
    }
    if (s.phase === 3) {
      s.finT -= dt; s.waveT -= dt; G.obj = V3(0, M.FH * 2, -62);
      if (s.waveT <= 0) { s.waveT = 17 / D.horde; G.mobQueue += Math.round(18 * D.horde); sfx('horde', 0.6); if (Math.random() < 0.7) spawnSpecial(); if (D.specPairs) spawnSpecial(); }
      if (!s.jug2 && s.finT < 105) { s.jug2 = true; const j = spawnZombie('juggernaut', 0, -26, { y: 0 }); G.boss = j; sfx('roar_long', 1); callout('Another JUGGERNAUT in the atrium!', '#ff3b3b'); shake(0.5); }
      if (!s.abom && s.finT < 55) { s.abom = true; const b = spawnZombie('abomination', 0, -7, { y: M.FH * 2 }); G.boss = b; G.bossFinal = b; sfx('roar_long', 1, 0.7); shake(1); FX.explosionFX(V3(0, M.FH * 2 + 1, -7), 4); callout('THE ABOMINATION smashed through the skylight!', '#ff3b3b'); }
      const t = Math.max(0, Math.ceil(s.finT)); $('objective').textContent = `FINALE — hold the food court! Chopper ETA ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      if (s.finT <= 0) chopperArrives();
    }
    if (s.phase === 4) {
      const h = s.chopper; h.t += dt; const k = Math.min(1, h.t / 11); const e = 1 - Math.pow(1 - k, 3);
      h.g.position.set(Math.sin(h.t * 0.4) * 2 * (1 - k), 40 + (M.ROOF + 0.05 - 40) * e, -150 + (-61 + 150) * e); h.g.rotation.y = Math.sin(h.t * 0.3) * 0.15 * (1 - k);
      h.g.traverse(o => { if (o.userData.rotor) { o.userData.rotor.rotation.y += dt * 30; if (o.userData.tail) o.userData.tail.rotation.x += dt * 40; } if (o.userData.beacon) o.userData.beacon.visible = (G.time * 2.5 % 1) < 0.25; });
      if (k >= 1 && Math.random() < dt * 20) FX.smokePuff(V3(rand(-6, 6), M.ROOF + 0.3, -61 + rand(-6, 6)), 1.2, 0xc8c0b0);
      G.obj = player.pos.y < M.ROOF - 1 ? (player.pos.y > 9 ? V3(14.8, M.FH * 2, -56.4) : V3(14.8, M.ROOF, -61)) : V3(0, M.ROOF, -61);
      $('objective').textContent = k < 1 ? 'Chopper landing on the roof — go go go!' : 'GET TO THE CHOPPER on the roof helipad!';
      if (Math.random() < dt * 0.2) sfx('horde', 0.4);
    }
  },
  winCheck() {
    const s = G.s2; if (s.phase !== 4 || G.won || s.chopper.t < 11) return;
    const onPad = o => o.pos.y > M.ROOF - 0.5 && dist2h(o.pos, { x: 0, z: -61 }) < 64;
    const living = survivors.filter(o => !o.dead);
    if (living.length && living.every(o => onPad(o) && !o.incap)) victory();
    else if (onPad(player)) { survivors.forEach(o => { if (!o.dead && !o.human && !o.incap && !onPad(o) && dist2(o.pos, player.pos) > 25) { o.pos.set(rand(-3, 3), M.ROOF, -61 + rand(-2, 2)); o.vel.set(0, 0, 0); o.escPath = null; } }); $('objective').textContent = 'Waiting for teammates… (revive anyone down)'; }
  },
  begin(cp) {
    const s = G.s2; const FH = M.FH;
    const spots = cp === 2 ? [[-1.5, FH * 2, -60], [1.5, FH * 2, -60], [-1.5, FH * 2, -62], [1.5, FH * 2, -62]] : cp === 1 ? [[-1.5, 0, -6], [1.5, 0, -6], [-1.5, 0, -8], [1.5, 0, -8]] : [[-1.5, 0, 61.5], [1.5, 0, 61.5], [-1.5, 0, 63], [1.5, 0, 63]];
    SURVIVORS.forEach((d, i) => { const sv = newSurvivor(d, i === G.charIdx, spots[i][0], spots[i][2]); sv.pos.y = spots[i][1]; if (i === G.charIdx) player = sv; });
    if (cp) {
      survivors.forEach((sv, i) => { giveWeapon(sv, ['ak47', 'auto_shotgun', 'm16', 'scar'][i]); sv.slot = 'primary'; sv.inv.medkit = 'medkit'; sv.inv.pills = 'pills'; });
      s.shutters.forEach(sh => { sh.prog = 1; sh.closing = true; sh.panel.done = true; sh.col.disabled = false; });
      s.phase = 2; G.checkpoint = cp; if (cp === 2) s.jug = true;
      zombies.forEach(z => { if (survivors.some(sv => dist2(sv.pos, z.pos) < 400) || z.pos.z > 0) { z.dead = true; z.deathT = 2; } });
      s.door.col.disabled = true; openDoor(s.door, -1);
    } else {
      s.door.col.disabled = false; $('objective').textContent = 'Gear up — the mall is across the parking lot';
      setTimeout(() => { if (G.running && G.stage === 2) { s.door.col.disabled = true; openDoor(s.door, -1); sfx('door_open', 0.9); } }, 3500);
    }
  },
};

// ============================================================
//  STAGE 3 — MARINA BAY: SkyPark (helipad → infinity pool → sky restaurant) → lift ride →
//  casino lockdown → canal shops → bus bay finale (call for help, shuttle bus escape)
//  Everything is at y = 0; the SkyPark "floats" 200 m above a city & bay, the lower areas sit far east (CX).
// ============================================================
const S3 = { CX: 1500, LA: { x0: -2.5, x1: 2.5, z0: -153, z1: -148 }, LB: { x0: 1497.5, x1: 1502.5, z0: 0, z1: 5 }, POOL: { x0: -15.5, x1: -4, z0: -96, z1: -14 }, BUSZ: -248 };
const inRect = (p, r, m = 0) => p.x > r.x0 - m && p.x < r.x1 + m && p.z > r.z0 - m && p.z < r.z1 + m;
function s3Area(p) { return p.x < 700 ? 0 : p.z > -90 ? 1 : p.z > -210 ? 2 : 3; }
const S3IDS = ['s3_sun_lounger', 's3_sky_bar', 's3_dining_table', 's3_slot_machine', 's3_roulette_table', 's3_card_table', 's3_chandelier', 's3_shuttle_bus', 's3_sampan', 's3_bus_stop', 's3_luggage_trolley', 's3_palm_planter', 's3_lift_doors', 's3_canal_bridge', 's3_boutique_kiosk', 's3_intercom_panel'];
// ---- procedural stand-ins (swap to your Tripo GLBs automatically, same ids) ----
const FB3 = {
  lounger: () => grp(pm(new THREE.BoxGeometry(0.75, 0.12, 2.0), lm(0xf4f2ee), 0, 0.38, 0), pm(new THREE.BoxGeometry(0.75, 0.12, 0.7), lm(0xf4f2ee), 0, 0.62, -0.8), pm(new THREE.BoxGeometry(0.7, 0.3, 1.9), lm(0xa0703a), 0, 0.17, 0), pm(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 6), lm(0x8a6a4a), 0.7, 1.1, 0.4), pm(new THREE.ConeGeometry(1.2, 0.5, 4), lm(0xf2e6c8), 0.7, 2.25, 0.4)),
  bar: () => grp(pm(new THREE.BoxGeometry(5, 1.1, 1.0), lm(0x6a3a22), 0, 0.55, 0), pm(new THREE.BoxGeometry(5.2, 0.08, 1.2), lm(0xeae4da), 0, 1.12, 0), pm(new THREE.BoxGeometry(5, 1.8, 0.4), lm(0x4a2a1a), 0, 1.6, -1.2), ...[0, 1, 2, 3, 4, 5, 6].map(i => pm(new THREE.CylinderGeometry(0.07, 0.07, 0.35, 6), lm([0x3aa35a, 0xc23a2e, 0xf2c14e, 0x3f7cc9][i % 4]), -2 + i * 0.65, 2.05, -1.05))),
  dtable: () => grp(pm(new THREE.CylinderGeometry(0.75, 0.8, 0.75, 16), lm(0xf6f2ea), 0, 0.38, 0), pm(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 6), lm(0xf2c14e), 0, 0.85, 0), ...[0, 1].map(i => pm(new THREE.BoxGeometry(0.5, 0.95, 0.5), lm(0x8a5a3a), (i ? 1 : -1) * 1.1, 0.48, 0))),
  slot: () => grp(pm(new THREE.BoxGeometry(0.9, 1.7, 0.75), lm(0xb8282a), 0, 0.85, 0), pm(new THREE.BoxGeometry(0.95, 0.3, 0.8), lm(0xf2c14e), 0, 1.85, 0), pm(new THREE.PlaneGeometry(0.62, 0.42), new THREE.MeshBasicMaterial({ map: canvasTex(64, 44, (g, w, h) => { g.fillStyle = '#fff8e0'; g.fillRect(0, 0, w, h); ['#e02a2a', '#f2c14e', '#e02a2a'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(11 + i * 21, h / 2, 7, 0, TAU); g.fill(); }); }) }), 0, 1.3, 0.38)),
  roulette: () => grp(pm(new THREE.BoxGeometry(2.4, 0.85, 1.3), lm(0x6a3a22), 0, 0.42, 0), pm(new THREE.BoxGeometry(2.3, 0.04, 1.2), lm(0x1f7a3a), 0, 0.86, 0), pm(new THREE.CylinderGeometry(0.45, 0.45, 0.12, 20), lm(0x3a2216), -1.35, 0.9, 0), pm(new THREE.CylinderGeometry(0.33, 0.33, 0.13, 20), lm(0xc23a2e), -1.35, 0.92, 0)),
  cards: () => grp(pm(new THREE.CylinderGeometry(1.2, 1.2, 0.85, 20, 1, false, 0, Math.PI), lm(0x6a3a22), 0, 0.42, 0), pm(new THREE.CylinderGeometry(1.12, 1.12, 0.05, 20, 1, false, 0, Math.PI), lm(0x1f7a3a), 0, 0.87, 0)),
  chandelier: () => grp(pm(new THREE.TorusGeometry(0.9, 0.06, 6, 20), new THREE.MeshBasicMaterial({ color: 0xffd889 }), 0, 1.2, 0), pm(new THREE.TorusGeometry(0.55, 0.05, 6, 16), new THREE.MeshBasicMaterial({ color: 0xffe8b0 }), 0, 0.7, 0), pm(new THREE.ConeGeometry(0.6, 1.2, 10), new THREE.MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0.6 }), 0, 0.5, 0), pm(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 4), lm(0xc8a040), 0, 2.0, 0)),
  bus: () => { const g = grp(pm(new THREE.BoxGeometry(10.5, 2.6, 2.7), lm(0xf4f6f8), 0, 1.65, 0), pm(new THREE.BoxGeometry(10.55, 0.55, 2.75), lm(0x18a3a0), 0, 0.65, 0), pm(new THREE.BoxGeometry(9.2, 1.0, 2.76), lm(0x22323e), -0.4, 2.15, 0), pm(new THREE.BoxGeometry(0.1, 1.6, 2.3), lm(0x22323e), 5.27, 2.0, 0), pm(new THREE.BoxGeometry(1.1, 2.1, 0.06), lm(0x2a3a46), 3.4, 1.4, 1.36)); [[-3.6, 1.2], [-3.6, -1.2], [3.6, 1.2], [3.6, -1.2]].forEach(([x, z]) => { const w = pm(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 14), lm(0x1a1a1e), x, 0.5, z); w.rotation.x = Math.PI / 2; g.add(w); }); g.add(pm(new THREE.BoxGeometry(0.1, 0.25, 0.5), new THREE.MeshBasicMaterial({ color: 0xfff6c8 }), 5.3, 0.9, 0.9), pm(new THREE.BoxGeometry(0.1, 0.25, 0.5), new THREE.MeshBasicMaterial({ color: 0xfff6c8 }), 5.3, 0.9, -0.9)); return g; },
  busstop: () => grp(pm(new THREE.BoxGeometry(4.6, 0.12, 1.8), lm(0x5a6a7a), 0, 2.6, 0), pm(new THREE.BoxGeometry(4.4, 1.9, 0.06), MAT.glass, 0, 1.5, -0.8), pm(new THREE.BoxGeometry(3.0, 0.1, 0.5), lm(0xc08a4a), 0, 0.5, -0.4), ...[-2.2, 2.2].map(x => pm(new THREE.BoxGeometry(0.1, 2.6, 0.1), lm(0x5a6a7a), x, 1.3, -0.8))),
  sampan: () => grp(pm(new THREE.BoxGeometry(1.4, 0.5, 4.4), lm(0x9a3a22), 0, 0.25, 0), pm(new THREE.BoxGeometry(1.2, 0.1, 4.0), lm(0x7a5a3a), 0, 0.45, 0), pm(new THREE.BoxGeometry(1.3, 0.1, 1.8), lm(0xb8482a), 0, 1.4, 0.2), ...[[-0.6, -0.6], [0.6, -0.6], [-0.6, 1.0], [0.6, 1.0]].map(([x, z]) => pm(new THREE.BoxGeometry(0.06, 0.9, 0.06), lm(0x6a3a22), x, 0.95, z))),
  trolley: () => grp(pm(new THREE.BoxGeometry(1.0, 0.12, 0.6), lm(0xa0282a), 0, 0.3, 0), pm(new THREE.TorusGeometry(0.55, 0.04, 6, 14, Math.PI), lm(0xd8b040), 0, 0.35, 0), pm(new THREE.BoxGeometry(0.8, 0.5, 0.45), lm(0x6a4a2a), 0, 0.6, 0), pm(new THREE.BoxGeometry(0.6, 0.4, 0.4), lm(0x3f6aa8), 0, 1.05, 0)),
  palm: () => grp(pm(new THREE.BoxGeometry(1.3, 0.8, 1.3), lm(0xd8d2c6), 0, 0.4, 0), pm(new THREE.CylinderGeometry(0.1, 0.16, 2.6, 7), lm(0x8a6a44), 0, 2.0, 0), ...[0, 1, 2, 3, 4].map(i => { const f = pm(new THREE.ConeGeometry(0.35, 1.8, 4), lm(0x3aa35a), Math.cos(i * 1.26) * 0.7, 3.2, Math.sin(i * 1.26) * 0.7); f.rotation.set(Math.sin(i * 1.26) * 1.1, 0, -Math.cos(i * 1.26) * 1.1); return f; })),
  liftdoor: () => grp(pm(new THREE.BoxGeometry(3.4, 3.4, 0.3), lm(0xc8a050), 0, 1.7, 0), pm(new THREE.BoxGeometry(2.6, 2.9, 0.32), lm(0x9aa3ad), 0, 1.45, 0)),
  kiosk: () => grp(pm(new THREE.BoxGeometry(2.0, 1.0, 1.1), lm(0xf4eee4), 0, 0.5, 0), pm(new THREE.BoxGeometry(2.1, 0.08, 1.2), lm(0xd8b040), 0, 1.02, 0), pm(new THREE.BoxGeometry(1.8, 1.2, 0.5), MAT.glass, 0, 1.65, -0.25), ...[0, 1, 2].map(i => pm(new THREE.BoxGeometry(0.35, 0.3, 0.2), lm([0xe86aa8, 0xc23a2e, 0x7a5cc8][i]), -0.5 + i * 0.5, 1.2, 0))),
  intercom: () => grp(pm(new THREE.BoxGeometry(0.9, 1.1, 0.25), lm(0xf2c11e), 0, 1.4, 0), pm(new THREE.BoxGeometry(0.25, 0.6, 0.12), lm(0xc23a2e), -0.22, 1.45, 0.15), pm(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 12), lm(0xd02020), 0.2, 1.3, 0.16), pm(new THREE.BoxGeometry(0.12, 0.9, 0.12), lm(0x5a5a62), 0, 0.45, 0)),
};
FB3.slot.rot = 0;
const sp3 = (id, x, z, rot, fit, fb, col) => { const h = mallProp(id, x, 0, z, rot, fit, fb); if (col) colliders.push(Object.assign({ y0: 0 }, col)); return h; };
function s3Mats() {
  MAT.deck = new THREE.MeshLambertMaterial({ map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#b98a5a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ad7e50' : '#c4966a'; g.fillRect(0, i * 16, w, 15); g.fillStyle = 'rgba(60,30,10,.35)'; g.fillRect(0, i * 16 + 15, w, 1); g.fillRect((i * 37) % w, i * 16, 1, 16); } }, [8, 40]) });
  MAT.water = new THREE.MeshLambertMaterial({ map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#2ab0e0'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 2; for (let i = 0; i < 26; i++) { const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 8, y - 5, x + 16, y); g.stroke(); } }, [3, 20]), emissive: 0x0a4a6a, transparent: true, opacity: 0.86 });
  MAT.carpet = new THREE.MeshLambertMaterial({ map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#7a1622'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d8a840'; g.lineWidth = 3; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x = i * 64 + 32, y = j * 64 + 32; g.beginPath(); g.arc(x, y, 18, 0, TAU); g.stroke(); g.beginPath(); g.moveTo(x - 30, y); g.lineTo(x, y - 30); g.lineTo(x + 30, y); g.lineTo(x, y + 30); g.closePath(); g.stroke(); } }, [16, 24]) });
  MAT.marble = new THREE.MeshLambertMaterial({ map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#efe9df'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(150,130,110,.35)'; for (let i = 0; i < 10; i++) { g.beginPath(); g.moveTo(Math.random() * w, 0); g.bezierCurveTo(Math.random() * w, h / 3, Math.random() * w, h * 2 / 3, Math.random() * w, h); g.stroke(); } g.strokeStyle = '#cfc6b8'; g.lineWidth = 2; g.strokeRect(0, 0, w, h); }, [10, 30]) });
  MAT.gold = lm(0xc8a050); MAT.casinoWall = lm(0x4a1a2a); MAT.creamWall = lm(0xeee6d8); MAT.glassWall = new THREE.MeshLambertMaterial({ color: 0xa8dcff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  MAT.railGlass = new THREE.MeshLambertMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.3, depthWrite: false }); MAT.railTop = lm(0xc8ccd2);
}
// invisible boundary (keeps everyone on the deck / in bounds)
const s3Wall = (x0, x1, z0, z1, h = 40) => wallXZ(x0, x1, z0, z1, 0, h, null, { noclimb: true, nobullet: true });
function floorPlane(x, z, w, d, mat, y = 0.012) { const m = pm(new THREE.PlaneGeometry(w, d), mat, x, y, z); m.rotation.x = -Math.PI / 2; worldGroup.add(m); return m; }
function liftDoors(cx, z, face) { // two sliding panels; face +1 = opens toward +z
  const L = pm(new THREE.BoxGeometry(2.5, 3.0, 0.14), lm(0xb8c0c8), cx - 1.25, 1.5, z), R = pm(new THREE.BoxGeometry(2.5, 3.0, 0.14), lm(0xb8c0c8), cx + 1.25, 1.5, z);
  worldGroup.add(L, R, pm(new THREE.BoxGeometry(5.8, 0.5, 0.3), MAT.gold, cx, 3.25, z + face * 0.02));
  const col = wallXZ(cx - 2.5, cx + 2.5, z - 0.12, z + 0.12, 0, 3.2, null, { noclimb: true });
  return { L, R, col, cx, k: 0, open: false };
}
function floorSign(x, z, face) { // floor indicator above a lift
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const m = pm(new THREE.PlaneGeometry(1.4, 0.52), new THREE.MeshBasicMaterial({ map: t }), x, 3.9, z + face * 0.2); if (face < 0) m.rotation.y = Math.PI; worldGroup.add(m);
  const o = { cv, t, last: null, set(txt) { if (txt === this.last) return; this.last = txt; const g = cv.getContext('2d'); g.fillStyle = '#120a0a'; g.fillRect(0, 0, 128, 48); g.fillStyle = '#ff5a3a'; g.font = 'bold 34px monospace'; g.textAlign = 'center'; g.fillText(txt, 64, 36); t.needsUpdate = true; } };
  o.set('57'); return o;
}

function buildSkyPark() {
  const s = G.s3;
  // ---- the city & bay 200 m below (the "you are on top of the world" view) ----
  const bay = pm(new THREE.PlaneGeometry(1800, 1800), new THREE.MeshLambertMaterial({ color: 0x1a3a5a, emissive: 0x081828 }), 0, -200, -70); bay.rotation.x = -Math.PI / 2; worldGroup.add(bay);
  const land = pm(new THREE.PlaneGeometry(900, 500), lm(0x2a3a2e), 0, -199.5, 300); land.rotation.x = -Math.PI / 2; worldGroup.add(land);
  for (let i = 0; i < 3; i++) { const t = pm(new THREE.BoxGeometry(26, 200, 22), MAT.bld[1 + i], 0, -101.6, -18 - i * 52); t.rotation.y = 0.04 * (i - 1); worldGroup.add(t); } // the three hotel towers under the SkyPark
  for (let i = 0; i < 70; i++) { const a = rand(0, TAU), r = rand(140, 520); const x = Math.cos(a) * r, z = -70 + Math.sin(a) * r; if (z < -260 && Math.abs(x) < 220) continue; const h = rand(40, 170); const b = pm(new THREE.BoxGeometry(rand(16, 34), h, rand(16, 34)), MAT.bld[(Math.random() * MAT.bld.length) | 0], x, -200 + h / 2, z); worldGroup.add(b); }
  for (let i = 0; i < 9; i++) { const x = -160 + i * 18 + rand(-4, 4), z = -330 + rand(-20, 20), h = rand(28, 48); worldGroup.add(pm(new THREE.CylinderGeometry(0.8, 1.6, h, 7), lm(0x5a3a78), x, -200 + h / 2, z), pm(new THREE.CylinderGeometry(7, 2, 3, 10, 1, true), new THREE.MeshBasicMaterial({ color: [0xb040ff, 0xff40a0, 0x40c0ff][i % 3], side: THREE.DoubleSide }), x, -200 + h, z)); } // supertree grove
  const ferris = new THREE.Mesh(new THREE.TorusGeometry(40, 1.2, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffe0a0 })); ferris.position.set(230, -150, -150); ferris.rotation.y = Math.PI / 2.4; worldGroup.add(ferris);
  // ---- deck ----
  floorPlane(0, -70, 34, 168, MAT.deck);
  worldGroup.add(pm(new THREE.BoxGeometry(36, 3, 172), lm(0xe8e2d6), 0, -1.55, -70));
  const P = S3.POOL; s.pool = floorPlane((P.x0 + P.x1) / 2 - 0.5, (P.z0 + P.z1) / 2, P.x1 - P.x0 + 1, P.z1 - P.z0, MAT.water, 0.05);
  worldGroup.add(pm(new THREE.BoxGeometry(0.3, 0.12, P.z1 - P.z0), MAT.marble, P.x1, 0.06, (P.z0 + P.z1) / 2), pm(new THREE.BoxGeometry(P.x1 - P.x0 + 1, 0.12, 0.3), MAT.marble, (P.x0 + P.x1) / 2, 0.06, P.z0), pm(new THREE.BoxGeometry(P.x1 - P.x0 + 1, 0.12, 0.3), MAT.marble, (P.x0 + P.x1) / 2, 0.06, P.z1));
  railX(-16.6, 12, -104, 0); railX(16.6, 12, -104, 0); railZ(12, -16.6, 16.6, 0);
  s3Wall(-24, -16.75, -160, 20); s3Wall(16.75, 24, -160, 20); s3Wall(-24, 24, 12.2, 20);
  // helipad (the chopper drops you here)
  const pad = pm(new THREE.CircleGeometry(6, 32), new THREE.MeshBasicMaterial({ map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#3a3a44'; g.beginPath(); g.arc(w / 2, h / 2, w / 2, 0, TAU); g.fill(); g.strokeStyle = '#ffd34d'; g.lineWidth = 12; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 14, 0, TAU); g.stroke(); g.fillStyle = '#fff'; g.font = '900 150px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', w / 2, h / 2 + 8); }) }), 6, 0.03, 4); pad.rotation.x = -Math.PI / 2; worldGroup.add(pad);
  s.chopper = { g: mallProp('m_helicopter', 6, 0, 4, Math.PI, { h: 4.4, rot: -Math.PI / 2, lod: false, onGLB: (hd, inner, sz) => rotorFX(hd, sz) }, chopperModel), t: 0 };
  // loungers facing the pool, palms & garden beds on the city side, sky bar
  for (let z = -20; z >= -92; z -= 6) sp3('s3_sun_lounger', -2, z, -Math.PI / 2, { w: 2.1, rot: Math.PI / 2, lod: 40 }, FB3.lounger, { x0: -2.45, x1: -1.55, z0: z - 1.05, z1: z + 1.05, h: 0.55 });
  for (let z = -18; z >= -96; z -= 13) { sp3('s3_palm_planter', 6, z, rand(0, 6), { h: 3.6, lod: 50 }, FB3.palm, { x0: 5.35, x1: 6.65, z0: z - 0.65, z1: z + 0.65, h: 0.8 }); addBox(13.5, 0, z - 6, 5, 0.9, 4, lm(0x3a7a3a)); }
  sp3('s3_sky_bar', 12, -58, -Math.PI / 2, { w: 5.2 }, FB3.bar, { x0: 10.9, x1: 13.1, z0: -60.7, z1: -55.3, h: 1.15 });
  [[3, -40], [3, -78], [10, -36]].forEach(([x, z]) => sp3('s3_luggage_trolley', x, z, rand(0, 6), { h: 1.8 }, FB3.trolley, { x0: x - 0.6, x1: x + 0.6, z0: z - 0.4, z1: z + 0.4, h: 1.0 }));
  // ---- sky restaurant (glass box at the north end) ----
  const Y = 4.2;
  wallXZ(-16.6, -3, -104.2, -103.8, 0, Y, MAT.glassWall, { nobullet: true }); wallXZ(3, 16.6, -104.2, -103.8, 0, Y, MAT.glassWall, { nobullet: true }); wallXZ(-3, 3, -104.2, -103.8, 3.2, Y, MAT.gold);
  wallXZ(-17, -16.6, -153, -104, 0, Y, MAT.glassWall, { nobullet: true }); wallXZ(16.6, 17, -153, -104, 0, Y, MAT.glassWall, { nobullet: true });
  const roof = pm(new THREE.BoxGeometry(34, 0.3, 50), lm(0xf4f0e8), 0, Y + 0.15, -128.5); worldGroup.add(roof);
  floorPlane(0, -120, 33, 32, MAT.marble, 0.02);
  const sg = pm(new THREE.PlaneGeometry(8, 1.1), new THREE.MeshBasicMaterial({ map: signTex('SKY RESTAURANT', '#1a2a3a', '#ffd889') }), 0, 3.7, -103.6); worldGroup.add(sg);
  for (const x of [-12, -7, 7, 12]) for (const z of [-110, -116, -122]) sp3('s3_dining_table', x, z, rand(0, 6), { w: 2.4, lod: 30 }, FB3.dtable, { x0: x - 0.8, x1: x + 0.8, z0: z - 0.8, z1: z + 0.8, h: 0.8 });
  sp3('s3_sky_bar', -13.5, -129, Math.PI / 2, { w: 5.2 }, FB3.bar, { x0: -14.6, x1: -12.4, z0: -131.7, z1: -126.3, h: 1.15 });
  // kitchen (the Gourmand's lair)
  wallXZ(6, 6.3, -136, -132, 0, Y, MAT.creamWall); wallXZ(6, 6.3, -127, -124, 0, Y, MAT.creamWall); wallXZ(6, 16.6, -124.3, -124, 0, Y, MAT.creamWall);
  addBox(11, 0, -134.5, 9, 1.0, 1.0, MAT.metal); addBox(15.6, 0, -129, 1.0, 1.0, 8, MAT.metal); addBox(10.5, 0, -129.5, 3, 1.0, 1.4, MAT.metal);
  // ---- lift lobby ----
  wallXZ(-17, -3, -136.3, -136, 0, Y, MAT.creamWall); wallXZ(3, 17, -136.3, -136, 0, Y, MAT.creamWall);
  wallXZ(-8.3, -8, -153, -136, 0, Y, MAT.creamWall); wallXZ(8, 8.3, -153, -136, 0, Y, MAT.creamWall);
  wallXZ(-8, -2.5, -148.3, -148, 0, Y, MAT.marble); wallXZ(2.5, 8, -148.3, -148, 0, Y, MAT.marble); wallXZ(-2.5, 2.5, -148.3, -148, 3.2, Y, MAT.marble);
  wallXZ(-2.8, -2.5, -153, -148, 0, Y, MAT.gold); wallXZ(2.5, 2.8, -153, -148, 0, Y, MAT.gold); wallXZ(-2.8, 2.8, -153.3, -153, 0, Y, MAT.gold); // cabin
  floorPlane(0, -142, 16, 12, MAT.marble, 0.02); floorPlane(0, -150.5, 5, 5, MAT.carpet, 0.03);
  s3Wall(-24, 24, -160, -153.3);
  s.liftA = liftDoors(0, -148.15, 1); s.indA = floorSign(0, -148.15, 1);
  [-5.3, 5.3].forEach(x => mallProp('s3_lift_doors', x, 0, -147.9, 0, { h: 3.4, lod: 30 }, FB3.liftdoor));
  mallProp('s3_intercom_panel', 3.5, 0, -147.7, 0, { h: 1.9 }, FB3.intercom);
  interactables.push({ pos: V3(3.5, 0, -146.6), kind: 'lift', hold: 1.5, label: 'Call the lift (it takes a while — HOLD THE LOBBY!)', avail: () => s.phase >= 1 && s.phase < 2, onUse: () => s3CallLift() });
  mallLight(0, 3.6, -118, 0xffe0b0, 16, 26); mallLight(0, 3.6, -143, 0xfff0d8, 10, 16);
  const R = addRoom({ x0: -17, x1: 17, z0: -153.3, z1: -104, y0: 0, y1: 4, parent: null, doors: [{ din: V3(0, 0, -106.5), dout: V3(0, 0, -101) }] }); s.resto = R;
}

function buildCasino() {
  const s = G.s3, C = S3.CX, H = 8;
  floorPlane(C, -45, 60, 90, MAT.carpet);
  const ceil = pm(new THREE.PlaneGeometry(60, 90), lm(0x2a0e16), C, H, -45); ceil.rotation.x = Math.PI / 2; worldGroup.add(ceil);
  for (let z = -10; z >= -80; z -= 14) worldGroup.add(pm(new THREE.BoxGeometry(60, 0.25, 0.4), MAT.gold, C, H - 0.12, z));
  // shell
  wallXZ(C - 30.6, C - 30, -90, -70, 0, H, MAT.casinoWall); wallXZ(C - 30.6, C - 30, -64, 0.3, 0, H, MAT.casinoWall); wallXZ(C + 30, C + 30.6, -90, -66, 0, H, MAT.casinoWall); wallXZ(C + 30, C + 30.6, -60, 0.3, 0, H, MAT.casinoWall);
  wallXZ(C - 30, C - 2.5, 0, 0.3, 0, H, MAT.casinoWall); wallXZ(C + 2.5, C + 30, 0, 0.3, 0, H, MAT.casinoWall); wallXZ(C - 2.5, C + 2.5, 0, 0.3, 3.2, H, MAT.casinoWall);
  wallXZ(C - 30, C - 6, -90.3, -90, 0, H, MAT.casinoWall); wallXZ(C + 6, C + 30, -90.3, -90, 0, H, MAT.casinoWall); wallXZ(C - 6, C + 6, -90.3, -90, 4.2, H, MAT.gold);
  // lift cabin behind the north wall
  wallXZ(C - 2.8, C - 2.5, 0, 5, 0, 4, MAT.gold); wallXZ(C + 2.5, C + 2.8, 0, 5, 0, 4, MAT.gold); wallXZ(C - 2.8, C + 2.8, 5, 5.3, 0, 4, MAT.gold); floorPlane(C, 2.5, 5, 5, MAT.carpet, 0.03);
  worldGroup.add(pm(new THREE.BoxGeometry(5.6, 0.2, 5.4), MAT.gold, C, 4.1, 2.6));
  s.liftB = liftDoors(C, 0.15, -1); s.indB = floorSign(C, 0.15, -1); s.indB.set('B1');
  [C - 5.3, C + 5.3].forEach(x => mallProp('s3_lift_doors', x, 0, -0.1, Math.PI, { h: 3.4, lod: 30 }, FB3.liftdoor));
  // exit gate (locked down)
  s.gate = wallXZ(C - 6, C + 6, -90.2, -89.8, 0, 4.2, new THREE.MeshLambertMaterial({ map: MAT.fence.map.clone(), transparent: true, alphaTest: 0.3, color: 0xd8b040, side: THREE.DoubleSide }), { noclimb: true, nobullet: true });
  s.gate.mesh.material.map.repeat.set(6, 2.1); s.gate.mesh.material.map.needsUpdate = true;
  const ex = pm(new THREE.PlaneGeometry(5, 0.9), new THREE.MeshBasicMaterial({ map: signTex('EXIT · THE SHOPPES', '#0e5a3a') }), C, 4.8, -89.75); worldGroup.add(ex);
  const cs = pm(new THREE.PlaneGeometry(14, 2.2), new THREE.MeshBasicMaterial({ map: signTex('★ GRAND CASINO ★', '#4a1a2a', '#ffd889', 768, 120) }), C, 6.4, -0.2); cs.rotation.y = Math.PI; worldGroup.add(cs);
  // slot rows (each row is one solid block; machines face the aisles)
  for (const sd of [-1, 1]) for (const r of [0, 1]) {
    const x = C + sd * (13 + r * 7);
    colliders.push({ x0: x - 0.75, x1: x + 0.75, z0: -44, z1: -12, y0: 0, h: 1.9 });
    for (let z = -13; z >= -43; z -= 2.6) { mallProp('s3_slot_machine', x - 0.36, 0, z, -Math.PI / 2, { h: 1.9, lod: 26 }, FB3.slot); mallProp('s3_slot_machine', x + 0.36, 0, z, Math.PI / 2, { h: 1.9, lod: 26 }, FB3.slot); }
  }
  // gaming tables in the middle
  [[-5, -24, 'r'], [5, -24, 'r'], [-5, -38, 'c'], [5, -38, 'c'], [-5, -52, 'r'], [5, -52, 'c'], [-14, -58, 'c'], [14, -58, 'r']].forEach(([dx, z, k]) => {
    const x = C + dx; if (k === 'r') sp3('s3_roulette_table', x, z, 0, { w: 2.8, lod: 34 }, FB3.roulette, { x0: x - 1.4, x1: x + 1.4, z0: z - 0.7, z1: z + 0.7, h: 0.95 });
    else sp3('s3_card_table', x, z, Math.PI, { w: 2.6, lod: 34 }, FB3.cards, { x0: x - 1.25, x1: x + 1.25, z0: z - 0.7, z1: z + 0.7, h: 0.95 });
  });
  // cashier cage
  addBox(C, 0, -74, 14, 1.1, 1.2, MAT.gold); addBox(C, 1.1, -74, 14, 2.2, 0.1, new THREE.MeshLambertMaterial({ map: MAT.fence.map, transparent: true, alphaTest: 0.3, color: 0xd8b040, side: THREE.DoubleSide }), false);
  // chandeliers
  [[-10, -20], [10, -20], [0, -45], [-10, -64], [10, -64]].forEach(([dx, z]) => mallProp('s3_chandelier', C + dx, H - 2.8, z, 0, { h: 2.6, lod: 60 }, FB3.chandelier));
  // restaurant (east)
  wallXZ(C + 30, C + 50, -50.3, -50, 0, 4.4, MAT.creamWall); wallXZ(C + 30, C + 50, -80.3, -80, 0, 4.4, MAT.creamWall); wallXZ(C + 50, C + 50.3, -80, -50, 0, 4.4, MAT.creamWall);
  floorPlane(C + 40, -65, 20, 30, MAT.marble, 0.015);
  const rs = pm(new THREE.PlaneGeometry(4.6, 0.85), new THREE.MeshBasicMaterial({ map: signTex('JADE PALACE', '#1f6a4a') }), C + 29.6, 3.6, -63); rs.rotation.y = -Math.PI / 2; worldGroup.add(rs);
  [[36, -56], [42, -56], [36, -70], [42, -70], [36, -63], [44, -63]].forEach(([dx, z]) => sp3('s3_dining_table', C + dx, z, rand(0, 6), { w: 2.4, lod: 30 }, FB3.dtable, { x0: C + dx - 0.8, x1: C + dx + 0.8, z0: z - 0.8, z1: z + 0.8, h: 0.8 }));
  addBox(C + 48.5, 0, -65, 1.2, 1.0, 10, MAT.counter);
  // security office (west)
  wallXZ(C - 48, C - 30, -58.3, -58, 0, 4.4, MAT.creamWall); wallXZ(C - 48, C - 30, -78.3, -78, 0, 4.4, MAT.creamWall); wallXZ(C - 48.3, C - 48, -78, -58, 0, 4.4, MAT.creamWall);
  floorPlane(C - 39, -68, 18, 20, lm(0x5a5f68), 0.015);
  const os = pm(new THREE.PlaneGeometry(4.2, 0.8), new THREE.MeshBasicMaterial({ map: signTex('SECURITY', '#24324a') }), C - 29.6, 3.6, -67); os.rotation.y = Math.PI / 2; worldGroup.add(os);
  for (let i = 0; i < 4; i++) { const mon = pm(new THREE.PlaneGeometry(1.2, 0.8), new THREE.MeshBasicMaterial({ color: [0x3a8aff, 0x30c080, 0x3a8aff, 0xff6060][i] }), C - 47.8, 2.2 + (i > 1 ? 0.9 : 0), -66 - (i % 2) * 1.4); mon.rotation.y = Math.PI / 2; worldGroup.add(mon); }
  addBox(C - 46.5, 0, -66.7, 1.4, 1.0, 4, MAT.dark);
  mallProp('s3_intercom_panel', C - 47.7, 0, -74, Math.PI / 2, { h: 1.9 }, FB3.intercom);
  s.secLamp = pm(new THREE.SphereGeometry(0.1, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3030 }), C - 47.6, 2.4, -74); worldGroup.add(s.secLamp);
  interactables.push({ pos: V3(C - 46.4, 0, -74), kind: 'override', hold: 2.5, label: 'Security override: unlock the casino exit (alarm!)', avail: () => s.phase === 5, onUse: () => s3Override() });
  mallLight(C, 6.5, -25, 0xffd8a0, 18, 40); mallLight(C, 6.5, -62, 0xffc890, 18, 40);
  // nav: hall with lift & exit doors, plus the two side rooms
  const hall = addRoom({ x0: C - 30, x1: C + 30, z0: -90, z1: 0, y0: 0, y1: 8, parent: null, doors: [{ din: V3(C, 0, -87.5), dout: V3(C, 0, -93), isOpen: () => s.exitOpen }] });
  addRoom({ x0: C + 30, x1: C + 50, z0: -80, z1: -50, y0: 0, y1: 4.4, parent: hall, doors: [{ din: V3(C + 32.5, 0, -63), dout: V3(C + 27.5, 0, -63) }] });
  addRoom({ x0: C - 48, x1: C - 30, z0: -78, z1: -58, y0: 0, y1: 4.4, parent: hall, doors: [{ din: V3(C - 32.5, 0, -67), dout: V3(C - 27.5, 0, -67) }] });
}

function buildShops() {
  const s = G.s3, C = S3.CX, H = 9;
  floorPlane(C, -150, 40, 120, MAT.marble);
  wallXZ(C - 20.4, C - 20, -210, -90, 0, H, MAT.creamWall); wallXZ(C + 20, C + 20.4, -210, -90, 0, H, MAT.creamWall);
  wallXZ(C - 20, C - 6, -210.3, -210, 0, H, MAT.creamWall); wallXZ(C + 6, C + 20, -210.3, -210, 0, H, MAT.creamWall); wallXZ(C - 6, C + 6, -210.3, -210, 4.2, H, MAT.creamWall);
  const sky = pm(new THREE.PlaneGeometry(40, 120), new THREE.MeshLambertMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }), C, H, -150); sky.rotation.x = Math.PI / 2; worldGroup.add(sky);
  for (let z = -95; z >= -205; z -= 6) worldGroup.add(pm(new THREE.BoxGeometry(40, 0.3, 0.25), MAT.gold, C, H - 0.1, z));
  // canal: water strip, railings with gaps at the three bridges
  const canal = floorPlane(C, -150, 8, 108, MAT.water, 0.04); s.canal = canal;
  const BR = [-118, -152, -186]; s.bridges = BR;
  const gaps = BR.map(z => [z - 2, z + 2]);
  railXgaps(C - 4, -96, -204, 0, gaps); railXgaps(C + 4, -96, -204, 0, gaps); railZ(-96, C - 4, C + 4, 0); railZ(-204, C - 4, C + 4, 0);
  BR.forEach(z => { railZ(z + 2.1, C - 4.3, C + 4.3, 0.7); railZ(z - 2.1, C - 4.3, C + 4.3, 0.7); mallProp('s3_canal_bridge', C, 0, z, 0, { w: 9.4, lod: 60, onGLB: (hd, inner) => { inner.scale.y *= 0.42; } }, () => grp(pm(new THREE.BoxGeometry(8.6, 0.25, 4), MAT.marble, 0, 0.6, 0)));
    colliders.push({ x0: C - 4.7, x1: C, z0: z - 2, z1: z + 2, y0: 0, h: 0.8, ramp: true, axis: 'x', a0: C - 4.7, a1: C, ya: 0, yb: 0.8 }, { x0: C, x1: C + 4.7, z0: z - 2, z1: z + 2, y0: 0, h: 0.8, ramp: true, axis: 'x', a0: C, a1: C + 4.7, ya: 0.8, yb: 0 }); });
  [[-100], [-135], [-170], [-199]].forEach(([z], i) => mallProp('s3_sampan', C + (i % 2 ? 1 : -1) * 0.6, 0, z, i * 0.2, { w: 4.6, rot: Math.PI / 2, lod: 50 }, FB3.sampan));
  // boutiques along both walls
  const NAMES = ['LUXE', 'ORCHID', 'JADE & CO', 'SILK ROAD', 'TIMEPIECE', 'KOPI BAR', 'PERFUMERIE', 'GELATO', 'LEATHER', 'PEARL', 'SNEAKS', 'TEA HOUSE'];
  const COLS = ['#2a2a32', '#a0306a', '#1f6a4a', '#8a4a1a', '#24324a', '#6b4a32', '#7a3aa0', '#e07a9a', '#5a3a2a', '#3a6a8a', '#c23a2e', '#3a7a3a'];
  let n = 0;
  for (const sd of [-1, 1]) for (let z = -98; z > -206; z -= 18) {
    const x = C + sd * 19.75; const w = pm(new THREE.PlaneGeometry(14, 4), MAT.glass, x, 2.1, z - 9); w.rotation.y = -sd * Math.PI / 2; worldGroup.add(w);
    const sg = pm(new THREE.PlaneGeometry(6, 1.0), new THREE.MeshBasicMaterial({ map: signTex(NAMES[n % 12], COLS[n % 12]) }), x - sd * 0.1, 4.8, z - 9); sg.rotation.y = -sd * Math.PI / 2; worldGroup.add(sg);
    const inside = pm(new THREE.PlaneGeometry(14, 4), new THREE.MeshBasicMaterial({ map: productTex(n % 6) }), x + sd * 0.15, 2.1, z - 9); inside.rotation.y = -sd * Math.PI / 2; worldGroup.add(inside); n++;
  }
  for (const sd of [-1, 1]) for (const z of [-104, -134, -164, -196]) { const x = C + sd * 12; sp3('s3_boutique_kiosk', x, z + (sd > 0 ? 8 : 0), sd < 0 ? Math.PI / 2 : -Math.PI / 2, { w: 2.3, lod: 40 }, FB3.kiosk, { x0: x - 0.6, x1: x + 0.6, z0: z + (sd > 0 ? 8 : 0) - 1.1, z1: z + (sd > 0 ? 8 : 0) + 1.1, h: 1.05 }); }
  for (const sd of [-1, 1]) for (const z of [-112, -146, -180]) sp3('s3_palm_planter', C + sd * 6.5, z, rand(0, 6), { h: 3.6, lod: 50 }, FB3.palm, { x0: C + sd * 6.5 - 0.65, x1: C + sd * 6.5 + 0.65, z0: z - 0.65, z1: z + 0.65, h: 0.8 });
  [[-9, -125], [10, -158], [-13, -190]].forEach(([dx, z]) => sp3('s3_luggage_trolley', C + dx, z, rand(0, 6), { h: 1.8 }, FB3.trolley, { x0: C + dx - 0.6, x1: C + dx + 0.6, z0: z - 0.4, z1: z + 0.4, h: 1.0 }));
  mallLight(C, 7.5, -150, 0xfff0d8, 18, 60);
  // nav: each canal bank is a room; bridges are the doors between them
  addRoom({ x0: C - 20, x1: C - 4, z0: -204, z1: -96, y0: 0, y1: 9, parent: null, doors: [...BR.map(z => ({ din: V3(C - 5.5, 0, z), dout: V3(C + 5.5, 0, z) })), { din: V3(C - 8, 0, -99), dout: V3(C, 0, -93) }, { din: V3(C - 8, 0, -201), dout: V3(C, 0, -207) }] });
}

function buildBusBay() {
  const s = G.s3, C = S3.CX, BZ = S3.BUSZ;
  const night = pm(new THREE.PlaneGeometry(260, 130), MAT.asphalt, C, 0, -275); night.rotation.x = -Math.PI / 2; worldGroup.add(night);
  const sw = pm(new THREE.BoxGeometry(80, 0.16, 12), MAT.sidewalk, C, 0.08, -216); worldGroup.add(sw);
  for (let x = C - 38; x <= C + 38; x += 6) { const l = pm(new THREE.PlaneGeometry(3, 0.15), MAT.line, x, 0.015, -238); l.rotation.x = -Math.PI / 2; worldGroup.add(l); }
  const bay = pm(new THREE.PlaneGeometry(600, 300), new THREE.MeshLambertMaterial({ color: 0x14284a, emissive: 0x06101e }), C, -0.6, -440); bay.rotation.x = -Math.PI / 2; worldGroup.add(bay);
  // building facade above the shops exit + the three towers looming over the driveway
  worldGroup.add(pm(new THREE.BoxGeometry(80, 40, 2), MAT.bld[1], C, 29, -209.5));
  for (let i = 0; i < 3; i++) worldGroup.add(pm(new THREE.BoxGeometry(22, 190, 20), MAT.bld[1 + i], C - 50 + i * 50, 145, -150));
  worldGroup.add(pm(new THREE.BoxGeometry(170, 6, 34), lm(0xe8e2d6), C, 243, -150));
  for (let i = 0; i < 16; i++) { const h = rand(30, 90), x = C + rand(-160, 160), z = rand(-420, -340); worldGroup.add(pm(new THREE.BoxGeometry(rand(14, 28), h, rand(14, 28)), MAT.bld[(Math.random() * MAT.bld.length) | 0], x, h / 2 - 0.6, z)); }
  // bounds
  s3Wall(C - 44, C - 40, -300, -210); s3Wall(C + 40, C + 44, -300, -210); s3Wall(C - 44, C + 44, -290, -286);
  addBox(C, 0, -284, 80, 1.0, 0.6, MAT.concrete);
  // dressing
  sp3('s3_bus_stop', C + 14, -224, Math.PI, { w: 4.8 }, () => { const g = FB3.busstop(); g.rotation.y = Math.PI; return grp(g); }, { x0: C + 11.8, x1: C + 16.2, z0: -223.4, z1: -222.9, h: 2.6 });
  for (const x of [-34, -22, 22, 34]) sp3('s3_palm_planter', C + x, -218, rand(0, 6), { h: 3.8, lod: 60 }, FB3.palm, { x0: C + x - 0.65, x1: C + x + 0.65, z0: -218.65, z1: -217.35, h: 0.8 });
  car(C - 26, -268, 0.2); car(C + 24, -272, -0.15); car(C - 8, -276, Math.PI / 2 + 0.2); car(C + 30, -232, Math.PI / 2);
  mallProp('m_barricade', C - 16, 0, -230, 0, { w: 2.3 }, FB.barricade); colliders.push({ x0: C - 17.1, x1: C - 14.9, z0: -230.6, z1: -229.4, y0: 0, h: 1.0 });
  mallProp('m_barricade', C + 6, 0, -228, 0.2, { w: 2.3 }, FB.barricade); colliders.push({ x0: C + 4.9, x1: C + 7.1, z0: -228.6, z1: -227.4, y0: 0, h: 1.0 });
  lamp(C - 30, -240, true); lamp(C + 30, -240, true);
  // emergency intercom + the shuttle bus (parked off-screen until called)
  mallProp('s3_intercom_panel', C - 12, 0, -212, Math.PI, { h: 1.9 }, FB3.intercom);
  s.callLamp = pm(new THREE.SphereGeometry(0.1, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3030 }), C - 12, 2.1, -211.8); worldGroup.add(s.callLamp);
  interactables.push({ pos: V3(C - 12, 0, -213.4), kind: 'radio', hold: 2, label: 'Emergency intercom: call for help (starts the FINALE!)', avail: () => s.phase === 8, onUse: () => s3CallBus() });
  s.bus = { g: mallProp('s3_shuttle_bus', C - 90, -50, BZ, 0, { w: 11, rot: Math.PI / 2, lod: false }, FB3.bus), t: -1, col: { x0: C - 5.6, x1: C + 5.6, z0: BZ - 1.5, z1: BZ + 1.5, y0: 0, h: 3.2, disabled: true } };
  colliders.push(s.bus.col);
  s.bus.driver = { root: mallProp('bus_driver', C + 2.6, 0, BZ + 2.4, 0, { h: 1.5, lod: false }, () => makeBillboard('bus_driver', 1.5).root) }; s.bus.driver.root.visible = false;
  mallLight(C, 6, -225, 0xffd8a8, 14, 40);
}

function buildStage3() {
  buildMaterials(); s3Mats(); NAV.FH = 1000;
  G.s3 = { phase: 0, t: 0, eta: 0, finT: 0, exitOpen: false, introT: 0, ride: 0, spawns: [[], [], [], []] };
  buildSkyPark(); buildCasino(); buildShops(); buildBusBay();
  const SP = G.s3.spawns, C = S3.CX;
  SP[0].push(V3(-12, 0, 8), V3(12, 0, 9), V3(14, 0, -28), V3(14, 0, -70), V3(-1, 0, -98), V3(13, 0, -100), V3(-13, 0, -100), V3(12, 0, -131), V3(-12, 0, -133), V3(14, 0, -46), V3(-6, 0, -10));
  SP[1].push(V3(C - 27, 0, -4), V3(C + 27, 0, -4), V3(C - 27, 0, -86), V3(C + 27, 0, -86), V3(C + 45, 0, -76), V3(C + 45, 0, -54), V3(C - 27, 0, -45), V3(C + 27, 0, -45), V3(C, 0, -84));
  for (let z = -98; z >= -204; z -= 14) SP[2].push(V3(C - 18, 0, z), V3(C + 18, 0, z));
  for (let z = -226; z >= -282; z -= 12) SP[3].push(V3(C - 38, 0, z), V3(C + 38, 0, z)); SP[3].push(V3(C - 20, 0, -282), V3(C + 20, 0, -282), V3(C, 0, -282));
  ['gourmand', 'pitboss', 'tourist', 'chef', 'dealer', 'bellhop', 'lifeguard', 'waiter', ...S3IDS].forEach(id => tryGLB(id));
}

// ---------- events ----------
function s3CallLift() {
  const s = G.s3; s.phase = 2; s.eta = 55; s.waveT = 3; G.tension = 1; sfx('button', 0.7); sfx('ding', 0.6, 0.7);
  sfx('horde', 1); callout('“Lift called from B1… it will take a while.” — HOLD THE LOBBY!', '#ffd34d'); beat('s3_lift');
}
function s3LiftArrives() { const s = G.s3; s.phase = 3; s.liftA.open = true; sfx('ding', 1); sfx('liftdoor', 0.9); callout('The lift is here! EVERYONE IN!', '#8dff9e'); }
function s3StartRide() {
  const s = G.s3; s.phase = 4; s.ride = 0; s.liftA.open = false; G.noMobs = true; G.mobQueue = 0; G.relax = 14; G.specT = Math.max(G.specT, 20); sfx('liftdoor', 0.9);
  callout('Doors closing… going down!', '#8dff9e'); beat('s3_ride');
}
function s3Teleport() { // SkyPark cabin → casino cabin (rotated 180°)
  const s = G.s3, C = S3.CX;
  for (const sv of survivors) { const nx = C - sv.pos.x, nz = -(sv.pos.z + 148); sv.pos.set(nx, 0, clamp(nz, 0.8, 4.2)); sv.vel.set(0, 0, 0); sv.vy = 0; sv.escPath = null; sv.door = null; if (!sv.remote) sv.yaw += Math.PI; }
  netEv({ e: 'st', k: 'turn' });
  zombies.forEach(z => { if (z.pos.x < 700 && !z.dead) { z.dead = true; z.deathT = 2; } });
  s.phase = 5; G.noMobs = false; G.checkpoint = 1; G.relax = 12; s.liftB.open = true; sfx('ding', 1); sfx('liftdoor', 0.9);
  callout('B1 — GRAND CASINO. The floor is in LOCKDOWN — find the security office!', '#ffd34d'); beat('s3_casino'); beat('s3_lockdown');
}
function s3Override() {
  const s = G.s3; s.phase = 6; s.eta = 45; s.waveT = 2; G.tension = 1; s.secLamp.material.color.set(0xffc030);
  sfx('button', 0.8); sfx('alarm', 0.7); sfx('horde', 1); callout('Override accepted — exit unlocking in 45s. The alarm woke the whole floor!', '#ffd34d');
  const b = spawnZombie('pitboss', S3.CX, -82); G.boss = b; b.state = 'chase'; setTimeout(() => { if (G.running && G.stage === 3) { sfx('roar_long', 1, 0.85); shake(0.6);  } }, 600);
}
function s3OpenExit() { const s = G.s3; s.phase = 7; s.exitOpen = true; s.secLamp.material.color.set(0x30ff60); sfx('door_open', 1); sfx('shutter', 0.8); callout('The casino exit is open! Through the Shoppes to the bus bay!', '#8dff9e'); setTimeout(() => G.running && beat('s3_shops'), 9000); }
function s3CallBus() {
  const s = G.s3; s.phase = 9; s.finT = 120; s.waveT = 5; G.finale = true; G.checkpoint = 2; s.callLamp.material.color.set(0x30ff60);
  sfx('radio', 1); sfx('button', 0.6); setTimeout(() => G.running && sfx('alarm', 0.4), 2400); sfx('horde', 1); G.tension = 1; shake(0.3);
  callout('Shuttle bus ETA 2 minutes — hold the bus bay!', '#8dff9e'); beat('s3_call');
}
function s3BusArrives() { const s = G.s3; s.phase = 10; s.bus.t = 0; sfx('bushorn', 1); callout('BEEP BEEP! The shuttle bus is pulling in!', '#8dff9e'); beat('s3_busarrive'); G.mobQueue += Math.round(25 * DIFFICULTY[G.diff].horde); }

// ---------- per-frame visuals (host AND clients) ----------
const S3FOG = [[0x6a4a78, 60, 520], [0x2a1420, 16, 80], [0x3b3148, 20, 110], [0x1a1830, 18, 160]];
const _fc = new THREE.Color();
function s3Visual(dt) {
  const s = G.s3; if (!s) return; s.introT += dt;
  // fog / sky per area, smoothly
  const a = s3Area(player.pos), F = S3FOG[a]; if (!isClient() && !s.bPool && STAGE3.wade(player.pos)) { s.bPool = 1; beat('s3_pool'); }
  _fc.set(F[0]); scene.fog.color.lerp(_fc, Math.min(1, dt * 2)); scene.background.copy(scene.fog.color);
  scene.fog.near += (F[1] - scene.fog.near) * Math.min(1, dt * 2); scene.fog.far += (F[2] - scene.fog.far) * Math.min(1, dt * 2);
  if (a === 1 && !s.amb) s.amb = sfxLoop('casino', 0.32); else if (a !== 1 && s.amb) { s.amb.stop(); s.amb = null; }
  // water ripple
  MAT.water.map.offset.y = (MAT.water.map.offset.y + dt * 0.03) % 1; MAT.water.map.offset.x = Math.sin(G.time * 0.6) * 0.02;
  // intro: the chopper drops you and peels away into the sunset
  const h = s.chopper; if (h && h.g && s.introT < 16) { const k = Math.max(0, s.introT - 2.5) / 12; h.g.position.set(6 + k * k * 120, k * 60, 4 + k * k * 220); h.g.rotation.z = k * 0.25;
    h.g.traverse(o => { if (o.userData.rotor) { o.userData.rotor.rotation.y += dt * 30; if (o.userData.tail) o.userData.tail.rotation.x += dt * 40; } });
    if (!s.rotorLoop && s.introT < 1) s.rotorLoop = sfxLoop('chopper', 0.6); if (s.rotorLoop) s.rotorLoop.set(clamp(0.6 - k * 0.7, 0, 0.6)); }
  else if (h && h.g && h.g.parent) { worldGroup.remove(h.g); if (s.rotorLoop) { s.rotorLoop.stop(); s.rotorLoop = null; } }
  // lift doors slide
  for (const L of [s.liftA, s.liftB]) { if (!L) continue; L.k += ((L.open ? 1 : 0) - L.k) * Math.min(1, dt * 3); L.L.position.x = L.cx - 1.25 - L.k * 2.3; L.R.position.x = L.cx + 1.25 + L.k * 2.3; L.col.disabled = L.k > 0.7; }
  if (s.indA) s.indA.set(s.phase < 2 ? '57' : s.phase === 2 ? String(Math.max(1, Math.round(57 - (1 - s.eta / 55) * 56))) : s.phase === 3 ? '57' : s.phase === 4 ? '▼' : 'B1');
  if (s.phase === 4) { const f = Math.max(1, Math.round(57 - s.ride / 9 * 57)); $('objective').textContent = `▼ Going down… floor ${f}`; if (player.pos.x < 700) shake(0.04); }
  // exit gate
  if (s.gate) { s.gate.disabled = s.exitOpen; s.gate.mesh.position.y += ((s.exitOpen ? 6.2 : 2.1) - s.gate.mesh.position.y) * Math.min(1, dt * 1.5); }
  // shuttle bus drive-in
  const b = s.bus; if (b && b.t >= 0) { b.t += dt; const k = Math.min(1, b.t / 8), e = 1 - Math.pow(1 - k, 3); b.g.position.x = S3.CX - 90 + 90 * e; b.g.position.y = 0;
    if (k >= 1 && !b.parked) { b.parked = true; b.col.disabled = false; sfx0('busbrake', 0.9); b.driver.root.visible = true; b.driver.root.position.set(S3.CX + 2.6, 0, S3.BUSZ + 2.4); }
    if (b.parked) b.driver.root.rotation.y = Math.atan2(camera.position.x - b.driver.root.position.x, camera.position.z - b.driver.root.position.z); }
}

// ---------- spawning helpers ----------
function s3Point(minD, maxD) {
  const c = teamCentroid(); const a = s3Area(c); const pool = G.s3.spawns[a];
  const cand = pool.filter(p => { const d = Math.sqrt(dist2(p, c)); return d > minD * 0.6 && d < maxD * 1.8 && survivors.every(s => s.dead || dist2(s.pos, p) > 100); });
  const hidden = cand.filter(p => !survivors.some(s => s.human && !s.dead && los(s.pos, p, 1.5, 1) && dist2(s.pos, p) < 1600));
  const list = hidden.length ? hidden : cand.length ? cand : pool; return list[(Math.random() * list.length) | 0].clone();
}
const S3TYPES = [['tourist', 'tourist', 'lifeguard', 'waiter', 'walker_m', 'walker_f', 'chef'], ['dealer', 'dealer', 'waiter', 'bellhop', 'chef', 'walker_m', 'walker_f', 'riot'], ['tourist', 'shopper', 'bellhop', 'walker_f', 'walker_m', 'riot', 'clown'], ['tourist', 'bellhop', 'walker_m', 'walker_f', 'riot', 'dealer', 'chef']];

const STAGE3 = {
  id: 3, name: 'Marina Bay', winText: 'ALL ABOARD! THE SHUTTLE BUS PULLS AWAY — NEXT STOP: ???', startYaw: 0,
  build() { buildStage3(); },
  floorName: p => ['57 · SKYPARK', 'B1 · CASINO', 'L1 · THE SHOPPES', 'BUS BAY'][s3Area(typeof p === 'number' ? player.pos : p)],
  wade: p => inRect(p, S3.POOL),
  loot() {
    const L = DIFFICULTY[G.diff].loot, C = S3.CX; const pick = (arr, n) => arr.slice().sort(() => Math.random() - 0.5).slice(0, n);
    // helipad drop crate
    [['smg', 2, -2], ['pump_shotgun', 4, -2], ['smg_silenced', 8, -2], ['chrome_shotgun', 10, -2]].forEach(([id, x, z]) => addPickup('weapon', id, x, z, { infinite: true }));
    addProp('p_weapon_table', 6, -2.6, 0); pick([[3, -6], [5, -6], [7, -6], [9, -6]], [4, 4, 3, 2][L]).forEach(([x, z]) => addPickup('item', 'medkit', x, z)); addPickup('item', 'ammo', 6, -6.8, { infinite: true });
    // SkyPark
    addPickup('item', 'pills', 12, -57.6); addPickup('item', 'molotov', 12, -59); if (L <= 2) addPickup('item', 'pipebomb', 6.8, -44); if (L <= 1) addPickup('weapon', 'katana', -2, -55);
    addPickup('weapon', 'ak47', -13.5, -128.5); addPickup('weapon', 'auto_shotgun', -13.5, -130); if (L <= 2) addPickup('weapon', 'scar', -13.5, -127); addPickup('item', 'ammo', -13.5, -131.2, { infinite: L <= 2 });
    pick([[-12, -116], [12, -116], [-7, -122], [7, -110]], [3, 2, 2, 1][L]).forEach(([x, z]) => addPickup('item', 'pills', x, z)); if (L <= 2) addPickup('item', 'medkit', 7, -122); addPickup('weapon', 'machete', 10.5, -129.5);
    addPickup('item', 'molotov', -6, -142); addPickup('item', 'pipebomb', 6, -142); if (L <= 1) addPickup('item', 'adrenaline', -6, -144);
    [[-14, -140], [14, -140]].forEach(([x, z]) => addBarrel('propane', x, z)); [[-10, -100], [10, -100]].forEach(([x, z]) => addBarrel('gas', x, z));
    // Casino
    pick([[C + 48.5, -61], [C + 48.5, -63], [C + 48.5, -67], [C + 48.5, -69]], [4, 3, 2, 2][L]).forEach(([x, z]) => addPickup('item', 'medkit', x, z)); addPickup('item', 'pills', C + 36, -63); if (L <= 2) addPickup('item', 'defib', C + 42, -70);
    [['m16', -66], ['hunting_rifle', -67.4], ['combat_shotgun', -68.8]].forEach(([id, z]) => addPickup('weapon', id, C - 46.5, z)); if (L <= 1) addPickup('weapon', 'launcher', C - 40, -60); if (L <= 2) addPickup('weapon', 'sniper_semi', C - 40, -76);
    addPickup('item', 'ammo', C - 34, -60, { infinite: L <= 2 }); if (L <= 2) addPickup('item', 'ammo_fire', C - 36, -76); addPickup('item', 'molotov', C, -73.2); addPickup('item', 'frag', C - 3, -73.2); if (L <= 1) addPickup('item', 'lurejar', C + 3, -73.2);
    [[C - 26, -8], [C + 26, -8], [C - 26, -84], [C + 26, -84]].forEach(([x, z], i) => addBarrel(i % 2 ? 'gas' : 'propane', x, z));
    // Shoppes
    addPickup('item', 'pills', C - 12, -104); addPickup('item', 'medkit', C + 12, -126); if (L <= 2) addPickup('weapon', 'chainsaw', C - 12, -164); addPickup('item', 'pipebomb', C + 12, -188); if (L <= 1) addPickup('item', 'ammo_boom', C - 12, -196);
    addPickup('item', 'ammo', C + 12, -156);
    // Bus bay finale supplies
    addPickup('item', 'ammo', C - 6, -216, { infinite: true }); addPickup('weapon', 'm60', C - 3, -216); if (L <= 1) addPickup('weapon', 'launcher', C, -216); if (L <= 2) addPickup('weapon', 'ak47', C + 3, -216);
    pick([[C - 20, -215], [C - 18, -215], [C + 18, -215], [C + 20, -215]], [4, 4, 3, 2][L]).forEach(([x, z]) => addPickup('item', 'medkit', x, z)); pick([[C - 24, -219], [C + 24, -219], [C - 10, -219]], [3, 2, 2, 1][L]).forEach(([x, z]) => addPickup('item', 'pills', x, z));
    addPickup('item', 'molotov', C - 8, -222); addPickup('item', 'molotov', C + 8, -222); if (L <= 2) addPickup('item', 'pipebomb', C + 14, -222);
    [[C - 20, -240], [C + 20, -240], [C - 4, -262], [C + 12, -266]].forEach(([x, z], i) => addBarrel(i % 2 ? 'propane' : 'gas', x, z));
  },
  wanderers() {
    const wd = DIFFICULTY[G.diff].horde, C = S3.CX; const T = S3TYPES;
    const sp = (a, n, fx) => { for (let i = 0; i < Math.round(n * wd); i++) { const [x, z] = fx(); spawnZombie(T[a][(Math.random() * T[a].length) | 0], x, z, { state: 'idle' }); } };
    sp(0, 10, () => [rand(-14, 14), rand(-30, -98)]); sp(0, 5, () => [rand(-12, -5), rand(-20, -90)]);
    for (let i = 0; i < Math.round(3 * wd); i++) spawnZombie(i % 2 ? 'waiter' : 'chef', rand(-12, 4), rand(-108, -134), { state: 'idle' });
    const w = spawnZombie('wailer', -10, -60, { state: 'idle' }); w.vis.mesh.scale.y = 0.75; // crying on a lounger by the pool
    sp(1, 16, () => [C + rand(-26, 26), rand(-10, -80)]); sp(1, 3, () => [C + rand(32, 48), rand(-52, -78)]);
    sp(2, 14, () => [C + (Math.random() < 0.5 ? rand(-18, -6) : rand(6, 18)), rand(-96, -204)]);
    sp(3, 8, () => [C + rand(-36, 36), rand(-240, -280)]);
  },
  spawnPoint: (a, b) => s3Point(a, b),
  scatter: p => ({ x: p.x + rand(-1.8, 1.8), y: 0, z: p.z + rand(-1.8, 1.8) }),
  commonType() { const a = s3Area(teamCentroid()); const T = S3TYPES[a]; return T[(Math.random() * T.length) | 0]; },
  started: () => !!G.s3 && (G.s3.phase > 0 || G.humans.some(h => h.pos.z < -14)),
  progress() { const s = G.s3; const a = s3Area(player.pos); return a === 0 ? clamp(-player.pos.z / 150, 0, 1) * 0.3 : a === 1 ? 0.35 + (s.phase >= 6 ? 0.1 : 0) : a === 2 ? 0.5 + clamp((-player.pos.z - 90) / 120, 0, 1) * 0.2 : s.phase < 9 ? 0.72 : 0.75 + 0.22 * (1 - s.finT / 120); },
  director(dt, D) {
    const s = G.s3, C = S3.CX; s3Visual(dt);
    if (s.phase === 0) {
      G.obj = V3(0, 0, -104); $('objective').textContent = 'Cross the SkyPark to the Sky Restaurant at the north end';
      if (G.humans.some(h => h.pos.z < -106 && h.pos.x < 700)) { s.phase = 1; const g = spawnZombie('gourmand', 11, -130); g.state = 'chase'; G.boss = g; sfx('roar_long', 1, 0.8); shake(0.6); G.tension = 1; setTimeout(() => G.running && beat('s3_resto'), 5000); }
    }
    if (s.phase === 1) { G.obj = V3(3.5, 0, -146.6); $('objective').textContent = 'Call the lift in the lobby behind the restaurant'; }
    if (s.phase === 2) {
      s.eta -= dt; s.waveT -= dt; G.obj = V3(0, 0, -142);
      if (s.waveT <= 0) { s.waveT = 7 / D.horde; spawnMob(Math.round(8 * D.horde)); if (Math.random() < 0.35) spawnSpecial(); }
      $('objective').textContent = `HOLD THE LOBBY! Lift arriving in ${Math.max(0, Math.ceil(s.eta))}s`;
      if (s.eta <= 0) s3LiftArrives();
    }
    if (s.phase === 3) {
      G.obj = V3(0, 0, -150.5); $('objective').textContent = 'GET IN THE LIFT!';
      const inCab = o => inRect(o.pos, S3.LA, -0.2) && o.pos.x < 700;
      const humansIn = G.humans.filter(h => !h.incap).every(inCab) && G.humans.some(h => !h.incap);
      if (humansIn) { s.boardT = (s.boardT || 0) + dt; if (s.boardT > 1.2) { survivors.forEach(o => { if (!o.dead && !inCab(o)) { o.pos.set(rand(-1.6, 1.6), 0, rand(-152.4, -149)); o.vel.set(0, 0, 0); o.escPath = null; } }); s3StartRide(); } } else s.boardT = 0;
      if (G.humans.some(inCab)) $('objective').textContent = 'Waiting for everyone to get in the lift…';
    }
    if (s.phase === 4) { s.ride += dt; zombies.forEach(z => { if (!z.dead && inRect(z.pos, S3.LA, 0.4)) { z.pos.z = Math.max(z.pos.z, -147.2); } }); if (s.ride >= 9) s3Teleport(); }
    if (s.phase === 5) { G.obj = V3(C - 46.4, 0, -74); $('objective').textContent = 'The casino is in LOCKDOWN — find the security office (west side)'; }
    if (s.phase === 6) {
      s.eta -= dt; s.waveT -= dt; G.obj = V3(C, 0, -86);
      if (s.waveT <= 0) { s.waveT = 6 / D.horde; spawnMob(Math.round(9 * D.horde)); if (Math.random() < 0.4) spawnSpecial(); }
      $('objective').textContent = `Survive! Casino exit unlocks in ${Math.max(0, Math.ceil(s.eta))}s`;
      if (s.eta <= 0) s3OpenExit();
    }
    if (s.phase === 7) { const a = s3Area(teamCentroid()); G.obj = a <= 1 ? V3(C, 0, -93) : V3(C, 0, -212); $('objective').textContent = a <= 1 ? 'Head through the exit into the Shoppes' : 'Cross the canal arcade to the bus bay'; if (G.humans.some(h => h.pos.z < -213 && h.pos.x > 700)) { s.phase = 8; G.checkpoint = 2; G.relax = 15; callout('The bus bay! Find a way to call for help.', '#ffd34d'); beat('s3_busbay'); } }
    if (s.phase === 8) { G.obj = V3(C - 12, 0, -213.4); $('objective').textContent = 'Use the emergency intercom to call for help'; }
    if (s.phase === 9) {
      s.finT -= dt; s.waveT -= dt; G.obj = V3(C, 0, -222);
      if (s.waveT <= 0) { s.waveT = 15 / D.horde; G.mobQueue += Math.round(16 * D.horde); sfx('horde', 0.6); if (Math.random() < 0.7) spawnSpecial(); if (D.specPairs) spawnSpecial(); }
      if (!s.jug && s.finT < 90) { s.jug = true; const j = spawnZombie('juggernaut', C + 36, -270); G.boss = j; sfx('roar_long', 1); callout('JUGGERNAUT coming up the driveway!', '#ff3b3b'); shake(0.5); }
      if (!s.abom && s.finT < 45) { s.abom = true; const b = spawnZombie('abomination', C - 36, -276); G.boss = b; sfx('roar_long', 1, 0.7); shake(1); callout('THE ABOMINATION crawls out of the bay!', '#ff3b3b'); }
      const t = Math.max(0, Math.ceil(s.finT)); $('objective').textContent = `FINALE — hold the bus bay! Shuttle bus ETA ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      if (s.finT <= 0) s3BusArrives();
    }
    if (s.phase === 10) { G.obj = V3(C + 2.6, 0, S3.BUSZ + 3); $('objective').textContent = s.bus.parked ? 'BOARD THE SHUTTLE BUS!' : 'The bus is pulling in — get ready!'; if (Math.random() < dt * 0.25) sfx('bushorn', 0.5); }
  },
  winCheck() {
    const s = G.s3; if (s.phase !== 10 || !s.bus.parked || G.won) return;
    const zone = { x0: S3.CX + 0.5, x1: S3.CX + 5, z0: S3.BUSZ + 1.4, z1: S3.BUSZ + 5 };
    const ok = o => inRect(o.pos, zone); const hs = G.humans.filter(h => !h.incap);
    if (hs.length && hs.every(ok)) { s.board = (s.board || 0) + 1 / 60; if (s.board > 0.6) victory(); }
    else { s.board = 0; if (G.humans.some(ok)) { survivors.forEach(o => { if (!o.dead && !o.human && !o.incap && !ok(o) && dist2(o.pos, player.pos) > 25) { o.pos.set(S3.CX + rand(1.5, 4), 0, S3.BUSZ + rand(2.2, 4)); o.vel.set(0, 0, 0); o.escPath = null; } }); $('objective').textContent = 'Waiting for teammates to board… (revive anyone down)'; } }
  },
  onFinalBossDead() { toast('The Abomination is down!'); G.tension = 0.4; },
  begin(cp) {
    const s = G.s3, C = S3.CX;
    const spots = cp === 2 ? [[C - 1.5, -214], [C + 1.5, -214], [C - 1.5, -216], [C + 1.5, -216]] : cp === 1 ? [[C - 1.2, 1.5], [C + 1.2, 1.5], [C - 1.2, 3.5], [C + 1.2, 3.5]] : [[3, -8], [5, -8], [7, -8], [9, -8]];
    SURVIVORS.forEach((d, i) => { const sv = newSurvivor(d, i === G.charIdx, spots[i][0], spots[i][1]); if (i === G.charIdx) player = sv; });
    if (cp) {
      survivors.forEach((sv, i) => { giveWeapon(sv, ['ak47', 'auto_shotgun', 'm16', 'scar'][i]); sv.slot = 'primary'; sv.inv.medkit = 'medkit'; sv.inv.pills = 'pills'; });
      zombies.forEach(z => { if (z.pos.x < 700) { z.dead = true; z.deathT = 2; } });
      s.introT = 99; G.checkpoint = cp;
      if (cp === 1) { s.phase = 5; s.liftB.open = true; } else { s.phase = 8; s.exitOpen = true; zombies.forEach(z => { if (z.pos.z > -205) { z.dead = true; z.deathT = 2; } }); }
    } else { $('objective').textContent = 'The chopper is leaving — gear up from the drop crate!'; callout('“This is as far as I go! Get to the ground — good luck!”', '#8dff9e'); }
  },
  net: {
    pack() { const s = G.s3; return [s.phase, Math.round(s.eta), s.liftA.open ? 1 : 0, s.liftB.open ? 1 : 0, s.exitOpen ? 1 : 0, s.bus.t >= 0 ? r2(s.bus.t) : -1, Math.round(s.finT), r2(s.ride)]; },
    apply(a) { const s = G.s3; if (!s || !a) return; const prev = s.phase; [s.phase, s.eta, , , , , s.finT, s.ride] = a; s.liftA.open = !!a[2]; s.liftB.open = !!a[3]; s.exitOpen = !!a[4];
      if (a[5] >= 0 && s.bus.t < 0) s.bus.t = a[5]; if (s.phase >= 6 && prev < 6) s.secLamp.material.color.set(0xffc030); if (s.phase >= 7) s.secLamp.material.color.set(0x30ff60); if (s.phase >= 9) s.callLamp.material.color.set(0x30ff60); if (s.phase >= 4) s.introT = 99; },
    event(e) { if (e.k === 'turn') player.yaw += Math.PI; },
  },
};

// ============================================================
//  CINEMATICS & STORY — letterboxed camera shots, title cards, voiced subtitles (L4D2-style)
//  mode 'live'  : world keeps running, player input locked (intros, co-op safe)
//  mode 'slow'  : world in slow motion (boss reveals, single player)
//  mode 'still' : world frozen except visuals (outros after victory, prologue)
// ============================================================
const CINE = { on: false, scale: 1 };
function lineLen(l) { return voLen(l.id) || 0.9 + l.text.length * 0.058; }
function subHTML(l) { const c = CAST[l.who]; return (c && c.name ? `<b style="color:${c.color}">${c.name}:</b>` : '') + `<span${l.who === 'narrator' ? ' style="font-style:italic"' : ''}>${l.text.replace(/\[.*?\]/g, '—')}</span>`; }
function camClear(target, p) { // pull the camera toward its target until nothing blocks the view
  for (let k = 1; k > 0.15; k -= 0.1) { const q = target.clone().lerp(p, k); if (los(target, q, 0, 0)) return q; } return target.clone().lerp(p, 0.15);
}
function playCine(c) {
  if (CINE.on) endCine(true);
  Object.assign(CINE, { on: true, t: 0, c, li: 0, sub: null, cardOn: false, scale: c.mode === 'slow' ? 0.22 : 1 });
  let t = c.lineStart ?? 0.8; c.lines = (c.lines || []).map(l => { const o = { ...l, at: t, len: lineLen(l) }; t += o.len + 0.3; return o; });
  c.total = Math.max(c.minDur || 0, t + (c.tail ?? 0.6), (c.shots || []).reduce((a, s) => a + s.d, 0));
  const shotSum = (c.shots || []).reduce((a, s) => a + s.d, 0) || 1; let acc = 0; (c.shots || []).forEach(s => { s.t0 = acc; s.dd = s.d / shotSum * c.total; acc += s.dd; });
  const el = $('cine'); el.style.display = 'block'; el.classList.toggle('skip', c.skippable !== false); requestAnimationFrame(() => el.classList.add('on'));
  $('cineFade').style.opacity = c.black ? 1 : 0; $('hud').style.opacity = 0; $('beatSub').classList.remove('show');
  if (c.card) { const k = $('cineCard'); k.className = c.card.boss ? 'boss' : ''; k.querySelector('.k').textContent = c.card.k || ''; k.querySelector('.n').textContent = c.card.n || ''; k.querySelector('.s').textContent = c.card.s || ''; }
  camera.fov = c.fov || 55; camera.updateProjectionMatrix(); document.exitPointerLock?.();
}
function endCine(skipped) {
  if (!CINE.on) return; const c = CINE.c; CINE.on = false; CINE.scale = 1; stopVoice();
  const el = $('cine'); el.classList.remove('on'); $('cineCard').classList.remove('show'); $('cineSub').classList.remove('show'); $('cineFade').style.opacity = 0; $('hud').style.opacity = '';
  setTimeout(() => { if (!CINE.on) el.style.display = 'none'; }, 750);
  camera.fov = 72; camera.updateProjectionMatrix();
  if (c.onEnd) c.onEnd(skipped);
  if (G && G.running && !G.won && !G.over && !isTouch && !G.paused) renderer.domElement.requestPointerLock?.();
}
function cineUpdate(dt) {
  const c = CINE.c; CINE.t += dt; const t = CINE.t;
  // camera
  const sh = c.shots && (c.shots.find(s => t < s.t0 + s.dd) || c.shots[c.shots.length - 1]);
  if (sh) {
    const k = ease(clamp((t - sh.t0) / sh.dd, 0, 1)); const from = typeof sh.from === 'function' ? sh.from() : sh.from, to = typeof sh.to === 'function' ? sh.to() : sh.to;
    camera.position.lerpVectors(from, to, k); const la = typeof sh.lookA === 'function' ? sh.lookA() : sh.lookA, lb = typeof sh.lookB === 'function' ? sh.lookB() : (sh.lookB || la);
    camera.lookAt(_cl.lerpVectors(la, lb, k)); if (sh.fov && Math.abs(camera.fov - sh.fov) > 0.2) { camera.fov += (sh.fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
  }
  // title card
  if (c.card) { const on = t >= (c.card.at || 0) && t < (c.card.at || 0) + (c.card.dur ?? 3.5); if (on !== CINE.cardOn) { CINE.cardOn = on; $('cineCard').classList.toggle('show', on); } }
  if (c.fadeOutAt != null) $('cineFade').style.opacity = t > c.fadeOutAt ? 1 : (c.black ? 1 : 0);
  // voiced subtitles
  const l = c.lines[CINE.li];
  if (l && t >= l.at) { voice(l.id); $('cineSub').innerHTML = subHTML(l); $('cineSub').classList.add('show'); CINE.sub = l; CINE.li++; }
  if (CINE.sub && t > CINE.sub.at + CINE.sub.len + 0.15) { $('cineSub').classList.remove('show'); CINE.sub = null; }
  if (c.onTick) c.onTick(dt, t);
  if (t >= c.total) endCine(false);
}
const _cl = new THREE.Vector3();
$('cineSkip').addEventListener('click', e => { e.stopPropagation(); if (CINE.on && CINE.c.skippable !== false) endCine(true); });
addEventListener('keydown', e => { if (CINE.on && CINE.c.skippable !== false && (e.code === 'Space' || e.code === 'Escape' || e.code === 'Enter')) { e.preventDefault(); e.stopPropagation(); endCine(true); } }, true);

// ---- in-game story beats: voiced subtitles, no camera takeover ----
const BEATS = { q: [], cur: null, t: 0, seen: new Set() };
function beat(key, fromNet) {
  const lines = STORY.beats[key]; if (!lines || BEATS.seen.has(key)) return; BEATS.seen.add(key);
  if (!fromNet && isHost()) netEv({ e: 'beat', k: key });
  BEATS.q.push(...lines);
}
function updateBeats(dt) {
  if (CINE.on) return; BEATS.t -= dt;
  if (BEATS.cur && BEATS.t <= 0) { $('beatSub').classList.remove('show'); BEATS.cur = null; BEATS.t = 0.35; }
  if (!BEATS.cur && BEATS.t <= 0 && BEATS.q.length) { const l = BEATS.q.shift(); BEATS.cur = l; BEATS.t = lineLen(l) + 0.4; voice(l.id, 0.95); $('beatSub').innerHTML = subHTML(l); $('beatSub').classList.add('show'); }
}

// ---- generic shot builders ----
function teamFrame() {
  const alive = survivors.filter(s => !s.dead); const c = new THREE.Vector3(); alive.forEach(s => c.add(s.pos)); c.divideScalar(alive.length || 1);
  const f = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)), side = new THREE.Vector3(f.z, 0, -f.x); return { c, f, side };
}
const at = (c, f, side, a, up, b) => c.clone().addScaledVector(f, a).addScaledVector(side, b).setY(c.y + up);
function introShots() {
  const { c, f, side } = teamFrame(); const head = c.clone().setY(c.y + 1.1);
  const A0 = camClear(head, at(c, f, side, 16, 10, 7)), A1 = camClear(head, at(c, f, side, 10, 5.5, 3.5));
  const B0 = camClear(head, at(c, f, side, 3.6, 1.35, -2.4)), B1 = camClear(head, at(c, f, side, 3.0, 1.45, 2.2));
  const eye = () => eyePos(player), ahead = () => eyePos(player).addScaledVector(f, 12);
  return [
    { d: 3, from: A0, to: A1, lookA: head, lookB: head },
    { d: 4, from: B0, to: B1, lookA: head, lookB: c.clone().setY(c.y + 1.2) },
    { d: 2.6, from: camClear(head, at(c, f, side, -3.2, 2.4, 0.6)), to: eye, lookA: at(c, f, side, 8, 1.4, 0), lookB: ahead },
  ];
}
function playIntro(stage, cp, after) {
  const ch = STORY.chapters[stage]; if (!ch || cp) { after && after(); return; }
  const go = () => playCine({ mode: 'live', shots: introShots(), lines: ch.intro, lineStart: 1.2, card: { k: ch.title, n: ch.name.toUpperCase(), s: ch.sub, at: 0.4, dur: 3.6 }, fov: 58, onEnd: () => { toastStage(); after && after(); } });
  let seenPro = false; try { seenPro = localStorage.getItem('dc_prologue') === '1'; } catch (e) {}
  if (stage === 1 && !seenPro) {
    try { localStorage.setItem('dc_prologue', '1'); } catch (e) {}
    const { c } = teamFrame(); const sky = c.clone().setY(c.y + 40);
    playCine({ mode: 'live', black: true, shots: [{ d: 1, from: sky, to: sky.clone().setY(c.y + 30), lookA: c, lookB: c }], lines: STORY.prologue, lineStart: 0.9, card: { k: 'Singapore · 2026', n: 'DEAD CUTE', s: 'Last Stand', at: 0.2, dur: 30 }, fov: 50, tail: 0.8, onEnd: skipped => go() });
  } else go();
}
// ---- boss reveal ----
function bossReveal(z, type) {
  const b = STORY.boss[type || z?.type]; if (!b) return;
  if (NET.mode || !z) { // co-op: no camera grab — banner + voice only
    const k = $('cineCard'); k.className = 'boss'; k.querySelector('.k').textContent = 'BOSS'; k.querySelector('.n').textContent = b.name; k.querySelector('.s').textContent = b.tag;
    $('cine').style.display = 'block'; k.classList.add('show'); setTimeout(() => { k.classList.remove('show'); if (!CINE.on) setTimeout(() => { if (!CINE.on) $('cine').style.display = 'none'; }, 900); }, 3200);
    BEATS.q.unshift(b.line); return;
  }
  const head = z.pos.clone().setY(z.pos.y + z.d.h * 0.75); const dir = V3(player.pos.x - z.pos.x, 0, player.pos.z - z.pos.z).normalize(); const side = V3(dir.z, 0, -dir.x);
  const p0 = camClear(head, z.pos.clone().addScaledVector(dir, 8).addScaledVector(side, -2).setY(z.pos.y + 1.0)), p1 = camClear(head, z.pos.clone().addScaledVector(dir, 5).addScaledVector(side, 1.6).setY(z.pos.y + z.d.h * 0.55));
  sfx('roar_long', 1, 0.8); shake(0.4);
  playCine({ mode: 'slow', shots: [{ d: 1, from: p0, to: p1, lookA: () => z.pos.clone().setY(z.pos.y + z.d.h * 0.75) }], lines: [b.line], lineStart: 0.5, card: { boss: true, k: 'BOSS', n: b.name, s: b.tag, at: 0.15, dur: 3.2 }, minDur: 3.6, fov: 50, tail: 0.2 });
}
// ---- chapter outro (after the win) ----
function playOutro(stage, after) {
  const ch = STORY.chapters[stage]; if (!ch) { after(); return; }
  const card = { k: `${ch.title} complete`, n: ch.name.toUpperCase(), s: ch.next || 'The survivors press on…' };
  let shots, onTick;
  if (stage === 3 && G.s3 && G.s3.bus) { // the shuttle bus pulls away along the bay
    const bus = G.s3.bus.g; survivors.forEach(s => s.vis.root.visible = false); if (G.s3.bus.driver) G.s3.bus.driver.root.visible = false; const p = bus.position.clone();
    shots = [{ d: 1, from: p.clone().add(V3(-11, 2.2, 15)), to: p.clone().add(V3(16, 4.5, 18)), lookA: () => bus.position.clone().setY(1.6) }];
    let v = 0; onTick = (dt, t) => { if (t > 1.2) { v = Math.min(14, v + dt * 4); bus.position.x += v * dt; } if (t > 1.0 && t < 1.1) sfx0('bushorn', 0.8); };
  } else if (stage === 2 && G.s2 && G.s2.chopper && G.s2.chopper.g) { // chopper lifts off the mall roof
    const h = G.s2.chopper.g; survivors.forEach(s => s.vis.root.visible = false); const p = h.position.clone();
    shots = [{ d: 1, from: p.clone().add(V3(10, 2, 10)), to: p.clone().add(V3(16, 6, 4)), lookA: () => h.position.clone().setY(h.position.y + 1.5) }];
    let v = 0; onTick = dt => { v = Math.min(5, v + dt * 1.2); h.position.y += v * dt; h.rotation.y += dt * 0.15; h.traverse(o => { if (o.userData.rotor) o.userData.rotor.rotation.y += dt * 30; }); };
  } else { // safe room: slow orbit around the team
    const { c } = teamFrame(); const head = c.clone().setY(c.y + 1.1);
    shots = [{ d: 1, from: () => camClear(head, c.clone().add(V3(Math.sin(CINE.t * 0.12) * 4, 1.8, Math.cos(CINE.t * 0.12) * 4))), to: () => camClear(head, c.clone().add(V3(Math.sin(CINE.t * 0.12) * 4, 1.8, Math.cos(CINE.t * 0.12) * 4))), lookA: head }];
  }
  playCine({ mode: 'still', shots, lines: ch.outro, lineStart: 1.0, onTick, card: { ...card, at: 0, dur: 0 }, fov: 55, tail: 1.2, onEnd: () => {
    const k = $('cineCard'); k.className = ''; k.querySelector('.k').textContent = card.k; k.querySelector('.n').textContent = card.n; k.querySelector('.s').textContent = card.s;
    $('cine').style.display = 'block'; $('cineFade').style.opacity = 0.75; k.classList.add('show'); sfx('win', 0.8);
    setTimeout(() => { k.classList.remove('show'); $('cineFade').style.opacity = 0; setTimeout(() => $('cine').style.display = 'none', 800); after(); }, 3600);
  } });
}

const STAGES = { 1: STAGE1, 2: STAGE2, 3: STAGE3 };
let STG = STAGE1, CARRY = null;
function applyCarry(carry) {
  survivors.forEach((s, i) => { const c = carry[i]; if (!c) return; if (c.primary) giveWeapon(s, c.primary); if (c.secondary && c.secondary !== 'pistol') giveWeapon(s, c.secondary); ['medkit', 'pills', 'throwable'].forEach(k => { if (c[k]) s.inv[k] = c[k]; }); s.slot = s.inv.primary ? 'primary' : 'secondary'; });
}
function toastStage() { callout(`STAGE ${STG.id}: ${STG.name.toUpperCase()}`, '#ffd34d'); }

// ---------- ambient prop animation (fountain water, rotor blur, rattling service doors) ----------
const ANIMS = [];
function fountainFX(holder, sz) {
  const N = 260, H = sz.y, W = sz.x; const pos = new Float32Array(N * 3), P = [];
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xcdeeff, size: 0.11, transparent: true, opacity: 0.85, depthWrite: false, map: FX.TEXFX ? FX.TEXFX.glow : null });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; holder.levels[0].object.add(pts);
  const top = H * 0.93, bowlY = H * 0.6, bowlR = W * 0.19, baseY = H * 0.17;
  const spawn = q => { if (Math.random() < 0.55) { const a = Math.random() * TAU, v = rand(0.5, 0.9); q.p = [0, top, 0]; q.v = [Math.cos(a) * v, rand(1.4, 2.2), Math.sin(a) * v]; q.top = true; } else { const a = Math.random() * TAU; q.p = [Math.cos(a) * bowlR, bowlY, Math.sin(a) * bowlR]; q.v = [Math.cos(a) * rand(0.4, 0.8), rand(-0.2, 0.3), Math.sin(a) * rand(0.4, 0.8)]; q.top = false; } };
  for (let i = 0; i < N; i++) { const q = {}; spawn(q); q.p[1] -= Math.random() * 2; P.push(q); }
  const rings = [0, 1].map(i => { const r = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.y = baseY + 0.02; holder.levels[0].object.add(r); r.userData.t = i * 0.5; return r; });
  ANIMS.push(dt => {
    if (dist2(holder.position, camera.position) > 3600) return;
    for (let i = 0; i < N; i++) { const q = P[i]; q.v[1] -= 9.8 * dt; q.p[0] += q.v[0] * dt; q.p[1] += q.v[1] * dt; q.p[2] += q.v[2] * dt;
      const r = Math.hypot(q.p[0], q.p[2]); if ((q.top && q.v[1] < 0 && q.p[1] < bowlY && r < bowlR) || q.p[1] < baseY) spawn(q);
      pos[i * 3] = q.p[0]; pos[i * 3 + 1] = q.p[1]; pos[i * 3 + 2] = q.p[2]; }
    geo.attributes.position.needsUpdate = true;
    for (const rg of rings) { rg.userData.t = (rg.userData.t + dt * 0.5) % 1; const k = rg.userData.t; rg.scale.setScalar(bowlR * 1.2 + k * W * 0.3); rg.material.opacity = 0.35 * (1 - k); }
  });
}
function rotorFX(holder, sz) {
  const R = Math.max(sz.x, sz.z) * 0.48;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 40), new THREE.MeshBasicMaterial({ map: canvasTex(256, 256, (g, w, h) => { const c = w / 2; const gr = g.createRadialGradient(c, c, 8, c, c, c); gr.addColorStop(0, 'rgba(40,40,48,0.35)'); gr.addColorStop(0.85, 'rgba(40,40,48,0.18)'); gr.addColorStop(1, 'rgba(40,40,48,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(20,20,24,0.5)'; g.lineWidth = 10; for (let i = 0; i < 2; i++) { g.beginPath(); g.moveTo(c, c); g.arc(c, c, c - 4, i * Math.PI - 0.1, i * Math.PI + 0.1); g.closePath(); g.fillStyle = 'rgba(25,25,30,0.45)'; g.fill(); } }), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  disc.rotation.x = -Math.PI / 2; const rot = new THREE.Group(); rot.add(disc); rot.position.y = sz.y * 0.97; holder.add(rot);
  const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: FX.TEXFX ? FX.TEXFX.glow : null, color: 0xff3030, transparent: true, depthWrite: false })); beacon.scale.setScalar(0.9); beacon.position.y = sz.y * 1.02; holder.add(beacon);
  holder.userData.rotor = rot; holder.userData.beacon = beacon;
}
function serviceBay(x, y, z, sd) {
  const h = mallProp('m_garage_door', x, y, z, sd < 0 ? Math.PI / 2 : -Math.PI / 2, { w: 5, lod: 50 }, () => grp(pm(new THREE.BoxGeometry(5, 4.4, 0.3), MAT.metal, 0, 2.2, 0)));
  const bay = { pos: V3(x - sd * 1.6, y, z), holder: h, base: x, rattle: 0 }; G.s2.bays.push(bay); return bay;
}
function triggerAlarm() { G.alarmed = true; sfx('alarm', 0.9); callout('You set off the car alarm!', '#ffd34d'); G.mobQueue += Math.round(40 * DIFFICULTY[G.diff].horde); }
function startCrescendo(panel) {
  panel.light.material.color.set(0x30ff60); sfx('generator', 1); sfx('alarm', 0.5); sfx('horde', 1); G.crescendo = 45; G.crescT = 0; G.tension = 1; callout('The generator is LOUD — horde incoming! Hold out!', '#ffd34d');
}
function openGate() { gate.open = true; gate.col.disabled = true; worldGroup.remove(gate.fence); gate.posts.forEach(p => worldGroup.remove(p)); sfx('door', 0.8); callout('The gate is open! Keep moving!', '#8dff9e'); $('objective').textContent = 'Push through the city to the evac safe room'; G.checkpoint = -190; }
function startFinale() {
  G.finale = true; G.checkpoint = -330; const b = spawnZombie('abomination', 0, -392); G.boss = b; G.bossFinal = b; G.finT = 10;
  sfx('roar_long', 1, 0.7); shake(0.8); callout('FINALE: Destroy THE ABOMINATION to unlock the safe room!', '#ff3b3b'); $('objective').textContent = 'FINALE — kill The Abomination!';
}
function onFinalBossDead() {
  endDoor.col.disabled = true; openDoor(endDoor, 1); sfx('door_open', 1); netEv({ e: 'door', w: 'end' }); callout('The safe room is open! Get everyone inside!', '#8dff9e'); $('objective').textContent = 'Get to the safe room!';
}

// ============================================================
//  FIRST-PERSON VIEWMODEL (3D weapons, hands, reload/cock anims)
// ============================================================
const SLEEVE = { jax: 0xc9a46a, mei: 0xf4f1ee, bolt: 0x8b9098, rosa: 0x26262c };
const GLOVE = { jax: 0x3b3230, mei: 0xffd8c0, bolt: 0x6b5440, rosa: 0x1d1d20 };
function makeHand(sleeveC, gloveC, side) {
  const g = new THREE.Group();
  const gm = new THREE.MeshStandardMaterial({ color: gloveC, roughness: 0.75 }); const sm = new THREE.MeshStandardMaterial({ color: sleeveC, roughness: 0.85 });
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), gm); palm.scale.set(1, 0.85, 1.25); g.add(palm);
  const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.03, 4, 8), gm); fingers.rotation.z = Math.PI / 2; fingers.position.set(-side * 0.012, -0.022, -0.012); g.add(fingers);
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.02, 4, 6), gm); thumb.position.set(side * 0.022, 0.012, -0.02); thumb.rotation.x = -0.9; g.add(thumb);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.05, 12), sm); cuff.rotation.x = Math.PI / 2; cuff.position.z = 0.05; g.add(cuff);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.05, 0.42, 12), sm); arm.geometry.translate(0, -0.21, 0); arm.rotation.x = -1.15; arm.rotation.z = side * 0.45; arm.position.z = 0.06; g.add(arm);
  return g;
}
let vmHands = null, vmChar = null;
function ensureHands() {
  const id = player.def.id; if (vmChar === id) return; vmChar = id;
  if (vmHands) { vmRoot.remove(vmHands.r); vmRoot.remove(vmHands.l); }
  vmHands = { r: makeHand(SLEEVE[id], GLOVE[id], 1), l: makeHand(SLEEVE[id], GLOVE[id], -1) }; vmRoot.add(vmHands.r); vmRoot.add(vmHands.l);
}
const VM_BASE = { pistol: [0.12, -0.13, -0.44], smg: [0.15, -0.16, -0.44], rifle: [0.16, -0.175, -0.44], melee: [0.2, -0.2, -0.45], item: [0.15, -0.17, -0.48] };
const VM_ITEM_SCALE = { medkit: 0.5, defib: 0.5, molotov: 0.75, pipebomb: 0.8, lurejar: 0.9, adrenaline: 0.8, pills: 1, frag: 1 };
let vmToken = 0;
function setViewmodel3D() {
  const s = player; ensureHands();
  const slot = s.slot; const isGun = slot === 'primary' || slot === 'secondary';
  const key = isGun ? 'w:' + s.inv[slot].id : 'i:' + s.inv[slot];
  if (vm.key === key) return; vm.key = key; const tok = ++vmToken;
  if (vm.model) { vmRoot.remove(vm.model); vm.model = null; } if (vm.dual) { vmRoot.remove(vm.dual); vm.dual = null; }
  vm.ready = false; vmFlash.parent && vmFlash.parent.remove(vmFlash);
  const done = (obj, kind, cfg) => {
    if (tok !== vmToken) return; if (!obj) { vm.ready = false; $('vm').style.display = 'block'; return; }
    vm.model = obj; vm.kind = kind; vm.cfg = cfg || {}; vmRoot.add(obj); vm.ready = true; $('vm').style.display = 'none';
    if (isGun && obj.userData.muzzle) { obj.add(vmFlash); vmFlash.position.copy(obj.userData.muzzle); }
  };
  if (isGun) {
    const id = s.inv[slot].id; const cfg = WCFG[id];
    if (!cfg) return done(null);
    weaponProto(id).then(p => { if (!p) return done(null); const c = cloneWeapon(p); done(c, cfg.kind, cfg);
      if (cfg.dual && tok === vmToken) { const d = cloneWeapon(p); vm.dual = d; vmRoot.add(d); }
    });
  } else {
    const it = s.inv[slot]; if (!ICFG[it]) return done(null);
    itemProto(it).then(p => { const c = p ? p.clone(true) : null; if (c) c.scale.setScalar(VM_ITEM_SCALE[it] || 1); done(c, 'item', ICFG[it]); });
  }
}
function vmMuzzle(w) {
  const cfg = vm.cfg || {}; vmKick = 1;
  if (!vm.ready) { flashMuzzleDOM(); return; }
  vmFlash.visible = true; vmFlash.material.rotation = Math.random() * 6.28; const big = w.pellets > 1 ? 1.5 : w.snd === 'sniper' ? 1.6 : w.snd === 'smg_s' ? 0.45 : cfg.kind === 'pistol' ? 0.8 : 1.1;
  vmFlash.scale.setScalar(0.16 * big * rand(0.8, 1.2)); vm.flashT = 0.05;
  vmFlash.getWorldPosition(vmFlashLight.position); vmFlashLight.intensity = 6 * big; muzzleLight.intensity = w.snd === 'smg_s' ? 6 : 28 * big;
  if (cfg.shell !== 'none' && !cfg.pump && !cfg.bolt) ejectShell(cfg.shell === 'red');
  if (vm.dual) vm.dualFlip = !vm.dualFlip;
}
function ejectShell(red) {
  const sh = shells.find(x => x.t > 1) || shells[0]; if (!vm.model) return;
  const p = new THREE.Vector3(0.015, 0.03, -0.06); vm.model.localToWorld(p); sh.m.position.copy(p); sh.m.material = red ? shellRed : shellMat; sh.m.scale.setScalar(red ? 1.7 : 1);
  sh.v.set(rand(0.6, 1.0), rand(0.8, 1.2), rand(-0.1, 0.2)); sh.t = 0; sh.m.visible = true; sh.m.rotation.set(rand(0, 6), rand(0, 6), 0);
}
const shellRed = new THREE.MeshStandardMaterial({ color: 0xc8302a, metalness: 0.3, roughness: 0.5 });
const ease = (x) => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
function envelope(p, a = 0.15, b = 0.85) { return p < a ? ease(p / a) : p > b ? ease((1 - p) / (1 - b)) : 1; }
function updateViewmodel3D(dt) {
  const s = player; if (!vm.ready || !vm.model) return;
  const kind = vm.kind, cfg = vm.cfg || {}; const base = VM_BASE[kind] || VM_BASE.rifle; const w = curWeapon(s);
  // sway from look motion
  const dyaw = ((s.yaw - lastYaw + Math.PI * 3) % TAU) - Math.PI, dp = s.pitch - lastPitch; lastYaw = s.yaw; lastPitch = s.pitch;
  vmSwayX = clamp(vmSwayX * Math.pow(0.002, dt) + dyaw * 0.35, -0.06, 0.06); vmSwayY = clamp(vmSwayY * Math.pow(0.002, dt) - dp * 0.3, -0.05, 0.05);
  const sp = Math.hypot(s.vel.x, s.vel.z) / 6.6; const bt = G.time * 10.5;
  let px = base[0] + Math.sin(bt) * 0.012 * sp + vmSwayX, py = base[1] - Math.abs(Math.cos(bt)) * 0.01 * sp + vmSwayY + Math.sin(G.time * 1.6) * 0.003, pz = base[2];
  let rx = 0, ry = 0.05 + vmSwayX * 0.6, rz = Math.sin(bt) * 0.02 * sp;
  if (kind === 'melee') { if (cfg.saw) { rx = 0.15; rz = -0.1; ry = 0.1; py -= 0.03; } else { rx = 0.95; rz = -0.35; ry = 0.15; } }
  // left-hand target (local to weapon)
  const L = cfg.len || 0.3; let lh = kind === 'pistol' ? [-0.03, -0.035, 0.015] : kind === 'melee' ? (cfg.twoHand ? [0, 0, 0.1] : null) : kind === 'item' ? null : [0, -0.035, -L * (kind === 'smg' ? 0.32 : 0.4)];
  let lhOff = [0, 0, 0];
  // recoil
  const k = vmKick * (w ? w.kick || 1 : 1); pz += 0.045 * k; rx += 0.13 * k; py += 0.01 * k;
  // reload animations
  if (s.reloadT > 0 && w && !w.melee) {
    const tot = s.reloadTotal || w.reload; const rp = 1 - s.reloadT / tot;
    if (cfg.action === 'shell') { const e = 1; rz += 0.5 * e; rx += 0.22; py -= 0.02; lhOff = [0.02, -0.03 + Math.sin(rp * Math.PI) * 0.03, 0.08 - rp * 0.08]; }
    else if (cfg.action === 'revolver') { const e = envelope(rp); rz += 1.1 * e; rx += 0.5 * e; px -= 0.03 * e; lhOff = [0.02 * e, 0.02 * e, 0.1 * e]; }
    else if (cfg.action === 'break') { const e = envelope(rp, 0.2, 0.8); rx -= 0.7 * e; py -= 0.03 * e; lhOff = [0.0, -0.05 * e, 0.1 * e]; if (rp > 0.79 && rp < 0.83) vmKick = 0.6; }
    else { // magazine swap: tilt, mag out (left hand down), mag in, slap
      const e = envelope(rp); rz += 0.55 * e; rx += 0.12 * e; py -= 0.04 * e;
      const handDown = rp > 0.25 && rp < 0.7 ? Math.sin((rp - 0.25) / 0.45 * Math.PI) : 0; lhOff = [0.01, -0.16 * handDown, (kind === 'pistol' ? -0.01 : L * 0.25) * Math.min(1, rp * 4) * e];
      if (rp > 0.72 && rp < 0.78) { py += 0.012; }
      if (kind === 'pistol' && rp > 0.85) pz += Math.sin((rp - 0.85) / 0.15 * Math.PI) * 0.03; // slide rack
    }
  }
  // pump / bolt after shot
  const since = G.time - (s.shotT || -9);
  if (cfg.pump && since > 0.12 && since < 0.55) { const q = Math.sin((since - 0.12) / 0.43 * Math.PI); pz += q * 0.02; rx -= q * 0.06; lhOff[2] += q * 0.1; if (!vm.pumped) { vm.pumped = true; ejectShell(true); } } else if (since > 0.55) vm.pumped = false;
  if (cfg.bolt && since > 0.15 && since < 0.95) { const q = Math.sin((since - 0.15) / 0.8 * Math.PI); rz += q * 0.4; py += q * 0.015; pz += q * 0.02; if (!vm.bolted && since > 0.5) { vm.bolted = true; ejectShell(false); } } else if (since > 0.95) vm.bolted = false;
  if (cfg.action === 'break' && since < 0.3) { /* thump recoil handled */ }
  // melee swing
  if (kind === 'melee' && since < 0.38) { const q = Math.sin(since / 0.38 * Math.PI); rz -= 1.5 * q; ry += 1.0 * q; rx -= 0.6 * q; px -= 0.22 * q; pz -= 0.12 * q; }
  if (cfg.saw) { const j = input.fire ? 0.006 : 0.0015; px += rand(-j, j); py += rand(-j, j); }
  // shove
  if (vmShove > 0.01) { px -= 0.1 * vmShove; pz -= 0.12 * vmShove; rz += 0.6 * vmShove; ry -= 0.3 * vmShove; }
  // item specifics
  if (kind === 'item') {
    const it = s.inv[s.slot]; rx = 0.25; ry = -0.5; rz = 0.15;
    if (it === 'medkit' && s.healT > 0) { px -= 0.1; py -= 0.04 + Math.sin(G.time * 14) * 0.01; ry = -1.0; rz = Math.sin(G.time * 9) * 0.1; }
    if (it === 'molotov') { const t = new THREE.Vector3(0.0, (vm.model.userData.h || 0.27) * 1.05, 0); vm.model.localToWorld(t); vmFire.position.copy(t); vmFire.visible = true; vmFire.scale.set(0.07 + Math.random() * 0.02, 0.1 + Math.random() * 0.04, 1); vmFire.material.rotation = rand(-0.2, 0.2); vmFireLight.position.copy(t); vmFireLight.intensity = 2 + Math.random(); muzzleLight.intensity = Math.max(muzzleLight.intensity, 4 + Math.random() * 2); }
    if (it === 'pipebomb' && ((G.time * 3) | 0) % 2 === 0) { const t = new THREE.Vector3(0, (vm.model.userData.h || 0.2) * 0.9, 0); vm.model.localToWorld(t); vmFire.position.copy(t); vmFire.visible = true; vmFire.scale.setScalar(0.03); }
  }
  if (!(kind === 'item' && (s.inv[s.slot] === 'molotov' || s.inv[s.slot] === 'pipebomb'))) { vmFire.visible = false; vmFireLight.intensity = 0; }
  // swap / incap
  py -= vmSwap * 0.5; rx -= vmSwap * 1.2; if (s.incap) { py -= 0.05; rz += 0.3; }
  if (cfg.vmOff) { px += cfg.vmOff[0]; py += cfg.vmOff[1]; pz += cfg.vmOff[2]; }
  vm.ads = (vm.ads || 0) + ((G.zoom && kind !== 'melee' && kind !== 'item' ? 1 : 0) - (vm.ads || 0)) * Math.min(1, dt * 12);
  if (vm.ads > 0.01) { const a = vm.ads, mz = vm.model.userData.muzzle; const sightY = mz ? mz.y + 0.012 : 0.05;
    px += (0 - px) * a; py += (-sightY - 0.02 - py) * a; pz += (base[2] + 0.06 - pz) * a * 0.6; rx *= 1 - a * 0.85; ry *= 1 - a; rz *= 1 - a; }
  vm.model.position.set(px, py, pz); vm.model.rotation.set(rx, ry, rz, 'YXZ');
  if (vm.dual) { vm.dual.position.set(-px + 0.01, py + (vm.dualFlip ? 0.01 : 0), pz + (vm.dualFlip ? 0.03 * k : 0)); vm.dual.rotation.set(rx, -ry, -rz, 'YXZ'); }
  // hands
  vm.model.updateMatrixWorld(true);
  vmHands.r.position.set(0, -0.012, 0.012); vmHands.r.position.applyMatrix4(vm.model.matrix); vmHands.r.quaternion.copy(vm.model.quaternion); vmHands.r.visible = true;
  if (vm.dual) { vm.dual.updateMatrixWorld(true); vmHands.l.position.set(0, -0.012, 0.012).applyMatrix4(vm.dual.matrix); vmHands.l.quaternion.copy(vm.dual.quaternion); vmHands.l.visible = true; }
  else if (lh) { vmHands.l.position.set(lh[0] + lhOff[0], lh[1] + lhOff[1], lh[2] + lhOff[2]).applyMatrix4(vm.model.matrix); vmHands.l.quaternion.copy(vm.model.quaternion); vmHands.l.visible = true; }
  else vmHands.l.visible = false;
  // flash + shells
  if (vm.flashT > 0) { vm.flashT -= dt; if (vm.flashT <= 0) { vmFlash.visible = false; vmFlashLight.intensity = 0; } }
  for (const sh of shells) { if (sh.t > 1) continue; sh.t += dt; sh.v.y -= 5 * dt; sh.m.position.addScaledVector(sh.v, dt); sh.m.rotation.x += dt * 20; sh.m.rotation.z += dt * 13; if (sh.t > 0.7) { sh.m.visible = false; sh.t = 9; } }
}
const vmFire = new THREE.Sprite(new THREE.SpriteMaterial({ map: FX.TEXFX.flame, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); vmFire.visible = false; vmScene.add(vmFire);
const vmFireLight = new THREE.PointLight(0xff9a40, 0, 1.5, 1.5); vmScene.add(vmFireLight);

// ---------- bots: weapons in hand ----------
function setBotGun(s) {
  const slotW = (s.slot === 'primary' || s.slot === 'secondary') && s.inv[s.slot] ? s.inv[s.slot].id : null;
  if (s.botGunId === slotW) return; s.botGunId = slotW; const tok = (s.botGunTok = (s.botGunTok || 0) + 1);
  if (s.botGun) { s.gunPivot.remove(s.botGun); s.botGun = null; }
  if (!slotW) return;
  weaponProto(slotW).then(p => { if (!p || tok !== s.botGunTok) { if (s.gun3d) s.gun3d.visible = true; return; } const c = cloneWeapon(p); c.rotation.y = Math.PI; s.gunPivot.add(c); s.botGun = c; if (s.gun3d) s.gun3d.visible = false; });
}
const _mz = new THREE.Vector3();
function botMuzzle(s, w) {
  if (!s.botGun || !s.botGun.userData.muzzle || dist2(s.pos, player.pos) > 2500) return;
  _mz.copy(s.botGun.userData.muzzle); s.botGun.localToWorld(_mz);
  const dir = aimDir(s); FX.muzzleFlash(_mz, dir, w.pellets > 1 ? 1.3 : w.snd === 'smg_s' ? 0.4 : 1);
  botFlashLight.position.copy(_mz); botFlashLight.intensity = w.snd === 'smg_s' ? 3 : 14; G.botFlashT = 0.05;
  if (!w.pellets || w.pellets === 1) FX.emit({ pos: _mz.clone(), tex: 'glow', color: 0xd8a93a, vel: new THREE.Vector3(rand(-1, 1), 2, rand(-1, 1)), life: 0.4, size0: 0.03, size1: 0.02, grav: 9 });
}

// ---------- 3D pickups & props ----------
function attach3DPickup(p) {
  const prom = p.kind === 'weapon' ? weaponProto(p.id).then(pr => pr && cloneWeapon(pr)) : itemProto(p.id).then(pr => pr && pr.clone(true));
  prom.then(m => { if (!m || !pickups.includes(p)) return; p.model = m; m.position.set(p.pos.x, p.pos.y + (p.kind === 'weapon' ? 0.75 : 0.25), p.pos.z); if (p.kind === 'weapon') m.rotation.set(0, Math.random() * 6, 0.25); worldGroup.add(m); p.spr.visible = false; });
}
const barrels = [];
function addProp(id, x, z, rotY = 0, y = 0) { const holder = new THREE.Group(); holder.position.set(x, y, z); holder.rotation.y = rotY; worldGroup.add(holder); itemProto(id).then(p => { if (p) holder.add(p.clone(true)); }); return holder; }
function addBarrel(kind, x, z, y = 0) {
  const b = { kind, pos: new THREE.Vector3(x, y, z), hp: kind === 'propane' ? 30 : 20, r: kind === 'propane' ? 0.32 : 0.28, h: kind === 'propane' ? 0.75 : 0.6 };
  b.obj = addProp(kind === 'propane' ? 'p_propane' : 'p_jerrycan', x, z, Math.random() * 6, y); b.bid = ++G.barSeq; barrels.push(b); return b;
}
function rayBarrel(o, d, b) { const px = o.x - b.pos.x, pz = o.z - b.pos.z; const a = d.x * d.x + d.z * d.z; const bb = 2 * (px * d.x + pz * d.z), c = px * px + pz * pz - b.r * b.r; const disc = bb * bb - 4 * a * c; if (disc < 0 || a < 1e-8) return null; const t = (-bb - Math.sqrt(disc)) / (2 * a); if (t < 0) return null; const y = o.y + d.y * t - b.pos.y; return y >= 0 && y <= b.h ? t : null; }
function blowBarrel(b, src) {
  if (b.dead || isClient()) return; netEv({ e: 'barrel', bid: b.bid }); b.dead = true; worldGroup.remove(b.obj); barrels.splice(barrels.indexOf(b), 1);
  if (b.kind === 'propane') explode(b.pos.x, 0.4, b.pos.z, 6.5, 800, src);
  else { addHazard('fire', b.pos.x, b.pos.z, 4.2, 12, src, b.pos.y); FX.explosionFX(new THREE.Vector3(b.pos.x, b.pos.y + 0.3, b.pos.z), 3); sfx('fire', 1); sfx('explosion', 0.5, 1.4); expLight.position.set(b.pos.x, 1.5, b.pos.z); expLight.intensity = 50; }
  callout(b.kind === 'propane' ? 'Propane tank exploded!' : 'Gas can ignited!', '#ffb24d');
}
const doorAnims = [];
function vaultDoor(door, z0, doorSide) {
  door.mesh.visible = false;
  const pivot = new THREE.Group(); pivot.position.set(-1.45, 0, z0); worldGroup.add(pivot);
  itemProto('vault_door').then(p => { if (!p) { door.mesh.visible = true; return; } const m = p.clone(true); m.position.x = 1.45; if (doorSide < 0) m.rotation.y = Math.PI; m.scale.setScalar(0.97); pivot.add(m); });
  door.pivot = pivot; door.open = 0; door.target = 0; doorAnims.push(door);
}
function openDoor(door, dir) { door.target = dir * 1.75; }

// ============================================================
//  HUD
// ============================================================
let vmKick = 0, vmShove = 0, vmSwap = 0;
function updateViewmodel() {
  const s = player; const vmEl = $('vm');
  let img;
  if (s.slot === 'primary' || s.slot === 'secondary') img = `assets/weapons/${WEAPONS[s.inv[s.slot].id].img}.png`;
  else { const it = ITEMS[s.inv[s.slot]]; img = it ? `assets/items/${it.img}.png` : ''; }
  if (vmEl.dataset.src !== img) { vmEl.src = img; vmEl.dataset.src = img; }
  vmEl.className = (s.slot === 'primary' || s.slot === 'secondary') ? 'gun' : 'item';
  setViewmodel3D();
  updateSlots();
}
function updateSlots() {
  const s = player;
  const icon = (slot) => { const v = s.inv[slot]; if (!v) return ''; if (slot === 'primary' || slot === 'secondary') return `assets/weapons/${WEAPONS[v.id].img}.png`; return `assets/items/${ITEMS[v].img}.png`; };
  ['primary', 'secondary', 'throwable', 'medkit', 'pills'].forEach((sl, i) => {
    const el = $('slot' + i); const src = icon(sl); const im = el.querySelector('img');
    if (src) { if (im.dataset.src !== src) { im.src = src; im.dataset.src = src; } im.style.display = 'block'; } else im.style.display = 'none';
    el.classList.toggle('sel', s.slot === sl); el.classList.toggle('empty', !src);
  });
}
function flashMuzzleDOM() { const m = $('muzzle'); m.style.opacity = 1; m.style.transform = `rotate(${rand(0, 360)}deg) scale(${rand(0.8, 1.2)})`; setTimeout(() => m.style.opacity = 0, 45); }
let hmT = 0; function hitMarker(head) { const h = $('hitmarker'); h.style.opacity = 1; h.style.borderColor = head ? '#ff5050' : '#fff'; hmT = 0.12; }
function damageIndicator(src) {
  const dx = src.x - player.pos.x, dz = src.z - player.pos.z; const ang = Math.atan2(-dx, -dz) - player.yaw;
  const el = $('dmgdir'); el.style.transform = `rotate(${-ang}rad)`; el.style.opacity = 1; clearTimeout(el._t); el._t = setTimeout(() => el.style.opacity = 0, 500);
}
const calloutQ = [];
function callout(text, color = '#fff', fromNet = false) {
  if (isClient() && !fromNet) return; netEv({ e: 'call', txt: text, c: color }); const el = document.createElement('div'); el.className = 'callout'; el.textContent = text; el.style.color = color; $('callouts').prepend(el); setTimeout(() => el.remove(), 4000); while ($('callouts').children.length > 5) $('callouts').lastChild.remove(); }
let toastT = null; function toast(t) { const el = $('toast'); el.textContent = t; el.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => el.style.opacity = 0, 1800); }
function buildTeamHUD() {
  const box = $('team'); box.innerHTML = '';
  // player first
  const order = [player, ...survivors.filter(s => s !== player)];
  order.forEach(s => {
    const row = document.createElement('div'); row.className = 'mate' + (s.isPlayer ? ' me' : '');
    row.innerHTML = `<div class="av" style="border-color:${s.def.color}"><img src="assets/sprites/${s.def.sprite}.png"></div><div class="info"><div class="nm" style="color:${s.def.color}">${s.name}${s.isPlayer ? ' (You)' : ''}</div><div class="bar"><div class="hp"></div><div class="tmp"></div></div><div class="inv"></div></div><div class="hpnum"></div>`;
    box.appendChild(row); s.hud = row;
  });
}
const PIN_VERB = { pouncer: 'POUNCED', lasher: 'PULLED', rider: 'RIDDEN', rammer: 'CARRIED' };
const PIN_HELP = { pouncer: 'shove or shoot the Pouncer off', lasher: 'shoot the Lasher (follow the tongue)', rider: 'shoot or shove the Rider', rammer: 'shoot the Rammer' };
function pinVerb(s) { return (s.pinnedBy && PIN_VERB[s.pinnedBy.type]) || 'PINNED'; }
let alertTex = null;
function helpMarker(s) {
  if (!s.helpMk) { const mat = new THREE.SpriteMaterial({ map: alertTex || (alertTex = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(w / 2, 6); g.lineTo(w - 8, h - 14); g.lineTo(8, h - 14); g.closePath(); g.fill(); g.fillStyle = '#000'; g.font = '900 72px sans-serif'; g.textAlign = 'center'; g.fillText('!', w / 2, h - 30); })), depthTest: false, depthWrite: false, transparent: true });
    s.helpMk = new THREE.Sprite(mat); s.helpMk.renderOrder = 999; s.helpMk.scale.setScalar(0.8); worldGroup.add(s.helpMk); }
  return s.helpMk;
}
function updateHelpAlerts(dt) {
  let urgent = null, uScore = -1;
  for (const s of survivors) {
    const need = !s.dead && (s.pinnedBy || s.incap);
    if (need && !s.wasNeed && s !== player) sfx('beep', 0.55, s.pinnedBy ? 1.7 : 1.2);
    s.wasNeed = need;
    if (s.helpMk || need) { const mk = helpMarker(s); mk.visible = !!need && s !== player; if (mk.visible) { const pin = !!s.pinnedBy; mk.material.color.set(pin ? 0xff3030 : 0xffc030); mk.position.set(s.pos.x, s.pos.y + 2.5 + Math.sin(G.time * 6) * 0.08, s.pos.z); mk.scale.setScalar((1.0 + Math.sin(G.time * (pin ? 10 : 5)) * 0.15) * Math.max(1, Math.sqrt(dist2(s.pos, camera.position)) / 14)); } }
    if (need && s !== player) { const sc = (s.pinnedBy ? 2 : 1) * 1000 - Math.sqrt(dist2(s.pos, player.pos)); if (sc > uScore) { uScore = sc; urgent = s; } }
  }
  const box = $('helpAlert'), arr = $('helpArrow');
  let msg = '', col = '#ff3b3b';
  if (player.pinnedBy && !player.dead) msg = `⚠ YOU'RE ${pinVerb(player)}! Your team has to free you`;
  else if (urgent) { const pin = !!urgent.pinnedBy; col = pin ? '#ff3b3b' : '#ffc030'; const d = Math.round(Math.sqrt(dist2(urgent.pos, player.pos))); msg = pin ? `⚠ ${urgent.name.toUpperCase()} ${pinVerb(urgent)}! ${PIN_HELP[urgent.pinnedBy.type] || 'help them'} · ${d}m` : `⚠ ${urgent.name.toUpperCase()} IS DOWN — hold USE on them to revive · ${d}m`; }
  if (box.dataset.m !== msg) { box.dataset.m = msg; box.textContent = msg; box.style.display = msg ? 'block' : 'none'; box.style.borderColor = col; box.style.color = col; }
  // off-screen arrow toward the teammate who needs help
  if (urgent && !player.dead) {
    const v = new THREE.Vector3(urgent.pos.x, urgent.pos.y + 1.2, urgent.pos.z).project(camera); let x = v.x, y = v.y; const behind = v.z > 1;
    if (behind) { x = -x; y = -y; }
    if (!behind && Math.abs(x) < 0.88 && Math.abs(y) < 0.8) arr.style.display = 'none';
    else { const m = Math.max(Math.abs(x) / 0.88, Math.abs(y) / 0.8, 1e-3); x /= m; y /= m; if (behind && Math.abs(y) < 0.3) y = -0.6;
      arr.style.display = 'block'; arr.style.left = ((x + 1) / 2 * 100) + '%'; arr.style.top = ((1 - y) / 2 * 100) + '%'; arr.style.color = urgent.pinnedBy ? '#ff3b3b' : '#ffc030';
      arr.firstChild.style.transform = `rotate(${Math.atan2(-y, x)}rad)`; arr.lastChild.textContent = `${urgent.name} ${Math.round(Math.sqrt(dist2(urgent.pos, player.pos)))}m`; }
  } else arr.style.display = 'none';
}
function updateHUD(dt) {
  if ((G.frameNo & 3) === 0) drawMinimap();
  updateHelpAlerts(dt);
  for (const s of survivors) {
    const r = s.hud; if (!r) continue; const hp = r.querySelector('.hp'), tmp = r.querySelector('.tmp');
    if (s.dead) { hp.style.width = '0%'; tmp.style.width = '0%'; r.classList.add('dead'); r.querySelector('.hpnum').textContent = 'DEAD'; continue; } r.classList.remove('dead');
    if (s.incap) { hp.style.width = (s.incapHp / 3) + '%'; hp.style.background = '#e23b3b'; tmp.style.width = '0%'; r.querySelector('.hpnum').textContent = 'DOWN'; r.classList.add('down'); }
    else { r.classList.remove('down'); hp.style.width = s.hp + '%'; hp.style.background = s.hp + s.temp > 39 ? '#42d977' : s.hp + s.temp > 24 ? '#f2c14e' : '#e2463b'; tmp.style.left = s.hp + '%'; tmp.style.width = Math.min(100 - s.hp, s.temp) + '%'; r.querySelector('.hpnum').textContent = Math.ceil(s.hp + s.temp); }
    r.classList.toggle('bw', s.incapCount >= 2 && !s.dead); r.classList.toggle('pinned', !!s.pinnedBy); if (s.pinnedBy) r.querySelector('.hpnum').textContent = pinVerb(s);
    const invs = [s.inv.medkit, s.inv.pills, s.inv.throwable].filter(Boolean).map(id => `<img src="assets/items/${ITEMS[id].img}.png">`).join('');
    const inv = r.querySelector('.inv'); if (inv.dataset.k !== invs) { inv.innerHTML = invs; inv.dataset.k = invs; }
  }
  const s = player; const w = curWeapon(s); const it = s.inv[s.slot];
  if (w && !w.melee) { $('ammo').innerHTML = `<b>${it.mag}</b><span>/ ${w.reserve === Infinity ? '∞' : it.reserve}</span>`; }
  else if (w && w.chainsaw) $('ammo').innerHTML = `<b>${Math.ceil(it.fuel)}</b><span>fuel</span>`;
  else $('ammo').innerHTML = w ? '<span>melee</span>' : `<span>${ITEMS[it]?.name || ''}</span>`;
  $('wname').textContent = w ? w.name + (s.upgrade ? ` · ${ITEMS[s.upgrade].name} ${s.upgradeAmmo}` : '') : (ITEMS[it]?.name || '');
  $('reloading').style.display = s.reloadT > 0 ? 'block' : 'none';
  // viewmodel motion
  vmKick *= Math.pow(0.0005, dt); vmShove *= Math.pow(0.002, dt); vmSwap = Math.max(0, vmSwap - dt);
  const sp = Math.hypot(s.vel.x, s.vel.z); const bx = Math.sin(G.time * 10) * sp * 2.2, by = Math.abs(Math.cos(G.time * 10)) * sp * 1.6;
  const rel = s.reloadT > 0 ? 60 : 0; const swing = (w && w.melee) ? vmKick * -40 : 0;
  $('vm').style.transform = `translate(${bx - vmShove * 60}px, ${by + vmKick * 18 + rel + vmSwap * 300 + (s.incap ? 120 : 0)}px) rotate(${-vmKick * 6 + swing - vmShove * 25 + (rel ? 12 : 0)}deg)`;
  if (hmT > 0) { hmT -= dt; if (hmT <= 0) $('hitmarker').style.opacity = 0; }
  updateViewmodel3D(dt);
  muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 500); botFlashLight.intensity = Math.max(0, botFlashLight.intensity - dt * 300); expLight.intensity *= Math.pow(0.003, dt);
  // screen effects
  $('hurt').style.opacity = Math.max(s.hurtT * 2, s.incap ? 0.55 : totalHp(s) < 25 ? 0.25 + Math.sin(G.time * 5) * 0.1 : 0); s.hurtT = Math.max(0, s.hurtT - dt);
  if (s.biled > 0) { s.biled -= dt; $('bile').style.opacity = clamp(s.biled / 5, 0, 0.8); } else $('bile').style.opacity = 0;
  for (const o of survivors) if (!o.isPlayer && o.biled > 0) o.biled -= dt;
  renderer.domElement.style.filter = s.incapCount >= 2 && !s.dead ? 'grayscale(0.9) contrast(1.1)' : '';
  if (s.incapCount >= 2 && !s.dead) { G.hbT = (G.hbT || 0) - dt; if (G.hbT <= 0) { G.hbT = 0.9; sfx('heartbeat', 0.8); } }
  $('pinned').style.display = s.pinnedBy ? 'block' : 'none'; if (s.pinnedBy) $('pinned').textContent = `${s.pinnedBy.d.name} has you! Teammates must help!`;
  // boss bar
  const b = G.boss && !G.boss.dead ? G.boss : null; $('boss').style.display = b ? 'block' : 'none'; if (b) { $('bossname').textContent = b.d.name; $('bossfill').style.width = (b.hp / b.maxHp * 100) + '%'; }
  $('wailer').style.opacity = G.wailerNear > 0.15 ? G.wailerNear : 0;
  $('progressbar').style.width = (G.progress * 100) + '%';
  // dead player
  $('spectate').style.display = s.dead ? 'block' : 'none';
}

// ============================================================
//  GAME FLOW
// ============================================================
function newGame(charIdx, diff, checkpoint = 0, stage = 1, carry = null, seed = null) {
  STG = STAGES[stage] || STAGE1; resetNav(); gridN = -1; stopLoops(); scene.fog.color.set(FOG); scene.background.set(FOG); scene.fog.near = 18; scene.fog.far = 95;
  // reset
  [...worldGroup.children].forEach(c => worldGroup.remove(c)); colliders.length = 0; interactables.length = 0; doorAnims.length = 0; ANIMS.length = 0; barrels.length = 0; FX.clearFX(); fireLights.forEach(l => { l.intensity = 0; l.userData.busy = null; }); vm.key = null;
  survivors.length = 0; zombies.length = 0; pickups.length = 0; projectiles.length = 0; hazards.length = 0; particles.length = 0; tracers.length = 0;
  G = { stage: STG.id, obj: null, scope: false, running: true, paused: false, diff, time: 0, kills: 0, intensity: 0, relax: 0, mobT: 40, specT: 35, mobQueue: 0, crescendo: 0, crescT: 0, tension: 0, zoom: false, progress: 0, checkpoint, charIdx, wailerNear: 0, startT: performance.now() };
  const rnd0 = Math.random; if (seed != null) Math.random = mulberry32(seed);
  G.pickSeq = 0; G.zSeq = 0; G.barSeq = 0;
  try { STG.build(); gridN = -1; STG.loot(); if (!isClient()) STG.wanderers(); STG.begin(checkpoint); } finally { Math.random = rnd0; }
  if (carry && !checkpoint) applyCarry(carry);
  survivors.forEach(s => { s.yaw = STG.startYaw || 0; s.pos.y = groundAt(s.pos.x, s.pos.z, s.pos.y + 0.6); });
  buildTeamHUD(); updateViewmodel();
  if (CINE.on) endCine(true); BEATS.q.length = 0; BEATS.seen.clear(); BEATS.cur = null; $('beatSub').classList.remove('show');
  playIntro(STG.id, checkpoint);
  if (checkpoint) toastStage();
  if (NET.mode) netAfterNewGame();
  $('menu').style.display = 'none'; $('hud').style.display = 'block'; $('over').style.display = 'none';
  camera.fov = 72; camera.far = STG.id === 3 ? 900 : 260; camera.near = STG.id === 3 ? 0.08 : 0.05; camera.updateProjectionMatrix(); $('scope').style.display = 'none'; $('vm').style.visibility = 'visible';
  initAudio(); setMix({ master: SET.master, sfx: SET.sfx, music: SET.music }); startAmbience();
  if (!isTouch) renderer.domElement.requestPointerLock?.(); else { try { document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {}); } catch (e) {} }
  toast(isTouch ? 'Left: move · Right: look · Tap weapons to swap' : 'WASD move · Mouse aim · E use · R reload · Right-click shove');
}
// ---------- Settings panel ----------
const SLIDERS = [
  ['look', 'Turn sensitivity', 0.2, 3, 0.05, v => v.toFixed(2) + '×'], ['lookY', 'Up/down sensitivity', 0.3, 2, 0.05, v => v.toFixed(2) + '×'], ['aim', 'Aim/scope sensitivity', 0.3, 2, 0.05, v => v.toFixed(2) + '×'],
  ['master', 'Master volume', 0, 1, 0.05, v => Math.round(v * 100) + '%'], ['sfx', 'Effects (guns, zombies)', 0, 1, 0.05, v => Math.round(v * 100) + '%'], ['music', 'Music & ambience', 0, 1, 0.05, v => Math.round(v * 100) + '%'],
];
let settingsWasPaused = false;
function setupSettings() {
  const box = $('setList'); box.innerHTML = '';
  for (const [k, label, mn, mx, st, fmt] of SLIDERS) {
    const row = document.createElement('label'); row.className = 'setrow';
    row.innerHTML = `<span>${label}</span><input type="range" min="${mn}" max="${mx}" step="${st}"><b></b>`;
    const inp = row.querySelector('input'), out = row.querySelector('b'); inp.value = SET[k]; out.textContent = fmt(+SET[k]);
    inp.oninput = () => { SET[k] = parseFloat(inp.value); out.textContent = fmt(SET[k]); applySettings(k); };
    box.appendChild(row);
  }
  const inv = document.createElement('label'); inv.className = 'setrow'; inv.innerHTML = '<span>Invert up/down</span><input type="checkbox" style="width:26px;height:26px"><b></b>';
  const cb = inv.querySelector('input'); cb.checked = SET.invertY; cb.onchange = () => { SET.invertY = cb.checked; saveSettings(); }; box.appendChild(inv);
  $('btnSetReset').onclick = () => { Object.assign(SET, { look: 1, lookY: 1, aim: 1, invertY: false, master: 0.8, sfx: 1, music: 0.7 }); saveSettings(); applySettings('master'); setupSettings(); };
  $('btnSetClose').onclick = closeSettings;
  $('btnSettingsMenu').onclick = () => openSettings(); $('btnSettingsPause').onclick = () => openSettings();
}
function applySettings(k) { sens = SET.look; if (['master', 'sfx', 'music'].includes(k)) { initAudio(); setMix({ master: SET.master, sfx: SET.sfx, music: SET.music }); if (k === 'sfx') sfx('pistol', 0.5); } saveSettings(); }
function openSettings() { $('settings').style.display = 'flex'; if (G && G.running && !G.over && !G.won) { settingsWasPaused = G.paused; G.paused = true; $('pause').style.display = 'none'; document.exitPointerLock?.(); } }
function closeSettings() { $('settings').style.display = 'none'; if (G && G.running && !G.over && !G.won) { if (settingsWasPaused) $('pause').style.display = 'flex'; else { G.paused = false; if (!isTouch) renderer.domElement.requestPointerLock?.(); } } }
function togglePause(force) {
  if (!G || G.over || G.won) return;
  if (NET.mode && G.netLive) { const show = force === true ? true : $('pause').style.display !== 'flex'; $('pause').style.display = show ? 'flex' : 'none'; if (!show && !isTouch) renderer.domElement.requestPointerLock?.(); return; } G.paused = force === true ? true : !G.paused; $('pause').style.display = G.paused ? 'flex' : 'none';
  if (!G.paused && !isTouch) renderer.domElement.requestPointerLock?.();
}
function gameOver() {
  if (G.over || G.won || isClient()) return; G.over = true; document.exitPointerLock?.();
  $('over').style.display = 'flex'; $('overTitle').textContent = 'ALL SURVIVORS DOWN'; $('overTitle').style.color = '#ff5050';
  $('overStats').innerHTML = statsHTML(); $('btnCheckpoint').style.display = G.checkpoint ? 'inline-block' : 'none'; $('btnNext').style.display = 'none';
  if (isHost()) netHostEnd(false);
}
function victory() {
  if (isClient() || G.won) return; G.won = true; document.exitPointerLock?.(); sfx('door', 1);
  CARRY = survivors.map(s => ({ primary: s.inv.primary?.id, secondary: s.inv.secondary?.id, medkit: s.inv.medkit, pills: s.inv.pills, throwable: s.inv.throwable }));
  if (isHost()) netHostEnd(true);
  playOutro(G.stage, showVictory);
}
function showVictory() {
  sfx('win', 1); $('over').style.display = 'flex'; $('overTitle').textContent = STG.winText || 'SAFE ROOM REACHED — YOU SURVIVED!'; $('overTitle').style.color = '#8dff9e';
  $('overStats').innerHTML = statsHTML(); $('btnCheckpoint').style.display = 'none';
  $('btnNext').style.display = STAGES[G.stage + 1] ? 'inline-block' : 'none'; if (STAGES[G.stage + 1]) $('btnNext').textContent = `▶ Continue: Stage ${G.stage + 1} — ${STAGES[G.stage + 1].name}`;
}
function statsHTML() {
  const t = (performance.now() - G.startT) / 1000; const p = player.stats;
  const rows = survivors.map(s => `<tr><td style="color:${s.def.color}">${s.name}${s.isPlayer ? ' ★' : ''}</td><td>${s.stats.kills}</td><td>${s.stats.specials}</td><td>${s.stats.revives}</td><td>${Math.round(s.stats.dmg)}</td><td>${s.dead ? '☠' : '✔'}</td></tr>`).join('');
  return `<p>Time ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')} · Difficulty ${DIFFICULTY[G.diff].name} · Accuracy ${p.shots ? Math.round(p.hits / p.shots * 100) : 0}% · Headshots ${p.heads}</p><table><tr><th></th><th>Kills</th><th>Specials</th><th>Revives</th><th>Dmg taken</th><th></th></tr>${rows}</table>`;
}

// ============================================================
//  MAIN LOOP
// ============================================================
let last = performance.now(); let frameCount = 0;
function survivorVisual(s, dt) {
    const v = s.vis; v.root.position.copy(s.dead && s.body ? s.body.pos : s.pos);
    v.mesh.rotation.y = Math.atan2(camera.position.x - v.root.position.x, camera.position.z - v.root.position.z);
    v.mesh.rotation.x = s.incap || s.dead ? -1.35 : s.pinnedBy ? -0.5 : 0;
    v.mesh.position.y = (s.incap || s.dead) ? 0.15 : Math.abs(Math.sin(G.time * 10 + survivors.indexOf(s))) * Math.min(1, s.vel.length() / 6) * 0.08;
    v.mat.color.setScalar(s.dead ? 0.35 : 1); s.tag.visible = !s.isPlayer; s.tag.material.color.set(s.incap ? 0xff6060 : s.pinnedBy ? 0xff9de0 : 0xffffff);
    if (s.rig && !s.isPlayer) { const _a = performance.now(); animateSurvivor(s, dt); if (G.perf) G.perf.anim = (G.perf.anim || 0) + performance.now() - _a; }
}
function zombieVisual(z, i, dt) {
    const v = z.vis; v.root.position.copy(z.pos);
    v.mesh.rotation.y = Math.atan2(camera.position.x - z.pos.x, camera.position.z - z.pos.z);
    if (!z.dead) { const sp = z.vel.length(); v.mesh.rotation.z = Math.sin(z.t * (z.d.common ? 9 : 6)) * Math.min(1, sp / 4) * 0.12 + (z.stun > 0 ? 0.3 : 0); v.mesh.position.y = Math.abs(Math.sin(z.t * 9)) * Math.min(1, sp / 5) * 0.09; v.mesh.rotation.x = z.ab.leaping ? -0.6 : 0; v.mesh.scale.y = z.crouch && z.type === 'pouncer' ? 0.8 : (z.type === 'wailer' && z.state === 'idle' ? 0.75 : 1); }
    const near = dist2(z.pos, camera.position) < GLB_LOD * GLB_LOD;
    if (near && !z.glbState && G.glbLoads < 2) { G.glbLoads++; upgradeToGLB(z, z.glbId, z.d.h); }
    if (z.glb) { z.glb.visible = near; v.mesh.visible = !near; if (near && (z.d.boss || z.d.special || ((G.frameNo + i) & 1) === 0 || dist2(z.pos, camera.position) < 400)) { const _a = performance.now(); animateZombie(z, z.d.boss || z.d.special || dist2(z.pos, camera.position) < 400 ? dt : dt * 2); if (G.perf) G.perf.anim = (G.perf.anim || 0) + performance.now() - _a; } }
}
function frame(now) {
  requestAnimationFrame(frame);
  if ((frameCount = (frameCount + 1) % 20) === 0) fitRenderer();
  let dt = Math.min(0.05, (now - last) / 1000); last = now; const rdt = dt;
  if (!G || !G.running) { renderer.clear(); renderer.render(scene, camera); return; }
  if (CINE.on && (G.won || G.over || CINE.c.mode === 'still') && !G.paused) { // frozen-world cinematic: visuals only
    G.time += dt; for (const s of survivors) survivorVisual(s, dt); zombies.forEach((z, i) => { if (!z.removed) zombieVisual(z, i, dt); });
    if (G.s3) s3Visual(dt); for (let i = 0; i < ANIMS.length; i++) ANIMS[i](dt); updateFX(dt); FX.updateFX(dt);
    cineUpdate(rdt); if (!NO_RENDER) { renderer.clear(); renderer.render(scene, camera); } return;
  }
  if (CINE.on) dt *= CINE.scale;
  if (G.paused || G.over || G.won) { renderer.clear(); renderer.render(scene, camera); if (vm.ready && !G.scope) { renderer.clearDepth(); renderer.render(vmScene, vmCam); } return; }
  G.time += dt; const _t0 = performance.now();
  if (isClient()) clientFrame(dt); else {
  updatePlayer(dt);
  G.humans = survivors.filter(s => s.human && !s.dead);
  for (const s of survivors) {
    if (s.remote) updateRemote(s, dt);
    else if (!s.isPlayer) { const _b = performance.now(); updateBot(s, dt); if (G.perf) G.perf.bot = (G.perf.bot || 0) + performance.now() - _b; }
    if (s.temp > 0 && !s.incap) s.temp = Math.max(0, s.temp - 0.27 * dt);
    if (s.incap && !s.pinnedBy) { s.incapHp -= dt * 1.0; if (s.incapHp <= 0) die(s); }
    if (s.adren > 0) s.adren -= dt;
    if (s.pinnedBy && !s.isPlayer) { s.vel.set(0, 0, 0); }
    if (!s.isPlayer && !s.remote && !s.pinnedBy && s.vel.lengthSq() < 0.01 && !s.onGround) moveBody(s, dt, 0.4);
    survivorVisual(s, dt);
  }
  // free pins whose attacker died
  for (const s of survivors) if (s.pinnedBy && (s.pinnedBy.dead || s.pinnedBy.stun > 0)) { releasePin(s.pinnedBy); }
  G.wailerNear = 0; G.glbLoads = 0; G.frameNo = (G.frameNo || 0) + 1;
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    // distance culling of idle zombies far away
    if (z.state === 'idle' && !z.dead && z.type !== 'wailer' && G.humans.every(h => dist2(z.pos, h.pos) > 3600)) { z.vis.root.visible = false; continue; }
    z.vis.root.visible = true;
    if (updateZombie(z, dt)) { worldGroup.remove(z.vis.root); if (z.tongue) worldGroup.remove(z.tongue); z.removed = true; zombies.splice(i, 1); continue; }
    zombieVisual(z, i, dt);
  }
  updateProjectiles(dt); updateHazards(dt); updateFX(dt); updateDirector(dt); for (let i = 0; i < ANIMS.length; i++) ANIMS[i](dt);
  if (isHost()) netHostTick(dt);
  }
  // pickups bob
  for (const p of pickups) { p.spr.position.y = p.baseY + Math.sin(G.time * 2 + p.pos.x) * 0.06; if (p.model) { p.model.rotation.y += dt * 0.9; p.model.position.y = p.pos.y + (p.kind === 'weapon' ? 0.75 : 0.22) + Math.sin(G.time * 2 + p.pos.x) * 0.05; } p.ring.material.opacity = 0.35 + Math.sin(G.time * 3) * 0.2; }
  // win check
  if (!isClient()) STG.winCheck();
  for (const d of doorAnims) { d.open += (d.target - d.open) * Math.min(1, dt * 2.5); d.pivot.rotation.y = d.open; }
  FX.updateFX(dt);
  updateHUD(dt); updateBeats(rdt);
  if (CINE.on) cineUpdate(rdt);
  const _t1 = performance.now(); if (!NO_RENDER) { renderer.clear(); renderer.render(scene, camera);
  if (vm.ready && !G.scope && !player.dead && !CINE.on) { renderer.clearDepth(); renderer.render(vmScene, vmCam); } }
  const _t2 = performance.now();
  G.perf = G.perf || { upd: 0, ren: 0, n: 0 }; G.perf.upd += _t1 - _t0; G.perf.ren += _t2 - _t1; G.perf.n++;
}

// ============================================================
//  ONLINE CO-OP — PeerJS (WebRTC) peer-to-peer, host-authoritative
//  host: runs the whole simulation (zombies, AI director, damage, pickups)
//  clients: predict their own movement locally, send inputs; render the world from host snapshots
// ============================================================
const NET = { mode: null, peer: null, conns: new Map(), host: null, myId: null, code: '', lobby: [], started: false, snapT: 0, inT: 0, ev: [], zmap: new Map(), lock: {}, ctr: { fire: 0, use: 0, shove: 0, reload: 0, heal: 0 }, lastSnap: 0, assign: null, names: {} };
const isHost = () => NET.mode === 'host', isClient = () => NET.mode === 'client';
const ZT = Object.keys(INFECTED);
const NET_SFX = new Set(['horde', 'roar', 'roar_long', 'door', 'alarm', 'screech', 'laugh', 'spit', 'vomit', 'tongue', 'cry', 'fire', 'door_open', 'door_close', 'radio', 'shutter', 'generator', 'ding', 'liftdoor', 'bushorn', 'busbrake']);
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const NET_TEST = /[?&]nettest/.test(location.search), NO_RENDER = /[?&]norender/.test(location.search);
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function netEv(e) { if (isHost() && G && G.netLive) NET.ev.push(e); }

// ---- transport: real PeerJS, or a BroadcastChannel fake for local testing (?nettest) ----
function fakePeer(id) {
  id = id || 'p' + Math.random().toString(36).slice(2, 8);
  const bc = new BroadcastChannel('dc-net-test'), h = {}, conns = new Map();
  const mk = (other, meta) => { const ch = {}; const c = { peer: other, metadata: meta, open: false, on(ev, f) { ch[ev] = f; if (ev === 'open' && c.open) setTimeout(f, 0); }, send(d) { bc.postMessage({ t: 'data', from: id, to: other, d }); }, close() { bc.postMessage({ t: 'close', from: id, to: other }); ch.close && ch.close(); }, _ch: ch }; return c; };
  const peer = { id, on(ev, f) { h[ev] = f; }, connect(to, o) { const c = mk(to, o && o.metadata); conns.set(to, c); bc.postMessage({ t: 'conn', from: id, to, meta: o && o.metadata }); return c; }, destroy() { bc.close(); } };
  bc.onmessage = e => { const m = e.data; if (m.to !== id) return;
    if (m.t === 'conn') { const c = mk(m.from, m.meta); conns.set(m.from, c); c.open = true; h.connection && h.connection(c); bc.postMessage({ t: 'ack', from: id, to: m.from }); }
    else if (m.t === 'ack') { const c = conns.get(m.from); if (c) { c.open = true; c._ch.open && c._ch.open(); } }
    else if (m.t === 'data') { const c = conns.get(m.from); c && c._ch.data && c._ch.data(m.d); }
    else if (m.t === 'close') { const c = conns.get(m.from); c && c._ch.close && c._ch.close(); conns.delete(m.from); } };
  setTimeout(() => h.open && h.open(id), 20); return peer;
}
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] };
function mkPeer(id) { return NET_TEST ? fakePeer(id) : (id ? new Peer(id, { config: ICE, debug: 0 }) : new Peer({ config: ICE, debug: 0 })); }
const connect = code => NET.peer.connect('dcls-' + code, { reliable: true, serialization: 'json', metadata: { name: netName(), char: menuChar() } });

// ---- lobby ----
function netName() { let n = ($('netName').value || '').trim().slice(0, 12); if (!n) n = 'Player' + ((Math.random() * 90 + 10) | 0); try { localStorage.setItem('dc_name', n); } catch (e) { } return n; }
let menuChar = () => 0;
function lobbyStatus(t, err) { $('lobbyStatus').textContent = t; $('lobbyStatus').style.color = err ? '#ff7070' : '#cfc8e0'; }
function freeChar(want) { const used = new Set(NET.lobby.map(x => x.char)); if (want != null && !used.has(want)) return want; for (let i = 0; i < 4; i++) if (!used.has(i)) return i; return -1; }
function renderLobby() {
  $('lobby').style.display = 'flex'; $('lobbyCode').textContent = NET.code || '····';
  $('lobbyList').innerHTML = NET.lobby.map(p => { const d = SURVIVORS[p.char] || SURVIVORS[0]; return `<div class="lp"><img src="assets/sprites/${d.sprite}.png"><b style="color:${d.color}">${d.name}</b><span>${p.name}${p.id === NET.myId ? ' (you)' : ''}${p.id === 'host' ? ' ★' : ''}</span></div>`; }).join('') + (NET.lobby.length < 4 ? `<div class="lp empty">${4 - NET.lobby.length} slot(s) left — bots fill empty slots</div>` : '');
  $('lobbyPick').innerHTML = SURVIVORS.map((d, i) => { const me = NET.lobby.find(p => p.id === NET.myId); const taken = NET.lobby.some(p => p.char === i && p !== me); return `<button class="lpick${me && me.char === i ? ' sel' : ''}" data-i="${i}" ${taken ? 'disabled' : ''}><img src="assets/sprites/${d.sprite}.png">${d.name}</button>`; }).join('');
  $('lobbyPick').querySelectorAll('button').forEach(b => b.onclick = () => { const i = +b.dataset.i; if (isHost()) { const me = NET.lobby.find(p => p.id === 'host'); me.char = i; netBroadcastLobby(); } else NET.host && NET.host.send({ t: 'pick', char: i }); });
  $('lobbyStart').style.display = isHost() ? 'inline-block' : 'none';
  $('lobbyWait').style.display = isHost() ? 'none' : 'block';
}
function netBroadcastLobby() { const list = NET.lobby.map(p => ({ id: p.id, name: p.name, char: p.char })); for (const c of NET.conns.values()) c.send({ t: 'lobby', list, you: c.peer }); renderLobby(); }
function netHost() {
  if (NET.peer) return; const code = Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[(Math.random() * 23) | 0]).join('');
  NET.mode = 'host'; NET.code = code; NET.myId = 'host'; NET.lobby = [{ id: 'host', name: netName(), char: menuChar() }];
  lobbyStatus('Creating room…'); renderLobby();
  NET.peer = mkPeer('dcls-' + code);
  NET.peer.on('open', () => { lobbyStatus('Room ready — tell your friends the code!'); renderLobby(); });
  NET.peer.on('disconnected', () => { try { NET.peer.reconnect(); } catch (e) { } });
  NET.peer.on('error', e => { if (e.type === 'unavailable-id') { NET.peer.destroy(); NET.peer = null; NET.mode = null; netHost(); } else lobbyStatus('Network error: ' + (e.type || e.message || e), true); });
  NET.peer.on('connection', c => {
    c.on('open', () => {
      if (NET.conns.has(c.peer)) return;
      if (NET.started) { c.send({ t: 'refuse', msg: 'That game has already started — ask the host to restart.' }); setTimeout(() => c.close(), 400); return; }
      if (NET.lobby.length >= 4) { c.send({ t: 'refuse', msg: 'Room is full (4 players).' }); setTimeout(() => c.close(), 400); return; }
      const m = c.metadata || {}; NET.conns.set(c.peer, c); NET.lobby.push({ id: c.peer, name: String(m.name || 'Friend').slice(0, 12), char: freeChar(m.char) });
      sfx('ui', 0.6); lobbyStatus(`${m.name || 'A friend'} joined!`); netBroadcastLobby();
    });
    c.on('data', d => netHostRecv(c.peer, d)); c.on('close', () => netHostDrop(c.peer)); c.on('error', () => netHostDrop(c.peer));
  });
}
function netJoin(code) {
  code = (code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); if (code.length !== 4) { lobbyStatus('Enter the 4-letter room code', true); $('lobby').style.display = 'flex'; return; }
  if (NET.peer) { try { NET.peer.destroy(); } catch (e) { } }
  NET.mode = 'client'; NET.code = code; NET.lobby = []; lobbyStatus('Connecting to room ' + code + '…'); renderLobby();
  NET.peer = mkPeer();
  NET.peer.on('open', id => { NET.myId = id; const c = connect(code); NET.host = c;
    const to = setTimeout(() => { if (!NET.lobby.length) lobbyStatus('Could not reach room ' + code + '. Check the code — or try the same Wi-Fi.', true); }, 12000);
    c.on('open', () => { lobbyStatus('Connected! Waiting for the host to start…'); });
    c.on('data', d => { clearTimeout(to); netClientRecv(d); }); c.on('close', () => netLost()); c.on('error', () => netLost()); });
  NET.peer.on('error', e => lobbyStatus(e.type === 'peer-unavailable' ? `Room ${code} not found.` : 'Network error: ' + (e.type || e), true));
}
window.addEventListener('pagehide', () => { try { if (isClient() && NET.host) NET.host.send({ t: 'bye' }); if (isHost()) for (const c of NET.conns.values()) c.close(); } catch (e) { } });
function netLeave() { try { if (isClient() && NET.host) NET.host.send({ t: 'bye' }); } catch (e) { } try { NET.peer && NET.peer.destroy(); } catch (e) { } location.reload(); }
function netLost() { if (!NET.mode) return; if (G && G.running) { G.over = true; $('over').style.display = 'flex'; $('overTitle').textContent = 'HOST LEFT THE GAME'; $('overTitle').style.color = '#ff9a3a'; $('overStats').innerHTML = ''; ['btnRetry', 'btnNext', 'btnCheckpoint'].forEach(b => $(b).style.display = 'none'); $('netWait').style.display = 'none'; } else lobbyStatus('Disconnected from host.', true); }

// ---- starting a game (host decides seed/stage/difficulty/characters) ----
function netStartGame(stage, diff, cp = 0, carry = null) {
  const assign = {}, names = {}; NET.lobby.forEach(p => { assign[p.id] = p.char; names[p.char] = p.name; });
  const m = { t: 'start', seed: (Math.random() * 2 ** 31) | 0, stage, diff, cp, carry, assign, names };
  for (const c of NET.conns.values()) c.send(m); netLaunch(m);
}
function netLaunch(m) {
  NET.started = true; NET.assign = m.assign; NET.names = m.names; NET.zmap.clear(); NET.ev.length = 0; NET.lock = {};
  $('lobby').style.display = 'none'; $('over').style.display = 'none'; initAudio(); if (isTouch) setupTouchOnce();
  newGame(m.assign[NET.myId], m.diff, m.cp, m.stage, m.carry, m.seed);
}
function netAfterNewGame() {
  G.netLive = true; NET.snapT = 0; NET.inT = 0;
  for (const [id, ch] of Object.entries(NET.assign)) { const s = survivors[ch]; if (!s) continue; s.netName = NET.names[ch]; if (s === player) continue; if (isHost()) { s.remote = id; s.human = true; s.net = null; } }
  if (isClient()) survivors.forEach(s => { if (s !== player) s.proxy = true; });
  survivors.forEach(s => { if (s.netName && !s.isPlayer) retag(s, `${s.name} · ${s.netName}`); });
  buildTeamHUD(); $('netBadge').style.display = 'block'; $('netBadge').textContent = (isHost() ? 'HOST · ' : 'ONLINE · ') + 'Room ' + NET.code;
}
function retag(s, text) { s.tag.material.map = canvasTex(320, 64, (g, w, h) => { g.font = 'bold 30px system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(text, w / 2, 44); g.fillStyle = s.def.color; g.fillText(text, w / 2, 44); }); s.tag.scale.set(1.5, 0.3, 1); s.tag.material.needsUpdate = true; }

// ================= HOST SIDE =================
function netHostRecv(id, d) {
  if (d.t === 'pick' && !NET.started) { const e = NET.lobby.find(x => x.id === id); if (e && !NET.lobby.some(x => x !== e && x.char === d.char)) { e.char = d.char; netBroadcastLobby(); } }
  else if (d.t === 'bye') netHostDrop(id);
  else if (d.t === 'in' && G && G.netLive) { const s = survivors.find(x => x.remote === id); if (s) { s.net = d; s.netT = G.time; s.netRT = performance.now(); } }
}
function netHostDrop(id) {
  if (!NET.conns.has(id)) return; NET.conns.delete(id);
  const i = NET.lobby.findIndex(x => x.id === id); const name = i >= 0 ? NET.lobby[i].name : 'A player'; if (i >= 0) NET.lobby.splice(i, 1);
  if (!NET.started) { netBroadcastLobby(); return; }
  const s = survivors.find(x => x.remote === id); if (s && G && G.running) { s.remote = null; s.human = false; s.net = null; s.netName = null; retag(s, s.name); callout(`${name} left — a bot took over ${s.name}`, '#ffd34d'); }
}
// a remote human's survivor, driven by their inputs (movement is theirs, everything else is simulated here)
function updateRemote(s, dt) {
  const I = s.net; if (!I || s.dead) return;
  if (!s.pinnedBy && !s.incap) { _nv.set(I.x, I.y, I.z); if (s.pos.distanceToSquared(_nv) > 9) s.pos.copy(_nv); else s.pos.lerp(_nv, Math.min(1, dt * 18)); s.vel.set(I.vx, 0, I.vz); s.onGround = !!I.g; }
  else s.vel.set(0, 0, 0);
  s.yaw = I.yaw; s.pitch = I.pitch; s.zoomNet = !!I.zm;
  if (I.slot && s.inv[I.slot] && s.slot !== I.slot && !s.incap) { if (s.healTarget) cancelHeal(s); s.lastSlot = s.slot; s.slot = I.slot; s.reloadT = 0; s.healT = 0; s.fireCd = Math.max(s.fireCd, 0.3); }
  const first = I.fn !== s.nFire; s.nFire = I.fn;
  const pinned = !!s.pinnedBy;
  if (s.incap) { if ((I.f || first) && s.inv.secondary && !WEAPONS[s.inv.secondary.id].melee) { s.slot = 'secondary'; useWeapon(s, dt, true, first); } }
  else if (!pinned) useWeapon(s, dt, !!I.f || first, first);
  if (I.sn !== s.nShove) { if (s.nShove !== undefined && !s.incap && !pinned) shove(s); s.nShove = I.sn; }
  if (I.rn !== s.nReload) { if (s.nReload !== undefined) startReload(s); s.nReload = I.rn; }
  s.shoveCd -= dt; s.shoveFatigue = Math.max(0, s.shoveFatigue - dt * 0.8);
  const usePress = I.un !== s.nUse; s.nUse = I.un; const healTap = I.hn !== s.nHeal && s.nHeal !== undefined; s.nHeal = I.hn;
  const use = (!!I.u || usePress) && !s.incap && !pinned;
  handleUse(s, dt, use, usePress && use, healTap && !s.incap && !pinned);
}
const _nv = new THREE.Vector3();
function invPack(s) { const it = x => x ? [x.id, x.mag ?? 0, x.reserve ?? 0, x.fuel ?? 0] : 0; return { p: it(s.inv.primary), s: it(s.inv.secondary), t: s.inv.throwable || 0, m: s.inv.medkit || 0, pl: s.inv.pills || 0, up: s.upgrade || 0, ua: s.upgradeAmmo || 0 }; }
function zFlags(z) { return (z.dead ? 1 : 0) | (z.state === 'idle' ? 2 : 0) | (G.time - (z.atkT || -9) < 0.4 ? 4 : 0) | (z.climb ? 8 : 0) | (z.ab.leaping ? 16 : 0) | (z.pinning ? 32 : 0) | ((z.ab.charging || (z.ab.act && z.ab.act.kind === 'charge')) ? 64 : 0) | (z.stun > 0 ? 128 : 0) | (z.burn > 0 ? 256 : 0) | (z.flash > 0 ? 512 : 0); }
function zSpecial(z) { if (zAI(z) === 'juggernaut' && z.ab.throwT > 0) return [1, r2(1 - z.ab.throwT / 1.0)]; if (zAI(z) === 'abomination' && z.ab.act) { const a = z.ab.act; const k = a.kind === 'slam' ? 2 : a.kind === 'throw' ? 1 : a.kind === 'summon' ? 3 : 0; return [k, r2(a.kind === 'slam' ? a.t / 1.3 : a.t / 0.9)]; } return [0, 0]; }
function netHostTick(dt) {
  if (!G.netLive || !NET.conns.size) { NET.ev.length = 0; return; }
  for (const s of survivors) if (s.remote && s.netRT !== undefined && performance.now() - s.netRT > 10000) { const id = s.remote; try { NET.conns.get(id)?.close(); } catch (e) { } netHostDrop(id); }
  NET.snapT -= dt; if (NET.snapT > 0) return; NET.snapT = 1 / 15;
  const sv = survivors.map(s => [r2(s.pos.x), r2(s.pos.y), r2(s.pos.z), r3(s.yaw), r3(s.pitch), Math.round(s.hp), Math.round(s.temp),
    (s.incap ? 1 : 0) | (s.dead ? 2 : 0) | (s.pinnedBy ? 4 : 0) | (s.beingHealed ? 8 : 0) | (s.reloadT > 0 ? 16 : 0) | (s.adren > 0 ? 32 : 0) | (s.biled > 0 ? 64 : 0),
    s.slot, s.inv.primary ? s.inv.primary.id : 0, s.inv.secondary ? s.inv.secondary.id : 0, s.shotN || 0, s.shoveN || 0, s.healTarget ? survivors.indexOf(s.healTarget) : -1, r2(s.healT || 0), Math.round(s.incapHp || 0), s.incapCount || 0, r2(s.vel.x), r2(s.vel.z),
    s.pinnedBy && s.pinnedBy.nid ? s.pinnedBy.nid : 0, s.beingHealed ? survivors.indexOf(s.beingHealed) : -1]);
  const s2 = G.s2;
  const g = { o: $('objective').textContent, ob: G.obj ? [r2(G.obj.x), r2(G.obj.y), r2(G.obj.z)] : 0, b: G.boss && !G.boss.dead ? [G.boss.nid, Math.round(G.boss.hp), Math.round(G.boss.maxHp)] : 0,
    it: interactables.map(i => i.done ? 1 : 0).join(''), k: G.kills, fin: G.finale ? 1 : 0, ch: G.checkpoint || 0, gate: typeof gate !== 'undefined' && gate && gate.open ? 1 : 0,
    ph: s2 ? s2.phase : 0, sh: s2 ? s2.shutters.map(x => r2(x.prog)) : 0, ro: s2 && s2.roofOpen ? 1 : 0, ct: s2 && s2.chopper ? r2(s2.chopper.t) : -1, st: STG.net ? STG.net.pack() : 0 };
  const pr = projectiles.map(p => [p.kind, r2(p.pos.x), r2(p.pos.y), r2(p.pos.z)]);
  const ev = NET.ev.splice(0);
  for (const [id, c] of NET.conns) {
    const me = survivors.find(x => x.remote === id); const ctr = me ? me.pos : player.pos;
    const zs = []; for (const z of zombies) { if (z.removed) continue; if (!z.d.boss && dist2(z.pos, ctr) > 5600) continue; const [sc, spv] = zSpecial(z);
      zs.push([z.nid, ZT.indexOf(z.type), r2(z.pos.x), r2(z.pos.y), r2(z.pos.z), r2(z.vel.x), r2(z.vel.z), zFlags(z), z.target && z.target.def ? survivors.indexOf(z.target) : -1, sc, spv]); }
    try { c.send({ t: 's', sv, g, z: zs, pr, ev, inv: me ? invPack(me) : 0, tm: r2(G.time) }); } catch (e) { }
  }
}
function netHostEnd(won) { netEv({ e: 'end', won, title: $('overTitle').textContent, col: $('overTitle').style.color, stats: $('overStats').innerHTML, next: won && STAGES[G.stage + 1] ? 1 : 0 }); NET.snapT = 0; netHostTick(0); }

// ================= CLIENT SIDE =================
function netClientRecv(d) {
  if (d.t === 'lobby') { NET.lobby = d.list; NET.myId = d.you; renderLobby(); }
  else if (d.t === 'refuse') { lobbyStatus(d.msg, true); }
  else if (d.t === 'start') netLaunch(d);
  else if (d.t === 's' && G && G.netLive) netClientSnap(d);
}
function netClientSnap(m) {
  NET.lastSnap = performance.now();
  for (const e of m.ev) netClientEvent(e);
  // zombies
  for (const a of m.z) {
    const [nid, ti, x, y, z, vx, vz, fl, tg, sc, spv] = a; let zb = NET.zmap.get(nid);
    if (!zb) { if (fl & 1) continue; zb = spawnZombie(ZT[ti], x, z, { y, state: fl & 2 ? 'idle' : 'chase', quiet: true }); if (!zb) continue; zb.proxy = true; zb.nid = nid; zb.nt = new THREE.Vector3(x, y, z); NET.zmap.set(nid, zb); }
    zb.nt.set(x, y, z); zb.vel.set(vx, 0, vz); zb.netSeen = G.time; zb.state = fl & 2 ? 'idle' : 'chase';
    if (fl & 4 && G.time - (zb.atkT || -9) > 0.4) zb.atkT = G.time;
    zb.climb = fl & 8 ? (zb.climb || {}) : null; zb.ab.leaping = !!(fl & 16); zb.pinning = fl & 32 ? (zb.pinning || {}) : null; zb.ab.charging = !!(fl & 64); zb.stun = fl & 128 ? 0.2 : 0; zb.burn = fl & 256 ? 0.2 : 0; if (fl & 512) zb.flash = 0.1;
    zb.target = tg >= 0 ? survivors[tg] : null;
    if (zAI(zb) === 'juggernaut') zb.ab.throwT = sc === 1 ? (1 - spv) * 1.0 : 0;
    if (zAI(zb) === 'abomination') zb.ab.act = sc ? { kind: sc === 2 ? 'slam' : sc === 1 ? 'throw' : 'summon', t: spv * (sc === 2 ? 1.3 : 0.9) } : null;
    if ((fl & 1) && !zb.dead) { zb.dead = true; zb.deathT = 0; releasePin(zb); if (dist2(zb.pos, player.pos) < 900) sfx('zdeath', 0.15 + (zb.d.special ? 0.3 : 0)); spawnPuff(new THREE.Vector3(zb.pos.x, zb.pos.y + zb.d.h * 0.5, zb.pos.z), zb.d.common ? 0x6a8a3a : 0x8a3a6a, 4); }
  }
  for (const [nid, zb] of NET.zmap) if (G.time - zb.netSeen > 1.0 && !zb.dead) { zb.removed = true; worldGroup.remove(zb.vis.root); zombies.splice(zombies.indexOf(zb), 1); NET.zmap.delete(nid); }
  // survivors
  m.sv.forEach((a, i) => { const s = survivors[i]; if (s) netApplySurv(s, a, s === player); });
  if (m.inv) netApplyInv(m.inv);
  // world state
  const g = m.g; $('objective').textContent = g.o; G.obj = g.ob ? new THREE.Vector3(g.ob[0], g.ob[1], g.ob[2]) : null;
  G.boss = g.b ? NET.zmap.get(g.b[0]) || null : null; if (G.boss) { G.boss.hp = g.b[1]; G.boss.maxHp = g.b[2]; }
  interactables.forEach((it, i) => { const dn = g.it[i] === '1'; if (dn && !it.done && it.light) it.light.material.color.set(0x30ff60); it.done = dn; });
  G.kills = g.k; G.finale = !!g.fin; G.checkpoint = g.ch; if (g.st && STG.net) STG.net.apply(g.st);
  if (g.gate && typeof gate !== 'undefined' && gate && !gate.open) openGate();
  const s2 = G.s2; if (s2 && g.sh) {
    s2.phase = g.ph; g.sh.forEach((p, i) => { const sh = s2.shutters[i]; if (!sh) return; sh.prog = p; sh.mesh.scale.y = Math.max(0.02, p); sh.col.disabled = p < 0.55; sh.lamp.material.color.set(p > 0.98 ? 0x30ff60 : p > 0.02 ? 0xffc030 : 0xff3030); });
    if (s2.phase >= 3) s2.radioLamp.material.color.set(0x30ff60);
    if (g.ro && !s2.roofOpen) { s2.roofOpen = true; s2.roofDoorCol.disabled = true; s2.roofDoorCol.mesh.visible = false; }
    if (g.ct >= 0) { if (!s2.chopper) { s2.chopper = { g: mallProp('m_helicopter', 0, 40, -150, Math.PI, { h: 4.4, rot: -Math.PI / 2, lod: false, onGLB: (hd, inner, sz) => rotorFX(hd, sz) }, chopperModel), t: g.ct }; } s2.chopper.netT = g.ct; }
  }
  // projectiles (visual only)
  netProjVisuals(m.pr);
}
const projPool = [];
function netProjVisuals(pr) {
  for (let i = 0; i < Math.max(pr.length, projPool.length); i++) {
    let m = projPool[i]; const p = pr[i];
    if (!p) { if (m) m.visible = false; continue; }
    if (!m) { m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshLambertMaterial({ color: 0x556b2f })); projPool.push(m); worldGroup.add(m); }
    if (!m.parent) worldGroup.add(m);
    m.visible = true; m.position.set(p[1], p[2], p[3]); const k = p[0]; m.scale.setScalar(k === 'rock' ? 4 : 1); m.material.color.set(k === 'rock' ? 0x7a6e66 : k === 'acid' ? 0x9cff3a : k === 'molotov' ? 0xff8a2a : k === 'pipebomb' ? 0xd03030 : 0x556b2f);
    if (k === 'molotov' && Math.random() < 0.5) FX.flame(m.position.clone(), 0.5, 1);
  }
}
function netApplySurv(s, a, me) {
  const [x, y, z, yaw, pitch, hp, tmp, fl, slot, pid, sid, shotN, shoveN, ht, healT, incapHp, incapCount, vx, vz, pinNid, bhIdx] = a;
  const prev = s.hp + s.temp, wasDead = s.dead, wasBiled = s.biled > 0;
  s.hp = hp; s.temp = tmp; s.incap = !!(fl & 1); s.dead = !!(fl & 2); s.adren = fl & 32 ? 1 : 0; s.biled = fl & 64 ? 1 : 0; s.healT = healT; s.healTarget = ht >= 0 ? survivors[ht] : null; s.incapHp = incapHp; s.incapCount = incapCount;
  s.pinnedBy = fl & 4 ? (NET.zmap.get(pinNid) || s.pinnedBy || { fake: true, dead: false, stun: 0, type: 'pouncer' }) : null;
  s.beingHealed = fl & 8 ? (survivors[bhIdx] || true) : null;
  if (s.dead && !wasDead) s.body = { pos: new THREE.Vector3(x, y, z) }; if (!s.dead) s.body = null;
  if (me) {
    if (s.hp + s.temp < prev - 0.5 && !s.dead) { s.hurtT = 0.4; sfx('hurt', 0.5); let nz = null, nd = 16; for (const o of zombies) { if (o.dead) continue; const d2 = dist2(o.pos, s.pos); if (d2 < nd) { nd = d2; nz = o; } } if (nz) damageIndicator(nz.pos); }
    if (s.biled && !wasBiled) $('bile').style.opacity = 1;
    if (s.pinnedBy || s.dead || (s.incap && s.pos.distanceToSquared(_nv.set(x, y, z)) > 4)) s.pos.set(x, y, z);
    if (s.incap && player.slot !== 'secondary' && s.inv.secondary) { player.slot = 'secondary'; updateViewmodel(); }
    return;
  }
  s.nt = s.nt || new THREE.Vector3(); s.nt.set(x, y, z); s.yaw = yaw; s.pitch = pitch; s.vel.set(vx, 0, vz);
  s.slot = slot;
  if (pid) { if (!s.inv.primary || s.inv.primary.id !== pid) s.inv.primary = { id: pid, mag: 1, reserve: 0 }; } else s.inv.primary = null;
  if (sid) { if (!s.inv.secondary || s.inv.secondary.id !== sid) s.inv.secondary = { id: sid, mag: 1, reserve: 0 }; }
  if (shotN !== s.shotN) { if (s.shotN !== undefined) { s.shotT = G.time; const w = curWeapon(s); if (w) { if (!w.melee) botMuzzle(s, w); sfx(w.snd, clamp(1 - Math.sqrt(dist2(s.pos, player.pos)) / 40, 0, w.melee ? 0.2 : 0.45), rand(0.95, 1.05)); } } s.shotN = shotN; }
  if (shoveN !== s.shoveN) { if (s.shoveN !== undefined) s.shoveT = G.time; s.shoveN = shoveN; }
  s.reloadT = fl & 16 ? 1 : 0;
}
function netApplyInv(inv) {
  const me = player; let changed = false; const firing = G.time - (me.shotT || -9) < 0.6 || me.reloadT > 0;
  for (const [k, slot] of [['p', 'primary'], ['s', 'secondary']]) {
    if ((NET.lock[slot] || 0) > G.time) continue;
    const a = inv[k]; const cur = me.inv[slot];
    if (!a) { if (cur) { me.inv[slot] = null; changed = true; } continue; }
    if (!cur || cur.id !== a[0]) { me.inv[slot] = { id: a[0], mag: a[1], reserve: a[2], fuel: a[3] }; changed = true; }
    else if (!(firing && me.slot === slot)) { cur.mag = a[1]; cur.reserve = a[2]; cur.fuel = a[3]; }
  }
  for (const [k, slot] of [['t', 'throwable'], ['m', 'medkit'], ['pl', 'pills']]) { if ((NET.lock[slot] || 0) > G.time) continue; const v = inv[k] || null; if (me.inv[slot] !== v) { me.inv[slot] = v; changed = true; } }
  me.upgrade = inv.up || null; me.upgradeAmmo = inv.ua || 0;
  if (!me.inv[me.slot] && !me.incap) { me.slot = me.inv.primary ? 'primary' : 'secondary'; changed = true; }
  if (changed) { setGunMesh(me); updateViewmodel(); }
}
function netClientEvent(e) {
  switch (e.e) {
    case 'call': callout(e.txt, e.c, true); break;
    case 'sfx': sfx(e.n, e.v, e.r); break;
    case 'boom': { const p = new THREE.Vector3(e.x, e.y, e.z); FX.explosionFX(p, e.R); expLight.position.set(e.x, e.y + 1.5, e.z); expLight.intensity = 90; const d = Math.sqrt(dist2(p, player.pos)); sfx('explosion', clamp(1.1 - d / 60, 0.15, 1)); shake(clamp(0.7 - d / 40, 0, 0.6)); break; }
    case 'haz': addHazard(e.k, e.x, e.z, e.r, e.l, null, e.y); break;
    case 'padd': if (!pickups.some(p => p.nid === e.nid)) addPickup(e.kind, e.id, e.x, e.z, { y: e.y, infinite: e.inf, nid: e.nid }); break;
    case 'pdel': { const p = pickups.find(q => q.nid === e.nid); if (p) removePickup(p); break; }
    case 'barrel': { const b = barrels.find(q => q.bid === e.bid); if (b) { b.dead = true; worldGroup.remove(b.obj); barrels.splice(barrels.indexOf(b), 1); } break; }
    case 'door': if (e.w === 'end' && typeof endDoor !== 'undefined' && endDoor) { endDoor.col.disabled = true; openDoor(endDoor, 1); } break;
    case 'end': netClientEnd(e); break;
    case 'beat': beat(e.k, true); break;
    case 'boss': bossReveal(null, e.k); break;
    case 'st': STG.net?.event?.(e); break;
  }
}
function netClientEnd(e) {
  G[e.won ? 'won' : 'over'] = true; document.exitPointerLock?.();
  if (e.won) { playOutro(G.stage, () => netClientEndShow(e)); return; } netClientEndShow(e);
}
function netClientEndShow(e) {
  if (e.won) sfx('win', 1);
  $('over').style.display = 'flex'; $('overTitle').textContent = e.title; $('overTitle').style.color = e.col; $('overStats').innerHTML = e.stats;
  ['btnRetry', 'btnNext', 'btnCheckpoint'].forEach(b => $(b).style.display = 'none'); $('netWait').style.display = 'block';
}
// client inputs → host (20 Hz; taps are counters so none are lost)
function netClientSend(dt) {
  NET.inT -= dt; if (NET.inT > 0 || !NET.host) return; NET.inT = 1 / 20; const s = player, C = NET.ctr;
  try { NET.host.send({ t: 'in', x: r2(s.pos.x), y: r2(s.pos.y), z: r2(s.pos.z), vx: r2(s.vel.x), vz: r2(s.vel.z), g: s.onGround ? 1 : 0, yaw: r3(s.yaw), pitch: r3(s.pitch), slot: s.slot, f: NET.fireHeld ? 1 : 0, fn: C.fire, un: C.use, u: NET.useHeld ? 1 : 0, sn: C.shove, rn: C.reload, hn: C.heal, zm: G.zoom ? 1 : 0 }); } catch (e) { }
  if (performance.now() - NET.lastSnap > 6000 && NET.lastSnap) { $('objective').textContent = '⚠ Connection to host is unstable…'; if (performance.now() - NET.lastSnap > 25000 && !G.over) netLost(); }
}
// the client's frame: own movement + camera locally; everything else is a replay of host snapshots
function clientFrame(dt) {
  updatePlayer(dt);
  for (const s of survivors) {
    if (s !== player && s.nt && !s.dead) { if (s.pos.distanceToSquared(s.nt) > 16) s.pos.copy(s.nt); else s.pos.lerp(s.nt, Math.min(1, dt * 12)); }
    survivorVisual(s, dt);
  }
  G.glbLoads = 0; G.frameNo = (G.frameNo || 0) + 1;
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i]; z.t += dt; z.flash -= dt;
    if (z.dead) { z.deathT += dt; z.vis.mesh.rotation.x = -Math.min(1.45, z.deathT * 5); z.vis.mat.opacity = 1 - z.deathT / 1.6; z.vis.mat.transparent = true; if (z.glb) z.glb.visible = z.deathT < 1.6; if (z.deathT > 1.6) { worldGroup.remove(z.vis.root); z.removed = true; zombies.splice(i, 1); NET.zmap.delete(z.nid); continue; } }
    else if (z.nt) { if (z.pos.distanceToSquared(z.nt) > 25) z.pos.copy(z.nt); else z.pos.lerp(z.nt, Math.min(1, dt * 10)); }
    if (z.burn > 0 && Math.random() < dt * 30 && dist2(z.pos, camera.position) < 1600) FX.flame(new THREE.Vector3(z.pos.x + rand(-0.3, 0.3), z.pos.y + rand(0.2, z.d.h * 0.8), z.pos.z + rand(-0.3, 0.3)), 0.8, 1.5);
    z.vis.mat.color.setRGB(z.flash > 0 ? 1 : (z.d.common ? 0.82 : 0.95), z.flash > 0 ? 0.35 : (z.d.common ? 0.82 : 0.95), z.flash > 0 ? 0.35 : (z.d.common ? 0.82 : 0.95));
    zombieVisual(z, i, dt);
  }
  // chopper flight replay
  const s2 = G.s2; if (s2 && s2.chopper) { const h = s2.chopper; h.t = h.netT !== undefined ? Math.max(h.t + dt, h.netT) : h.t + dt; h.netT = undefined; const k = Math.min(1, h.t / 11), e = 1 - Math.pow(1 - k, 3); h.g.position.set(Math.sin(h.t * 0.4) * 2 * (1 - k), 40 + (M.ROOF + 0.05 - 40) * e, -150 + (-61 + 150) * e); h.g.traverse(o => { if (o.userData.rotor) { o.userData.rotor.rotation.y += dt * 30; if (o.userData.tail) o.userData.tail.rotation.x += dt * 40; } if (o.userData.beacon) o.userData.beacon.visible = (G.time * 2.5 % 1) < 0.25; }); if (k >= 1 && Math.random() < dt * 20) FX.smokePuff(new THREE.Vector3(rand(-6, 6), M.ROOF + 0.3, -61 + rand(-6, 6)), 1.2, 0xc8c0b0); }
  if (s2) for (const sh of s2.shutters) sh.mesh.position.z *= 0.8;
  if (G.s3) s3Visual(dt);
  updateHazards(dt); updateFX(dt); for (let i = 0; i < ANIMS.length; i++) ANIMS[i](dt);
  netClientSend(dt);
}

// ============================================================
//  MENU
// ============================================================
async function boot() {
  $('loading').style.display = 'flex';
  await preloadSprites();
  $('loading').style.display = 'none'; $('menu').style.display = 'flex';
  modelListP.then(() => { Object.keys(WCFG).forEach(id => weaponProto(id)); Object.keys(ICFG).forEach(id => itemProto(id)); });
  const cs = $('chars'); let charIdx = 0, diff = 'normal', stageSel = 1;
  SURVIVORS.forEach((s, i) => { const b = document.createElement('button'); b.className = 'char' + (i === 0 ? ' sel' : ''); b.innerHTML = `<img src="assets/sprites/${s.sprite}.png"><b style="color:${s.color}">${s.name}</b><small>${s.role}</small>`; b.onclick = () => { charIdx = i; [...cs.children].forEach(c => c.classList.remove('sel')); b.classList.add('sel'); sfx('ui', 0.4); }; cs.appendChild(b); });
  document.querySelectorAll('.diff:not(.stage)').forEach(b => b.onclick = () => { diff = b.dataset.d; document.querySelectorAll('.diff:not(.stage)').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); });
  $('btnFull').onclick = () => toggleFullscreen();
  document.querySelectorAll('.stage').forEach(b => b.onclick = () => { stageSel = +b.dataset.s; document.querySelectorAll('.stage').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); sfx('ui', 0.4); });
  $('btnPlay').onclick = () => { initAudio(); if (isTouch) setupTouchOnce(); newGame(charIdx, diff, 0, stageSel); };
  $('btnResume').onclick = () => togglePause();
  $('btnQuit').onclick = () => location.reload();
  $('btnRetry').onclick = () => isHost() ? netStartGame(G.stage, G.diff, 0, null) : newGame(G.charIdx, G.diff, 0, G.stage);
  $('btnNext').onclick = () => isHost() ? netStartGame(G.stage + 1, G.diff, 0, CARRY) : newGame(G.charIdx, G.diff, 0, G.stage + 1, CARRY);
  $('btnCheckpoint').onclick = () => isHost() ? netStartGame(G.stage, G.diff, G.checkpoint, null) : newGame(G.charIdx, G.diff, G.checkpoint, G.stage);
  // online co-op menu
  menuChar = () => charIdx; try { $('netName').value = localStorage.getItem('dc_name') || ''; } catch (e) { }
  $('btnHost').onclick = () => { initAudio(); netHost(); }; $('btnJoin').onclick = () => { initAudio(); netJoin($('netCode').value); };
  $('lobbyStart').onclick = () => { if (isHost()) netStartGame(stageSel, diff, 0, null); }; $('lobbyLeave').onclick = () => netLeave();
  { const q = new URLSearchParams(location.search).get('room'); if (q) { $('netCode').value = q; } }
  $('lobbyShare').onclick = () => { const url = location.origin + location.pathname + '?room=' + NET.code; if (navigator.share) navigator.share({ title: 'Dead Cute: Last Stand', text: `Join my zombie squad! Room ${NET.code}`, url }).catch(() => { }); else navigator.clipboard?.writeText(url).then(() => lobbyStatus('Invite link copied!')); };
  $('btnMenu').onclick = () => location.reload();
  setupSettings();
  // slot taps
  ['primary', 'secondary', 'throwable', 'medkit', 'pills'].forEach((sl, i) => { const el = $('slot' + i); const f = e => { e.preventDefault(); e.stopPropagation(); selectSlot(sl); }; el.addEventListener('touchstart', f, { passive: false }); el.addEventListener('click', f); });
  // a calm menu backdrop
  buildLevel(); camera.position.set(0, 2.2, -30); camera.lookAt(0, 2, -60);
  ['walker_m', 'walker_f', 'bloater', 'juggernaut', 'pouncer'].forEach((t, i) => { const d = INFECTED[t]; const v = makeBillboard(d.sprite, d.h, 0.9); v.root.position.set(-6 + i * 3, 0, -45 - (i % 2) * 3); v.mesh.lookAt(camera.position.x, 0, camera.position.z); });
  requestAnimationFrame(frame);
}
let touchSetup = false; function setupTouchOnce() { if (!touchSetup) { touchSetup = true; setupTouch(); } }
window.__game = { incapacitate, get s3() { return G.s3; }, get cine() { return CINE; }, playOutro, bossReveal, get pickups() { return pickups; }, get projectiles() { return projectiles; }, NET, netHost: () => netHost(), netJoin: c => netJoin(c), netStartGame: (...a) => netStartGame(...a), fire: (sh, o, d) => fireHitscan(sh, o, d, curWeapon(sh)), testFire: () => addHazard('fire', player.pos.x, player.pos.z - 7, 3.6, 9, player), testBoom: () => explode(player.pos.x + 2, 0.3, player.pos.z - 12, 5, 0, player), get G() { return G; }, get player() { return player; }, survivors, zombies, spawnZombie: (...a) => spawnZombie(...a), newGame: (...a) => newGame(...a), giveWeapon: (...a) => giveWeapon(...a), get STG() { return STG; }, NAV, colliders, interactables, keys, input, groundAt: (...a) => groundAt(...a), tryMantle: (...a) => tryMantle(...a), roomOf: p => roomOf(p), navGoal: (e, g) => navGoal(e, g), tryGLB: id => tryGLB(id), drawMinimap: () => drawMinimap(), victory: () => victory() };
boot();
