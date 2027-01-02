// Story and conversations. Each talk function gets the game and opens the right dialogue for the current state.
import { FISH, held, sellFish, worthOf } from './rules/fish.js';
import { MEALS } from './rules/meals.js';
import { tr } from './lang.js';
import { QUESTS, SHOP, SWORDS, questState, questCount, startQuest, finishQuest, nextSword, upgradeSword, canBuy, buy, maxPotions, power, EMBERS } from './rules/state.js';

const FLAMES = { forest: 'the Whisperwood, to the west', snow: 'Frostpeak, to the north', desert: 'the Sunscar, to the east', swamp: 'the Mirefen, to the south' };

export const TITLE = 'EMBERWILD';
export const TAGLINE = 'Carry the last ember home';

export const INTRO = [
  'For a thousand years the Great Hearth kept the island warm.',
  'Last night it went out. Only one ember was left, and it chose you.',
];

function rewardText(r) {
  return [r.coins && tr`${r.coins} coins`, r.potions && tr`${r.potions} tonics`, r.pouch && tr('a bigger pouch'), r.hearts && tr('a new heart'), r.xp && tr`${r.xp} experience`].filter(Boolean).join(', ');
}

/** Shared flow for every side quest: offer, remind, hand in. */
function quest(G, id, face, name, lines, after) {
  const s = G.state, st = questState(s, id), q = QUESTS[id];
  if (st === 'new') return G.ui.dialog(face, name, lines.offer, () => { startQuest(s, id); G.ui.toast(tr`New task: ${tr(q.name)}`, 'item/petal'); G.sound.play('success', { vol: 0.5 }); G.save(); });
  if (st === 'active') return G.ui.dialog(face, name, `${lines.wait} (${questCount(s, id)}/${q.need})`, after);
  if (st === 'ready') return G.ui.dialog(face, name, lines.done, () => {
    const r = finishQuest(s, id);
    G.ui.title(tr('Task complete'), tr(q.name)); G.ui.toast(tr`Received ${rewardText(r)}`, 'item/coin/0'); G.sound.play('success'); if (r.levels) G.levelUp(r.levels); G.save(); after?.();
  });
  return G.ui.dialog(face, name, lines.after, after);
}

export const TALK = {
  elder(G) {
    const s = G.state, say = (p, f) => G.ui.dialog('elder', tr('Elder Maren'), p, f);
    if (!s.met.includes('elder')) return say([
      tr('You feel it too, then. The warmth in your chest. The last ember of the Great Hearth.'),
      tr('Something hollow drank the rest of it. It sits on a throne in the Ashlands now, behind a gate no hand can open.'),
      tr('But four guardians still hold old flames. Win all four and the gate will know you.'),
      tr('Go west, north, east or south, in any order you like. I have marked the shrines on your map.'),
      tr('Light every campfire you find. Fire remembers fire: you can rest there, and step from one to another.'),
    ], () => { s.met.push('elder'); G.ui.toast(tr('Shrines marked on the map'), 'p/fire/3'); G.hintText(G.input.say(tr('Tab opens the map'), tr('View opens the map'), tr('Tap the small map to open it'))); G.save(); });
    if (s.won) return say([tr('Listen to that crackle. I had forgotten how loud it was. Thank you, ember-bearer.'), tr('The guardians still walk in their shrines, and the Hollow King in his. Stand in the middle and call, if you want a good fight.'), s.tide ? tr('And the sea is gentle again. The gulls came back this morning. I think I have you to thank for that, too.') : tr('And the sea has drawn back in the south-east, where the desert meets the marsh. There is an old pier, and a coast nobody living has walked on.')]);
    if (s.king) return say(tr('You carry the whole Hearth inside you! Quickly, touch the Great Hearth and give it back.'));
    if (s.embers.length === 4) return say([tr('All four flames. I never thought I would live to see it.'), tr('The gate in the Ashlands is open. The road runs north, then east. Bring tonics, and a good blade.')]);
    if (!s.embers.length) return say([tr`The nearest shrine lies in ${tr(FLAMES.forest)}.`, tr('If a guardian is too strong, come back later. Grow. Light fires. Ask Bram about your sword.')]);
    const left = EMBERS.filter((e) => !s.embers.includes(e));
    return say([tr`${s.embers.length} of four flames burn in you. The guardians left will feel that and fight harder.`, tr`Still waiting: ${left.map((e) => tr(FLAMES[e])).join(tr('; '))}.`]);
  },
  smith(G) {
    const s = G.state, first = !s.met.includes('smith');
    const shop = () => {
      const n = nextSword(s);
      if (!n) return G.ui.dialog('smith', tr('Bram the Smith'), tr('Hearthsteel. My best work, and there is nothing past it. Go use it.'));
      G.ui.menu({
        title: tr`${tr(SWORDS[s.sword].name)}  (power ${power(s)})`, width: 230, note: tr('Dark rocks with gems hold ore. They grow beside cliffs.'),
        items: [
          { label: tr`Forge ${tr(n.name)}`, icon: 'item/sword', right: tr`+${n.power - SWORDS[s.sword].power} power`, dim: s.ore < n.ore || s.coins < n.coins ? tr`Needs ${n.ore} ore and ${n.coins} coins` : null, note: tr`Costs ${n.ore} ore (you have ${s.ore}) and ${n.coins} coins (you have ${s.coins}).`, pick: () => { if (upgradeSword(s)) { G.sound.play('power'); G.sound.play('stone'); G.ui.title(tr(SWORDS[s.sword].name), tr('Forged')); G.save(); G.ui.close(); } } },
          { label: tr('Leave'), pick: () => G.ui.close() },
        ], back: () => G.ui.close(),
      });
    };
    if (first) { s.met.push('smith'); return G.ui.dialog('smith', tr('Bram the Smith'), [tr('Forge has been cold since the Hearth died, but your ember will do nicely.'), tr('Bring me ore and coin and I will make that butter knife into a sword.')], shop); }
    return shop();
  },
  merchant(G) {
    const s = G.state;
    const open = (sel = 0) => G.ui.menu({
      title: tr`Tobias's Goods   ${s.coins} coins`, width: 236, note: ' ', sel,
      items: [...SHOP.map((it, i) => {
        const sold = it.max && (s.bought[it.id] || 0) >= it.max, full = it.id === 'potion' && s.potions >= maxPotions(s);
        return { label: tr(it.name), icon: { potion: 'item/potion', pouch: 'item/petal', vessel: 'item/container', chart: 'item/coin/0' }[it.id], right: sold ? tr('sold out') : it.price, note: tr(it.text), dim: canBuy(s, it.id) ? null : sold ? tr('Sold out') : full ? tr('Your pouch is full') : tr('Not enough coins'), pick: () => { if (buy(s, it.id)) { G.sound.play('coin'); G.save(); open(i); } } };
      }), { label: tr('Sell my fish'), icon: 'fish/minnow', right: worthOf(s), note: tr('Cast where the water ripples. I buy every fish.'), dim: held(s) ? null : tr('Your basket is empty'), pick: () => stall() }, { label: tr('Leave'), note: tr('Safe roads!'), pick: () => G.ui.close() }], back: () => G.ui.close(),
    });
    const stall = (sel = 0) => {
      const sell = (id) => { const at = G.ui.modal.sel, n = sellFish(s, id); G.sound.play('coin'); G.ui.toast(tr`Received ${tr`${n} coins`}`, 'item/coin/0'); G.save(); if (held(s)) stall(at); else open(SHOP.length); };
      G.ui.menu({ title: tr`Sell my fish   ${s.coins} coins`, width: 236, note: ' ', sel, back: () => open(SHOP.length), items: [{ label: tr('Sell them all'), icon: 'item/coin/0', wide: true, right: worthOf(s), note: tr('The whole basket.'), pick: () => sell() },
        ...FISH.filter((f) => s.basket[f.id]).map((f) => ({ label: `${tr(f.name)} x${s.basket[f.id]}`, icon: `fish/${f.id}`, wide: true, right: worthOf(s, f.id), note: tr`If you cook it instead: ${mealText(f.id)}.`, pick: () => sell(f.id) })), { label: tr('Back'), pick: () => open(SHOP.length) }] });
    };
    if (!s.met.includes('merchant')) { s.met.push('merchant'); return G.ui.dialog('merchant', 'Tobias', tr('A customer! I was starting to sell things to the well. Have a look.'), open); }
    return open();
  },
  captain: (G) => quest(G, 'horns', 'captain', tr('Captain Roe'), {
    offer: [tr('Halt! Oh. The ember-bearer. Good.'), tr('Duskhorns are gathering in the Whisperwood and they grow bolder each night. Thin them out: six should do.'), tr('They lower their heads before they charge. Roll through it, then strike.')],
    wait: tr('The Whisperwood is west of here. Watch for the lowered head.'), done: tr('All six? Well fought. The village will sleep better tonight. Take this, you earned it.'), after: tr('Shades come out after dark. They hate firelight, so stay near a flame if you are hurt.'),
  }),
  herbalist: (G) => quest(G, 'petals', 'herbalist', 'Ysolde', {
    offer: [tr('Without the Hearth my remedies will not brew. Moonpetals might do it: small blue crystals that glow at night.'), tr('They grow in the Whisperwood and the Mirefen. Bring me six and I will fill your pouch.')],
    wait: tr('Moonpetals glow blue. Look at night, if you dare.'), done: tr('Oh, they are still singing! Here. A better pouch, and tonics to put in it.'), after: G.input.say(tr('Drink a tonic with R before you are desperate, not after.'), tr('Drink a tonic before you are desperate, not after.'), tr('Drink a tonic before you are desperate, not after.')),
  }),
  sailor: (G) => quest(G, 'bottles', 'sailor', tr('Old Brine'), {
    offer: [tr('Oh! A warm one. Do not mind the bones. I was the cook.'), tr('The night she sank us, my crew threw three bottles into the sea. Letters. They must have washed up on this coast.'), tr('Would you bring them to me? I would go myself, but my knees are somewhere else.')],
    wait: tr('Three bottles of green glass. The tide leaves such things near the water.'), done: tr('They liked the soup? They LIKED the SOUP! Here, take our coins. We have no use for them down there.'),
    after: G.state.tide ? tr('So quiet without her. I might make soup.') : tr('She sits in the drowned court. Her waves always leave a gap. Run for it, or roll straight through.'),
  }),
  child: (G) => quest(G, 'cat', 'child', 'Pip', {
    offer: [tr('Have you seen Biscuit? He is orange and round and he is my best friend.'), tr('He ran into the big forest when the fire went out. Really far in, west and a little north of here. Please find him!')],
    wait: tr('Biscuit likes quiet places. West, then a little north, deep in the trees!'), done: tr('BISCUIT! You found him! Mama says this belongs to a hero. That is you!'), after: tr('Biscuit says thank you. He says it in cat.'),
  }),
};

/** In the order they are found, whichever bottle comes first. */
export const LETTERS = [
  'Day 3. The fish swim the other way now, all of them. The captain laughed. I did not.',
  'Day 9. She rose with the tide, red as a sunset. We threw her our bread, our rope, our anchor. She wanted the coast.',
  'If you find this, tell Brine we liked the soup. We never said it, and that is a silly thing to take to the bottom of the sea.',
];

export function objective(s) {
  if (s.won) return !s.met.includes('z:The Sunken Coast') ? tr('Follow the old pier in the south-east') : s.tide ? tr('The Hearth burns. Explore freely.') : tr('Face the Tide Queen in the Drowned Court');
  if (!s.met.includes('elder')) return tr('Speak with Elder\u00a0Maren');
  if (s.king) return tr('Carry the flame home to the Great Hearth');
  if (s.embers.length === 4) return tr('Face the Hollow King in the Ashlands');
  return tr`Win the four flames\u00a0(${s.embers.length}/4)`;
}

export const ENDING = [
  'The flame leaves your chest like a held breath, and the Great Hearth roars.',
  'Snow slides from the roofs. The marsh lights go out, one by one. Somewhere in the forest, birds remember the morning.',
  'You are only a traveller again. But every fire on the island knows your name.',
];
export const CREDITS = 'Art, music and sound: "Ninja Adventure" by Pixel-Boy and AAA (CC0). Engine: Phaser 4.';

/** What a cooked fish does, in words. The plain sentences follow the strengths in rules/meals.js. */
export function mealText(id) {
  const { kind, n } = MEALS[id], big = n > { heal: 4, ward: 1, luck: 2, rise: 2 }[kind];
  if (kind === 'heal') return big ? tr('heals two hearts a minute') : tr('heals one heart a minute');
  if (kind === 'quick') return tr`you walk ${n}% faster`;
  if (kind === 'ward') return big ? tr('hits take half a heart less, and ice never slips') : tr('hits take a quarter heart less, and ice never slips');
  if (kind === 'luck') return big ? tr('three times as many lucky hits') : tr('twice as many lucky hits');
  if (kind === 'roll') return tr`you can roll again ${n}% sooner, and mud never slows you`;
  if (kind === 'sword') return tr`you hit ${n}% harder`;
  return big ? tr('if you fall, you get up once with five hearts') : tr('if you fall, you get up once with two hearts');
}
