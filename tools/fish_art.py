"""Our own drawings for fishing: the fourteen fish, the float, the ripple and the shadows in the water."""
from PIL import Image

from coast_art import art, outlined, pad

# a body, b back, l belly, f fin, m mark, e eye. All fish look to the left.
SHAPES = {
    'slim': ['......ff......', '...bbbbbb...f.', '..babbmbbb.ff.', '.aeaaaaaabbff.', '.aaaallllaabf.', '..allllll..ff.', '.....f......f.'],
    'round': ['.....fff......', '....bbbbb...f.', '..bbbmbbbb.ff.', '.babbbbmbbbff.', '.aeaabaaabbff.', 'aaaaaaamaaaff.', '.aaalllaaabff.', '..allllll..ff.', '...lllff....f.', '.....ff.......'],
    'long': ['..bbb...........', '.beabbb.....bbf.', '.aaaaabb..bbbbff', '..lllaabbbbaab.f', '....laaaabaal...', '......llaall....', '................'],
    'spiky': ['....f.f.f......', '...fbfbfb...ff.', '.bbbbbbbbbb.ff.', 'aaeabmbmbmbbf..', 'aaaaaaaaaaabf..', '.llllllllaa.ff.', '....f..f....ff.'],
    'flat': ['.....fff......', '...bbbbbbb..f.', '..bbmbbmbbb.ff', '.bebbbbbbbbbf.', '.aabbmbbmbbbf.', '.aaaaaaaaabbf.', '..alllllaaa.ff', '...lllllll..f.', '.....fff......'],
    'beard': ['....bbbbb.....', '..bbbbbmbbb.f.', '.bebbmbbbbbbff', '.aaabbbbmbbbff', 'f.alllllaaa.f.', '.f.lll.ff.....', 'f.............'],
}
# One line a fish: its shape, then the colours of body, back, belly, fin and mark.
FISH = {
    'minnow': ('slim', 'h', 'O', 't', 'r', 'y'), 'mooncarp': ('round', 'n', 'C', 'w', 'c', 'w'), 'mossback': ('round', 'G', 'd', 'g', 'd', 'g'), 'lantern': ('spiky', 'e', 'k', 'M', 'y', 'y'),
    'trout': ('slim', 'n', 'C', 'w', 'C', 'P'), 'silverfin': ('spiky', 's', 'M', 'w', 'n', 'w'), 'perch': ('round', 't', 'T', 'y', 'T', 'b'), 'sunfish': ('flat', 'y', 'o', 'w', 'r', 'O'),
    'whisker': ('beard', 'M', 'm', 's', 'T', 'e'), 'eel': ('long', 'n', 's', 'w', 'c', 'w'), 'cinder': ('spiky', 'm', 'e', 'M', 'r', 'o'), 'koi': ('round', 'w', 'r', 'w', 'o', 'o'),
    'herring': ('slim', 'c', 'C', 'w', 'e', 'n'), 'starpike': ('long', 'P', 'p', 'w', 'y', 'y'),
}


def fish(add):
    for name, (shape, a, b, l, f, m) in FISH.items():
        ink = {'a': a, 'b': b, 'l': l, 'f': f, 'm': m, 'e': 'k'}
        add(f'fish/{name}', outlined(pad(art([''.join(ink.get(ch, '.') for ch in row) for row in SHAPES[shape]]))))
    add('fish/shade', art(['..eeee...e', '.eeeeeee.e', 'eeeeeeeeee', '.eeeeeee.e', '..eeee...e']))
    add('fish/float', outlined(pad(art(['.w.', 'rrr', 'rrr', 'www']))))
    add('fish/bang', outlined(pad(art(['yy', 'yy', 'yy', 'yy', '..', 'yy']))))
    rings = [['..www..', '.w...w.', '..www..'], ['...wwwww...', '.ww.....ww.', 'w.........w', '.ww.....ww.', '...wwwww...'], ['....n.nnn.n....', '..nn.......nn..', 'n.............n', '...............', 'n.............n', '..nn.......nn..', '....n.nnn.n....']]
    for i, rows in enumerate(rings):
        add(f'fish/ring/{i}', art(rows))
