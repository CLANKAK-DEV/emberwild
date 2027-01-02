"""Opens every screen in French, on a computer and on a small simulated phone. Reports text with no translation and text
that leaves the screen. Pictures go to tools/v/.

python tools/browser/language.py [pc|phone]
"""
import sys
import time

from play import ROOT, booted, browser_page, local_server, wait_for

OUT = ROOT / 'tools' / 'v'
OUT.mkdir(parents=True, exist_ok=True)
MOST = "s.embers=['forest','snow','desert','swamp'];"
SCREENS = {
    'title': 'G.titleMenu()', 'settings': 'G.settingsMenu(()=>{})', 'controls': 'G.controls(()=>{})', 'files': 'G.filesMenu(()=>{})', 'goals': 'G.goalsMenu(()=>{})', 'pause': "s.quests={horns:{n:2,done:false},petals:{n:0,done:false},cat:{n:0,done:false}};G.pauseMenu()",
    'map': 'u.map()', 'travel': 'u.map({travel:true,sel:1})', 'rest': 'G.rest(G.world.fires[0])', 'rest, one fire': 's.fires=[0];G.rest(G.world.fires[1])',
    'elder first': 'T.elder(G)', 'elder start': "s.met=['elder'];T.elder(G)", 'elder middle': "s.met=['elder'];s.embers=['snow'];T.elder(G)", 'elder four': f"s.met=['elder'];{MOST}T.elder(G)", 'elder king': "s.met=['elder'];s.king=true;T.elder(G)", 'elder won': "s.met=['elder'];s.won=true;T.elder(G)",
    'smith first': 'T.smith(G)', 'forge': "s.met=['smith'];T.smith(G)", 'forge rich': "s.met=['smith'];s.ore=99;s.coins=999;s.sword=2;T.smith(G)", 'forge last': "s.met=['smith'];s.sword=3;T.smith(G)", 'merchant first': 'T.merchant(G)', 'shop': "s.met=['merchant'];T.merchant(G)", 'shop rich': "s.met=['merchant'];s.coins=9999;s.potions=3;s.bought={chart:1};T.merchant(G)",
    **{f'{who} {state}': f"s.quests={{{quest}:{{n:{n},done:{done}}}}};s.petals={n};T.{who}(G)" for who, quest in (('captain', 'horns'), ('herbalist', 'petals'), ('child', 'cat')) for state, n, done in (('wait', 0, 'false'), ('ready', 6 if quest != 'cat' else 1, 'false'), ('after', 0, 'true'))},
    'fish book': "s.won=s.king=true;everyFish();G.fishBook(()=>{})", 'cook': "s.won=s.king=true;everyFish();s.meal={id:'eel',t:99};G.cookMenu(G.world.fires[0])", 'stall': "s.met=['merchant'];s.won=s.king=true;everyFish();T.merchant(G);u.modal.items[4].pick()",
    'captain new': 'T.captain(G)', 'herbalist new': 'T.herbalist(G)', 'child new': 'T.child(G)', 'cat': "s.quests={cat:{n:1,done:true}};G.petCat()", 'cat found': "G.petCat()",
}
EVENTS = {
    'level': 'G.levelUp()', 'goal': "s.embers=['snow'];s.clean=true;G.award()", 'goals': 'Object.assign(s,{level:12,sword:3,kills:200});G.award()', 'gift': "G.boss=null;G.bossDown('desert',G.player)", 'king': "G.boss=null;G.bossDown('ash',G.player)", 'fire': 'G.kindle({id:3,x:G.player.x,y:G.player.y},G.world.fires[3])', 'chest': 'G.openChest(G.world.chests[0])', 'heart': 'G.openChest(G.world.chests[3])',
}
PAGES = "(()=>{const u=ember.ui,m=u.modal;if(!m||m.type!=='dialog')return m?1:0;m.n=999;if(m.i<m.pages.length-1){m.i++;m.n=999;return 2}return 1})()"
SPY = """async()=>{const u=ember.ui,was=u.text.bind(u);window.L=await import('/src/lang.js');const F=(await import('/src/rules/fish.js')).FISH;window.everyFish=()=>{const s=ember.scene.state;s.fish=Object.fromEntries(F.map(f=>[f.id,99]));s.basket={...s.fish}};window.T=(await import('/src/content.js')).TALK;window.out=new Set();
u.text=(s,x,y,c,o={})=>{const w=u.width(s)*(o.scale||1),a=o.align==='center'?x-w/2:o.align==='right'?x-w:x;if(u.g===u.cv.getContext('2d')&&(a<-1||a+w>u.w+1||y<-2||y>u.h-6)&&String(s).trim())out.add(String(s));return was(s,x,y,c,o)}}"""
bad = []


def check(name, ok, seen=''):
    print('ok  ' if ok else 'FAIL', name, '' if ok else seen)
    if not ok:
        bad.append(name)


def tour(url, name, size, **options):
    with browser_page(*size, locale='fr-FR', **options) as (page, errors):
        js = page.evaluate
        page.goto(url + '?debug')
        booted(page)
        check(f'{name}: a French browser starts in French', js("document.documentElement.lang") == 'fr' and js("ember.ui.modal.items[0].label") == 'Nouvelle partie')
        js(SPY)
        js("ember.scene.begin(Object.assign(ember.scene.state,{coins:345,ore:4,level:6,fires:[0,1,2,3]}))")
        wait_for(page, 'ember.scene.started && !ember.scene.trans')
        js("window.base=JSON.stringify(ember.scene.state)")
        shots = {'title', 'settings', 'controls', 'files', 'pause', 'map', 'travel', 'rest', 'elder first', 'forge', 'shop', 'captain new', 'smith first'}
        for key, code in SCREENS.items():
            js("code=>{const G=ember.scene,u=ember.ui,s=G.state;u.close();u.toasts=[];u.banner=null;G.hint=null;Object.assign(s,JSON.parse(base));G.started=code!=='G.titleMenu()';G.enemies.forEach(e=>e.hp=e.maxHp);G.player.calm=9;eval(code);if(u.modal?.type==='dialog')u.modal.n=999}", code)
            for _ in range(8):
                time.sleep(0.05)
                if key in shots:
                    page.screenshot(path=OUT / f'fr-{name}-{key.replace(" ", "-")}.png')
                    shots.discard(key)
                if js("(()=>{const u=ember.ui,m=u.modal;if(m?.type==='menu'&&m.sel<m.items.length-1){m.sel++;return true}return false})()"):
                    continue
                if js(PAGES) != 2:
                    break
            js("(()=>{const m=ember.ui.modal;if(m?.type==='dialog'&&m.done){ember.ui.close();m.done()}})()")
            time.sleep(0.05)
        js("ember.scene.started=true")
        for key, code in EVENTS.items():
            js("code=>{const G=ember.scene,u=ember.ui,s=G.state;u.close();u.toasts=[];u.banner=null;Object.assign(s,JSON.parse(base));eval(code)}", code)
            time.sleep(0.45)
            if key in ('gift', 'heart'):
                page.screenshot(path=OUT / f'fr-{name}-{key}.png')
            time.sleep(2.6 if key in ('gift', 'king') else 0.1)
            while js(PAGES) == 2:
                time.sleep(0.05)
            js("ember.ui.close();ember.scene.jobs=[]")
        js("""(()=>{const G=ember.scene,u=ember.ui;u.close();G.hint={text:L.tr('Shift to roll through danger'),t:3};G.prompt={x:G.player.x,y:G.player.y-20,text:L.tr('Give back the flame'),act(){}};})()""")
        for who in ('forest', 'snow', 'desert', 'swamp', 'ash'):
            js("id=>ember.ui.title(L.tr(B[id].name),L.tr(B[id].title))" if js("!!window.B") else "async id=>{window.B=(await import('/src/rules/state.js')).BOSSES;ember.ui.title(L.tr(B[id].name),L.tr(B[id].title))}", who)
            time.sleep(0.3)
        page.screenshot(path=OUT / f'fr-{name}-banner.png')
        check(f'{name}: no text without a translation', js('[...L.missed]') == [], js('[...L.missed]'))
        check(f'{name}: no text leaves the screen', js('[...out]') == [], js('[...out]'))
        # Changing the language inside Settings, and keeping it after a reload.
        js("Object.assign(ember.scene.state,JSON.parse(base));ember.ui.title(L.tr('Hearthvale'));ember.ui.toast('x');ember.scene.settingsMenu(()=>ember.scene.pauseMenu());ember.ui.modal.items[0].adjust()")
        check(f'{name}: no old French notice is left', js("!ember.ui.banner && !ember.ui.toasts.length && !ember.scene.hint"))
        check(f'{name}: Settings changes to English at once', js("ember.ui.modal.title") == 'Settings' and js("document.documentElement.lang") == 'en' and js("document.querySelector('#turn p').textContent").startswith('Turn your phone'))
        page.reload()
        booted(page)
        check(f'{name}: the choice is kept', js("document.documentElement.lang") == 'en' and js("JSON.parse(localStorage.getItem('emberwild.settings')).lang") == 'en')
        check(f'{name}: no errors', not errors, errors)


only = sys.argv[1] if len(sys.argv) > 1 else ''
with local_server(5312 if only == 'phone' else 5311) as url:
    if only != 'phone':
        tour(url, 'pc', (1366, 768))
    if only != 'pc':
        tour(url, 'phone', (667, 375), device_scale_factor=2, is_mobile=True, has_touch=True)
print('All language checks passed.' if not bad else f'{len(bad)} FAILED: {bad}')
raise SystemExit(bool(bad))
