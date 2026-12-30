# Emberwild: design

**Pitch.** The Great Hearth of Hearthvale has gone cold and the island is dying with it. You carry the
last ember. Walk out into an open island, light campfires to push back the dark, beat four guardians in
any order, and bring their flames home to face the Hollow King.

**Feel.** Calm exploration by day, dangerous by night. Movement and combat must be immediate and smooth;
pixels must stay crisp.

## Core loop
Explore -> fight and gather -> light campfires (checkpoint, heal, fast travel) -> upgrade in the village ->
beat a guardian (new ability) -> go further.

## World
One continuous 256x256-tile island (16 px tiles), generated from a fixed seed as plain data, so every POI is
testable. Meadow in the centre with the village; Forest west, Snow north, Desert east, Swamp south, and the
Ashlands north-east behind a gate that needs all four flames.

Scenery is a second pass (`rules/dress.js`) that runs after every saved place is chosen and moves none of
them: noise-shaped woods, small props and ground marks per region, and a few landmarks. It may only block a
tile whose open neighbours stay joined, so it cannot close a path. Ambient animals (`critters.js`) are not saved.

## Player
Walk, 3-hit sword combo, dodge roll with invulnerability, potion. Guardian flames grant: second dash charge
(forest), ember bolt (desert), spin attack on hold (snow), regeneration (swamp).

## Goals
Smooth, crisp, complete and winnable; saves; keyboard (WASD, ZQSD and arrows) plus gamepad.
## Non-goals
Multiplayer, crafting trees, touch controls, story branches.

## Approaches considered
| Option | Trade-off | Verdict |
|---|---|---|
| Phaser 4, plain ES modules | one vendored, hash-checked file; no build or install scripts | **chosen** |
| Phaser + Vite + TypeScript | nicer tooling, but hundreds of third-party packages to trust | no |
| Godot | great editor, but a large binary download and harder to sandbox | no |

## Security model
- No `npm install`: the only third-party code is `game/vendor/phaser.esm.min.js` (hash pinned in a test).
- Server listens on 127.0.0.1 only and runs under Node's permission model with read access to `game/`,
  `serve.mjs` and `package.json` only.
- Strict Content-Security-Policy: the page cannot load from or connect to any other host.
- This is defence in depth, not a virtual machine or container.

## Architecture
- `src/rules/` pure logic with no Phaser import (worldgen, state, movement); covered by `node --test`.
- `src/scenes/` Phaser scenes that draw the state and forward input.
- `src/ui.js` HUD, dialogue and menus on a separate pixel canvas.
