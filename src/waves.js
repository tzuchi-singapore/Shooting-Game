// ===== DEAD CUTE: ZOMBIE WAVES — top-down roguelike wave shooter =====
// Reuses the Dead Cute: Last Stand Tripo models (assets/models), rig, FX and audio.
import * as THREE from '../lib/three.module.min.js';
import { GLTFLoader } from '../lib/GLTFLoader.js';
import * as SkeletonUtils from '../lib/SkeletonUtils.js';
import { MeshoptDecoder } from '../lib/meshopt_decoder.module.js';
import { RoomEnvironment } from '../lib/RoomEnvironment.js';
import { Rig, survivorPose, zombiePose } from './rig.js';
import * as FX from './fx.js';
import { WCFG, initWeapons3D, weaponProto, itemProto, cloneWeapon } from './weapons3d.js';
import { initAudio, sfx, startAmbience, setTension, setMix } from './audio.js';

const $ = id => document.getElementById(id);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TOUCH = matchMedia('(pointer:coarse)').matches;

// ============================================================
//  DATA
// ============================================================
const HEROES = [
  { id: 'jax', name: 'Jax', role: 'Firefighter', sprite: 'jax_firefighter', cost: 0, perk: '+25% max HP. Burning hits.', ult: 'inferno', ultName: 'Inferno Ring', ultIc: '🔥', gun: 'pump_shotgun' },
  { id: 'mei', name: 'Mei', role: 'Paramedic', sprite: 'mei_medic', cost: 900, perk: 'Regenerates 1.5% HP per second.', ult: 'medic', ultName: 'Healing Shockwave', ultIc: '💉', gun: 'smg' },
  { id: 'bolt', name: 'Bolt', role: 'Mechanic', sprite: 'bolt_mechanic', cost: 1800, perk: '+15% fire rate.', ult: 'turret', ultName: 'Sentry Turret', ultIc: '🛠️', gun: 'm16' },
  { id: 'rosa', name: 'Rosa', role: 'Biker', sprite: 'rosa_biker', cost: 3000, perk: '+15% move speed, +10% crit.', ult: 'storm', ultName: 'Bullet Storm', ultIc: '🌪️', gun: 'ak47' },
];
// top-down tuned guns. range in metres, rof = seconds between shots
const GUNS = {
  pistol:       { name: 'Pistol', ic: '🔫', cost: 0, dmg: 24, rof: 0.26, mag: 12, reload: 0.9, spread: 0.03, range: 13, snd: 'pistol', shake: 0.05 },
  smg:          { name: 'SMG', ic: '🔫', cost: 250, dmg: 11, rof: 0.075, mag: 40, reload: 1.3, spread: 0.11, range: 12, snd: 'smg', shake: 0.04 },
  pump_shotgun: { name: 'Pump Shotgun', ic: '💥', cost: 500, dmg: 13, pellets: 7, rof: 0.7, mag: 6, reload: 1.5, spread: 0.32, range: 9, snd: 'shotgun', knock: 1.4, shake: 0.22 },
  m16:          { name: 'M16 Rifle', ic: '🎯', cost: 900, dmg: 17, rof: 0.09, mag: 30, reload: 1.5, spread: 0.05, range: 15, pierce: 1, snd: 'rifle', shake: 0.06 },
  ak47:         { name: 'AK-47', ic: '🎯', cost: 1400, dmg: 27, rof: 0.125, mag: 30, reload: 1.6, spread: 0.06, range: 15, pierce: 1, snd: 'ak', shake: 0.09 },
  combat_shotgun:{ name: 'Combat Shotgun', ic: '💥', cost: 2200, dmg: 14, pellets: 8, rof: 0.32, mag: 10, reload: 1.8, spread: 0.3, range: 9.5, snd: 'shotgun', knock: 1.2, shake: 0.2 },
  sniper_bolt:  { name: 'Bolt Sniper', ic: '🔭', cost: 2800, dmg: 140, rof: 0.95, mag: 5, reload: 2.0, spread: 0.0, range: 24, pierce: 8, snd: 'sniper', shake: 0.25, speed: 90 },
  m60:          { name: 'M60 Machine Gun', ic: '⚙️', cost: 4000, dmg: 21, rof: 0.07, mag: 100, reload: 2.6, spread: 0.08, range: 15, pierce: 1, snd: 'ak', shake: 0.08 },
  launcher:     { name: 'Grenade Launcher', ic: '🚀', cost: 5500, dmg: 80, rof: 0.8, mag: 4, reload: 1.8, spread: 0.02, range: 15, snd: 'thump', shake: 0.15, gl: 3.2, speed: 22 },
};
const GUN_ORDER = Object.keys(GUNS);

const ZDEF = {
  walker_male:   { hp: 34, spd: 1.9, dmg: 7, h: 1.45, r: 0.42, xp: 1, coin: 1, pose: 'common' },
  walker_female: { hp: 30, spd: 2.05, dmg: 7, h: 1.4, r: 0.4, xp: 1, coin: 1, pose: 'common' },
  janitor:       { hp: 40, spd: 1.8, dmg: 10, h: 1.5, r: 0.44, xp: 1, coin: 1, pose: 'janitor' },
  shopper:       { hp: 32, spd: 2.1, dmg: 9, h: 1.42, r: 0.42, xp: 1, coin: 1, pose: 'shopper' },
  clown:         { hp: 50, spd: 2.3, dmg: 10, h: 1.5, r: 0.44, xp: 2, coin: 1, pose: 'clown' },
  hazmat:        { hp: 85, spd: 1.7, dmg: 12, h: 1.55, r: 0.46, xp: 2, coin: 2, pose: 'common' },
  riot_guard:    { hp: 150, spd: 1.55, dmg: 14, h: 1.6, r: 0.5, xp: 3, coin: 3, pose: 'riot', armor: 0.35 },
  pouncer:       { hp: 42, spd: 4.1, dmg: 11, h: 1.35, r: 0.4, xp: 2, coin: 2, pose: 'pouncer', leap: true },
  spewer:        { hp: 70, spd: 1.6, dmg: 10, h: 1.5, r: 0.46, xp: 3, coin: 2, pose: 'spewer', ranged: true },
  bloater:       { hp: 120, spd: 1.35, dmg: 14, h: 1.65, r: 0.62, xp: 3, coin: 3, pose: 'bloater', burst: true },
  rammer:        { hp: 900, spd: 2.0, dmg: 26, h: 2.3, r: 0.85, xp: 20, coin: 25, pose: 'rammer', elite: true, charge: true, name: 'RAMMER' },
  juggernaut:    { hp: 4200, spd: 1.7, dmg: 30, h: 3.3, r: 1.2, xp: 60, coin: 120, pose: 'juggernaut', boss: true, name: 'JUGGERNAUT' },
  abomination:   { hp: 7000, spd: 1.8, dmg: 34, h: 3.7, r: 1.35, xp: 90, coin: 200, pose: 'abomination', boss: true, name: 'THE ABOMINATION', spit: true },
};

const STAGES = [
  { id: 'yard', name: 'Container Yard', sub: 'Dusk at the harbour. Barrels everywhere.', art: 'linear-gradient(135deg,rgba(255,130,40,.55),rgba(40,20,10,.7)),url(assets/key_art.jpg)',
    pool: [['walker_male', 1], ['walker_female', 1], ['pouncer', 0.35, 3], ['hazmat', 0.3, 4], ['bloater', 0.18, 6]], elite: ['rammer'], boss: ['juggernaut'], hpMul: 1 },
  { id: 'lab', name: 'Bio Lab', sub: 'Dark corridors. Something escaped.', art: 'linear-gradient(135deg,rgba(40,160,255,.55),rgba(5,10,30,.8)),url(assets/key_art.jpg)',
    pool: [['walker_male', 1], ['hazmat', 0.8], ['pouncer', 0.4, 2], ['spewer', 0.3, 3], ['bloater', 0.25, 5]], elite: ['rammer', 'rammer'], boss: ['abomination'], hpMul: 1.9 },
  { id: 'street', name: 'Neon Street', sub: 'The city burns. Hold the crossroads.', art: 'linear-gradient(135deg,rgba(255,40,160,.5),rgba(20,5,40,.8)),url(assets/key_art.jpg)',
    pool: [['shopper', 1], ['janitor', 0.8], ['clown', 0.6], ['riot_guard', 0.35, 3], ['pouncer', 0.4, 2], ['spewer', 0.3, 4], ['bloater', 0.25, 5]], elite: ['juggernaut'], boss: ['abomination', 'juggernaut'], hpMul: 3.2 },
];
const WAVES = 10;

const SKILLS = {
  dmg:      { name: 'Hollow Points', ic: '🩸', d: l => `+20% damage (${20 * l}%)`, max: 5 },
  rof:      { name: 'Rapid Fire', ic: '⚡', d: l => `+15% fire rate`, max: 5 },
  multi:    { name: 'Split Shot', ic: '🔱', d: l => `+1 extra bullet per shot`, max: 4 },
  pierce:   { name: 'Penetrator', ic: '🗡️', d: l => `Bullets pierce +1 zombie`, max: 3 },
  crit:     { name: 'Deadeye', ic: '🎯', d: l => `+12% critical chance (x2.2 dmg)`, max: 5 },
  boom:     { name: 'Explosive Rounds', ic: '💥', d: l => `${12 * l}% chance bullets explode`, max: 5 },
  frost:    { name: 'Cryo Rounds', ic: '❄️', d: l => `Hits slow zombies ${15 + l * 7}%`, max: 4 },
  drone:    { name: 'Combat Drone', ic: '🛸', d: l => l === 1 ? 'A drone circles you and shoots' : `+1 drone, +damage`, max: 4 },
  blades:   { name: 'Saw Blades', ic: '🪚', d: l => l === 1 ? 'Spinning blades shred nearby zombies' : `+1 blade, faster spin`, max: 5 },
  molotov:  { name: 'Molotov Rain', ic: '🍾', d: l => l === 1 ? 'Lob molotovs that leave fire pools' : `More molotovs, bigger fire`, max: 5 },
  tesla:    { name: 'Tesla Coil', ic: '🌩️', d: l => l === 1 ? 'Lightning chains between zombies' : `+2 chain jumps, +damage`, max: 5 },
  mines:    { name: 'Proximity Mines', ic: '🧨', d: l => l === 1 ? 'Drop mines as you move' : `Faster mines, bigger blast`, max: 4 },
  hp:       { name: 'Body Armor', ic: '🦺', d: l => `+25% max HP and heal 25%`, max: 5 },
  regen:    { name: 'Stim Pack', ic: '💊', d: l => `Regenerate ${l}% HP per second`, max: 4 },
  speed:    { name: 'Sneakers', ic: '👟', d: l => `+10% move speed`, max: 4 },
  magnet:   { name: 'Scavenger', ic: '🧲', d: l => `+60% pickup range`, max: 3 },
  shield:   { name: 'Riot Shield', ic: '🛡️', d: l => `Block a hit every ${11 - l * 2}s`, max: 4 },
};

const HQ_UP = {
  atk:   { name: 'Firepower', ic: '🔥', d: '+8% damage per level', max: 15, base: 60, k: 1.45 },
  hp:    { name: 'Toughness', ic: '❤️', d: '+10% max HP per level', max: 15, base: 60, k: 1.45 },
  rof:   { name: 'Trigger Discipline', ic: '⚡', d: '+4% fire rate per level', max: 10, base: 90, k: 1.5 },
  crit:  { name: 'Marksman', ic: '🎯', d: '+2% crit chance per level', max: 10, base: 90, k: 1.5 },
  coin:  { name: 'Looter', ic: '💰', d: '+10% coins from runs', max: 10, base: 120, k: 1.55 },
  start: { name: 'Head Start', ic: '🚀', d: 'Start each run with +1 power-up', max: 3, base: 600, k: 2.4 },
};

// ============================================================
//  SAVE
// ============================================================
const SAVE_KEY = 'dc_waves_v1';
const SAVE = Object.assign({ coins: 300, hero: 'jax', gun: 'pistol', heroes: ['jax'], guns: ['pistol'], hq: {}, stage: 0, unlocked: 1, stars: {}, sound: true, best: {} }, (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch (e) { return {}; } })());
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(SAVE)); } catch (e) {} };
const hqLv = k => SAVE.hq[k] || 0;
const hqCost = k => Math.round(HQ_UP[k].base * Math.pow(HQ_UP[k].k, hqLv(k)) / 10) * 10;
const hqLevel = () => 1 + Math.floor(Object.keys(HQ_UP).reduce((s, k) => s + hqLv(k), 0) / 3);

// ============================================================
//  RENDERER / SCENE
// ============================================================
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
let PR = Math.min(window.devicePixelRatio || 1, TOUCH ? 2 : 1.75);
renderer.setPixelRatio(PR);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 200);
const CAM_OFF = V3(0, 17.5, 12.5);
const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2); sun.castShadow = true;
sun.shadow.mapSize.set(TOUCH ? 1024 : 2048, TOUCH ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 80 }); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
const world = new THREE.Group(); scene.add(world);
FX.initFX(scene);
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h); camera.aspect = w / h;
  // keep ~17m visible horizontally in portrait, at least ~21m vertically in landscape
  const dist = CAM_OFF.length(), halfW = 7.4, halfH = 9.5;
  const vW = 2 * Math.atan(Math.tan(Math.atan(halfW / dist)) / camera.aspect), vH = 2 * Math.atan(halfH / dist);
  camera.fov = THREE.MathUtils.radToDeg(Math.max(vW, vH)); camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ---------- procedural textures ----------
function ctex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (rep) t.repeat.set(rep[0], rep[1]); return t;
}
function speckle(g, w, h, n, cols, s0 = 1, s1 = 3) { for (let i = 0; i < n; i++) { g.fillStyle = pick(cols); const s = rnd(s0, s1); g.fillRect(Math.random() * w, Math.random() * h, s, s); } }
function blotch(g, w, h, n, col, r0, r1) { for (let i = 0; i < n; i++) { const x = Math.random() * w, y = Math.random() * h, r = rnd(r0, r1); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); } }
const TEX = {};
function makeTextures() {
  TEX.asphalt = ctex(512, 512, (g, w, h) => { g.fillStyle = '#5b5049'; g.fillRect(0, 0, w, h); blotch(g, w, h, 40, 'rgba(60,48,40,.18)', 40, 140); blotch(g, w, h, 25, 'rgba(150,120,90,.10)', 40, 120); speckle(g, w, h, 3500, ['#544a43', '#6a5e55', '#4a413b'], 1, 2);
    g.strokeStyle = 'rgba(40,32,28,.5)'; g.lineWidth = 1.5; for (let i = 0; i < 7; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += rnd(-30, 30); y += rnd(-30, 30); g.lineTo(x, y); } g.stroke(); }
    blotch(g, w, h, 5, 'rgba(30,22,18,.3)', 12, 30); });
  TEX.labFloor = ctex(512, 512, (g, w, h) => { g.fillStyle = '#3d4654'; g.fillRect(0, 0, w, h); const s = 128;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { g.fillStyle = `hsl(215,${rnd(8, 14)}%,${rnd(26, 33)}%)`; g.fillRect(x + 2, y + 2, s - 4, s - 4); }
    speckle(g, w, h, 4000, ['rgba(255,255,255,.05)', 'rgba(0,0,0,.12)'], 1, 3); blotch(g, w, h, 18, 'rgba(10,14,20,.35)', 20, 80); blotch(g, w, h, 4, 'rgba(90,255,90,.12)', 15, 40);
    g.strokeStyle = 'rgba(10,12,16,.8)'; g.lineWidth = 4; for (let i = 0; i <= w; i += s) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } });
  TEX.street = ctex(512, 512, (g, w, h) => { g.fillStyle = '#2b2d33'; g.fillRect(0, 0, w, h); speckle(g, w, h, 9000, ['#24262b', '#35373e', '#1e1f23', '#3d3f47'], 1, 2.5); blotch(g, w, h, 30, 'rgba(10,10,14,.4)', 20, 90); blotch(g, w, h, 10, 'rgba(120,140,200,.1)', 20, 70); });
  TEX.sidewalk = ctex(256, 256, (g, w, h) => { g.fillStyle = '#5c5a60'; g.fillRect(0, 0, w, h); g.strokeStyle = '#3a383d'; g.lineWidth = 3; for (let i = 0; i <= w; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } speckle(g, w, h, 2500, ['#4f4d53', '#6a686e'], 1, 2); });
  const corr = (base, dark, hi) => ctex(256, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { g.fillStyle = dark; g.fillRect(x, 0, 5, h); g.fillStyle = hi; g.fillRect(x + 8, 0, 3, h); }
    blotch(g, w, h, 12, 'rgba(120,60,20,.35)', 10, 40); speckle(g, w, h, 900, ['rgba(0,0,0,.2)', 'rgba(255,255,255,.07)'], 1, 3); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8); });
  TEX.cont = [corr('#c4552a', '#8e3a1a', '#e27a48'), corr('#2f6aa3', '#1f4a75', '#4f8cc8'), corr('#3f8a4a', '#2a6232', '#62ad6b'), corr('#b8a23a', '#857324', '#dcc85a'), corr('#8b3030', '#601c1c', '#ad4a4a')];
  TEX.contTop = ctex(256, 256, (g, w, h) => { g.fillStyle = '#7a7672'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y, w, 4); } blotch(g, w, h, 14, 'rgba(130,60,20,.45)', 10, 50); speckle(g, w, h, 800, ['rgba(0,0,0,.25)'], 1, 3); });
  TEX.crate = ctex(256, 256, (g, w, h) => { g.fillStyle = '#9a6b3c'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 32) { g.fillStyle = `hsl(30,${rnd(35, 45)}%,${rnd(36, 44)}%)`; g.fillRect(0, y + 2, w, 28); }
    g.strokeStyle = '#5a3a1c'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14); g.beginPath(); g.moveTo(10, 10); g.lineTo(w - 10, h - 10); g.stroke(); });
  TEX.barrel = ctex(256, 128, (g, w, h) => { g.fillStyle = '#c4231a'; g.fillRect(0, 0, w, h); for (const y of [14, h - 18]) { g.fillStyle = '#8a1510'; g.fillRect(0, y, w, 6); }
    g.fillStyle = '#ffd400'; g.fillRect(w * 0.3, h * 0.33, w * 0.4, h * 0.34); g.fillStyle = '#111'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.fillText('⚠', w * 0.5, h * 0.61); blotch(g, w, h, 6, 'rgba(60,20,10,.4)', 8, 26); });
  TEX.wall = ctex(256, 256, (g, w, h) => { g.fillStyle = '#8d939e'; g.fillRect(0, 0, w, h); g.fillStyle = '#2f3542'; g.fillRect(0, h * 0.72, w, h * 0.28); g.fillStyle = '#ffcd3a'; g.fillRect(0, h * 0.7, w, 6); speckle(g, w, h, 1200, ['rgba(0,0,0,.12)'], 1, 3); blotch(g, w, h, 6, 'rgba(60,70,60,.3)', 10, 40); });
  TEX.wallTop = ctex(64, 64, (g, w, h) => { g.fillStyle = '#1b1f27'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffcd3a'; for (let i = -64; i < 64; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 8, 0); g.lineTo(i + 8 + 64, 64); g.lineTo(i + 64, 64); g.fill(); } });
  TEX.roof = ctex(512, 512, (g, w, h) => { g.fillStyle = '#4a4650'; g.fillRect(0, 0, w, h); speckle(g, w, h, 6000, ['#3e3a44', '#57535d', '#35323a'], 1, 3); g.fillStyle = '#2a2830'; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14); g.fillRect(0, 0, 14, h); g.fillRect(w - 14, 0, 14, h);
    for (let i = 0; i < 5; i++) { const x = rnd(40, w - 120), y = rnd(40, h - 120); g.fillStyle = '#6b6870'; g.fillRect(x, y, 70, 50); g.fillStyle = '#2a2830'; g.fillRect(x + 8, y + 8, 54, 34); } blotch(g, w, h, 10, 'rgba(20,20,25,.4)', 20, 60); });
  TEX.facade = ctex(256, 256, (g, w, h) => { g.fillStyle = '#3a3440'; g.fillRect(0, 0, w, h); for (let y = 10; y < h; y += 52) for (let x = 12; x < w; x += 48) { const lit = Math.random() < 0.35; g.fillStyle = lit ? pick(['#ffd27a', '#ffb347', '#8fd3ff']) : '#15131a'; g.fillRect(x, y, 30, 34); } });
  TEX.car = cols => ctex(128, 256, (g, w, h) => { g.fillStyle = cols; g.fillRect(0, 0, w, h); g.fillStyle = '#1a2230'; g.fillRect(14, 60, w - 28, 50); g.fillRect(14, 170, w - 28, 36); g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(20, 64, 20, 40); blotch(g, w, h, 6, 'rgba(0,0,0,.4)', 10, 30); });
  TEX.lid = ctex(64, 64, (g, w, h) => { g.fillStyle = '#7a1510'; g.fillRect(0, 0, w, h); g.strokeStyle = '#4a0a06'; g.lineWidth = 4; g.beginPath(); g.arc(32, 32, 22, 0, 7); g.stroke(); g.fillStyle = '#3a3a3a'; g.beginPath(); g.arc(20, 22, 5, 0, 7); g.fill(); g.fillStyle = '#ffd400'; g.fillRect(28, 30, 12, 4); });
  TEX.laser = ctex(64, 8, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,0,0,0)'); gr.addColorStop(0.5, 'rgba(255,60,40,1)'); gr.addColorStop(1, 'rgba(255,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  TEX.ring = ctex(128, 128, (g, w, h) => { g.strokeStyle = '#fff'; g.lineWidth = 8; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.stroke(); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 60); gr.addColorStop(0, 'rgba(255,255,255,.05)'); gr.addColorStop(1, 'rgba(255,255,255,.45)'); g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill(); });
  TEX.shadow = ctex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  TEX.blood = ctex(128, 128, (g, w, h) => { for (let i = 0; i < 9; i++) { const x = 64 + rnd(-30, 30), y = 64 + rnd(-30, 30), r = rnd(8, 26); g.fillStyle = 'rgba(70,140,40,.85)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } speckle(g, w, h, 60, ['rgba(70,140,40,.8)'], 2, 5); });
  TEX.fire = ctex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,220,120,.9)'); gr.addColorStop(0.5, 'rgba(255,110,20,.6)'); gr.addColorStop(1, 'rgba(160,20,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  TEX.goo = ctex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(160,255,60,.85)'); gr.addColorStop(0.7, 'rgba(80,200,30,.55)'); gr.addColorStop(1, 'rgba(40,120,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
}
makeTextures();
const MAT = {
  shadow: new THREE.MeshBasicMaterial({ map: TEX.shadow, transparent: true, depthWrite: false }),
  laser: new THREE.MeshBasicMaterial({ map: TEX.laser, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  tracer: new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  ring: new THREE.MeshBasicMaterial({ map: TEX.ring, transparent: true, depthWrite: false, color: 0xff3020 }),
  blood: new THREE.MeshBasicMaterial({ map: TEX.blood, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
  fire: new THREE.MeshBasicMaterial({ map: TEX.fire, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  goo: new THREE.MeshBasicMaterial({ map: TEX.goo, transparent: true, depthWrite: false }),
};
const flatGeo = new THREE.PlaneGeometry(1, 1); flatGeo.rotateX(-Math.PI / 2);

// ============================================================
//  MODELS
// ============================================================
const gltfLoader = new GLTFLoader(); gltfLoader.setMeshoptDecoder(MeshoptDecoder);
initWeapons3D(gltfLoader, n => `assets/models/${n}.glb`);
const GLB = {};
function loadGLB(id) { return GLB[id] || (GLB[id] = new Promise(res => gltfLoader.load(`assets/models/${id}.glb`, g => {
  g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; if (o.material) o.material.envMapIntensity = 0.9; } });
  g.box = new THREE.Box3().setFromObject(g.scene); res(g); }, undefined, () => res(null)))); }
// clone a rigged character at a given height
function makeChar(g, h) {
  const model = SkeletonUtils.clone(g.scene); const box = g.box; const sc = h / (box.max.y - box.min.y || 1);
  model.scale.setScalar(sc); model.position.y = -box.min.y * sc;
  const holder = new THREE.Group(); holder.rotation.order = 'YXZ'; holder.add(model);
  const root = new THREE.Group(); root.add(holder);
  const sh = new THREE.Mesh(flatGeo, MAT.shadow); sh.position.y = 0.02; sh.renderOrder = -1; root.add(sh);
  return { root, holder, model, rig: new Rig(model), sh };
}
// static prop at a given max footprint; returns group sitting on y=0 and its size
async function makeProp(id, size, rotY = 0) {
  const g = await loadGLB(id); if (!g) return null;
  const inner = g.scene.clone(true); inner.rotation.y = rotY; const wrap = new THREE.Group(); wrap.add(inner); wrap.updateMatrixWorld(true);
  let b = new THREE.Box3().setFromObject(wrap); const s = b.getSize(V3()); inner.scale.setScalar(size / Math.max(s.x, s.z)); wrap.updateMatrixWorld(true);
  b = new THREE.Box3().setFromObject(wrap); const c = b.getCenter(V3()); inner.position.set(-c.x, -b.min.y, -c.z);
  inner.traverse(o => { if (o.isMesh) { o.receiveShadow = true; } });
  b = new THREE.Box3().setFromObject(wrap); return { obj: wrap, sx: b.max.x - b.min.x, sz: b.max.z - b.min.z, sy: b.max.y - b.min.y };
}

// ============================================================
//  GAME STATE
// ============================================================
const G = { state: 'load', t: 0, stage: 0, wave: 0, paused: false };
let P = null; // player
const zombies = [], bullets = [], drops = [], hazards = [], barrels = [], enemyShots = [], mines = [], tracers = [], crates = [], timers = [];
const colliders = []; // {x0,x1,z0,z1,h,solid:bool(blocks bullets)}
let MAP = { w: 60, h: 60 };

// ---------- collision helpers ----------
function pushOut(pos, r) {
  for (const c of colliders) {
    if (pos.x + r < c.x0 || pos.x - r > c.x1 || pos.z + r < c.z0 || pos.z - r > c.z1) continue;
    const cx = clamp(pos.x, c.x0, c.x1), cz = clamp(pos.z, c.z0, c.z1); let dx = pos.x - cx, dz = pos.z - cz; const d = Math.hypot(dx, dz);
    if (d > 0.0001) { if (d < r) { pos.x += dx / d * (r - d); pos.z += dz / d * (r - d); } }
    else { // centre inside box: push out along smallest axis
      const l = pos.x - c.x0, rr = c.x1 - pos.x, t = pos.z - c.z0, b = c.z1 - pos.z, m = Math.min(l, rr, t, b);
      if (m === l) pos.x = c.x0 - r; else if (m === rr) pos.x = c.x1 + r; else if (m === t) pos.z = c.z0 - r; else pos.z = c.z1 + r;
    }
  }
  pos.x = clamp(pos.x, -MAP.w / 2 + r, MAP.w / 2 - r); pos.z = clamp(pos.z, -MAP.h / 2 + r, MAP.h / 2 - r);
}
function segBlocked(ax, az, bx, bz) { // returns t of first solid hit or 1
  let best = 1; const dx = bx - ax, dz = bz - az;
  for (const c of colliders) {
    if (!c.solid) continue;
    let t0 = 0, t1 = 1;
    for (const [p, d, lo, hi] of [[ax, dx, c.x0, c.x1], [az, dz, c.z0, c.z1]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { t0 = 2; break; } continue; }
      let a = (lo - p) / d, b = (hi - p) / d; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) break;
    }
    if (t0 <= t1 && t0 < best && t0 >= 0) best = t0;
  }
  return best;
}
function addBox(x, z, sx, sz, h, solid = true) { const c = { x0: x - sx / 2, x1: x + sx / 2, z0: z - sz / 2, z1: z + sz / 2, h, solid }; colliders.push(c); return c; }

// ---------- flow field (zombie path-finding toward the player) ----------
const FF = { cs: 1, nx: 0, nz: 0, block: null, dist: null, t: 0, cx: -1, cz: -1 };
function buildGrid() {
  FF.nx = Math.ceil(MAP.w / FF.cs); FF.nz = Math.ceil(MAP.h / FF.cs); FF.block = new Uint8Array(FF.nx * FF.nz); FF.dist = new Float32Array(FF.nx * FF.nz).fill(1e9);
  for (let j = 0; j < FF.nz; j++) for (let i = 0; i < FF.nx; i++) {
    const x = -MAP.w / 2 + (i + 0.5) * FF.cs, z = -MAP.h / 2 + (j + 0.5) * FF.cs;
    for (const c of colliders) if (x > c.x0 - 0.35 && x < c.x1 + 0.35 && z > c.z0 - 0.35 && z < c.z1 + 0.35) { FF.block[j * FF.nx + i] = 1; break; }
  }
}
const cellOf = (x, z) => [clamp(Math.floor((x + MAP.w / 2) / FF.cs), 0, FF.nx - 1), clamp(Math.floor((z + MAP.h / 2) / FF.cs), 0, FF.nz - 1)];
const queue = new Int32Array(200000);
function updateFlow() {
  const [ci, cj] = cellOf(P.pos.x, P.pos.z); if (ci === FF.cx && cj === FF.cz) return; FF.cx = ci; FF.cz = cj;
  const D = FF.dist; D.fill(1e9); let qh = 0, qt = 0; const s = cj * FF.nx + ci; D[s] = 0; queue[qt++] = s;
  const N = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.41], [1, -1, 1.41], [-1, 1, 1.41], [-1, -1, 1.41]];
  while (qh < qt) { // approximate Dijkstra via BFS with relax (fine for small grids)
    const c = queue[qh++]; const i = c % FF.nx, j = (c / FF.nx) | 0; const dc = D[c];
    for (const [di, dj, w] of N) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= FF.nx || nj >= FF.nz) continue; const n = nj * FF.nx + ni; if (FF.block[n]) continue;
      if (w > 1 && (FF.block[j * FF.nx + ni] || FF.block[nj * FF.nx + i])) continue; const nd = dc + w; if (nd < D[n] - 0.01) { D[n] = nd; if (qt < queue.length) queue[qt++] = n; } }
  }
}
const _fd = V3();
function flowDir(x, z) {
  const [i, j] = cellOf(x, z); let best = FF.dist[j * FF.nx + i], bi = i, bj = j;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= FF.nx || nj >= FF.nz) continue; const d = FF.dist[nj * FF.nx + ni]; if (d < best) { best = d; bi = ni; bj = nj; } }
  if (bi === i && bj === j) return null;
  _fd.set(-MAP.w / 2 + (bi + 0.5) * FF.cs - x, 0, -MAP.h / 2 + (bj + 0.5) * FF.cs - z); return _fd.normalize();
}

// ============================================================
//  STAGE BUILDING
// ============================================================
function groundPlane(tex, w, h, rep) { const t = tex.clone(); t.needsUpdate = true; t.repeat.set(rep[0], rep[1]); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, metalness: 0 })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; world.add(m); return m; }
function boxMesh(sx, sy, sz, mats) { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mats); m.castShadow = true; m.receiveShadow = true; return m; }
function container(x, z, rotated, stack = 1, ci) {
  const L = 6.1, W = 2.44, H = 2.6; const sx = rotated ? W : L, sz = rotated ? L : W;
  for (let s = 0; s < stack; s++) {
    const side = TEX.cont[ci ?? ((Math.random() * TEX.cont.length) | 0)]; ci = undefined;
    const sm = new THREE.MeshStandardMaterial({ map: side, roughness: 0.7, metalness: 0.35 }); const tm = new THREE.MeshStandardMaterial({ map: TEX.contTop, color: side.image ? 0xffffff : 0xffffff, roughness: 0.8, metalness: 0.3 });
    const m = boxMesh(L, H, W, [sm, sm, tm, tm, sm, sm]); m.rotation.y = rotated ? Math.PI / 2 : 0; m.position.set(x, H / 2 + s * H, z); world.add(m);
  }
  addBox(x, z, sx, sz, H * stack);
}
function crate(x, z, s = 1.3) { const m = boxMesh(s, s, s, new THREE.MeshStandardMaterial({ map: TEX.crate, roughness: 0.9 })); m.position.set(x, s / 2, z); m.rotation.y = 0; world.add(m); addBox(x, z, s, s, s); }
const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.1, 16);
function barrel(x, z) {
  const m = new THREE.Mesh(barrelGeo, [new THREE.MeshStandardMaterial({ map: TEX.barrel, roughness: 0.5, metalness: 0.4 }), new THREE.MeshStandardMaterial({ map: TEX.lid, roughness: 0.5, metalness: 0.5 }), new THREE.MeshStandardMaterial({ color: 0x5a0e0a })]);
  m.position.set(x, 0.55, z); m.castShadow = true; world.add(m);
  const b = { pos: V3(x, 0, z), r: 0.45, hp: 30, mesh: m, alive: true, col: addBox(x, z, 0.8, 0.8, 1.1, false) }; barrels.push(b); return b;
}
function wall(x0, z0, x1, z1, h = 2.4, t = 0.35) { // axis-aligned wall segment
  const sx = Math.abs(x1 - x0) || t, sz = Math.abs(z1 - z0) || t, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
  const wt = TEX.wall.clone(); wt.needsUpdate = true; wt.repeat.set(Math.max(sx, sz) / 3, 1);
  const sm = new THREE.MeshStandardMaterial({ map: wt, roughness: 0.85 }); const tm = new THREE.MeshStandardMaterial({ map: TEX.wallTop, roughness: 0.8 });
  const m = boxMesh(sx, h, sz, [sm, sm, tm, tm, sm, sm]); m.position.set(x, h / 2, z); world.add(m); addBox(x, z, sx, sz, h);
}
function light(color, inten, dist, x, y, z) { const l = new THREE.PointLight(color, inten, dist, 1.6); l.position.set(x, y, z); world.add(l); return l; }
function glowBox(sx, sy, sz, color, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 2.2 })); m.position.set(x, y, z); world.add(m); return m; }
function decal(mat, x, z, s, rot = Math.random() * 6) { const m = new THREE.Mesh(flatGeo, mat); m.position.set(x, 0.015, z); m.scale.set(s, 1, s); m.rotation.y = rot; world.add(m); return m; }
const ANIMATED = []; // things that flicker etc.

async function buildYard() {
  MAP = { w: 64, h: 64 };
  scene.background = new THREE.Color(0x3a2418); scene.fog = new THREE.Fog(0x3a2418, 34, 62);
  hemi.color.set(0xffd6a8); hemi.groundColor.set(0x4a3020); hemi.intensity = 1.0;
  sun.color.set(0xffa860); sun.intensity = 2.1; sun.userData.off = V3(-14, 26, 10);
  groundPlane(TEX.asphalt, MAP.w + 30, MAP.h + 30, [9, 9]);
  // painted lane lines
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xd9b23a, transparent: true, opacity: 0.55, depthWrite: false });
  for (let z = -24; z <= 24; z += 12) { const m = new THREE.Mesh(flatGeo, lineMat); m.scale.set(50, 1, 0.18); m.position.set(0, 0.012, z + 6); world.add(m); }
  // outer ring of stacked containers
  for (let x = -27; x <= 27; x += 6.3) { container(x, -31, false, 2); container(x, 31, false, 2); }
  for (let z = -24; z <= 24; z += 6.3) { container(-31, z, true, 2); container(31, z, true, 2); }
  // inner stacks with lanes
  const spots = [[-16, -18, 0, 2], [-9.5, -18, 0, 1], [9, -19, 1, 1], [18, -14, 1, 2], [-19, -4, 1, 1], [16, 2, 0, 1], [22, 2, 0, 2], [-12, 9, 0, 2], [-5.8, 9, 0, 1], [5, 16, 1, 1], [16, 18, 0, 1], [-20, 20, 1, 2], [8, -6, 1, 1]];
  for (const [x, z, r, s] of spots) container(x, z, !!r, s);
  for (const [x, z] of [[-3, -13], [-1.6, -13.2], [12, 8], [12, 9.4], [-14, -9], [-24, 6], [24, -22], [3, 24]]) crate(x, z, rnd(1.1, 1.4));
  for (const [x, z] of [[-4, -4], [4.5, 4.8], [-10, 2], [10, -11], [-15, 15], [14, 12], [0, 12], [-22, -13], [20, -6], [-2, 20], [21, 24], [-25, -25], [6, -24]]) { barrel(x, z); if (Math.random() < 0.6) barrel(x + rnd(0.9, 1.1), z + rnd(-0.4, 0.4)); }
  // floodlights
  for (const [x, z] of [[-26, -26], [26, 26], [-26, 26], [26, -26]]) { light(0xffc070, 40, 26, x * 0.8, 6, z * 0.8); }
  const props = [['p_propane', 0.9, [[7, 1], [-7, -9]]], ['p_jerrycan', 0.7, [[-8, 14], [17, -9]]]];
  for (const [id, s, list] of props) for (const [x, z] of list) { const p = await makeProp(id, s); if (p) { p.obj.position.set(x, 0, z); world.add(p.obj); const b = { pos: V3(x, 0, z), r: 0.45, hp: 20, mesh: p.obj, alive: true, col: addBox(x, z, 0.7, 0.7, 1, false), big: id === 'p_propane' }; barrels.push(b); } }
}
async function buildLab() {
  MAP = { w: 56, h: 56 };
  scene.background = new THREE.Color(0x05070c); scene.fog = new THREE.Fog(0x05070c, 30, 55);
  hemi.color.set(0x8ab4ff); hemi.groundColor.set(0x101018); hemi.intensity = 0.42;
  sun.color.set(0x9cc4ff); sun.intensity = 0.9; sun.userData.off = V3(-8, 26, 12);
  groundPlane(TEX.labFloor, MAP.w, MAP.h, [14, 14]);
  const H = MAP.w / 2;
  wall(-H, -H, H, -H); wall(-H, H, H, H); wall(-H, -H, -H, H); wall(H, -H, H, H);
  // 3x3 rooms with doorways (gap 4.5m)
  const cells = [-H, -H / 3 * 1, H / 3, H]; const gap = 4.6;
  for (let k = 1; k <= 2; k++) {
    const c = cells[k];
    for (let r = 0; r < 3; r++) { const a = cells[r], b = cells[r + 1], m = (a + b) / 2;
      wall(c, a, c, m - gap / 2); wall(c, m + gap / 2, c, b); // vertical wall with door
      wall(a, c, m - gap / 2, c); wall(m + gap / 2, c, b, c); }
  }
  // furniture per room
  const tableM = new THREE.MeshStandardMaterial({ color: 0xb7c0cc, roughness: 0.4, metalness: 0.6 });
  for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) {
    const cx = (cells[r] + cells[r + 1]) / 2, cz = (cells[q] + cells[q + 1]) / 2; if (r === 1 && q === 1) continue;
    const kind = (r * 3 + q) % 3;
    if (kind === 0) { for (const dx of [-3.5, 3.5]) { const t = boxMesh(1.2, 0.95, 3.6, tableM); t.position.set(cx + dx, 0.48, cz); world.add(t); addBox(cx + dx, cz, 1.2, 3.6, 1, false);
      glowBox(0.7, 0.45, 0.06, pick([0x30ff90, 0x3ab0ff]), cx + dx, 1.2, cz - 0.6); } }
    else if (kind === 1) { for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.2, 18), new THREE.MeshStandardMaterial({ color: 0x40ff70, emissive: 0x23c040, emissiveIntensity: 1.2, transparent: true, opacity: 0.75, roughness: 0.1 }));
      tank.position.set(cx + dx, 1.1, cz + dz); world.add(tank); addBox(cx + dx, cz + dz, 1.4, 1.4, 2.2); ANIMATED.push({ m: tank, k: 'pulse', ph: Math.random() * 6 }); } light(0x40ff70, 14, 10, cx, 2.5, cz); }
    else { const p = await makeProp(pick(['m_vending', 'm_generator']), 2.2); if (p) { p.obj.position.set(cx, 0, cz - 3); world.add(p.obj); addBox(cx, cz - 3, p.sx, p.sz, p.sy); } crate(cx + 3, cz + 3); crate(cx - 3.2, cz + 2.6, 1.1); }
    light(pick([0x7fb0ff, 0xff3030, 0x7fb0ff]), 22, 14, cx, 3.2, cz);
    for (let i = 0; i < 3; i++) decal(MAT.goo, cx + rnd(-5, 5), cz + rnd(-5, 5), rnd(1, 2.5));
  }
  for (const [x, z] of [[-5, -5], [5, 5], [-6, 6], [16, 2], [-16, -3], [2, -17], [-2, 17], [20, 20], [-20, -20], [20, -20]]) barrel(x, z);
  const cl = light(0xffffff, 30, 14, 0, 4, 0); ANIMATED.push({ m: cl, k: 'flicker' });
  for (const [x, z] of [[-H + 0.4, 0], [H - 0.4, 0]]) { const s = glowBox(0.1, 1, 2, 0x3ab0ff, x, 1.4, z); }
}
async function buildStreet() {
  MAP = { w: 66, h: 66 };
  scene.background = new THREE.Color(0x0d0a1c); scene.fog = new THREE.Fog(0x0d0a1c, 32, 60);
  hemi.color.set(0x8f80ff); hemi.groundColor.set(0x1a1020); hemi.intensity = 0.8;
  sun.color.set(0xa8b8ff); sun.intensity = 1.1; sun.userData.off = V3(12, 26, 8);
  groundPlane(TEX.street, MAP.w + 30, MAP.h + 30, [10, 10]);
  const H = MAP.w / 2;
  // sidewalks + building blocks on the 4 corners, roads cross the middle (width 16)
  const road = 8;
  const swMat = new THREE.MeshStandardMaterial({ map: TEX.sidewalk, roughness: 0.9 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x0 = sx * road, x1 = sx * H, z0 = sz * road, z1 = sz * H; const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = Math.abs(x1 - x0), d = Math.abs(z1 - z0);
    const sw = new THREE.Mesh(new THREE.BoxGeometry(w, 0.15, d), swMat); sw.position.set(cx, 0.075, cz); sw.receiveShadow = true; world.add(sw);
    const bw = w - 5, bd = d - 5, bh = rnd(7, 11); const bx = cx + sx * 1.2, bz = cz + sz * 1.2;
    const fac = TEX.facade.clone(); fac.needsUpdate = true; fac.repeat.set(bw / 5, bh / 5);
    const fm = new THREE.MeshStandardMaterial({ map: fac, emissiveMap: fac, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.8 });
    const rm = new THREE.MeshStandardMaterial({ map: TEX.roof, roughness: 0.9 });
    const b = boxMesh(bw, bh, bd, [fm, fm, rm, rm, fm, fm]); b.position.set(bx, bh / 2, bz); world.add(b); addBox(bx, bz, bw, bd, bh);
    // neon sign facing the road
    const nc = pick([0xff2bd6, 0x2bf0ff, 0xffe02b, 0x7dff4a]); const sign = glowBox(sx ? 3.5 : 0.2, 0.9, 0.2, nc, bx - sx * 0 , 3.2, bz - sz * (bd / 2 + 0.15)); ANIMATED.push({ m: sign, k: 'neon', ph: Math.random() * 9 });
    light(nc, 16, 12, bx, 3, bz - sz * (bd / 2 + 1.5));
  }
  // dashed lane markings
  const dm = new THREE.MeshBasicMaterial({ color: 0xe8e2c8, transparent: true, opacity: 0.6, depthWrite: false });
  for (let t = -H; t < H; t += 4) { if (Math.abs(t) < road + 1) continue; for (const [x, z, a, b] of [[t, 0, 2, 0.2], [0, t, 0.2, 2]]) { const m = new THREE.Mesh(flatGeo, dm); m.scale.set(a, 1, b); m.position.set(x, 0.012, z); world.add(m); } }
  // wrecked cars
  const carCols = ['#c83a3a', '#2f63c8', '#e0e0e0', '#2b2b2b', '#e6b22e'];
  for (const [x, z, r] of [[-4, 14, 0], [5, 20, 0.2], [-18, 3, 1.5], [17, -4, 1.6], [3, -15, 0.1], [-24, -3.5, 1.57], [25, 4, 1.57], [-3, -24, 0]]) {
    const L = 4.2, W = 1.9; const t = TEX.car(pick(carCols)); const cm = new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0.6 });
    const body = boxMesh(W, 0.8, L, cm); const cab = boxMesh(W * 0.88, 0.6, L * 0.5, new THREE.MeshStandardMaterial({ color: 0x1a2230, roughness: 0.2, metalness: 0.8 }));
    const g = new THREE.Group(); body.position.y = 0.55; cab.position.set(0, 1.2, -0.2); g.add(body, cab); const rr = Math.round(r / (Math.PI / 2)) * Math.PI / 2; g.rotation.y = rr; g.position.set(x, 0, z); world.add(g);
    const ax = Math.abs(Math.sin(rr)) > 0.5; addBox(x, z, ax ? L : W, ax ? W : L, 1.5);
    if (Math.random() < 0.5) { ANIMATED.push({ k: 'fire', pos: V3(x, 1.6, z) }); light(0xff7a20, 18, 9, x, 2.5, z); }
  }
  // GLB props
  const bus = await makeProp('s3_shuttle_bus', 9.5, 0); if (bus) { bus.obj.position.set(-14, 0, 0); bus.obj.rotation.y = 0; world.add(bus.obj); addBox(-14, 0, bus.sx, bus.sz, bus.sy); ANIMATED.push({ k: 'fire', pos: V3(-14, bus.sy, 0) }); light(0xff7a20, 30, 14, -14, 4, 0); }
  for (const [x, z] of [[10, 10], [-10, -10]]) { const p = await makeProp('m_barricade', 3.4); if (p) { p.obj.position.set(x, 0, z); world.add(p.obj); addBox(x, z, p.sx, p.sz, p.sy); } }
  for (const [x, z] of [[11, -11], [-11, 11]]) { const p = await makeProp('s3_bus_stop', 3.6); if (p) { p.obj.position.set(x, 0, z); world.add(p.obj); addBox(x, z, p.sx, p.sz, p.sy); } }
  for (const [x, z] of [[2, 6], [-6, -3], [7, -6], [0, -28], [-28, 0], [28, -1], [0, 27], [14, 14], [-14, -14], [20, 22], [-20, 22]]) barrel(x, z);
  for (let i = 0; i < 6; i++) decal(MAT.blood, rnd(-20, 20), rnd(-20, 20), rnd(1.2, 2.4));
}

// ============================================================
//  PLAYER
// ============================================================
function stat(k) { return P.st[k] || 0; }
async function spawnPlayer() {
  const hero = HEROES.find(h => h.id === SAVE.hero) || HEROES[0];
  const g = await loadGLB(hero.id);
  const c = makeChar(g, 1.8); c.sh.scale.setScalar(1.4);
  world.add(c.root);
  const hpMul = (1 + 0.1 * hqLv('hp')) * (hero.id === 'jax' ? 1.25 : 1);
  P = { hero, c, pos: V3(0, 0, 0), vel: V3(), yaw: 0, r: 0.45, hpMax: 120 * hpMul, hp: 120 * hpMul, alive: true, inv: 0,
    gunId: SAVE.gun, ammo: 0, reloadT: 0, fireT: 0, shotT: -9, target: null, skills: {}, st: {}, xp: 0, lv: 1, need: 8, kills: 0, coins: 0,
    ult: 0, nadeCd: 0, ph: 0, shieldT: 0, regenAcc: 0, rerolls: 1, revived: false, mineT: 0, droneT: 0 };
  P.ammo = GUNS[P.gunId].mag;
  // gun in hand
  P.gunPivot = new THREE.Group(); P.gunPivot.rotation.order = 'YXZ'; c.holder.add(P.gunPivot);
  await equipGun(P.gunId);
  // laser sight
  P.laser = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.09), MAT.laser); P.laser.geometry.translate(0.5, 0, 0); P.laser.geometry.rotateX(-Math.PI / 2); P.laser.renderOrder = 5; world.add(P.laser);
  // muzzle light
  P.mlight = new THREE.PointLight(0xffb050, 0, 7, 2); world.add(P.mlight);
  // player glow ring
  const ring = new THREE.Mesh(flatGeo, new THREE.MeshBasicMaterial({ map: TEX.ring, transparent: true, color: 0x7dff4a, opacity: 0.55, depthWrite: false })); ring.scale.setScalar(1.6); ring.position.y = 0.03; c.root.add(ring);
  // flashlight in the dark stages
  if (STAGES[G.stage].id !== 'yard') { const sl = new THREE.SpotLight(0xfff2d0, 60, 22, 0.55, 0.6, 1.4); sl.position.set(0, 2.2, 0); c.root.add(sl); c.root.add(sl.target); sl.target.position.set(0, 0, -6); P.flash = sl; }
  // apply HQ head-start
  for (let i = 0; i < hqLv('start'); i++) { const opts = rollSkills(3).filter(k => !['hp', 'regen', 'magnet'].includes(k)); if (opts.length) applySkill(opts[0], true); }
}
async function equipGun(id) {
  P.gunId = id; P.ammo = GUNS[id].mag; P.reloadT = 0; P.gunPivot.clear();
  const proto = await weaponProto(id); if (!proto || P.gunId !== id) return;
  const w = cloneWeapon(proto); w.traverse(o => { if (o.isMesh) o.castShadow = true; }); w.scale.multiplyScalar(1.35); P.gunPivot.add(w); P.gunModel = w;
  const sc = 1 / P.c.holder.children[0].scale.x; // gun proto is in metres; holder is unscaled so fine
}
function heroMul() {
  const h = P.hero.id; return { rof: (h === 'bolt' ? 1.15 : 1) * (1 + 0.04 * hqLv('rof')) * (1 + 0.15 * (P.skills.rof || 0)),
    dmg: (1 + 0.08 * hqLv('atk')) * (1 + 0.2 * (P.skills.dmg || 0)), crit: 0.05 + 0.02 * hqLv('crit') + 0.12 * (P.skills.crit || 0) + (h === 'rosa' ? 0.1 : 0),
    speed: 5.2 * (h === 'rosa' ? 1.15 : 1) * (1 + 0.1 * (P.skills.speed || 0)), magnet: 3.2 * (1 + 0.6 * (P.skills.magnet || 0)) };
}

// ---------- input ----------
const input = { x: 0, z: 0, keys: {} };
const stickEl = $('stick'), knobEl = $('knob'); let stickId = null, stickO = { x: 0, y: 0 };
function stickStart(e) { if (G.state !== 'play' || G.paused) return; const t = e.changedTouches ? e.changedTouches[0] : e; if (stickId !== null) return;
  if (e.target.closest && e.target.closest('.abtn,#pauseBtn')) return; stickId = e.changedTouches ? t.identifier : 'm'; stickO = { x: t.clientX, y: t.clientY };
  stickEl.style.display = 'block'; stickEl.style.left = t.clientX + 'px'; stickEl.style.top = t.clientY + 'px'; knobEl.style.transform = ''; $('hint').classList.add('hide'); }
function stickMove(e) { if (stickId === null) return; const list = e.changedTouches ? [...e.changedTouches] : [e]; for (const t of list) { if (e.changedTouches && t.identifier !== stickId) continue;
  let dx = t.clientX - stickO.x, dy = t.clientY - stickO.y; const d = Math.hypot(dx, dy), m = 52; if (d > m) { dx *= m / d; dy *= m / d; }
  knobEl.style.transform = `translate(${dx}px,${dy}px)`; const k = Math.min(1, d / 40); const n = Math.hypot(dx, dy) || 1; input.x = dx / n * k; input.z = dy / n * k; } }
function stickEnd(e) { if (stickId === null) return; const list = e.changedTouches ? [...e.changedTouches] : [e]; for (const t of list) { if (e.changedTouches && t.identifier !== stickId) continue; stickId = null; input.x = input.z = 0; stickEl.style.display = 'none'; } }
const hud = $('hud');
hud.addEventListener('touchstart', e => { stickStart(e); }, { passive: true });
addEventListener('touchmove', e => { stickMove(e); }, { passive: true });
addEventListener('touchend', stickEnd); addEventListener('touchcancel', stickEnd);
hud.addEventListener('mousedown', e => { if (!TOUCH) stickStart(e); }); addEventListener('mousemove', e => { if (!TOUCH) stickMove(e); }); addEventListener('mouseup', e => { if (!TOUCH) stickEnd(e); });
addEventListener('keydown', e => { input.keys[e.code] = true; if (G.state === 'play') { if (e.code === 'Space') useNade(); if (e.code === 'KeyE' || e.code === 'KeyQ') useUlt(); if (e.code === 'Escape' || e.code === 'KeyP') togglePause(); } $('hint').classList.add('hide'); });
addEventListener('keyup', e => { input.keys[e.code] = false; });
function readMove() {
  let x = input.x, z = input.z; const k = input.keys;
  if (k.KeyA || k.ArrowLeft) x -= 1; if (k.KeyD || k.ArrowRight) x += 1; if (k.KeyW || k.ArrowUp) z -= 1; if (k.KeyS || k.ArrowDown) z += 1;
  const d = Math.hypot(x, z); if (d > 1) { x /= d; z /= d; } return [x, z];
}

// ============================================================
//  ZOMBIES
// ============================================================
let zid = 0;
async function spawnZombie(type, x, z, opts = {}) {
  const d = ZDEF[type]; const g = await loadGLB(type); if (!g || G.state === 'menu') return null;
  const c = makeChar(g, d.h * 1.18); c.sh.scale.setScalar(d.r * 3.2); c.root.position.set(x, 0, z); world.add(c.root);
  const st = STAGES[G.stage]; const wmul = 1 + 0.16 * (G.wave - 1);
  const hp = d.hp * st.hpMul * (d.boss || d.elite ? 1 + 0.08 * G.wave : wmul) * (opts.hpMul || 1);
  const zz = { id: ++zid, type, d, c, pos: V3(x, 0, z), vel: V3(), hp, hpMax: hp, alive: true, yaw: 0, atkT: 0, atkCd: 0, slow: 0, burn: 0, hitT: 0, ph: Math.random() * 6, seed: Math.random() * 10,
    dmg: d.dmg * (1 + 0.06 * G.wave) * (1 + 0.35 * G.stage), spd: d.spd * rnd(0.9, 1.12) * (1 + 0.04 * G.stage), ab: { t: rnd(2, 4), state: null }, rise: 0.6 };
  if (d.boss || d.elite) { zz.bar = true; setBoss(zz); }
  zombies.push(zz); return zz;
}
function setBoss(z) { G.bossZ = z; $('bossBarW').style.display = 'block'; $('bossName').textContent = z.d.name; }
const _tmp = V3(), _tmp2 = V3();
function zombieAI(z, dt) {
  const d = z.d; const toP = _tmp.set(P.pos.x - z.pos.x, 0, P.pos.z - z.pos.z); const dist = toP.length(); toP.normalize();
  if (z.rise > 0) { z.rise -= dt; return; }
  let spd = z.spd * (1 - z.slow); z.slow = Math.max(0, z.slow - dt * 0.4);
  let dir = null; const los = dist < 6 ? segBlocked(z.pos.x, z.pos.z, P.pos.x, P.pos.z) >= 1 : false;
  if (los) dir = toP; else dir = flowDir(z.pos.x, z.pos.z) || toP;
  // stuck watchdog: no progress toward the player for a while -> relocate near the player (out of view)
  z.chk = (z.chk ?? 0) - dt; if (z.chk <= 0) { if (z.lastD !== undefined && dist > z.lastD - 0.5 && dist > 3 && !z.ab.state) z.stuck = (z.stuck || 0) + 1; else z.stuck = 0; z.lastD = dist; z.chk = 2;
    if (z.stuck >= 3) { const [sx, sz] = spawnPoint(); z.pos.set(sx, 0, sz); z.stuck = 0; z.rise = 0.6; z.lastD = undefined; } }
  const ab = z.ab; ab.t -= dt;
  // ---- specials ----
  if (d.leap) {
    if (ab.state === 'leap') { ab.lt -= dt; z.pos.addScaledVector(ab.dir, 11 * dt); z.c.holder.position.y = Math.sin((1 - ab.lt / 0.45) * Math.PI) * 1.2; if (ab.lt <= 0) { ab.state = null; z.c.holder.position.y = 0; ab.t = rnd(3, 5); } z.yaw = Math.atan2(ab.dir.x, ab.dir.z); return; }
    if (ab.t <= 0 && dist < 7 && dist > 2.5) { ab.state = 'leap'; ab.lt = 0.45; ab.dir = toP.clone(); sfx('screech', 0.5); }
  }
  if (d.ranged || d.spit) {
    if (ab.t <= 0 && dist < (d.boss ? 16 : 11) && segBlocked(z.pos.x, z.pos.z, P.pos.x, P.pos.z) >= 1) { ab.t = d.boss ? rnd(3, 5) : rnd(3, 4.5); z.atkT = 0.6; spit(z, d.boss ? 5 : 1); }
    if (!d.boss && dist < 7) spd *= 0.3;
  }
  if (d.charge) {
    if (ab.state === 'wind') { ab.wt -= dt; z.yaw = Math.atan2(ab.dir.x, ab.dir.z); if (ab.wt <= 0) { ab.state = 'run'; ab.rt = 1.3; sfx('roar', 0.6); } updTele(ab, z.pos, ab.dir, 9); return; }
    if (ab.state === 'run') { ab.rt -= dt; const step = 13 * dt; z.pos.addScaledVector(ab.dir, step); const before = z.pos.clone(); pushOut(z.pos, d.r); if (before.distanceTo(z.pos) > step * 0.5) { ab.rt = 0; shake(0.4); sfx('door', 0.6); }
      if (P.pos.distanceTo(z.pos) < d.r + 0.7) { hurtPlayer(z.dmg * 1.4, z); knock(P, ab.dir, 5); ab.rt = 0; }
      for (const b of barrels) if (b.alive && b.pos.distanceTo(z.pos) < 1.4) hitBarrel(b, 99);
      if (ab.rt <= 0) { ab.state = null; ab.t = rnd(4, 6); clearTele(ab); } return; }
    if (ab.t <= 0 && dist < 13 && dist > 3) { ab.state = 'wind'; ab.wt = 0.9; ab.dir = toP.clone(); }
  }
  if (d.boss) {
    if (ab.state === 'slam') { ab.st -= dt; z.atkT = 1 - ab.st / 1.1; updTele(ab, z.pos, null, 4.8); if (ab.st <= 0) { ab.state = null; ab.t = rnd(2.5, 4); clearTele(ab); explode(z.pos.x, z.pos.z, 4.8, z.dmg * 1.5, { enemy: true, noScorch: false }); shake(0.8); } return; }
    if (ab.state === 'throw') { ab.st -= dt; if (ab.st <= 0) { ab.state = null; ab.t = rnd(2.5, 4); rock(z, P.pos.clone()); } z.yaw = Math.atan2(P.pos.x - z.pos.x, P.pos.z - z.pos.z); return; }
    if (ab.t <= 0) { if (dist < 6) { ab.state = 'slam'; ab.st = 1.1; sfx('roar', 0.8); } else if (z.type === 'juggernaut') { ab.state = 'throw'; ab.st = 0.9; } else if (!d.spit) ab.t = 1; }
    // summon minions
    z.summonT = (z.summonT ?? 8) - dt; if (z.summonT <= 0) { z.summonT = 10; for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28; queueSpawn(pick(['walker_male', 'walker_female', 'pouncer']), z.pos.x + Math.cos(a) * 3, z.pos.z + Math.sin(a) * 3); } }
  }
  // ---- melee ----
  z.atkCd -= dt;
  if (dist < d.r + 0.75 && (los || dist < d.r + 0.3)) { spd = 0; if (z.atkCd <= 0) { z.atkCd = d.boss ? 1.4 : 1.0; z.atkT = 0.01; } }
  if (z.atkT > 0) { z.atkT += dt * 2.4; if (z.atkT > 0.5 && !z.hitDone && dist < d.r + 1.0 && los) { z.hitDone = true; hurtPlayer(z.dmg, z); } if (z.atkT >= 1) { z.atkT = 0; z.hitDone = false; } }
  // ---- steering ----
  const want = _tmp2.copy(dir).multiplyScalar(spd);
  z.vel.lerp(want, Math.min(1, dt * 6));
  z.pos.addScaledVector(z.vel, dt);
  if (Math.hypot(z.vel.x, z.vel.z) > 0.2 || dist < 6) z.yaw = lerpAngle(z.yaw, Math.atan2(dist < 6 ? toP.x : z.vel.x, dist < 6 ? toP.z : z.vel.z), Math.min(1, dt * 8));
}
function lerpAngle(a, b, t) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * t; }
// spatial hash for separation and bullet tests
const HASH = new Map(); const HS = 2;
function hashAll() { HASH.clear(); for (const z of zombies) { if (!z.alive) continue; const k = ((z.pos.x / HS) | 0) * 1000 + ((z.pos.z / HS) | 0); let a = HASH.get(k); if (!a) HASH.set(k, a = []); a.push(z); } }
function near(x, z, r, out) { out.length = 0; const r2 = Math.ceil(r / HS); const cx = (x / HS) | 0, cz = (z / HS) | 0; for (let i = -r2 - 1; i <= r2 + 1; i++) for (let j = -r2 - 1; j <= r2 + 1; j++) { const a = HASH.get((cx + i) * 1000 + cz + j); if (a) for (const zz of a) out.push(zz); } return out; }
const _near = [];
function separate() {
  for (const z of zombies) { if (!z.alive) continue; near(z.pos.x, z.pos.z, 1.5, _near);
    for (const o of _near) { if (o === z || !o.alive || o.id < z.id) continue; const dx = z.pos.x - o.pos.x, dz = z.pos.z - o.pos.z; const rr = z.d.r + o.d.r; const d2 = dx * dx + dz * dz; if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), p = (rr - d) / d * 0.5; const wz = o.d.r / rr, wo = z.d.r / rr; z.pos.x += dx * p * wz * 1.2; z.pos.z += dz * p * wz * 1.2; o.pos.x -= dx * p * wo * 1.2; o.pos.z -= dz * p * wo * 1.2; } }
    pushOut(z.pos, z.d.r * 0.85);
  }
}
function animZombie(z, dt) {
  const sp = z.alive ? Math.hypot(z.vel.x, z.vel.z) : 0; z.ph += dt * (2 + sp * 2.1);
  const type = z.d.pose === 'common' ? 'walker' : z.d.pose;
  let special = null, spv = 0;
  if (z.d.boss && z.ab.state === 'slam') { special = 'slam'; spv = 1 - z.ab.st / 1.1; } else if (z.d.boss && z.ab.state === 'throw') { special = 'throw'; spv = 1 - z.ab.st / 0.9; }
  const pose = zombiePose(type, { ph: z.ph, amp: Math.min(1, sp / 3), t: G.t + z.seed, attack: z.atkT, special, sp: spv, dead: !z.alive, seed: z.seed, leap: z.ab.state === 'leap', charge: z.ab.state === 'run' || z.ab.state === 'wind' });
  z.c.rig.apply(pose);
  const h = z.c.holder; h.rotation.y = z.yaw + Math.PI;
  if (z.rise > 0) { h.position.y = -z.rise * 2.2; }
  else if (z.ab.state !== 'leap') h.position.y = 0;
  if (!z.alive) { z.deadT += dt; h.rotation.x = -Math.min(1.45, z.deadT * 5); h.position.y = Math.min(0, -(z.deadT - 0.8) * 1.2); }
  // hit flash (squash) + slow tint
  const s = 1 + Math.max(0, z.hitT) * 0.9; z.hitT -= dt * 6; h.scale.set(s, 2 - s, s);
  z.c.root.position.set(z.pos.x, 0, z.pos.z);
}

// ---------- spawn director ----------
const spawnQ = [];
function queueSpawn(type, x, z, opts) { spawnQ.push({ type, x, z, opts }); }
function spawnPoint() {
  for (let tries = 0; tries < 40; tries++) {
    const a = Math.random() * Math.PI * 2, r = rnd(15, 24); let x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r * 1.25;
    x = clamp(x, -MAP.w / 2 + 1.5, MAP.w / 2 - 1.5); z = clamp(z, -MAP.h / 2 + 1.5, MAP.h / 2 - 1.5);
    const [i, j] = cellOf(x, z); if (FF.block[j * FF.nx + i] || FF.dist[j * FF.nx + i] > 60) continue;
    if (Math.hypot(x - P.pos.x, z - P.pos.z) < 12) continue; return [x, z];
  }
  return [P.pos.x + 18, P.pos.z];
}
function startWave(n) {
  G.wave = n; const st = STAGES[G.stage];
  const elite = n === 5, boss = n === WAVES;
  G.waveTotal = Math.round(16 + n * 7 + G.stage * 8 + (elite ? 0 : 0)); G.waveSpawned = 0; G.waveKilled = 0; G.spawnT = 0.5;
  G.waveSpecial = boss ? st.boss.slice() : elite ? st.elite.slice() : [];
  G.waveSpecialKilled = 0; G.waveNeedSpecial = G.waveSpecial.length;
  banner(boss ? '⚠ BOSS WAVE ⚠' : elite ? 'ELITE WAVE' : `WAVE ${n}`, boss ? 'Survive the horde and take it down!' : elite ? 'Something big is coming…' : '', boss ? '#ff5a3a' : elite ? '#ffc83d' : '#7dff4a');
  sfx(boss || elite ? 'roar_long' : 'horde', 0.5); setTension(boss ? 1 : elite ? 0.7 : 0.35);
  if (G.waveSpecial.length) setTimeout(() => { if (G.state !== 'play') return; for (const t of G.waveSpecial) { const [x, z] = spawnPoint(); queueSpawn(t, x, z, { special: true }); } }, 2500);
}
function director(dt) {
  G.spawnT -= dt; const alive = zombies.filter(z => z.alive).length; const cap = TOUCH ? 38 : 55;
  if (G.spawnT <= 0 && G.waveSpawned < G.waveTotal && alive < cap) {
    G.spawnT = Math.max(0.12, 0.7 - G.wave * 0.05);
    const st = STAGES[G.stage]; const pool = st.pool.filter(p => (p[2] || 1) <= G.wave);
    const burst = Math.random() < 0.25 ? 4 : 1; const [x, z] = spawnPoint();
    for (let i = 0; i < burst && G.waveSpawned < G.waveTotal; i++) {
      let tot = pool.reduce((s, p) => s + p[1], 0), r = Math.random() * tot, type = pool[0][0]; for (const p of pool) { r -= p[1]; if (r <= 0) { type = p[0]; break; } }
      queueSpawn(type, x + rnd(-1.5, 1.5), z + rnd(-1.5, 1.5)); G.waveSpawned++;
    }
  }
  while (spawnQ.length) { const s = spawnQ.shift(); spawnZombie(s.type, s.x, s.z, s.opts).then(zz => { if (zz && s.opts && s.opts.special) zz.special = true; }); }
  // wave complete?
  if (G.waveSpawned >= G.waveTotal && G.waveKilled >= G.waveTotal && G.waveSpecialKilled >= G.waveNeedSpecial && !G.waveDone) {
    G.waveDone = true;
    if (G.wave >= WAVES) { G.magnetAll = 3; later(2.2, () => endRun(true)); }
    else { banner('WAVE CLEAR!', '+ supply drop', '#7dff4a'); sfx('win', 0.6); G.magnetAll = 2.5; dropCrate(); setTension(0.1); later(3.2, () => { G.waveDone = false; startWave(G.wave + 1); }); }
  }
}
function later(t, fn) { timers.push({ t, fn }); }

// ============================================================
//  COMBAT
// ============================================================
function findTarget() {
  const g = GUNS[P.gunId]; let best = null, bd = g.range + 1.5;
  near(P.pos.x, P.pos.z, g.range + 1.5, _near);
  for (const z of _near) { if (!z.alive || z.rise > 0.2) continue; const d = Math.hypot(z.pos.x - P.pos.x, z.pos.z - P.pos.z) - z.d.r * 0.5; const score = d - (z.d.boss || z.d.elite ? 2 : 0);
    if (score < bd && segBlocked(P.pos.x, P.pos.z, z.pos.x, z.pos.z) >= 1) { bd = score; best = z; } }
  // a barrel with a crowd around it is a juicier target
  for (const b of barrels) { if (!b.alive) continue; const d = b.pos.distanceTo(P.pos); if (d > g.range || d < 3.5) continue; let n = 0; for (const z of _near) if (z.alive && z.pos.distanceTo(b.pos) < 3.2) n++; if (n >= 4 && segBlocked(P.pos.x, P.pos.z, b.pos.x, b.pos.z) >= 1) return { barrel: b, pos: b.pos }; }
  return best;
}
const _muz = V3(), _dir = V3();
function muzzlePos(out) { if (P.gunModel && P.gunModel.userData.muzzle) { P.gunPivot.updateWorldMatrix(true, true); return out.copy(P.gunModel.userData.muzzle).applyMatrix4(P.gunModel.matrixWorld); } return out.set(P.pos.x, 1.0, P.pos.z); }
function playerFire(dt) {
  const g = GUNS[P.gunId], M = heroMul();
  P.fireT -= dt;
  if (P.reloadT > 0) { P.reloadT -= dt; if (P.reloadT <= 0) { P.ammo = g.mag; sfx('pump', 0.3); } return; }
  const t = P.target; if (!t) return;
  if (P.fireT > 0) return;
  // only fire once roughly facing the target
  const ty = Math.atan2(t.pos.x - P.pos.x, t.pos.z - P.pos.z); let dy = ty - P.yaw; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283; if (Math.abs(dy) > 0.5) return;
  P.fireT = g.rof / M.rof; P.shotT = G.t; P.ammo--;
  const m = muzzlePos(_muz); const base = Math.atan2(t.pos.x - m.x, t.pos.z - m.z);
  const n = (g.pellets || 1); const extra = P.skills.multi || 0;
  const fan = [];
  for (let i = 0; i < n; i++) fan.push(base + rnd(-g.spread, g.spread) / (n > 1 ? 1 : 1));
  for (let i = 1; i <= extra; i++) { const s = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * 0.13; fan.push(base + s + rnd(-g.spread, g.spread) * 0.5); }
  for (const a of fan) fireBullet(m, a, g, M, true);
  FX.muzzleFlash(m.clone(), V3(Math.sin(base), 0, Math.cos(base)), g.pellets ? 1.6 : 1.1); P.mlight.position.copy(m); P.mlight.intensity = 25;
  sfx(g.snd, g.snd === 'smg' || g.snd === 'rifle' ? 0.35 : 0.5); shake(g.shake);
  if (P.ammo <= 0) { P.reloadT = g.reload / (1 + 0.3 * (P.skills.rof || 0) * 0.3); sfx('reload', 0.4); }
}
const tracerGeo = new THREE.BoxGeometry(0.06, 0.06, 1); tracerGeo.translate(0, 0, -0.5);
const nadeGeo = new THREE.SphereGeometry(0.16, 10, 8);
function fireBullet(from, ang, g, M, fromPlayer, opts = {}) {
  const dir = V3(Math.sin(ang), 0, Math.cos(ang)); const speed = g.speed || 48;
  let mesh; if (g.gl) { mesh = new THREE.Mesh(nadeGeo, new THREE.MeshStandardMaterial({ color: 0x3a4a2a, roughness: 0.5 })); }
  else { mesh = new THREE.Mesh(tracerGeo, MAT.tracer); mesh.scale.z = g.pellets ? 1.1 : 1.8; mesh.lookAt(dir.clone().negate()); }
  mesh.position.copy(from); world.add(mesh);
  const crit = Math.random() < M.crit;
  bullets.push({ pos: from.clone(), dir, speed, mesh, dmg: g.dmg * M.dmg * (crit ? 2.2 : 1), crit, pierce: (g.pierce || 0) + (P.skills.pierce || 0), range: g.range + 3, trav: 0, hit: new Set(), knock: g.knock || 0.4, gl: g.gl, fromPlayer, src: opts.src });
}
function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i]; const step = b.speed * dt; let done = false;
    const nx = b.pos.x + b.dir.x * step, nz = b.pos.z + b.dir.z * step;
    const tb = segBlocked(b.pos.x, b.pos.z, nx, nz);
    // zombies along the segment
    near(b.pos.x, b.pos.z, step + 2, _near);
    let hits = [];
    for (const z of _near) { if (!z.alive || b.hit.has(z.id) || z.rise > 0.3) continue;
      const ex = z.pos.x - b.pos.x, ez = z.pos.z - b.pos.z; const t = (ex * b.dir.x + ez * b.dir.z) / step; if (t < 0 || t > tb) continue;
      const px = ex - b.dir.x * t * step, pz = ez - b.dir.z * t * step; if (px * px + pz * pz < (z.d.r + 0.15) ** 2) hits.push([t, z]); }
    hits.sort((a, c) => a[0] - c[0]);
    for (const [, z] of hits) {
      b.hit.add(z.id);
      if (b.gl) { explode(z.pos.x, z.pos.z, b.gl, b.dmg, {}); done = true; break; }
      damageZombie(z, b.dmg, b.crit, b.dir, b.knock);
      FX.gooSplat(V3(z.pos.x, 1, z.pos.z), 0x7fd23a, 3);
      if (b.fromPlayer && P.skills.boom && Math.random() < 0.12 * P.skills.boom) explode(z.pos.x, z.pos.z, 2.2, b.dmg * 0.8, { small: true });
      if (b.fromPlayer && P.skills.frost) z.slow = Math.min(0.6, 0.15 + P.skills.frost * 0.07);
      if (b.fromPlayer && P.hero.id === 'jax') z.burn = Math.max(z.burn, 1.2);
      if (b.pierce-- <= 0) { done = true; break; }
    }
    // barrels
    if (!done) for (const br of barrels) { if (!br.alive) continue; const ex = br.pos.x - b.pos.x, ez = br.pos.z - b.pos.z; const t = (ex * b.dir.x + ez * b.dir.z) / step; if (t < 0 || t > 1) continue; const px = ex - b.dir.x * t * step, pz = ez - b.dir.z * t * step; if (px * px + pz * pz < 0.5 * 0.5) { if (b.gl) explode(br.pos.x, br.pos.z, b.gl, b.dmg, {}); hitBarrel(br, b.dmg); done = true; break; } }
    if (!done && tb < 1) { const hp = V3(b.pos.x + b.dir.x * step * tb, b.pos.y, b.pos.z + b.dir.z * step * tb); if (b.gl) explode(hp.x, hp.z, b.gl, b.dmg, {}); else FX.sparks(hp, b.dir.clone().multiplyScalar(-2), 3); done = true; }
    b.pos.x = nx; b.pos.z = nz; b.trav += step; b.mesh.position.copy(b.pos);
    if (b.gl) b.pos.y = 0.9 + Math.sin(Math.min(1, b.trav / b.range) * Math.PI) * 1.2;
    if (b.trav > b.range) { if (b.gl) explode(b.pos.x, b.pos.z, b.gl, b.dmg, {}); done = true; }
    if (done) { world.remove(b.mesh); bullets.splice(i, 1); }
  }
}
function damageZombie(z, dmg, crit, dir, knockAmt = 0.3, opts = {}) {
  if (!z.alive) return;
  if (z.d.armor && !opts.pure) dmg *= 1 - z.d.armor;
  z.hp -= dmg; z.hitT = 1;
  if (dir && !z.d.boss) { const k = knockAmt * (z.d.elite ? 0.2 : 1); z.pos.x += dir.x * k * 0.4; z.pos.z += dir.z * k * 0.4; }
  dmgNum(z.pos, dmg, crit ? 'crit' : '');
  if (Math.random() < 0.3) sfx('hit', 0.25);
  if (z.hp <= 0) killZombie(z);
}
function killZombie(z) {
  z.alive = false; z.deadT = 0; P.kills++; G.waveKilled += z.special ? 0 : 1; if (z.special) G.waveSpecialKilled++;
  if (z.d.boss || z.d.elite) { // big drops
    boomFX(V3(z.pos.x, 0.5, z.pos.z), 4); shake(0.7); sfx('explosion', 0.6);
    for (let i = 0; i < 12; i++) dropGem(z.pos.x + rnd(-2, 2), z.pos.z + rnd(-2, 2), Math.ceil(z.d.xp / 12)); dropCoin(z.pos.x, z.pos.z, z.d.coin);
    if (G.bossZ === z) { G.bossZ = null; $('bossBarW').style.display = 'none'; }
    const others = zombies.find(o => o.alive && (o.d.boss || o.d.elite)); if (others) setBoss(others);
    if (z.d.elite) dropItem('medkit', z.pos.x + 1, z.pos.z);
  } else {
    dropGem(z.pos.x, z.pos.z, z.d.xp);
    if (Math.random() < 0.35) dropCoin(z.pos.x + 0.4, z.pos.z, z.d.coin);
    if (Math.random() < 0.012) dropItem('medkit', z.pos.x, z.pos.z); else if (Math.random() < 0.006) dropItem('magnet', z.pos.x, z.pos.z);
  }
  if (z.d.burst) { later(0.25, () => { explode(z.pos.x, z.pos.z, 3.2, 0, { goo: true }); hazard('goo', z.pos.x, z.pos.z, 2.6, 5, 10 + G.stage * 6); }); }
  if (Math.random() < 0.5) decal(MAT.blood, z.pos.x, z.pos.z, rnd(0.9, 1.6));
  FX.gooSplat(V3(z.pos.x, 1, z.pos.z), 0x6cc23a, 8); if (Math.random() < 0.4) sfx('zdeath', 0.3);
  P.ult = Math.min(1, P.ult + (z.d.boss ? 0.5 : z.d.elite ? 0.25 : 0.012));
  later(2.2, () => { world.remove(z.c.root); const i = zombies.indexOf(z); if (i >= 0) zombies.splice(i, 1); });
}
const scorchMat = new THREE.MeshBasicMaterial({ map: TEX.shadow, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
const scorches = [];
function boomFX(p, R) {
  const V = V3; FX.emit({ pos: p.clone().setY(p.y + 0.6), tex: 'glow', life: 0.25, size0: R * 0.6, size1: R * 1.6, floor: false });
  for (let i = 0; i < 16; i++) FX.emit({ pos: p.clone().add(V(rnd(-.5, .5), rnd(.2, 1), rnd(-.5, .5))), tex: 'flame', vel: V(rnd(-6, 6), rnd(2, 8), rnd(-6, 6)), life: rnd(.3, .6), size0: rnd(1, 2) * R / 4, size1: 0.3, drag: 3, floor: false });
  for (let i = 0; i < 18; i++) FX.emit({ pos: p.clone().setY(p.y + 0.3), tex: 'spark', vel: V(rnd(-12, 12), rnd(3, 12), rnd(-12, 12)), life: rnd(.3, .8), size0: .12, size1: .05, grav: 16, stretch: .12, aspect: 3 });
  for (let i = 0; i < 8; i++) FX.emit({ pos: p.clone().add(V(rnd(-1, 1), rnd(.5, 1.5), rnd(-1, 1))), tex: 'smoke', additive: false, color: 0x2e2b2a, vel: V(rnd(-2, 2), rnd(1.5, 4), rnd(-2, 2)), life: rnd(1.2, 2), size0: 1, size1: 3.2, drag: 1, floor: false });
  FX.emit({ pos: p.clone().setY(0.2), tex: 'ring', life: 0.35, size0: 0.5, size1: R * 2.4, floor: false });
  const d = decal(scorchMat, p.x, p.z, R * 0.9); d.position.y = 0.02 + scorches.length * 0.0004; scorches.push(d); if (scorches.length > 24) world.remove(scorches.shift());
}
function explode(x, z, R, dmg, o = {}) {
  const p = V3(x, 0.4, z);
  if (o.goo) { for (let i = 0; i < 14; i++) FX.gooSplat(V3(x, 1, z), 0x8cff3a, 2); FX.emit({ pos: V3(x, 0.6, z), tex: 'glow', life: 0.3, size0: 1, size1: R * 2, color: 0x8cff3a }); sfx('vomit', 0.5); }
  else { if (o.small) { FX.emit({ pos: V3(x, 0.6, z), tex: 'glow', life: 0.2, size0: 0.6, size1: R * 1.8 }); for (let i = 0; i < 6; i++) FX.flame(V3(x + rnd(-.5, .5), 0.4, z + rnd(-.5, .5)), 0.8); sfx('explosion', 0.25, 1.4); }
    else { boomFX(p, R); sfx('explosion', 0.7); shake(Math.min(1, R * 0.12)); flashLight(x, z, R); } }
  if (o.enemy) { if (P.pos.distanceTo(p.setY(0)) < R + P.r) { hurtPlayer(dmg, null); knock(P, V3(P.pos.x - x, 0, P.pos.z - z).normalize(), 4); } return; }
  if (dmg > 0) { near(x, z, R + 1, _near); for (const zz of _near) { if (!zz.alive) continue; const d = Math.hypot(zz.pos.x - x, zz.pos.z - z); if (d < R + zz.d.r) damageZombie(zz, dmg * (1 - d / (R + zz.d.r) * 0.5), false, V3(zz.pos.x - x, 0, zz.pos.z - z).normalize(), 2, { pure: true }); } }
  for (const b of barrels) if (b.alive && Math.hypot(b.pos.x - x, b.pos.z - z) < R * 0.9) later(0.12, () => hitBarrel(b, 99));
  if (o.barrel && P.pos.distanceTo(V3(x, 0, z)) < R * 0.7) hurtPlayer(12, null);
}
const flashes = [];
function flashLight(x, z, R) { const l = new THREE.PointLight(0xff9a40, 80, R * 4, 1.5); l.position.set(x, 2, z); world.add(l); flashes.push({ l, t: 0.35 }); }
function hitBarrel(b, dmg) {
  if (!b.alive) return; b.hp -= dmg; FX.sparks(b.pos.clone().setY(0.8), null, 3);
  if (b.hp <= 0) { b.alive = false; world.remove(b.mesh); const i = colliders.indexOf(b.col); if (i >= 0) colliders.splice(i, 1);
    const R = b.big ? 5.5 : 4.2; const M = heroMul(); explode(b.pos.x, b.pos.z, R, (90 + G.wave * 12) * (1 + G.stage * 0.8) * M.dmg, { barrel: true });
    hazard('fire', b.pos.x, b.pos.z, 2.2, 4, 18 * (1 + G.stage * 0.8)); }
}
function hazard(kind, x, z, r, life, dps, enemy) {
  const m = new THREE.Mesh(flatGeo, kind === 'fire' ? MAT.fire : MAT.goo); m.position.set(x, 0.04, z); m.scale.setScalar(r * 2.2); world.add(m);
  hazards.push({ kind, pos: V3(x, 0, z), r, life, t: 0, dps, m, enemy: kind === 'goo' || enemy });
}
function updateHazards(dt) {
  for (let i = hazards.length - 1; i >= 0; i--) { const h = hazards[i]; h.t += dt; const k = h.t / h.life;
    h.m.material.opacity = 1; h.m.scale.setScalar(h.r * 2.2 * (k > 0.85 ? (1 - k) / 0.15 : Math.min(1, h.t * 4)));
    if (h.kind === 'fire') { if (Math.random() < 0.6) FX.flame(V3(h.pos.x + rnd(-h.r, h.r) * 0.7, 0.2, h.pos.z + rnd(-h.r, h.r) * 0.7), 0.9); if (Math.random() < 0.2) FX.ember(V3(h.pos.x, 0.5, h.pos.z)); }
    else if (Math.random() < 0.15) FX.emit({ pos: V3(h.pos.x + rnd(-h.r, h.r) * 0.6, 0.2, h.pos.z + rnd(-h.r, h.r) * 0.6), tex: 'glow', color: 0x8cff3a, vel: V3(0, 0.8, 0), life: 0.6, size0: 0.2, size1: 0.05 });
    if (h.enemy) { if (P.pos.distanceTo(h.pos) < h.r) { P.gooT = (P.gooT || 0) + dt; if (P.gooT > 0.5) { P.gooT = 0; hurtPlayer(h.dps * 0.5, null, true); } } }
    else { near(h.pos.x, h.pos.z, h.r + 1, _near); for (const z of _near) if (z.alive && z.pos.distanceTo(h.pos) < h.r + z.d.r * 0.5) { z.burn = Math.max(z.burn, 1.5); z.burnDps = Math.max(z.burnDps || 0, h.dps); } }
    if (h.t >= h.life) { world.remove(h.m); hazards.splice(i, 1); }
  }
}
// ---------- enemy projectiles ----------
const spitGeo = new THREE.SphereGeometry(0.28, 10, 8), rockGeo = new THREE.DodecahedronGeometry(0.6);
function spit(z, n) {
  for (let i = 0; i < n; i++) { const tgt = P.pos.clone().add(V3(rnd(-1.5, 1.5) * (n > 1 ? 2 : 0.5), 0, rnd(-1.5, 1.5) * (n > 1 ? 2 : 0.5)));
    const m = new THREE.Mesh(spitGeo, new THREE.MeshStandardMaterial({ color: 0x8cff3a, emissive: 0x4a9a10, emissiveIntensity: 1 })); world.add(m);
    const tele = teleRing(tgt.x, tgt.z, 1.6, 0x8cff3a);
    enemyShots.push({ kind: 'spit', from: z.pos.clone().setY(1.4), to: tgt, t: 0, dur: 1.0 + i * 0.12, m, tele, dmg: z.dmg * 0.9 }); }
  sfx('spit', 0.5);
}
function rock(z, tgt) { const m = new THREE.Mesh(rockGeo, new THREE.MeshStandardMaterial({ color: 0x6a5a4a, roughness: 1 })); m.castShadow = true; world.add(m);
  enemyShots.push({ kind: 'rock', from: z.pos.clone().setY(3), to: tgt, t: 0, dur: 1.1, m, tele: teleRing(tgt.x, tgt.z, 2.6), dmg: z.dmg * 1.2 }); }
function teleRing(x, z, r, color = 0xff3020) { const m = new THREE.Mesh(flatGeo, MAT.ring.clone()); m.material.color.set(color); m.position.set(x, 0.05, z); m.scale.setScalar(r * 2); world.add(m); return m; }
function updTele(ab, pos, dir, len) {
  if (!ab.tele) { ab.tele = new THREE.Mesh(flatGeo, MAT.ring.clone()); ab.tele.material.opacity = 0.7; world.add(ab.tele); }
  const m = ab.tele; m.material.opacity = 0.45 + Math.sin(G.t * 20) * 0.2;
  if (dir) { m.material.map = null; m.material.color.set(0xff2010); m.material.opacity = 0.35; m.scale.set(1.8, 1, len); m.position.set(pos.x + dir.x * len / 2, 0.05, pos.z + dir.z * len / 2); m.rotation.y = Math.atan2(dir.x, dir.z); }
  else { m.scale.setScalar(len * 2); m.position.set(pos.x, 0.05, pos.z); }
}
function clearTele(ab) { if (ab.tele) { world.remove(ab.tele); ab.tele = null; } }
function updateEnemyShots(dt) {
  for (let i = enemyShots.length - 1; i >= 0; i--) { const s = enemyShots[i]; s.t += dt; const k = Math.min(1, s.t / s.dur);
    s.m.position.lerpVectors(s.from, s.to, k); s.m.position.y = lerp(s.from.y, 0.3, k) + Math.sin(k * Math.PI) * 4; s.m.rotation.x += dt * 6;
    s.tele.material.opacity = 0.4 + k * 0.5;
    if (k >= 1) { world.remove(s.m); world.remove(s.tele); enemyShots.splice(i, 1);
      if (s.kind === 'spit') { hazard('goo', s.to.x, s.to.z, 1.7, 4, s.dmg * 0.8); FX.gooSplat(s.to.clone().setY(0.4), 0x8cff3a, 10); if (P.pos.distanceTo(s.to) < 1.6) hurtPlayer(s.dmg, null); }
      else { boomFX(s.to.clone().setY(0.3), 2.4); shake(0.5); sfx('explosion', 0.5, 0.7); if (P.pos.distanceTo(s.to) < 2.6) { hurtPlayer(s.dmg, null); knock(P, V3(P.pos.x - s.to.x, 0, P.pos.z - s.to.z).normalize(), 5); } } }
  }
}
function knock(ent, dir, amt) { ent.kb = dir.clone().multiplyScalar(amt); }
function hurtPlayer(dmg, src, dot) {
  if (!P.alive || P.inv > 0) return;
  if (P.skills.shield && P.shieldT <= 0 && !dot) { P.shieldT = 11 - P.skills.shield * 2; FX.emit({ pos: P.pos.clone().setY(1), tex: 'ring', life: 0.3, size0: 1, size1: 3, color: 0x6ad0ff }); sfx('pickup', 0.5); return; }
  P.hp -= dmg; if (!dot) { P.inv = 0.35; shake(0.25); sfx('hurt', 0.6); $('vignette').style.boxShadow = 'inset 0 0 120px rgba(255,0,0,.55)'; setTimeout(() => $('vignette').style.boxShadow = '', 160); }
  dmgNum(P.pos, dmg, 'player');
  if (P.hp <= 0) { P.hp = 0; playerDown(); }
}
function playerDown() {
  P.alive = false; sfx('roar', 0.3, 1.6); setTension(0);
  later(1.2, () => { if (!P.revived) showRevive(); else endRun(false); });
}

// ---------- drops & pickups ----------
const gemGeo = new THREE.OctahedronGeometry(0.17), coinGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.06, 14);
const gemMats = [new THREE.MeshStandardMaterial({ color: 0x5affc8, emissive: 0x1aa070, emissiveIntensity: 1.2, roughness: 0.2 }), new THREE.MeshStandardMaterial({ color: 0x5ab0ff, emissive: 0x1a50c0, emissiveIntensity: 1.3, roughness: 0.2 }), new THREE.MeshStandardMaterial({ color: 0xff6aff, emissive: 0xa01aa0, emissiveIntensity: 1.3, roughness: 0.2 })];
const coinMat = new THREE.MeshStandardMaterial({ color: 0xffc83d, emissive: 0x8a5a00, emissiveIntensity: 0.6, metalness: 0.8, roughness: 0.3 });
function dropGem(x, z, v) { const m = new THREE.Mesh(gemGeo, gemMats[v >= 4 ? 2 : v >= 2 ? 1 : 0]); m.position.set(x, 0.4, z); m.scale.setScalar(v >= 4 ? 1.5 : v >= 2 ? 1.2 : 1); world.add(m); drops.push({ kind: 'gem', v, pos: V3(x, 0, z), m, t: 0 }); }
function dropCoin(x, z, v) { const m = new THREE.Mesh(coinGeo, coinMat); m.position.set(x, 0.4, z); m.rotation.x = Math.PI / 2; world.add(m); drops.push({ kind: 'coin', v, pos: V3(x, 0, z), m, t: 0 }); }
async function dropItem(kind, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); world.add(g);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 4, 16, 1, true), new THREE.MeshBasicMaterial({ color: kind === 'medkit' ? 0x7dff4a : 0x5ab0ff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); beam.position.y = 2; g.add(beam);
  const d = { kind, pos: V3(x, 0, z), m: g, t: 0, item: true }; drops.push(d);
  if (kind === 'medkit') { const p = await itemProto('medkit'); if (p) { const c = p.clone(true); c.scale.multiplyScalar(1.6); c.position.y = 0.3; g.add(c); d.spin = c; } }
  else { const mm = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.1, 8, 20, Math.PI * 1.4), new THREE.MeshStandardMaterial({ color: 0xff3030, metalness: 0.6, roughness: 0.3 })); mm.position.y = 0.6; g.add(mm); d.spin = mm; }
}
async function dropCrate() { // weapon supply crate
  let x, z; for (let k = 0; k < 30; k++) { const a = Math.random() * 6.28, r = rnd(4, 9); x = clamp(P.pos.x + Math.cos(a) * r, -MAP.w / 2 + 3, MAP.w / 2 - 3); z = clamp(P.pos.z + Math.sin(a) * r, -MAP.h / 2 + 3, MAP.h / 2 - 3); const [i, j] = cellOf(x, z); if (!FF.block[j * FF.nx + i] && FF.dist[j * FF.nx + i] < 40) break; }
  const opts = GUN_ORDER.filter(id => id !== P.gunId && GUNS[id].cost <= 1500 + G.stage * 2500 + G.wave * 300); const id = pick(opts.length ? opts : GUN_ORDER);
  const g = new THREE.Group(); g.position.set(x, 0, z); world.add(g);
  const box = boxMesh(1.1, 0.7, 0.8, new THREE.MeshStandardMaterial({ color: 0x3e5a2a, roughness: 0.7 })); box.position.y = 0.35; g.add(box);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 6, 18, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc83d, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); beam.position.y = 3; g.add(beam);
  const d = { kind: 'gun', gun: id, pos: V3(x, 0, z), m: g, t: 0, item: true, life: 25 }; drops.push(d);
  const p = await weaponProto(id); if (p) { const w = cloneWeapon(p); w.scale.multiplyScalar(1.6); w.position.y = 1.2; g.add(w); d.spin = w; }
  toast(`📦 Weapon drop: ${GUNS[id].name}`);
}
function updateDrops(dt) {
  const M = heroMul();
  for (let i = drops.length - 1; i >= 0; i--) { const d = drops[i]; d.t += dt;
    const dist = Math.hypot(d.pos.x - P.pos.x, d.pos.z - P.pos.z);
    if (!d.item) { d.m.rotation.y += dt * 3; d.m.position.y = 0.35 + Math.sin(d.t * 4 + i) * 0.08;
      if (d.pull || dist < M.magnet || G.magnetAll) { d.pull = true; const s = Math.min(1, dt * 12); d.pos.x += (P.pos.x - d.pos.x) * s; d.pos.z += (P.pos.z - d.pos.z) * s; }
      d.m.position.x = d.pos.x; d.m.position.z = d.pos.z;
      if (dist < 0.6) { world.remove(d.m); drops.splice(i, 1); if (d.kind === 'gem') addXP(d.v); else { P.coins += d.v; sfx('pickup', 0.15, 1.6); } }
      else if (d.t > 40 && !d.pull) { world.remove(d.m); drops.splice(i, 1); } continue; }
    if (d.spin) { d.spin.rotation.y += dt * 2; }
    if (d.life && d.t > d.life) { world.remove(d.m); drops.splice(i, 1); continue; }
    if (dist < 1.2) { world.remove(d.m); drops.splice(i, 1);
      if (d.kind === 'medkit') { const h = P.hpMax * 0.35; P.hp = Math.min(P.hpMax, P.hp + h); dmgNum(P.pos, h, 'heal'); sfx('heal', 0.6); }
      else if (d.kind === 'magnet') { G.magnetAll = 1.5; sfx('ding', 0.6); toast('🧲 Collected everything!'); }
      else if (d.kind === 'gun') { equipGun(d.gun); sfx('pickup_gun', 0.7); banner(GUNS[d.gun].name, 'NEW WEAPON!', '#ffc83d'); } }
  }
  if (G.magnetAll) { G.magnetAll -= dt; if (G.magnetAll <= 0) G.magnetAll = 0; }
}
function addXP(v) {
  P.xp += v; sfx('pickup', 0.08, 2);
  if (P.xp >= P.need) { P.xp -= P.need; P.lv++; P.need = Math.round(8 + P.lv * 5.5 + P.lv * P.lv * 0.35); G.pendingLv = (G.pendingLv || 0) + 1; }
}

// ---------- skills ----------
function rollSkills(n) { const keys = Object.keys(SKILLS).filter(k => (P.skills[k] || 0) < SKILLS[k].max); for (let i = keys.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [keys[i], keys[j]] = [keys[j], keys[i]]; } return keys.slice(0, n); }
function applySkill(k, silent) {
  P.skills[k] = (P.skills[k] || 0) + 1;
  if (k === 'hp') { const old = P.hpMax; P.hpMax *= 1.25; P.hp = Math.min(P.hpMax, P.hp + (P.hpMax - old) + P.hpMax * 0.25); }
  if (k === 'drone') rebuildDrones(); if (k === 'blades') rebuildBlades();
  renderSkillRow(); if (!silent) sfx('ding', 0.6);
}
function showLevelUp() {
  G.paused = true; G.inLv = true; const cards = $('cards'); cards.innerHTML = ''; const opts = rollSkills(3);
  if (!opts.length) { P.hp = P.hpMax; G.pendingLv = 0; G.paused = false; G.inLv = false; return; }
  opts.forEach((k, i) => { const s = SKILLS[k], lv = (P.skills[k] || 0) + 1; const el = document.createElement('div'); el.className = 'pick'; el.style.animationDelay = i * 0.07 + 's';
    el.innerHTML = `<div class="ic">${s.ic}</div><div><b>${s.name}</b><span>${s.d(lv)}</span></div><div class="lv">${lv === 1 ? 'NEW' : 'LV ' + lv}</div>`;
    el.onclick = () => { applySkill(k); $('lvl').classList.add('hide'); G.pendingLv--; G.paused = false; G.inLv = false; }; cards.appendChild(el); });
  $('rerollBtn').textContent = `🎲 Reroll (${P.rerolls})`; $('rerollBtn').disabled = P.rerolls <= 0;
  $('lvl').classList.remove('hide'); sfx('win', 0.5);
}
$('rerollBtn').onclick = () => { if (P.rerolls <= 0) return; P.rerolls--; G.inLv = false; showLevelUp(); };
function renderSkillRow() { $('skillsRow').innerHTML = Object.entries(P.skills).map(([k, l]) => `<div class="sk">${SKILLS[k].ic}<em>${l}</em></div>`).join(''); }
// drones
const drones = []; const bladeObjs = [];
function rebuildDrones() {
  drones.forEach(d => world.remove(d.m)); drones.length = 0; const n = P.skills.drone || 0;
  for (let i = 0; i < n; i++) { const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 0.5), new THREE.MeshStandardMaterial({ color: 0x2a2f38, metalness: 0.7, roughness: 0.3 })); g.add(body);
    for (const [x, z] of [[-.35, -.35], [.35, -.35], [-.35, .35], [.35, .35]]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 12), new THREE.MeshBasicMaterial({ color: 0x9adfff, transparent: true, opacity: 0.5 })); r.position.set(x, 0.1, z); g.add(r); }
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07), new THREE.MeshBasicMaterial({ color: 0xff3030 })); eye.position.set(0, -0.05, 0.25); g.add(eye); g.castShadow = true; world.add(g); drones.push({ m: g, a: i / n * 6.28, cd: rnd(0, 0.5) }); }
}
function rebuildBlades() {
  bladeObjs.forEach(b => world.remove(b)); bladeObjs.length = 0; const n = (P.skills.blades || 0) + 1;
  const geo = new THREE.CylinderGeometry(0.42, 0.42, 0.05, 16); const mat = new THREE.MeshStandardMaterial({ color: 0xd8dde6, metalness: 0.95, roughness: 0.15, emissive: 0x303540 });
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(geo, mat); const teeth = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.05, 4, 16), new THREE.MeshStandardMaterial({ color: 0xff5030, metalness: 0.6 })); teeth.rotation.x = Math.PI / 2; m.add(teeth); world.add(m); bladeObjs.push(m); }
}
function updateSkills(dt) {
  const M = heroMul(); const base = GUNS.pistol.dmg * M.dmg;
  // drones
  drones.forEach((d, i) => { d.a += dt * 1.6; d.m.position.set(P.pos.x + Math.cos(d.a) * 1.8, 2.3 + Math.sin(G.t * 3 + i) * 0.15, P.pos.z + Math.sin(d.a) * 1.8);
    d.cd -= dt; if (d.cd <= 0) { near(d.m.position.x, d.m.position.z, 11, _near); let best = null, bd = 11; for (const z of _near) { if (!z.alive) continue; const dd = z.pos.distanceTo(d.m.position.clone().setY(0)); if (dd < bd) { bd = dd; best = z; } }
      if (best) { d.cd = 0.45; const from = d.m.position.clone(); const ang = Math.atan2(best.pos.x - from.x, best.pos.z - from.z); fireBullet(from.setY(1.2), ang, { dmg: 10 + 4 * P.skills.drone, range: 12, spread: 0 }, { dmg: M.dmg, crit: M.crit }, false); sfx('smg', 0.12, 1.5); d.m.lookAt(best.pos.x, 2, best.pos.z); } } });
  // blades
  if (bladeObjs.length) { const n = bladeObjs.length, R = 2.1, sp = 3 + P.skills.blades * 0.6; bladeObjs.forEach((b, i) => { const a = G.t * sp + i / n * 6.28; b.position.set(P.pos.x + Math.cos(a) * R, 0.8, P.pos.z + Math.sin(a) * R); b.rotation.y += dt * 25;
    near(b.position.x, b.position.z, 1.5, _near); for (const z of _near) { if (!z.alive) continue; if (Math.hypot(z.pos.x - b.position.x, z.pos.z - b.position.z) < z.d.r + 0.45) { z.bladeCd = (z.bladeCd || 0) - dt; if (z.bladeCd <= 0) { z.bladeCd = 0.3; damageZombie(z, (14 + 7 * P.skills.blades) * M.dmg, false, V3(z.pos.x - P.pos.x, 0, z.pos.z - P.pos.z).normalize(), 1.5); FX.sparks(b.position.clone(), null, 2); } } } }); }
  // molotov rain
  if (P.skills.molotov) { P.molT = (P.molT ?? 2) - dt; if (P.molT <= 0) { P.molT = Math.max(2.2, 6 - P.skills.molotov * 0.7); const live = zombies.filter(z => z.alive && z.pos.distanceTo(P.pos) < 12);
    for (let i = 0; i < Math.min(live.length, 1 + Math.floor(P.skills.molotov / 2)); i++) { const z = pick(live); lob('molotov', z.pos.clone(), 1.6 + P.skills.molotov * 0.25, (10 + 6 * P.skills.molotov) * M.dmg); } } }
  // tesla
  if (P.skills.tesla) { P.teslaT = (P.teslaT ?? 1) - dt; if (P.teslaT <= 0) { P.teslaT = Math.max(1.2, 3 - P.skills.tesla * 0.3); tesla((25 + 12 * P.skills.tesla) * M.dmg, 2 + P.skills.tesla * 2); } }
  // mines
  if (P.skills.mines) { P.mineT -= dt; if (P.mineT <= 0 && Math.hypot(P.vel.x, P.vel.z) > 1) { P.mineT = Math.max(1, 3.4 - P.skills.mines * 0.55); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0x3a3a2a, emissive: 0xff2020, emissiveIntensity: 0.6 })); m.position.set(P.pos.x, 0.06, P.pos.z); world.add(m); mines.push({ pos: P.pos.clone(), m, t: 0, dmg: (40 + 20 * P.skills.mines) * M.dmg, R: 2.6 + P.skills.mines * 0.3 }); } }
  for (let i = mines.length - 1; i >= 0; i--) { const mn = mines[i]; mn.t += dt; mn.m.material.emissiveIntensity = 0.4 + (Math.sin(G.t * 10) > 0 ? 1 : 0); near(mn.pos.x, mn.pos.z, 1.5, _near); if (mn.t > 0.6 && _near.some(z => z.alive && z.pos.distanceTo(mn.pos) < 1.1) || mn.t > 30) { explode(mn.pos.x, mn.pos.z, mn.R, mn.dmg, {}); world.remove(mn.m); mines.splice(i, 1); } }
  // regen
  const reg = (P.skills.regen || 0) * 0.01 + (P.hero.id === 'mei' ? 0.015 : 0); if (reg && P.alive) { P.hp = Math.min(P.hpMax, P.hp + P.hpMax * reg * dt); }
  if (P.shieldT > 0) P.shieldT -= dt;
}
const lobs = [];
function lob(kind, to, R, dmg) { const from = P.pos.clone().setY(1.4); const m = new THREE.Group(); world.add(m); itemProto(kind === 'molotov' ? 'molotov' : 'frag').then(p => { if (p) { const c = p.clone(true); c.scale.multiplyScalar(1.8); m.add(c); } });
  const tele = teleRing(to.x, to.z, R, kind === 'molotov' ? 0xff8a20 : 0xffc83d); lobs.push({ kind, from, to, t: 0, dur: 0.75, m, R, dmg, tele }); }
function updateLobs(dt) { for (let i = lobs.length - 1; i >= 0; i--) { const l = lobs[i]; l.t += dt; const k = Math.min(1, l.t / l.dur); l.m.position.lerpVectors(l.from, l.to, k); l.m.position.y = lerp(1.4, 0.2, k) + Math.sin(k * Math.PI) * 3.2; l.m.rotation.x += dt * 12;
  if (k >= 1) { world.remove(l.m); world.remove(l.tele); lobs.splice(i, 1); if (l.kind === 'molotov') { hazard('fire', l.to.x, l.to.z, l.R, 4, l.dmg); sfx('fire', 0.5); boomFX(l.to.clone().setY(0.2), 1.2); } else explode(l.to.x, l.to.z, l.R, l.dmg, {}); } } }
const boltMat = new THREE.LineBasicMaterial({ color: 0x9adfff, transparent: true, blending: THREE.AdditiveBlending });
function tesla(dmg, jumps) {
  let cur = P.pos.clone(); const hit = new Set(); const pts = [cur.clone().setY(1.2)];
  for (let j = 0; j < jumps; j++) { near(cur.x, cur.z, 7, _near); let best = null, bd = 7; for (const z of _near) { if (!z.alive || hit.has(z)) continue; const d = z.pos.distanceTo(cur); if (d < bd) { bd = d; best = z; } } if (!best) break; hit.add(best); cur = best.pos.clone(); pts.push(cur.clone().setY(1.0)); damageZombie(best, dmg, false, null); best.slow = 0.5; }
  if (pts.length < 2) return; const zig = []; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; for (let k = 0; k <= 4; k++) { const p = a.clone().lerp(b, k / 4); if (k > 0 && k < 4) p.add(V3(rnd(-.35, .35), rnd(-.3, .3), rnd(-.35, .35))); zig.push(p); } }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(zig), boltMat); world.add(line); tracers.push({ m: line, t: 0.12 }); sfx('defib', 0.25);
  pts.slice(1).forEach(p => FX.emit({ pos: p, tex: 'glow', color: 0x9adfff, life: 0.2, size0: 0.8, size1: 0.2 }));
}
// grenade + ultimates
function useNade() { if (!P || !P.alive || P.nadeCd > 0 || G.paused) return; P.nadeCd = 7; const t = P.target && P.target.pos ? P.target.pos.clone() : P.pos.clone().add(V3(Math.sin(P.yaw) * 6, 0, Math.cos(P.yaw) * 6)); lob('frag', t, 3.6, 120 * heroMul().dmg * (1 + G.stage * 0.7)); sfx('swing', 0.5); }
function useUlt() {
  if (!P || !P.alive || P.ult < 1 || G.paused) return; P.ult = 0; const M = heroMul(); const u = P.hero.ult; banner(P.hero.ultName.toUpperCase(), '', '#ffc83d'); sfx('roar', 0.4, 1.4);
  if (u === 'inferno') { for (let k = 0; k < 10; k++) { const a = k / 10 * 6.28; hazard('fire', P.pos.x + Math.cos(a) * 3.2, P.pos.z + Math.sin(a) * 3.2, 1.8, 6, 60 * M.dmg * (1 + G.stage)); } explode(P.pos.x, P.pos.z, 4.5, 150 * M.dmg * (1 + G.stage * 0.8), {}); }
  else if (u === 'medic') { P.hp = Math.min(P.hpMax, P.hp + P.hpMax * 0.6); dmgNum(P.pos, P.hpMax * 0.6, 'heal'); P.inv = 3; sfx('heal', 0.8); FX.emit({ pos: P.pos.clone().setY(0.5), tex: 'ring', life: 0.5, size0: 1, size1: 16, color: 0x7dff4a });
    near(P.pos.x, P.pos.z, 8, _near); for (const z of _near) if (z.alive && z.pos.distanceTo(P.pos) < 8) { damageZombie(z, 100 * M.dmg * (1 + G.stage * 0.8), false, V3(z.pos.x - P.pos.x, 0, z.pos.z - P.pos.z).normalize(), 6, { pure: true }); z.slow = 0.7; } }
  else if (u === 'turret') { spawnTurret(); }
  else if (u === 'storm') { let k = 0; const fire = () => { if (!P.alive) return; const g = GUNS[P.gunId]; for (let i = 0; i < 24; i++) fireBullet(P.pos.clone().setY(1.0), i / 24 * 6.283 + k * 0.13, { dmg: 30 * (1 + G.stage), range: 14, pierce: 2 }, M, true); sfx('ak', 0.5); shake(0.2); if (++k < 6) later(0.18, fire); }; fire(); }
}
const turrets = [];
async function spawnTurret() {
  const g = new THREE.Group(); g.position.copy(P.pos).add(V3(Math.sin(P.yaw) * 1.5, 0, Math.cos(P.yaw) * 1.5)); world.add(g);
  const legM = new THREE.MeshStandardMaterial({ color: 0x333, metalness: 0.7 }); for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1), legM); l.position.set(Math.cos(i * 2.1) * 0.3, 0.5, Math.sin(i * 2.1) * 0.3); l.rotation.set(Math.sin(i * 2.1) * 0.4, 0, -Math.cos(i * 2.1) * 0.4); g.add(l); }
  const head = new THREE.Group(); head.position.y = 1.05; g.add(head); const p = await weaponProto('m60'); if (p) { const w = cloneWeapon(p); w.scale.multiplyScalar(1.5); head.add(w); }
  turrets.push({ g, head, t: 14, cd: 0 }); FX.smokePuff(g.position.clone(), 1);
}
function updateTurrets(dt) { const M = heroMul(); for (let i = turrets.length - 1; i >= 0; i--) { const t = turrets[i]; t.t -= dt; t.cd -= dt; const pos = t.g.position;
  near(pos.x, pos.z, 16, _near); let best = null, bd = 16; for (const z of _near) { if (!z.alive) continue; const d = z.pos.distanceTo(pos); if (d < bd) { bd = d; best = z; } }
  if (best) { const a = Math.atan2(best.pos.x - pos.x, best.pos.z - pos.z); t.head.rotation.y = a + Math.PI; if (t.cd <= 0) { t.cd = 0.07; const from = pos.clone().setY(1.15).add(V3(Math.sin(a) * 0.8, 0, Math.cos(a) * 0.8)); fireBullet(from, a + rnd(-0.06, 0.06), { dmg: 26 * (1 + G.stage * 0.8), range: 16, pierce: 1 }, M, false); FX.muzzleFlash(from, V3(Math.sin(a), 0, Math.cos(a)), 1.2); sfx('ak', 0.2); } }
  if (t.t <= 0) { boomFX(pos.clone(), 1.5); world.remove(t.g); turrets.splice(i, 1); } } }

// ============================================================
//  HUD helpers
// ============================================================
const dnPool = []; const dnLive = [];
const _sp = V3();
function toScreen(pos, y) { _sp.set(pos.x, y, pos.z).project(camera); return [(_sp.x + 1) / 2 * innerWidth, (1 - _sp.y) / 2 * innerHeight]; }
function dmgNum(pos, v, cls) {
  if (dnLive.length > 40 && cls !== 'player') return;
  let el = dnPool.pop(); if (!el) { el = document.createElement('div'); $('dmgLayer').appendChild(el); }
  el.className = 'dn ' + (cls || ''); el.textContent = (cls === 'heal' ? '+' : cls === 'player' ? '-' : '') + (v >= 100 ? Math.round(v) : v >= 10 ? Math.round(v) : v.toFixed(1)); el.style.display = 'block';
  dnLive.push({ el, x: pos.x + rnd(-0.3, 0.3), z: pos.z, y: cls === 'player' ? 2.1 : 1.8, t: 0, vx: rnd(-20, 20) });
}
function updDmgNums(dt) { for (let i = dnLive.length - 1; i >= 0; i--) { const d = dnLive[i]; d.t += dt; const [sx, sy] = toScreen(d, d.y); const k = d.t / 0.75;
  d.el.style.transform = `translate(${sx + d.vx * k - 15}px,${sy - k * 40 - 10}px) scale(${k < 0.15 ? 0.6 + k * 3 : 1})`; d.el.style.opacity = k > 0.6 ? (1 - k) / 0.4 : 1;
  if (k >= 1) { d.el.style.display = 'none'; dnPool.push(d.el); dnLive.splice(i, 1); } } }
let bannerT = null;
function banner(t, sub = '', color = '#fff') { const b = $('banner'); b.innerHTML = `<span style="color:${color}">${t}</span>${sub ? `<small>${sub}</small>` : ''}`; b.classList.add('on'); clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.remove('on'), 1900); }
let toastT = null; function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2200); }
let shakeA = 0; function shake(a) { shakeA = Math.min(1.2, shakeA + a); }
function updateHUD() {
  $('killTxt').textContent = P.kills; $('runCoin').textContent = P.coins;
  $('waveTxt').textContent = G.wave >= WAVES ? 'FINAL WAVE' : `WAVE ${G.wave}/${WAVES}`;
  $('waveBar').style.width = Math.min(100, (G.waveKilled + G.waveSpecialKilled * 5) / Math.max(1, G.waveTotal + G.waveNeedSpecial * 5) * 100) + '%';
  $('xpBar').style.width = (P.xp / P.need * 100) + '%'; $('lvTxt').textContent = 'LV ' + P.lv;
  if (G.bossZ) $('bossBar').style.width = Math.max(0, G.bossZ.hp / G.bossZ.hpMax * 100) + '%';
  const ar = $('bossArrow'); if (G.bossZ && G.bossZ.alive) { const [bx, by] = toScreen(G.bossZ.pos, 1.5); const W = innerWidth, H = innerHeight, m = 40;
    if (bx < 0 || bx > W || by < 90 || by > H) { const cx = W / 2, cy = H / 2; let dx = bx - cx, dy = by - cy; const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-3), (H / 2 - m - 60) / Math.abs(dy || 1e-3)); ar.style.display = 'block'; ar.style.left = (cx + dx * k) + 'px'; ar.style.top = (cy + dy * k) + 'px'; ar.style.transform = `translate(-50%,-50%) rotate(${Math.atan2(dy, dx)}rad)`; } else ar.style.display = 'none'; } else ar.style.display = 'none';
  const [sx, sy] = toScreen(P.pos, 2.15);  for (const [id, dy] of [['hpW', -26], ['ammoW', -16], ['reloadTxt', -42]]) { const e = $(id); e.style.left = sx + 'px'; e.style.top = (sy + dy - 4) + 'px'; }
  $('hpBar').style.width = (P.hp / P.hpMax * 100) + '%';
  const g = GUNS[P.gunId]; $('ammoBar').style.width = (P.reloadT > 0 ? (1 - P.reloadT / g.reload) * 100 : P.ammo / g.mag * 100) + '%'; $('reloadTxt').textContent = P.reloadT > 0 ? 'RELOADING' : '';
  $('ultCd').style.height = ((1 - P.ult) * 100) + '%'; $('ultBtn').classList.toggle('ready', P.ult >= 1);
  $('nadeCd').style.height = (Math.max(0, P.nadeCd) / 7 * 100) + '%';
}

// ============================================================
//  MAIN LOOP
// ============================================================
const clock = new THREE.Clock(); let fpsAcc = 0, fpsN = 0, lowCount = 0;
function tick() {
  requestAnimationFrame(tick);
  let dt = Math.min(0.05, clock.getDelta());
  // adaptive resolution on slow phones
  fpsAcc += dt; fpsN++; if (fpsAcc > 2) { const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; if (G.state === 'play' && fps < 40 && PR > 1) { lowCount++; if (lowCount >= 2) { PR = Math.max(1, PR - 0.25); renderer.setPixelRatio(PR); resize(); lowCount = 0; } } else lowCount = 0; }
  if (G.state === 'play' && !G.paused) update(dt);
  else if (G.state === 'menu') { menuCam(dt); }
  renderer.render(scene, camera);
}
function update(dt) {
  G.t += dt;
  for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const f = timers[i].fn; timers.splice(i, 1); f(); } }
  if (G.state !== 'play') return;
  hashAll();
  // ---- player ----
  if (P.alive) {
    const [mx, mz] = readMove(); const M = heroMul();
    const kb = P.kb ? P.kb : V3(); if (P.kb) { P.kb.multiplyScalar(Math.max(0, 1 - dt * 8)); if (P.kb.length() < 0.1) P.kb = null; }
    P.vel.set(mx * M.speed + kb.x, 0, mz * M.speed + kb.z); P.pos.addScaledVector(P.vel, dt); pushOut(P.pos, P.r);
    P.target = findTarget();
    let wantYaw = P.yaw; if (P.target) wantYaw = Math.atan2(P.target.pos.x - P.pos.x, P.target.pos.z - P.pos.z); else if (mx || mz) wantYaw = Math.atan2(mx, mz);
    P.yaw = lerpAngle(P.yaw, wantYaw, Math.min(1, dt * 14));
    playerFire(dt); P.inv -= dt; P.nadeCd -= dt;
    if (G.pendingLv > 0 && !G.inLv) showLevelUp();
  }
  animPlayer(dt);
  updateFlow();
  // ---- zombies ----
  for (const z of zombies) { if (z.alive && P.alive) zombieAI(z, dt);
    if (z.alive && z.burn > 0) { z.burn -= dt; z.burnTick = (z.burnTick || 0) - dt; if (z.burnTick <= 0) { z.burnTick = 0.4; damageZombie(z, (z.burnDps || 8) * 0.4, false, null, 0, { pure: true }); } if (Math.random() < 0.3) FX.flame(V3(z.pos.x, 0.8, z.pos.z), 0.6); } }
  separate();
  for (const z of zombies) animZombie(z, dt);
  director(dt);
  updateBullets(dt); updateEnemyShots(dt); updateHazards(dt); updateDrops(dt); updateSkills(dt); updateLobs(dt); updateTurrets(dt);
  for (let i = tracers.length - 1; i >= 0; i--) { tracers[i].t -= dt; if (tracers[i].t <= 0) { world.remove(tracers[i].m); tracers.splice(i, 1); } }
  for (let i = flashes.length - 1; i >= 0; i--) { const f = flashes[i]; f.t -= dt; f.l.intensity = Math.max(0, f.t / 0.35) * 80; if (f.t <= 0) { world.remove(f.l); flashes.splice(i, 1); } }
  for (const a of ANIMATED) { if (a.k === 'pulse') a.m.material.emissiveIntensity = 1 + Math.sin(G.t * 2 + a.ph) * 0.4; else if (a.k === 'flicker') a.m.intensity = Math.random() < 0.04 ? 2 : 30; else if (a.k === 'neon') a.m.material.emissiveIntensity = Math.sin(G.t * 1.3 + a.ph) > -0.85 ? 2.4 : 0.2; else if (a.k === 'fire' && a.pos.distanceTo(P.pos) < 26) { if (Math.random() < 0.5) FX.flame(a.pos.clone().add(V3(rnd(-.4, .4), 0, rnd(-.4, .4))), 1.2, 3); if (Math.random() < 0.05) FX.smokePuff(a.pos.clone().setY(a.pos.y + 1.5), 1); } }
  P.mlight.intensity *= 0.6;
  FX.updateFX(dt); updDmgNums(dt);
  // ---- camera ----
  const tgt = V3(P.pos.x, 0, P.pos.z);
  G.camT = G.camT ? G.camT.lerp(tgt, Math.min(1, dt * 6)) : tgt.clone();
  camera.position.copy(G.camT).add(CAM_OFF); shakeA = Math.max(0, shakeA - dt * 2.5);
  if (shakeA > 0) camera.position.add(V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(shakeA * 0.35));
  camera.lookAt(G.camT.x, 0, G.camT.z);
  sun.position.copy(G.camT).add(sun.userData.off); sun.target.position.copy(G.camT);
  updateHUD();
}
const _lp = V3();
function animPlayer(dt) {
  const c = P.c; const sp = Math.hypot(P.vel.x, P.vel.z); P.ph += dt * (2.5 + sp * 1.7);
  const pose = survivorPose({ ph: P.ph, amp: Math.min(1, sp / 5), t: G.t, aim: 0, recoil: Math.max(0, 1 - (G.t - P.shotT) * 10), shove: 0, reload: P.reloadT > 0 ? 0.5 + Math.sin(G.t * 12) * 0.5 : 0, melee: 0, incap: !P.alive, pinned: false });
  c.rig.apply(pose);
  const h = c.holder; h.rotation.y = P.yaw + Math.PI; h.rotation.x = P.alive ? 0 : -1.45; h.position.y = P.alive ? 0 : 0.12;
  // moving backwards while shooting: no special pose, just faster steps
  c.root.position.set(P.pos.x, 0, P.pos.z); c.root.visible = !(P.inv > 0 && P.alive && Math.sin(G.t * 40) > 0.3 && P.inv < 0.3);
  const hand = c.rig.hand; if (hand) { hand.updateWorldMatrix(true, false); _lp.setFromMatrixPosition(hand.matrixWorld); h.worldToLocal(_lp); P.gunPivot.position.copy(_lp); P.gunPivot.rotation.set(0, 0, 0); }
  P.gunPivot.visible = P.alive;
  // laser
  if (P.alive && P.target) { const m = muzzlePos(_muz); const tp = P.target.pos; const dx = tp.x - m.x, dz = tp.z - m.z; const L = Math.hypot(dx, dz);
    P.laser.visible = true; P.laser.position.set(m.x, m.y, m.z); P.laser.scale.set(L, 1, 1); P.laser.rotation.set(0, Math.atan2(-dz, dx), 0); P.laser.material.opacity = 0.75; }
  else P.laser.visible = false;
}

// ============================================================
//  RUN FLOW
// ============================================================
function clearWorld() {
  world.clear(); colliders.length = 0; zombies.length = 0; bullets.length = 0; drops.length = 0; hazards.length = 0; barrels.length = 0; enemyShots.length = 0; mines.length = 0; tracers.length = 0; timers.length = 0; spawnQ.length = 0; ANIMATED.length = 0; lobs.length = 0; turrets.length = 0; drones.length = 0; bladeObjs.length = 0; flashes.length = 0;
  FX.clearFX(); dnLive.forEach(d => { d.el.style.display = 'none'; dnPool.push(d.el); }); dnLive.length = 0; G.bossZ = null; $('bossBarW').style.display = 'none';
}
async function startRun(stageIdx) {
  initAudio(); setMix({ master: SAVE.sound ? 0.8 : 0 });
  G.stage = stageIdx; G.state = 'loading'; showLoading(true, 'Building ' + STAGES[stageIdx].name + '…');
  clearWorld(); G.t = 0; G.wave = 0; G.waveDone = false; G.pendingLv = 0; G.inLv = false; G.magnetAll = 0; G.paused = false;
  const st = STAGES[stageIdx];
  const needed = new Set([SAVE.hero, ...st.pool.map(p => p[0]), ...st.elite, ...st.boss, 'walker_male', 'walker_female', 'pouncer']);
  let done = 0; const all = [...needed].map(id => loadGLB(id).then(() => { done++; $('lbar').style.width = (done / needed.size * 80) + '%'; }));
  all.push(weaponProto(SAVE.gun), itemProto('medkit'), itemProto('frag'), itemProto('molotov'));
  await Promise.all(all);
  if (st.id === 'yard') await buildYard(); else if (st.id === 'lab') await buildLab(); else await buildStreet();
  $('lbar').style.width = '100%';
  buildGrid(); await spawnPlayer(); FF.cx = -1; updateFlow();
  $('ultIc').textContent = P.hero.ultIc;
  renderSkillRow();
  // warm up shaders
  renderer.compile(scene, camera);
  showLoading(false); $('menu').classList.add('hide'); $('hud').classList.remove('hide'); $('hint').classList.remove('hide');
  G.state = 'play'; startAmbience(); G.camT = null;
  later(1.2, () => startWave(1));
}
function showLoading(on, txt) { $('loading').classList.toggle('hide', !on); if (txt) $('ltxt').textContent = txt; if (on) $('lbar').style.width = '0%'; }
function showRevive() {
  G.paused = true; $('result').classList.remove('hide'); $('resTitle').textContent = 'YOU FELL!'; $('resTitle').className = 'lose';
  $('resStats').innerHTML = `<div style="grid-column:span 2">Get back up with half health and a shockwave?</div>`;
  $('resBtns').innerHTML = ''; const a = btn('❤️ REVIVE (FREE)', 'green', () => { $('result').classList.add('hide'); P.revived = true; P.alive = true; P.hp = P.hpMax * 0.5; P.inv = 2.5; G.paused = false;
    near(P.pos.x, P.pos.z, 9, _near); for (const z of _near) if (z.alive && !z.d.boss) damageZombie(z, 9999, false, null, 0, { pure: true }); FX.emit({ pos: P.pos.clone().setY(0.5), tex: 'ring', life: 0.5, size0: 1, size1: 18, color: 0x7dff4a }); sfx('defib', 0.7); setTension(0.4); });
  const b = btn('GIVE UP', 'red', () => { $('result').classList.add('hide'); endRun(false); }); $('resBtns').append(a, b);
}
function btn(t, cls, fn) { const b = document.createElement('button'); b.className = 'btn ' + cls; b.textContent = t; b.onclick = () => { sfx('ui', 0.6); fn(); }; return b; }
function endRun(win) {
  if (G.state !== 'play') return; G.state = 'over'; G.paused = true; setTension(0);
  const bonus = 1 + 0.1 * hqLv('coin'); const waveCoins = (G.wave - (win ? 0 : 1)) * 12 * (1 + G.stage);
  const total = Math.round((P.coins + waveCoins + (win ? 250 * (G.stage + 1) : 0)) * bonus);
  SAVE.coins += total; const key = STAGES[G.stage].id; SAVE.best[key] = Math.max(SAVE.best[key] || 0, win ? WAVES : G.wave - 1);
  if (win) { SAVE.stars[key] = Math.max(SAVE.stars[key] || 0, P.revived ? 2 : 3); if (G.stage + 1 >= SAVE.unlocked && G.stage + 1 < STAGES.length) { SAVE.unlocked = G.stage + 2; SAVE.stage = G.stage + 1; } }
  save();
  $('resTitle').textContent = win ? 'STAGE CLEAR!' : 'DEFEATED'; $('resTitle').className = win ? 'win' : 'lose';
  $('resStats').innerHTML = `<div><b>${win ? WAVES : G.wave}</b>Wave reached</div><div><b>${P.kills}</b>Zombies killed</div><div><b>LV ${P.lv}</b>Run level</div><div><b>+${total}</b>Coins earned</div>` + (win && G.stage + 1 < STAGES.length ? `<div style="grid-column:span 2;color:var(--g)">🔓 ${STAGES[G.stage + 1].name} unlocked!</div>` : '');
  $('resBtns').innerHTML = ''; $('resBtns').append(btn('🛡️ BACK TO HQ', 'green', toMenu), btn('↻ PLAY AGAIN', 'gray', () => { $('result').classList.add('hide'); startRun(G.stage); }));
  later(0, () => {}); $('result').classList.remove('hide'); sfx(win ? 'win' : 'roar', 0.7);
}
function togglePause() { if (G.state !== 'play' || G.inLv) return; G.paused = !G.paused; $('pause').classList.toggle('hide', !G.paused); }
$('pauseBtn').onclick = togglePause; $('resumeBtn').onclick = togglePause;
$('quitBtn').onclick = () => { $('pause').classList.add('hide'); G.paused = false; endRun(false); };
$('soundBtn').onclick = () => { SAVE.sound = !SAVE.sound; save(); setMix({ master: SAVE.sound ? 0.8 : 0 }); $('soundBtn').textContent = SAVE.sound ? '🔊 SOUND ON' : '🔇 SOUND OFF'; };
$('ultBtn').addEventListener('touchstart', e => { e.stopPropagation(); useUlt(); }, { passive: true }); $('ultBtn').addEventListener('mousedown', e => { e.stopPropagation(); useUlt(); });
$('nadeBtn').addEventListener('touchstart', e => { e.stopPropagation(); useNade(); }, { passive: true }); $('nadeBtn').addEventListener('mousedown', e => { e.stopPropagation(); useNade(); });

// ============================================================
//  MENU / HQ
// ============================================================
let tab = 'play';
function toMenu() {
  G.state = 'menu'; G.paused = false; clearWorld(); $('result').classList.add('hide'); $('hud').classList.add('hide'); $('menu').classList.remove('hide'); setTension(0); renderMenu();
}
function menuCam() {}
function renderMenu() {
  $('coinTxt').textContent = SAVE.coins.toLocaleString(); $('hqLv').textContent = 'HQ LV.' + hqLevel();
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.t === tab));
  const B = $('tabBody'); let h = '';
  if (tab === 'play') {
    const hero = HEROES.find(x => x.id === SAVE.hero), gun = GUNS[SAVE.gun];
    h += `<div id="playRow"><button class="btn green" id="playBtn">▶ PLAY</button></div>`;
    h += `<div class="card row" style="font-size:13px;justify-content:space-between"><span>🧑 <b>${hero.name}</b> · ${hero.role}</span><span>${gun.ic} <b>${gun.name}</b></span></div>`;
    STAGES.forEach((s, i) => { const lock = i >= SAVE.unlocked; const stars = SAVE.stars[s.id] || 0;
      h += `<div class="stage ${i === SAVE.stage ? 'sel' : ''}" data-s="${i}" style="background-image:${s.art}"><div><div class="nm">${i + 1}. ${s.name}</div><div class="sub">${s.sub}${SAVE.best[s.id] ? ` · Best: wave ${SAVE.best[s.id]}` : ''}</div></div>
        <div class="stars">${'⭐'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>${lock ? `<div class="lock">🔒 Clear stage ${i} to unlock</div>` : ''}</div>`; });
  } else if (tab === 'hero') {
    HEROES.forEach(x => { const own = SAVE.heroes.includes(x.id), sel = SAVE.hero === x.id;
      h += `<div class="card hero"><img src="assets/sprites/${x.sprite}.png" alt=""><div class="info"><b>${x.name}</b>${x.role}<br>✦ ${x.perk}<br>${x.ultIc} Ult: ${x.ultName}</div>
      ${sel ? `<button class="btn gray sm" disabled>USING</button>` : own ? `<button class="btn green sm" data-hero="${x.id}">SELECT</button>` : `<button class="btn sm" data-buyhero="${x.id}" ${SAVE.coins < x.cost ? 'disabled' : ''}>💰 ${x.cost}</button>`}</div>`; });
  } else if (tab === 'arms') {
    GUN_ORDER.forEach(id => { const g = GUNS[id], own = SAVE.guns.includes(id), sel = SAVE.gun === id; const dps = Math.round(g.dmg * (g.pellets || 1) / g.rof);
      h += `<div class="card up"><div class="ic">${g.ic}</div><div class="info"><b>${g.name}</b>DPS ${dps} · Range ${g.range}m · Mag ${g.mag}${g.pierce ? ' · Pierce ' + g.pierce : ''}${g.gl ? ' · Explosive' : ''}</div>
      ${sel ? `<button class="btn gray sm" disabled>EQUIPPED</button>` : own ? `<button class="btn green sm" data-gun="${id}">EQUIP</button>` : `<button class="btn sm" data-buygun="${id}" ${SAVE.coins < g.cost ? 'disabled' : ''}>💰 ${g.cost}</button>`}</div>`; });
    h += `<div style="font-size:12px;opacity:.7;text-align:center">Tip: supply drops after each wave let you swap guns mid-run.</div>`;
  } else {
    h += `<div class="card" style="text-align:center"><div class="big" style="font-size:24px">🛡️ HQ LEVEL ${hqLevel()}</div><div style="font-size:12px;opacity:.8">Every upgrade makes all heroes stronger.</div></div>`;
    Object.entries(HQ_UP).forEach(([k, u]) => { const lv = hqLv(k), max = lv >= u.max, cost = hqCost(k);
      h += `<div class="card up"><div class="ic">${u.ic}</div><div class="info"><b>${u.name} <span style="opacity:.7;font-size:12px">LV ${lv}/${u.max}</span></b>${u.d}<div class="pips">${Array.from({ length: Math.min(u.max, 15) }, (_, i) => `<span class="${i < lv ? 'on' : ''}"></span>`).join('')}</div></div>
      ${max ? `<button class="btn gray sm" disabled>MAX</button>` : `<button class="btn sm" data-up="${k}" ${SAVE.coins < cost ? 'disabled' : ''}>⬆ ${cost}</button>`}</div>`; });
  }
  B.innerHTML = h;
  B.querySelectorAll('.stage').forEach(e => e.onclick = () => { const i = +e.dataset.s; if (i < SAVE.unlocked) { SAVE.stage = i; save(); sfx('ui', 0.5); renderMenu(); } });
  const pb = $('playBtn'); if (pb) pb.onclick = () => { initAudio(); sfx('ui', 0.6); startRun(SAVE.stage); };
  B.querySelectorAll('[data-hero]').forEach(e => e.onclick = () => { SAVE.hero = e.dataset.hero; save(); sfx('ui'); renderMenu(); });
  B.querySelectorAll('[data-buyhero]').forEach(e => e.onclick = () => { const x = HEROES.find(q => q.id === e.dataset.buyhero); if (SAVE.coins < x.cost) return; SAVE.coins -= x.cost; SAVE.heroes.push(x.id); SAVE.hero = x.id; save(); sfx('win', 0.6); renderMenu(); });
  B.querySelectorAll('[data-gun]').forEach(e => e.onclick = () => { SAVE.gun = e.dataset.gun; save(); sfx('ui'); renderMenu(); });
  B.querySelectorAll('[data-buygun]').forEach(e => e.onclick = () => { const id = e.dataset.buygun; if (SAVE.coins < GUNS[id].cost) return; SAVE.coins -= GUNS[id].cost; SAVE.guns.push(id); SAVE.gun = id; save(); sfx('pickup_gun', 0.6); renderMenu(); });
  B.querySelectorAll('[data-up]').forEach(e => e.onclick = () => { const k = e.dataset.up, c = hqCost(k); if (SAVE.coins < c) return; SAVE.coins -= c; SAVE.hq[k] = hqLv(k) + 1; save(); sfx('ding', 0.6); renderMenu(); });
}
document.querySelectorAll('.tab').forEach(t => t.onclick = () => { initAudio(); tab = t.dataset.t; sfx('ui', 0.5); renderMenu(); });

// ============================================================
//  BOOT
// ============================================================
(async function boot() {
  const pre = ['jax', 'walker_male', 'walker_female'];
  let n = 0; await Promise.all(pre.map(id => loadGLB(id).then(() => { n++; $('lbar').style.width = (n / pre.length * 100) + '%'; })));
  showLoading(false); toMenu(); tick();
  // debug hook for automated tests
  window.__waves = { G, get P() { return P; }, zombies, startRun, SAVE, applySkill, camera, renderer, scene, update, banner };
})();
