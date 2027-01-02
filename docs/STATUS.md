# Emberwild: status on 2027-01-02

Version 1.10 is complete, playable and published. Start it with `play.bat`.

## New in 1.10: campfire cooking
- Every campfire can cook a fish from the basket. Meals: healing (meadow), speed (forest), thick skin and firm feet on ice (snow),
  lucky hits (desert), quicker rolls (swamp), harder blows (ash), and one second chance after a fall (coast).
- Common fish last 3 minutes, the shy ones are stronger and last 5. An icon under the hearts shows the time left.
- Tobias buys one kind at a time or the whole basket, and says what each fish would do if cooked. The fish book tells it too.
- Checked in a real browser: real keys, a guardian fight, selling, a reload, old 1.9 saves, and a small simulated phone in French.
- Not checked: a real phone, a gamepad, and how strong the meals feel to people.

## New in 1.9: fishing
- 21 places to cast, three in every land, shown by ripples and fish shadows. 14 kinds of fish: each land has one for any time and
  one that bites only by day or only by night. A fish book in the pause menu says where and when.
- Tobias buys the catch. Two new achievements. Spots rest after three fish and come back the next day.
- Checked in a real browser: catching, pulling too soon and too late, walking, rolling and being hit, pausing, selling, all
  seven lands, a reload, and a small simulated phone in French with real taps. 160 of 160 tests pass.
- Not checked: a real phone, a gamepad, and whether 0.9 seconds feels right to new players.

## New in 1.8: the Sunken Coast
- A new land that opens after the ending: pier, beaches, shallow water, palms, a shipwreck, 2 campfires, 5 chests. The plan is in
  [SUNKEN-COAST.md](SUNKEN-COAST.md). The old island, its numbered places and older saves are unchanged, and a test checks that.
- Checked in a real browser: the closed pier, the real ending, crossing the pier with real keys, a fire, a chest, travel, a
  reload, and a small simulated phone in French. 148 of 148 tests pass.
- Part 2 adds two creatures: the Shellback, whose shell stops blows from the front, and the Storm Octopus, which leaves charged
  water. Checked with real sword blows in the browser. Not checked: how hard they feel to players.
- Part 3 adds the Tide Queen and her waves, her gift (Undertow), rematches, three achievements, and Old Brine's three bottles.
  Checked in a real browser: a wave hits, a real roll passes through it, the gap is safe, the win survives a reload, a rematch,
  the whole bottle task, and a small simulated phone in French.
- Not checked: a real phone, and how hard the Tide Queen feels to a person. The coast still borrows the title track.

## New in 1.7: easy mode
- **Difficulty** in Settings: Normal or Easy. On Easy, hits hurt about half as much. Players can change it at any time.
- After the third fall to the same guardian, the game offers Easy once. Nobody is pushed: the usual choice stays first.
- Checked in a real browser: real hits from three kinds of enemies on both settings, the offer, a reload, and a small simulated
  phone in French. 116 of 116 tests pass.
- Not checked: whether Easy is easy enough for new players.

## New in 1.6: guardian rematches
- Call a beaten guardian back from the middle of its shrine, and the Hollow King after the ending. Strength 1 to 5, 40 to 100
  coins for each win, a clock on the health bar, and the best time at the highest strength beaten.
- "Not a Scratch" can now be earned in a rematch, so every adventure can still win it.
- Checked in a real browser: all five guardians, winning, losing, leaving in the middle, pausing, and a small simulated phone in
  French. 112 of 112 tests pass.
- Code review: one small problem fixed (after a pause, a rematch could be opened before the new gift was explained).
- Measured with a simple automatic hero that never dodges: 26 seconds for Old Rootmaw at strength 5, about 44 for the King. It
  takes about twice the damage a full-strength hero can survive, so dodging matters. Not checked: how hard it feels to players.

## New in 1.5: achievements
- 15 goals, in English and French, with a page in the pause menu. They are saved with the adventure, and older saves earn
  what they already did.
- Code review: one problem fixed (a mouse could not reach the end of the list). 103 of 103 tests pass.
- Every goal can be reached: all 18 fires, all 44 chests and the whole island were checked.
- Checked in a real browser: a fire, two guardians (with and without being hit), the ending, an older save, and a small
  simulated phone.

## New in 1.4: French
- The whole game in French, with accents in the pixel font. It starts in the browser's language, and Settings can change it.
- Every screen was opened in French on a computer and on a small simulated phone: no text without a translation, and none
  leaves the screen. In English, 10 of 11 compared screens are identical; Settings has one new row.
- Code review: four small problems fixed, and the French proofread. 96 of 96 tests pass.
- Not checked: how the story reads to French players.

## New in 1.3: save files
- **Save files** in the title and pause menus: save the adventure to a file, or load one on another device.
- Checked in a real browser: a save made with a mouse on a computer continues on a simulated phone. Five wrong files are
  refused (a picture, an empty file, a huge file, a newer version, another island), and "No" changes nothing.
- Code review: no way to lose progress was found. Three small problems were fixed, each with a test. 88 of 88 tests pass.
- Not checked: a real phone, and Safari or Firefox.

## New in 1.2: touch controls
- A floating stick, buttons for every action, finger-friendly menus, and a "turn your phone" message on small upright phones.
- Checked on simulated phones and a tablet (667x375, 844x390, 800x304, 1024x768): menus, volume, talking, shop, map, travel, a
  boss, death, and two thumbs at once. iPhone sound rules were imitated.
- On a computer, 11 screens were compared with version 1.1 and are identical, pixel by pixel.
- Faster drawing: with the processor slowed down 6 times, 38 frames per second instead of 23.
- Code review: six touch problems found, all fixed, each with a test. 79 of 79 tests pass.
- Not measured: speed and sound on a real phone. Music files are Ogg, which older iPhones may not play.

## New in 1.1
- **Text:** new hand-drawn font with clearer letters, wider line spacing, and dark plates behind text shown over the world.
- **World:** new scenery and landmarks in every region, animals, more varied ground, softer borders between regions.
- **Enemies:** they find their way around obstacles, take turns attacking and spread around the hero.
- **Fixes:** boss helpers stay in the fight and inside the ring (three at most); the hero slides along the ring instead of
  sticking; ground is painted nearest first, with plain colour underneath if the painter falls behind; a save where new
  scenery stands now continues close by instead of at the last campfire; the ending can no longer be lost by quitting.
- **Settings:** `<` and `>` can be clicked, and the volume has a bar to click or drag.

## Checked for 1.1
- **Tests:** 62 of 62 pass (world, rules, movement, enemies, path finding, ring of fire, font, saves, server).
- **Journey, played by a script in a real browser:** intro, combat, three quests, shop, smith, campfires, travel, chests,
  death, save and reload, damaged saves, settings, ending, Ashlands gate, night shades, key mashing, all six biomes.
- **Reach:** all 44 chests, 18 campfires and 226 enemy camps can be reached.
- **Text:** 207 screens at 1366x768 and at 1024x600, none cut off or overlapping.
- **Bosses:** all five beaten by a bot and kept after a reload. Median fight before the desert boss was eased from 270 to
  250 base health: 23 to 40 seconds.
- **Long walks:** forest, desert and gate roads, 2,147 frames, no missing ground with two browsers running at once on the
  first two.
- **Smoothness (1080p, game code only):** median 0.3 to 0.6 ms per frame, 99% under 3.5 ms, worst 6.7 ms, on a
  short walk by day and night.
- **Loading:** 1.3 to 2.7 s; up to 23 s seen while the PC was busy with other tests.
- **Code review of this round:** one medium and two low findings, all fixed and tested: a foe walking home now fights back
  when hit; a new game starts with the whole world restored; a painter failure shows an error message instead of loading
  forever.
- **Security audit (version 1.0, not repeated):** nothing critical, high or medium; three low findings fixed.

## Online version (`dist/`)
- **Online since 2026-12-27:** https://emberwild-game.pages.dev. Version 1.10.0 since 2027-01-02. Updating it: `docs/HOSTING.md`.
- On the real address: all 53 files match `dist` (the page also gets Cloudflare's visit counter), the security rules are active, and source files are not reachable.
- Played through in a real browser: new game, save, continue, settings, five bosses, ending, two long roads.
- Real graphics card (RTX 4050, 1920x1080): 60 frames per second, 35 of 2,475 frames late, worst 95 ms. Loads in 1.3 to 2 s.
- Blocked: injected scripts, connections to other sites (except Cloudflare's visit counter), being shown inside another site.
  No cookies.
- Tested only in Chromium, on a computer and on simulated phones.

## Not checked
- Gamepad, sound by ear, and how hard the fights feel to a person.
- `play.bat` opening the real browser.
- Node 25 or newer. The launcher allows networking there, but only Node 22.14 was available for testing.

## Notes
- Boss numbers are in `game/src/rules/state.js` (`BOSSES` and `bossStats`). Lower `dmg` before `hp` to make fights easier.
- The scripts behind the browser checks above are not in the repository. `tools/browser/` holds a clean helper to write new ones.
