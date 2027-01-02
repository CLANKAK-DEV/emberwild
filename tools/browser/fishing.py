"""Goes fishing in a real browser: a computer in English, and a small simulated phone in French. Pictures go to tools/v/.

python tools/browser/fishing.py [pc|rest|phone]

The parts do not depend on each other, so they can run at the same time.
"""
import sys
import time

from play import ROOT, booted, browser_page, local_server, wait_for

OUT = ROOT / 'tools' / 'v'
OUT.mkdir(parents=True, exist_ok=True)
SAVED = "JSON.parse(localStorage.getItem('emberwild.save'))"
TOASTS = 'ember.ui.toasts.map(t=>t.text)'
bad = []


def check(name, ok, seen=''):
    print('ok  ' if ok else 'FAIL', name, '' if ok else seen, flush=True)
    if not ok:
        bad.append(name)


def start(page, url, **more):
    page.goto(url + '?debug')
    booted(page)
    page.evaluate("more=>localStorage.setItem('emberwild.save',JSON.stringify({...ember.scene.state,met:['elder','merchant'],...more}))", more)
    page.reload()
    booted(page)
    page.evaluate('ember.scene.begin(ember.scene.saved)')
    wait_for(page, 'ember.scene.started && !ember.scene.trans')
    page.evaluate('ember.scene.world.camps.forEach(c=>c.cool=1e9)')
    time.sleep(0.3)


def go(page, i):
    """Puts the hero at fishing spot i and waits until the ground there is painted."""
    page.evaluate("i=>{const G=ember.scene,q=G.world.spots[i];G.enemies.forEach(e=>e.remove());G.enemies=[];G.player.teleport(q.x*16+8,q.y*16+8);G.snap()}", i)
    time.sleep(0.4)
    wait_for(page, '[...ember.scene.chunks.values()].every(q=>!q.on||q.img)')
    wait_for(page, "ember.scene.player.mode==='walk'", 5)
    time.sleep(0.2)


def cast(page, press):
    press()
    wait_for(page, 'ember.scene.angler.on', 5)


def catch(page, press):
    cast(page, press)
    wait_for(page, 'ember.scene.angler.biting', 8)
    press()
    time.sleep(0.15)


def computer(url):
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        key = lambda: page.keyboard.press('e')
        start(page, url, coins=0)
        go(page, 0)
        check('the prompt offers it at the water', js('ember.scene.prompt?.text') == 'Fish', js('ember.scene.prompt?.text'))
        page.screenshot(path=OUT / 'fish-spot.png')
        cast(page, key)
        time.sleep(0.9)
        page.screenshot(path=OUT / 'fish-wait.png')
        check('the tip explains it', 'float sinks' in js("ember.scene.hint?.text||''"))
        wait_for(page, 'ember.scene.angler.biting', 8)
        check('a bite shows Pull!', js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(ember.scene.prompt?.text))))') == 'Pull!')
        page.screenshot(path=OUT / 'fish-bite.png')
        key()
        time.sleep(0.35)
        page.screenshot(path=OUT / 'fish-caught.png')
        check('a pull in time lands a fish, and it is saved', js(f'Object.values({SAVED}.fish)') == [1] and sum(js(SAVED + '.basket').values()) == 1, js(SAVED + '.basket'))
        check('the first of its kind is announced', any('New fish' in t for t in js(TOASTS)), js(TOASTS))
        wait_for(page, "ember.scene.player.mode==='walk'", 5)
        cast(page, key)
        time.sleep(0.6)
        key()
        time.sleep(0.15)
        check('pulling too soon loses it', js('!ember.scene.angler.on') and 'Too soon' in js("ember.scene.hint?.text||''") and js('ember.scene.player.mode') == 'walk', js('ember.scene.hint?.text'))
        cast(page, key)
        wait_for(page, '!ember.scene.angler.on', 9)
        check('doing nothing lets it go', 'got away' in js("ember.scene.hint?.text||''"))
        cast(page, key)
        time.sleep(0.5)
        x = js('ember.scene.player.x+ember.scene.player.y')
        page.keyboard.down('ArrowLeft')
        time.sleep(0.4)
        page.keyboard.up('ArrowLeft')
        check('walking away stops it', js('!ember.scene.angler.on') and js('ember.scene.player.x+ember.scene.player.y') != x)
        go(page, 0)
        cast(page, key)
        time.sleep(0.5)
        page.keyboard.press('Shift')
        time.sleep(0.1)
        check('a roll stops it', js('!ember.scene.angler.on') and js('ember.scene.player.mode') == 'roll', js('ember.scene.player.mode'))
        time.sleep(0.6)
        go(page, 0)
        cast(page, key)
        time.sleep(0.5)
        js('ember.scene.player.inv=0;ember.scene.player.hurt(1,ember.scene.player.x+9,ember.scene.player.y)')
        time.sleep(0.3)
        check('a hit stops it', js('!ember.scene.angler.on'))
        time.sleep(0.8)
        # Pausing in the middle keeps the cast.
        go(page, 0)
        cast(page, key)
        page.keyboard.press('Escape')
        time.sleep(0.3)
        held = js('ember.scene.angler.t')
        time.sleep(0.5)
        check('the float waits while the game is paused', js('ember.scene.angler.t') == held and js('ember.scene.angler.on'))
        page.screenshot(path=OUT / 'fish-pause.png')
        page.keyboard.press('Escape')
        wait_for(page, 'ember.scene.angler.biting', 8)
        key()
        time.sleep(1.8)
        catch(page, lambda: page.keyboard.press('e') if js('!ember.scene.angler.on') else page.keyboard.press('Space'))
        check('the sword key pulls too', js('Object.values(ember.scene.state.fish).reduce((a,b)=>a+b,0)') == 3, js('ember.scene.state.fish'))
        check('after three the spot rests', any('tomorrow' in t for t in js(TOASTS)), js(TOASTS))
        time.sleep(1.8)
        check('and offers nothing more today', js("ember.scene.prompt?.text!=='Fish'&&!ember.scene.shoals[0].s[1].visible"))
        js('ember.scene.state.day++')
        time.sleep(0.3)
        check('the next day it is back', js("ember.scene.prompt?.text==='Fish'&&ember.scene.shoals[0].s[1].visible"))
        # Sell them to Tobias with real keys.
        js("(()=>{const G=ember.scene,q=G.world.npcs.find(n=>n.id==='merchant');G.player.teleport(q.x*16+8,(q.y+1)*16+10);G.snap()})()")
        worth = js("import('/src/rules/fish.js').then(m=>m.worthOf(ember.scene.state))")
        wait_for(page, "ember.scene.prompt?.text==='Talk'", 5)
        key()
        wait_for(page, 'ember.ui.modal?.items', 5)
        for _ in range(4):
            page.keyboard.press('ArrowDown')
            time.sleep(0.12)
        page.screenshot(path=OUT / 'fish-shop.png')
        check('Tobias offers to buy them', js('ember.ui.modal.items[ember.ui.modal.sel].label') == 'Sell my fish', js('ember.ui.modal.items[ember.ui.modal.sel].label'))
        page.keyboard.press('Enter')
        time.sleep(0.2)
        check('each kind can be sold on its own', js('ember.ui.modal.items[0].label') == 'Sell them all' and js('ember.ui.modal.items.length') >= 3)
        page.keyboard.press('Enter')
        time.sleep(0.3)
        check('and pays what they are worth, once', js('ember.scene.state.coins') == worth and js(SAVED + '.basket') == {}, [js('ember.scene.state.coins'), worth])
        page.keyboard.press('Enter')
        time.sleep(0.2)
        check('an empty basket sells nothing', js('ember.scene.state.coins') == worth)
        page.keyboard.press('Escape')
        time.sleep(0.3)
        check('the achievement is earned', 'fish' in js('ember.scene.state.goals'))
        check('computer: no errors', not errors, errors)


def rest(url):
    """Every spot in every land, the book, the map, and leaving in the middle."""
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        key = lambda: page.keyboard.press('e')
        start(page, url, embers=['forest', 'snow', 'desert', 'swamp'], king=True, won=True, tide=True, level=12, clock=0.9)
        js('Math.random=()=>0.1')  # the shy fish, and a quick bite
        for i in range(21):
            go(page, i)
            if i % 3 == 0:
                page.screenshot(path=OUT / f'fish-land-{i // 3}.png')
            if js('ember.scene.prompt?.text') != 'Fish':
                check(f'spot {i} can be used', False, js('ember.scene.prompt?.text'))
                continue
            if i % 3 == 0:
                catch(page, key)
        check('a catch in all seven lands by night', len(js('ember.scene.state.fish')) == 7, js('ember.scene.state.fish'))
        check('the night ones bit', {'mooncarp', 'lantern', 'eel', 'koi', 'starpike'} <= set(js('ember.scene.state.fish')))
        wait_for(page, "ember.scene.player.mode==='walk'", 5)
        js('ember.scene.fishBook(()=>ember.ui.close())')
        time.sleep(0.3)
        page.screenshot(path=OUT / 'fish-book.png')
        check('the book lists fourteen after the ending', js('ember.ui.modal.title') == 'Fish book   7/14' and js('ember.ui.modal.items.length') == 15, js('ember.ui.modal.title'))
        js('ember.ui.close();ember.ui.map()')
        time.sleep(0.4)
        page.screenshot(path=OUT / 'fish-map.png')
        js('ember.ui.close()')
        go(page, 4)
        cast(page, key)
        js('ember.scene.travel(ember.scene.world.fires[0])')
        wait_for(page, '!ember.scene.trans', 15)
        check('travelling in the middle puts the rod away', js("!ember.scene.angler.on&&ember.scene.player.mode==='walk'"))
        before = js(SAVED + '.fish')
        js('ember.scene.save()')
        page.reload()
        booted(page)
        js('ember.scene.begin(ember.scene.saved)')
        wait_for(page, 'ember.scene.started && !ember.scene.trans')
        check('a reload keeps the book', js('ember.scene.state.fish') == before)
        js("(()=>{const G=ember.scene;G.state.won=false;G.view.x=G.shoals[18].x-G.view.w/2;G.view.y=G.shoals[18].y-G.view.h/2})()")
        go(page, 18)
        check('the coast shows no ripples before the ending', js('!ember.scene.shoals[18].s.some(q=>q.visible)'))
        js('ember.scene.state.won=true')
        time.sleep(0.3)
        check('and shows them after it', js('ember.scene.shoals[18].s[1].visible'))
        check('everywhere: no errors', not errors, errors)


def phone(url):
    with browser_page(667, 375, locale='fr-FR', device_scale_factor=2, is_mobile=True, has_touch=True) as (page, errors):
        js = page.evaluate
        start(page, url)
        go(page, 0)
        page.touchscreen.tap(300, 120)  # the buttons appear with the first touch
        time.sleep(0.3)

        def tap(action='interact'):
            page.touchscreen.tap(*js('a => { const i = ember.input, b = i.touch.pad.buttons.find((q) => q.a === a); return [b.x * i.k, b.y * i.k]; }', action))
        tap()
        wait_for(page, 'ember.scene.angler.on', 5)
        time.sleep(0.8)
        page.screenshot(path=OUT / 'fish-phone-wait.png')
        check('phone: the tip is in French', 'flotteur' in js("ember.scene.hint?.text||''"))
        wait_for(page, 'ember.scene.angler.biting', 8)
        tap()
        time.sleep(0.3)
        page.screenshot(path=OUT / 'fish-phone.png')
        check('phone: a fish is caught with real taps', js('Object.keys(ember.scene.state.fish).length') == 1, js('ember.scene.state.fish'))
        wait_for(page, "ember.scene.player.mode==='walk'", 5)
        tap()
        wait_for(page, 'ember.scene.angler.biting', 8)
        tap('attack')
        time.sleep(0.2)
        check('phone: the sword button pulls too', js('Object.values(ember.scene.state.fish).reduce((a,b)=>a+b,0)') == 2)
        js('ember.scene.pauseMenu()')
        time.sleep(0.4)
        page.screenshot(path=OUT / 'fish-phone-pause.png')
        check('phone: the pause menu fits', js("(()=>{const u=ember.ui,b=u.box;return b.y>=0&&b.y+b.h<=u.h&&b.x>=0&&b.x+b.w<=u.w})()"), js('[ember.ui.box,ember.ui.h]'))
        js('ember.scene.fishBook(()=>ember.ui.close())')
        time.sleep(0.4)
        page.screenshot(path=OUT / 'fish-phone-book.png')
        js('ember.ui.close()')
        js("import('/src/content.js').then(m=>m.TALK.merchant(ember.scene))")
        time.sleep(0.4)
        page.screenshot(path=OUT / 'fish-phone-shop.png')
        check('phone: no text without a translation', js("import('/src/lang.js').then(L=>[...L.missed])") == [], js("import('/src/lang.js').then(L=>[...L.missed])"))
        check('phone: no errors', not errors, errors)


PARTS = dict(pc=computer, rest=rest, phone=phone)
only = sys.argv[1] if len(sys.argv) > 1 else ''
with local_server(5350 + (list(PARTS).index(only) if only else 0)) as url:
    for name, part in PARTS.items():
        if only in ('', name):
            part(url)
print('All fishing checks passed.' if not bad else f'{len(bad)} FAILED: {bad}')
raise SystemExit(bool(bad))
