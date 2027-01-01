"""Moves an adventure from a computer to a simulated phone through a save file, and tries files that must be refused.

python tools/browser/savefile.py            Pictures go to tools/v/.
"""
import json
import tempfile
import time

from play import ROOT, booted, browser_page, local_server, wait_for

OUT = ROOT / 'tools' / 'v'
OUT.mkdir(parents=True, exist_ok=True)
SAVE = "JSON.parse(localStorage.getItem('emberwild.save'))"
KEEP = ('level', 'coins', 'ore', 'day', 'embers', 'fires')
bad = []


def check(name, ok, seen=''):
    print('ok  ' if ok else 'FAIL', name, '' if ok else seen)
    if not ok:
        bad.append(name)


def row(page, label):
    """The middle of a menu row, in page pixels."""
    wait_for(page, f"ember.ui.modal?.items?.some(i=>i.label==={label!r}) && !!ember.ui.modal.rows", 8)
    return page.evaluate("l=>{const u=ember.ui,r=u.modal.rows[u.modal.items.findIndex(i=>i.label===l)];return [(r.x+r.w/2)*u.k,(r.y+r.h/2)*u.k]}", label)


title = lambda page: page.evaluate("ember.ui.modal?.title")
with tempfile.TemporaryDirectory() as tmp, local_server(5301) as url:
    with browser_page() as (page, errors):
        page.goto(url + '?debug')
        booted(page)
        page.evaluate("""(()=>{const G=ember.scene,s=G.state;Object.assign(s,{coins:345,ore:4,level:6,day:3,playtime:3900,fires:[0,1,2],embers:['forest'],met:['elder']});G.begin(s)})()""")
        wait_for(page, 'ember.scene.started && !ember.scene.trans')
        page.keyboard.press('Escape')
        page.mouse.click(*row(page, 'Save files'))
        with page.expect_download(timeout=8000) as got:
            page.mouse.click(*row(page, 'Save to a file'))
        path = f'{tmp}/{got.value.suggested_filename}'
        got.value.save_as(path)
        time.sleep(0.3)
        page.screenshot(path=OUT / 'savefile-pc.png')
        mine = page.evaluate(SAVE)
        data = json.load(open(path, encoding='utf-8'))
        check('computer: a mouse click saves a file with a clear name', path.endswith('emberwild-level-6-day-3.json'), path)
        check('the file holds the adventure', all(data[k] == mine[k] for k in KEEP) and data['coins'] == 345, data)
        for key in ('ArrowUp', 'ArrowUp'):
            page.keyboard.press(key)
            time.sleep(0.1)
        page.evaluate("ember.ui.modal.sel=0")
        with page.expect_download(timeout=8000):
            page.keyboard.press('Enter')
        check('computer: the Enter key saves too', True)
        check('computer: no errors', not errors, errors)
    with browser_page(844, 390, device_scale_factor=3, is_mobile=True, has_touch=True) as (page, errors):
        page.goto(url + '?debug')
        booted(page)
        time.sleep(0.8)
        page.screenshot(path=OUT / 'savefile-title.png')

        def tap(label):
            page.touchscreen.tap(*row(page, label))
            time.sleep(0.25)

        def choose(file):
            with page.expect_file_chooser(timeout=8000) as got:
                tap('Load a file')
            got.value.set_files(file)
            time.sleep(0.4)
        tap('Save files')
        check('phone: nothing to save yet, so that row is off', page.evaluate("ember.ui.modal.items[0].off") is True)
        for name, text in (('photo.png', '\x89PNG'), ('empty.json', ''), ('huge.json', 'x' * 9_000_000), ('newer.json', json.dumps({**data, 'v': 2})), ('other.json', json.dumps({**data, 'seed': 1}))):
            open(f'{tmp}/{name}', 'w', encoding='latin-1').write(text)
            choose(f'{tmp}/{name}')
            check(f'phone: {name} is refused', title(page) == 'This file does not work', title(page))
            if name == 'newer.json':
                page.screenshot(path=OUT / 'savefile-refused.png')
            tap('Back')
        check('phone: refused files saved nothing', page.evaluate("localStorage.getItem('emberwild.save')") is None)
        choose(path)
        page.screenshot(path=OUT / 'savefile-ask.png')
        tap('No, go back')
        check('phone: "No" changes nothing', page.evaluate("localStorage.getItem('emberwild.save')") is None)
        choose(path)
        tap('Yes, load it')
        wait_for(page, 'ember.scene.started && !ember.scene.trans', 15)
        now = page.evaluate(SAVE)
        check('phone: the adventure continues', all(now[k] == data[k] for k in KEEP) and abs(now['x'] - data['x']) < 20, now)
        page.reload()
        booted(page)
        time.sleep(0.8)
        check('phone: and it is still there after a reload', page.evaluate("ember.ui.modal.items[0].label") == 'Continue')
        # Loading in the middle of another adventure asks first, and shows both.
        page.evaluate("ember.scene.begin(Object.assign(ember.scene.saved,{level:2,coins:7,embers:[]}))")
        wait_for(page, 'ember.scene.started && !ember.scene.trans', 15)
        page.evaluate("ember.scene.pauseMenu()")
        tap('Save files')
        choose(path)
        check('phone: both adventures are described', 'level 6, day 3, 1h' in page.evaluate("ember.ui.modal.note") and 'level 2' in page.evaluate("ember.ui.modal.note"))
        tap('Yes, load it')
        wait_for(page, 'ember.scene.started && !ember.scene.trans && ember.scene.state.coins===345', 15)
        check('phone: loading while playing works', page.evaluate(SAVE)['level'] == 6)
        check('phone: no errors', not errors, errors)
print('All save file checks passed.' if not bad else f'{len(bad)} FAILED: {bad}')
raise SystemExit(bool(bad))
