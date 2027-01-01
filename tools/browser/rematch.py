"""Fights beaten guardians again in a real browser: a computer in English, and a small simulated phone in French. Pictures go to tools/v/.

python tools/browser/rematch.py [pc|ladder|shrines|phone]

The parts do not depend on each other, so they can run at the same time.
"""
import json
import sys
import time

from play import ROOT, booted, browser_page, local_server, wait_for

OUT = ROOT / 'tools' / 'v'
OUT.mkdir(parents=True, exist_ok=True)
SAVED = "JSON.parse(localStorage.getItem('emberwild.save'))"
ALL = ['forest', 'snow', 'desert', 'swamp']
bad = []


def check(name, ok, seen=''):
    print('ok  ' if ok else 'FAIL', name, '' if ok else seen, flush=True)
    if not ok:
        bad.append(name)


def start(page, url, **more):
    """Opens the game with a saved adventure that has the progress given, and continues it."""
    page.goto(url + '?debug')
    booted(page)
    page.evaluate("more=>localStorage.setItem('emberwild.save',JSON.stringify({...ember.scene.state,met:['elder'],...more}))", more)
    resume(page, reload=True)


def resume(page, reload=False):
    if reload:
        page.reload()
        booted(page)
    page.evaluate("(()=>{const G=ember.scene;G.begin(G.saved)})()")
    wait_for(page, 'ember.scene.started && !ember.scene.trans')
    time.sleep(0.5)


def stand(page, name):
    page.evaluate("id=>{const G=ember.scene,q=G.world.shrines.find(o=>o.id===id);G.player.teleport(q.x*16+8,q.y*16+12);G.snap()}", name)
    time.sleep(0.7)


def call(page):
    """Presses E at the shrine, then Enter on Fight again, and waits for the guardian to wake."""
    page.keyboard.press('e')
    wait_for(page, "ember.ui.modal?.items?.[0].label === 'Fight again'", 5)  # both keys in one slow frame would only open the menu
    page.keyboard.press('Enter')
    try:
        wait_for(page, '!ember.scene.trans && ember.scene.boss?.awake', 15)
    except TimeoutError:
        print(page.evaluate("(()=>{const G=ember.scene,P=G.player,b=G.boss;return {menu:ember.ui.modal?.title,trans:!!G.trans,prompt:G.prompt?.text,boss:b&&[b.id,b.level,b.awake],recall:G.recall,x:P.x,y:P.y,mode:P.mode,dead:P.dead,frozen:P.frozen,hp:G.state.hp,foes:G.enemies.map(e=>e.kind),clock:G.state.clock,again:G.state.again}})()"))
        page.screenshot(path=OUT / 'rematch-stuck.png')
        raise


def finish(page, clean=True):
    """Lands the last blow."""
    page.evaluate("clean=>{const G=ember.scene,P=G.player;if(!clean){P.inv=0;P.hurt(1,P.x+5,P.y)}P.inv=9;G.boss.z=0;G.boss.hidden=false;G.boss.hurt(99999,0,0)}", clean)


def over(page):
    wait_for(page, '!ember.scene.boss', 15)


def skip_to_gift(page):
    wait_for(page, "ember.ui.modal?.type === 'dialog'", 10)
    return page.evaluate("ember.ui.modal.name") == 'Gale Step'


def computer(url):
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        start(page, url, embers=['forest'], level=6)
        stand(page, 'snow')
        check('an unbeaten guardian still waits, first fight', js("ember.scene.boss?.id === 'snow' && ember.scene.boss.level === 0"))
        start(page, url, embers=['forest'], level=6)
        stand(page, 'forest')
        check('a beaten guardian is gone, and can be called', js("!ember.scene.boss && ember.scene.prompt?.text === 'Fight again'"), js('ember.scene.prompt?.text'))
        page.keyboard.press('e')
        time.sleep(0.3)
        page.screenshot(path=OUT / 'rematch-menu.png')
        check('the menu explains it', js('ember.ui.modal.title') == 'Old Rootmaw' and 'Reward: 40 coins.' in js('ember.ui.modal.note'), js('ember.ui.modal.note'))
        page.keyboard.press('Escape')
        time.sleep(0.2)
        check('Escape leaves without a fight', js('!ember.ui.modal && !ember.scene.boss'))
        call(page)
        check('the fight starts at strength 1, hero inside the ring, apart', js('ember.scene.boss.level') == 1 and 60 < js('Math.hypot(ember.scene.player.x-ember.scene.boss.cx,ember.scene.player.y-ember.scene.boss.cy)') < 122)
        time.sleep(1.4)
        page.screenshot(path=OUT / 'rematch-fight.png')
        page.reload()
        booted(page)
        resume(page)
        check('leaving in the middle loses nothing', js('[ember.scene.state.embers, ember.scene.state.again, !ember.scene.boss]') == [['forest'], {}, True], js('ember.scene.state.again'))
        stand(page, 'forest')
        call(page)
        clock = js('ember.scene.boss.time')
        page.keyboard.press('Escape')
        time.sleep(0.7)
        held = js('ember.scene.boss.time')
        time.sleep(0.5)
        check('the clock waits while the game is paused', js('ember.scene.boss.time') == held and held - clock < 0.6, held)
        page.keyboard.press('Escape')
        time.sleep(0.4)
        coins = js('ember.scene.state.coins')
        finish(page, False)
        saved = js(SAVED)
        check('the win is saved on the last blow', saved['again'].get('forest', {}).get('n') == 1 and saved['coins'] == coins + 40, saved['again'])
        check('flames and level stay as they were', saved['embers'] == ['forest'] and saved['level'] == 6)
        check('a hit: no Not a Scratch', saved['clean'] is False)
        over(page)
        time.sleep(0.5)
        page.screenshot(path=OUT / 'rematch-win.png')
        check('the title shows the time', js('ember.ui.banner?.text') == 'Old Rootmaw falls again' and js('ember.ui.banner?.sub').startswith('Best time: 0:0'), js('ember.ui.banner'))
        stand(page, 'forest')
        time.sleep(4)
        check('flying coins are not paid twice', js('ember.scene.state.coins') == coins + 40, js('ember.scene.state.coins') - coins)
        check('computer: no errors', not errors, errors)


def ladder(url):
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        start(page, url, embers=['forest'], level=6, coins=200, again={'forest': {'n': 3, 'best': 9.5}})
        for level in range(4, 7):
            stand(page, 'forest')
            wait_for(page, "ember.scene.prompt?.text === 'Fight again'", 10)
            call(page)
            check(f'win {level}: strength {min(level, 5)}', js('ember.scene.boss.level') == min(level, 5), js('ember.scene.boss.level'))
            finish(page)
            over(page)
            time.sleep(4.2)
        check('a clean rematch earns Not a Scratch', js("ember.scene.state.goals.includes('clean')"))
        stand(page, 'forest')
        page.keyboard.press('e')
        time.sleep(0.3)
        page.screenshot(path=OUT / 'rematch-menu-5.png')
        check('the menu shows wins and best time', js('ember.ui.modal.note').startswith('Rematches won: 6. Best time at strength 5: 0:'), js('ember.ui.modal.note'))
        page.keyboard.press('Escape')
        # Losing: the hero wakes at a fire, keeps everything but a tenth of the coins, and can try again.
        time.sleep(0.2)
        call(page)
        before = js('({...ember.scene.state})')
        js("(()=>{const P=ember.scene.player;P.inv=0;P.hurt(999,P.x+5,P.y)})()")
        wait_for(page, "ember.ui.modal?.type === 'menu'", 10)
        page.keyboard.press('Enter')
        wait_for(page, '!ember.scene.trans && !ember.scene.player.dead', 15)
        after = js(SAVED)
        check('a lost rematch takes only coins', after['embers'] == before['embers'] and after['again'] == before['again'] and after['coins'] == before['coins'] - before['coins'] // 10, after['again'])
        stand(page, 'forest')
        check('the guardian is gone again after a loss', js("!ember.scene.boss && ember.scene.prompt?.text === 'Fight again'"))
        check('ladder: no errors', not errors, errors)


def shrines(url):
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        # A first win tells the player about rematches, and mashing keys never starts one by accident.
        start(page, url, embers=[], level=6)
        js("(()=>{const G=ember.scene,q=G.world.shrines[0];G.player.teleport(q.x*16+8,q.y*16+20);G.snap()})()")
        wait_for(page, 'ember.scene.boss?.awake')
        finish(page)
        pages = []
        end = time.time() + 9
        while time.time() < end:
            page.keyboard.press('e')
            page.keyboard.press('Enter')
            pages += js("ember.ui.modal?.type==='dialog'?[...ember.ui.modal.pages]:[]")
            if js("ember.ui.modal?.type==='menu'") or js('ember.scene.boss?.level'):
                break
            if pages and not js('ember.ui.modal'):
                break
            time.sleep(0.08)
        check('the first win explains rematches', any('fight this guardian again' in p for p in pages), pages[:3])
        check('mashing keys does not start a rematch', js("!ember.ui.modal && !ember.scene.boss?.level && !ember.scene.trans"), js('ember.ui.modal?.title'))
        # A pause right after the win must not open the way to a rematch before the gift is told.
        start(page, url, embers=[], level=6)
        js("(()=>{const G=ember.scene,q=G.world.shrines[0];G.player.teleport(q.x*16+8,q.y*16+20);G.snap()})()")
        wait_for(page, 'ember.scene.boss?.awake')
        finish(page)
        over(page)
        js('ember.scene.pauseMenu()')
        time.sleep(4.3)
        js("(()=>{const G=ember.scene,q=G.world.shrines[0];ember.ui.close();G.player.mode='walk';G.player.teleport(q.x*16+8,q.y*16+12)})()")
        time.sleep(0.3)
        check('a pause after the win changes nothing', js("!ember.scene.prompt && !ember.ui.modal"), js('ember.scene.prompt?.text'))
        check('the gift is still told', skip_to_gift(page))
        # Every shrine: the hero starts on open ground inside the ring, and the King only returns after the ending.
        start(page, url, embers=ALL, level=20, sword=3, vessels=5, king=True, won=False)
        stand(page, 'ash')
        check('no King before the ending', js("!ember.scene.boss && ember.scene.prompt?.text !== 'Fight again'"))
        start(page, url, embers=ALL, level=20, sword=3, vessels=5, king=True, won=True)
        for name in [*ALL, 'ash']:
            stand(page, name)
            wait_for(page, "ember.scene.prompt?.text === 'Fight again'", 10)
            call(page)
            spot = js("(()=>{const G=ember.scene,P=G.player;return [G.boss.id,Math.round(Math.hypot(P.x-G.boss.cx,P.y-G.boss.cy)),!G.solidAt(P.x-5,P.y-4)&&!G.solidAt(P.x+5,P.y+4)]})()")
            check(f'{name}: starts well', spot[0] == name and 60 < spot[1] < 122 and spot[2], spot)
            js('ember.scene.player.inv = 99')
            time.sleep(2.5)
            finish(page)
            over(page)
            time.sleep(4.2)
        check('the story stays finished', js('[ember.scene.state.won, ember.scene.state.king, ember.scene.state.embers.length]') == [True, True, 4])
        check('shrines: no errors', not errors, errors)


def phone(url):
    with browser_page(667, 375, locale='fr-FR', device_scale_factor=2, is_mobile=True, has_touch=True) as (page, errors):
        js = page.evaluate
        start(page, url, embers=ALL, king=True, won=True, level=14, sword=3, again={'swamp': {'n': 12, 'best': 754.3}})

        def tap(x, y):
            page.touchscreen.tap(x, y)
            time.sleep(0.3)

        def row(i):
            return js("i=>{const u=ember.ui,r=u.modal.rows[i];return [(r.x+r.w/2)*u.k,(r.y+r.h/2)*u.k]}", i)
        fits = "(()=>{const u=ember.ui,b=u.box;return b.x>=0&&b.x+b.w<=u.w&&b.y>=0&&b.y+b.h<=u.h&&u.modal.items.every(q=>u.width(q.label)+u.width(String(q.right??''))+32<=b.w)})()"
        for name in [*ALL, 'ash']:
            stand(page, name)
            js("ember.scene.rematchMenu(ember.scene.world.shrines.find(o=>o.id===%s))" % json.dumps(name))
            time.sleep(0.3)
            page.screenshot(path=OUT / f'rematch-phone-{name}.png')
            check(f'phone, {name}: the menu fits', js(fits))
            js('ember.ui.close()')
        stand(page, 'swamp')
        page.screenshot(path=OUT / 'rematch-phone-prompt.png')
        js("ember.scene.prompt.act()")
        time.sleep(0.3)
        for _ in range(2):  # the first tap shows the note, as in every menu with a value on the right
            if js('!!ember.ui.modal'):
                tap(*row(0))
        wait_for(page, '!ember.scene.trans && ember.scene.boss?.awake', 15)
        check('phone: taps start the fight', js('ember.scene.boss.level') == 5)
        time.sleep(1.2)
        page.screenshot(path=OUT / 'rematch-phone-fight.png')
        finish(page)
        over(page)
        time.sleep(0.6)
        page.screenshot(path=OUT / 'rematch-phone-win.png')
        js("(()=>{const G=ember.scene;G.player.teleport(G.folk[0].x,G.folk[0].y+20);G.snap();G.talk(G.folk[0])})()")
        time.sleep(0.5)
        check('no text without a translation', js("import('/src/lang.js').then(L=>[...L.missed])") == [], js("import('/src/lang.js').then(L=>[...L.missed])"))
        check('phone: no errors', not errors, errors)


PARTS = {'pc': computer, 'ladder': ladder, 'shrines': shrines, 'phone': phone}
only = sys.argv[1] if len(sys.argv) > 1 else ''
with local_server(5315 + (list(PARTS).index(only) if only else 0)) as url:
    for name, part in PARTS.items():
        if only in ('', name):
            part(url)
print('All rematch checks passed.' if not bad else f'{len(bad)} FAILED: {bad}')
raise SystemExit(bool(bad))
