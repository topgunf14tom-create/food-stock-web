# 画面の通し確認の土台。python3 e2e/run.py（Playwright と Chrome、フォント @fontsource が要る）
import http.server,threading,functools,os,re,io,pathlib
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]; FONTS=os.environ.get('FONTS','/home/claude/design/node_modules/@fontsource'); OUT=pathlib.Path(os.environ.get('OUT','/tmp/shots')); OUT.mkdir(exist_ok=True,parents=True)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def end_headers(self): self.send_header('Cache-Control','no-store'); super().end_headers()
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(ROOT))); threading.Thread(target=srv.serve_forever,daemon=True).start(); BASE=f'http://127.0.0.1:{srv.server_address[1]}/'
fake=(ROOT/'e2e/fake-firebase.js').read_text(); seed=(ROOT/'e2e/seed.js').read_text()
def css():
    out=''
    for fam,wts in (('klee-one',(600,)),('zen-kaku-gothic-new',(500,700,900))):
        for w in wts: out+=(pathlib.Path(FONTS)/fam/f'{w}.css').read_text().replace('./files/',f'https://fonts.gstatic.com/local/{fam}/')
    return out
FCSS=css() if os.path.isdir(FONTS) else ''
def route(r):
    u=r.request.url
    if '/vendor/firebase/' in u: return r.fulfill(status=200,content_type='text/javascript',body=fake if not hasattr(route,'mod') else route.mod,headers={'Access-Control-Allow-Origin':'*'})
    if u.startswith(BASE): return r.continue_()
    if 'fonts.googleapis.com' in u: return r.fulfill(status=200,content_type='text/css',body=FCSS)
    m=re.match(r'https://fonts\.gstatic\.com/local/([\w-]+)/(.+)$',u)
    if m: return r.fulfill(status=200,path=f'{FONTS}/{m[1]}/files/{m[2]}',headers={'Access-Control-Allow-Origin':'*'})
    if 'open-meteo' in u: return r.fulfill(status=200,content_type='application/json',body='{"daily":{"temperature_2m_max":[8],"precipitation_sum":[0]}}')
    return r.abort()
# SDK は6つのファイルに分かれているが、中身は1つの偽物にする
route.mod='export * from "/__fake.js";'
class App:
    def __init__(s,pw,flags='',w=390,h=844,scale=2,dark=False,offline=False):
        s.b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--force-color-profile=srgb','--disable-background-networking','--disable-sync','--disable-component-update','--no-first-run']); s.c=s.b.new_context(viewport={'width':w,'height':h},device_scale_factor=scale,has_touch=True,is_mobile=True,color_scheme='dark' if dark else 'light',locale='ja-JP',timezone_id='Asia/Tokyo'); s.c.route('**/*',route); s.c.route('**/__fake.js',lambda r:r.fulfill(status=200,content_type='text/javascript',body=fake,headers={'Access-Control-Allow-Origin':'*'})); s.p=s.c.new_page(); s.err=[]
        s.p.on('console',lambda m:s.err.append(m.text) if m.type=='error' else None); s.p.on('pageerror',lambda e:s.err.append('uncaught '+str(e.stack or e)[:600])); s.p.add_init_script(flags+';'+seed); s.p.goto(BASE); s.p.wait_for_selector('.nav, .sheetpaper',timeout=15000); s.p.evaluate('document.fonts.ready'); s.p.wait_for_timeout(700)
    def shot(s,name,full=False): s.p.wait_for_timeout(260); s.p.screenshot(path=str(OUT/f'{name}.png'),full_page=full); return s
    def tap(s,text,n=0,exact=False): s.p.get_by_role('button',name=text,exact=exact).nth(n).click(); s.p.wait_for_timeout(120); return s
    def tab(s,t): s.p.locator('.nav .tab',has_text=t).click(); s.p.wait_for_timeout(160); return s
    def db(s,path): return s.p.evaluate('(p)=>window.__db.get(p)',path)
    def find(s,col,name): return s.p.evaluate('([c,n])=>[...window.__db].filter(([k,v])=>k.startsWith(c+"/")&&(v.name===n||v.title===n)).map(([k,v])=>({id:k,...v}))',[col,name])
    def end(s): s.b.close(); return s.err
