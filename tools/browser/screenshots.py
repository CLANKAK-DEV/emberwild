"""Takes the README's pictures. Run: python tools/browser/screenshots.py"""
import time

from play import ROOT, booted, browser_page, local_server, wait_for

OUT = ROOT / 'docs' / 'images'
IDLE = 'ember.scene.started && !ember.scene.trans'
# name, tile x, tile y, time of day (0 to 1)
PLACES = [
    ('village', 128, 133, 0.45),
    ('forest', 62, 120, 0.45),
    ('snow', 119, 62, 0.45),
    ('desert', 190, 137, 0.45),
    ('swamp', 128, 190, 0.45),
    ('night', 128, 133, 0.95),
]
# Moves the hero to the nearest walkable tile. `calm` makes the hero untouchable.
GO = """([x, y, clock]) => {
  const G = ember.scene, W = 256; let best = null, near = 1e9;
  for (let i = 0; i < W * W; i++) { const d = Math.hypot(i % W - x, (i / W | 0) - y); if (G.world.reach[i] && d < near) { near = d; best = i; } }
  G.calm = true; G.state.clock = clock; G.player.teleport((best % W) * 16 + 8, (best / W | 0) * 16 + 8); G.snap();
}"""

OUT.mkdir(parents=True, exist_ok=True)
with local_server() as url, browser_page(1280, 720) as (page, errors):
    page.goto(url + '?debug')
    booted(page)
    time.sleep(1)
    page.screenshot(path=OUT / 'title.png')
    page.evaluate('ember.scene.begin(ember.scene.state, false)')
    wait_for(page, IDLE)
    for name, x, y, clock in PLACES:
        page.evaluate(GO, [x, y, clock])
        time.sleep(5)  # the ground is painted and the region's name fades out
        page.screenshot(path=OUT / f'{name}.png')
    page.evaluate(GO, [212, 142, 0.45])  # inside the desert shrine: its guardian wakes
    time.sleep(5.5)
    page.screenshot(path=OUT / 'boss.png')
    print('errors:', errors or 'none')
