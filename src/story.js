// ============================================================
//  DEAD CUTE: LAST STAND — the story.  Every line has an id = its voice file assets/vo/<id>.mp3
//  who: narrator | radio | jax | mei | bolt | rosa | lim | uncle
// ============================================================
export const CAST = {
  narrator: { name: '', color: '#e8e0ff' },
  radio: { name: 'SCDF Command (radio)', color: '#9fd7ff' },
  jax: { name: 'Jax', color: '#f2b234' }, mei: { name: 'Mei', color: '#5fd3a0' }, bolt: { name: 'Bolt', color: '#ff8a3d' }, rosa: { name: 'Rosa', color: '#ff5d73' },
  lim: { name: 'Captain Lim (pilot)', color: '#b6f0ff' }, uncle: { name: 'Uncle Tan (bus driver)', color: '#ffe08a' },
};
const L = (id, who, text) => ({ id, who, text });

export const STORY = {
  // played once before Chapter 1
  prologue: [
    L('pro1', 'narrator', 'Singapore. Three days ago, a new energy drink called Kawaii-X hit every shelf on the island.'),
    L('pro2', 'narrator', 'It promised to keep you forever young. It worked. Everyone who drank it stayed small… cute… and very, very hungry.'),
    L('pro3', 'narrator', 'Four strangers who never touched the stuff are still standing. This is their story.'),
  ],
  chapters: {
    1: {
      title: 'Chapter 1', name: 'The Streets', sub: 'Day 3 · Somewhere in the heartlands',
      intro: [
        L('c1i1', 'radio', 'All survivors, make your way to marked safe houses. Repeat, do NOT drink the… [static]'),
        L('c1i2', 'jax', 'You heard the man. Safe house is at the end of the street.'),
        L('c1i3', 'rosa', 'Great. A whole road of cute little monsters between us and it.'),
        L('c1i4', 'mei', 'Stay together. Anyone gets grabbed, you shout.'),
      ],
      outro: [
        L('c1o1', 'bolt', 'Door\'s shut! We\'re in!'),
        L('c1o2', 'mei', 'Radio says Sunny Plaza still has power… and a roof a helicopter can land on.'),
        L('c1o3', 'jax', 'Then that\'s where we\'re going. Get some rest. Big day tomorrow.'),
      ],
    },
    2: {
      title: 'Chapter 2', name: 'The Mall', sub: 'Day 4 · Sunny Plaza',
      intro: [
        L('c2i1', 'bolt', 'Sunny Plaza. Three floors of shopping, zero working escalators.'),
        L('c2i2', 'rosa', 'If anyone stops for bubble tea, I\'m leaving you behind.'),
        L('c2i3', 'lim', 'This is Captain Lim. Make it to the roof and call me in. I\'ll come to you.'),
      ],
      outro: [
        L('c2o1', 'lim', 'Hang on to something! Everybody in? Good — we\'re out of here!'),
        L('c2o2', 'jax', 'Where are we headed, Captain?'),
        L('c2o3', 'lim', 'Changi\'s still holding. But I haven\'t got the fuel to get you all the way there…'),
      ],
    },
    3: {
      title: 'Chapter 3', name: 'Marina Bay', sub: 'Day 4 · Dusk · Fifty-seven floors up',
      intro: [
        L('c3i1', 'lim', 'This is as far as I go! The shuttle buses are still running from the bay. Get to the ground!'),
        L('c3i2', 'mei', 'Fifty-seven floors down. Lovely.'),
        L('c3i3', 'bolt', 'Look on the bright side. Best view in Singapore.'),
        L('c3i4', 'rosa', 'Best view of zombies in Singapore.'),
      ],
      outro: [
        L('c3o1', 'uncle', 'Wah, you all very lucky ah! Sit tight — next stop, Changi Airport!'),
        L('c3o2', 'jax', 'Changi? Is it still safe there?'),
        L('c3o3', 'uncle', 'Last plane leaves at sunrise. If we\'re late… we swim lah.'),
      ],
      next: 'TO BE CONTINUED — Chapter 4 · Changi',
    },
  },
  // big name cards when a boss shows up (with one survivor reaction)
  boss: {
    juggernaut: { name: 'THE JUGGERNAUT', tag: 'Mall security. Still on shift.', line: L('b_jug', 'jax', 'Big one! Everybody spread out!') },
    abomination: { name: 'THE ABOMINATION', tag: 'What happens when you finish the whole case.', line: L('b_abo', 'rosa', 'What… is THAT?!') },
    gourmand: { name: 'THE GOURMAND', tag: 'Head chef of the Sky Restaurant. Still taking orders.', line: L('b_gou', 'bolt', 'Uh… I don\'t think we have a reservation.') },
    pitboss: { name: 'THE PIT BOSS', tag: 'The house always wins.', line: L('b_pit', 'mei', 'He\'s coming through the cage — get back!') },
  },
  // in-game story beats (subtitles + voice, no camera takeover)
  beats: {
    s2_shutters: [L('k2a', 'jax', 'Get those shutters down before they flood in!')],
    s2_finale: [L('k2b', 'lim', 'Flare spotted! Two minutes out — hold that roof!')],
    s3_pool: [L('k3a', 'rosa', 'Nobody swim. I mean it.')],
    s3_resto: [L('k3b', 'mei', 'The restaurant\'s a mess… the lift lobby should be right behind the kitchen.')],
    s3_lift: [L('k3c', 'bolt', 'Lift\'s on the ground floor. This is going to take a while — dig in!')],
    s3_ride: [L('k3d', 'jax', 'Doors closing! Everyone breathe.'), L('k3e', 'rosa', 'Who pressed every button?')],
    s3_casino: [L('k3f', 'mei', 'A casino. Hands off the slot machines, Bolt.'), L('k3g', 'bolt', 'I wasn\'t going to… much.')],
    s3_lockdown: [L('k3h', 'jax', 'Exit\'s locked down. There\'s gotta be a security office.')],
    s3_shops: [L('k3i', 'rosa', 'A canal. In a mall. Of course there is.')],
    s3_busbay: [L('k3j', 'mei', 'The bus bay! There — an emergency intercom!')],
    s3_call: [L('k3k', 'uncle', 'Hello? Uncle Tan here! You all wait there ah — two minutes, I come!')],
    s3_busarrive: [L('k3l', 'uncle', 'Quick quick! Get in, get in!')],
  },
};
export function allLines() {
  const out = [...STORY.prologue];
  for (const c of Object.values(STORY.chapters)) out.push(...c.intro, ...c.outro);
  for (const b of Object.values(STORY.boss)) out.push(b.line);
  for (const b of Object.values(STORY.beats)) out.push(...b);
  return out;
}
