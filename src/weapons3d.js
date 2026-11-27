// ===== 3D weapon models: load, canonicalise (barrel → -Z, grip at origin), clone =====
import * as THREE from '../lib/three.module.min.js';

// rotY: degrees that align the model's barrel/blade with +X (measured by PCA)
// len: real length in metres (chibi-scaled). grip: 0..1 from the back where the hand holds.
export const WCFG = {
  pistol:        { model: 'w_glock', len: 0.25, grip: 0.3, kind: 'pistol', action: 'mag' },
  dual_pistols:  { model: 'w_glock', left: 'w_pistol', len: 0.25, grip: 0.3, kind: 'pistol', action: 'mag', dual: true },
  magnum:        { model: 'w_deagle', len: 0.33, grip: 0.27, kind: 'pistol', action: 'mag' },
  revolver:      { model: 'w_revolver', len: 0.3, grip: 0.25, kind: 'pistol', action: 'revolver' },
  smg:           { model: 'w_smg', len: 0.42, grip: 0.45, kind: 'smg', action: 'mag' },
  smg_silenced:  { model: 'w_smg_silenced', len: 0.62, grip: 0.4, kind: 'smg', action: 'mag', rotY: -31.8 },
  pump_shotgun:  { model: 'w_pump_shotgun', len: 0.85, grip: 0.3, kind: 'rifle', action: 'shell', pump: true, shell: 'red' },
  chrome_shotgun:{ model: 'w_chrome_shotgun', len: 0.85, grip: 0.3, kind: 'rifle', action: 'shell', pump: true, shell: 'red' },
  auto_shotgun:  { model: 'w_auto_shotgun', len: 0.9, grip: 0.28, kind: 'rifle', action: 'shell', shell: 'red' },
  combat_shotgun:{ model: 'w_combat_shotgun', len: 0.8, grip: 0.3, kind: 'rifle', action: 'shell', shell: 'red' },
  m16:           { model: 'w_m16', len: 0.85, grip: 0.3, kind: 'rifle', action: 'mag', rotY: -81.3 },
  ak47:          { model: 'w_ak47', len: 0.85, grip: 0.3, kind: 'rifle', action: 'mag' },
  scar:          { model: 'w_scar', len: 0.82, grip: 0.3, kind: 'rifle', action: 'mag' },
  hunting_rifle: { model: 'w_hunting_rifle', len: 1.0, grip: 0.28, kind: 'rifle', action: 'mag' },
  sniper_semi:   { model: 'w_sniper_semi', len: 1.05, grip: 0.28, kind: 'rifle', action: 'mag' },
  sniper_bolt:   { model: 'w_sniper_bolt', len: 1.1, grip: 0.26, kind: 'rifle', action: 'mag', bolt: true },
  m60:           { model: 'w_m60', len: 1.15, grip: 0.34, kind: 'rifle', action: 'belt' },
  launcher:      { model: 'w_launcher', len: 0.45, grip: 0.22, kind: 'smg', action: 'break', shell: 'none', vmOff: [0.05, -0.045, 0.02] },
  katana:        { model: 'w_katana', len: 1.0, grip: 0.08, kind: 'melee', rotY: 35.6, twoHand: true },
  machete:       { model: 'w_machete', len: 0.62, grip: 0.1, kind: 'melee' },
  fireaxe:       { model: 'w_fireaxe', len: 0.75, grip: 0.1, kind: 'melee', twoHand: true },
  bat:           { model: 'w_bat', len: 0.8, grip: 0.08, kind: 'melee', rotY: -14.9, twoHand: true },
  crowbar:       { model: 'w_crowbar', len: 0.65, grip: 0.15, kind: 'melee' },
  chainsaw:      { model: 'w_chainsaw', len: 0.85, grip: 0.18, kind: 'melee', twoHand: true, saw: true },
};
// item models: max dimension in metres when held/placed
export const ICFG = {
  medkit: { model: 'i_medkit', size: 0.42 }, defib: { model: 'i_defib', size: 0.42 }, pills: { model: 'i_pills', size: 0.13 }, adrenaline: { model: 'i_adrenaline', size: 0.2, rotY: 0 },
  frag: { model: 'i_grenade', size: 0.12 }, molotov: { model: 'i_molotov', size: 0.27 }, pipebomb: { model: 'i_pipebomb', size: 0.24 }, lurejar: { model: 'i_lurejar', size: 0.18 },
  ammo: { model: 'i_ammo_box', size: 0.8 }, ammo_fire: { model: 'i_ammo_fire', size: 0.3 }, ammo_boom: { model: 'i_ammo_boom', size: 0.3 },
  p_cabinet: { model: 'p_cabinet', size: 1.3 }, p_jerrycan: { model: 'p_jerrycan', size: 0.6 }, p_propane: { model: 'p_propane', size: 0.75 }, p_weapon_table: { model: 'p_weapon_table', size: 2.2 }, vault_door: { model: 'vault_door', size: 3.0 },
};

const cache = {}; let loader = null, urlFor = null, readyP = Promise.resolve();
export function initWeapons3D(gltfLoader, resolveUrl, ready) { loader = gltfLoader; urlFor = resolveUrl; if (ready) readyP = ready; }
function loadModel(name) {
  if (!cache[name]) cache[name] = readyP.then(() => new Promise(res => loader.load(urlFor(name), g => res(g.scene), undefined, () => res(null))));
  return cache[name];
}
const protos = {}; const iprotos = {};
// item/prop prototype: centred on X/Z, resting on y=0, largest dimension = size
export function itemProto(id) {
  const cfg = ICFG[id]; if (!cfg) return Promise.resolve(null);
  if (iprotos[id]) return iprotos[id];
  iprotos[id] = loadModel(cfg.model).then(scene => {
    if (!scene) return null;
    const inner = scene.clone(true); if (cfg.rotY) inner.rotation.y = THREE.MathUtils.degToRad(cfg.rotY);
    const wrap = new THREE.Group(); wrap.add(inner); wrap.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(wrap); const sz = box.getSize(new THREE.Vector3());
    inner.scale.setScalar(cfg.size / Math.max(sz.x, sz.y, sz.z)); wrap.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(wrap);
    const c = box.getCenter(new THREE.Vector3()); inner.position.set(-c.x, -box.min.y, -c.z);
    const g = new THREE.Group(); g.add(wrap); g.userData.h = box.max.y - box.min.y;
    g.traverse(o => { if (o.isMesh) { o.frustumCulled = false; } });
    return g;
  });
  return iprotos[id];
} // weaponId -> Promise<Group|null>
// Build the canonical prototype: group whose origin is the grip, barrel along -Z, muzzle in userData
export function weaponProto(id) {
  const cfg = WCFG[id]; if (!cfg) return Promise.resolve(null);
  if (protos[id]) return protos[id];
  protos[id] = loadModel(cfg.model).then(scene => {
    if (!scene) return null;
    const inner = scene.clone(true);
    inner.rotation.y = THREE.MathUtils.degToRad((cfg.rotY || 0) + 90); // barrel +X → -Z
    const wrap = new THREE.Group(); wrap.add(inner); wrap.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(wrap); const size = box.getSize(new THREE.Vector3());
    const sc = cfg.len / size.z; inner.scale.setScalar(sc); wrap.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(wrap);
    const h = box.max.y - box.min.y;
    // grip point: 'grip' fraction from the back (+Z end), 35% up from the bottom
    const gz = box.max.z - cfg.len * cfg.grip, gy = box.min.y + h * (cfg.kind === 'melee' ? 0.5 : 0.35), gx = (box.min.x + box.max.x) / 2;
    inner.position.set(-gx, -gy, -gz);
    const proto = new THREE.Group(); proto.add(wrap);
    proto.userData.muzzle = new THREE.Vector3(0, box.min.y + h * (cfg.kind === 'pistol' ? 0.78 : 0.7) - gy, box.min.z - gz - 0.02);
    proto.userData.cfg = cfg;
    proto.traverse(o => { if (o.isMesh) { o.frustumCulled = false; if (o.material) o.material.envMapIntensity = 1.1; } });
    return proto;
  });
  return protos[id];
}
export function cloneWeapon(proto) { const c = proto.clone(true); c.userData = { ...proto.userData }; return c; }
export function loadRaw(name) { return loadModel(name); }
