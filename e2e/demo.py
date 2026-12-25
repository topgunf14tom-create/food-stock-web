# Firebase を偽物にして見本データを入れた写しを作る：python3 e2e/demo.py 出力先（圏外の確認と、Android エミュレーターでの確認に使う）
import pathlib,re,shutil,sys
ROOT=pathlib.Path(__file__).resolve().parents[1]
def demo(T,flags=''):
    T=pathlib.Path(T); shutil.rmtree(T,ignore_errors=True); shutil.copytree(ROOT,T,ignore=shutil.ignore_patterns('.git','e2e','test'))
    p=T/'js/store.js'; p.write_text(re.sub(r'https://www\.gstatic\.com/firebasejs/[\d.]+/firebase-[\w-]+\.js','./fake.js',p.read_text())); shutil.copy(ROOT/'e2e/fake-firebase.js',T/'js/fake.js'); shutil.copy(ROOT/'e2e/seed.js',T/'js/seed.js')
    p=T/'firebase-messaging-sw.js'; w=p.read_text(); w=re.sub(r'^importScripts.*$|^firebase\.initializeApp.*$','',w,flags=re.M); w=re.sub(r'^firebase\.messaging\(\).*?^\}\);$','',w,flags=re.M|re.S); p.write_text(w.replace('"js/store.js"','"js/fake.js","js/seed.js","js/store.js"'))
    p=T/'index.html'; p.write_text(p.read_text().replace('<script type="module"',f'<script>{flags}</script><script src="js/seed.js"></script><script type="module"')); return T
if __name__=='__main__': print(demo(sys.argv[1],sys.argv[2] if len(sys.argv)>2 else ''))
