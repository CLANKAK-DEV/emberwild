"""Plays on Easy in a real browser: a computer in English, and a small simulated phone in French. Pictures go to tools/v/.

python tools/browser/easy.py [pc|phone]
"""
import sys
import time

from play import ROOT, booted, browser_page, local_server, wait_for

OUT = ROOT / 'tools' / 'v'
OUT.mkdir(parents=True, exist_ok=True)
SAVED = "JSON.parse(localStorage.getItem('emberwild.save'))"
CHOICE = "JSON.parse(localStorage.getItem('emberwild.settings')||'{}').easy"
bad = []


def check(name, ok, seen=''):
    print('ok  ' if ok else 'FAIL', name, '' if ok else seen, flush=True)
    if not ok:
        bad.append(name)


def start(page, url, **more):
    page.goto(url + '?debug')
    booted(page)
    page.evaluate("more=>localStorage.setItem('emberwild.save',JSON.stringify({...ember.scene.state,met:['elder'],...more}))", more)
    page.reload()
    booted(page)
    page.evaluate("ember.scene.begin(ember.scene.saved)")
    wait_for(page, 'ember.scene.started && !ember.scene.trans')
    time.sleep(0.4)


def lose(page, name='forest'):
    """Meets a guardian and falls to it. Returns the words of the menu."""
    js = page.evaluate
    js("id=>{const G=ember.scene,q=G.world.shrines.find(o=>o.id===id);G.player.inv=0;G.player.teleport(q.x*16+8,q.y*16+90);G.snap()}", name)
    wait_for(page, 'ember.scene.boss?.awake', 15)
    js("(()=>{const P=ember.scene.player;P.mode='walk';P.inv=0;P.hurt(9999,P.x+5,P.y)})()")
    wait_for(page, "ember.ui.modal?.type === 'menu'", 10)
    time.sleep(0.2)
    return js("[ember.ui.modal.items.map(q=>q.label), ember.ui.modal.note]")


def wake(page, keys=('Enter',)):
    for key in keys:
        page.keyboard.press(key)
        time.sleep(0.15)
    wait_for(page, '!ember.ui.modal && !ember.scene.trans && !ember.scene.player.dead', 15)


# The hero stands still beside one real enemy until it lands a hit; the loss is what the enemy itself does.
BITE = """async ([kind, easy]) => {
  const G = ember.scene, P = G.player; G.settings.easy = easy; P.reset(); P.inv = 0; G.state.hp = 20; G.clearField();
  const e = G.spawn(kind, P.x + 30, P.y); e.mode = 'hunt';
  for (let i = 0; i < 200 && G.state.hp === 20; i++) { e.hp = e.maxHp; await new Promise((r) => setTimeout(r, 50)); }
  const lost = 20 - G.state.hp; G.clearField(); return lost;
}"""


def computer(url):
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        start(page, url, embers=['forest', 'snow', 'desert', 'swamp'])
        check('a new player starts on Normal', js('ember.scene.settings.easy') is False)
        # The floor of a beaten shrine is open ground, so nothing stands between the two.
        js("(()=>{const G=ember.scene,q=G.world.shrines[1];G.world.camps.forEach(c=>c.cool=1e9);G.player.teleport(q.x*16+8,q.y*16+8);G.snap()})()")
        time.sleep(0.5)
        for kind, normal, easy in (('beast', 3, 2), ('stomper', 5, 3), ('wisp', 3, 2)):
            got = [js(BITE, [kind, False]), js(BITE, [kind, True])]
            check(f'a real {kind} hits for {normal} on Normal and {easy} on Easy', got == [normal, easy], got)
        js("localStorage.removeItem('emberwild.settings')")
        start(page, url, level=3, coins=100)
        # Settings, with keys: Difficulty is the second row.
        js('ember.scene.settingsMenu(()=>ember.scene.pauseMenu())')
        page.keyboard.press('ArrowDown')
        time.sleep(0.15)
        page.keyboard.press('ArrowRight')
        time.sleep(0.3)
        page.screenshot(path=OUT / 'easy-settings.png')
        check('Settings changes it and says what it does', js('ember.ui.modal.items[1].right()') == 'Easy' and js('ember.ui.toasts.map(q=>q.text)') == ['Easy: hits hurt about half as much.'] and js(CHOICE) is True)
        page.keyboard.press('Enter')
        time.sleep(0.2)
        check('Enter changes it back', js('ember.ui.modal.items[1].right()') == 'Normal' and js(CHOICE) is False and js('ember.ui.toasts.length') == 1)
        page.keyboard.press('Escape')
        page.keyboard.press('Escape')
        time.sleep(0.2)
        js('ember.ui.close()')
        # Three falls to the same guardian.
        check('first fall: the usual menu', lose(page)[0] == ['Kindle it again'])
        wake(page)
        check('second fall: the usual menu', lose(page)[0] == ['Kindle it again'])
        page.reload()  # closing the game on this menu must not forget the fall, or change anything else
        booted(page)
        kept = js(f"[{SAVED}.falls, {SAVED}.hp > 0, {SAVED}.deaths, {SAVED}.coins]")
        check('the fall counts even when the game is closed there', kept == [{'forest': 2}, True, 1, 90], kept)
        js('ember.scene.begin(ember.scene.saved)')
        wait_for(page, 'ember.scene.started && !ember.scene.trans')
        labels, note = lose(page)
        page.screenshot(path=OUT / 'easy-offer.png')
        check('third fall, after a reload: Easy is offered', labels == ['Kindle it again', 'Kindle it again, on Easy'] and 'On Easy' in note, labels)
        wake(page, ('ArrowDown', 'Enter'))
        check('choosing it turns Easy on and keeps it', js('ember.scene.settings.easy') is True and js(CHOICE) is True and 'Easy: hits hurt about half as much.' in js('ember.ui.toasts.map(q=>q.text)'))
        check('the adventure is the same', js(SAVED + '.level') == 3 and js(SAVED + '.embers') == [])
        check('on Easy: no more offers', lose(page)[0] == ['Kindle it again'])
        wake(page)
        page.reload()
        booted(page)
        check('Easy is kept after a reload', js('ember.scene.settings.easy') is True)
        # The other answer, on a fresh adventure.
        js("localStorage.removeItem('emberwild.settings')")
        start(page, url, level=3, falls={'snow': 2})
        check('offered for any guardian', len(lose(page, 'snow')[0]) == 2)
        wake(page)
        check('staying on Normal changes nothing, and says where to find it', js('ember.scene.settings.easy') is False and 'You can change the difficulty in Settings.' in js('ember.ui.toasts.map(q=>q.text)'))
        check('asked only once', len(lose(page, 'snow')[0]) == 1)
        check('computer: no errors', not errors, errors)


def phone(url):
    with browser_page(667, 375, locale='fr-FR', device_scale_factor=2, is_mobile=True, has_touch=True) as (page, errors):
        js = page.evaluate
        fits = "(()=>{const u=ember.ui,b=u.box;return b.x>=0&&b.x+b.w<=u.w&&b.y>=0&&b.y+b.h<=u.h})()"

        def tap(i, part=None):
            x, y = js("([i,part])=>{const u=ember.ui,r=u.modal.rows[i],z=part?r[part]:r;return [(z.x+z.w/2)*u.k,(r.y+r.h/2)*u.k]}", [i, part])
            page.touchscreen.tap(x, y)
            time.sleep(0.3)
        page.goto(url + '?debug')
        booted(page)
        time.sleep(0.5)
        js('ember.scene.settingsMenu(()=>ember.scene.titleMenu())')
        time.sleep(0.3)
        page.touchscreen.tap(5, 200)  # the first touch only switches the layout
        time.sleep(0.3)
        tap(1, 'more')
        page.screenshot(path=OUT / 'easy-phone-settings.png')
        check('phone: one tap on the title screen chooses Easy', js('ember.scene.settings.easy') is True and js(fits), js('ember.ui.modal.sel'))
        tap(1, 'less')
        check('phone: and back', js('ember.scene.settings.easy') is False)
        start(page, url, level=3, falls={'forest': 2})
        lose(page)
        page.screenshot(path=OUT / 'easy-phone-offer.png')
        check('phone: the offer fits', js(fits) and js('ember.ui.modal.items.length') == 2 and js('ember.ui.modal.show') == 2)
        for _ in range(2):  # after a reload the first touch again only switches the layout
            if js('!!ember.ui.modal'):
                tap(1)
        wait_for(page, '!ember.scene.trans && !ember.scene.player.dead', 15)
        check('phone: a tap accepts it', js('ember.scene.settings.easy') is True)
        time.sleep(0.4)
        page.screenshot(path=OUT / 'easy-phone-awake.png')
        check('no text without a translation', js("import('/src/lang.js').then(L=>[...L.missed])") == [], js("import('/src/lang.js').then(L=>[...L.missed])"))
        check('phone: no errors', not errors, errors)


only = sys.argv[1] if len(sys.argv) > 1 else ''
with local_server(5322 if only == 'phone' else 5321) as url:
    if only != 'phone':
        computer(url)
    if only != 'pc':
        phone(url)
print('All easy mode checks passed.' if not bad else f'{len(bad)} FAILED: {bad}')
raise SystemExit(bool(bad))
