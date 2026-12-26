from art_cards import *
import random,math
C=('#5f8424','#3a7542','#25746c'); F=('#eef4dc','#e2f0e0','#dcefeb')
def spin(x,y,k,c,s=.74):
  return f'<g transform="translate({x:.1f},{y:.1f}) scale({s}) translate(0,-36)"><path d="M0 36C-9 24 -21 15 -21 0a21 21 0 0 1 42 0C21 15 9 24 0 36z" fill="{c}" stroke="#fff" stroke-width="2.500" {SH}/>{I(k,0,0,25,"#fff",2)}</g>'
def H2():
  b='';w=184;X=(16,216,416);Y,Hh=72,286
  for k,t in enumerate(('질문에 답하고','내 유형을 알고','가까이서 함께')):
    b+=R(X[k],16,w,354,F[k],20)+f'<circle cx="{X[k]+27}" cy="44" r="13" fill="{C[k]}"/>'+T(X[k]+27,49,str(k+1),14,800,'#fff')+T(X[k]+48,49.5,t,15.5,700,D,'start')
  b+=q(28,Y,160,Hh,(('매우 그렇다',1),('그렇다',0),('보통이다',0),('아니다',0),('전혀 아니다',0))).replace(G,C[0]).replace(M,C[0]).replace(L,F[0])
  b+=ty(228,Y,160,Hh,37).replace('함께할 때 오래가는 운동가','활동적인 운동가').replace(G,C[1]).replace(L,F[1])
  # map: streets drawn in a slightly rotated frame
  cx,cy,an=508,205,-13
  def rot(x,y): a=math.radians(an); return cx+(x-cx)*math.cos(a)-(y-cy)*math.sin(a), cy+(x-cx)*math.sin(a)+(y-cy)*math.cos(a)
  xs=(372,418,470,546,592,650); ys=(28,84,142,222,276); g=''
  random.seed(11)
  for i in range(5):
    for j in range(4):
      if (i,j)in((2,2),): continue
      x0,x1,y0,y1=xs[i]+8,xs[i+1]-8,ys[j]+8,ys[j+1]-8
      y=y0
      while y1-y>10:
        h=min(random.choice((14,18,22)),y1-y); x=x0
        while x1-x>9:
          ww=min(random.choice((13,18,24)),x1-x)
          if random.random()>.13: g+=R(x,y,ww,h,random.choice(('#e3ded0','#e9e4d8','#ddd8ca')),2.5)
          x+=ww+4
        y+=h+4
  park='<path d="M480 153C500 147 530 150 537 156C541 176 540 200 536 211C520 217 492 215 480 211C475 192 475 170 480 153z" fill="#c9dfa6"/><path d="M477 196C498 188 506 168 540 170" stroke="#f4eeda" stroke-width="4" fill="none"/><ellipse cx="522" cy="195" rx="10" ry="6.500" fill="#a9d3df"/>'
  for x,y,r in ((487,163,5),(496,158,4),(490,177,4.5),(500,203,5),(511,206,4),(528,160,4.5),(532,183,3.500),(487,204,4)): park+=f'<circle cx="{x}" cy="{y}" r="{r}" fill="#8fb767"/><circle cx="{x-1}" cy="{y-1.2}" r="{r*.55}" fill="#a8cb82"/>'
  road=[('M340 142H680',11),('M546 -20V420',11),('M340 222H680',7.5),('M470 -20V276',7.5),('M340 84H680',5.5),('M418 -20V276',5),('M592 -20V276',5)]
  rd=''.join(f'<path d="{p}" stroke="#d9d3c3" stroke-width="{s+2}"/>' for p,s in road)+''.join(f'<path d="{p}" stroke="{"#fdf3d3" if s>10 else "#fff"}" stroke-width="{s}"/>' for p,s in road)
  route=f'<path d="M508 222H470V112" fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/><path d="M508 222H470V112" fill="none" stroke="{C[2]}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>'
  river='<path d="M340 296C420 268 470 318 540 298S640 268 690 288" fill="none" stroke="#cfe3b4" stroke-width="54"/><path d="M340 300C420 272 470 322 540 302S640 272 690 292" fill="none" stroke="#a9d5e2" stroke-width="40"/><path d="M400 296C430 290 455 304 480 308M560 300C590 292 610 288 630 288" fill="none" stroke="#c4e4ed" stroke-width="2.500" stroke-linecap="round"/>'
  b+=f'<clipPath id="mp"><rect x="428" y="{Y}" width="160" height="{Hh}" rx="16"/></clipPath><g clip-path="url(#mp)"><rect x="416" y="60" width="184" height="310" fill="#f3f0e7"/><g transform="rotate({an} {cx} {cy})">{g}{park}{river}<g fill="none">{rd}</g>{route}</g></g><rect x="428" y="{Y}" width="160" height="{Hh}" rx="16" fill="none" stroke="#fff" stroke-width="3"/>'
  mx,my=rot(508,222); b+=f'<circle cx="{mx:.1f}" cy="{my:.1f}" r="15" fill="#2f7fd0" fill-opacity=".18"/><circle cx="{mx:.1f}" cy="{my:.1f}" r="6.500" fill="#2f7fd0" stroke="#fff" stroke-width="2.500"/>'
  def lab(x,y,t): return f'<text x="{x:.1f}" y="{y:.1f}" font-size="11" font-weight="700" fill="{D}" text-anchor="middle" stroke="#fff" stroke-width="3" paint-order="stroke" stroke-linejoin="round">{t}</text>'
  for px,py,k,t in ((470,112,'ball','풋살'),(560,150,'shut','배드민턴'),(574,232,'run','러닝')):
    x,y=rot(px,py); x=min(max(x,450),566); b+=spin(x,y,k,C[2])+(lab(x+31,y-22,t) if k=='ball' else lab(x,y+12,t))
  b+=f'<g {SH}>{R(436,306,144,44,"#fff",12)}</g>'+T(449,325,'풋살 모임',13,700,D,'start')+T(449,341,'1.2km · 저녁',11,500,'#6d6767','start')+R(533,317,39,22,C[2],11)+T(552.5,332,'참여',11,700,'#fff')
  for x in (208,408): b+=f'<circle cx="{x}" cy="215" r="14" fill="#fff" {SH}/><path d="M{x-3} 208.500l6.500 6.500-6.500 6.500" fill="none" stroke="{C[1]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
  return svg(b,'#fbfaf5')
