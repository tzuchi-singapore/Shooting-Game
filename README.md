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

## Also: Dead Cute: Zombie Waves
A top-down roguelike wave shooter using the same chibi models: https://tzuchi-singapore.github.io/Chibi-shooting-game-2.5D/ (repo: tzuchi-singapore/Chibi-shooting-game-2.5D)
