"""Plays the game by touch on a simulated phone. Run: python tools/browser/phone.py [width height scale]

Pictures go to tools/v/, which Git ignores. A simulated phone has the screen and the touches of a real one, not its speed.
"""
import sys
import time

from play import ROOT, booted, browser_page, local_server, wait_for

W, H, SCALE = (int(sys.argv[1]), int(sys.argv[2]), float(sys.argv[3])) if len(sys.argv) > 3 else (844, 390, 3)
OUT = ROOT / 'tools' / 'v'
OUT.mkdir(exist_ok=True)
failed = []


def check(name, ok, detail=''):
    print('ok  ' if ok else 'FAIL', name, detail)
    if not ok:
        failed.append(name)


with local_server(5190 + W % 100) as url, browser_page(W, H, device_scale_factor=SCALE, is_mobile=True, has_touch=True) as (page, errors):
    cdp = page.context.new_cdp_session(page)
    js = page.evaluate

    def touch(kind, *points):
        """Sends the fingers now on the screen: (id, x, y)."""
        cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'id': i, 'x': x, 'y': y} for i, x, y in points]})

    def tap(x, y):
        touch('touchStart', (0, x, y))
        time.sleep(0.05)
        touch('touchEnd')
        time.sleep(0.3)

    def shot(name):
        page.screenshot(path=OUT / f'phone{W}-{name}.png')

    def button(action):
        return js('a => { const i = ember.input, b = i.touch.pad?.buttons.find((q) => q.a === a); return b && [b.x * i.k, b.y * i.k]; }', action)

    def row(label):
        return js('t => { const u = ember.ui, m = u.modal, r = m?.rows?.[m.items.findIndex((q) => q.label.startsWith(t))]; return r && r.w ? [(r.x + r.w / 3) * u.k, (r.y + r.h / 2) * u.k] : null; }', label)

    def hero():
        return js('[ember.scene.player.x, ember.scene.player.y]')

    def modal():
        return js('ember.ui.modal && (ember.ui.modal.title || ember.ui.modal.type)')

    page.goto(url + '?debug')
    booted(page)
    time.sleep(0.8)
    shot('title')
    tap(*row('Settings'))
    check('a tap opens Settings', modal() == 'Settings')
    shot('settings')
    bar = js('(() => { const u = ember.ui, r = u.modal.rows.find((q) => q.bar); return [r.bar.x * u.k, r.bar.w * u.k, (r.y + r.h / 2) * u.k]; })()')
    tap(bar[0] + bar[1] * 0.25, bar[2])
    low = js('ember.scene.settings.music')
    touch('touchStart', (0, bar[0] + bar[1] * 0.25, bar[2]))
    for i in range(1, 8):
        touch('touchMove', (0, bar[0] + bar[1] * (0.25 + 0.09 * i), bar[2]))
        time.sleep(0.03)
    touch('touchEnd')
    time.sleep(0.1)
    high = js('ember.scene.settings.music')
    check('the volume bar follows a finger', low <= 0.4 and high >= 0.8, f'{low} -> {high}')
    cross = js('[ember.ui.modal.cross.x * ember.ui.k, ember.ui.modal.cross.y * ember.ui.k]')
    tap(*cross)
    check('the cross goes back', modal() == 'An ember still burns', str(modal()))
    tap(*row('New Game'))
    wait_for(page, "ember.ui.modal?.type === 'dialog'")
    check('sound started', js("ember.scene.sound.ctx?.state") == 'running')
    time.sleep(0.5)
    shot('dialog')
    for _ in range(20):
        if not js("ember.ui.modal"):
            break
        tap(W / 2, H / 2)
    check('taps finish the conversation', not js('ember.ui.modal'))
    time.sleep(0.4)
    shot('play')

    x, y = hero()
    touch('touchStart', (0, 90, H - 90))
    for i in range(1, 6):
        touch('touchMove', (0, 90 + i * 10, H - 90))
        time.sleep(0.02)
    time.sleep(0.5)
    ax, ay = button('attack')
    touch('touchStart', (0, 140, H - 90), (1, ax, ay))
    time.sleep(0.12)
    both = js("[ember.scene.player.mode, ember.input.stick.x]")
    shot('fight')
    touch('touchEnd', (0, 140, H - 90))
    time.sleep(0.4)
    x2, _ = hero()
    check('the stick moves the hero', x2 - x > 30, f'{x2 - x:.0f} px')
    check('two thumbs work together', both[0] == 'attack' and both[1] > 0.9, str(both))
    touch('touchEnd')
    time.sleep(0.4)
    x3 = hero()
    time.sleep(0.3)
    check('letting go stops the hero', max(abs(a - b) for a, b in zip(hero(), x3)) < 0.5)
    tap_at = button('roll')
    touch('touchStart', (0, *tap_at))
    time.sleep(0.1)
    check('the roll button rolls', js('ember.scene.player.mode') == 'roll')
    touch('touchEnd')
    time.sleep(0.6)
    js('ember.scene.state.hp = 4')
    tap(*button('potion'))
    check('the bottle heals', js('ember.scene.state.potions') == 1, str(js('ember.scene.state.potions')))
    time.sleep(1)
    tap(W - 40, 40)
    check('the small map opens the map', modal() == 'map', str(modal()))
    time.sleep(0.2)
    shot('map')
    tap(W / 2, H / 2)
    check('a tap closes the map', not modal())
    tap(*button('pause'))
    check('the pause button pauses', str(modal()).startswith('Day'), str(modal()))
    shot('pause')
    tap(*row('Controls'))
    shot('controls')
    top = js('ember.ui.modal.scroll')
    touch('touchStart', (0, W / 2, H * 0.7))
    for i in range(1, 9):
        touch('touchMove', (0, W / 2, H * 0.7 - i * 14))
        time.sleep(0.03)
    touch('touchEnd')
    time.sleep(0.2)
    check('a long list scrolls under a finger, without choosing', modal() == 'Controls' and (js('ember.ui.modal.scroll') > top or js('ember.ui.modal.show >= ember.ui.modal.items.length')), str(js('[ember.ui.modal.scroll, ember.ui.modal.show]')))
    js('ember.ui.close()')

    # Talk to the elder, then look at the shop: the first tap reads, the second buys.
    js("(() => { const G = ember.scene, n = G.world.npcs[0]; G.calm = false; G.player.teleport(n.x * 16 + 8, n.y * 16 + 26); G.snap(); })()")
    wait_for(page, 'ember.scene.prompt', 5)
    time.sleep(0.3)
    shot('talk')
    tap(*button('interact'))
    check('the speech button talks', modal() == 'dialog', str(modal()))
    for _ in range(25):
        if not js('ember.ui.modal'):
            break
        tap(W / 2, H / 2)
    js("(() => { const G = ember.scene, n = G.world.npcs.find((q) => q.id === 'merchant' || q.id === 'tobias' || q.id === 'trader'); G.state.coins = 500; if (n) { G.player.teleport(n.x * 16 + 8, n.y * 16 + 26); G.snap(); } })()")
    time.sleep(0.6)
    if button('interact'):
        tap(*button('interact'))
        for _ in range(25):
            if js("ember.ui.modal?.type !== 'dialog'"):
                break
            tap(W / 2, H / 2)
    if 'Goods' in str(modal()):
        second = js("(() => { const m = ember.ui.modal; const i = m.items.findIndex((q, j) => j > 0 && !q.off && !q.dim); return m.items[i].label; })()")
        tap(*row(second))
        first = js('ember.scene.state.coins')
        shot('shop')
        tap(*row(second))
        check('the shop buys on the second tap', first == 500 and js('ember.scene.state.coins') < 500, f"{first} -> {js('ember.scene.state.coins')}")
    else:
        check('the shop opened', False, str(modal()) + str(js('ember.scene.world.npcs.map((q) => q.id)')))
    js('ember.ui.close()')

    js("(() => { const G = ember.scene; G.state.embers = ['desert']; G.calm = false; })()")
    time.sleep(0.3)
    tap(*button('bolt'))
    check('the flame button throws fire', js('ember.scene.player.bolt > 0'))

    frames = js("""() => new Promise((done) => { const d = []; let was = performance.now(), n = 0; const f = (t) => { d.push(t - was); was = t; ++n < 240 ? requestAnimationFrame(f) : done(d.slice(5).sort((a, b) => a - b)); }; requestAnimationFrame(f); })""")
    print(f'frame: median {frames[len(frames) // 2]:.1f} ms, 99% under {frames[int(len(frames) * 0.99)]:.1f} ms (this computer, not a phone)')

    page.set_viewport_size({'width': H, 'height': W})
    time.sleep(0.6)
    t0 = js('ember.scene.state.playtime')
    time.sleep(0.5)
    asks, waits = js("getComputedStyle(document.getElementById('turn')).display") == 'flex', js('ember.scene.state.playtime') == t0
    if H <= 600:
        check('held upright: asks to turn, and time stops', asks and waits)
    else:
        check('a tablet can be played upright', not asks and not waits)
    shot('upright')
    page.set_viewport_size({'width': W, 'height': H})
    time.sleep(0.6)
    check('turned back: the game goes on', js('ember.scene.state.playtime') > t0)
    check('no errors', not errors, str(errors))

print('FAILED: ' + ', '.join(failed) if failed else 'All phone checks passed.')
sys.exit(bool(failed))
