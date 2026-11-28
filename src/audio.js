// ===== Audio: tries assets/sfx/<name>.mp3 first, falls back to procedural Web Audio synth =====
let ctx = null, master = null, sfxBus = null, musicBus = null, MIX = { master: 0.8, sfx: 1, music: 0.7 }, buffers = {}, noiseBuf = null;
const FILES = {
  pistol: 'pistol_shot', magnum: 'pistol_shot', smg: 'smg_burst', smg_s: 'smg_burst', rifle: 'rifle_m16_burst', ak: 'rifle_ak47_burst',
  shotgun: 'shotgun_shot', pump: 'shotgun_pump', sniper: 'sniper_shot', reload: 'reload_rifle', reload_p: 'reload_pistol', dry: 'dry_fire_click',
  explosion: 'grenade_explosion', fire: 'molotov_ignite', beep: 'pipebomb_beep', groan: ['zombie_groan_1', 'zombie_groan_2', 'zombie_groan_3'],
  horde: 'horde_scream', zdeath: 'zombie_death_screams', roar: 'boss_roar_short', roar_long: 'boss_roar_long', cry: 'wailer_crying',
  heartbeat: 'heartbeat_loop', pills: 'pills_rattle', vomit: 'bloater_vomit', defib: 'defib_shock', pickup: 'ammo_pickup',
  ambience: 'ambience_abandoned_city', swing: 'melee_swing', chainsaw: 'chainsaw', door: 'saferoom_door_slam', hit: 'bullet_hit_flesh',
  alarm: 'car_alarm',
  // Higgsfield action pack
  door_open: 'door', door_close: 'doorclose', radio: 'radio', shutter: 'shutter', generator: 'generator', button: 'button',
  pickup_item: 'pickup', pickup_gun: 'pickup_gun', heal: 'heal', ding: 'ding', liftdoor: 'liftdoor', bushorn: 'bushorn', busbrake: 'busbrake',
  chopper: 'chopper', casino: 'casino',
};
// Some files are long recordings: only play a slice
const SLICE = { smg: 0.12, smg_s: 0.1, rifle: 0.14, ak: 0.18, sniper: 1.2, shotgun: 1.0, chainsaw: 0.5, horde: 4, zdeath: 1.4, cry: 6, roar_long: 4, alarm: 4, explosion: 2.5, pump: 0.8, reload: 1.6, hit: 0.3 };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = MIX.master; master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = MIX.sfx; sfxBus.connect(master); musicBus = ctx.createGain(); musicBus.gain.value = MIX.music; musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const names = new Set(); Object.values(FILES).forEach(v => (Array.isArray(v) ? v : [v]).forEach(n => names.add(n)));
  loadVO();
  names.forEach(n => {
    fetch(`assets/sfx/${n}.mp3`).then(r => r.ok ? r.arrayBuffer() : null).then(ab => ab && ctx.decodeAudioData(ab)).then(b => { if (b) buffers[n] = b; }).catch(() => {});
  });
}
// ---- voice-over (story lines): one at a time, ducks the sound effects while speaking ----
const VO = {}; let voDur = {}, voSrc = null;
function loadVO() {
  fetch('assets/vo/vo.json').then(r => r.ok ? r.json() : {}).then(d => { voDur = d || {};
    Object.keys(voDur).forEach(id => fetch(`assets/vo/${id}.mp3`).then(r => r.ok ? r.arrayBuffer() : null).then(ab => ab && ctx.decodeAudioData(ab)).then(b => { if (b) VO[id] = b; }).catch(() => {}));
  }).catch(() => {});
}
export function voice(id, vol = 1) {
  if (!ctx || !VO[id]) return 0; stopVoice(true); const b = VO[id];
  const s = ctx.createBufferSource(); s.buffer = b; const g = ctx.createGain(); g.gain.value = 1.25 * vol; s.connect(g); g.connect(master); s.start(); voSrc = s;
  sfxBus.gain.cancelScheduledValues(ctx.currentTime); sfxBus.gain.setTargetAtTime(MIX.sfx * 0.4, ctx.currentTime, 0.08); musicBus.gain.setTargetAtTime(MIX.music * 0.35, ctx.currentTime, 0.1);
  s.onended = () => { if (voSrc === s) { voSrc = null; sfxBus.gain.setTargetAtTime(MIX.sfx, ctx.currentTime, 0.25); musicBus.gain.setTargetAtTime(MIX.music, ctx.currentTime, 0.4); } };
  return b.duration;
}
export function stopVoice(keepDuck) { if (voSrc) { try { voSrc.onended = null; voSrc.stop(); } catch (e) {} voSrc = null; } if (!keepDuck && ctx) { sfxBus.gain.setTargetAtTime(MIX.sfx, ctx.currentTime, 0.2); musicBus.gain.setTargetAtTime(MIX.music, ctx.currentTime, 0.3); } }
export const voLen = id => (VO[id] && VO[id].duration) || voDur[id] || 0;
export function setVolume(v) { setMix({ master: v }); }
export function setMix(m) { Object.assign(MIX, m); if (master) { master.gain.value = MIX.master; sfxBus.gain.value = MIX.sfx; musicBus.gain.value = MIX.music; } }

function playFile(key, vol, rate) {
  let f = FILES[key]; if (!f) return false;
  if (Array.isArray(f)) f = f[(Math.random() * f.length) | 0];
  const b = buffers[f]; if (!b) return false;
  const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate || 1;
  const g = ctx.createGain(); g.gain.value = vol; s.connect(g); g.connect(sfxBus);
  const dur = SLICE[key]; s.start(0, 0, dur || b.duration);
  if (dur) { g.gain.setValueAtTime(vol, ctx.currentTime + dur * 0.7); g.gain.linearRampToValueAtTime(0, ctx.currentTime + dur); }
  return true;
}

function noise(t, dur, vol, f0, f1, type = 'lowpass', q = 0.7) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(sfxBus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function tone(t, dur, vol, f0, f1, type = 'sine') {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.05);
  return o;
}

// distance attenuation helper: vol 0..1
export function sfx(key, vol = 1, rate) {
  if (!ctx || vol < 0.02) return;
  if (playFile(key, vol, rate)) return;
  const t = ctx.currentTime;
  switch (key) {
    case 'pistol': noise(t, 0.18, vol * 0.9, 4000, 300); tone(t, 0.08, vol * 0.5, 180, 60, 'square'); break;
    case 'magnum': noise(t, 0.35, vol, 3000, 150); tone(t, 0.15, vol * 0.7, 120, 40, 'square'); break;
    case 'smg': case 'smg_s': noise(t, 0.09, vol * (key === 'smg_s' ? 0.35 : 0.7), 5000, 600); break;
    case 'rifle': noise(t, 0.12, vol * 0.8, 4500, 400); tone(t, 0.06, vol * 0.4, 150, 60, 'square'); break;
    case 'ak': noise(t, 0.16, vol * 0.9, 3500, 250); tone(t, 0.08, vol * 0.5, 130, 50, 'square'); break;
    case 'shotgun': noise(t, 0.45, vol, 2500, 100); tone(t, 0.2, vol * 0.8, 90, 30, 'square'); break;
    case 'sniper': noise(t, 0.7, vol, 5000, 100); tone(t, 0.25, vol * 0.8, 110, 30, 'sawtooth'); break;
    case 'thump': tone(t, 0.2, vol, 160, 50, 'sine'); noise(t, 0.15, vol * 0.4, 800, 100); break;
    case 'pump': noise(t, 0.06, vol * 0.5, 3000, 2000, 'bandpass', 4); noise(t + 0.18, 0.07, vol * 0.5, 2500, 1500, 'bandpass', 4); break;
    case 'reload': case 'reload_p': noise(t, 0.05, vol * 0.5, 3000, 2500, 'bandpass', 6); noise(t + 0.35, 0.06, vol * 0.6, 2000, 1800, 'bandpass', 6); break;
    case 'dry': noise(t, 0.03, vol * 0.5, 4000, 3500, 'bandpass', 8); break;
    case 'explosion': noise(t, 1.6, vol, 1800, 40); tone(t, 0.8, vol, 70, 25, 'sine'); break;
    case 'fire': noise(t, 1.2, vol * 0.6, 600, 2500, 'bandpass', 0.6); break;
    case 'beep': tone(t, 0.08, vol * 0.4, 1800, 1800, 'square'); break;
    case 'groan': { const f = 80 + Math.random() * 60; const o = tone(t, 0.9, vol * 0.25, f, f * 0.7, 'sawtooth'); noise(t, 0.9, vol * 0.15, 700, 300, 'bandpass', 3); break; }
    case 'zdeath': tone(t, 0.35, vol * 0.25, 220, 70, 'sawtooth'); noise(t, 0.3, vol * 0.2, 900, 200, 'bandpass', 2); break;
    case 'horde': for (let i = 0; i < 8; i++) { const f = 200 + Math.random() * 300; tone(t + i * 0.12, 1.2, vol * 0.12, f, f * 0.5, 'sawtooth'); } noise(t, 2.5, vol * 0.25, 1500, 300, 'bandpass', 1); break;
    case 'roar': case 'roar_long': tone(t, 1.4, vol * 0.6, 90, 45, 'sawtooth'); tone(t, 1.4, vol * 0.4, 61, 33, 'square'); noise(t, 1.4, vol * 0.5, 600, 150, 'bandpass', 1.5); break;
    case 'cry': for (let i = 0; i < 4; i++) tone(t + i * 0.5, 0.45, vol * 0.12, 520 + Math.random() * 80, 380, 'triangle'); break;
    case 'heartbeat': tone(t, 0.12, vol * 0.8, 60, 40); tone(t + 0.22, 0.12, vol * 0.6, 55, 35); break;
    case 'pills': for (let i = 0; i < 6; i++) noise(t + i * 0.06, 0.03, vol * 0.4, 5000, 4000, 'bandpass', 5); break;
    case 'vomit': noise(t, 1.0, vol * 0.7, 400, 900, 'bandpass', 1); tone(t, 0.8, vol * 0.3, 110, 70, 'sawtooth'); break;
    case 'defib': tone(t, 0.4, vol * 0.4, 400, 2400, 'sawtooth'); noise(t + 0.45, 0.25, vol, 6000, 800, 'highpass'); break;
    case 'pickup': noise(t, 0.05, vol * 0.5, 3000, 2800, 'bandpass', 6); tone(t + 0.05, 0.1, vol * 0.25, 900, 1300, 'square'); break;
    case 'swing': noise(t, 0.25, vol * 0.5, 600, 2400, 'bandpass', 1.5); break;
    case 'chainsaw': tone(t, 0.12, vol * 0.25, 95 + Math.random() * 10, 100, 'sawtooth'); noise(t, 0.12, vol * 0.2, 2000, 1500, 'bandpass', 2); break;
    case 'door': noise(t, 0.6, vol, 900, 80); tone(t, 0.4, vol * 0.6, 80, 40, 'square'); break;
    case 'hit': noise(t, 0.08, vol * 0.4, 900, 300, 'lowpass'); break;
    case 'hurt': tone(t, 0.15, vol * 0.4, 300, 150, 'triangle'); break;
    case 'alarm': for (let i = 0; i < 8; i++) tone(t + i * 0.3, 0.25, vol * 0.25, i % 2 ? 900 : 700, i % 2 ? 900 : 700, 'square'); break;
    case 'spit': noise(t, 0.4, vol * 0.5, 1500, 400, 'bandpass', 2); break;
    case 'tongue': tone(t, 0.3, vol * 0.3, 300, 900, 'sine'); break;
    case 'screech': tone(t, 0.5, vol * 0.3, 900, 500, 'sawtooth'); noise(t, 0.4, vol * 0.3, 3000, 1000, 'bandpass', 2); break;
    case 'laugh': for (let i = 0; i < 5; i++) tone(t + i * 0.1, 0.08, vol * 0.2, 500, 420, 'square'); break;
    case 'ui': tone(t, 0.06, vol * 0.3, 800, 1200, 'square'); break;
    case 'heal': tone(t, 0.3, vol * 0.25, 500, 900, 'sine'); tone(t + 0.3, 0.3, vol * 0.25, 700, 1100, 'sine'); break;
    case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(t + i * 0.18, 0.35, vol * 0.3, f, f, 'triangle')); break;
  }
}

// Named loops (chopper rotor, casino ambience...). Returns {set(vol), stop()}
const LOOPS = {};
export function loop(key, vol = 0.5) {
  if (!ctx) return null;
  if (LOOPS[key]) { LOOPS[key].set(vol); return LOOPS[key]; }
  const b = buffers[FILES[key]]; if (!b) return null;
  const s = ctx.createBufferSource(); s.buffer = b; s.loop = true;
  const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(vol, ctx.currentTime, 0.4);
  s.connect(g); g.connect(sfxBus); s.start();
  const h = { set(v) { g.gain.setTargetAtTime(v, ctx.currentTime, 0.3); }, stop() { g.gain.setTargetAtTime(0, ctx.currentTime, 0.4); setTimeout(() => { try { s.stop(); } catch (e) {} }, 1500); delete LOOPS[key]; } };
  LOOPS[key] = h; return h;
}
export function stopLoops() { Object.values(LOOPS).forEach(h => h.stop()); }

// Looping ambience + dynamic music drone
let ambNode = null, musicNodes = null;
export function startAmbience() {
  if (!ctx || ambNode) return;
  const b = buffers['ambience_abandoned_city'];
  if (b) { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; const g = ctx.createGain(); g.gain.value = 0.35; s.connect(g); g.connect(musicBus); s.start(); ambNode = s; return; }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
  const g = ctx.createGain(); g.gain.value = 0.08; s.connect(f); f.connect(g); g.connect(musicBus); s.start(); ambNode = s;
}
export function setTension(level) { // 0 calm .. 1 horde/boss
  if (!ctx) return;
  if (!musicNodes) {
    const g = ctx.createGain(); g.gain.value = 0; g.connect(musicBus);
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 82.4;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 2.2; const lg = ctx.createGain(); lg.gain.value = 120; lfo.connect(lg); lg.connect(f.frequency);
    o1.connect(f); o2.connect(f); f.connect(g); o1.start(); o2.start(); lfo.start();
    musicNodes = { g, lfo };
  }
  musicNodes.g.gain.setTargetAtTime(level * 0.09, ctx.currentTime, 0.8);
  musicNodes.lfo.frequency.setTargetAtTime(1.5 + level * 4, ctx.currentTime, 0.8);
}
