"""Earns achievements in a real browser: a computer in English, and a small simulated phone in French. Pictures go to tools/v/.

python tools/browser/goals.py [pc|phone]
"""
import json
import sys
import time

from play import ROOT, booted, browser_page, local_server, wait_for

OUT = ROOT / 'tools' / 'v'
OUT.mkdir(parents=True, exist_ok=True)
SAVED = "JSON.parse(localStorage.getItem('emberwild.save'))"
TOASTS = '[...window.said]'
bad = []


def check(name, ok, seen=''):
    print('ok  ' if ok else 'FAIL', name, '' if ok else seen)
    if not ok:
        bad.append(name)


def start(page, url, save=None):
    """Opens the game, or reloads it with the save given, and continues the adventure."""
    page.goto(url + '?debug')
    booted(page)
    if save is not None:
        page.evaluate("s => localStorage.setItem('emberwild.save', s)", json.dumps(save))
        page.reload()
        booted(page)
    page.evaluate("(()=>{const u=ember.ui,was=u.toast.bind(u);window.said=[];u.toast=(t,i)=>{said.push(t);was(t,i)};const G=ember.scene;G.begin(G.saved||Object.assign(G.state,{met:['elder']}))})()")
    wait_for(page, 'ember.scene.started && !ember.scene.trans')
    time.sleep(0.9)


def skip(page, until, limit=14):
    """Presses Enter through conversations until the expression is true."""
    end = time.time() + limit
    while time.time() < end and not page.evaluate(until):
        if page.evaluate("ember.ui.modal?.type === 'dialog'"):
            page.keyboard.press('Enter')
        time.sleep(0.12)
    return page.evaluate(until)


def fight(page, hit):
    """Walks into a guardian's ring, takes a hit or not, and lands the last blow."""
    js = page.evaluate
    js("(()=>{const G=ember.scene,q=G.world.shrines.find(o=>!G.state.embers.includes(o.id)&&o.id!=='ash');G.player.inv=9;G.player.teleport(q.x*16+8,q.y*16+70);G.snap()})()")
    wait_for(page, 'ember.scene.boss?.awake')
    js("ember.scene.state.kills = 100")
    time.sleep(0.6)
    quiet = js("!ember.scene.state.goals.includes('kills')")
    js("hit=>{const G=ember.scene,P=G.player;if(hit){P.inv=0;P.hurt(1,P.x+5,P.y)}P.inv=9;G.boss.z=0;G.boss.hidden=false;G.boss.hurt(99999,0,0)}", hit)
    skip(page, "!ember.scene.boss && ember.scene.state.goals.includes('kills')")
    return quiet


def computer(url):
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        start(page, url)
        check('a new adventure starts with none', js('ember.scene.state.goals') == [] and js(TOASTS) == [], js(TOASTS))
        js("(()=>{const G=ember.scene,f=G.world.fires[1];G.player.teleport(f.x*16+8,f.y*16+26);G.snap()})()")
        wait_for(page, "ember.scene.prompt?.text === 'Kindle'")
        page.keyboard.press('e')
        time.sleep(0.8)
        page.screenshot(path=OUT / 'goal-fire.png')
        check('lighting a fire earns First Light, and it is saved', js(TOASTS) == ['Achievement: First Light'] and js(SAVED + '.goals') == ['fire'], js(TOASTS))
        check('nothing is announced during a guardian fight', fight(page, True))
        check('a hit in the fight: no Not a Scratch', js('ember.scene.state.goals.sort()') == ['fire', 'flame', 'kills'], js('ember.scene.state.goals'))
        skip(page, "!ember.ui.modal && !ember.scene.jobs.length && ember.scene.player.mode === 'walk'")
        fight(page, False)
        skip(page, "ember.scene.state.goals.includes('clean')", 4)
        check('no hit in the fight: Not a Scratch', js(TOASTS + '.at(-1)') == 'Achievement: Not a Scratch' and js(SAVED + '.clean') is True, js(TOASTS))
        skip(page, "!ember.ui.modal && !ember.scene.jobs.length && ember.scene.player.mode === 'walk'")
        js("(()=>{const G=ember.scene;G.state.king=true;G.player.teleport(G.fires[0].x,G.fires[0].y+30);G.snap()})()")
        wait_for(page, "ember.scene.prompt?.text === 'Give back the flame'")
        page.keyboard.press('e')
        check('the ending earns Home at Last', skip(page, "ember.scene.state.goals.includes('won')", 20), js('ember.scene.state.goals'))
        time.sleep(0.5)
        goals, count = js(SAVED + '.goals'), len(js(TOASTS))
        page.reload()
        start(page, url)
        check('kept after a reload, and not announced again', js('ember.scene.state.goals') == goals and js(TOASTS) == [] and count == len(goals), js(TOASTS))
        js("ember.scene.pauseMenu()")
        for key in ('ArrowDown', 'ArrowDown', 'Enter'):
            page.keyboard.press(key)
            time.sleep(0.15)
        check('the page opens from the pause menu', js('ember.ui.modal.title') == f'Achievements   {len(goals)}/20', js('ember.ui.modal.title'))
        page.screenshot(path=OUT / 'goal-page.png')
        page.keyboard.press('Enter')
        time.sleep(0.15)
        check('Enter on a goal does nothing', js('ember.ui.modal.items.length') == 21)
        page.mouse.move(683, 300)
        page.mouse.wheel(0, 2000)
        time.sleep(0.25)
        page.screenshot(path=OUT / 'goal-page-end.png')
        last = js("(()=>{const u=ember.ui,r=u.modal.rows.at(-1);return r.h?[(r.x+r.w/2)*u.k,(r.y+r.h/2)*u.k]:null})()")
        check('the mouse wheel reaches the last row', last is not None)
        page.mouse.click(*(last or (5, 5)))
        time.sleep(0.15)
        check('Back returns to the pause menu', js('ember.ui.modal.items[0].label') == 'Resume')
        page.screenshot(path=OUT / 'goal-pause.png')
        check('computer: no errors', not errors, errors)


def phone(url):
    with browser_page(667, 375, locale='fr-FR', device_scale_factor=2, is_mobile=True, has_touch=True) as (page, errors):
        js = page.evaluate
        page.goto(url + '?debug')
        booted(page)
        old = js("(()=>{const s={...ember.scene.state,level:12,embers:['forest','snow'],fires:[0,1,2,3],chests:[...Array(22).keys()],kills:140,sword:3,met:['elder'],coins:80};delete s.goals;delete s.clean;return s})()")
        start(page, url, old)
        check('an older save earns what it already did, in one notice', js(TOASTS) == ['6 succès obtenus'] and sorted(js('ember.scene.state.goals')) == ['chests', 'fire', 'flame', 'kills', 'level', 'sword'], js('[said, ember.scene.state.goals]'))
        page.screenshot(path=OUT / 'goal-phone-old.png')

        def tap(x, y):
            page.touchscreen.tap(x, y)
            time.sleep(0.25)

        def row(i):
            return js("i=>{const u=ember.ui,r=u.modal.rows[i];return [(r.x+r.w/2)*u.k,(r.y+r.h/2)*u.k]}", i)
        js('ember.scene.pauseMenu()')
        time.sleep(0.3)
        page.screenshot(path=OUT / 'goal-phone-pause.png')
        shown = js('[ember.ui.modal.show, ember.ui.modal.items.length]')
        print('     pause rows shown', shown)
        tap(*row(2))
        check('a tap opens the page', js('ember.ui.modal.title') == 'Succès   6/17', js('ember.ui.modal.title'))
        tap(*row(3))
        tap(*row(3))
        page.screenshot(path=OUT / 'goal-phone-page.png')
        check('a tap shows how to earn it, and never closes', js('ember.ui.modal.sel') == 3 and js('ember.ui.modal.items.length') == 18)
        check('nothing is cut', js("(()=>{const u=ember.ui,b=u.box;return b.x>=0&&b.x+b.w<=u.w&&b.y>=0&&b.y+b.h<=u.h&&u.modal.items.every(q=>u.width(q.label)+u.width(String(q.right??''))+15+10+32<=b.w)})()"))
        x, y = row(3)
        cdp = page.context.new_cdp_session(page)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        for i in range(1, 9):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y - i * 14}]})
            time.sleep(0.03)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        time.sleep(0.2)
        check('a finger scrolls the list', js('ember.ui.modal.scroll') > 0, js('ember.ui.modal.scroll'))
        tap(*js('(()=>{const u=ember.ui,c=u.modal.cross;return [c.x*u.k,c.y*u.k]})()'))
        check('the cross goes back to the pause menu', js('ember.ui.modal.items[0].label') == 'Reprendre')
        check('no text without a translation', js("import('/src/lang.js').then(L=>[...L.missed])") == [], js("import('/src/lang.js').then(L=>[...L.missed])"))
        check('phone: no errors', not errors, errors)


only = sys.argv[1] if len(sys.argv) > 1 else ''
with local_server(5314 if only == 'phone' else 5313) as url:
    if only != 'phone':
        computer(url)
    if only != 'pc':
        phone(url)
print('All achievement checks passed.' if not bad else f'{len(bad)} FAILED: {bad}')
raise SystemExit(bool(bad))
