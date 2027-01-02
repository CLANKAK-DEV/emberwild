"""Visits the Sunken Coast in a real browser. Pictures go to tools/v/.

python tools/browser/coast.py [pc|walk|foes|queen|bottles|phone|queenphone]

The parts do not depend on each other, so they can run at the same time.
"""
import sys
import time

from play import ROOT, booted, browser_page, local_server, wait_for

OUT = ROOT / 'tools' / 'v'
OUT.mkdir(parents=True, exist_ok=True)
SAVED = "JSON.parse(localStorage.getItem('emberwild.save'))"
STORY = dict(met=['elder', 'smith', 'merchant'], embers=['forest', 'snow', 'desert', 'swamp'], king=True, level=12, sword=3, coins=50)
bad = []


def check(name, ok, seen=''):
    print('ok  ' if ok else 'FAIL', name, '' if ok else seen, flush=True)
    if not ok:
        bad.append(name)


def start(page, url, **more):
    page.goto(url + '?debug')
    booted(page)
    page.evaluate("more=>localStorage.setItem('emberwild.save',JSON.stringify({...ember.scene.state,...more}))", {**STORY, **more})
    page.reload()
    booted(page)
    page.evaluate('ember.scene.begin(ember.scene.saved)')
    wait_for(page, 'ember.scene.started && !ember.scene.trans')
    time.sleep(0.3)


def go(page, tx, ty):
    """Puts the hero on a tile and waits until the ground there is painted."""
    page.evaluate("([x,y])=>{const G=ember.scene;G.enemies.forEach(e=>e.remove());G.enemies=[];G.player.inv=1e9;G.player.teleport(x*16+8,y*16+8);G.snap()}", [tx, ty])
    time.sleep(0.5)
    wait_for(page, '[...ember.scene.chunks.values()].every(q=>!q.on||q.img)')
    time.sleep(0.3)


def hold(page, key, done, seconds=14):
    """Holds a key until the page says so. Returns whether it did."""
    page.keyboard.down(key)
    end = time.time() + seconds
    while time.time() < end and not page.evaluate(done):
        time.sleep(0.05)
    page.keyboard.up(key)
    return page.evaluate(done)


# Notes which unlit campfires the big map draws: each has a small grey centre.
MARKS = """(()=>{const u=ember.ui,old=u.rect.bind(u);window.greys=[];u.rect=(x,y,w,h,c)=>{if(c==='#8d977f'&&u.modal?.box)greys.push([x+1,y+1]);old(x,y,w,h,c)}})()"""


def marked(page):
    page.evaluate('ember.ui.map()')
    time.sleep(0.4)
    page.evaluate('greys.length=0')
    time.sleep(0.3)
    found = page.evaluate("""(()=>{const b=ember.ui.modal.box,out=new Set();for(const f of ember.scene.world.fires)if(greys.some(([x,y])=>Math.hypot(b.x+(f.x+.5)*b.k-x,b.y+(f.y+.5)*b.k-y)<1.6))out.add(f.id);return [...out]})()""")
    page.evaluate('ember.ui.close()')
    return found


TILE = '[ember.scene.player.x>>4, ember.scene.player.y>>4]'


def story(url):
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        start(page, url)
        pier = js('ember.scene.world.pier')
        go(page, pier['x'], pier['y'] - 1)
        js('ember.scene.world.camps.forEach(c=>c.cool=1e9)')
        page.screenshot(path=OUT / 'coast-closed.png')
        past = f"(ember.scene.player.y>>4) > {pier['y'] + 3}"
        check('before the ending, driftwood blocks the pier', not hold(page, 'ArrowDown', past, 3), js(TILE))
        check('and the chart names no coast', 'z:The Sunken Coast' not in js('ember.scene.state.met'))
        js(MARKS)
        go(page, pier['x'] + 1, pier['y'] + 1)
        marks = marked(page)
        check('the map shows a fire on the old shore, and none on the coast', marks == [f['id'] for f in js('ember.scene.world.fires') if f['id'] in marks and f['id'] < 18] and marks, marks)
        # The real ending: give the flame back at the Great Hearth.
        go(page, 128, 130)
        wait_for(page, "ember.scene.prompt?.text === 'Give back the flame'")
        page.keyboard.press('e')
        wait_for(page, '!!ember.ui.modal', 15)
        for _ in range(60):
            if js('ember.scene.state.won && !ember.ui.modal'):
                break
            page.keyboard.press('Enter')
            time.sleep(0.12)
        check('the ending plays', js('ember.scene.state.won') is True)
        check('the goal points to the pier', 'old pier' in js('ember.scene.objective()') and js('ember.scene.target()') == pier, js('ember.scene.objective()'))
        go(page, pier['x'], pier['y'] - 1)
        check('the pier is open, and real keys cross it', hold(page, 'ArrowDown', f"(ember.scene.player.y>>4) > {pier['y'] + 10}", 20), js(TILE))
        time.sleep(0.9)
        page.screenshot(path=OUT / 'coast-arrive.png')
        check('the map now shows the coast fire', 18 in marked(page), marked(page))
        check('the coast is announced', 'z:The Sunken Coast' in js('ember.scene.state.met') and 'Tide Queen' in js('ember.scene.objective()'), js('ember.scene.objective()'))
        check('computer: no errors', not errors, errors)


def explore(url):
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        start(page, url, won=True, tide=True)
        js('ember.scene.world.camps.forEach(c=>c.cool=1e9)')
        for name, (x, y) in js("(()=>{const w=ember.scene.world,m=w.landmarks.filter(q=>q.biome===7),o={fire:w.fires[18],gate:w.fires[19],court:w.court};for(const q of m)o[q.kind]={x:q.cx,y:q.y+q.h};return Object.fromEntries(Object.entries(o).map(([k,q])=>[k,[q.x,q.y+2]]))})()").items():
            go(page, x, y)
            page.screenshot(path=OUT / f'coast-{name}.png')
        speed = """async ([x,y]) => { const G=ember.scene,P=G.player; P.teleport(x*16+8,y*16+8); const t0=G.time0,x0=P.x; await new Promise(r=>setTimeout(r,700)); return Math.abs(P.x-x0)/(G.time0-t0) }"""
        runs = js("(()=>{const w=ember.scene.world,f=t=>{for(let y=200;y<245;y++)for(let x=196;x<240;x++){let ok=true;for(let b=-1;b<=1;b++)for(let a=-1;a<8;a++)if(w.terrain[(y+b)*256+x+a]!==t||w.solid[(y+b)*256+x+a])ok=false;if(ok)return [x,y]}};return [f(2),f(16)]})()")
        page.keyboard.down('ArrowRight')
        swift = js(speed, runs[1])
        js('ember.scene.state.tide=false')  # without the Tide Queen's gift
        sand, shoal = [js(speed, r) for r in runs]
        js('ember.scene.state.tide=true')
        page.keyboard.up('ArrowRight')
        check('shallow water slows the hero a little', 0.75 < shoal / sand < 0.92, [sand, shoal, runs])
        check('her gift removes that', 0.95 < swift / sand < 1.05, [sand, swift])
        # Light a fire, rest there, and travel home and back.
        f = js('ember.scene.world.fires[18]')
        go(page, f['x'], f['y'] + 1)
        page.keyboard.press('e')
        time.sleep(1.5)
        check('a campfire can be lit', 18 in js(SAVED + '.fires') and js('ember.scene.state.lastFire') == 18, js(SAVED + '.fires'))
        js('ember.ui.close()')
        c = js('ember.scene.world.chests[44]')
        go(page, c['x'], c['y'] + 1)
        page.keyboard.press('e')
        time.sleep(0.8)
        check('a chest can be opened', 44 in js('ember.scene.state.chests'))
        js('ember.ui.close();ember.ui.map()')
        time.sleep(0.5)
        page.screenshot(path=OUT / 'coast-map.png')
        js('ember.ui.close()')
        js('ember.scene.travel(ember.scene.world.fires[0])')
        wait_for(page, '!ember.scene.trans')
        check('travel reaches the village', js(TILE)[0] == 128, js(TILE))
        js('ember.scene.travel(ember.scene.world.fires[18])')
        wait_for(page, '!ember.scene.trans')
        time.sleep(0.5)
        check('and travel comes back to the coast', abs(js('ember.scene.player.x>>4') - f['x']) < 2)
        js('ember.scene.save()')
        page.reload()
        booted(page)
        js('ember.scene.begin(ember.scene.saved)')
        wait_for(page, 'ember.scene.started && !ember.scene.trans')
        check('a saved game wakes on the coast', abs(js('ember.scene.player.x>>4') - f['x']) < 2, js(TILE))
        check('exploring: no errors', not errors, errors)


def arena(page, kind, dx):
    """Empties the stone court, and puts the hero in it beside one foe."""
    page.evaluate("""([kind,dx])=>{const G=ember.scene,c=G.world.court,P=G.player,x=c.x*16+8,y=c.y*16+8;G.world.camps.forEach(q=>q.cool=1e9);G.enemies.forEach(e=>e.remove());G.enemies=[];G.tokens=0;G.fx.clear();G.hint=null;
      P.reset();P.teleport(x,y);P.inv=0;G.state.hp=40;G.state.clock=.5;G.snap();window.foe=G.spawn(kind,x+dx,y);foe.set('hunt');foe.notice(P);foe.cool=99}""", [kind, dx])
    time.sleep(0.6)


def foes(url):
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        start(page, url, won=True, tide=True, met=['elder', 'z:The Sunken Coast'])
        both = js("ember.scene.world.camps.slice(226).map(c=>c.kind)")
        for kind in ('shellback', 'octopus'):  # the real camps
            k = js("k=>ember.scene.world.camps.find(c=>c.kind===k)", kind)
            js("([x,y])=>{const G=ember.scene;G.player.inv=1e9;G.player.teleport(...G.standAt(x*16+8,(y+4)*16+8));G.snap()}", [k['x'], k['y']])
            time.sleep(1.6)
            page.screenshot(path=OUT / f'coast-camp-{kind}.png')
            check(f'{kind}: a camp of them lives there', kind in both and js("k=>ember.scene.enemies.some(e=>e.kind===k)", kind), both)
        # Shellback: real sword blows from the front, then from behind, then after its charge.
        arena(page, 'shellback', 26)
        hp = js('foe.hp')
        js("window.felt=[];const hit=foe.hurt.bind(foe);foe.hurt=(...a)=>{const r=hit(...a);felt.push(r);return r};0")
        for i in range(3):  # it backs away between blows, so step up to its face each time
            js("(()=>{const P=ember.scene.player,d=[[0,1],[0,-1],[-1,0],[1,0]][foe.dir];P.teleport(foe.x+d[0]*20,foe.y+d[1]*20);P.dir=[1,0,3,2][foe.dir];P.inv=1e9})()")
            page.keyboard.press('Space')
            time.sleep(0.12)
            if i == 2:
                page.screenshot(path=OUT / 'coast-shell.png')
            time.sleep(0.5)
        check('shellback: three blows from the front reach it and do nothing', js('foe.hp') == hp and js('felt') == [False] * 3, js('[foe.hp,foe.dir,felt]'))
        check('the tip explains it once', 'shell stops blows' in js("ember.scene.hint?.text||''") and 'tip:shell' in js('ember.scene.state.met'), js("ember.scene.hint?.text"))
        js("(()=>{const P=ember.scene.player,d=[[0,1],[0,-1],[-1,0],[1,0]][foe.dir];P.teleport(foe.x-d[0]*20,foe.y-d[1]*20);P.dir=foe.dir})()")
        page.keyboard.press('Space')
        time.sleep(0.25)
        check('shellback: a blow from behind lands', js('foe.hp') < hp, js('[foe.hp,foe.dir]'))
        js("foe.hp=foe.maxHp;foe.cool=0")
        wait_for(page, 'foe.tipped', 15)
        page.screenshot(path=OUT / 'coast-tipped.png')
        check('shellback: it lies on its back after a charge', js('foe.spr.flipY') is True)
        js("(()=>{const P=ember.scene.player,d=[[0,1],[0,-1],[-1,0],[1,0]][foe.dir];P.teleport(foe.x+d[0]*20,foe.y+d[1]*20);P.dir=[1,0,3,2][foe.dir]})()")
        page.keyboard.press('Space')
        time.sleep(0.25)
        check('shellback: then a blow from the front lands', js('foe.hp<foe.maxHp'))
        wait_for(page, '!foe.tipped', 5)
        check('shellback: and it stands up again', js("foe.gone||foe.spr.flipY===false") or page.evaluate("new Promise(r=>setTimeout(()=>r(foe.spr.flipY===false),60))"))
        # Storm Octopus: stand still and get hurt, move away and do not.
        for moves in (False, True):
            arena(page, 'octopus', 90)
            js("foe.cool=0;foe.hp=foe.maxHp=1e6")
            wait_for(page, 'ember.scene.fx.zones.length', 12)
            page.screenshot(path=OUT / 'coast-mark.png')
            if moves:
                page.keyboard.down('ArrowUp')
                time.sleep(0.5)
                page.keyboard.up('ArrowUp')
            js('foe.cool=99')
            wait_for(page, 'ember.scene.fx.pools.length', 5)
            time.sleep(0.5)
            page.screenshot(path=OUT / 'coast-charged.png')
            check('octopus: ' + ('walking away in time costs nothing' if moves else 'standing still hurts'), (js('ember.scene.state.hp') == 40) == moves, js('ember.scene.state.hp'))
        time.sleep(3)
        check('the charged water dries', js('ember.scene.fx.pools.length') == 0)
        kills = js('ember.scene.state.kills')
        js("foe.hp=1;ember.scene.player.teleport(foe.x-18,foe.y);ember.scene.player.dir=3")
        page.keyboard.press('Space')
        time.sleep(0.5)
        check('octopus: it can be beaten, and counts', js('ember.scene.state.kills') == kills + 1)
        check('foes: no errors', not errors, errors)


def phone(url):
    with browser_page(667, 375, locale='fr-FR', device_scale_factor=2, is_mobile=True, has_touch=True) as (page, errors):
        js = page.evaluate
        start(page, url, won=True, tide=True)
        p = js('ember.scene.world.pier')
        go(page, p['x'] + 1, p['y'] + 7)
        time.sleep(0.9)
        page.screenshot(path=OUT / 'coast-phone.png')
        check('phone: the coast has its French name', js("ember.scene.zoneName") == 'The Sunken Coast' and js("import('/src/lang.js').then(L=>L.tr('The Sunken Coast'))") == 'La Côte Engloutie', js('ember.scene.zoneName'))
        arena(page, 'octopus', 80)
        js("foe.cool=0;ember.scene.player.inv=1e9")
        wait_for(page, 'ember.scene.fx.pools.length', 15)
        time.sleep(0.4)
        page.screenshot(path=OUT / 'coast-phone-foe.png')
        check('phone: the tip is in French', "L'eau charg" in js("ember.scene.hint?.text||''"), js("ember.scene.hint?.text"))
        check('phone: no text without a translation', js("import('/src/lang.js').then(L=>[...L.missed])") == [])
        check('phone: no errors', not errors, errors)


WON = dict(won=True, level=13, met=['elder', 'z:The Sunken Coast'])
HELD = "ember.scene.boss.script=(function*(){for(;;)yield})();ember.scene.boss.script.next();ember.scene.boss.calmSea();ember.scene.fx.clearZones()"


def court(page):
    """Steps into the court and waits for the fight."""
    page.evaluate("(()=>{const G=ember.scene,q=G.world.shrines[5];G.player.inv=0;G.state.hp=40;G.state.clock=.5;G.player.teleport(...G.standAt(q.x*16+8,q.y*16+90));G.snap()})()")
    wait_for(page, 'ember.scene.boss?.awake', 10)


def skip(page, done='!ember.ui.modal'):
    """Presses Enter through a dialog."""
    for _ in range(60):
        if page.evaluate(done):
            return True
        page.keyboard.press('Enter')
        time.sleep(0.12)
    return False


# Sends one wave at a hero who stands still, rolls when it is close, or waits in the gap. Returns the hearts lost.
WAVE = """async (how) => { const G=ember.scene,b=G.boss,P=G.player; P.reset(); P.inv=0; G.state.hp=40; let lost=0,was=40; P.teleport(b.cx-70,b.cy+70); b.wave(0,false); const w=b.waves[0]; if(how==='gap')P.teleport(b.cx-70,b.cy+w.gap);
  const key=(t)=>dispatchEvent(new KeyboardEvent(t,{code:'ShiftLeft',key:'Shift',bubbles:true})); let rolled=false; const t0=performance.now();
  while(b.waves.length&&performance.now()-t0<9000){await new Promise(requestAnimationFrame); if(G.state.hp<was)lost+=was-G.state.hp; was=G.state.hp; /* the swamp gift heals, so count the losses only */ if(how==='roll'&&!rolled&&w.wait<=0&&b.cx+w.at>P.x-22){rolled=true;dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowLeft',key:'ArrowLeft',bubbles:true}));key('keydown');setTimeout(()=>{key('keyup');dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowLeft',key:'ArrowLeft',bubbles:true}))},90)}}
  return [lost, b.waves.length] }"""


def queen(url):
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        start(page, url, **{**WON, 'won': False})
        js("(()=>{const G=ember.scene,q=G.world.shrines[5];G.player.inv=1e9;G.player.teleport(...G.standAt(q.x*16+8,q.y*16+90));G.snap()})()")
        time.sleep(1)
        check('before the ending nobody waits in the court', js('!ember.scene.boss'))
        start(page, url, **WON)
        check('the goal names her, and points to her court', 'Tide Queen' in js('ember.scene.objective()') and js('ember.scene.target().id') == 'tide', js('ember.scene.objective()'))
        js("ember.scene.ui.map()")
        time.sleep(0.4)
        page.screenshot(path=OUT / 'queen-map.png')
        js('ember.ui.close()')
        court(page)
        time.sleep(0.9)
        page.screenshot(path=OUT / 'queen-wake.png')
        js('ember.scene.player.inv=1e9')
        wait_for(page, 'ember.scene.boss.waves.some(w=>w.wait<=0&&w.at>-60)', 40)
        page.screenshot(path=OUT / 'queen-wave.png')
        wait_for(page, "ember.scene.boss.anim==='spin'", 40)
        time.sleep(0.3)
        page.screenshot(path=OUT / 'queen-whirl.png')
        wait_for(page, 'ember.scene.fx.zones.length>3', 40)
        time.sleep(0.5)
        page.screenshot(path=OUT / 'queen-spouts.png')
        js('ember.scene.boss.hp=ember.scene.boss.maxHp*.45')
        wait_for(page, 'ember.scene.boss.phase===2&&ember.scene.boss.waves.filter(w=>w.wait<=0).length>1', 60)
        page.screenshot(path=OUT / 'queen-rage.png')
        js(HELD)
        js("(()=>{const G=ember.scene;G.enemies.forEach(e=>e.remove());G.enemies=[];G.shots.forEach(q=>G.give(q.s));G.shots=[];G.boss.hidden=true;G.boss.danger=false;G.boss.x=G.boss.cx+90;G.boss.y=G.boss.cy-70})()")
        js("ember.scene.state.met=ember.scene.state.met.filter(t=>t!=='tip:surge');ember.scene.teach('surge')")
        check('a tip is not used up during the fight', 'tip:surge' not in js('ember.scene.state.met'))
        time.sleep(0.5)
        still, roll, gap = [js(WAVE, how) for how in ('still', 'roll', 'gap')]
        check('a wave hurts a hero who stands in its way', still[0] > 0, still)
        check('a real roll goes straight through it', roll == [0, 0], roll)
        check('the gap is safe', gap == [0, 0], gap)
        js("(()=>{const G=ember.scene,b=G.boss;b.hidden=false;G.player.inv=1e9;b.wave(0,true);b.hurt(1e9,0,0)})()")
        check('the killing blow is saved at once, and stops the sea', js(SAVED + '.tide') is True and js('ember.scene.boss.waves.length') == 0)
        wait_for(page, "ember.ui.modal?.type==='dialog'", 20)
        time.sleep(0.6)
        page.screenshot(path=OUT / 'queen-gift.png')
        check('her gift is shown, and no flame is added', js('ember.ui.modal.name') == 'Undertow' and len(js('ember.scene.state.embers')) == 4, js('ember.ui.modal.name'))
        skip(page)
        wait_for(page, "ember.scene.state.goals.includes('tide')", 15)
        check('the achievement is earned', True)
        js('ember.scene.save()')
        page.reload()
        booted(page)
        js('ember.scene.begin(ember.scene.saved)')
        wait_for(page, 'ember.scene.started && !ember.scene.trans')
        js("(()=>{const G=ember.scene,q=G.world.shrines[5];G.player.teleport(q.x*16+8,q.y*16+12);G.snap()})()")
        wait_for(page, "ember.scene.prompt?.text==='Fight again'", 15)
        check('after a reload she stays beaten, and can be called back', js('!ember.scene.boss'))
        page.keyboard.press('e')
        wait_for(page, "ember.ui.modal?.items?.[0].label==='Fight again'", 5)
        page.keyboard.press('Enter')
        wait_for(page, '!ember.scene.trans&&ember.scene.boss?.awake', 15)
        js("ember.scene.player.inv=1e9;ember.scene.boss.hurt(1e9,0,0)")
        wait_for(page, '!ember.scene.boss', 15)
        check('the rematch is won and remembered', js(SAVED + '.again.tide.n') == 1, js(SAVED + '.again'))
        check('queen: no errors', not errors, errors)


def bottles(url):
    with browser_page(1366, 768, locale='en-US') as (page, errors):
        js = page.evaluate
        start(page, url, **WON)
        js('ember.scene.world.camps.forEach(c=>c.cool=1e9)')
        brine, places = js('ember.scene.world.npcs[6]'), js('ember.scene.world.bottles')
        go(page, places[0]['x'], places[0]['y'])
        check('no bottle is seen before the task', js("!ember.scene.bottles[0].s.visible&&ember.scene.prompt?.text!=='Pick up'"))
        go(page, brine['x'], brine['y'] + 1)
        page.screenshot(path=OUT / 'brine.png')
        wait_for(page, "ember.scene.prompt?.text==='Talk'", 5)
        page.keyboard.press('e')
        time.sleep(1)
        page.screenshot(path=OUT / 'brine-talk.png')
        skip(page)
        check('Old Brine gives the task', js("ember.scene.state.quests.bottles?.done") is False and 'Three Bottles 0/3' in js('ember.scene.objective()'), js('ember.scene.objective()'))
        for i, q in enumerate(places):
            go(page, q['x'], q['y'])
            page.screenshot(path=OUT / f'bottle-{i}.png')
            wait_for(page, "ember.scene.prompt?.text==='Pick up'", 5)
            page.keyboard.press('e')
            time.sleep(1.6)
            page.screenshot(path=OUT / f'letter-{i}.png')
            check(f'bottle {i + 1}: picked up and saved', len(js(SAVED + '.bottles')) == i + 1 and js('ember.ui.modal.name') == f'Letter {i + 1} of 3', js('ember.ui.modal?.name'))
            skip(page)
        coins = js('ember.scene.state.coins')
        go(page, brine['x'], brine['y'] + 1)
        wait_for(page, "ember.scene.prompt?.text==='Talk'", 5)
        page.keyboard.press('e')
        time.sleep(0.4)
        skip(page, "ember.scene.state.quests.bottles.done")
        time.sleep(0.5)
        page.screenshot(path=OUT / 'brine-thanks.png')
        check('the letters are paid for', js('ember.scene.state.coins') == coins + 200, js('ember.scene.state.coins'))
        wait_for(page, "ember.scene.state.goals.includes('bottles')", 10)
        js('ember.scene.goalsMenu(()=>ember.ui.close())')
        time.sleep(0.3)
        check('the achievements page counts eighteen now', js('ember.ui.modal.title').endswith('/18') and js('ember.ui.modal.items.length') == 19, js('ember.ui.modal.title'))
        check('bottles: no errors', not errors, errors)


def queenphone(url):
    with browser_page(667, 375, locale='fr-FR', device_scale_factor=2, is_mobile=True, has_touch=True) as (page, errors):
        js = page.evaluate
        start(page, url, **WON)
        js("import('/src/lang.js').then(L=>{L.missed.clear()})")
        js('ember.scene.world.camps.forEach(c=>c.cool=1e9)')
        brine, first = js('ember.scene.world.npcs[6]'), js('ember.scene.world.bottles[0]')
        go(page, brine['x'], brine['y'] + 1)
        wait_for(page, 'ember.scene.prompt', 5)
        page.keyboard.press('e')
        time.sleep(1.4)
        page.screenshot(path=OUT / 'brine-phone.png')
        skip(page)
        go(page, first['x'], first['y'])
        wait_for(page, "ember.scene.prompt?.text==='Ramasser'", 5)
        page.keyboard.press('e')
        time.sleep(1.6)
        page.screenshot(path=OUT / 'letter-phone.png')
        check('phone: a letter in French', js('ember.ui.modal.name') == 'Lettre 1 sur 3', js('ember.ui.modal.name'))
        skip(page)
        court(page)
        js('ember.scene.player.inv=1e9')
        wait_for(page, 'ember.scene.boss.waves.some(w=>w.wait<=0&&w.at>-50)', 40)
        page.screenshot(path=OUT / 'queen-phone.png')
        js('ember.scene.boss.hurt(1e9,0,0)')
        wait_for(page, "ember.ui.modal?.type==='dialog'", 20)
        time.sleep(1.4)
        page.screenshot(path=OUT / 'queen-phone-gift.png')
        check('phone: her gift in French', js('ember.ui.modal.name') == 'Lame de Fond', js('ember.ui.modal.name'))
        check('phone: no text without a translation', js("import('/src/lang.js').then(L=>[...L.missed])") == [], js("import('/src/lang.js').then(L=>[...L.missed])"))
        check('queen on a phone: no errors', not errors, errors)


PARTS = dict(pc=story, walk=explore, foes=foes, queen=queen, bottles=bottles, phone=phone, queenphone=queenphone)
only = sys.argv[1] if len(sys.argv) > 1 else ''
with local_server(5330 + (list(PARTS).index(only) if only else 0)) as url:
    for name, part in PARTS.items():
        if only in ('', name):
            part(url)
print('All coast checks passed.' if not bad else f'{len(bad)} FAILED: {bad}')
raise SystemExit(bool(bad))
