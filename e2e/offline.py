# 圏外でも開けるか：SDK だけ偽物にした写しで、いったん開いてからサーバーを止めて開き直す
import http.server,threading,functools,tempfile,pathlib,re,sys
from playwright.sync_api import sync_playwright
from demo import demo
T=demo(pathlib.Path(tempfile.mkdtemp())/'app'); h=(T/'index.html').read_text(); (T/'index.html').write_text(re.sub(r'<link rel="(stylesheet|preconnect)" href="https.*?>','',h))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
def serve(port=0): v=http.server.ThreadingHTTPServer(('127.0.0.1',port),functools.partial(H,directory=str(T))); threading.Thread(target=v.serve_forever,daemon=True).start(); return v
v=serve(); port=v.server_address[1]; U=f'http://localhost:{port}/'; bad=0
def ok(c,l):
    global bad
    print('OK' if c else 'NG',l); bad+=not c
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--disable-background-networking']); c=b.new_context(viewport={'width':390,'height':844}); p=c.new_page(); p.goto(U); p.wait_for_selector('.nav'); p.wait_for_function('()=>navigator.serviceWorker.controller',timeout=20000); p.wait_for_timeout(500); p.reload(); p.wait_for_selector('.food'); p.wait_for_timeout(800)
    v.shutdown(); v.server_close(); p.goto(U); p.wait_for_selector('.food',timeout=8000); p.wait_for_timeout(600); ok(p.locator('.food').count()>10,'サーバーを止めても開ける'); ok(p.evaluate("()=>[...document.querySelectorAll('.bay .pic img')].slice(0,6).every(i=>i.complete&&i.naturalWidth>0)"),'一度見た食品の絵も出る')
    # 新しい版：中身を変えて版番号を上げると、次に開いたときに切り替わる
    a=(T/'js/ui/shop.js'); a.write_text(a.read_text().replace('買い物メモ" /><main>','買い物メモ2" /><main>')); w=(T/'firebase-messaging-sw.js').read_text(); (T/'firebase-messaging-sw.js').write_text(re.sub(r'const VERSION = ".*?"','const VERSION = "next"',w)); v=serve(port); p.goto(U); p.wait_for_selector('.nav'); p.evaluate('async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update()}'); p.wait_for_timeout(2500); p.goto(U); p.wait_for_selector('.nav'); p.locator('.nav .tab',has_text='買い物').click(); p.wait_for_timeout(300); ok('買い物メモ2' in p.locator('.head').inner_text(),'新しい版に入れ替わる'); ks=p.evaluate('()=>caches.keys()'); ok([k for k in ks if k.startswith('app-')]==['app-next'],f'古い版は消える {ks}'); b.close()
# 通知が使えないブラウザ（iPhone の Safari のタブなど）でも、圏外の係だけは動くか
T=demo(pathlib.Path(tempfile.mkdtemp())/'app'); (T/'js/vendor/firebase/firebase-messaging-compat.js').write_text('throw new Error("このブラウザでは通知が使えません");'); h=(T/'index.html').read_text(); (T/'index.html').write_text(re.sub(r'<link rel="(stylesheet|preconnect)" href="https.*?>','',h)); v=serve(); U=f'http://localhost:{v.server_address[1]}/'
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--disable-background-networking']); p=b.new_page(); p.goto(U); p.wait_for_selector('.nav')
    try: p.wait_for_function('()=>navigator.serviceWorker.controller',timeout=8000); v.shutdown(); v.server_close(); p.goto(U); p.wait_for_selector('.food',timeout=8000); ok(True,'通知が使えないブラウザでも圏外で開ける')
    except Exception as e: ok(False,f'通知が使えないブラウザでも圏外で開ける {str(e)[:60]}')
    b.close()
# 本物の部品（偽物に替えない）で、外に一切つながらなくても画面が出るか
from lib import BASE
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--disable-background-networking']); c=b.new_context(viewport={'width':390,'height':844},service_workers='block'); e=[]; c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE) else r.abort()); p=c.new_page(); p.on('pageerror',lambda x:e.append(str(x)))
    p.goto(BASE); p.wait_for_selector('input[type=password]',timeout=15000); ok(p.get_by_role('button',name='ログイン').is_visible() and not e,f'本物の部品だけで、圏外でもログイン画面が出る {e[:2]}'); 
    # 利用確認（App Check）の部品が読み込めないとき、SDK まかせだと永久に待って同期も止まる
    p=c.new_page(); p.goto(BASE); p.wait_for_selector('input[type=password]')
    r=p.evaluate("async()=>{const m=await import('/js/store.js'),t=Date.now();return Promise.race([m.proof().then(()=>[0,'取れた'],e=>[Date.now()-t,String(e)]),new Promise(k=>setTimeout(()=>k([99999,'返ってこない']),14000))])}")
    ok(5000<r[0]<12000,f'利用確認が取れなくても待ち続けない {r}')
    # 電波はあるのに文字のサーバーが返事をしない（電車の中など）
    c=b.new_context(viewport={'width':390,'height':844},service_workers='block'); held=[]; c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE) else held.append(r) if 'fonts.' in r.request.url else r.abort()); p=c.new_page()
    try: p.goto(BASE,wait_until='commit'); p.wait_for_selector('input[type=password]',timeout=6000); ok(True,'文字のサーバーが返事をしなくても画面が出る')
    except Exception: ok(False,'文字のサーバーが返事をしなくても画面が出る')
    [r.abort() for r in held]; p.wait_for_timeout(200); b.close()
sys.exit(bad)
