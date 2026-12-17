# Dead Cute: Last Stand

A 3D chibi zombie co-op shooter in the style of Left 4 Dead, playable in the browser on phone (landscape) or PC.

**Play:** https://tzuchi-singapore.github.io/Shooting-Game/

- Stage 1 — The Streets: fight from the safe room to the evac point.
- Stage 2 — The Mall: hold the shutters, climb 3 floors, survive the rooftop chopper finale.
- 4 survivors (bots fill empty slots), special infected, bosses, 4 difficulty levels.

## Play online with friends (up to 4)
1. Type your name, tap **🌐 Host game**. You get a 4-letter room code; tap **📨 Share invite** to send the link.
2. Friends open the game, type the code and tap **Join** (or just open your invite link).
3. Everyone picks a survivor in the room; the host chooses stage + difficulty and taps **START**. Bots fill any empty slots, and take over if someone disconnects.

Online play is peer-to-peer (WebRTC via PeerJS), so no game server is needed. The host's device runs the zombies, so the host should be on the strongest phone/PC and the best connection. Same Wi-Fi works best; some strict mobile/corporate networks block peer-to-peer connections.

Built with three.js. Art made with Higgsfield and Tripo 3D. The game code is in `src/`, bundled to `game.js` with esbuild.

## NEW: Dead Cute: Zombie Waves
**Play:** https://tzuchi-singapore.github.io/Shooting-Game/waves.html

A top-down roguelike wave shooter (portrait, one thumb) using the same chibi survivors, zombies and 3D weapons.
- Drag anywhere to move; your hero auto-aims (laser sight) and fires. Shoot red barrels to blow up crowds.
- 3 stages × 10 waves: Container Yard (boss: Juggernaut), Bio Lab (boss: Abomination), Neon Street (double boss).
- Level up mid-run and pick power-ups: drones, saw blades, molotov rain, tesla coil, mines, split shot, explosive/cryo rounds…
- Supply drops after each wave swap your gun. Each hero has an ultimate (Inferno Ring, Healing Shockwave, Sentry Turret, Bullet Storm) plus a grenade.
- Coins carry over: unlock heroes and guns, and upgrade your HQ. Progress is saved on the device.

Code: `waves.html` + `src/waves.js` (plain ES modules, no build step; reuses `src/rig.js`, `src/fx.js`, `src/audio.js`, `src/weapons3d.js`).
