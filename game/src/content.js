// Story and conversations. Each talk function gets the game and opens the right dialogue for the current state.
import { QUESTS, SHOP, SWORDS, questState, questCount, startQuest, finishQuest, nextSword, upgradeSword, canBuy, buy, maxPotions, power, EMBERS } from './rules/state.js';

const FLAMES = { forest: 'the Whisperwood, to the west', snow: 'Frostpeak, to the north', desert: 'the Sunscar, to the east', swamp: 'the Mirefen, to the south' };

export const TITLE = 'EMBERWILD';
export const TAGLINE = 'Carry the last ember home';

export const INTRO = [
  'For a thousand years the Great Hearth kept the island warm.',
  'Last night it went out. Only one ember was left, and it chose you.',
];

function rewardText(r) {
  return [r.coins && `${r.coins} coins`, r.potions && `${r.potions} tonics`, r.pouch && 'a bigger pouch', r.hearts && 'a new heart', r.xp && `${r.xp} experience`].filter(Boolean).join(', ');
}

/** Shared flow for every side quest: offer, remind, hand in. */
function quest(G, id, face, name, lines, after) {
  const s = G.state, st = questState(s, id), q = QUESTS[id];
  if (st === 'new') return G.ui.dialog(face, name, lines.offer, () => { startQuest(s, id); G.ui.toast(`New task: ${q.name}`, 'item/petal'); G.sound.play('success', { vol: 0.5 }); G.save(); });
  if (st === 'active') return G.ui.dialog(face, name, `${lines.wait} (${questCount(s, id)}/${q.need})`, after);
  if (st === 'ready') return G.ui.dialog(face, name, lines.done, () => {
    const r = finishQuest(s, id);
    G.ui.title('Task complete', q.name); G.ui.toast(`Received ${rewardText(r)}`, 'item/coin/0'); G.sound.play('success'); if (r.levels) G.levelUp(r.levels); G.save(); after?.();
  });
  return G.ui.dialog(face, name, lines.after, after);
}

export const TALK = {
  elder(G) {
    const s = G.state, say = (p, f) => G.ui.dialog('elder', 'Elder Maren', p, f);
    if (!s.met.includes('elder')) return say([
      'You feel it too, then. The warmth in your chest. The last ember of the Great Hearth.',
      'Something hollow drank the rest of it. It sits on a throne in the Ashlands now, behind a gate no hand can open.',
      'But four guardians still hold old flames. Win all four and the gate will know you.',
      'Go west, north, east or south, in any order you like. I have marked the shrines on your map.',
      'Light every campfire you find. Fire remembers fire: you can rest there, and step from one to another.',
    ], () => { s.met.push('elder'); G.ui.toast('Shrines marked on the map', 'p/fire/3'); G.hintText(G.input.say('Tab opens the map', 'View opens the map', 'Tap the small map to open it')); G.save(); });
    if (s.won) return say('Listen to that crackle. I had forgotten how loud it was. Thank you, ember-bearer.');
    if (s.king) return say('You carry the whole Hearth inside you! Quickly, touch the Great Hearth and give it back.');
    if (s.embers.length === 4) return say(['All four flames. I never thought I would live to see it.', 'The gate in the Ashlands is open. The road runs north, then east. Bring tonics, and a good blade.']);
    if (!s.embers.length) return say([`The nearest shrine lies in ${FLAMES.forest}.`, 'If a guardian is too strong, come back later. Grow. Light fires. Ask Bram about your sword.']);
    const left = EMBERS.filter((e) => !s.embers.includes(e));
    return say([`${s.embers.length} of four flames burn in you. The guardians left will feel that and fight harder.`, `Still waiting: ${left.map((e) => FLAMES[e]).join('; ')}.`]);
  },
  smith(G) {
    const s = G.state, first = !s.met.includes('smith');
    const shop = () => {
      const n = nextSword(s);
      if (!n) return G.ui.dialog('smith', 'Bram the Smith', 'Hearthsteel. My best work, and there is nothing past it. Go use it.');
      G.ui.menu({
        title: `${SWORDS[s.sword].name}  (power ${power(s)})`, width: 230, note: 'Dark rocks with gems hold ore. They grow beside cliffs.',
        items: [
          { label: `Forge ${n.name}`, icon: 'item/sword', right: `+${n.power - SWORDS[s.sword].power} power`, dim: s.ore < n.ore || s.coins < n.coins ? `Needs ${n.ore} ore and ${n.coins} coins` : null, note: `Costs ${n.ore} ore (you have ${s.ore}) and ${n.coins} coins (you have ${s.coins}).`, pick: () => { if (upgradeSword(s)) { G.sound.play('power'); G.sound.play('stone'); G.ui.title(SWORDS[s.sword].name, 'Forged'); G.save(); G.ui.close(); } } },
          { label: 'Leave', pick: () => G.ui.close() },
        ], back: () => G.ui.close(),
      });
    };
    if (first) { s.met.push('smith'); return G.ui.dialog('smith', 'Bram the Smith', ['Forge has been cold since the Hearth died, but your ember will do nicely.', 'Bring me ore and coin and I will make that butter knife into a sword.'], shop); }
    return shop();
  },
  merchant(G) {
    const s = G.state;
    const open = (sel = 0) => G.ui.menu({
      title: `Tobias's Goods   ${s.coins} coins`, width: 236, note: ' ', sel,
      items: [...SHOP.map((it, i) => {
        const sold = it.max && (s.bought[it.id] || 0) >= it.max, full = it.id === 'potion' && s.potions >= maxPotions(s);
        return { label: it.name, icon: { potion: 'item/potion', pouch: 'item/petal', vessel: 'item/container', chart: 'item/coin/0' }[it.id], right: sold ? 'sold out' : it.price, note: it.text, dim: canBuy(s, it.id) ? null : sold ? 'Sold out' : full ? 'Your pouch is full' : 'Not enough coins', pick: () => { if (buy(s, it.id)) { G.sound.play('coin'); G.save(); open(i); } } };
      }), { label: 'Leave', note: 'Safe roads!', pick: () => G.ui.close() }], back: () => G.ui.close(),
    });
    if (!s.met.includes('merchant')) { s.met.push('merchant'); return G.ui.dialog('merchant', 'Tobias', 'A customer! I was starting to sell things to the well. Have a look.', open); }
    return open();
  },
  captain: (G) => quest(G, 'horns', 'captain', 'Captain Roe', {
    offer: ['Halt! Oh. The ember-bearer. Good.', 'Duskhorns are gathering in the Whisperwood and they grow bolder each night. Thin them out: six should do.', 'They lower their heads before they charge. Roll through it, then strike.'],
    wait: 'The Whisperwood is west of here. Watch for the lowered head.', done: 'All six? Well fought. The village will sleep better tonight. Take this, you earned it.', after: 'Shades come out after dark. They hate firelight, so stay near a flame if you are hurt.',
  }),
  herbalist: (G) => quest(G, 'petals', 'herbalist', 'Ysolde', {
    offer: ['Without the Hearth my remedies will not brew. Moonpetals might do it: small blue crystals that glow at night.', 'They grow in the Whisperwood and the Mirefen. Bring me six and I will fill your pouch.'],
    wait: 'Moonpetals glow blue. Look at night, if you dare.', done: 'Oh, they are still singing! Here. A better pouch, and tonics to put in it.', after: 'Drink a tonic with R before you are desperate, not after.',
  }),
  child: (G) => quest(G, 'cat', 'child', 'Pip', {
    offer: ['Have you seen Biscuit? He is orange and round and he is my best friend.', 'He ran into the big forest when the fire went out. Really far in, west and a little north of here. Please find him!'],
    wait: 'Biscuit likes quiet places. West, then a little north, deep in the trees!', done: 'BISCUIT! You found him! Mama says this belongs to a hero. That is you!', after: 'Biscuit says thank you. He says it in cat.',
  }),
};

export function objective(s) {
  if (s.won) return 'The Hearth burns. Explore freely.';
  if (!s.met.includes('elder')) return 'Speak with Elder\u00a0Maren';
  if (s.king) return 'Carry the flame home to the Great Hearth';
  if (s.embers.length === 4) return 'Face the Hollow King in the Ashlands';
  return `Win the four flames\u00a0(${s.embers.length}/4)`;
}

export const ENDING = [
  'The flame leaves your chest like a held breath, and the Great Hearth roars.',
  'Snow slides from the roofs. The marsh lights go out, one by one. Somewhere in the forest, birds remember the morning.',
  'You are only a traveller again. But every fire on the island knows your name.',
];
export const CREDITS = 'Art, music and sound: "Ninja Adventure" by Pixel-Boy and AAA (CC0). Engine: Phaser 4.';
