# How Emberwild works

A tour of the code, from opening the page to the online version. Paths start at the project folder.

## The main idea

Rules and drawing are kept apart.

- `game/src/rules/` holds pure logic: the island, movement, levels, saves. It does not know Phaser, so tests can run it without a browser.
- `game/src/scenes/world.js` is the conductor. In every frame it reads the controls, calls the rules, then draws the result.

| File in `game/src` | Job |
|---|---|
| `main.js` | Loads the art and starts everything |
| `scenes/world.js` | Runs each frame |
| `player.js`, `foes.js`, `bosses.js` | Who moves and fights |
| `rules/worldgen.js`, `rules/dress.js` | Build the island, then its scenery |
| `rules/state.js` | Health, damage, levels and saves |
| `terrain.js`, `ground.worker.js` | Paint the ground |
| `ui.js`, `font.js` | Menus, map and letters |
| `sky.js`, `fx.js`, `audio.js` | Day and night, effects, sound |
| `input.js`, `touch.js` | Turn keys, mouse, gamepad and fingers into actions |
| `content.js` | Story and conversations |
| `lang.js`, `fr.js` | Languages: English is in the code, French in its own file |

## Start-up

1. The browser loads `index.html`, which starts the code.
2. The art loads. All 990 small pictures are in one image, the atlas, because one file loads faster than hundreds.
3. The island is built from a number, the seed.
4. A web worker paints the ground in the background, nearest pieces first, so the game does not stop.
5. The title screen appears. Music starts after the first key or click, because browsers require that.

## One frame

```mermaid
flowchart LR
  A[Read controls] --> B[Move and fight] --> C[Sound] --> D[Camera] --> E[Load near ground] --> F[Draw world] --> G[Draw sky and menus] --> A
```

- **Speed uses time, not frames.** Movement is `speed * time since the last frame`, so the game runs equally fast on a 60 Hz and a 144 Hz screen. One step is never longer than 0.05 seconds.
- **Movement uses small steps** of at most 6 pixels, so nothing passes through a wall.
- **Slow jobs are spread out.** Enemy camps, map discovery and regrowth are checked every 0.4 seconds, not in every frame.

## Controls

Every way to play becomes the same named actions, such as `attack` or `roll`. The rest of the game never knows which one you use.

`touch.js` decides where the stick and buttons sit and what each finger is doing. It has no drawing and no browser code, so tests can run it. Button sizes are set for fingers, not for the screen: they stay about the same size on every phone. Menus have taller rows on touch, and a purchase takes two taps: the first shows the note, the second buys.

## Achievements

The 20 goals are one list, `GOALS` in `rules/state.js`. The three marked `after` stay hidden until the ending. Each has a name, a text, an icon and a small function that reads the progress from the save. Nothing else counts progress, so an older save earns what it already did.

`award()` in `scenes/world.js` checks the list a few times a second and announces new ones, but never during a guardian fight. To add a goal, add one line to `GOALS`, its French in `fr.js`, and its case in `tests/goals.test.mjs`.

## Languages

English text stays in the code, inside `tr('...')`. When the game runs in French, `tr` looks the English text up in `fr.js` and shows the French. To change a French sentence, edit its line in `fr.js`.

- Saves always keep the English names, so one adventure works in both languages.
- A test fails when a text has no translation, or when a letter is missing from the font.
- Accents use two extra rows above each line of text, drawn in `font.js`.

## The island

`rules/worldgen.js` builds 256 x 256 tiles of 16 pixels. The same seed always gives the same island, so the map is never downloaded and every place can be tested.

1. Smooth noise decides land, lakes, mountains and regions.
2. The village and the shrines are placed.
3. Roads join them. They prefer flat ground, and use a bridge only when it saves a long detour.
4. Campfires, ruins and chests are added, then plants and props.
5. A search from the village finds every place you can walk to. If something is cut off, a trail is opened.
6. Enemy camps are placed, never in the village.

## Enemies

**Finding the way.** The game writes the distance to the hero on every tile nearby, like water spreading out. An enemy only has to step to a smaller number. A group shares one distance map, so ten enemies cost about the same as one.

**Fair fights.** Each enemy is calm, chases, warns, attacks, then rests. Usually only two attack at once, and the one that waited longest goes first.

**Bosses.** Each flame you win makes the next guardian tougher, so any order works. Below half health they get faster. The Hollow King and the Tide Queen hold no flame, so their strength is fixed.

**Fishing.** `rules/fish.js` holds the fish, the three spots of each land, and what a catch is worth. `angler.js` runs one cast: the float lands, tugs a little, then sinks for 0.9 seconds. Pull in that time to land the fish. Walking, rolling or a hit ends the cast. Each land has one fish for any time and one that bites only by day or by night. A spot gives three fish a day, and the save remembers that.

**Cooking.** `rules/meals.js` says what each fish does once cooked: every land has its own kind of meal, and the fish that bites only by day or by night makes a stronger one. One meal works at a time. Its clock runs only while you play, and the save keeps the time left. The save also keeps each fish in the basket. A 1.9 save kept only what the catch was worth, so that sum is paid out in coins.

**Easy mode.** On Easy, `wound` in `rules/state.js` halves every hit the hero takes, rounded up. Nothing else changes: health, rewards, story and achievements are the same. The choice is a setting of the browser, like the volume, so a save file does not carry it. From the third fall to the same guardian, `offerEasy` lets the game suggest it to someone on Normal, once in an adventure.

**Rematches.** Stand in the middle of a beaten guardian's shrine to call it back. The Hollow King returns after the ending. Each win raises that guardian's strength, from 1 to 5: more health, harder hits and more coins. The numbers are in `rematchStats` and `rematchCoins` in `rules/state.js`. The save keeps the number of wins and the best time at the highest strength beaten. The win, its coins and the time are written on the killing blow, so closing the page never loses them.

## Saves

- Progress is in the browser's local storage under `emberwild.save`, with one slot. Settings are under `emberwild.settings`.
- The game saves every 30 seconds outside boss fights, at campfires, after important events, and when the page is hidden.
- Every value is checked when a save loads, so a damaged save should not crash the game.
- A save belongs to one browser and one address. Clearing the site's data deletes it.
- **Save files** in the menu writes the save to a small JSON file, or loads one from another device. A loaded file goes through the same checks, plus a size limit, and replaces nothing until the player agrees.
- Browsers open a file chooser only inside a real click or key press. Menu rows marked `real` therefore wait for `gesture()` in `ui.js` instead of the next frame.

## The online version

`npm run build` makes `dist/`:

1. It checks the SHA-256 hash of esbuild before running it.
2. It packs the code into two files, without comments or source maps.
3. It copies the page, art and sounds.
4. It writes `_headers`, the security rules for the host.
5. It stops if it finds an unexpected file, private text or the debug hook.

Each code file has a hash in its name, so a new version gets a new name and browsers never mix the two.

## Security

| Danger | Protection |
|---|---|
| Injected code | The Content Security Policy runs only the site's own code files, and Cloudflare's visit counter online |
| Data sent elsewhere | The page may connect only to its own address, and online to Cloudflare's visit counter |
| The game shown inside a fake site | Framing is blocked |
| Another website reaching the local server | It listens on 127.0.0.1 only and checks the Host header |
| The local server reading private files | Node's permission model limits it to the game's files. `node serve.mjs` on its own does not use this limit. |
| A changed dependency | A test checks Phaser's hash. The build checks esbuild's. |

**What is not protected.** Players can read a web game's code and change their own save. That affects only their own game.

## Tests

`npm test` uses Node's own test runner. It covers the island, rules, movement, enemies, path finding, the font, saves, the server and the build. GitHub runs it after every push, on Windows and Linux.

`tools/browser/` drives the real game in Chromium. `phone.py` plays by touch on a simulated phone, `savefile.py` moves a save from a computer to that phone, `language.py` opens every screen in French, `goals.py` earns achievements, `rematch.py` fights guardians again, `easy.py` compares the two difficulties, `coast.py` finishes the story and walks to the Sunken Coast, and `screenshots.py` makes the README pictures:

```powershell
pip install playwright
playwright install chromium
python tools/browser/phone.py
python tools/browser/savefile.py
python tools/browser/language.py
python tools/browser/goals.py
python tools/browser/screenshots.py
```

## Good first changes

1. Edit what a villager says in `game/src/content.js`, then reload the page.
2. Change an enemy's health in `game/src/rules/state.js`.
3. Follow `update` and `simulate` in `game/src/scenes/world.js`.
