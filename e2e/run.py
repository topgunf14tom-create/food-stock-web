# 画面の通し確認：python3 e2e/run.py
import sys
from lib import *
bad=[]; n=0
def ok(c,label):
    global n; n+=1
    if not c: bad.append(label); print('NG',label)
def errs(a,label): e=[x for x in a.end() if '404' not in x and 'ERR_FAILED' not in x]; ok(not e,f'{label}：エラーなし {e[:2]}')
YMD="(n)=>new Date(Date.now()+9*36e5+n*864e5).toISOString().slice(0,10)"
def pick(p,b,k=1):
    f=OUT/'_in.png'
    if not f.exists():
        from PIL import Image; Image.new('RGB',(60,40),'#ccc').save(f)
    with p.expect_file_chooser() as fc: b.click()
    fc.value.set_files([str(f)]*k)
def hit(p,sel): # その場所を押したら、本当にその部品に当たるか（上に何か重なっていないか）
    return p.evaluate("(s)=>{const e=document.querySelector(s);e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e.contains(h)}",sel)
with sync_playwright() as pw:
    # ---- 在庫 ----
    a=App(pw); p=a.p; d=lambda k:p.evaluate(YMD,k)
    p.locator('.nav .add').click(); p.get_by_placeholder('品名を書いて入れる').fill('ブロッコリー'); a.tap('ブロッコリーを入れる'); r=a.find('fridges/f1/items','ブロッコリー')
    ok(len(r)==1 and r[0]['expiry']==d(5) and r[0]['storage']=='fridge' and r[0]['status']=='active','名前で入れると目安の期限が付く'); a.tap('元に戻す'); ok(not a.find('fridges/f1/items','ブロッコリー'),'入れたあと元に戻せる'); p.go_back(); p.wait_for_timeout(200)
    def item(name): p.locator(f'.food[aria-label^="{name} "]').first.click(); p.wait_for_selector('.sheet')
    get=lambda name:a.find('fridges/f1/items',name)[0]
    item('ほうれん草'); a.tap('1日遅く'); a.tap('1日遅く'); a.tap('1日遅く'); ok(get('ほうれん草')['expiry']==d(2),'完了を押すまでは保存しない'); p.locator('.sheet .done').click(); p.wait_for_timeout(250); g=get('ほうれん草'); ok(g['expiry']==d(5) and g['manual'],'ダイヤルで直した期限が保存される')
    L=a.db('fridges/f1').get('learn',{}); ok(list(L.values())==[{'d':8,'n':1}],f'直した日数を覚える {L}')
    item('鮭'); a.tap('冷凍した'); g=get('鮭'); ok(g['storage']=='freezer' and g['expiry']==d(30),'冷凍すると期限が延びる'); a.tap('元に戻す'); g=get('鮭'); ok(g['storage']=='fridge' and g['expiry']==d(2),'冷凍を元に戻せる')
    item('ヨーグルト'); a.tap('開封した',exact=True); g=get('ヨーグルト'); ok(g['opened'] and g['expiry']==d(3),f"開封すると短くなる {g['expiry']}"); a.tap('開封ずみ'); g=get('ヨーグルト'); ok(not g['opened'] and g['expiry']==d(4),'開封の押し間違いを戻せる'); a.tap('少し'); ok(get('ヨーグルト')['remaining']==.25,'残りを変えられる'); a.tap('使い切った'); ok(get('ヨーグルト')['status']=='used','使い切りにできる'); a.tap('元に戻す'); g=get('ヨーグルト'); ok(g['status']=='active' and g['remaining']==.25,'使い切りを元に戻せる')
    a.tap('備蓄の棚'); p.locator('.full .food[aria-label^="さば缶"]').click(); a.tap('1つ使った'); g=get('さば缶'); ok(g['qty']==5 and any(x['reason']=='reserve' for x in a.find('fridges/f1/shopping','さば缶')),'備蓄を1つ使うと数が減り、メモに書かれる')
    # 備蓄に移すと冷蔵庫の棚から外れる
    p.go_back(); p.wait_for_timeout(200); ok(p.locator('.full').count()==0,'戻るで1枚ずつ閉じる')
    errs(a,'在庫')
    # ---- 写真 ----
    a=App(pw); p=a.p; p.locator('.nav .add').click(); pick(p,p.get_by_role('button',name='期限をまとめて撮る')); p.wait_for_selector('text=読み取った物'); a.tap('ヨーグルトを入れない'); a.tap('3品を入れる'); p.wait_for_timeout(300); m=[x for x in a.find('fridges/f1/items','牛乳') if x['source']=='date']; ok(m and m[0]['expiry']==d(9) and m[0]['printed'] and not m[0]['manual'],'印字の期限で入る'); h=a.find('fridges/f1/items','ロースハム'); ok(h and h[0]['expiry']==d(7) and not h[0].get('printed'),'読めない期限は目安で入る'); ok(not [x for x in a.find('fridges/f1/items','ヨーグルト') if x['source']=='date'],'外した物は入らない')
    p.locator('.nav .add').click(); p.get_by_role('button',name='冷蔵庫の中を撮って').click(); pick(p,p.get_by_role('button',name='冷蔵室')); p.wait_for_selector('text=写っていなかった物'); names=p.locator('.full input[aria-label="品名"]').evaluate_all('l=>l.map(e=>e.value)'); ok('卵' not in names and '豚肉' not in names and 'レタス' in names,f'在庫にある物は足さない {names}'); a.tap('トマト',exact=True); p.locator('.full .cta').last.click(); p.wait_for_timeout(300); ok(get('トマト')['status']=='used','写っていない物を使い切りにできる'); errs(a,'写真')
    # ---- 買い物 ----
    a=App(pw); p=a.p; a.tab('買い物'); w=p.get_by_placeholder('買う物を書く'); w.fill('りんご、食器用洗剤、シャンプー'); w.press('Enter'); p.wait_for_timeout(200); ok(a.find('fridges/f1/shopping','りんご')[0]['kind']=='food' and a.find('fridges/f1/shopping','シャンプー')[0]['kind']=='daily' and len(a.find('fridges/f1/shopping','食器用洗剤'))==1,'読点で区切って書ける。日用品を分け、同じ物は増やさない')
    ok(a.find('fridges/f1/shopping','トイレットペーパー')[0]['reason']=='daily','家計簿の日用品から切れそうな物を書く')
    w.fill('みかん'); w.press('Enter'); p.wait_for_timeout(200); ok(p.locator('.toast').count()==1 and hit(p,'.mode button') and hit(p,'.write input'),'書いたあとのお知らせが、ボタンと入力欄を隠さない'); a.tap('元に戻す')
    a.tap('りんごを買った'); a.tap('シャンプーを買った'); ok('食品2品' in p.locator('.mode').inner_text(),'終えるボタンに品数が出る'); a.tap('買い物を終える'); p.wait_for_timeout(200); g=get('りんご'); ok(g['pendingReceipt'] and g['source']=='shopping' and len(a.find('fridges/f1/items','玉ねぎ'))>=2 and not a.find('fridges/f1/items','シャンプー') and not a.find('fridges/f1/shopping','シャンプー'),'終えると食品だけ在庫に入る'); a.tap('元に戻す'); ok(not a.find('fridges/f1/items','りんご') and a.find('fridges/f1/shopping','りんご'),'買い物を元に戻せる')
    p.locator('.line .t',has_text='トイレットペーパー').click(); a.tap('消す',exact=True); s=a.db('fridges/f1')['snooze']; ok(list(s.values())==[d(7)],f'消した物は7日間書かない {s}'); errs(a,'買い物')
    # ---- レシピ ----
    a=App(pw); p=a.p; a.tab('レシピ'); p.locator('.dine .p').nth(1).get_by_role('button',name='いらない').click(); p.wait_for_timeout(150); ok(a.db('fridges/f1/dinners/'+d(0))['ans']=={'u2':'skip'},'夕飯の答えが残る'); a.tap('料理を3つ考える'); p.wait_for_selector('text=作り方を見る'); q=p.evaluate('()=>window.__asked[0]'); ok('1人分で3件' in q['prompt'] and '家にある調味料：塩' in q['prompt'] and '使える道具：フライパン' in q['prompt'] and 'セロリ' in q['prompt'] and '寒い' in q['prompt'] and '円' in q['prompt'] and '天然水' not in q['prompt'],'人数・調味料・道具・苦手・天気・予算が伝わる。備蓄は使わない')
    p.locator('.card').first.click(); p.wait_for_timeout(200); ok('ホイル焼き' in p.locator('.txt h2').first.inner_text(),'別の案を選べる'); a.tap('作り方を見る'); a.tap('買い物メモに書く'); a.tap('レシピ帳に入れる'); ok(len(a.find('fridges/f1/recipes','鮭としめじのホイル焼き'))==1,'レシピ帳に入る'); p.go_back(); p.wait_for_timeout(200); a.tap('レシピ帳'); ok(p.locator('.card').count()==4,'レシピ帳で見返せる')
    pick(p,p.get_by_role('button',name='スクショからレシピを入れる'),2); p.wait_for_selector('text=豚バラ大根'); q=p.evaluate('()=>window.__asked.at(-1)'); ok(q['images']==2,'画像を2枚まとめて読む'); ok('オイスターソース' in p.locator('.ing').inner_text() and '買い足す' in p.locator('.ing').inner_text(),'足りない材料が分かる'); a.tap('買い物メモに書く'); ok(a.find('fridges/f1/shopping','大根') and a.find('fridges/f1/shopping','オイスターソース') and not a.find('fridges/f1/shopping','豚バラ'),'足りない物だけメモに書く'); p.go_back(); p.wait_for_timeout(200)
    a.tap('1週間'); a.tap('5日'); a.tap('5日分の献立を考える'); p.wait_for_selector('text=この献立に決めて'); q=p.evaluate('()=>window.__asked.at(-1).prompt'); ok('合計5件' in q and 'は1人分' in q,'日ごとの人数で献立を頼む'); a.tap('この献立に決めて'); p.wait_for_timeout(250); P=a.db('fridges/f1/plans/'+d(0)); ok(len(P['days'])==5 and P['days'][0]['recipe']['steps'] and '献立を作り直す' in p.locator('main').inner_text(),'献立を保存し、見返せる'); p.locator('.day').first.click(); ok(p.get_by_role('button',name='作りながら見る').count()==1,'献立から作り方を開ける')
    a.tap('作りながら見る'); a.tap('次へ'); a.tap('5分をはかる'); ok('5:00' in p.locator('.timer').inner_text() or '4:59' in p.locator('.timer').inner_text(),'タイマーが動く'); a.tap('次へ'); a.tap('できた'); p.locator('.sheet .row',has_text='牛乳').get_by_role('button',name='半分').click(); pick(p,p.get_by_role('button',name='料理の写真を付ける')); a.tap('記録する'); p.wait_for_timeout(400); ok(p.locator('.full,.sheet').count()==0,'記録すると一覧に戻る'); ok(get('鶏むね肉')['status']=='used' and get('牛乳')['status']=='used','使った分だけ在庫が減る'); M=[x for x in a.find('fridges/f1/meals','鶏むね肉とほうれん草のクリーム煮')]; ok(M and M[0]['photo'],'料理の写真が残る'); a.tab('記録'); ok(p.locator('.print').count()==5,'記録に並ぶ'); p.locator('.print .heart').first.click(); p.wait_for_timeout(150); ok(a.find('fridges/f1/meals','鶏むね肉とほうれん草のクリーム煮')[0]['again'].get('u1') is True,'また作りたいを付けられる'); errs(a,'レシピ')
    # ---- AI の失敗 ----
    a=App(pw,"window.__fail=(m)=>m==='gemini-3.8-flash'?Object.assign(new Error('model not found'),{customErrorData:{status:404}}):null"); p=a.p; a.tab('レシピ'); a.tap('料理を3つ考える'); p.wait_for_selector('text=作り方を見る'); ok(p.evaluate('()=>window.__asked.map(x=>x.model)')[-1]=='gemini-3.6-flash','1つ目のモデルが無くても次で動く'); a.end()
    a=App(pw,"window.__fail=()=>Object.assign(new Error('RESOURCE_EXHAUSTED quota'),{customErrorData:{status:429}})"); p=a.p; a.tab('レシピ'); a.tap('料理を3つ考える'); p.wait_for_timeout(500); ok('無料分を使い切りました' in p.locator('.toast').inner_text(),'無料枠が終わったら分かる言葉で出す'); a.end()
    a=App(pw,"window.__answer0=1"); p=a.p; p.evaluate("()=>{window.__answer=async()=>'こわれた答え'}"); a.tab('レシピ'); a.tap('料理を3つ考える'); p.wait_for_timeout(400); ok('考えられませんでした' in p.locator('.toast').inner_text(),'AIの答えが壊れていても落ちない'); a.end()
    # ---- レシート・設定・冷蔵庫 ----
    a=App(pw,'window.__receipt=1'); p=a.p; p.wait_for_timeout(300); g=a.find('fridges/f1/items','ｷｬﾍﾞﾂ'); ok(g and g[0]['price']==158 and not a.find('fridges/f1/items','洗剤') and a.db('fridges/f1/receiptImports/r0.2u1'),'レシートの食費だけ在庫に入る')
    p.get_by_role('button',name='設定').click(); a.tap('味噌',exact=True); a.tap('塩',exact=True); F=a.db('fridges/f1'); ok('味噌' in F['pantry'] and '塩' not in F['pantry'],'調味料を選べる'); p.get_by_placeholder('例：卵').fill('ヨーグルト'); p.get_by_placeholder('例：卵').press('Enter'); p.wait_for_timeout(150); ok('ヨーグルト' in a.db('fridges/f1')['staples'],'切らさない物を足せる'); p.locator('.step',has_text='日').get_by_role('button',name='増やす').click(); p.wait_for_timeout(150); ok(a.db('fridges/f1')['reserve']=={'people':2,'days':4},'備蓄の日数を変えられる'); p.locator('select').select_option('7'); p.wait_for_timeout(150); ok(a.db('users/u1')['notifyHour']==7,'お知らせの時刻を変えられる'); a.tap('夜',exact=True); ok('night' in (p.locator('.app').get_attribute('class')),'夜の表示にできる'); p.go_back(); p.wait_for_timeout(200); a.tap('昼の表示にする'); ok('night' not in (p.locator('.app').get_attribute('class')),'ランプで昼に戻せる')
    a.tap('まさゆきの家'); a.tap('瑞希の家'); p.wait_for_timeout(300); ok('瑞希の家' in p.locator('.head').first.inner_text() and p.locator('.vacant').count()==1,'冷蔵庫を切り替えられる'); errs(a,'設定')
    a=App(pw,'window.__nofridge=1'); p=a.p; p.evaluate("()=>{window.__db.set('fridgeInvites/ABC234',{fridgeId:'f9'});window.__db.set('fridges/f9',{name:'瑞希の家',members:['u2'],memberNames:{u2:'瑞希'},joinedAt:{},inviteCode:'ABC234',staples:[],archived:false})}"); i=p.get_by_placeholder('6文字のコード'); i.fill('zzzzzz'); a.tap('参加',exact=True); p.wait_for_timeout(300); ok('見つかりません' in p.locator('.toast').inner_text() and i.input_value()=='zzzzzz','違うコードでは参加できず、書いた字は消えない'); i.fill('ａｂｃ２３４'); a.tap('参加',exact=True); p.wait_for_timeout(500); ok('瑞希の家' in p.locator('.head').first.inner_text() and a.db('fridges/f9')['members']==['u2','u1'],'全角・小文字のコードでも参加できる'); errs(a,'参加')
    a=App(pw,'window.__nologin=1'); p=a.p; p.get_by_placeholder('メールアドレス').fill('a@b.c'); p.get_by_placeholder('パスワード').fill('ng'); a.tap('ログイン'); p.wait_for_timeout(300); ok('違います' in p.locator('.toast').inner_text(),'違うパスワードを知らせる'); p.get_by_placeholder('パスワード').fill('ok'); a.tap('ログイン'); p.wait_for_selector('.nav'); errs(a,'ログイン')
    # ---- タイマーは料理中の画面の外でも ----
    a=App(pw); p=a.p; a.tab('レシピ'); a.tap('レシピ帳'); p.locator('.card',has_text='ホットケーキ').click(); p.wait_for_timeout(150); a.tap('作りながら見る'); a.tap('次へ'); a.tap('3分をはかる'); ok(p.locator('.timer').count()==1,'料理中の画面にタイマーは1つ'); p.go_back(); p.wait_for_timeout(200); ok(p.locator('.timer').count()==1,'作り方に戻ってもタイマーが見える'); p.go_back(); p.wait_for_timeout(200); a.tab('在庫'); ok(p.locator('.timer').count()==1 and '手順2' in p.locator('.timer').inner_text(),'在庫の画面でもタイマーが見える')
    p.wait_for_selector('.toast',state='detached'); a.tab('買い物'); ok(hit(p,'.mode button'),'タイマーが「買い物を終える」を隠さない'); a.tab('在庫'); p.evaluate('scrollTo(0,0)'); p.locator('.food').first.click(); p.wait_for_timeout(300); ok(hit(p,'.sheet .more .chip'),'タイマーが板の下のボタンを隠さない'); p.go_back(); p.wait_for_timeout(200)
    p.evaluate("()=>{const t=JSON.parse(localStorage.timers); t[0].end=Date.now()+900; localStorage.timers=JSON.stringify(t)}"); p.reload(); p.wait_for_selector('.nav'); p.wait_for_timeout(1500); ok(p.locator('.timer.ring').count()==1,'開き直しても時間になれば知らせる'); [b.click() for b in p.get_by_role('button',name='音を止める').all()]; p.wait_for_timeout(150); ok(p.locator('.timer').count()==0,'音を止めると消える'); errs(a,'タイマー')
    # ---- 写真が読めないとき ----
    a=App(pw); p=a.p; a.tab('レシピ'); a.tap('レシピ帳'); p.locator('.card',has_text='ホットケーキ').click(); p.wait_for_timeout(150); a.tap('作った',exact=True); (OUT/'_bad.png').write_bytes(b'broken')
    with p.expect_file_chooser() as fc: p.get_by_role('button',name='料理の写真を付ける').click()
    fc.value.set_files([str(OUT/'_bad.png')]); a.tap('記録する'); p.wait_for_timeout(500); ok('写真を読み込めませんでした' in p.locator('.toast').inner_text() and p.locator('.sheet').count()==1,'写真が読めなければ理由を出し、入力は消えない'); a.end()
    # ---- 読む量（無料枠） ----
    a=App(pw,'window.__old=1'); p=a.p; p.wait_for_timeout(500); R=p.evaluate('()=>window.__reads'); ok(not any('old' in r['ids'] for r in R),'開いたときは古い記録を読まない'); ok(all(r['by'] in ('date','createdAt') for r in R if r['path'].endswith('/receipts')),f"レシートは期間で絞って読む {[r['by'] for r in R if r['path'].endswith('/receipts')]}")
    p.reload(); p.wait_for_selector('.nav'); p.wait_for_timeout(500); R=p.evaluate('()=>window.__reads'); ok(not any('r40u1' in r['ids'] for r in R if r['by'] in ('createdAt','importedAt','')),'2回目からは前に見たレシートを読み直さない')
    a.tab('記録'); m=p.evaluate("()=>new Date(Date.now()+9*36e5-200*864e5).toISOString().slice(0,7)"); 
    for _ in range(9):
        if f"{int(m[5:])}月は" in p.locator('.page').inner_text(): break
        a.tap('前の月'); p.wait_for_timeout(120)
    t=p.locator('.page').inner_text(); ok(f"{int(m[5:])}月は1品" in t and '冷やし中華' in t,f'古い月を開くと、その月の記録を読む {t[:80]!r}'); errs(a,'読む量')
    # ---- iPhone のくせ：変換を決める Enter は key=Enter・keyCode=229 で届く（isComposing は false）。16px より小さい欄は画面が勝手に拡大する ----
    IME="(e)=>e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',keyCode:229,bubbles:true}))"; SMALL="()=>[...document.querySelectorAll('input:not([hidden]),select,textarea')].filter(e=>parseFloat(getComputedStyle(e).fontSize)<16).map(e=>(e.getAttribute('aria-label')||e.placeholder||e.type))"; small=[]
    a=App(pw); p=a.p; a.tab('買い物'); w=p.get_by_placeholder('買う物を書く'); w.fill('りんg'); w.evaluate(IME); p.wait_for_timeout(200); ok(w.input_value()=='りんg' and not a.find('fridges/f1/shopping','りんg'),'変換を決める Enter では書き込まない（買い物）'); w.fill(''); small+=p.evaluate(SMALL)
    p.locator('.nav .add').click(); w=p.get_by_placeholder('品名を書いて入れる'); w.fill('ぶろっこりー'); w.evaluate(IME); p.wait_for_timeout(200); ok(w.input_value()=='ぶろっこりー' and not a.find('fridges/f1/items','ぶろっこりー'),'変換を決める Enter では書き込まない（入れる）'); small+=p.evaluate(SMALL); p.go_back(); p.wait_for_timeout(200)
    a.tab('在庫'); p.locator('.food').first.click(); p.wait_for_timeout(200); a.tap('名前・置き場所を直す'); small+=p.evaluate(SMALL); p.go_back(); p.wait_for_timeout(200); p.get_by_role('button',name='設定').click(); p.wait_for_timeout(200); w=p.get_by_placeholder('例：卵'); w.fill('なっとう'); w.evaluate(IME); p.wait_for_timeout(200); ok(w.input_value()=='なっとう','変換を決める Enter では足さない（設定）'); small+=p.evaluate(SMALL); p.go_back(); p.wait_for_timeout(200)
    p.locator('.nav .add').click(); pick(p,p.get_by_role('button',name='期限をまとめて撮る')); p.wait_for_selector('text=読み取った物'); small+=p.evaluate(SMALL); ok(not small,f'入力欄はすべて16px以上 {small}'); errs(a,'iPhone のくせ')
    # ---- Android アプリの中：AI の利用確認（App Check）は端末の物を使い、だめなら Web と同じ物 ----
    PORT="window.FoodStockApp={sent:[],postMessage(s){const m=JSON.parse(s);this.sent.push(m);if(m[0]==='appCheck')setTimeout(()=>this.onmessage({data:JSON.stringify(['appCheck',window.__native,Date.now()+36e5])}),30)}};window.__native='%s'"; ASK="async()=>(await window.__appCheck.provider.getToken()).token"
    a=App(pw); p=a.p; ok(p.evaluate("()=>window.__appCheck.isTokenAutoRefreshEnabled") and p.evaluate(ASK)=='recaptcha','Web 版は reCAPTCHA で確かめる'); a.end()
    a=App(pw,PORT%'native-token'); p=a.p; ok(not p.evaluate("()=>window.FoodStockApp.sent.some(m=>m[0]==='appCheck')") and not p.evaluate('()=>window.__appCheck.isTokenAutoRefreshEnabled'),'アプリを開いただけでは確認を取りに行かない'); ok(p.evaluate(ASK)=='native-token','アプリでは端末の確認を使う'); errs(a,'Android の確認')
    a=App(pw,PORT%''); p=a.p; ok(p.evaluate(ASK)=='recaptcha','端末の確認が取れなければ reCAPTCHA にする'); a.end()
    a=App(pw,"window.__fail=()=>new Error('AI: Error fetching from https://firebasevertexai.googleapis.com: [403 ] Firebase App Check token is invalid.')"); p=a.p; a.tab('レシピ'); a.tap('料理を3つ考える'); p.wait_for_timeout(500); ok('利用確認' in p.locator('.toast').inner_text(),f"利用確認で断られたら分かる言葉で出す {p.locator('.toast').inner_text()!r}"); a.end()
    # ---- Android アプリの中：設定のカレンダー ----
    CAL="window.FoodStockApp={sent:[],postMessage(s){const m=JSON.parse(s);this.sent.push(m);if(/calendar/i.test(m[0]))setTimeout(()=>this.onmessage({data:JSON.stringify(['calendar',...window.__cal(m[0])])}),20)}};window.__cal=%s"
    def cal(flag):
        a=App(pw,CAL%flag); p=a.p; p.get_by_role('button',name='設定').click(); p.wait_for_timeout(200); return a,p,p.locator('.set section',has_text='カレンダーの予定')
    a,p,c=cal("()=>[['福岡へ出張','歯医者'],'ok']"); t=c.inner_text(); ok('カレンダーを見ています' in t and '福岡へ出張' in t and '許可を出す' not in t,f'許可ずみなら、見ていることと今日の出張が分かる {t!r}'); p.go_back(); p.wait_for_timeout(200); a.tab('レシピ'); ok('1人分' in p.locator('.dine').inner_text(),'出張の日は自分の夕飯を数えない'); errs(a,'カレンダー')
    a,p,c=cal("(k)=>k==='askCalendar'?[['会議'],'ok']:[[],'ask']"); c.get_by_role('button',name='許可を出す').click(); p.wait_for_timeout(200); t=c.inner_text(); ok('カレンダーを見ています' in t and '1件' in t,f'許可を出すと、その場で変わる {t!r}'); a.end()
    a,p,c=cal("(k)=>k==='askCalendar'?[[],'off']:[[],'ask']"); c.get_by_role('button',name='許可を出す').click(); p.wait_for_timeout(200); ok('オフ' in c.inner_text(),f'断られていたら、そう書く {c.inner_text()!r}'); [b.click() for b in c.get_by_role('button',name='スマホの設定を開く').all()]; ok(p.evaluate("()=>window.FoodStockApp.sent.some(m=>m[0]==='openSettings')"),'スマホの設定を開ける'); a.end()
    a,p,c=cal("()=>[[]]"); c.get_by_role('button',name='許可を出す').click(); p.wait_for_timeout(200); ok('見つかりませんでした' in c.inner_text(),f'前の版のアプリでも、押したあとに何か出る {c.inner_text()!r}'); a.end()
    # ---- Android アプリの中：画面を送っても、時計や電波の所に中身が重ならない ----
    a=App(pw,"window.FoodStockApp={postMessage(s){if(JSON.parse(s)[0]==='calendar')setTimeout(()=>this.onmessage({data:'[\"insets\",36,16]'}),20)}}"); p=a.p; TOP="()=>{const e=document.elementFromPoint(120,14);return e&&(e.closest('.cover')||e.closest('.head'))?'':(e?.textContent||e?.className||'').slice(0,20)}"; bad_=[]
    for t in ('在庫','買い物','レシピ','記録'):
        a.tab(t); p.evaluate('scrollTo(0,260)'); p.wait_for_timeout(250); r=p.evaluate(TOP) if p.evaluate('scrollY')>0 else ''
        if r: bad_.append((t,r))
    p.get_by_role('button',name='設定').click(); p.wait_for_timeout(200); p.locator('.full').evaluate('e=>e.scrollTo(0,1200)'); p.wait_for_timeout(250); r=p.evaluate(TOP)
    if r: bad_.append(('設定',r))
    ok(not bad_,f'時計の所に中身が重ならない {bad_}'); p.go_back(); p.wait_for_timeout(250)
    p.evaluate("()=>{window.FoodStockApp.sent=[];const f=window.FoodStockApp.postMessage.bind(window.FoodStockApp);window.FoodStockApp.postMessage=(s)=>{window.FoodStockApp.sent.push(JSON.parse(s));f(s)}}"); night="()=>window.FoodStockApp.sent.filter(m=>m[0]==='night').at(-1)"
    a.tab('レシピ'); p.wait_for_timeout(200); x=p.evaluate(night); p.evaluate('scrollTo(0,300)'); p.wait_for_timeout(250); y=p.evaluate(night); p.evaluate('scrollTo(0,0)'); p.wait_for_timeout(250); a.tab('在庫'); p.wait_for_timeout(200); z=p.evaluate(night); ok([x,y,z]==[['night',False,True],['night',False,False],['night',False,False]],f'料理の写真の上では時計を白くする {[x,y,z]}')
    a.c.set_offline(True); p.wait_for_selector('.netoff'); p.wait_for_timeout(200); r=[]
    for t in ('在庫','買い物','レシピ'):
        a.tab(t); r.append(p.evaluate("()=>{const g=document.createRange();g.selectNodeContents(document.querySelector('.netoff'));return [Math.round(g.getBoundingClientRect().top),Math.round(document.querySelector('.head').getBoundingClientRect().height)]}"))
    a.tab('買い物'); seen=p.evaluate("()=>!!document.elementFromPoint(195,48)?.closest('.netoff')"); ok(seen,'買い物の画面でも圏外の帯が見える'); a.tab('在庫'); p.wait_for_timeout(150)
    ok(all(t>=36 and h==62 for t,h in r) and p.evaluate(night)==['night',False,True],f'圏外の帯の文字が時計と重ならない {r} {p.evaluate(night)}'); a.end()
    # ---- ほかの人が先に消した ----
    a=App(pw); p=a.p; item2=p.locator('.food[aria-label^="キムチ "]').first; item2.click(); p.wait_for_selector('.sheet'); p.evaluate("()=>{const k=[...window.__db].find(([k,v])=>v.name==='キムチ'&&v.status==='active')[0]; window.__db.delete(k)}"); p.evaluate("async()=>{const m=await import('/__fake.js'); await m.setDoc({path:'x/y'},{a:1})}"); p.wait_for_timeout(300); ok('もうありません' in p.locator('.sheet').inner_text(),'開いている間に消えても落ちない'); errs(a,'同時')
print(f'{n-len(bad)}/{n} 成功'); sys.exit(1 if bad else 0)
