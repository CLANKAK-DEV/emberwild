# The Sunken Coast

A seventh land that opens after the ending. It is built in three parts, and each part is tried before the next one starts.

## Idea
When the Great Hearth burns again, the sea draws back in the south-east and gives up a drowned coast. An old pier leads there.

## Parts
1. **The place:** beaches, shallow water, palms, shipwrecks, two campfires, five chests, and an empty stone court in the corner.
2. **The creatures:**
   - **Shellback:** blows from the front slide off its shell, and it turns late. After a charge it lies on its back for 1.5 seconds. A whirl tips it over too.
   - **Storm Octopus:** marks the ground under the hero, then leaves charged water there for 3 seconds. It spreads wider in the shallows.
3. **The guardian and the crew:**
   - **The Tide Queen** waits in the stone court. Waves cross her ring, each with one gap. Run to the gap, or roll through the water. She also raises water columns, whirls after the hero and spits. Below half health the waves are faster and come from two sides. She never makes more than two other moves between waves.
   - **Her gift, Undertow:** rolls go about a third farther, and shallow water no longer slows the hero.
   - **Rematches** work like those of the other guardians.
   - **Three Bottles:** Old Brine, the ship's cook, sits near the first campfire. His crew's three letters lie near the water. They show only once he has asked for them.
   - **Three achievements:** beat her, open the five chests, bring the letters. They stay hidden until the ending.

## Rules
- It opens when the flame is home (`won`). Until then driftwood blocks the pier.
- It fills the empty sea in the corner of the map, so the map keeps its size.
- Nothing on the old island moves. New campfires, chests and camps are added after the old ones, because saves refer to them by number.
- The achievements about "every" campfire, chest and land still mean the main island, so nobody's progress goes backwards.
- A save that stands on the coast, has lit its fires, or has beaten its guardian, counts only if the flame is home.
- She holds no flame, so the story still has four. Her win is saved apart (`tide`), like the King's.
- The gap of a wave is never where the hero stands, and can always be reached on foot in time. A test checks this from all over the ring. When two waves cross in the second half, a roll is sometimes needed.

## Where
| What | File |
| --- | --- |
| Land, pier, fires, chests | `game/src/rules/coast.js` |
| Plants, wrecks, ground marks | `game/src/rules/dress.js` |
| The two creatures | `game/src/foes.js`, numbers in `game/src/rules/state.js` |
| The Tide Queen | `game/src/bosses.js`, her numbers in `game/src/rules/state.js` |
| Where a wave runs, its gap, who it hits | `game/src/rules/waves.js` |
| Old Brine and the letters | `game/src/content.js` |
| Charged water | `pool()` in `game/src/fx.js` |
| Shallow water on screen | `game/src/terrain.js` |
| Drawings | `tools/coast_art.py`, added to the atlas by `tools/add_art.py` |
