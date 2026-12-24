#!/usr/bin/env python3
"""Pilot sayfasını (Claude içinde çalışan sürüm) bağımsız masaüstü uygulamasının arayüzüne dönüştürür.

Girdi : <pilot>/seminer-asistani.html
Çıktı : <renderer>/index.html, app.js. host-*.js, hostui.*, simge.png, pdf*.min.js ve seminer-pdf.json yalnızca renderer/ içindedir, dokunulmaz.

Her değişiklik "tam olarak N kez bulunmalı" denetimiyle yapılır; pilot sayfa değişirse derleme sessizce
bozuk çıktı üretmek yerine hata verir.
"""
import argparse, os, re, sys

ap = argparse.ArgumentParser()
here = os.path.dirname(os.path.abspath(__file__))
ap.add_argument('--pilot', default=os.path.join(here, '..', 'pilot'))
ap.add_argument('--out', default=os.path.join(here, '..', 'renderer'))
args = ap.parse_args()
PILOT, OUT = os.path.abspath(args.pilot), os.path.abspath(args.out)

src = open(os.path.join(PILOT, 'seminer-asistani.html'), encoding='utf-8').read()
log = []


def rep(old, new, n=1):
    global src
    c = src.count(old)
    if c != n:
        sys.exit(f'HATA: {c} kez bulundu, {n} bekleniyordu: {old[:90]!r}')
    src = src.replace(old, new)
    log.append(old[:50])


def drop_line(prefix):
    global src
    ms = [m for m in re.finditer(r'^' + re.escape(prefix) + r'.*\n', src, re.M)]
    if len(ms) != 1:
        sys.exit(f'HATA: {len(ms)} satır bulundu: {prefix!r}')
    src = src[:ms[0].start()] + src[ms[0].end():]


# --- 1. Claude'a özgü başlık satırları ve dış yazı tipi bağlantısı ---
drop_line('<meta name="claude:search"')
drop_line('<meta name="claude:viewport-fit-sides"')
drop_line('<link rel="stylesheet" href="https://fonts.googleapis.com/')

# --- 2. Kayıt (artık bu bilgisayarda) ---
rep('"Hazırlanan paketler ve onaylar ortak kayıtta saklanıyor."', '"Hazırlanan paketler ve onaylar bu bilgisayarda saklanıyor."')
rep('"Ortak kayıt bu görünümde kullanılamıyor; paketler ve onaylar yalnızca bu tarayıcıda saklanır."',
    '"Kayıt alanı kullanılamıyor; paketler ve onaylar geçici olarak bu uygulamada saklanır."')
rep('"Ortak kayda henüz ulaşılamadı; bağlantı gelince durum kendiliğinden güncellenir."',
    '"Kayıtlar henüz okunamadı; hazır olunca durum kendiliğinden güncellenir."')
rep('"Ortak kayıt okunamadı; paketler ve onaylar bu tarayıcıda saklanır."',
    '"Kayıtlar okunamadı; paketler ve onaylar geçici olarak bu uygulamada saklanır."')
rep('"Paket ortak kayda yazılamadı ("', '"Paket kaydedilemedi ("')
rep('"); bu tarayıcıda saklandı."', '"); geçici olarak bu uygulamada saklandı."')
rep('warn("Ortak kayda yazılamadı ("', 'warn("Kayıt yazılamadı ("')
rep('"). Değişiklik bu oturumda ve bu tarayıcıda geçerli."', '"). Değişiklik bu oturumda geçerli."')
rep('Ortak kayıt bu görünümde kullanılamıyor; dönem kaydedilemez. Uygulamayı Claude içinde, giriş yaparak açın.',
    'Kayıt alanı kullanılamıyor; dönem kaydedilemez. Uygulamayı kapatıp yeniden açmayı deneyin.')
rep('"Ortak kayıt kullanılamıyor."', '"Kayıt alanı kullanılamıyor."')
rep('metni bu tarayıcıda okunur. Takvim ve konu metinleri ise yapay zekâya gönderilir.',
    'metni bu bilgisayarda okunur. Takvim ve konu metinleri ise Ayarlar’da seçtiğiniz yapay zekâ sağlayıcısına gönderilir.')
rep('Bu sayfa açık kalmalı.', 'Bu pencere açık kalmalı.')

# --- 3. Ses ---
rep('flash("Claude sesi bu görünümde kapalı; anlatım yazı olarak gösteriliyor.")', 'flash("Doğal ses kapalı; anlatım yazı olarak gösteriliyor.")')
rep('flash("Claude sesi şu anda kullanılamıyor; tarayıcı sesine geçildi.")', 'flash("Doğal ses şu anda kullanılamıyor; cihaz sesine geçildi.")')
rep('Claude sesi (deneme)', 'Doğal ses')
rep('Mikrofon izni verilmedi ya da bu ortamda desteklenmiyor. Sesli soru için Chrome ya da Edge tarayıcısında açın; şimdilik soruyu yazabilirsiniz.',
    'Mikrofon ya da ses tanıma çalışmadı. Mikrofon iznini ve Ayarlar’daki anahtarı kontrol edin; şimdilik soruyu yazabilirsiniz.')

# --- 4. Masaüstü kurma düğmesi (Claude'a özgü; burada hiç görünmez) ---
rep('Uygulama kurulamadı. Kurulum yalnızca Claude’un masaüstü uygulamasından yapılabilir.', 'Uygulama kurulamadı.')

# --- 5. Yeni hata kodları kuyruğu durdurur (anahtar yok, geçersiz, kota, model yok, bağlantı yok) ---
rep('c==="cancelled"||c==="not_declared"){J.stop=true;J.err=errTxt(e)}',
    'c==="cancelled"||c==="not_declared"||c==="no_key"||c==="auth"||c==="quota"||c==="model_not_found"||c==="network"){J.stop=true;J.err=errTxt(e)}')

# --- 6. Video adayları gerçekten var mı diye denetlenir (host-shim.js içindeki __hx.vv) ---
rep('{webSearch:true,cache:false}).then(function(a){\n   var l=(Array.isArray(a)?a:[])',
    '{webSearch:true,cache:false}).then(function(a){return window.__hx&&window.__hx.vv?window.__hx.vv(a):a}).then(function(a){\n   var l=(Array.isArray(a)?a:[])')

# --- 6a. YouTube anahtarı varsa ücretsiz arama (host-shim.js içindeki __hx.vs) ve elle arama bağlantısı ---
rep('return smp.json("Türkçe bir gençlik semineri için', 'var ws=function(){return smp.json("Türkçe bir gençlik semineri için')
rep('{webSearch:true,cache:false}).then(function(a){return window.__hx', '{webSearch:true,cache:false})};return (window.__hx&&window.__hx.vs?window.__hx.vs(CT.t,ws):ws()).then(function(a){return window.__hx')
rep('$("#vf").onclick=vfind;', '$("#vf").onclick=vfind;$("#vf").insertAdjacentHTML("afterend",\' <a id="hx-yts" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=\'+encodeURIComponent(CT.t)+\'">YouTube’da kendim arayayım</a>\');')

# --- 6b. Onay ekranına “Sesleri önceden hazırla” bloğu (host-prep.js doldurur) ---
rep('</button></div><p class="mu" id="rtn"></p>\';', '</button></div><p class="mu" id="rtn"></p><div id="hx-prep"></div>\';')
rep('$("#app").innerHTML=h;vs=$("#vsel");loadV();if(cands.length)showCands();',
    '$("#app").innerHTML=h;vs=$("#vsel");loadV();if(cands.length)showCands();'
    'var hp=function(){hk("approveHook",{id:id,title:T.t,slides:hk("withExtra",S)||S,box:$("#hx-prep")})};hp();'
    'hk("onApprove",{id:id,title:T.t,week:T.w,slides:S,reprep:hp});')

# --- 7. Ana betik ayrı dosyaya (CSP: script-src 'self') ---
ms = list(re.finditer(r'<script>\n(.*?)\n</script>', src, re.S))
if len(ms) != 1:
    sys.exit(f'HATA: {len(ms)} sade <script> bulundu')
js = ms[0].group(1)
tags = ('<script src="host-shim.js"></script>\n<script src="host-speech.js"></script>\n<script src="host-prep.js"></script>\n<script src="host-salon.js"></script>\n<script src="host-rapor.js"></script>\n'
        '<script src="app.js"></script>\n<script src="hostui.js"></script>\n<script src="host-look.js"></script>\n<script src="host-diag.js"></script>\n<script src="host-soru.js"></script>\n<script src="host-menu.js"></script>')
src = src[:ms[0].start()] + tags + src[ms[0].end():]

# --- 8. Tam belge ---
head = ('<!doctype html>\n<html lang="tr">\n<head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width,initial-scale=1">\n'
        '<link rel="stylesheet" href="hostui.css">\n'
        '<style>:root{color-scheme:light}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style>\n')
bodyopen = '<link rel="icon" href="simge.png" type="image/png">\n<script src="host-theme.js"></script>\n</head>\n<body>\n<div id="hx-bar"></div>\n'
m = re.search(r'^<style>', src, re.M)
if not m:
    sys.exit('HATA: <style> bulunamadı')
title = re.match(r'<title>.*?</title>\n', src)
if not title:
    sys.exit('HATA: <title> başta değil')
rest = src[title.end():]
# <style> ... </style> başlığa, kalan gövdeye
sm = re.match(r'(<style>.*?</style>\n)(.*)', rest, re.S)
if not sm:
    sys.exit('HATA: stil bloğu ayrıştırılamadı')
html = head + title.group(0) + sm.group(1) + bodyopen + sm.group(2).rstrip('\n') + '\n</body>\n</html>\n'

if '@@' in html or '@@' in js:
    sys.exit('HATA: doldurulmamış yer tutucu var')

os.makedirs(OUT, exist_ok=True)
open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(html)
open(os.path.join(OUT, 'app.js'), 'w', encoding='utf-8').write(js + '\n')
for f in ('pdf.min.js', 'pdf.worker.min.js', 'seminer-pdf.json'):
    if not os.path.exists(os.path.join(OUT, f)):
        sys.exit('HATA: renderer/ içinde eksik dosya: ' + f)

# --- 9. Kalan şüpheli sözcükler (bilgi için) ---
left = {}
for name, text in (('index.html', html), ('app.js', js)):
    for w in re.findall(r'Claude|tarayıcı|[Oo]rtak kay|Chrome|\bEdge\b|sayfa', text):
        left.setdefault((name, w), 0)
        left[(name, w)] += 1
print('değişiklik:', len(log), '· index.html', len(html), 'B · app.js', len(js), 'B')
for k, v in sorted(left.items()):
    print('  kalan', k, v)
