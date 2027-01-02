"""Cooks fish in a real browser: with real keys, in real fights, and on a small simulated phone in French. Pictures go to tools/v/.

python tools/browser/cooking.py [pc|fight|phone]

The parts do not depend on each other, so they can run at the same time.
"""
import sys
import time

from play import ROOT, booted, browser_page, local_server, wait_for

OUT = ROOT / 'tools' / 'v'
OUT.mkdir(parents=True, exist_ok=True)
SAVED = "JSON.parse(localStorage.getItem('emberwild.save'))"
TOASTS = 'ember.ui.toasts.map(t=>t.text)'
LABEL = 'ember.ui.modal.items[ember.ui.modal.sel].label'
FITS = '(()=>{const u=ember.ui,b=u.box;return b.y>=0&&b.y+b.h<=u.h&&b.x>=0&&b.x+b.w<=u.w&&u.modal.items.every(q=>u.width(q.label)+u.width(String(q.right??""))+52<=b.w)})()'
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


def fire(page):
    """Puts the hero beside the village fire."""
    page.evaluate("(()=>{const G=ember.scene,f=G.world.fires[0];G.enemies.forEach(e=>e.remove());G.enemies=[];G.player.teleport(f.x*16+8,f.y*16+30);G.snap()})()")
    wait_for(page, "ember.scene.prompt?.text==='Rest'||ember.scene.prompt?.text==='Se reposer'||ember.scene.prompt?.text==='Repos'", 8)


def computer(url):
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js, press = page.evaluate, page.keyboard.press
        start(page, url, coins=10, basket=47)
        check('a 1.9 basket is paid out in coins', js('ember.scene.state.coins') == 57 and js('ember.scene.state.basket') == {})
        fire(page)
        press('e')
        wait_for(page, 'ember.ui.modal?.items', 5)
        row = js("ember.ui.modal.items.findIndex(q=>q.label==='Cook a fish')")
        for _ in range(row):
            press('ArrowDown')
            time.sleep(0.1)
        press('Enter')
        time.sleep(0.2)
        check('with no fish the fire says so', js(LABEL) == 'Cook a fish' and any('basket is empty' in t for t in js(TOASTS)), js(TOASTS))
        press('Escape')
        time.sleep(0.2)
        js("ember.scene.state.basket={minnow:2,trout:1,koi:1}")
        press('e')
        time.sleep(0.3)
        page.screenshot(path=OUT / 'cook-fire.png')
        for _ in range(row):
            press('ArrowDown')
            time.sleep(0.1)
        press('Enter')
        time.sleep(0.2)
        check('the menu lists what is in the basket', js('ember.ui.modal.items.map(q=>q.label)') == ['Hearth Minnow', 'Ice Trout', 'Ember Koi', 'Back'], js('ember.ui.modal.items.map(q=>q.label)'))
        press('Escape')
        time.sleep(0.2)
        check('going back keeps the cursor on cooking', js(LABEL) == 'Cook a fish', js(LABEL))
        press('Enter')
        for _ in range(2):
            time.sleep(0.2)
            press('ArrowDown')
        time.sleep(0.2)
        page.screenshot(path=OUT / 'cook-menu.png')
        press('Enter')
        time.sleep(0.4)
        page.screenshot(path=OUT / 'cook-done.png')
        meal = js(SAVED + '.meal')
        check('a cooked koi is at work, and saved', meal and meal['id'] == 'koi' and js(SAVED + '.basket') == {'minnow': 2, 'trout': 1}, meal)
        check('it is announced', any('Warm meal: Ember Koi' in t for t in js(TOASTS)), js(TOASTS))
        wait_for(page, "ember.scene.player.mode==='walk'", 5)
        time.sleep(1)
        page.screenshot(path=OUT / 'cook-hud.png')
        left = js('ember.scene.state.meal.t')
        check('its clock runs', 290 < left < 300, left)
        press('Escape')
        time.sleep(0.2)
        held = js('ember.scene.state.meal.t')
        time.sleep(0.6)
        check('and waits while the game is paused', js('ember.scene.state.meal.t') == held)
        js('ember.scene.fishBook(()=>ember.ui.close())')
        time.sleep(0.2)
        check('the book does not tell about fish never caught', 'Cooked' not in js('ember.ui.modal.items[0].note'))
        js("ember.ui.close();ember.scene.state.fish={koi:1,eel:2};ember.scene.fishBook(()=>ember.ui.close());ember.ui.modal.sel=11")
        time.sleep(0.3)
        page.screenshot(path=OUT / 'cook-book.png')
        check('but it does once one is caught', 'Cooked: you hit 22% harder' in js('ember.ui.modal.items[11].note'), js('ember.ui.modal.items[11].note'))
        js('ember.ui.close()')
        js('ember.scene.save()')
        page.reload()
        booted(page)
        js('ember.scene.begin(ember.scene.saved)')
        wait_for(page, 'ember.scene.started && !ember.scene.trans')
        check('a reload keeps the meal and its time', js('ember.scene.state.meal?.id') == 'koi' and js('ember.scene.state.meal.t') <= left)
        js('ember.scene.state.meal.t=10')
        time.sleep(0.3)
        page.screenshot(path=OUT / 'cook-end.png')
        js('ember.scene.state.meal.t=0.2')
        time.sleep(0.6)
        check('it wears off, with a word', js('ember.scene.state.meal') is None and any('worn off' in t for t in js(TOASTS)), js(TOASTS))
        js("ember.scene.state.coins=0;import('/src/content.js').then(m=>m.TALK.merchant(ember.scene))")
        wait_for(page, 'ember.ui.modal?.items', 5)
        for _ in range(4):
            press('ArrowDown')
            time.sleep(0.1)
        press('Enter')
        time.sleep(0.2)
        press('ArrowDown')
        time.sleep(0.2)
        page.screenshot(path=OUT / 'cook-stall.png')
        press('Enter')
        time.sleep(0.3)
        check('one kind is sold, the other stays', js('ember.scene.state.coins') == 8 and js('ember.scene.state.basket') == {'trout': 1} and js('ember.ui.modal.items.length') == 3, js('ember.scene.state.basket'))
        check('the cursor does not jump to Sell them all', js(LABEL) == 'Ice Trout x1', js(LABEL))
        press('Enter')
        time.sleep(0.3)
        check('selling the last one returns to the shop', js('ember.scene.state.coins') == 14 and js(LABEL) == 'Sell my fish', js(LABEL))
        check('computer: no errors', not errors, errors)


def fight(url):
    """A guardian fight on a meal: harder blows, and the one that gets you up."""
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        start(page, url, level=8)
        # A foe that stands still, struck many times with and without the meal.
        hits = """meal=>{const G=ember.scene,P=G.player;G.state.meal=meal&&{id:meal,t:200};let sum=0;const e={x:P.x+12,y:P.y,r:6,hurt(n){sum+=n;return false}};for(let i=0;i<4000;i++)P.strike(e,1,0,0);return sum/4000}"""
        plain, koi, sun = js(hits, None), js(hits, 'koi'), js(hits, 'sunfish')
        check('a koi makes the sword hit about 22% harder', 1.12 < koi / plain < 1.32, koi / plain)
        check('a sunfish makes lucky hits common', 1.05 < sun / plain < 1.2, sun / plain)
        js("(()=>{const G=ember.scene,q=G.world.shrines[0];G.state.meal=null;G.player.teleport(q.x*16+8,q.y*16+90);G.snap()})()")
        wait_for(page, 'ember.scene.boss?.awake', 15)
        js("(()=>{const G=ember.scene;G.state.meal={id:'starpike',t:200};G.state.hp=1;G.player.inv=0;G.player.hurt(4,G.player.x+9,G.player.y)})()")
        time.sleep(0.3)
        page.screenshot(path=OUT / 'cook-rise.png')
        check('the Star Pike gets the hero up in a guardian fight', js('!ember.scene.player.dead') and js('ember.scene.state.hp') == 20 and js('ember.scene.state.meal') is None, js('ember.scene.state.hp'))
        check('the guardian fight goes on', js('!!ember.scene.boss?.awake'))
        js("(()=>{const G=ember.scene;G.state.meal={id:'koi',t:200};G.state.hp=1;G.player.inv=0;G.player.hurt(9,G.player.x+9,G.player.y)})()")
        for _ in range(60):  # the game waits for a key after a fall
            if js('!ember.scene.player.dead && !ember.scene.trans'):
                break
            page.keyboard.press('Enter')
            time.sleep(0.3)
        check('a fall without it works as before, and keeps the meal', js('ember.scene.state.deaths') == 1 and js("ember.scene.state.meal?.id") == 'koi', js('ember.scene.state.deaths'))
        check('fight: no errors', not errors, errors)


def phone(url):
    with browser_page(667, 375, locale='fr-FR', device_scale_factor=2, is_mobile=True, has_touch=True) as (page, errors):
        js = page.evaluate
        start(page, url, basket={'trout': 1, 'whisker': 2, 'silverfin': 1}, fish={'whisker': 2, 'trout': 1}, embers=['forest', 'snow', 'desert', 'swamp'], coins=99999, ore=99, petals=9)
        js("(()=>{const G=ember.scene,f=G.world.fires[0];G.player.teleport(f.x*16+8,f.y*16+30);G.snap()})()")
        page.touchscreen.tap(300, 120)
        wait_for(page, '!!ember.scene.prompt', 8)

        def tap(action):
            page.touchscreen.tap(*js('a => { const i = ember.input, b = i.touch.pad.buttons.find((q) => q.a === a); return [b.x * i.k, b.y * i.k]; }', action))

        def row(i):
            page.touchscreen.tap(*js('i => { const u = ember.ui, r = u.modal.rows[i]; return [(r.x + r.w / 2) * u.k, (r.y + r.h / 2) * u.k]; }', i))
            time.sleep(0.25)
        tap('interact')
        wait_for(page, 'ember.ui.modal?.items', 5)
        time.sleep(0.3)
        page.screenshot(path=OUT / 'cook-phone-fire.png')
        check('phone: the fire menu fits', js(FITS), js('ember.ui.box'))
        row(js("ember.ui.modal.items.findIndex(q=>q.label==='Cuire un poisson')"))
        check('phone: one tap opens the list', js('ember.ui.modal.title') == 'Cuire un poisson', js('ember.ui.modal.title'))
        row(2)
        page.screenshot(path=OUT / 'cook-phone-menu.png')
        check('phone: the list fits, and the first tap only explains', js(FITS) and js('ember.scene.state.meal') is None, js('ember.ui.box'))
        row(2)
        time.sleep(0.3)
        check('phone: the second tap cooks', js('ember.scene.state.meal?.id') == 'whisker', js('ember.scene.state.meal'))
        time.sleep(0.6)
        page.screenshot(path=OUT / 'cook-phone-hud.png')
        js('ember.scene.fishBook(()=>ember.ui.close());ember.ui.modal.sel=8')
        time.sleep(0.3)
        page.screenshot(path=OUT / 'cook-phone-book.png')
        check('phone: the book fits', js(FITS), js('ember.ui.box'))
        js("ember.ui.close();import('/src/content.js').then(m=>{m.TALK.merchant(ember.scene);ember.ui.modal.items[4].pick();ember.ui.modal.sel=2})")
        time.sleep(0.4)
        page.screenshot(path=OUT / 'cook-phone-stall.png')
        check('phone: the fish stall fits', js(FITS), js('ember.ui.box'))
        missed = js("import('/src/lang.js').then(L=>[...L.missed])")
        check('phone: no text without a translation', missed == [], missed)
        check('phone: no errors', not errors, errors)


PARTS = dict(pc=computer, fight=fight, phone=phone)
only = sys.argv[1] if len(sys.argv) > 1 else ''
with local_server(5360 + (list(PARTS).index(only) if only else 0)) as url:
    for name, part in PARTS.items():
        if only in ('', name):
            part(url)
print('All cooking checks passed.' if not bad else f'{len(bad)} FAILED: {bad}')
raise SystemExit(bool(bad))
