# Firebase を偽物にして見本データを入れた写しを作る：python3 e2e/demo.py 出力先（圏外の確認と、Android エミュレーターでの確認に使う）
import pathlib,re,shutil,sys
ROOT=pathlib.Path(__file__).resolve().parents[1]
def demo(T,flags=''):
    T=pathlib.Path(T); shutil.rmtree(T,ignore_errors=True); shutil.copytree(ROOT,T,ignore=shutil.ignore_patterns('.git','e2e','test'))
    p=T/'js/store.js'; p.write_text(re.sub(r'\./vendor/firebase/firebase-[\w-]+\.js','./fake.js',p.read_text())); shutil.copy(ROOT/'e2e/fake-firebase.js',T/'js/fake.js'); shutil.copy(ROOT/'e2e/seed.js',T/'js/seed.js')
    p=T/'firebase-messaging-sw.js'; p.write_text(p.read_text().replace('"js/store.js"','"js/fake.js","js/seed.js","js/store.js"'))
    p=T/'index.html'; p.write_text(p.read_text().replace('<script type="module"',f'<script>{flags}</script><script src="js/seed.js"></script><script type="module"')); return T
# ?fid=cal：設定のカレンダーまで進み、ボタンがあれば押す。?fid=cal2：断られていれば「スマホの設定を開く」まで押す
CAL="""addEventListener('load',()=>{const f=new URLSearchParams(location.search).get('fid')||'';if(!f.startsWith('cal'))return;const wait=(t)=>new Promise(r=>setTimeout(r,t));(async()=>{for(let i=0;i<60&&!document.querySelector('[aria-label="設定"]');i++)await wait(500);await wait(1500);document.querySelector('[aria-label="設定"]').click();await wait(800);const sec=()=>[...document.querySelectorAll('.set section')].find(s=>/カレンダーの予定/.test(s.textContent)),push=(t)=>{const b=[...(sec()?.querySelectorAll('button')||[])].find(b=>b.textContent.includes(t));if(b)b.click();return !!b};sec().scrollIntoView({block:'center'});await wait(1500);push('許可を出す');if(f==='cal2'){await wait(4000);push('設定を開く')}})()})"""
if __name__=='__main__': print(demo(sys.argv[1],sys.argv[2] if len(sys.argv)>2 else CAL))
