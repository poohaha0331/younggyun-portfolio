import re,asyncio
from art_base import *
SH='filter="url(#sh)"'
LB=['활동성','사회성','경쟁성','전략성','지구력']; V=[.85,.8,.55,.4,.7]
def q(x,y,w,H=196,op=(('매우 그렇다',1),('보통이다',0),('아니다',0))):
  b=f'<g {SH}>{R(x,y,w,H,"#fff",16)}</g>'+T(x+16,y+27,'성향 테스트',12.5,700,M,'start')+T(x+w-16,y+27,'5 / 12',12,600,'#8b8484','end')
  b+=R(x+16,y+37,w-32,5,'#e6eadd',3)+R(x+16,y+37,(w-32)*5/12,5,M,3)
  b+=T(x+16,y+66,'경쟁보다 즐기는',14.5,700,D,'start')+T(x+16,y+85,'것이 중요하다',14.5,700,D,'start')
  for k,(t,o) in enumerate(op):
    yy=y+97+k*(28.5 if H>250 else 30); b+=R(x+14,yy,w-28,24,L if o else '#f4f4f1',12)+f'<circle cx="{x+28}" cy="{yy+12}" r="5" fill="{M if o else "#fff"}" stroke="{M if o else "#b9b2b2"}" stroke-width="1.500"/>'+T(x+40,yy+16.5,t,12.5,700 if o else 500,D,'start')
  if H>250: b+=R(x+14,y+H-40,w-28,28,G,14)+T(x+w/2,y+H-21,'다음',13,700,'#fff')
  return b
def ty(x,y,w,h,r=46):
  b=f'<g {SH}>{R(x,y,w,h,"#fff",18)}</g><path d="M{x} {y+76}V{y+18}a18 18 0 0 1 18-18h{w-36}a18 18 0 0 1 18 18v58z" fill="{G}"/>'
  b+=T(x+w/2,y+39,'ENFP',28,800,'#fff')+T(x+w/2,y+61,'함께할 때 오래가는 운동가',12.5,600,'#fff')
  b+=rad(x+w/2,y+76+(h-76-46)/2+8,r,V,LB,G)
  return b+R(x+14,y+h-42,w-28,28,L,14)+T(x+w/2,y+h-23,'추천 · 단체 운동',13,700,G)
def pin(x,y,k,c,t=None,d=None,w=104):
  b=f'<g {SH}><path d="M{x} {y+36}C{x-9} {y+24} {x-21} {y+15} {x-21} {y}a21 21 0 0 1 42 0C{x+21} {y+15} {x+9} {y+24} {x} {y+36}z" fill="{c}"/></g>'+I(k,x,y,25,'#fff',1.9)
  if t: b+=f'<g {SH}>{R(x+26,y-20,w,40,"#fff",11)}</g>'+T(x+37,y-3,t,13,700,D,'start')+T(x+37,y+13,d,11,500,'#6d6767','start')
  return b
def G_():
  b='<path d="M-10 330C120 290 200 350 330 318S520 296 630 322V400H-10z" fill="#bfe0ea"/><rect x="430" y="28" width="170" height="86" rx="20" fill="#cfe3ab"/><rect x="24" y="22" width="120" height="50" rx="16" fill="#cfe3ab"/><rect x="424" y="216" width="176" height="70" rx="18" fill="#cfe3ab"/>'
  for x,y in ((50,42),(118,52),(446,46),(588,100),(590,232),(440,272)): b+=f'<circle cx="{x}" cy="{y}" r="9" fill="#9dc26a"/>'
  for x,y,w,h in ((30,300,60,20),(424,140,50,46),(540,136,60,50),(170,20,24,40)): b+=R(x,y,w,h,'#fff',7,'opacity=".75"')
  b+='<g fill="none" stroke="#fff" stroke-linecap="round"><path d="M-10 193H630" stroke-width="16"/><path d="M412 -10V312M160 -10V330" stroke-width="13"/><path d="M-10 312C120 272 200 332 330 300S520 276 630 304" stroke-width="10"/></g>'
  dot=f'fill="none" stroke="{O}" stroke-width="4.500" stroke-dasharray="1 9.500" stroke-linecap="round"'
  b+=f'<path d="M176 193H206" {dot}/>'
  for Y in (100,193,286): b+=f'<path d="M398 193C426 193 424 {Y} 452 {Y}" {dot}/>'
  b+=q(18,95,160)+ty(208,46,190,294,50)
  b+=pin(474,72,'ball',G,'풋살 모임','1.2km · 저녁')+pin(474,176,'shut',G,'배드민턴 모임','1.5km · 저녁')+pin(474,280,'run',G,'러닝 크루','2.1km · 아침')
  return svg(b,'#e9eee0')
def H_():
  b='';w,g0=184,16
  for k,(t,f) in enumerate((('질문에 답하고','#eaf2da'),('내 유형을 알고','#fdf0e0'),('가까이서 함께','#dff0f3'))):
    x=16+k*(w+g0); b+=R(x,16,w,354,f,20)+f'<circle cx="{x+27}" cy="44" r="13" fill="{(G,O,"#2f7f93")[k]}"/>'+T(x+27,49,str(k+1),14,800,'#fff')+T(x+48,49.5,t,15.5,700,D,'start')
  b+=q(28,72,160,286,(('매우 그렇다',1),('그렇다',0),('보통이다',0),('아니다',0),('전혀 아니다',0)))
  x=228; b+=ty(x,72,160,286,37).replace(G,O).replace(L,'#fdf0e0')
  # map panel
  x=416; b+=f'<clipPath id="mp"><rect x="{x+12}" y="72" width="160" height="286" rx="16"/></clipPath><g clip-path="url(#mp)"><rect x="{x}" y="60" width="184" height="310" fill="#eef1e6"/><path d="M410 300C470 280 520 330 610 296V380H410z" fill="#a9d6e4"/><rect x="434" y="82" width="70" height="60" rx="12" fill="#cfe3ab"/><rect x="532" y="196" width="60" height="60" rx="12" fill="#cfe3ab"/><g stroke="#fff" fill="none"><path d="M410 176H610" stroke-width="13"/><path d="M518 60V300" stroke-width="13"/><path d="M410 288C470 266 520 314 610 282" stroke-width="9"/></g><path d="M518 218V176H470" stroke="{O}" stroke-width="4" stroke-dasharray="1 8" stroke-linecap="round" fill="none"/></g>'
  b+=f'<circle cx="518" cy="222" r="20" fill="{M}" fill-opacity=".22"/><circle cx="518" cy="222" r="9" fill="{M}" stroke="#fff" stroke-width="3"/>'
  b+=pin(464,126,'ball',G)+pin(556,112,'shut',G)+pin(462,240,'run',G)
  b+=f'<g {SH}>{R(434,306,148,42,"#fff",12)}</g>'+T(447,324,'풋살 모임',13,700,D,'start')+T(447,340,'1.2km · 저녁',11,500,'#6d6767','start')+f'<g>{R(534,316,40,22,G,11)}</g>'+T(554,331,'참여',11,700,'#fff')
  for X in (208,408): b+=f'<circle cx="{X}" cy="210" r="15" fill="#fff" {SH}/><path d="M{X-3} 203l7 7-7 7" fill="none" stroke="{G}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
  return svg(b,'#fbfaf5')
O3=[('G','테스트에서 주변 모임까지',G_(),'성향 테스트로 내 유형을 알고, 맞는 운동과 가까운 모임을 추천받습니다.'),('H','테스트에서 주변 모임까지',H_(),'성향 테스트로 내 유형을 알고, 맞는 운동과 가까운 모임을 추천받습니다.')]
if __name__=='__main__':
  d=open('d.html').read(); i=d.index('<section class="p " id="p3"'); j=d.index('</section>',i)+10; pg=d[i:j]; head=d[:d.index('<section')]
  a0=pg.index('<div class=app>'); a1=pg.index('<div class=bar>',a0)
  async def main():
    async with async_playwright() as p:
      b=await p.chromium.launch(channel='chromium'); g=await b.new_page(viewport={'width':1440,'height':810},device_scale_factor=1.5)
      for k,t,v,c in O3:
        s=pg[:a0]+f'<div class=app>{v}</div>'+pg[a1:]; s=re.sub(r'예상 앱 화면 · 홈과 성향 결과</h2><p>.*?</p>',f'{t}</h2><p>{c}</p>',s).replace('앱 이미지는','그림은')
        open('o.html','w').write(head+s); await g.goto('file:///home/claude/pf/o.html'); await g.evaluate('document.fonts.ready.then(()=>1)'); await g.screenshot(path=f'opt/FIT-BTI_{k}.png')
  asyncio.run(main())
