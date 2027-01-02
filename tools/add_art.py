"""Adds the drawings of coast_art.py and fish_art.py to the finished atlas. It needs no copy of the art pack.

Usage: python tools/add_art.py [path to the art pack]
With the pack, it also adds the creatures of the coast, its guardian and its cook.
Every frame already in the atlas is kept pixel for pixel. Running it again replaces those drawings.
"""
import json
import os
import sys

from PIL import Image

from atlas import pack
from coast_art import coast
from fish_art import fish

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'game', 'assets')
with open(os.path.join(OUT, 'atlas.json'), encoding='utf8') as f:
    old = json.load(f)['frames']
sheet = Image.open(os.path.join(OUT, 'atlas.png')).convert('RGBA')
frames = {}
for name, q in old.items():
    a, b, full = q['frame'], q['spriteSourceSize'], q['sourceSize']
    im = Image.new('RGBA', (full['w'], full['h']), (0, 0, 0, 0))
    im.paste(sheet.crop((a['x'], a['y'], a['x'] + a['w'], a['y'] + a['h'])), (b['x'], b['y']))
    frames[name] = im
new = {}
coast(lambda name, im: new.__setitem__(name, im))
fish(lambda name, im: new.__setitem__(name, im))
if len(sys.argv) > 1:
    for name, path in dict(shellback='Mollusc/Mollusc', octopus='Octopus2/SpriteSheet').items():
        im = Image.open(os.path.join(sys.argv[1], 'Actor', 'Monster', path + '.png')).convert('RGBA')
        for i in range(16):  # columns: down, up, left, right; rows: steps
            d, r = i % 4, i // 4
            new[f'mon/{name}/{d}/{r}'] = im.crop((d * 16, r * 16, d * 16 + 16, r * 16 + 16))
    def strip(name, path, w):
        im = Image.open(os.path.join(sys.argv[1], *path.split('/'))).convert('RGBA')
        for i in range(im.width // w):
            new[f'{name}/{i}'] = im.crop((i * w, 0, i * w + w, im.height))
    for anim, sheet in dict(idle='Idle', walk='Walk', loop='AttackLoop', shoot='Shoot', hit='Hit').items():
        strip(f'boss/tide/{anim}', f'Actor/Boss/SquidRed/{sheet}.png', 76)
    strip('fx/spout', 'FX/Elemental/WaterPillar/SpriteSheet.png', 30)
    cook = os.path.join(sys.argv[1], 'Actor', 'Character', 'Skeleton')
    im = Image.open(os.path.join(cook, 'SpriteSheet.png')).convert('RGBA')
    for i in range(16):
        d, r = i % 4, i // 4
        new[f'npc/sailor/{d}/{r}'] = im.crop((d * 16, r * 16, d * 16 + 16, r * 16 + 16))
    new['face/sailor'] = Image.open(os.path.join(cook, 'Faceset.png')).convert('RGBA')
frames.update(new)
pack(frames, OUT)
print(len(new), 'of them added here')
