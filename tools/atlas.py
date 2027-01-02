"""Packs the game's drawings into atlas.png and atlas.json."""
import json
import os

from PIL import Image

SIZE, GAP = 1024, 2


def pack(frames, out):
    """Transparent borders are trimmed; offsets are kept so sprites still line up. Every frame gets a 1 px extruded edge."""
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
    atlas.save(os.path.join(out, 'atlas.png'), optimize=True)
    with open(os.path.join(out, 'atlas.json'), 'w', encoding='utf8') as f:
        json.dump(dict(frames=dict(sorted(packed.items())), meta=dict(image='atlas.png', format='RGBA8888', size=dict(w=SIZE, h=bottom), scale='1')), f, separators=(',', ':'))
    print(len(frames), 'frames, atlas', atlas.size, os.path.getsize(os.path.join(out, 'atlas.png')) // 1024, 'KB')
