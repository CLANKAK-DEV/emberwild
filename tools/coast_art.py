"""Drawings the art pack does not have, in the pack's palette: the letters used by art(), and the pieces of the Sunken Coast."""
from PIL import Image, ImageDraw

PAL = {'k': '141b1b', 'G': '74a334', 'g': 'adbc3a', 'd': '56864c', 'r': 'e2384d', 'o': 'ff9554', 'O': 'e46d3a', 'y': 'ffe18d', 'w': 'f2eaf1',
       's': 'd2c9c9', 'b': '965340', 'B': '7d3e24', 't': 'ffcb8d', 'T': 'bd7959', 'c': '71ddee', 'C': '79b8ce', 'p': 'a26a83', 'P': 'bc84b5',
       'm': '584b46', 'M': '8e7c73', 'h': 'ef914f', 'n': 'b8dce5', 'e': '4e484a'}


def rgb(ch):
    return tuple(bytes.fromhex(PAL[ch])) + (255,)


def art(rows):
    w = max(len(r) for r in rows)
    im = Image.new('RGBA', (w, len(rows)), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in PAL:
                im.putpixel((x, y), rgb(ch))
    return im


def outlined(im):
    """Adds the pack's dark one-pixel rim."""
    out, px = im.copy(), im.load()
    for y in range(im.height):
        for x in range(im.width):
            if not px[x, y][3] and any(0 <= x + a < im.width and 0 <= y + b < im.height and px[x + a, y + b][3] for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                out.putpixel((x, y), rgb('k'))
    return out


def ship():
    """A hull on its side, bow to the right, half taken by the sand, with a broken mast and what is left of a sail."""
    im = Image.new('RGBA', (80, 62), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.polygon([(27, 36), (31, 36), (38, 5), (35, 4)], fill=rgb('b'))  # mast
    d.line([(34, 8), (28, 35)], fill=rgb('T'))
    d.line([(23, 12), (51, 18)], fill=rgb('B'), width=2)  # yard
    d.polygon([(25, 14), (49, 19), (47, 27), (43, 24), (41, 31), (36, 27), (32, 32), (29, 25), (25, 27)], fill=rgb('w'))
    for a, b in (((30, 16), (30, 24)), ((38, 18), (37, 26)), ((45, 19), (44, 23))):
        d.line([a, b], fill=rgb('s'))
    d.line([(34, 8), (28, 35)], fill=rgb('T'))
    hull = [(3, 30), (9, 33), (22, 37), (44, 37), (62, 32), (77, 22), (74, 34), (68, 46), (60, 55), (12, 55), (6, 46)]
    d.polygon(hull, fill=rgb('b'))
    mask = Image.new('1', im.size)
    ImageDraw.Draw(mask).polygon(hull, fill=1)
    q = mask.load()
    px = im.load()
    for y in range(28, 56):
        for x in range(80):
            if not q[x, y]:
                continue
            bow = max(0, x - 44) ** 2 / 90 + max(0, 22 - x) ** 2 / 70
            k = y + bow  # the planks follow the curve of the deck
            band = int(k - 37) // 5
            line = int(k - 37) % 5 == 4
            px[x, y] = rgb('T' if k < 39.5 else 'B' if line or (x * 7 + band * 31) % 37 == 0 else 'h' if int(k - 37) % 5 == 0 and (x + band * 9) % 23 < 7 else 'b')
    for x, y, r in ((24, 46, 6), (49, 48, 4)):  # holes, with ribs across the large one
        d.ellipse((x - r, y - r + 1, x + r, y + r - 1), fill=rgb('k'))
        d.line([(x - 2, y - r + 2), (x - 2, y + r - 2)], fill=rgb('B'))
        if r > 4:
            d.line([(x + 3, y - r + 3), (x + 3, y + r - 3)], fill=rgb('B'))
    im = outlined(im)
    d = ImageDraw.Draw(im)
    for x in range(4, 74):  # sand drifted against the hull
        h = [1, 2, 3, 4, 5, 5, 4, 4, 3, 3, 4, 5, 6, 6, 5, 4, 3, 2, 2, 3][(x // 2) % 20] + (3 if x < 18 else 0)
        if 5 < x < 70:
            d.line([(x, 57 - h), (x, 57)], fill=rgb('t'))
            im.putpixel((x, 57 - h), rgb('h') if x % 5 == 0 else rgb('y'))
    return im


CORAL = ['....r.......', '.r..r...r...', '.r.rr...r.r.', '.rr.r.r.rrr.', '..r.rrr.r...', '..rrrr.rr...', '...rOr.r....', '....rOrr....', '....rrO.....', '...OrrOO....']


def coast(add):
    add('coast/ship', ship())
    add('coast/anchor', art(['.....kkk......', '....kMMMk.....', '....kMkMk.....', '....kMMMk.....', '..kkkkMkkkkk..', '..kMMMMMMMMk..', '..kkkkMekkkk..', '.....kMek.....', '.....kMek.....',
                             '.kk..kMek..kk.', 'kMMk.kMek.kMMk', 'kMekkkMekkkMek', '.kMMMMMeeeMek.', '..kkMMMeeekk..', '....kkkkkk....']))
    mast = Image.new('RGBA', (20, 42), (0, 0, 0, 0))
    d = ImageDraw.Draw(mast)
    d.rectangle((8, 3, 11, 40), fill=rgb('b'))
    d.line([(8, 3), (8, 40)], fill=rgb('T'))
    d.rectangle((2, 9, 17, 10), fill=rgb('B'))
    d.polygon([(3, 11), (16, 11), (16, 20), (13, 17), (11, 23), (8, 18), (5, 22), (3, 16)], fill=rgb('r'))
    d.line([(6, 12), (6, 18)], fill=rgb('O'))
    add('coast/mast', outlined(mast))
    jam = ['......kk........', '..kk.kTTk..kkk..', '.kTTkkbTbkkTTbk.', '.kbTTkbbbkTTbBk.', '..kbbTTbbTTbBk..', '...kkbbTTTbkk...', '.kkkTTTTTTTTkkk.', 'kTTTTTbbbbbTTTTk', 'kbbbbbBBBBBbbbbk', '.kkkkTTbkbTTkkk.',
           '..kTTbbkkkbbTTk.', '.kTbbBkTTTkBbbTk', 'kTbBkkTTbbTkkBbk', 'kbBkTTTbBbbTTkBk', '.kkTTbbBkBbbTTk.', '..kbbBkkkkkBbbk.', '...kkk.....kkk..']
    add('coast/jam/0', art(jam))
    add('coast/jam/1', art(jam).transpose(Image.FLIP_LEFT_RIGHT))
    swap = lambda rows, a, b: [''.join({a[0]: b[0], a[1]: b[1]}.get(c, c) for c in r) for r in rows]
    fan = ['...PPP.PP...', '.PPpPPPpPP..', 'PPpPPpPPPpP.', 'PpPPpPPpPPP.', '.PPPpPpPPp..', '..PPpPpPP...', '....PpP.....', '.....p......']
    for i, rows in enumerate([CORAL, swap(CORAL, 'rO', 'oO'), fan, ['...oo.....', '.oooyoo...', 'ooyooooyo.', 'oOoooOooo.', '.OoOooOO..', '..OOOO....']]):
        add(f'deco/coral/{i}', outlined(pad(art(rows))))
    add('deco/weed/0', art(['..d....d..d.', '.d..d..d.d..', '.d.d..dd.d..', '..dd.d.d..d.', '.d.ddd..dd..', '..ddGdGdd...', '...GdddG....']))
    add('deco/weed/1', art(['....d......', '.d.d..d....', '..dd.d..d..', '.d.dd.dd...', '..dGdGd....']))
    for i, rows in enumerate([['..g....g....', '.g..g..g..g.', '.G.g..gG.g..', '..GG.g.G.G..', '.g.GGGGGG.g.', '..GGdGdGGG..', '...dGddGd...'], ['....g...', '.g.g..g.', '.G.Gg.G.', '..GGGG..', '..dGdGd.'],
                              ['.t..t..t....', '.h.t..th..t.', '..hh.t.h.h..', '.t.hhhhhh.t.', '..hTThThh...', '...ThTTh....']]):
        add(f'deco/dune/{i}', art(rows))
    for name, rows in dict(star=['.....rr.....', '.....rr.....', '....rOOr....', 'rrrrOyOrrrrr', '.rrOOyOOrrr.', '..rrOyOrr...', '..rrOOOrr...', '..rrr.rrr...', '.rrr...rrr..', '.r.......r..'],
                           star2=['....o....', '...ooo...', 'oooyyyooo', '.ooyyyoo.', '..ooyoo..', '..oo.oo..', '.oo...oo.'], conch=['...ww.....', '..wttw....', '.wtThtw...', 'wtThtThw..', 'wThtThttww', '.wwThtThtw', '...wwwww..'],
                           weed=['..d..d......', '.dd.dd..dd..', '..ddd.ddd...', '.dddGddd....', '..dd.dd.dd..', '.d...d...d..'], driftwood=['.............b..', '..TTTTT.....bb..', 'TTTbbbTTTTTTb...', '.bbBBBbbbbbbBB..', '.....B...BB..BB.'],
                           foam=['..w......ww.....', '.www...wwwwww...', 'ww.wwwww....www.', '.....ww.......ww']).items():
        add(f'tex/d/{name}', art(rows))
    # One piece of a wave: foam on top, water below. Pieces join side by side, so a row of them is one long crest.
    lip = [(3, 2, 2, 1, 1, 0, 0, 1, 1, 2, 3, 3, 4, 4, 4, 3), (4, 3, 3, 2, 1, 1, 1, 0, 0, 1, 1, 2, 3, 4, 4, 4), (4, 4, 3, 3, 2, 2, 1, 1, 1, 0, 1, 1, 2, 2, 3, 4)]
    for i, tops in enumerate(lip):
        rows = []
        for y in range(15):
            row = ''
            for x, top in enumerate(tops):
                d = y - top
                row += '.' if d < 0 else 'w' if d < 3 or (d == 3 and (x + i) % 5 < 2) else 'n' if d < 5 else 'c' if d < 8 or (x * 3 + y + i * 2) % 11 == 0 else 'C'
            rows.append(row)
        rows[-1] = ''.join('w' if (x + i) % 7 < 4 else 'n' for x in range(16))
        add(f'coast/wave/{i}', art(rows))
    add('coast/bottle', outlined(pad(art(['......bb', '.....bbb', '...ddbb.', '.dgggd..', 'dgwwgd..', 'dgwwwd..', 'dggwgd..', '.dddd...']))))
    crab = ['rr........rr', 'r.r.k..k.r.r', '.rr.r..r.rr.', '..rrrrrrrr..', '.rrOrrrrOrr.', '.rrrrOOrrrr.', '..rrrrrrrr..', '.r.r.rr.r.r.']
    add('animal/crab/0', outlined(pad(art(crab))))
    add('animal/crab/1', outlined(pad(art(crab[:-1] + ['r..r.rr.r..r']))))


def pad(im):
    out = Image.new('RGBA', (im.width + 2, im.height + 2), (0, 0, 0, 0))
    out.paste(im, (1, 1))
    return out
