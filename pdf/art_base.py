import math,re,asyncio
from playwright.async_api import async_playwright
G='#4a6b1c';L='#eaf2da';M='#5b8423';O='#d98324';D='#2f3329'
T=lambda x,y,t,s=15,w=600,f=D,a='middle':f'<text x="{x}" y="{y}" font-size="{s}" font-weight="{w}" fill="{f}" text-anchor="{a}">{t}</text>'
IC={'ball':'<circle cx="12" cy="12" r="9"/><path d="M12 8l4 3-1.5 4.5h-5L8 11zM12 8V3M16 11l4.6-1.6M14.500 15.500l2.800 4M9.500 15.500l-2.800 4M8 11L3.400 9.400"/>',
'shut':'<path d="M9 15L4 6l4-2 3 1 3-2 4 3 2 3M9 15l11-6M9 15L8 4M9 15l5-12M9 15l9-9"/><circle cx="7.500" cy="17.500" r="3.200"/>',
'run':'<circle cx="15" cy="4.500" r="2"/><path d="M7 9l4.500-2 3 3.500 3.500 1M12 7.500l-2 5.500 4 3-1 5.500M10 13.500l-2 4H4"/>',
'gym':'<path d="M8 12h8M5 7v10M8 5v14M16 5v14M19 7v10M2.500 10v4M21.500 10v4"/>','mat':'<circle cx="6" cy="8" r="2"/><path d="M8 11l4 4h8M9 12l-3 5h6M3 20h18"/>','walk':'<path d="M12 3l5 7h-3l4 5H6l4-5H7zM12 15v6"/>'}
def I(k,x,y,s,c=G,w=1.6): return f'<g transform="translate({x-s/2},{y-s/2}) scale({s/24})" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round">{IC[k]}</g>'
R=lambda x,y,w,h,f='#fff',r=14,e='':f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{f}" {e}/>'
def svg(b,bg): return f'<svg viewBox="0 0 616 386" preserveAspectRatio="xMidYMid slice" style="width:100%;height:100%;display:block;font-family:Pre;letter-spacing:-.02em"><defs><filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="5" stdDeviation="7" flood-color="#2d3f14" flood-opacity=".16"/></filter></defs><rect width="616" height="386" fill="{bg}"/>{b}</svg>'
# A flow
def A():
  b=''
  for y0,y1 in ((193,102),(193,284)): b+=f'<path d="M222 193C258 193 246 {y1} 282 {y1}" fill="none" stroke="{M}" stroke-width="3"/>'
  for y,ys in ((102,(48,102,156)),(284,(230,284,338))):
    for q in ys: b+=f'<path d="M412 {y}C438 {y} 436 {q} 462 {q}" fill="none" stroke="#a9bd8a" stroke-width="2.500"/>'
  b+=f'<g filter="url(#sh)">{R(30,92,194,202)}</g>'+T(50,124,'운동 성향 테스트',13,700,M,'start')+T(50,152,'경쟁보다 즐기는 것이',16,700,D,'start')+T(50,174,'더 중요하다?',16,700,D,'start')
  for n,(t,o) in enumerate((('매우 그렇다',1),('보통이다',0),('아니다',0))): b+=R(50,190+n*32,154,26,L if o else '#f4f4f1',13)+f'<circle cx="66" cy="{203+n*32}" r="5.500" fill="{M if o else "#fff"}" stroke="{M if o else "#b9b2b2"}" stroke-width="1.500"/>'+T(80,208+n*32,t,13,700 if o else 500,D,'start')
  for y,c,t,d in ((102,G,'ENFP','함께하는 운동'),(284,O,'ISTJ','혼자 하는 운동')): b+=f'<g filter="url(#sh)">{R(280,y-42,134,84,c,18)}</g>'+T(347,y+2,t,27,800,'#fff')+T(347,y+25,d,14,600,'#fff')
  for c,L3 in ((G,((48,'ball','풋살'),(102,'shut','배드민턴'),(156,'run','러닝 크루'))),(O,((230,'run','러닝'),(284,'gym','근력 운동'),(338,'mat','필라테스')))):
    for y,k,t in L3: b+=f'<g filter="url(#sh)">{R(460,y-22,130,44,"#fff",22)}</g>'+I(k,484,y,25,c)+T(504,y+5.5,t,15,700,D,'start')
  return svg(b,'#eef4e2')
def rad(cx,cy,r,v,lb,c):
  p=lambda q:' '.join(f'{cx+r*a*math.sin(k*2*math.pi/5):.1f},{cy-r*a*math.cos(k*2*math.pi/5):.1f}' for k,a in enumerate(q))
  o=''.join(f'<polygon points="{p([q]*5)}" fill="none" stroke="#d6d9cd"/>' for q in (.33,.66,1))+f'<polygon points="{p(v)}" fill="{c}" fill-opacity=".28" stroke="{c}" stroke-width="2.500"/>'
  for k,t in enumerate(lb):
    x=cx+(r+15)*math.sin(k*2*math.pi/5);y=cy-(r+13)*math.cos(k*2*math.pi/5)+4; o+=T(round(x),round(y),t,12,600,'#5e5858','middle' if k==0 else 'start' if k<3 else 'end') if k in(0,) else T(round(x)+(-6 if k in(1,2) else 6),round(y),t,12,600,'#5e5858','start' if k<3 else 'end')
  return o
def B():
  b=''
  for x,c,s,t,d,v,lb,ic,nm in ((36,G,L,'ENFP','함께할 때 오래가는 운동가',[.85,.8,.55,.4,.7],['활동성','사회성','경쟁성','전략성','지구력'],('ball','shut','run'),('풋살','배드민턴','러닝 크루')),(320,O,'#fdf0e0','ISTJ','계획대로 꾸준한 운동가',[.65,.3,.35,.4,.85],['활동성','사회성','경쟁성','유연성','계획성'],('run','gym','mat'),('러닝','근력','필라테스'))):
    b+=f'<g filter="url(#sh)">{R(x,22,260,342,"#fff",20)}</g><path d="M{x} 104V42a20 20 0 0 1 20-20h220a20 20 0 0 1 20 20v62z" fill="{c}"/>'+T(x+22,64,t,32,800,'#fff','start')+T(x+22,89,d,14.5,600,'#fff','start')+rad(x+130,190,58,v,lb,c)
    for n,(k,m) in enumerate(zip(ic,nm)): cx=x+50+n*80; b+=f'<circle cx="{cx}" cy="302" r="22" fill="{s}"/>'+I(k,cx,302,28,c)+T(cx,346,m,13.5,700)
  return svg(b,'#f1f3ea')
def C():
  b='<path d="M-10 300C120 250 190 330 320 290S520 250 630 292V400H-10z" fill="#bfe0ea"/>'
  b+='<rect x="40" y="38" width="150" height="104" rx="22" fill="#cfe3ab"/><rect x="440" y="150" width="146" height="82" rx="20" fill="#cfe3ab"/>'
  for x,y in ((70,66),(100,112),(158,64),(168,118),(470,176),(556,178),(560,212)): b+=f'<circle cx="{x}" cy="{y}" r="11" fill="#9dc26a"/>'
  for x,y,w,h in ((236,40,70,46),(326,34,56,56),(420,30,84,44),(530,40,60,70),(232,168,64,42),(350,186,60,40),(44,190,80,40)): b+=R(x,y,w,h,'#fff',8)
  b+='<g fill="none" stroke="#fff" stroke-linecap="round"><path d="M-10 160H630" stroke-width="17"/><path d="M212 -10V270" stroke-width="17"/><path d="M414 -10V262" stroke-width="17"/><path d="M-10 262C130 214 190 292 320 252S520 212 630 254" stroke-width="12"/></g>'
  b+=f'<path d="M308 160H212V240C150 236 90 236 62 246" fill="none" stroke="{O}" stroke-width="5" stroke-dasharray="2 10" stroke-linecap="round"/>'
  b+=f'<circle cx="308" cy="160" r="32" fill="{M}" fill-opacity=".2"/><circle cx="308" cy="160" r="13" fill="{M}" stroke="#fff" stroke-width="4"/>'
  def pin(x,y,k,c,t,d,side=1):
    w=126; X=x+30 if side>0 else x-30-w
    return f'<g filter="url(#sh)"><path d="M{x} {y+42}C{x-10} {y+28} {x-25} {y+18} {x-25} {y}a25 25 0 0 1 50 0C{x+25} {y+18} {x+10} {y+28} {x} {y+42}z" fill="{c}"/>{R(X,y-23,w,46,"#fff",12)}</g>'+I(k,x,y,30,'#fff',1.8)+T(X+13,y-3,t,14.5,700,D,'start')+T(X+13,y+15,d,12,500,'#6d6767','start')
  b+=pin(96,92,'ball',G,'풋살 모임','1.2km · 저녁')+pin(446,70,'shut',G,'배드민턴 모임','1.5km · 저녁')+pin(438,196,'run',G,'러닝 크루','2.1km · 아침')+pin(62,206,'walk',O,'산책 코스','혼자 걷기 좋은 길')
  b+=f'<g filter="url(#sh)">{R(140,316,336,48,"#fff",24)}</g>'+f'<circle cx="166" cy="340" r="7" fill="{G}"/>'+T(181,345,'함께하는 운동 모임',14.5,700,D,'start')+f'<circle cx="328" cy="340" r="7" fill="{O}"/>'+T(343,345,'혼자 하는 코스',14.5,700,D,'start')
  return svg(b,'#e9eee0')
O3=[('A','성향 테스트에서 추천까지',A(),'질문에 답하면 유형이 정해지고, 유형에 맞는 운동이 추천됩니다.'),('B','운동 성향 유형 카드',B(),'유형마다 성향 그래프와 어울리는 운동을 한 장에 보여 줍니다.'),('C','내 주변 운동 지도',C(),'내 위치에서 가까운 모임과 혼자 하기 좋은 코스를 찾습니다.')]
if __name__=='__main__':
  d=open('d.html').read(); i=d.index('<section class="p " id="p3"'); j=d.index('</section>',i)+10; pg=d[i:j]; head=d[:d.index('<section')]
  a0=pg.index('<div class=app>'); a1=pg.index('<div class=bar>',a0)
  async def main():
    async with async_playwright() as p:
      b=await p.chromium.launch(channel='chromium'); g=await b.new_page(viewport={'width':1440,'height':810},device_scale_factor=1.5)
      for k,t,v,c in O3:
        q=pg[:a0]+f'<div class=app>{v}</div>'+pg[a1:]; q=re.sub(r'예상 앱 화면 · 홈과 성향 결과</h2><p>.*?</p>',f'{t}</h2><p>{c}</p>',q)
        open('o.html','w').write(head+q); await g.goto('file:///home/claude/pf/o.html'); await g.evaluate('document.fonts.ready.then(()=>1)'); await g.screenshot(path=f'opt/FIT-BTI_{k}.png')
  asyncio.run(main())
