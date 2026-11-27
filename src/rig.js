// ===== Procedural skeletal animation for Mixamo-rigged Tripo models =====
// Rotations are given in MODEL space (X = character's left, Y = up, Z = forward),
// so they work regardless of each bone's local axis orientation.
import * as THREE from '../lib/three.module.min.js';

const ORDER = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion(), _d = new THREE.Quaternion(), _pinv = new THREE.Quaternion(), _w = new THREE.Quaternion(), _v = new THREE.Vector3();

export class Rig {
  constructor(model) {
    this.model = model; this.b = {};
    model.traverse(o => { if (o.isBone) { const n = o.name.replace(/^.*mixamorig\d*[:_]?/i, ''); if (!this.b[n]) this.b[n] = o; } });
    this.list = ORDER.map(n => this.b[n]).filter(Boolean);
    this.list.forEach(b => { b.userData.rest = b.quaternion.clone(); b.userData.short = b.name.replace(/^.*mixamorig\d*[:_]?/i, ''); b.userData.mq = new THREE.Quaternion(); b.userData.pin = this.list.includes(b.parent) ? null : undefined; });
    this.ok = !!(this.b.Hips && this.b.LeftUpLeg && this.b.RightUpLeg);
    model.updateMatrixWorld(true);
    const inv = model.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.parentQ = new Map(); // model-space quaternion of non-animated parents (rest)
    for (const b of this.list) if (!this.list.includes(b.parent)) this.parentQ.set(b, inv.clone().multiply(b.parent.getWorldQuaternion(new THREE.Quaternion())));
    this.mq = new Map();
    this.hand = this.b.RightHand || null;
  }
  // pose: { BoneName: [[axisVec, angle], ...] }
  apply(pose) {
    for (const b of this.list) {
      const u = b.userData; b.quaternion.copy(u.rest);
      const pq = u.pin === null ? b.parent.userData.mq : this.parentQ.get(b);
      const rots = pose[u.short];
      if (rots) {
        _pinv.copy(pq).invert();
        for (let i = 0; i < rots.length; i++) { const r = rots[i]; if (!r[1]) continue; _q.setFromAxisAngle(r[0], r[1]); _d.copy(_pinv).multiply(_q).multiply(pq); b.quaternion.premultiply(_d); }
      }
      u.mq.copy(pq).multiply(b.quaternion);
    }
  }
}

// ---------- pose builders ----------
const add = (p, bone, axis, ang) => { (p[bone] || (p[bone] = [])).push([axis, ang]); };
export function legs(p, ph, amp) {
  add(p, 'LeftUpLeg', X, -Math.sin(ph) * 0.65 * amp); add(p, 'RightUpLeg', X, Math.sin(ph) * 0.65 * amp);
  add(p, 'LeftLeg', X, Math.max(0, Math.cos(ph)) * 0.95 * amp + 0.05); add(p, 'RightLeg', X, Math.max(0, -Math.cos(ph)) * 0.95 * amp + 0.05);
  add(p, 'LeftFoot', X, -Math.sin(ph) * 0.2 * amp); add(p, 'RightFoot', X, Math.sin(ph) * 0.2 * amp);
}
export function armsSwing(p, ph, amp) {
  add(p, 'LeftArm', X, Math.sin(ph) * 0.5 * amp); add(p, 'RightArm', X, -Math.sin(ph) * 0.5 * amp);
  add(p, 'LeftArm', Z, -0.18); add(p, 'RightArm', Z, 0.18);
  add(p, 'LeftForeArm', X, -0.25 - Math.max(0, Math.sin(ph)) * 0.4 * amp); add(p, 'RightForeArm', X, -0.25 - Math.max(0, -Math.sin(ph)) * 0.4 * amp);
}
export function breathe(p, t, k = 1) { add(p, 'Spine', X, Math.sin(t * 2.2) * 0.025 * k); add(p, 'Head', X, Math.sin(t * 2.2 + 1) * 0.03 * k); }

// survivor: walking/running while holding a gun at the hip/shoulder
export function survivorPose(o) {
  const p = {}; const { ph, amp, t, aim, recoil, shove, reload, melee, incap, pinned } = o;
  if (incap) { add(p, 'RightArm', X, -1.7); add(p, 'RightForeArm', X, -0.3); add(p, 'LeftArm', Z, 0.9); add(p, 'Head', X, -0.4); add(p, 'LeftUpLeg', X, -0.3); add(p, 'RightLeg', X, 0.6); return p; }
  if (pinned) { add(p, 'LeftArm', X, -2.2 + Math.sin(t * 14) * 0.3); add(p, 'RightArm', X, -2.0 + Math.cos(t * 13) * 0.3); add(p, 'LeftForeArm', X, -1.2); add(p, 'RightForeArm', X, -1.2); legs(p, t * 10, 0.6); return p; }
  legs(p, ph, amp); breathe(p, t, 1 - amp);
  add(p, 'Spine', Y, Math.sin(ph) * 0.08 * amp); add(p, 'Spine', X, 0.08 * amp);
  if (melee) { // swing
    const s = Math.sin(Math.min(1, melee) * Math.PI);
    add(p, 'RightArm', X, -1.0 - s * 1.2); add(p, 'RightArm', Y, -s * 0.9); add(p, 'Spine1', Y, -s * 0.5); add(p, 'RightForeArm', X, -0.6);
    add(p, 'LeftArm', X, -0.6); add(p, 'LeftArm', Z, -0.3);
    return p;
  }
  const pitch = Math.max(-0.7, Math.min(0.7, aim || 0));
  // gun hold: right hand on grip, left hand supporting
  add(p, 'RightArm', X, -1.15 - pitch - recoil * 0.6); add(p, 'RightArm', Z, 0.15); add(p, 'RightForeArm', X, -0.45);
  add(p, 'LeftArm', X, -1.05 - pitch - recoil * 0.4 + reload * 0.8); add(p, 'LeftArm', Z, -0.55); add(p, 'LeftForeArm', X, -0.7 - reload * 0.6); add(p, 'LeftForeArm', Y, 0.4);
  add(p, 'Spine2', X, -pitch * 0.3); add(p, 'Head', X, -pitch * 0.4);
  if (shove) { const s = Math.sin(Math.min(1, shove) * Math.PI); add(p, 'LeftArm', X, -0.6 * s); add(p, 'Spine1', Y, s * 0.4); }
  return p;
}

// infected
export function zombiePose(type, o) {
  const p = {}; const { ph, amp, t, attack, special, crouch, dead } = o;
  const a = attack ? Math.sin(Math.min(1, attack) * Math.PI) : 0;
  if (o.climb) { add(p, 'LeftArm', X, -2.7 + Math.sin(t * 14) * 0.25); add(p, 'RightArm', X, -2.7 - Math.sin(t * 14) * 0.25); add(p, 'Spine', X, 0.45); add(p, 'Head', X, -0.4); add(p, 'LeftUpLeg', X, -1.1 + Math.sin(t * 14) * 0.4); add(p, 'RightUpLeg', X, -0.4 - Math.sin(t * 14) * 0.4); add(p, 'LeftLeg', X, 1.2); add(p, 'RightLeg', X, 0.8); return p; }
  switch (type) {
    case 'wailer':
      if (crouch) { // sitting crying, hugging knees
        add(p, 'LeftUpLeg', X, -0.8); add(p, 'RightUpLeg', X, -0.8); add(p, 'LeftLeg', X, 1.2); add(p, 'RightLeg', X, 1.2);
        add(p, 'Spine', X, 0.5 + Math.sin(t * 11) * 0.03); add(p, 'Spine1', X, 0.2); add(p, 'Head', X, 0.4 + Math.sin(t * 9) * 0.05);
        add(p, 'LeftArm', X, -0.9); add(p, 'RightArm', X, -0.9); add(p, 'LeftForeArm', X, -1.4); add(p, 'RightForeArm', X, -1.4);
        add(p, 'LeftArm', Z, -0.35); add(p, 'RightArm', Z, 0.35); return p;
      }
      legs(p, ph, amp * 1.2); add(p, 'Spine', X, 0.45); add(p, 'Head', X, -0.3);
      add(p, 'LeftArm', X, -1.0 - a); add(p, 'RightArm', X, -1.0 - a); add(p, 'LeftArm', Z, 0.4); add(p, 'RightArm', Z, -0.4); add(p, 'LeftForeArm', X, -0.2); add(p, 'RightForeArm', X, -0.2);
      return p;
    case 'juggernaut': case 'abomination': {
      legs(p, ph, amp * 0.8); add(p, 'Spine', X, 0.15 + amp * 0.1); breathe(p, t, 2);
      add(p, 'Spine', Y, Math.sin(ph) * 0.12 * amp);
      if (special === 'slam') { const s = Math.min(1, o.sp); add(p, 'LeftArm', X, -2.6 * (s < 0.8 ? s / 0.8 : (1 - s) * 5)); add(p, 'RightArm', X, -2.6 * (s < 0.8 ? s / 0.8 : (1 - s) * 5)); add(p, 'Spine', X, s > 0.8 ? 0.5 : -0.2); }
      else if (special === 'throw') { const s = Math.min(1, o.sp); add(p, 'RightArm', X, s < 0.7 ? -2.8 * s / 0.7 : -2.8 + (s - 0.7) * 6); add(p, 'Spine1', Y, -0.4 * s); add(p, 'Spine', X, -0.2); }
      else if (special === 'roar') { add(p, 'LeftArm', Z, 0.9); add(p, 'RightArm', Z, -0.9); add(p, 'Head', X, -0.5); add(p, 'Spine', X, -0.25); add(p, 'LeftForeArm', X, -1.2); add(p, 'RightForeArm', X, -1.2); }
      else { armsSwing(p, ph, amp * 1.2); add(p, 'LeftArm', Z, 0.2); add(p, 'RightArm', Z, -0.2); add(p, 'RightArm', X, -a * 1.8); add(p, 'Spine1', Y, a * 0.5); }
      return p;
    }
    case 'pouncer':
      if (o.leap) { add(p, 'LeftArm', X, -2.4); add(p, 'RightArm', X, -2.4); add(p, 'LeftUpLeg', X, 0.6); add(p, 'RightUpLeg', X, 0.6); add(p, 'Spine', X, 0.3); return p; }
      if (o.pinning) { add(p, 'Spine', X, 0.9); add(p, 'LeftUpLeg', X, -1.4); add(p, 'RightUpLeg', X, -1.4); add(p, 'LeftLeg', X, 1.8); add(p, 'RightLeg', X, 1.8); add(p, 'LeftArm', X, -1.2 + Math.sin(t * 18) * 0.6); add(p, 'RightArm', X, -1.2 - Math.sin(t * 18) * 0.6); return p; }
      legs(p, ph, amp); add(p, 'LeftUpLeg', X, -0.7); add(p, 'RightUpLeg', X, -0.7); add(p, 'LeftLeg', X, 1.0); add(p, 'RightLeg', X, 1.0);
      add(p, 'Spine', X, 0.6); add(p, 'Head', X, -0.4); add(p, 'LeftArm', X, -0.9); add(p, 'RightArm', X, -0.9); add(p, 'LeftForeArm', X, -0.4); add(p, 'RightForeArm', X, -0.4);
      return p;
    case 'rider':
      if (o.pinning) { add(p, 'LeftUpLeg', X, -1.3); add(p, 'RightUpLeg', X, -1.3); add(p, 'LeftUpLeg', Z, 0.7); add(p, 'RightUpLeg', Z, -0.7); add(p, 'LeftLeg', X, 1.5); add(p, 'RightLeg', X, 1.5); add(p, 'LeftArm', X, -1.6); add(p, 'RightArm', X, -2.4 + Math.sin(t * 9) * 0.5); return p; }
      legs(p, ph, amp * 1.1); add(p, 'Spine', X, 0.5); add(p, 'Head', X, -0.5 + Math.sin(t * 7) * 0.2); add(p, 'Head', Z, Math.sin(t * 5) * 0.3);
      add(p, 'LeftArm', Z, 0.7 + Math.sin(t * 6) * 0.3); add(p, 'RightArm', Z, -0.7 - Math.sin(t * 6) * 0.3); return p;
    case 'rammer':
      legs(p, ph, amp * (o.charge ? 1.3 : 0.8)); add(p, 'Spine', X, o.charge ? 0.7 : 0.25);
      add(p, 'RightArm', X, o.charge ? -1.0 : -0.3 - a * 1.6); add(p, 'RightArm', Z, -0.2); add(p, 'LeftArm', X, -0.3); add(p, 'LeftForeArm', X, -1.0);
      if (o.pinning && !o.charge) { add(p, 'RightArm', X, -2.4 + Math.abs(Math.sin(t * 7)) * 2.0); }
      return p;
    case 'lasher':
      legs(p, ph, amp * 0.8); add(p, 'Spine', X, 0.3); add(p, 'Head', X, o.pinning ? -0.3 : 0.1);
      add(p, 'LeftArm', X, o.pinning ? -0.9 : -0.3); add(p, 'RightArm', X, o.pinning ? -0.9 : -0.3); add(p, 'LeftForeArm', X, -0.6); add(p, 'RightForeArm', X, -0.6);
      armsSwing(p, ph, amp * 0.4); return p;
    case 'spewer':
      legs(p, ph, amp * 0.9); add(p, 'Spine', X, 0.15 - a * 0.6); add(p, 'Head', X, -a * 0.8);
      armsSwing(p, ph, amp * 0.7); add(p, 'LeftArm', Z, 0.3); add(p, 'RightArm', Z, -0.3); return p;
    case 'bloater':
      legs(p, ph, amp * 0.7); add(p, 'Spine', Z, Math.sin(ph) * 0.12 * amp); add(p, 'Spine', X, -0.15 + a * 0.6); add(p, 'Head', X, a * 0.4);
      add(p, 'LeftArm', Z, 0.5); add(p, 'RightArm', Z, -0.5); armsSwing(p, ph, amp * 0.5); return p;
    case 'riot': { // armoured riot guard: stiff marching gait, forearms raised to guard the chest
      legs(p, ph, amp * 0.85); add(p, 'Spine', X, 0.1); add(p, 'Head', X, 0.05); add(p, 'Head', Z, Math.sin(t * 1.3 + o.seed) * 0.12);
      add(p, 'LeftArm', X, -0.75 - a * 1.0); add(p, 'RightArm', X, -0.75 - a * 1.0); add(p, 'LeftArm', Z, 0.35); add(p, 'RightArm', Z, -0.35);
      add(p, 'LeftForeArm', X, -1.5 + a * 1.3); add(p, 'RightForeArm', X, -1.5 + a * 1.3); add(p, 'Spine', Y, Math.sin(ph) * 0.07 * amp);
      if (dead) { add(p, 'LeftArm', Z, 1.2); add(p, 'RightArm', Z, -1.2); } return p; }
    case 'clown': { // clown: big floppy-shoe waddle, flailing arms, lolling head
      legs(p, ph, amp * 0.95); add(p, 'Hips', Z, Math.sin(ph) * 0.16 * Math.max(0.3, amp)); add(p, 'Spine', Z, -Math.sin(ph) * 0.1 * amp); add(p, 'Spine', X, 0.12);
      add(p, 'Head', Z, Math.sin(t * 2.6 + o.seed) * 0.4); add(p, 'Head', X, -0.1);
      add(p, 'LeftArm', X, -1.4 + Math.sin(t * 8 + o.seed) * 0.55 - a * 0.7); add(p, 'RightArm', X, -1.4 - Math.sin(t * 8 + o.seed) * 0.55 - a * 0.7);
      add(p, 'LeftArm', Z, -0.35); add(p, 'RightArm', Z, 0.35); add(p, 'LeftForeArm', X, -0.3 + a); add(p, 'RightForeArm', X, -0.3 + a);
      if (dead) { add(p, 'LeftArm', Z, 1.2); add(p, 'RightArm', Z, -1.2); } return p; }
    case 'shopper': { // shopper: still clutching her handbag with one arm, reaching with the other
      legs(p, ph, amp); add(p, 'Spine', X, amp > 0.6 ? 0.3 : 0.15); add(p, 'Head', Z, Math.sin(t * 1.5 + o.seed) * 0.22); add(p, 'Head', X, -0.12);
      add(p, 'LeftArm', X, -0.25 - a * 0.4); add(p, 'LeftArm', Z, 0.15); add(p, 'LeftForeArm', X, -1.25);
      add(p, 'RightArm', X, -1.35 + Math.sin(ph) * 0.25 * amp - a * 0.7); add(p, 'RightArm', Z, 0.12); add(p, 'RightForeArm', X, -0.15 + a);
      add(p, 'Spine', Y, Math.sin(ph) * 0.15 * amp);
      if (dead) { add(p, 'LeftArm', Z, 1.2); add(p, 'RightArm', Z, -1.2); } return p; }
    case 'janitor': { // janitor: hunched, heavy shuffle, arms dangling and swinging
      legs(p, ph, amp * 0.8); add(p, 'Spine', X, 0.42); add(p, 'Spine1', X, 0.12); add(p, 'Head', X, -0.5); add(p, 'Head', Z, Math.sin(t * 1.1 + o.seed) * 0.2);
      add(p, 'LeftArm', X, -0.55 - Math.sin(ph) * 0.45 * amp - a * 1.0); add(p, 'RightArm', X, -0.55 + Math.sin(ph) * 0.45 * amp - a * 1.0);
      add(p, 'LeftArm', Z, -0.12); add(p, 'RightArm', Z, 0.12); add(p, 'LeftForeArm', X, -0.25 + a * 0.8); add(p, 'RightForeArm', X, -0.25 + a * 0.8);
      add(p, 'Spine', Y, Math.sin(ph) * 0.2 * amp);
      if (dead) { add(p, 'LeftArm', Z, 1.2); add(p, 'RightArm', Z, -1.2); } return p; }
    default: { // commons: classic zombie reach + shamble, frenzied when running
      const run = amp > 0.6;
      legs(p, ph, amp); add(p, 'Spine', X, run ? 0.35 : 0.18); add(p, 'Head', Z, Math.sin(t * 1.7 + o.seed) * 0.25); add(p, 'Head', X, -0.15);
      add(p, 'LeftArm', X, -1.25 - Math.sin(ph) * 0.25 * amp - a * 0.6); add(p, 'RightArm', X, -1.25 + Math.sin(ph) * 0.25 * amp - a * 0.6);
      add(p, 'LeftArm', Z, -0.15); add(p, 'RightArm', Z, 0.15);
      add(p, 'LeftForeArm', X, -0.15 + a); add(p, 'RightForeArm', X, -0.15 + a);
      add(p, 'Spine', Y, Math.sin(ph) * 0.15 * amp);
      if (dead) { add(p, 'LeftArm', Z, 1.2); add(p, 'RightArm', Z, -1.2); }
      return p;
    }
  }
}
