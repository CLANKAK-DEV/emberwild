"""Builds game/assets from an extracted copy of the CC0 "Ninja Adventure" pack.

Usage: python tools/import_assets.py <path-to-extracted-pack> [--atlas-only]
--atlas-only rewrites atlas.png and atlas.json and leaves the font, music, sounds and licence alone.
Pixels are decoded and re-encoded into one atlas, so no original PNG bytes or metadata are shipped.
"""
import json
import os
import shutil
import sys

from PIL import Image, ImageDraw

SRC = sys.argv[1]
ATLAS_ONLY = '--atlas-only' in sys.argv[2:]
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'game', 'assets')
frames = {}


def load(path):
    return Image.open(os.path.join(SRC, path)).convert('RGBA')


def add(name, im):
    assert name not in frames, name
    frames[name] = im


def strip(name, path, w, count=None, row=0, h=None):
    im = load(path)
    h = h or im.height
    n = count or im.width // w
    assert im.width >= w * n, (path, im.size, w, n)
    for i in range(n):
        add(f'{name}/{i}', im.crop((i * w, row * h, (i + 1) * w, (row + 1) * h)))


def dirs(name, path, cell, rows):
    """Sheets with columns down, up, left, right and one animation frame per row."""
    im = load(path)
    for r in range(rows):
        for d in range(4):
            add(f'{name}/{d}/{r}', im.crop((d * cell, r * cell, (d + 1) * cell, (r + 1) * cell)))


def tiles(name, sheet, rects):
    im = load(f'Backgrounds/Tilesets/{sheet}.png')
    for i, (x, y, w, h) in enumerate(rects):
        add(f'{name}/{i}', im.crop((x * 16, y * 16, (x + w) * 16, (y + h) * 16)))


# --- actors -----------------------------------------------------------------------------------------------------
hero = 'Actor/CharacterAnimated/NinjaRed2/Separate/'
for anim, rows in dict(Idle=4, Walk=4, Attack=4, Roll=3, Hit=2).items():
    dirs(f'hero/{anim.lower()}', f'{hero}{anim}.png', 32, rows)
for anim in ('Dead', 'Item'):
    im = load(f'{hero}{anim}.png')
    for i in range(2):
        add(f'hero/{anim.lower()}/{i}', im.crop((0, i * 32, 32, i * 32 + 32)))
dirs('katana', 'Actor/CharacterAnimated/Weapon/Katana.png', 64, 4)
for npc, folder, rows in [('elder', 'OldMan', 4), ('smith', 'Monk', 4), ('herbalist', 'Woman', 4), ('captain', 'Knight', 4), ('child', 'Child', 2), ('merchant', 'Villager3', 4)]:
    dirs(f'npc/{npc}', f'Actor/Character/{folder}/SpriteSheet.png', 16, rows)
    add(f'face/{npc}', load(f'Actor/Character/{folder}/Faceset.png'))
add('face/hero', load('Actor/CharacterAnimated/NinjaRed2/Faceset.png'))
add('face/cat', load('Actor/Animal/CatOrange/Faceset.png'))
strip('cat', 'Actor/Animal/CatOrange/SpriteSheet.png', 22)
MON = dict(slime='Slime4/Slime4', beast='Beast2/Beast2', mushling='Mushroom/mushroom', frostjaw='Reptile/Reptile', wisp='Spirit/SpriteSheet',
           crawler='SpiderYellow/SpriteSheet', stomper='TRex/SpriteSheet', toxic='Slime2/Slime2', bat='BlueBat/SpriteSheet', kappa='KappaGreen/SpriteSheet',
           imp='Flam/SpriteSheet', skull='Skull/SpriteSheet', shade='Eye2/Eye2')
for k, p in MON.items():
    dirs(f'mon/{k}', f'Actor/Monster/{p}.png', 16, 4)
B = 'Actor/Boss/'
for boss, folder, cell, anims in [
    ('forest', 'GiantBamboo', 62, dict(idle='Idle', walk='Walk', attack='Attack', charge='Charge', hit='Hit')),
    ('snow', 'GiantSpirit', 50, dict(idle='Idle', hit='Hit')),
    ('desert', 'GiantRedSamurai', 96, dict(idle='Idle', walk='Walk', attackL='AttackLeft', attackR='AttackRight', chargeL='ChargeLeft', chargeR='ChargeRight', hit='Hit')),
    ('swamp', 'GiantFrog', 40, dict(idle='Idle40x40', attack='Attack', charge='Charge', hit='Hit', jump='Jump')),
    ('ash', 'TenguRed', 82, dict(idle='Idle', walk='Walk', attack='Attack', hit='Hit', trans='Trans')),
]:
    for a, f in anims.items():
        strip(f'boss/{boss}/{a}', f'{B}{folder}/{f}.png', cell)

# --- effects, items, interface ------------------------------------------------------------------------------------
for name, path, w in [
    ('fx/spin', 'FX/Slash/SpriteSheetCircular', 63), ('fx/boom', 'FX/Elemental/Explosion/SpriteSheet', 40), ('fx/smoke', 'FX/Smoke/Smoke/SpriteSheet', 32),
    ('fx/dust', 'FX/Smoke/SmokeCircular/SpriteSheet', 30), ('fx/spike', 'FX/Elemental/RockSpike/SpriteSheet', 54), ('fx/plant', 'FX/Elemental/Plant/SpriteSheet', 30),
    ('fx/ice', 'FX/Elemental/Ice/SpriteSheet', 32), ('fx/ring', 'FX/Magic/Circle/SpriteSheetWhite', 32), ('fx/ringo', 'FX/Magic/Circle/SpriteSheetOrange', 32),
    ('fx/cut', 'FX/Attack/Cut/SpriteSheet', 32), ('fx/aura', 'FX/Magic/Aura/SpriteSheet', 25), ('fx/spark', 'FX/Magic/Spark/SpriteSheet', 30),
    ('shot/fire', 'FX/Projectile/Fireball', 16), ('shot/energy', 'FX/Projectile/EnergyBall', 16), ('shot/ice', 'FX/Projectile/IceSpike', 18),
    ('shot/plant', 'FX/Projectile/PlantSpike', 24), ('shot/rock', 'FX/Projectile/SpriteSheetRock', 16), ('shot/orb', 'FX/Projectile/BigEnergyBall', 24),
    ('p/fire', 'FX/Particle/Fire', 8), ('p/leaf', 'FX/Particle/Leaf', 12), ('p/pink', 'FX/Particle/LeafPink', 12), ('p/snow', 'FX/Particle/Snow', 8), ('p/rain', 'FX/Particle/Rain', 8),
    ('p/splash', 'FX/Particle/RainOnFloor', 8), ('p/spark', 'FX/Particle/Spark', 10), ('p/stone', 'FX/Particle/RockGray', 16), ('p/wood', 'FX/Particle/Wood', 16),
    ('p/vase', 'FX/Particle/Vase', 14), ('p/grass', 'FX/Particle/Grass', 12),
    ('item/coin', 'Items/Treasure/Coin2', 10), ('chest', 'Items/Treasure/LittleTreasureChest', 16), ('bigchest', 'Items/Treasure/BigTreasureChest', 16),
    ('ripple', 'Backgrounds/Animated/Water Ripples/SpriteSheet16x16', 16), ('ripplep', 'Backgrounds/Animated/Water Ripples/SpriteSheetPurple', 16),
    ('daisy', 'Backgrounds/Animated/Plant/SpriteSheet16x16', 16), ('flag', 'Backgrounds/Animated/Flag/FlagRed16x16', 16), ('ui/heart', 'Ui/Receptacle/Heart', 16),
    ('ui/talk', 'Ui/Dialog/DialogInfo', 20),
]:
    strip(name, path + '.png', w)
for name, path in [
    ('item/heart', 'Items/Potion/Heart'), ('item/potion', 'Items/Potion/LifePot'), ('item/ore', 'Items/Resource/BarIron'), ('item/container', 'Ui/Receptacle/IconHeart'),
    ('item/sword', 'Items/WeaponCharacter/Sword2/Sprite'), ('cloud', 'FX/Particle/Clouds'), ('ui/facebox', 'Ui/Dialog/FacesetBox'), ('ui/arrow', 'Ui/Arrow'),
]:
    add(name, load(path + '.png'))
nature = load('Backgrounds/Tilesets/TilesetNature.png')
add('item/petal', nature.crop((16, 14 * 16, 32, 15 * 16)))

# --- props: (tile x, tile y, width, height) -------------------------------------------------------------------------
tiles('tree', 'TilesetNature', [(0, 0, 2, 2), (16, 0, 2, 2), (3, 18, 3, 3), (14, 0, 2, 2)])
tiles('pine', 'TilesetNature', [(2, 0, 2, 2), (6, 0, 2, 2)])
tiles('snowpine', 'TilesetNature', [(8, 0, 2, 2), (10, 0, 2, 2), (12, 0, 2, 2), (6, 18, 3, 3)])
tiles('palm', 'TilesetDesert', [(10, 10, 2, 2), (12, 10, 2, 2)])
tiles('deadtree', 'TilesetNature', [(4, 0, 2, 2)])
tiles('rock', 'TilesetNature', [(18, 9, 1, 1), (17, 17, 1, 1), (18, 17, 1, 1), (15, 9, 1, 1), (17, 13, 1, 1), (18, 13, 1, 1)])
tiles('bush', 'TilesetNature', [(0, 10, 1, 1), (1, 10, 1, 1), (2, 10, 1, 1), (10, 10, 1, 1)])
tiles('flower', 'TilesetNature', [(0, 11, 1, 1), (1, 11, 1, 1), (3, 11, 1, 1), (4, 11, 1, 1)])
tiles('tuft', 'TilesetFloorDetail', [(0, 2, 1, 1), (1, 2, 1, 1), (3, 2, 1, 1), (5, 2, 1, 1), (6, 2, 1, 1), (7, 2, 1, 1)])
tiles('stump', 'TilesetNature', [(4, 8, 1, 1), (4, 9, 1, 1)])
tiles('grass', 'TilesetNature', [(4, 10, 1, 1), (5, 10, 1, 1), (7, 10, 1, 1), (8, 10, 1, 1), (9, 10, 1, 1)])
tiles('ore', 'TilesetNature', [(4, 14, 1, 1), (5, 14, 1, 1), (4, 15, 1, 1), (5, 15, 1, 1), (4, 16, 1, 1), (5, 16, 1, 1), (4, 17, 1, 1), (5, 17, 1, 1)])
tiles('glowcap', 'TilesetNature', [(1, 14, 1, 1)])
tiles('crystal', 'TilesetNature', [(4, 12, 1, 1), (9, 12, 1, 1)])
tiles('pot', 'TilesetElement', [(2, 9, 1, 1), (9, 1, 1, 1)])
tiles('ruin', 'TilesetTemple', [(0, 0, 1, 3), (2, 0, 1, 3), (1, 1, 1, 1), (1, 2, 1, 1)])
tiles('bones', 'TilesetFloorDetail', [(13, 0, 1, 1), (14, 0, 1, 1)])
tiles('lily', 'TilesetWater', [(11, 3, 1, 1)])
tiles('spire', 'TilesetVolcano', [(5, 6, 2, 2), (4, 6, 1, 2)])
tiles('house', 'TilesetHouse', [(0, 0, 4, 3), (12, 0, 4, 3), (19, 0, 4, 3), (8, 0, 4, 3)])
tiles('statue', 'TilesetHouse', [(1, 15, 2, 3), (1, 19, 2, 3), (3, 15, 2, 2), (3, 19, 2, 2), (3, 17, 2, 2), (3, 21, 2, 2)])
tiles('pillar', 'TilesetHouse', [(0, 15, 1, 3), (0, 19, 1, 3)])
tiles('torii', 'TilesetHouse', [(0, 5, 3, 2)])
tiles('stall', 'TilesetHouse', [(16, 16, 3, 2)])
tiles('bench', 'TilesetHouse', [(29, 8, 2, 2)])
tiles('barrel', 'TilesetHouse', [(16, 13, 1, 1), (17, 13, 1, 1), (18, 13, 1, 1)])
tiles('well', 'TilesetElement', [(6, 1, 1, 1)])
tiles('cart', 'TilesetElement', [(0, 3, 2, 2)])
tiles('hearth', 'tileset_camp', [(10, 3, 2, 2)])
tiles('camp', 'tileset_camp', [(12, 5, 2, 2)])
tiles('tent', 'tileset_camp', [(4, 0, 3, 3), (7, 0, 3, 3)])
# Ground textures sampled per pixel by the terrain painter.
tiles('tex/ground', 'TilesetFloor', [(0, 12, 5, 1), (11, 12, 5, 1), (0, 5, 5, 1), (0, 19, 5, 1), (11, 19, 5, 1)])  # grass forest desert snow swamp
tiles('tex/path', 'TilesetFloor', [(1, 8, 1, 1), (12, 8, 1, 1), (12, 15, 1, 1)])
tiles('tex/cobble', 'TilesetVolcano', [(12, 0, 3, 3)])
tiles('tex/crack', 'TilesetVolcano', [(12, 5, 3, 2), (12, 3, 3, 2)])
tiles('tex/brick', 'TilesetTemple', [(5, 1, 2, 2)])
tiles('tex/plank', 'TilesetWater', [(5, 13, 1, 1)])
tiles('mandala', 'TilesetTemple', [(5, 3, 3, 3)])
sh = Image.new('RGBA', (14, 6), (0, 0, 0, 0))
ImageDraw.Draw(sh).ellipse((0, 0, 13, 5), fill=(20, 27, 27, 95))
add('shadow', sh)
add('px', Image.new('RGBA', (2, 2), (255, 255, 255, 255)))

# --- scenery: hand-drawn pieces the pack does not have, in the pack's palette ------------------------------------
PAL = {'k': '141b1b', 'G': '74a334', 'g': 'adbc3a', 'd': '56864c', 'r': 'e2384d', 'o': 'ff9554', 'O': 'e46d3a', 'y': 'ffe18d', 'w': 'f2eaf1',
       's': 'd2c9c9', 'b': '965340', 'B': '7d3e24', 't': 'ffcb8d', 'T': 'bd7959', 'c': '71ddee', 'C': '79b8ce', 'p': 'a26a83', 'P': 'bc84b5',
       'm': '584b46', 'M': '8e7c73', 'h': 'ef914f', 'n': 'b8dce5', 'e': '4e484a'}


def art(rows):
    w = max(len(r) for r in rows)
    im = Image.new('RGBA', (w, len(rows)), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in PAL:
                im.putpixel((x, y), tuple(bytes.fromhex(PAL[ch])) + (255,))
    return im


def recolor(im, table):
    lut = {tuple(bytes.fromhex(a)): tuple(bytes.fromhex(b)) for a, b in table.items()}
    out = im.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a and (r, g, b) in lut:
                px[x, y] = lut[(r, g, b)] + (a,)
    return out


def crop(sheet, x, y, w=1, h=1, key=None):
    """A tile rectangle; `key` colours (hex) become transparent."""
    im = load(f'Backgrounds/Tilesets/{sheet}.png').crop((x * 16, y * 16, (x + w) * 16, (y + h) * 16))
    if key:
        drop = {tuple(bytes.fromhex(k)) for k in key}
        px = im.load()
        for j in range(im.height):
            for i in range(im.width):
                if px[i, j][:3] in drop:
                    px[i, j] = (0, 0, 0, 0)
    return im


SAGUARO = [
    '......kkkk......', '.....kGggGk.....', '.....kGgGdk.....', '.....kGgGdk.....', '..kk.kGgGdk.....', '.kggkkGgGdk.....', '.kGgkkGgGdk.....',
    '.kGgkkGgGdk..kk.', '.kGgkkGgGdk.kggk', '.kGgGGGgGdk.kGgk', '.kdGGGGgGdk.kGgk', '..kdddGgGdkkkGgk', '...kkkGgGdGGGGgk', '.....kGgGdGGGGdk', '.....kGgGdddddk.',
    '.....kGgGdkkkk..', '.....kGgGdk.....', '.....kGgGdk.....', '.....kGgGdk.....', '.....kGgGdk.....', '....kdGgGddk....', '...kkkkkkkkkk...']
add('cactus/0', art(SAGUARO))
add('cactus/1', art(SAGUARO).transpose(Image.FLIP_LEFT_RIGHT))
add('cactus/2', crop('TilesetDesert', 8, 9))
add('cactus/3', crop('TilesetDesert', 9, 9))

BALL = ['....kkkk....', '...kGggGk...', '..kGgggGdk..', '..kgGgGgdk..', '..kGgGgGdk..', '..kdGgGddk..', '...kddddk...', '....kkkk....']
add('deco/cactus/0', art(BALL))
add('deco/cactus/1', art(['.....r......', '....kkkk....', '...kGggGk...', '..kgGgGgdk..', '..kGgGgGdk..', '...kddddk...', '....kkkk....']))
mush = ['..kkkk..', '.krrwrk.', 'krwrrrrk', '.kkttkk.', '..kttk..', '..kkkk..']
add('deco/mush/0', art(mush))
add('deco/mush/1', recolor(art(mush), {'e2384d': 'bc84b5'}))
add('deco/mush/2', art(['...kk.....', '..krrk.kk.', '.krwrrkOOk', '..kttkkttk', '..kttk.kk.', '..kkkk....']))
crystal = ['...kk....', '..kwnk...', '..kwnk.k.', 'k.knnkknk', 'kkknnknck', 'knkncknck', 'kcknckcCk', '.kkkkkkk.']
add('deco/ice/0', art(crystal))
add('deco/ice/1', art(['..kk...', '.kwnk..', '.kwnk..', '.knck..', '.kncCk.', 'kkkkkk.']))
ember = ['...y....', '..yo....', '..oyo...', '.ooOoo..', 'OoeeeoO.', '.eeeee..']
for i, im in enumerate([art(ember), art(['....y...', '...oy...', '..oyoo..', '.ooOooo.', 'OoeeeoO.', '.eeeee..']),
                        art(['........', '..y..y..', '..oyo...', '.oOooO..', 'OoeeeoO.', '.eeeee..'])]):
    add(f'ember/{i}', im)
add('ember/3', frames['ember/1'].copy())
# Lily pads and fish shadows, lifted out of their water tile.
for i, key in enumerate(['lily', 'fish']):
    add(f'deco/{key}', crop('TilesetWater', 11, 3 + i, key=['71ddee', '79b8ce', '5fcbe2'] if key == 'lily' else ['71ddee']))
# Upright small plants and stones that are drawn as sprites.
for i in range(5):
    add(f'deco/frost/{i}', recolor(crop('TilesetFloorDetail', i, 3), {'141b1b': '79b8ce'}))  # a black rim reads as litter on snow
    add(f'deco/straw/{i}', recolor(crop('TilesetFloorDetail', i, 2), {'adbc3a': 'ffcb8d', '74a334': 'ef914f', '56864c': 'bd7959'}))
    add(f'deco/ashgrass/{i}', recolor(crop('TilesetFloorDetail', i, 2), {'adbc3a': '8e7c73', '74a334': '584b46', '56864c': '4e484a'}))
for i, (x, y) in enumerate([(4, 11), (5, 11), (8, 11), (9, 11)]):
    add(f'deco/fern/{i}', crop('TilesetNature', x, y))
for i, (x, y) in enumerate([(4, 12), (9, 12), (10, 12), (11, 13)]):
    add(f'deco/snowrock/{i}', crop('TilesetNature', x, y))
for i, (x, y) in enumerate([(7, 12), (8, 12)]):
    add(f'deco/bluerock/{i}', crop('TilesetNature', x, y))
add('deco/drybush/0', crop('TilesetDesert', 8, 9))
add('deco/drybush/1', crop('TilesetNature', 4, 9))
add('deco/shoot/0', crop('TilesetDesert', 14, 10))
add('deco/shoot/1', crop('TilesetDesert', 14, 11))
add('deco/obsidian/0', crop('TilesetVolcano', 4, 5))
add('deco/obsidian/1', recolor(crop('TilesetVolcano', 4, 5), {'4e484a': '2c2a2b'}))

# --- ground decals: painted into the chunks by the terrain painter, so they cost nothing per frame -----------------
def decal(name, im):
    add(f'tex/d/{name}', im)


FD = 'TilesetFloorDetail'
for name, (x, y) in dict(twigs=(1, 0), petals=(3, 0), pebbles=(4, 0), stick=(5, 0), stick2=(6, 0), root=(7, 0), root2=(8, 0), slab=(9, 0),
                         shards=(10, 0), skull=(13, 0), bone=(14, 0), nut=(15, 0), stones=(0, 1), clover=(6, 2), leafpile=(7, 2), tuft=(3, 2)).items():
    decal(name, crop(FD, x, y))
decal('rubble', crop('TilesetTemple', 12, 11))
decal('rubble2', crop('TilesetTemple', 14, 11))
decal('splat', crop('TilesetNature', 8, 13))
decal('splat2', crop('TilesetNature', 9, 13))
decal('snowpebble', crop('TilesetNature', 11, 12))
decal('leaf', crop('TilesetNature', 12, 11))
decal('leafg', crop('TilesetNature', 13, 12))
decal('shell', crop('TilesetDesert', 16, 10))
decal('ribshard', crop('TilesetDesert', 17, 11))
decal('frost', recolor(crop(FD, 3, 3), {'141b1b': '79b8ce'}))
decal('whiteleaf', recolor(crop(FD, 7, 3), {'141b1b': '79b8ce'}))
decal('snowdots', recolor(crop(FD, 4, 3), {'141b1b': '79b8ce'}))
decal('greystone', Image.merge('RGBA', [*[crop(FD, 4, 0).convert('L').point(lambda v: v * 0.7)] * 3, crop(FD, 4, 0).getchannel('A')]))
decal('charstick', recolor(crop(FD, 7, 0), {'ff9554': '4e484a', 'e46d3a': '2c2a2b', 'bd7959': '2c2a2b', '965340': '2c2a2b'}))
for i, (x, y) in enumerate([(12, 3), (13, 3), (12, 4)]):
    decal(f'lavacrack{i}', crop('TilesetVolcano', x, y, key=['657766', '7d8d7e']))
for i, (x, y) in enumerate([(12, 5), (13, 6)]):
    decal(f'crack{i}', crop('TilesetVolcano', x, y, key=['657766', '7d8d7e']))
decal('drysoil', art(['................', '.....T..........', '.....T.....TT...', '......T...T.....', '......TT.T......', '..TT....T.......', '....TT..T.......', '......TTTT......',
                      '.........TTT....', '........T...TT..', '.......T......T.', '......TT........', '.....T..T.......', '....T....T......', '................', '................']))
decal('drift', art(['................................', '..........wwwwwww...............', '......wwwwwwwwwwwwwww...........', '...wwwwwwwwwwwwwwwwwwwww........',
                    '.wwwwwwwwwwwwwwwwwwwwwwwwwww....', 'sswwwwwwwwwwwwwwwwwwwwwwwwwwwss.', '..ssssswwwwwwwwwwwwwwwwwsssss...', '.......ssssssssssssssss.........']))
decal('ripplesand', art(['................', '...hhhh.........', '.hh....hhh......', '..........hhhh..', '................', '.....hhhhh......', '..hhh.....hh....', '............hhh.']))
decal('puddle', art(['................', '.....mmmmm......', '...mmpppppmm....', '..mpPPPppppmm...', '.mpPwPPppppppm..', '.mppPPpppppppm..', '..mpppppppppm...', '...mmpppppmm....', '.....mmmmm......']))
decal('puddle2', art(['................', '...mmmm.........', '..mpPPpm..mmm...', '..mppppm.mpPpm..', '...mmmm..mpppm..', '..........mmm...']))
decal('scorch', art(['.....ee.........', '..eeeeeee..e....', '.eeeeeeeeee.....', 'eeeeeeeeeeeee...', '.eeeeeeeeeeeee..', '..eeeeeeeeeee...', '....eeeeee.ee...', '.....e..........']))
decal('ribs', art(['..kk....kk....kk................', '.kwwk..kwwk..kwwk...............', '.kw.k..kw.k..kw.k....kkkkk......', '.kwk...kwk...kwk....kwwwwwk.....',
                   'kwwwwwwwwwwwwwwwwwwkwkwwkwwk....', '.kwk...kwk...kwk..k.kwkkwkkwk...', '.kw.k..kw.k..kw.k...kswwwwwsk...', '.kssk..kssk..kssk....ksksksk....',
                   '..kk....kk....kk......kkkkk.....']))

# --- landmark pieces -----------------------------------------------------------------------------------------------
add('lm/tent', crop('tileset_camp', 10, 0, 3, 3))
add('lm/logbench', crop('tileset_camp', 0, 7, 3, 1))
add('lm/logs', crop('tileset_camp', 0, 0, 2, 1))
add('lm/logend', crop('tileset_camp', 3, 1, 1, 2))
add('lm/sack', crop('tileset_camp', 7, 7))
add('lm/bucket', crop('tileset_camp', 6, 4))
add('lm/kettle', crop('tileset_camp', 6, 3))
add('lm/crate', crop('tileset_camp', 4, 5))
add('lm/rug', crop('tileset_camp', 8, 5, 2, 2))
add('lm/mat', crop('tileset_camp', 10, 5, 2, 2))
add('lm/cross', crop('TilesetElement', 3, 2))
add('lm/grave/0', crop('TilesetElement', 4, 2))
add('lm/grave/1', crop('TilesetElement', 5, 2))
add('lm/scarecrow', crop('TilesetElement', 15, 0))
add('lm/fence', crop('TilesetElement', 11, 2, 3, 2))
add('lm/hay', crop('TilesetElement', 12, 4, 1, 2))
add('lm/wheat', crop('TilesetElement', 13, 4, 3, 3))
add('lm/frogstatue', crop('TilesetVillageAbandoned', 9, 5, 2, 2))
add('lm/mosspile', crop('TilesetVillageAbandoned', 0, 3, 2, 2))
add('lm/mosspillar/0', crop('TilesetVillageAbandoned', 2, 3, 1, 3))
add('lm/mosspillar/1', crop('TilesetVillageAbandoned', 3, 3, 1, 3))
add('lm/mossjar', crop('TilesetVillageAbandoned', 5, 3, 1, 2))
add('lm/wreck', crop('TilesetVillageAbandoned', 9, 7, 2, 2))
add('lm/step', crop('TilesetVillageAbandoned', 7, 3))
for name, (folder, sheet) in dict(chicken=('Chicken', 'SpriteSheetWhite'), chickenb=('Chicken', 'SpriteSheetBrown'), crow=('Chicken', 'SpriteSheetBlack'),
                                  frog=('Frog', 'SpriteSheet'), hamster=('Hamster', 'SpriteSheetBrown'), snowmouse=('Hamster', 'SpriteSheetGray'),
                                  racoon=('Racoon', 'SpriteSheet'), pig=('Pig', 'SpriteSheetPink'), parrot=('Parrot', 'SpriteSheetBlue')).items():
    im = load(f'Actor/Animal/{folder}/{sheet}.png')
    for i in range(2):
        add(f'animal/{name}/{i}', im.crop((i * im.width // 2, 0, (i + 1) * im.width // 2, im.height)))

# --- pack ---------------------------------------------------------------------------------------------------------
# Transparent borders are trimmed; offsets are kept so sprites still line up. Every frame gets a 1 px extruded edge.
SIZE, GAP = 1024, 2
packed, x, y, shelf = {}, 1, 1, 0
items = []
for name, im in frames.items():
    box = im.getchannel('A').getbbox() or (0, 0, 1, 1)
    if name.startswith('tex/'):
        box = (0, 0, im.width, im.height)
    items.append((name, im.size, box, im.crop(box)))
items.sort(key=lambda t: (-t[3].height, -t[3].width, t[0]))
atlas = Image.new('RGBA', (SIZE, 2 * SIZE), (0, 0, 0, 0))
bottom = 0
for name, full, box, im in items:
    w, h = im.size
    if x + w + GAP > SIZE:
        x, y, shelf = 1, y + shelf + GAP, 0
    shelf = max(shelf, h)
    assert y + h + 1 <= 2 * SIZE, 'atlas is full'
    if w > 2:  # extrude
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            atlas.paste(im, (x + dx, y + dy))
    atlas.paste(im, (x, y))
    packed[name] = dict(frame=dict(x=x, y=y, w=w, h=h), rotated=False, trimmed=True,
                        spriteSourceSize=dict(x=box[0], y=box[1], w=w, h=h), sourceSize=dict(w=full[0], h=full[1]))
    x += w + GAP
    bottom = max(bottom, y + h + 1)
atlas = atlas.crop((0, 0, SIZE, bottom))
atlas.save(os.path.join(OUT, 'atlas.png'), optimize=True)
with open(os.path.join(OUT, 'atlas.json'), 'w', encoding='utf8') as f:
    json.dump(dict(frames=dict(sorted(packed.items())), meta=dict(image='atlas.png', format='RGBA8888', size=dict(w=SIZE, h=bottom), scale='1')), f, separators=(',', ':'))
if not ATLAS_ONLY:
    os.makedirs(os.path.join(OUT, 'music'), exist_ok=True)
    os.makedirs(os.path.join(OUT, 'sfx'), exist_ok=True)
    font = load('Ui/Font/font8x8.png')
    font.save(os.path.join(OUT, 'font.png'), optimize=True)

    # --- audio ----------------------------------------------------------------------------------------------------------
    MUSIC = dict(title='38 - Intro', village='33 - Calm Village', meadow='31 - Sunny', forest='13 - Mystical', snow='22 - Dream', desert='30 - Ruins', swamp='14 - Curse',
                 ash='24 - Final Area', night='27 - Chill', boss='34  - Fight', final='17 - Fight', ending='15 - Credit Theme')
    for k, v in MUSIC.items():
        shutil.copyfile(os.path.join(SRC, 'Audio/Musics', v + '.ogg'), os.path.join(OUT, 'music', k + '.ogg'))
    S = dict(slash1='Whoosh & Slash/Slash', slash2='Whoosh & Slash/Slash2', slash3='Whoosh & Slash/Slash3', roll='Whoosh & Slash/Whoosh', hit1='Hit & Impact/Hit1', hit2='Hit & Impact/Hit3',
             hurt='Hit & Impact/Hit5', kill='Hit & Impact/Impact3', boom='Elemental/Explosion', slam='Elemental/Explosion5', fire='Elemental/Fireball', ignite='Elemental/Fire', cut='Elemental/Grass',
             splash='Elemental/Water1', coin='Bonus/Coin', pickup='Bonus/Bonus3', power='Bonus/PowerUp1', heal='Magic & Skill/Heal', shoot='Magic & Skill/Magic2', magic='Magic & Skill/Magic4',
             move='Menu/Move2', accept='Menu/Accept5', cancel='Menu/Cancel2', voice='Voice/Voice4', alert='Alert/Alert3', hop='Jump & Bounce/Bounce', stone='Hit & Impact/Impact4')
    for k, v in S.items():
        shutil.copyfile(os.path.join(SRC, 'Audio/Sounds', v + '.wav'), os.path.join(OUT, 'sfx', k + '.wav'))
    for k, v in dict(level='LevelUp1', secret='Secret2', success='Success2', over='GameOver2').items():
        shutil.copyfile(os.path.join(SRC, 'Audio/Jingles', v + '.wav'), os.path.join(OUT, 'sfx', k + '.wav'))
    shutil.copyfile(os.path.join(SRC, 'LICENSE.txt'), os.path.join(OUT, 'LICENSE-ninja-adventure.txt'))
print(len(frames), 'frames, atlas', atlas.size, os.path.getsize(os.path.join(OUT, 'atlas.png')) // 1024, 'KB')
