D='/mnt/user-data/outputs/artifacts/85eb73f8-69c7-43bf-be07-ca1338d310b8/project/'
GIFT='/_blob/aacf74a7c7d0f71cf28579ad5d741d6c'; GIFTS='/_blob/88af097c95c114f793f50ead641860ba'
COIN='/_blob/411b209b01afa6fa7e1962dbaa7dffd3'
SH='4px 4px 0 rgba(128,128,128,.25)'
HEAD='''<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<title>%s</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<style>
@font-face{font-family:'CPW';src:url(/_blob/5c549707639a78b3f1c0d0c59b25cfa4) format('truetype')}
@font-face{font-family:'CPB';src:url(/_blob/bcab9df2c2478922130b4461821ba1e6) format('truetype')}
body{margin:0;background:#101216}
@keyframes sh{0%%{left:calc(-120px - var(--x,0px))}60%%,100%%{left:calc(1100px - var(--x,0px))}}
.shine{position:absolute;top:-30%%;bottom:-30%%;left:-120px;width:46px;background:linear-gradient(90deg,rgba(255,255,255,.5) 0 20px,transparent 20px 28px,rgba(255,255,255,.28) 28px 36px,transparent 36px);transform:skewX(-22deg);animation:sh 8.5s linear infinite;z-index:3;pointer-events:none}
@keyframes rays{to{transform:rotate(360deg)}}
@keyframes glow{0%%,100%%{box-shadow:inset 4px 4px 0 rgba(255,255,255,.55),inset -4px -4px 0 rgba(130,70,0,.35),0 0 0 3px #ffd23f,0 0 14px 4px rgba(255,200,40,.45),SHX}50%%{box-shadow:inset 4px 4px 0 rgba(255,255,255,.55),inset -4px -4px 0 rgba(130,70,0,.35),0 0 0 3px #fff2a8,0 0 30px 10px rgba(255,210,60,.85),SHX}}
@keyframes bob{0%%,100%%{transform:translateY(0)}50%%{transform:translateY(-6px)}}
.card{position:relative;overflow:hidden;border:4px solid #000;box-sizing:border-box;box-shadow:inset 4px 4px 0 rgba(255,255,255,.42),inset -4px -4px 0 rgba(0,0,0,.25),SHX;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.card{transition:transform .15s ease-out;cursor:pointer}
.card:hover{transform:scale(1.04);z-index:5}
.card,.card button{text-shadow:3px 3px 0 rgba(0,0,0,.4)}
.card .price,.card .price *{text-shadow:2px 2px 0 rgba(0,0,0,.2)}
.name{text-shadow:1px 0 0 #fff,3px 3px 0 rgba(0,0,0,.45),4px 3px 0 rgba(0,0,0,.45)}
.tag{text-shadow:none}
@keyframes burst{0%%{opacity:0;transform:translate(0,0) scale(1)}4%%{opacity:1}34%%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.4)}100%%{opacity:0;transform:translate(var(--dx),var(--dy))}}
.pt{position:absolute;width:6px;height:6px;background:#ffd23f;box-shadow:2px 2px 0 #b88a00;opacity:0;animation:burst 3s steps(14) infinite;z-index:5;pointer-events:none}
.name2{font-size:32px;line-height:1;letter-spacing:2px}
.img{filter:drop-shadow(7px 7px 0 rgba(45,45,45,.6))}
.tag{position:absolute;top:10px;left:-4px;z-index:4;border:3px solid #000;border-left:0;padding:4px 12px 4px 14px;font-size:14px;box-shadow:inset 0 -3px 0 rgba(0,0,0,.28),SHX}
.price{position:relative;z-index:4;background:#fff;border:4px solid #000;font-family:'CPB',monospace;color:#111;cursor:pointer;box-shadow:inset -3px -3px 0 #c9ccd2,SHX}
.price:hover{background:#fff6c8}
.green{position:relative;z-index:4;background:#2f9a3c;border:4px solid #000;font-family:'CPW',monospace;color:#fff;cursor:pointer;box-shadow:inset 3px 3px 0 #6fd86e,inset -3px -3px 0 #1d6326,SHX}
.amt{display:flex;align-items:center;justify-content:center;gap:7px;position:relative;z-index:4}
.amt img{width:15px;height:20px}
</style>
</helmet>
'''.replace('SHX',SH)
FOOT='''</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":%d,"height":%d}}'>
class Component extends DCLogic {
renderVals() {
return {};
}
}
</script>
</body>
</html>
'''
def gifts(spots):
    return ''.join(f'<img src="{GIFTS if g else GIFT}" alt="" style="position: absolute; {pos}; width: {w}px; opacity: .17; transform: rotate({r}deg); pointer-events: none">' for g,pos,w,r in spots)
GREEN='background: linear-gradient(180deg, #6fcf55 0%, #45a840 55%, #2f8236 100%)'
GREY='background: linear-gradient(180deg, #9aa198 0%, #7b8379 55%, #5f665d 100%)'
GSPOTS=[(0,'left: -10px; top: 6px',38,-14),(0,'right: -8px; top: 30px',34,12),(1,'left: -24px; bottom: -22px',120,0),(0,'right: 8px; bottom: -10px',44,-6),(0,'left: 70px; top: -12px',28,20)]
def glow(w,h,top=None):
    t=f' top: {top}px;' if top is not None else ''
    return f'<div style="position: absolute;{t} width: {w}px; height: {h}px; background: radial-gradient(closest-side, rgba(255,255,255,.7), transparent)"></div>'
def small(bg, inner, x):
    return f'<div class="card" style="{bg}; gap: 6px; padding: 12px; justify-content: flex-start">\n<span class="shine" style="--x: {x}px"></span>\n{inner}\n</div>\n'
def amt(n,u,size=17):
    return f'<div class="amt"><img src="{COIN}" alt=""><span style="font-size: {size}px">{n} {u}</span></div>'
S=218
def tile(info, img, btn, extra=''):
    return f"""{extra}
<div style="position: relative; z-index: 4; margin-top: 34px; display: flex; flex-direction: column; align-items: center; gap: 8px">{info}</div>
<div style="position: relative; flex: 1; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; z-index: 1">
<div style="position: absolute; width: 140px; height: 110px; background: radial-gradient(closest-side, rgba(255,255,255,.7), transparent)"></div>
{img}
</div>
{btn}"""
gift_inner = tile('<div class="name name2">DARMOWY<br>PREZENT</div><div style="font-size: 17px">Codzienna nagroda</div>',
  f'<img class="img" src="{GIFT}" alt="Prezent" style="position: relative; width: 84px; height: auto; animation: bob 2s ease-in-out infinite">',
  '<button class="green" style="width: 150px; height: 42px; font-size: 18px; margin-bottom: 4px">ODBIERZ</button>', gifts(GSPOTS))
small_inner = tile(f'<div class="name name2">MALY<br>PAKIECIK</div>{amt("400","monet")}',
  '<img class="img" src="/_blob/7be99dc360308da1d696959e56f53c7a" alt="Maly pakiecik" style="position: relative; width: 112px; height: auto">',
  '<button class="price" style="width: 150px; height: 42px; font-size: 18px; margin-bottom: 4px">19,99 PLN</button>',
  """<div class="tag" style="background: #ffd23f; font-family: 'CPB', monospace; color: #111">BESTSELLER</div>""")
barrel_inner = tile(f'<div class="name name2">BECZKA<br>FORSY</div>{amt("2000","monet")}',
  '<img class="img" src="/_blob/5c1fce8628773d5cccecb76db3c472fd" alt="Beczka forsy" style="position: relative; height: 100px; width: auto">',
  '<button class="price" style="width: 150px; height: 42px; font-size: 18px; margin-bottom: 4px">79,99 PLN</button>')
promo = f'''<div class="card" style="background: #2b2f38; box-shadow: inset 4px 4px 0 #3b404c, inset -4px -4px 0 #1a1c22, {SH}; gap: 12px; padding: 14px">
<img class="img" src="{COIN}" alt="" style="width: 30px; height: 39px">
<label for="promo" style="font-size: 18px; line-height: 1.2">KOD<br>PROMOCYJNY</label>
<input id="promo" placeholder="WPISZ KOD" style="width: 100%; height: 40px; box-sizing: border-box; background: #0d0f13; border: 4px solid #000; box-shadow: inset 3px 3px 0 #050608, {SH}; padding: 0 10px; color: #fff; font-family: 'CPW', monospace; font-size: 16px; text-align: center">
<button type="button" class="green" style="width: 140px; height: 40px; font-size: 18px">UZYJ</button>
</div>'''
main = HEAD % 'Sklep - 4 oferty' + f"""<div style="width: 1060px; height: 500px; box-sizing: border-box; padding: 16px 18px; background: #23262e; border: 4px solid #000; box-shadow: inset 4px 4px 0 #343944, inset -4px -4px 0 #15171c; display: flex; flex-direction: column; gap: 14px; font-family: 'CPW', monospace; color: #fff">

<div style="display: flex; align-items: center; justify-content: space-between; height: 52px">
<div style="display: flex; align-items: center; gap: 12px; background: #0f1114; border: 4px solid #000; box-shadow: inset 3px 3px 0 #22262d, {SH}; padding: 4px 18px; height: 52px; box-sizing: border-box">
<img src="{COIN}" alt="" style="width: 22px; height: 29px">
<span style="font-size: 28px">Saldo:</span><b style="font-weight: 400; font-size: 32px; color: #ffd23f">1250</b>
</div>
<button aria-label="Zamknij sklep" style="width: 52px; height: 52px; background: #2a2e36; border: 4px solid #000; box-shadow: inset 3px 3px 0 #3d424e, inset -3px -3px 0 #1c1f25, {SH}; color: #ff5a5a; font-family: 'CPW', monospace; font-size: 26px; cursor: pointer">X</button>
</div>

<div style="display: grid; grid-template-columns: 330px repeat(3, {S}px); grid-template-rows: minmax(0, 1fr) 48px; gap: 14px; flex: 1; min-height: 0">

<div class="card" style="grid-row: span 2; background: linear-gradient(180deg, #f2ae2e 0%, #d9861b 55%, #b5620e 100%); justify-content: flex-start; padding: 12px">
<span class="shine" style="--x: 0px"></span>
<div class="tag" style="top: 12px; background: #e23b3b">NAJLEPSZA OFERTA</div>
<div style="position: absolute; top: 12px; right: 12px; background: #fff; border: 3px solid #000; padding: 4px 9px; font-family: 'CPB', monospace; font-size: 16px; color: #111; transform: rotate(4deg); z-index: 4; box-shadow: {SH}">-38%</div>
<div style="position: relative; z-index: 4; font-size: 32px; margin-top: 34px; letter-spacing: 2px" class="name">SKARBIEC</div>
<div class="amt" style="margin-top: 6px"><img src="{COIN}" alt="" style="width: 17px; height: 22px"><span style="font-size: 21px">3500 + 1000 BONUS</span></div>
<div style="flex: 1; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; position: relative; z-index: 1">
<div style="position: absolute; width: 400px; height: 400px; border-radius: 50%; background: repeating-conic-gradient(rgba(255,236,150,.3) 0deg 9deg, transparent 9deg 24deg); -webkit-mask-image: radial-gradient(closest-side, #000 35%, transparent 100%); mask-image: radial-gradient(closest-side, #000 35%, transparent 100%); animation: rays 16s linear infinite"></div>
<div style="position: absolute; width: 260px; height: 160px; background: radial-gradient(closest-side, rgba(255,255,255,.85), rgba(255,255,255,.25) 60%, transparent)"></div>
<img class="img" src="/_blob/b3825dba72a2427e75d11fd13c78222a" alt="Skarbiec monet" style="position: relative; width: 220px; height: auto; max-height: 125px; object-fit: contain; animation: bob 2.4s ease-in-out infinite">
</div>
<div style="position: relative; z-index: 4; font-size: 15px; margin-bottom: 8px">Ponad 2x wiecej monet niz Beczka!</div>
<div style="position: relative; z-index: 4; display: flex; align-items: center; gap: 14px">
<s style="font-size: 24px; text-decoration-thickness: 2px; text-decoration-color: #ff3b3b">159,99 PLN</s>
<button class="price" style="width: 150px; height: 48px; font-size: 24px">99,00 PLN</button>
</div>
</div>

""" + small(GREEN, gift_inner, 344) + small('background: linear-gradient(180deg, #4f97e0 0%, #2f74c8 60%, #2457a3 100%)', small_inner, 576) \
    + small('background: linear-gradient(180deg, #9a64e0 0%, #7646c4 60%, #5a32a0 100%)', barrel_inner, 808) + f"""
<div style="grid-column: 2 / span 3; align-self: end; padding-left: 26px">
<form style="display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 14px; align-items: center">
<label for="promo" style="font-size: 20px">KOD PROMOCYJNY</label>
<input id="promo" placeholder="WPISZ KOD" style="height: 48px; box-sizing: border-box; background: #0d0f13; border: 4px solid #000; box-shadow: inset 3px 3px 0 #050608, {SH}; padding: 0 14px; color: #fff; font-family: 'CPW', monospace; font-size: 19px">
<button type="button" class="green" style="width: 130px; height: 48px; font-size: 20px">UZYJ</button>
</form>
</div>
</div>
</div>
""" + FOOT % (1060,500)
open(D+'Main.dc.html','w').write(main)

def freecard(on):
    img = f'<img class="img" src="{GIFT}" alt="Prezent" style="width: 80px; height: auto; position: relative; animation: bob 2s ease-in-out infinite">' if on else f'<img src="{GIFT}" alt="" style="width: 80px; height: auto; position: relative; filter: grayscale(1) opacity(.6) drop-shadow({SH})">'
    line = '<div style="font-size: 17px">Codzienna nagroda</div>' if on else '<div style="font-size: 17px">Nastepny za</div>'
    btn = '<button class="green" style="width: 150px; height: 44px; font-size: 19px">ODBIERZ</button>' if on else '<button class="price" disabled style="width: 150px; height: 44px; font-size: 19px; cursor: default">5:59:59</button>'
    return f'''<div class="card" style="width: 250px; height: 310px; {GREEN if on else GREY}; gap: 8px; padding: 16px 12px">
{gifts(GSPOTS)}{glow(140,110,120)}
<div style="position: relative; z-index: 4; display: flex; flex-direction: column; align-items: center; gap: 6px"><div class="name name2">DARMOWY<br>PREZENT</div>{line}</div>
{img}
{btn}
</div>'''
free = HEAD % 'Darmowa oferta - przed i po odebraniu' + f'''<div style="width: 560px; height: 380px; box-sizing: border-box; padding: 18px; background: #23262e; border: 4px solid #000; display: grid; grid-template-columns: repeat(2, 250px); justify-content: space-between; font-family: 'CPW', monospace; color: #fff">
<div style="display: flex; flex-direction: column; gap: 10px"><div style="font-size: 15px; color: #c8ccd4">PRZED ODEBRANIEM</div>{freecard(True)}</div>
<div style="display: flex; flex-direction: column; gap: 10px"><div style="font-size: 15px; color: #c8ccd4">PO ODEBRANIU</div>{freecard(False)}</div>
</div>
''' + FOOT % (560,380)
open(D+'Darmowe.dc.html','w').write(free)
print('ok')
