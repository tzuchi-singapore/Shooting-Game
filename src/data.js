// ===== Game data: survivors, weapons, items, infected, difficulty =====
export const SURVIVORS = [
  { id: 'jax',  name: 'Jax',  role: 'Firefighter', sprite: 'jax_firefighter', color: '#f2b234' },
  { id: 'mei',  name: 'Mei',  role: 'Paramedic',   sprite: 'mei_medic',       color: '#5fd3a0' },
  { id: 'bolt', name: 'Bolt', role: 'Mechanic',    sprite: 'bolt_mechanic',   color: '#ff8a3d' },
  { id: 'rosa', name: 'Rosa', role: 'Biker',       sprite: 'rosa_biker',      color: '#ff5d73' },
];

// slot: primary | secondary.  tier: 0 sidearm/melee, 1 T1, 2 T2, 3 special
// rof = seconds between shots. spread = radians. range = metres
export const WEAPONS = {
  pistol:        { name: 'Pistol',            slot: 'secondary', tier: 0, img: 'pistol_9mm',  dmg: 36, rof: 0.16, mag: 15, reserve: Infinity, reload: 1.5, spread: 0.018, pellets: 1, auto: false, range: 70, snd: 'pistol', kick: 0.6 },
  dual_pistols:  { name: 'Dual Pistols',      slot: 'secondary', tier: 0, img: 'pistol_service', dmg: 36, rof: 0.09, mag: 30, reserve: Infinity, reload: 2.2, spread: 0.03, pellets: 1, auto: false, range: 70, snd: 'pistol', kick: 0.6 },
  magnum:        { name: 'Magnum .50',        slot: 'secondary', tier: 0, img: 'magnum_50',   dmg: 80, rof: 0.3,  mag: 8,  reserve: Infinity, reload: 1.9, spread: 0.012, pellets: 1, auto: false, range: 80, snd: 'magnum', kick: 1.4, pierce: 3 },
  revolver:      { name: 'Revolver .357',     slot: 'secondary', tier: 0, img: 'revolver_357', dmg: 70, rof: 0.35, mag: 6, reserve: Infinity, reload: 2.4, spread: 0.01, pellets: 1, auto: false, range: 80, snd: 'magnum', kick: 1.3, pierce: 2 },
  machete:       { name: 'Machete',           slot: 'secondary', tier: 0, img: 'machete',     melee: true, dmg: 180, rof: 0.55, range: 2.6, arc: 1.4, snd: 'swing' },
  katana:        { name: 'Katana',            slot: 'secondary', tier: 0, img: 'katana',      melee: true, dmg: 220, rof: 0.6,  range: 2.9, arc: 1.5, snd: 'swing' },
  fireaxe:       { name: 'Fire Axe',          slot: 'secondary', tier: 0, img: 'fire_axe',    melee: true, dmg: 260, rof: 0.8,  range: 2.7, arc: 1.3, snd: 'swing' },
  bat:           { name: 'Baseball Bat',      slot: 'secondary', tier: 0, img: 'baseball_bat', melee: true, dmg: 200, rof: 0.7, range: 2.7, arc: 1.5, snd: 'swing', knock: 3 },
  crowbar:       { name: 'Crowbar',           slot: 'secondary', tier: 0, img: 'crowbar',     melee: true, dmg: 190, rof: 0.6,  range: 2.5, arc: 1.3, snd: 'swing' },
  chainsaw:      { name: 'Chainsaw',          slot: 'secondary', tier: 0, img: 'chainsaw',    melee: true, chainsaw: true, dmg: 45, rof: 0.08, range: 2.4, arc: 1.2, fuel: 30, snd: 'chainsaw' },

  smg:           { name: 'SMG',               slot: 'primary', tier: 1, img: 'smg_compact', dmg: 22, rof: 0.065, mag: 50, reserve: 650, reload: 2.1, spread: 0.035, pellets: 1, auto: true, range: 55, snd: 'smg', kick: 0.35 },
  smg_silenced:  { name: 'Silenced SMG',      slot: 'primary', tier: 1, img: 'smg_silenced', dmg: 24, rof: 0.065, mag: 50, reserve: 650, reload: 2.2, spread: 0.032, pellets: 1, auto: true, range: 55, snd: 'smg_s', kick: 0.3 },
  pump_shotgun:  { name: 'Pump Shotgun',      slot: 'primary', tier: 1, img: 'shotgun_pump', dmg: 25, rof: 0.88, mag: 8, reserve: 72, reload: 0.45, shellReload: true, spread: 0.085, pellets: 10, auto: false, range: 26, snd: 'shotgun', kick: 2.2, pump: true },
  chrome_shotgun:{ name: 'Chrome Shotgun',    slot: 'primary', tier: 1, img: 'shotgun_chrome_pump', dmg: 31, rof: 0.88, mag: 8, reserve: 72, reload: 0.45, shellReload: true, spread: 0.07, pellets: 8, auto: false, range: 28, snd: 'shotgun', kick: 2.2, pump: true },

  auto_shotgun:  { name: 'Tactical Shotgun',  slot: 'primary', tier: 2, img: 'shotgun_tactical_auto', dmg: 23, rof: 0.28, mag: 10, reserve: 90, reload: 0.4, shellReload: true, spread: 0.09, pellets: 11, auto: false, range: 24, snd: 'shotgun', kick: 2.0 },
  combat_shotgun:{ name: 'Combat Shotgun',    slot: 'primary', tier: 2, img: 'shotgun_combat', dmg: 28, rof: 0.3, mag: 10, reserve: 90, reload: 0.4, shellReload: true, spread: 0.075, pellets: 9, auto: false, range: 26, snd: 'shotgun', kick: 2.0 },
  m16:           { name: 'M16 Assault Rifle', slot: 'primary', tier: 2, img: 'rifle_m16',   dmg: 33, rof: 0.0875, mag: 50, reserve: 360, reload: 2.2, spread: 0.022, pellets: 1, auto: true, range: 90, snd: 'rifle', kick: 0.55, pierce: 2 },
  ak47:          { name: 'AK-47',             slot: 'primary', tier: 2, img: 'rifle_ak47',  dmg: 58, rof: 0.13, mag: 40, reserve: 360, reload: 2.4, spread: 0.03, pellets: 1, auto: true, range: 90, snd: 'ak', kick: 0.95, pierce: 2 },
  scar:          { name: 'SCAR Combat Rifle', slot: 'primary', tier: 2, img: 'rifle_scar',  dmg: 44, rof: 0.1, mag: 60, reserve: 360, reload: 2.3, spread: 0.018, pellets: 1, auto: true, range: 90, snd: 'rifle', kick: 0.7, pierce: 2 },
  hunting_rifle: { name: 'Hunting Rifle',     slot: 'primary', tier: 2, img: 'rifle_hunting', dmg: 90, rof: 0.25, mag: 15, reserve: 150, reload: 3.0, spread: 0.004, pellets: 1, auto: false, range: 160, snd: 'sniper', kick: 1.3, scope: true, pierce: 99 },
  sniper_semi:   { name: 'Military Sniper',   slot: 'primary', tier: 2, img: 'sniper_semi', dmg: 90, rof: 0.27, mag: 30, reserve: 180, reload: 3.1, spread: 0.006, pellets: 1, auto: false, range: 160, snd: 'sniper', kick: 1.4, scope: true, pierce: 99 },
  sniper_bolt:   { name: 'Bolt Sniper',       slot: 'primary', tier: 2, img: 'sniper_bolt', dmg: 150, rof: 1.1, mag: 5, reserve: 90, reload: 3.4, spread: 0.002, pellets: 1, auto: false, range: 200, snd: 'sniper', kick: 1.8, scope: true, pierce: 99 },

  m60:           { name: 'M60 Machine Gun',   slot: 'primary', tier: 3, img: 'mg_m60',      dmg: 50, rof: 0.085, mag: 150, reserve: 0, reload: 0, spread: 0.035, pellets: 1, auto: true, range: 90, snd: 'ak', kick: 0.8, pierce: 2, noRefill: true },
  launcher:      { name: 'Grenade Launcher',  slot: 'primary', tier: 3, img: 'launcher_m79', dmg: 400, rof: 1.0, mag: 1, reserve: 30, reload: 2.8, spread: 0.0, pellets: 1, auto: false, range: 120, snd: 'thump', kick: 2.4, projectile: 'gl' },
};

export const ITEMS = {
  medkit:     { name: 'First Aid Kit',   slot: 'medkit',    img: 'first_aid_kit' },
  defib:      { name: 'Defibrillator',   slot: 'medkit',    img: 'defibrillator' },
  pills:      { name: 'Pain Pills',      slot: 'pills',     img: 'pain_pills' },
  adrenaline: { name: 'Adrenaline',      slot: 'pills',     img: 'adrenaline_shot' },
  frag:       { name: 'Frag Grenade',    slot: 'throwable', img: 'frag_grenade' },
  molotov:    { name: 'Molotov',         slot: 'throwable', img: 'molotov' },
  pipebomb:   { name: 'Pipe Bomb',       slot: 'throwable', img: 'pipe_bomb' },
  lurejar:    { name: 'Lure Jar',        slot: 'throwable', img: 'lure_jar' },
  ammo:       { name: 'Ammo Pile',       slot: 'ammo',      img: 'ammo_pile' },
  ammo_fire:  { name: 'Incendiary Ammo', slot: 'upgrade',   img: 'incendiary_ammo_pack' },
  ammo_boom:  { name: 'Explosive Ammo',  slot: 'upgrade',   img: 'explosive_ammo_pack' },
};

// Infected definitions. h = billboard height (m). r = collision radius
export const INFECTED = {
  walker_m: { name: 'Walker',      sprite: 'walker_male',   hp: 150,   speed: 5.6, dmg: 2,  h: 1.55, r: 0.4, common: true },
  walker_f: { name: 'Walker',      sprite: 'walker_female', hp: 150,   speed: 5.6, dmg: 2,  h: 1.5,  r: 0.4, common: true },
  hazmat:   { name: 'Hazmat',      sprite: 'hazmat_uncommon', hp: 220, speed: 5.2, dmg: 2,  h: 1.6,  r: 0.42, common: true, fireproof: true },
  shopper:  { name: 'Shopper',     sprite: 'shopper',       hp: 150,   speed: 5.6, dmg: 2,  h: 1.5,  r: 0.4, common: true },
  janitor:  { name: 'Janitor',     sprite: 'janitor',       hp: 170,   speed: 5.4, dmg: 2,  h: 1.55, r: 0.4, common: true },
  riot:     { name: 'Riot Guard',  sprite: 'riot_guard',    hp: 420,   speed: 4.8, dmg: 3,  h: 1.6,  r: 0.45, common: true, armored: true },
  clown:    { name: 'Clown',       sprite: 'clown',         hp: 170,   speed: 6.0, dmg: 2,  h: 1.55, r: 0.42, common: true, honker: true },
  bloater:  { name: 'Bloater',     sprite: 'bloater',       hp: 80,   speed: 3.4, dmg: 4,  h: 1.9,  r: 0.7, special: true },
  lasher:   { name: 'Lasher',      sprite: 'lasher',        hp: 400,  speed: 4.4, dmg: 5,  h: 1.8,  r: 0.45, special: true },
  pouncer:  { name: 'Pouncer',     sprite: 'pouncer',       hp: 380,  speed: 6.4, dmg: 6,  h: 1.5,  r: 0.45, special: true },
  rammer:   { name: 'Rammer',      sprite: 'rammer',        hp: 900,  speed: 4.6, dmg: 10, h: 1.9,  r: 0.65, special: true },
  rider:    { name: 'Rider',       sprite: 'rider',         hp: 450,  speed: 6.8, dmg: 4,  h: 1.4,  r: 0.4, special: true },
  spewer:   { name: 'Spewer',      sprite: 'spewer',        hp: 180,  speed: 4.8, dmg: 3,  h: 1.85, r: 0.45, special: true },
  juggernaut:{ name: 'Juggernaut', sprite: 'juggernaut',    hp: 7500, speed: 6.4, dmg: 24, h: 2.8,  r: 1.2, boss: true },
  wailer:   { name: 'Wailer',      sprite: 'wailer',        hp: 1800, speed: 9.5, dmg: 100, h: 1.6, r: 0.45, boss: true },
  tourist:  { name: 'Tourist',     sprite: 'tourist',       hp: 150,   speed: 5.6, dmg: 2,  h: 1.5,  r: 0.4, common: true },
  chef:     { name: 'Chef',        sprite: 'chef',          hp: 170,   speed: 5.4, dmg: 3,  h: 1.55, r: 0.4, common: true },
  dealer:   { name: 'Dealer',      sprite: 'dealer',        hp: 150,   speed: 5.8, dmg: 2,  h: 1.5,  r: 0.4, common: true },
  bellhop:  { name: 'Bellhop',     sprite: 'bellhop',       hp: 150,   speed: 6.0, dmg: 2,  h: 1.45, r: 0.4, common: true },
  lifeguard:{ name: 'Lifeguard',   sprite: 'lifeguard',     hp: 190,   speed: 6.2, dmg: 2,  h: 1.5,  r: 0.42, common: true },
  waiter:   { name: 'Waiter',      sprite: 'waiter',        hp: 150,   speed: 5.6, dmg: 2,  h: 1.5,  r: 0.4, common: true },
  gourmand: { name: 'The Gourmand', sprite: 'gourmand',     hp: 9000,  speed: 5.2, dmg: 28, h: 3.0,  r: 1.3, boss: true, ai: 'juggernaut' },
  pitboss:  { name: 'The Pit Boss', sprite: 'pitboss',      hp: 11000, speed: 5.6, dmg: 26, h: 3.0,  r: 1.3, boss: true, ai: 'abomination' },
  abomination:{ name: 'The Abomination', sprite: 'abomination_final_boss', hp: 18000, speed: 4.8, dmg: 30, h: 3.8, r: 1.7, boss: true, final: true },
};

export const DIFFICULTY = {
  // zHp: common+special health ×, bossHp: boss health ×, horde: horde size/freq ×, specRate: special spawn speed ×, maxSpec: specials alive at once,
  // cap: max commons alive, speed: infected run speed ×, ammo: reserve ammo ×, loot: pickup tier (0 generous … 3 scarce)
  easy:     { name: 'Easy',     dmgTaken: 0.5, commonDmg: 0.5, zHp: 0.8, bossHp: 0.75, horde: 0.7,  specRate: 0.7, maxSpec: 2, cap: 65,  speed: 0.95, ammo: 1.0,  loot: 0, wailerIncap: false },
  normal:   { name: 'Normal',   dmgTaken: 1.0, commonDmg: 1.0, zHp: 1.0, bossHp: 1.0,  horde: 1.0,  specRate: 1.0, maxSpec: 3, cap: 85,  speed: 1.0,  ammo: 1.0,  loot: 1, wailerIncap: true },
  advanced: { name: 'Advanced', dmgTaken: 1.6, commonDmg: 2.5, zHp: 1.45, bossHp: 1.35, horde: 1.45, specRate: 1.4, maxSpec: 4, cap: 95,  speed: 1.06, ammo: 0.7,  loot: 2, wailerIncap: true },
  expert:   { name: 'Expert',   dmgTaken: 2.4, commonDmg: 5.0, zHp: 2.0, bossHp: 1.8,  horde: 1.9,  specRate: 2.0, maxSpec: 6, cap: 110, speed: 1.12, ammo: 0.5,  loot: 3, wailerIncap: true, wailerKill: true, specPairs: true },
};
