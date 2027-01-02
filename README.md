# Emberwild

[![Tests](https://github.com/CLANKAK-DEV/emberwild/actions/workflows/tests.yml/badge.svg)](https://github.com/CLANKAK-DEV/emberwild/actions/workflows/tests.yml)

A 2D pixel-art action RPG on one open island, playable in the browser and [open source](LICENSE). The Great Hearth has gone cold, and you carry its last ember. Explore, fight, light campfires, and win the four guardian flames.

### [Play it now: emberwild-game.pages.dev](https://emberwild-game.pages.dev)

Play with a keyboard and mouse, a gamepad, or touch. On a phone, hold it sideways. The game is in English and French: it follows your browser, and you can change it in **Settings**.

![Title screen](docs/images/title.png)

| | |
|---|---|
| ![The forest](docs/images/forest.png) | ![The snow](docs/images/snow.png) |
| ![The swamp](docs/images/swamp.png) | ![A desert guardian](docs/images/boss.png) |
| ![The village by day](docs/images/village.png) | ![The village at night](docs/images/night.png) |

![Touch controls on a phone](docs/images/phone.png)

## What is in the game

- One island of 256 x 256 tiles with no loading screens between regions: meadow, forest, snow, desert, swamp and ashlands
- 15 kinds of enemies, four guardians you can fight in any order, and a final boss
- A new land that opens after the ending, with its own creatures, guardian and small task
- Rematches: call a beaten guardian back at its shrine, stronger each time, and beat your best time
- Normal or Easy difficulty, which you can change at any time
- Fishing: 14 kinds of fish to find across the lands, some only by day or by night
- Cooking: fish cooked at a campfire give a boost for a few minutes, a different kind for each land
- 20 achievements, three of them after the ending, saved with your adventure
- A three-hit sword combo, a dodge roll, and a new ability from each guardian
- A village with a smith, a shop and side tasks, 18 campfires and 44 chests
- Day and night, weather, animals, music and sound
- Automatic saves in the player's own browser

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.13 or newer. There is nothing else to install.

```powershell
git clone https://github.com/CLANKAK-DEV/emberwild.git
cd emberwild
npm start
```

Then open http://localhost:5177. Press Ctrl+C to stop.

**On Windows** you can also double-click `play.bat`. It starts the game and opens the browser.

<details>
<summary>Problems starting?</summary>

- **Port 5177 is busy:** choose another one, then open that address: `$env:PORT = "5180"; npm start`. `play.bat` always uses 5177.
- **Node 25 or newer:** use `play.bat`. Those versions block networking unless it is allowed, and `play.bat` allows it.
- **Saving is blocked:** your browser refuses local storage for this page. A private window can cause this.

</details>

## Controls

The game reads keys by their position, so WASD also works on an AZERTY keyboard, where the same keys are Z, Q, S and D.

| Action | Keyboard and mouse | Gamepad |
|---|---|---|
| Move | W A S D or arrow keys | Left stick or D-pad |
| Sword attack | Space, J or left click. Hold to spin after the snow guardian. | A |
| Roll (dodge) | Shift, K or right click | B or RB |
| Ember bolt | F (after the desert guardian) | X |
| Drink tonic | R | LB |
| Talk, open, rest | E or Enter | Y |
| Map | Tab or M | View |
| Pause | Esc or P | Menu |

**On a phone or tablet:** slide your left thumb to move. The buttons on the right are sword, roll and tonic. A speech button appears when you can talk, open or rest, and a flame button once you win the ember bolt. Hold the sword to spin after the snow guardian. Tap the small map to open the big one.

## How to play

1. Talk to Elder Maren first. She marks the guardian shrines on your map.
2. Light campfires. Lighting one heals you fully and saves the game, and you can travel between them.
3. Fight the four guardians in any order. Each one gives you a new ability.
4. Bring ore and coins to Bram the smith for a better sword. Tobias sells useful things.
5. If you fall, you lose a tenth of your coins and wake at your last campfire. Your progress is kept.

### Move your adventure to another device

1. Open the menu and choose **Save files**, then **Save to a file**. The file goes to your downloads.
2. Send the file to the other device, for example by email or a USB cable.
3. Open the game there and choose **Save files**, then **Load a file**.

The game shows what is in the file and asks before it replaces anything. Nothing is sent over the internet by the game.

## How it works

The whole game runs in the player's browser. The website only sends the files. There is no backend, database or account.

```mermaid
flowchart LR
  A["game/<br>original code"] -->|"npm run build"| B["dist/<br>packed game"]
  B -->|"upload"| C["Cloudflare Pages<br>sends the files"]
  C -->|"HTTPS"| D["Player's browser<br>runs the game, keeps the save"]
```

| Used for | Tool |
|---|---|
| Code | JavaScript modules, HTML, CSS |
| Drawing | [Phaser 4.3](https://phaser.io), included in `game/vendor` |
| Local server, tests and build | Node.js, with no npm packages |
| Packing the online version | esbuild |
| Preparing the art, taking screenshots | Python with Pillow and Playwright |
| Hosting | Cloudflare Pages |

Read more:

- **[How it works](docs/HOW-IT-WORKS.md):** start-up, one frame, the island, enemies, saves and security
- **[Hosting](docs/HOSTING.md):** build it and put it online
- **[Design](docs/DESIGN.md):** the idea, the goals and the choices made
- **[Status](docs/STATUS.md):** what was tested, and what was not
- **Illustrated guide:** open `docs/guide/index.html` in your browser after downloading the project

## Project layout

```
play.bat                 Windows launcher
serve.mjs                Local web server
game/                    The game
  src/                   Code
    rules/               Pure logic, with no drawing: island, movement, state, saves
    scenes/              Phaser scenes
    content.js           Story and conversations
  assets/                Pictures, music, sounds and font
  vendor/                Phaser and its licence
tests/                   170 automatic tests
tools/
  build.mjs              Makes the online version in dist/
  preview.mjs            Shows dist/ on your computer
  get-esbuild.mjs        Downloads and checks the packer
  import_assets.py       Builds game/assets from the art pack
  add_art.py             Adds our own drawings (coast_art.py, fish_art.py) without the art pack
  browser/               Real-browser checks: a simulated phone, save files, French, achievements, rematches, easy mode, the coast, fishing, cooking, and the README screenshots
docs/                    Guides and pictures
```

## Commands

| Command | What it does |
|---|---|
| `npm start` | Runs the game at http://localhost:5177 |
| `npm test` | Runs the 170 tests. The build test is skipped without Windows and esbuild. |
| `npm run get-esbuild` | Downloads esbuild for Windows and checks its hash |
| `npm run build` | Makes the online version (Windows only) |
| `npm run preview` | Shows the online version at http://localhost:5178 |

## Security

- **Local server:** it answers only your own computer, only reads, and Node limits it to the game's files.
- **Page:** a strict Content Security Policy lets it run and contact only its own files, plus Cloudflare's visit counter on the online version. It sets no cookies.
- **Visit counter:** the online version uses [Cloudflare Web Analytics](https://developers.cloudflare.com/web-analytics/about/) to count visits. It reports the page address, the site you came from, your country, browser, system and device type, and loading times. It does not see your save or how you play. The downloaded code, `npm start` and your own copy have no counter.
- **Third-party code:** only Phaser runs in the game, and a test checks its hash.

These are layers of protection, not a virtual machine. [More detail](docs/HOW-IT-WORKS.md#security).

## Coming soon

Emberwild is still growing. Ideas on the list:

- More languages
- Ideas from players

## Help or share an idea

- **Found a bug, or have an idea?** [Open an issue](https://github.com/CLANKAK-DEV/emberwild/issues). For a bug, say what you did, what happened, and which browser and device you use. Issues are public, so leave out private details.
- **Want to change the code?** Fork the project, make your change, run `npm test`, then open a pull request. [How it works](docs/HOW-IT-WORKS.md) is a good place to start.

## Licence and credits

Emberwild is open source under the [MIT licence](LICENSE). You can use, change and share the code, as long as you keep the copyright notice.

The art, music and sounds come from [Ninja Adventure](https://pixel-boy.itch.io/ninja-adventure-asset-pack) by Pixel-Boy and AAA (CC0). Phaser is under the MIT licence. See [CREDITS.md](CREDITS.md).
