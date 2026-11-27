// ===== Particle FX: flames, smoke, sparks, muzzle flashes, explosions =====
import * as THREE from '../lib/three.module.min.js';

function tex(draw, w = 64, h = 64) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
export const TEXFX = {
  flame: tex((g, w, h) => { // teardrop flame
    const gr = g.createRadialGradient(w / 2, h * 0.68, 2, w / 2, h * 0.6, w * 0.5);
    gr.addColorStop(0, 'rgba(255,255,220,1)'); gr.addColorStop(0.25, 'rgba(255,220,90,0.95)'); gr.addColorStop(0.55, 'rgba(255,120,20,0.7)'); gr.addColorStop(1, 'rgba(200,30,0,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2, 2); g.bezierCurveTo(w * 0.9, h * 0.45, w * 0.95, h * 0.95, w / 2, h - 2); g.bezierCurveTo(w * 0.05, h * 0.95, w * 0.1, h * 0.45, w / 2, 2); g.fill();
  }),
  glow: tex((g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,230,150,0.8)'); gr.addColorStop(1, 'rgba(255,140,30,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }),
  star: tex((g, w, h) => { // muzzle flash star
    g.translate(w / 2, h / 2); const gr = g.createRadialGradient(0, 0, 0, 0, 0, w / 2); gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.35, 'rgba(255,210,90,0.95)'); gr.addColorStop(1, 'rgba(255,120,0,0)');
    g.fillStyle = gr; g.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = i % 2 ? w * 0.16 : w * 0.5 * (0.7 + Math.random() * 0.3); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill();
  }, 128, 128),
  smoke: tex((g, w, h) => { for (let i = 0; i < 6; i++) { const x = w / 2 + (Math.random() - 0.5) * w * 0.35, y = h / 2 + (Math.random() - 0.5) * h * 0.35; const gr = g.createRadialGradient(x, y, 0, x, y, w * 0.32); gr.addColorStop(0, 'rgba(200,200,200,0.55)'); gr.addColorStop(1, 'rgba(120,120,120,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); } }),
  spark: tex((g, w, h) => { const gr = g.createLinearGradient(0, h / 2, w, h / 2); gr.addColorStop(0, 'rgba(255,200,80,0)'); gr.addColorStop(0.7, 'rgba(255,240,180,1)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = gr; g.fillRect(0, h / 2 - 3, w, 6); }, 64, 16),
  ring: tex((g, w, h) => { g.strokeStyle = 'rgba(255,220,160,0.9)'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 6, 0, Math.PI * 2); g.stroke(); }, 128, 128),
  scorch: tex((g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(10,8,8,0.85)'); gr.addColorStop(0.6, 'rgba(20,15,12,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }, 128, 128),
  goo: tex((g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }),
};

const MATS = {};
function mat(texName, additive, color) {
  const k = texName + (additive ? 'A' : 'N') + (color ?? '');
  if (!MATS[k]) MATS[k] = new THREE.SpriteMaterial({ map: TEXFX[texName], transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, color: color ?? 0xffffff, fog: true });
  return MATS[k];
}

const live = []; const pool = []; let root = null; const MAX = 420;
export function initFX(scene) { root = new THREE.Group(); scene.add(root); }
export function clearFX() { live.forEach(p => { p.s.visible = false; pool.push(p.s); }); live.length = 0; decals.forEach(d => d.parent && d.parent.remove(d)); decals.length = 0; }

// generic particle
export function emit(o) {
  if (!root || live.length >= MAX) return null;
  let s = pool.pop(); if (!s) { s = new THREE.Sprite(); root.add(s); }
  s.material = o.material || mat(o.tex || 'glow', o.additive !== false, o.color); s.visible = true;
  s.position.copy(o.pos); s.material.rotation = 0;
  const p = { s, vel: o.vel ? o.vel.clone() : new THREE.Vector3(), life: o.life || 0.5, t: 0, s0: o.size0 ?? 0.3, s1: o.size1 ?? 0, a0: o.alpha ?? 1, grav: o.grav ?? 0, drag: o.drag ?? 0, stretch: o.stretch || 0, aspect: o.aspect || 1, floor: o.floor ?? true };
  s.scale.set(p.s0 * p.aspect, p.s0, 1); live.push(p); return p;
}
export function updateFX(dt) {
  for (let i = live.length - 1; i >= 0; i--) {
    const p = live[i]; p.t += dt; const k = p.t / p.life;
    if (k >= 1) { p.s.visible = false; pool.push(p.s); live.splice(i, 1); continue; }
    p.vel.y -= p.grav * dt; if (p.drag) p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
    p.s.position.addScaledVector(p.vel, dt);
    if (p.floor && p.s.position.y < 0.03) { p.s.position.y = 0.03; p.vel.y = Math.abs(p.vel.y) * 0.3; p.vel.x *= 0.6; p.vel.z *= 0.6; }
    const sz = p.s0 + (p.s1 - p.s0) * k;
    const st = p.stretch ? 1 + p.vel.length() * p.stretch : 1;
    p.s.scale.set(sz * p.aspect * st, sz, 1);
    // sprites share materials, so fade via scale for additive and keep opacity shared
    if (k > 0.6) p.s.scale.multiplyScalar(1 - (k - 0.6) / 0.4 * 0.9);
  }
}

// ---------- presets ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const r = (a, b) => a + Math.random() * (b - a);
export function muzzleFlash(pos, dir, big = 1) {
  emit({ pos, tex: 'star', life: 0.05, size0: 0.35 * big, size1: 0.5 * big, floor: false });
  emit({ pos: pos.clone().addScaledVector(dir, 0.12 * big), tex: 'flame', life: 0.06, size0: 0.25 * big, size1: 0.1, floor: false });
  if (Math.random() < 0.5) emit({ pos, tex: 'smoke', additive: false, color: 0x8a8a8a, vel: dir.clone().multiplyScalar(0.6).add(V(0, 0.4, 0)), life: 0.6, size0: 0.1, size1: 0.45 * big, floor: false });
}
export function sparks(pos, normalish, n = 6) {
  for (let i = 0; i < n; i++) emit({ pos, tex: 'spark', vel: V(r(-3, 3), r(1, 5), r(-3, 3)).add(normalish || V(0, 0, 0)), life: r(0.15, 0.35), size0: 0.08, size1: 0.04, grav: 14, stretch: 0.25, aspect: 3 });
  emit({ pos, tex: 'glow', life: 0.08, size0: 0.25, size1: 0.1 });
  emit({ pos, tex: 'smoke', additive: false, color: 0x9a948a, vel: V(0, 0.6, 0), life: 0.5, size0: 0.1, size1: 0.4 });
}
export function gooSplat(pos, color, n = 5) {
  for (let i = 0; i < n; i++) emit({ pos, tex: 'goo', additive: false, color, vel: V(r(-2, 2), r(0.5, 3), r(-2, 2)), life: r(0.3, 0.6), size0: r(0.08, 0.16), size1: 0.03, grav: 12 });
}
export function flame(pos, scale = 1, rise = 2.2) {
  emit({ pos, tex: 'flame', vel: V(r(-0.2, 0.2), r(rise * 0.6, rise), r(-0.2, 0.2)), life: r(0.35, 0.65), size0: r(0.5, 0.9) * scale, size1: 0.1 * scale, floor: false });
}
export function ember(pos) { emit({ pos, tex: 'glow', vel: V(r(-0.6, 0.6), r(1.5, 3.5), r(-0.6, 0.6)), life: r(0.6, 1.2), size0: 0.06, size1: 0.02, floor: false }); }
export function smokePuff(pos, scale = 1, color = 0x3a3634) { emit({ pos, tex: 'smoke', additive: false, color, vel: V(r(-0.3, 0.3), r(0.8, 1.6), r(-0.3, 0.3)), life: r(1.2, 2.0), size0: 0.5 * scale, size1: 2.0 * scale, floor: false }); }
export function explosionFX(pos, R = 5) {
  emit({ pos: pos.clone().setY(pos.y + 0.6), tex: 'glow', life: 0.25, size0: R * 0.6, size1: R * 1.6, floor: false });
  for (let i = 0; i < 18; i++) emit({ pos: pos.clone().add(V(r(-0.5, 0.5), r(0.2, 1), r(-0.5, 0.5))), tex: 'flame', vel: V(r(-6, 6), r(2, 8), r(-6, 6)), life: r(0.3, 0.6), size0: r(1, 2), size1: 0.3, drag: 3, floor: false });
  for (let i = 0; i < 24; i++) emit({ pos: pos.clone().setY(pos.y + 0.3), tex: 'spark', vel: V(r(-12, 12), r(3, 12), r(-12, 12)), life: r(0.3, 0.8), size0: 0.12, size1: 0.05, grav: 16, stretch: 0.12, aspect: 3 });
  for (let i = 0; i < 12; i++) emit({ pos: pos.clone().add(V(r(-1, 1), r(0.5, 1.5), r(-1, 1))), tex: 'smoke', additive: false, color: 0x2e2b2a, vel: V(r(-2, 2), r(1.5, 4), r(-2, 2)), life: r(1.5, 2.6), size0: 1, size1: 4, drag: 1, floor: false });
  const ring = emit({ pos: pos.clone().setY(0.2), tex: 'ring', life: 0.35, size0: 0.5, size1: R * 2.4, floor: false });
  scorch(pos.x, pos.z, R * 0.6, Math.max(0, pos.y - 0.3));
}
// ---------- ground decals ----------
const decals = []; const decalGeo = new THREE.PlaneGeometry(1, 1); decalGeo.rotateX(-Math.PI / 2);
const scorchMat = new THREE.MeshBasicMaterial({ map: TEXFX.scorch, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
export function scorch(x, z, size, y = 0) {
  if (!root) return; const m = new THREE.Mesh(decalGeo, scorchMat); m.position.set(x, y + 0.025 + decals.length * 0.0005, z); m.scale.setScalar(size * 2); m.rotation.y = Math.random() * 6; root.parent.add(m); decals.push(m);
  if (decals.length > 40) { const d = decals.shift(); d.parent && d.parent.remove(d); }
}
