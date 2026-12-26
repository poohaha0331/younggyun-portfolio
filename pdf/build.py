# 포트폴리오 PDF를 만듭니다. 사실(이름, 기간, 팀, 역할)은 ../content/portfolio.json 에서 읽습니다.
# 실행: python3 build.py   (제출용은 PORTFOLIO_PHONE 환경 변수를 주면 out/submit.pdf 로 따로 만듭니다)
import asyncio,json,os,re
from pathlib import Path
from playwright.async_api import async_playwright
F='fonts/PretendardVariable.ttf'; S='https://younggyun-portfolio.netlify.app'
CSS=f"""@font-face{{font-family:Pre;src:url({F});font-weight:100 900}}@font-face{{font-family:Out;src:url(fonts/outfit-latin-700-normal.woff2);font-weight:700}}
@page{{size:1440px 810px;margin:0}}*{{margin:0;padding:0;box-sizing:border-box;list-style:none}}body{{font-family:Pre;color:#3d3a3a;word-break:keep-all;-webkit-print-color-adjust:exact}}a{{color:inherit;text-decoration:none}}
.p{{position:relative;width:1440px;height:810px;background:#f1f1f1;overflow:hidden;break-after:page}}.p:last-child{{break-after:auto}}
.tb{{position:absolute;left:0;top:0;width:1440px;height:67px;background:#625c5c}}.tb a{{position:absolute;top:30px;width:184px;height:37px;padding:7px 34px;font:500 16px Pre;color:#c9c2c2}}
.b{{position:absolute;left:92px;right:92px;top:98px;bottom:52px}}.k{{display:flex;align-items:center;gap:20px;font-size:19px;color:#6d6767;margin-bottom:20px}}.k b{{border-left:5px solid var(--c);background:var(--s);color:var(--c);padding:7px 22px 7px 14px;font-weight:700}}
.o{{--c:#8a4a1c;--s:#fbeade}}.h{{--c:#17595a;--s:#dff0ee}}h1{{font-size:41px;font-weight:800;letter-spacing:-.03em;line-height:1.25}}.l{{font-size:21.5px;color:#5e5858;margin-top:6px;line-height:1.5}}
h2{{font-size:23px;font-weight:800;letter-spacing:-.02em}}p,li,dd{{font-size:20px;line-height:1.55}}.c{{background:#fff;border:1px solid #d3cdcd;border-radius:10px;padding:20px 24px}}.c h2{{color:var(--c);margin-bottom:6px}}
.pg{{position:absolute;right:92px;bottom:18px;font-size:15px;color:#8b8484}}.n{{position:absolute;left:92px;bottom:18px;font-size:15px;color:#7a7373}}
img{{display:block}}.im{{border-radius:10px;border:1px solid #d3cdcd;width:100%;object-fit:cover}}figcaption{{font-size:18px;font-weight:600;margin-top:9px;line-height:1.45;color:#4b4646}}
dl{{display:grid;grid-template-columns:auto 1fr;gap:10px 24px}}dt{{font-size:20px;font-weight:700;color:var(--c);line-height:1.55}}
.bt{{display:inline-block;background:var(--c);color:#fff;font-weight:700;font-size:18px;border-radius:99px;padding:11px 24px}}"""
T=['Home','About','Projects','Contact']; TG=['p1','p2','p4','p15']
def page(n,act,body,cls='',note=''):
  t=''; X=[84,267,451,635]
  for i in [j for j in range(4) if j!=act]+[act]:
    x=X[i]; f='#f1f1f1' if i==act else 'none'; st='none' if i==act else '#a9a1a1'
    t+=f'<path d="M{x} 67L{x+7} 39Q{x+9} 30 {x+17} 30H{x+171}Q{x+179} 30 {x+181} 39L{x+188} 67" fill="{f}" stroke="{st}" stroke-width="1.5"/>'
  l=''.join(f'<a href="#{TG[i]}" style="left:{X[i]}px;{"color:#4b4646;font-weight:700" if i==act else ""}">{T[i]}</a>' for i in range(4))
  return f'<section class="p {cls}" id="p{n}"><div class=tb><svg width=1440 height=67>{t}</svg>{l}</div>{body}{f"<div class=n>{note}</div>" if note else ""}<div class=pg>{n} / [[pdfPages]]</div></section>'
def K(p,s): return f'<div class=k><b>{p}</b>{s}</div>'
B='프로젝트 01 · FIT-BTI'; O='프로젝트 02 · 오운홈'; A='프로젝트 03 · HALO'
def doc(phone):
  P=[]
  cv=lambda cl,k,t,d,pg,to:f'<a class="c cv {cl}" href="#{to}"><span>{k}<i>{pg}</i></span><h1>{t}</h1><p>{d}</p></a>'
  it=lambda cl,n,t,d,to:f'<a class="it {cl}" href="#{to}"><span>{n}</span><h2>{t}</h2><p>{d}</p></a>'
  P.append(page(1,0,f"""<div class=b><div class=hero><div class=big>Portfolio</div><p>[[name]] 학습 · 프로젝트 포트폴리오</p></div>
  <div class="g g3" style="flex:none;margin:0">{it('f','01','FIT-BTI','맞춤 운동 추천 서비스 기획','p4')}{it('o','02','오운홈','웹캠 자세 분석 홈트레이닝','p8')}{it('h','03','HALO','산업근로자 안전 모니터링','p12')}</div>
  <p class=site><a href="{S}">3D 포트폴리오 사이트　<b>younggyun-portfolio.netlify.app ↗</b></a></p></div>""",'cover'))
  t=lambda h,d:f'<div class=c><h2>{h}</h2><p>{d}</p></div>'
  sh=lambda x,n:f'<h2 class=sh style="grid-column:span {n}">{x}</h2>'
  P.append(page(2,1,f"""<div class=b><h1>소개와 기술</h1><p class=l>프로젝트로 배우며 성장하는 [[name]]입니다.</p><div class="g g4" style="grid-template-rows:auto .75fr auto 1fr">
  {sh('사용 기술',4)}{t('HTML','화면 구조 구현')}{t('CSS','배치와 반응형 수정')}{t('JavaScript','화면 동작 구현')}{t('협업 도구','GitHub · Notion<br>Figma · Slack')}
  {sh('핵심 역량',2)}{sh('교육과 자격증',2)}{t('문제해결력','원인을 확인한 뒤 수정하고, 같은 흐름으로 다시 점검합니다.')}{t('협업과 소통','오류와 수정 내용을 팀원과 공유하고, 기능 연결을 함께 조율합니다.')}{t('헬스케어 AX<br>서비스 개발 과정','스마트인재개발원<br>[[course.period]]<br>국비 지원 960시간 수료')}{t('Azure AI<br>Fundamentals','Microsoft Certified<br>AI-901<br>2026.11 취득')}</div></div>"""))
  rows=lambda L:'<div class="c rows">'+''.join(f'<div><b>{a}</b><p>{d}</p></div>' for a,d in L)+'</div>'
  intro=lambda im,pos,url,sec,nt:f'<div class="c pic"><img src="{im}" style="object-position:{pos}"><div class=bar><a class=bt href="{S}/portfolio/{url}">▶ 시연영상 보기 · {sec}초</a><span>{nt}</span></div></div>'
  def edu(cl,n,t,p,L,pn,pt,pd,to):
    rw=''.join(f'<div><b>{a}</b><span>{d}</span></div>' for a,d in L)
    return f'<div class="edc {cl}"><div class="c ed"><div class=eh><span>{n}</span><h2>{t}</h2><p>{p}</p></div><div class=er>{rw}</div></div><a class=ep href="#{to}"><span>{pn}</span><b>{pt}</b><i>{pd}</i></a></div>'
  P.append(page(3,1,f"""<div class=b><h1>교육 과정에서 배운 내용</h1><p class=l>[[course.name]] · [[course.period]] · 단계마다 팀 프로젝트로 마무리했습니다.</p>
  <div class="g g3">{edu('f','1','웹과 데이터 기초','6월–7월',[('HTML · CSS','6.19–6.26'),('Python','6.24–7.3'),('데이터베이스','6.29–7.6'),('Python 라이브러리','7.7–7.9'),('크롤링','7.13–7.15'),('실데이터 분석','7.16–7.20')],'미니 프로젝트','FIT-BTI','[[projects.fitbti.periodShort]]','p4')}{edu('o','2','AI 모델과 웹 개발','7월–9월',[('머신러닝','7.28–8.6'),('YOLO (객체 탐지)','8.6–8.14'),('Java','8.10–8.24'),('JavaScript','8.25–9.1'),('Spring','9.2–9.11'),('Git','9.11')],'핵심 프로젝트','오운홈','[[projects.ownhome.periodShort]]','p8')}{edu('h','3','언어 AI와 자동화','10월–12월',[('텍스트마이닝','10.1–10.6'),('딥러닝','10.7–10.14'),('자연어처리','10.15–10.22'),('챗봇','10.22–10.29'),('n8n 자동화','10.30–11.4'),('Azure AI-901 자격증','11월 취득')],'실전 프로젝트','HALO','[[projects.halo.periodShort]]','p12')}</div></div>"""))
  stp=lambda a,h,d:f'<div class="c mid"><span class=tag>{a}</span><h2>{h}</h2><p>{d}</p></div>'
  from art_fitbti import H2; APP=H2()
  stp=lambda a,h,d:f'<div class="c mid"><span class=tag>{a}</span><h2>{h}</h2><p>{d}</p></div>'
  P.append(page(4,2,f"""<div class="b f">{K(B,'첫 미니 프로젝트 · [[projects.fitbti.team]] [[projects.fitbti.members]] · [[projects.fitbti.period]]')}<h1>FIT-BTI · 맞춤 운동 추천 앱 기획</h1><p class=l>성향 테스트로 나에게 맞는 운동을 추천하고, 가까운 모임까지 이어 주는 서비스입니다.</p>
  <div class="g g2" style="grid-template-rows:repeat(3,minmax(0,1fr))"><div class="c pic" style="grid-row:span 3"><div class=app>{APP}</div><div class=bar><div><h2>테스트에서 주변 모임까지</h2><p>성향 테스트로 내 유형을 알고, 맞는 운동과 가까운 모임을 추천받습니다.</p></div></div></div>
  {stp('만든 이유','나에게 맞는 운동을 찾기 어렵다','시간 · 관심 · 정보가 부족해 시작하지 못하거나 중간에 포기합니다.')}{stp('핵심 기능','성향 테스트, 맞춤 추천, 주변 모임','테스트 결과로 1인 또는 단체 운동을 추천하고 가까운 모임을 안내합니다.')}{stp('팀 결과물','데이터 분석부터 화면 시안까지 기획','가설 검증부터 예상 화면까지, 역할을 나누지 않고 [[projects.fitbti.members]]이 함께 만들었습니다.')}</div></div>""",'','그림은 팀 시안을 바탕으로 포트폴리오용으로 새로 그린 예시이며, 실제 앱은 구현 전 기획 단계입니다.'))
  bar=lambda L,mx,hi:'<div class=bars>'+''.join(f'<div class="{"hi" if a in hi else ""}"><span>{a}</span><i><u style="width:{v/mx*100:.2f}%"></u><b>{v:.1f}%</b></i></div>' for a,v in L)+'</div>'
  bar2=lambda L,mx:'<div class="bars two">'+''.join(f'<div><span>{a}</span><i><em><u style="width:{m/mx*100:.2f}%"></u><b>{m:.1f}%</b></em><em class=w><u style="width:{w/mx*100:.2f}%"></u><b>{w:.1f}%</b></em></i></div>' for a,m,w in L)+'</div>'
  hy=lambda n,q,num,lab,ch,cap:f'<div class="c hy"><h2>가설 {n}. {q}</h2><div class=hb><div class=num><b>{num}<small>%</small></b><p>{lab}</p></div>{ch}</div><div class=cap>{cap}</div></div>'
  P.append(page(5,2,f"""<div class="b f">{K(B,'데이터 분석')}<h1>가설 4개를 세우고 데이터로 확인했습니다</h1><div class="g g2" style="grid-template-rows:1fr 1fr;margin-top:18px;gap:20px 24px">
  {hy(1,'관심이 부족해 시작하지 않는다','19.4','관심 부족<br>시간 다음으로 많음',bar([('시간 부족',22.1),('관심 부족',19.4),('시설 접근성',12.0)],30,('관심 부족',)),'체육활동에 참여하지 않는 이유, 응답 비중')}
  {hy(2,'정보가 부족해 중간에 포기한다','19.9','활동 정보 부족<br>시설 · 프로그램도 부족',bar([('시설 접근성',39.3),('활동 정보',19.9),('프로그램',14.6)],54,('활동 정보',)),'체육활동을 그만둔 이유, 응답률 (1위는 시간 부족 72.9%)')}
  {hy(3,'성별에 따라 원하는 운동이 다르다','56.9','야외 걷기 · 산책<br>남녀 모두 1위',bar2([('야외 걷기',56.7,57.6),('시설 방문',17.9,15.7),('홈트레이닝',15.0,16.7)],80),'희망하는 운동 방식 <span class=lg><u></u>남성 <u class=w></u>여성</span>')}
  {hy(4,'꾸준히 하는 사람은 많지 않다','24.3','주 4회 이상 운동<br>넷 중 한 명 정도',bar([('전혀 안 함',29.2),('주 3회 이하',46.5),('주 4회 이상',24.3)],63,('주 4회 이상',)),'규칙적인 체육활동 빈도, 세 구간으로 묶음')}</div></div>""",'','팀 발표자료(FIT-BTI)의 분석 결과를 다시 그린 그래프입니다.'))
  J=[('운동 부족','운동을 시작해 볼까?','체력이 걱정됨'),('운동 검색','어떤 운동을 골라야 할까?','종류가 너무 많음'),('운동 시작','찾은 운동을 일단 해 보자','나와 맞지 않음'),('재검색','새로운 운동을 찾아보자','또 종류가 너무 많음'),('운동 포기','나에게 맞는 걸 모르겠어!','결국 포기')]
  jn='<div class=jn>'+''.join(f'<div class="c{" end" if n==4 else ""}"><span class=tag>{a}</span><h2>“{q}”</h2><p>{d}</p></div>' for n,(a,q,d) in enumerate(J))+'</div>'
  pp=lambda a,x,y:f'<div class="c mid"><p class=pq>{a}</p><h2>{x}</h2><p>{y}</p></div>'
  P.append(page(6,2,f"""<div class="b f">{K(B,'고객 여정과 해결 방안')}<h1>사용자가 포기하는 지점에서 기능을 찾았습니다</h1>
  <h2 class=sh style="margin-top:22px;align-self:flex-start">고객 여정</h2>{jn}<h2 class=sh style="margin-top:22px;align-self:flex-start">해결 방안</h2>
  <div class="g g3" style="margin-top:12px">{pp('맞는 운동을 찾기 어려움','성향 진단과 목적별 추천','다이어트 · 체력 · 취미에 맞춰 운동 추천')}{pp('혼자 하면 흥미를 잃음','가까운 코스와 모임 추천','GPS로 동네 운동 코스와 모임 안내')}{pp('꾸준히 하기 어려움','목표 관리와 운동 기록','일정 관리, 출석 체크, 기록 제공')}</div></div>"""))
  ph=lambda i,a,d:f'<div class="c ph"><div><img src="assets/f_{i}.png"></div><h2>{a}</h2><p>{d}</p></div>'
  P.append(page(7,2,f"""<div class="b f">{K(B,'예상 화면')}<h1>테스트부터 모임 찾기까지 네 단계로 이어집니다</h1><div class="g g4">{ph('test','1. 운동 성향 테스트','질문에 답하며 성향 확인')}{ph('res','2. 나의 성향 결과','다섯 항목 그래프와 유형')}{ph('rec','3. AI 맞춤 추천','1인 · 단체 운동 추천')}{ph('near','4. 주변 장소와 모임','GPS로 가까운 모임 찾기')}</div></div>""",'','팀이 만든 예상 구현 이미지이며, 실제 앱 구현 전 기획 단계입니다. 화면 속 정보는 예시입니다.'))
  P.append(page(8,2,f"""<div class="b o">{K(O,'소개와 본인 역할')}<h1>오운홈 · 홈트레이닝 플랫폼</h1><p class=l>혼자 운동할 때 자세를 확인하기 어렵고 꾸준히 참여하기 힘든 문제를, 웹캠 자세 분석과 미션 · 보상, 지역 크루로 풀어낸 서비스입니다.</p>
  <div class="g g2">{intro('assets/im-004-003.png','center','ounhome-demo.mp4',51,'새 디자인을 입힌 프론트엔드를<br>예시 데이터로 촬영')}{rows([('팀 · 일정','[[projects.ownhome.team]] · [[projects.ownhome.members]] · [[projects.ownhome.period]]'),('내 역할','[[projects.ownhome.role]]'),('운동 · 자세 보정','종목 선택, 캘리브레이션, 결과 화면 구현'),('미션','목록, 진행 상태, 보상 안내를 응답 데이터와 연결'),('홈크루 · 대전','가입, 채팅, 크루대전 화면 구성과 전환 점검'),('랭킹','지역 · 크루 랭킹 화면과 탭 전환 구현'),('점검 · 협업','PC · 모바일 배치 점검, 오류와 수정 내용 공유')])}</div></div>"""))
  P.append(page(9,2,f"""<div class="b o">{K(O,'화면 흐름도')}<h1>로그인부터 하위 기능까지의 화면 흐름</h1><p class=l>주황 테두리가 제가 담당한 영역입니다.</p><div class=g><img src="assets/flow_c.png" style="width:100%;height:100%;object-fit:contain"></div></div>""",'','실선: 주요 메뉴 · 하위 기능 　 점선: 비회원 경로 　 비회원은 기록 저장 시 로그인 필요'))
  shot=lambda i,h,a,d,pos='top':f'<div class="c shot"><img src="{i}" style="height:{h}px;object-position:{pos}"><div><h2>{a}</h2><p>{d}</p></div></div>'
  P.append(page(10,2,f"""<div class="b o">{K(O,'담당 화면과 기술')}<h1>제가 담당한 화면</h1><p class=l>JavaScript로 종목 선택과 단계별 화면을 연결하고, 미션 진행 상태를 표시했습니다.</p>
  <div class="g g3" style="flex:none;margin-top:18px">{shot('assets/x_cam2.jpg',226,'실시간 판정','MediaPipe Pose의 관절 좌표와 Canvas로 자세 분석 화면을 구성')}{shot('assets/x_crew.jpg',226,'홈크루','크루 정보, 채팅, 크루대전 탭 전환. API 연결은 팀원과 조율')}{shot('assets/x_rank.jpg',226,'랭킹','지역별 · 크루별 순위 표시. API 연결은 팀원과 조율')}</div>
  <div class="g g2 tight" style="margin-top:18px">{t('팀 전체 기술 · 프론트엔드','HTML · CSS · JavaScript · MediaPipe Pose · Canvas<br>카메라 API · MediaRecorder · Web Speech API')}{t('팀 전체 기술 · 백엔드와 DB','Java 17 · Spring Boot · Spring Security/JWT<br>WebSocket · MySQL')}</div></div>""",'','화면은 시연영상에서 가져온 예시 데이터이며, 운동하는 사람은 앱의 가이드 영상입니다.'))
  st=lambda n,a,d:f'<div class=c><i class=no>{n}</i><h2>{a}</h2><p>{d}</p></div>'
  P.append(page(11,2,f"""<div class="b o">{K(O,'문제 해결과 회고')}<h1>로그인 후 이전 UI가 다시 나타나는 문제</h1>
  <div class="g g4" style="flex:1.25">{st(1,'원인','랜딩과 로그인 후 메뉴가 서로 다른 렌더 함수를 쓰고 있어, 소개 화면만 바꾸면 메뉴 화면에는 반영되지 않았습니다.')}{st(2,'수정','router.js의 화면 분기를 확인하고, 각 메뉴의 렌더 함수와 공통 셸의 CSS를 함께 고쳤습니다.')}{st(3,'확인','PC와 모바일에서 메뉴 전환과 배치를 다시 확인했습니다.')}{st(4,'배움','고치기 전에 화면이 어떤 경로로 진입하는지 먼저 파악해야 합니다.')}</div>
  <h2 class=sh style="margin-top:26px;align-self:flex-start">회고 · KPT</h2><div class="g g3" style="margin-top:14px;flex:.8">{t('Keep · 유지할 점','수정 후 같은 흐름으로 다시 확인하고, 오류와 진행 상황을 팀원에게 공유하기')}{t('Problem · 보완할 점','로그인 전후와 화면 크기에 따라 적용되는 렌더 구조를 초기에 파악하기')}{t('Try · 다음 프로젝트','PC · 모바일 점검 항목을 먼저 정리하고, 수정 전후 화면과 변경 이유를 기록하기')}</div></div>"""))
  P.append(page(12,2,f"""<div class="b h">{K(A,'소개와 본인 역할')}<h1>HALO · 산업근로자 안전 모니터링</h1><p class=l>갤럭시 워치로 휴식 중 회복 상태를 살피고, 필요하면 관리자에게 알리는 서비스입니다.</p>
  <div class="g g2">{intro('assets/im-010-008.png','center;flex:none','halo-demo.mp4',44,'앱 · 워치는 화면 시안,<br>관리자 웹은 팀의 실제 코드로 촬영')}{rows([('팀 · 일정','[[projects.halo.team]] · [[projects.halo.members]] · [[projects.halo.period]]'),('내 역할','[[projects.halo.role]]<br>작업자 · 관리자 모바일 앱, 워치, 관리자 웹의 시안 개선에 참여하고, 사용자별로 필요한 정보와 조작을 화면 흐름에 반영'),('팀 기술','Wear OS · Kotlin · Flutter · Spring Boot<br>MySQL · SQLite · Python'),('팀 검증','알림 취소 시간이 끝난 뒤 관리자 폰 진동까지 약 2.7초<br><small>시범 검증, HALO 최종 발표자료 20쪽</small>')])}</div></div>""",'','그림은 관리자 웹의 공장 배치도입니다.'))
  P.append(page(13,2,f"""<div class="b h">{K(A,'모바일 앱과 워치')}<h1>회복 이상 후보가 생기면, 폰과 워치가 함께 묻습니다</h1>
  <div class="g g3" style="flex:none">{shot('assets/x_check.jpg',274,'1. 10초 확인','"괜찮아요"를 누르면 알림 취소')}{shot('assets/x_sent.jpg',274,'2. 관리자에게 알림','응답이 없거나 도움을 요청할 때')}{shot('assets/x_ack.jpg',274,'3. 진행 상태','관리자의 확인과 대응 완료까지 표시')}</div>
  <div class="g g3" style="margin-top:24px">{t('역할별 모바일 앱','작업자는 출근 체크인과 상태 확인, 관리자는 현황 확인과 알림 대응')}{t('워치 SOS','40mm · 44mm 원형 화면. 1.5초 길게 누르거나 3번 터치해 요청')}{t('전송 실패와 기기 상태','SOS 재시도 안내, 맥박 신호 · 배터리 · 폰 연결 화면 제공')}</div></div>""",'','예시 데이터로 만든 화면 시안이며 실제 관리자에게 알림을 보내지 않습니다. 생체 신호는 작업자 폰에 저장 · 분석하고, 서버는 상태 · 사유 · 알림 기록만 관리하도록 설계했습니다.'))
  side=lambda i,a,d:f'<div class="c side"><img src="{i}"><div><h2>{a}</h2><p>{d}</p></div></div>'
  P.append(page(14,2,f"""<div class="b h">{K(A,'관리자 웹')}<h1>현장 확인부터 근무 기록까지 한 구조로</h1>
  <div class="g g2" style="grid-template-rows:repeat(3,minmax(0,1fr));grid-auto-flow:column"><div class="c shot" style="grid-row:span 3;display:flex;flex-direction:column"><img src="assets/x_dash.jpg" style="flex:none;height:auto;aspect-ratio:16/9"><div style="flex:1;padding:0 24px;display:grid;grid-template-rows:1fr 1fr"><div class=two2><h2>현장 현황</h2><p>A–D동 지도에서 구역을 골라 작업자 상태와 우선 알림을 확인</p></div><div class=two2 style="border-top:1px solid #e2dcdc"><h2>설계 회고</h2><p>작업자와 관리자의 다음 행동을 기준으로 화면을 구성</p></div></div></div>
  {side('assets/x_alerts.jpg','위험 알림','날짜별 알림을 보고 대응 시작과 완료를 기록')}{side('assets/x_sched.jpg','근무 시간표','날짜 · 구역별 작업과 휴식 시간 설정<br>(기본 50분 · 10분)')}{side('assets/x_rec.jpg','근무 기록','구역과 기간으로 조회하고 CSV로 저장')}</div></div>""",'','팀이 구현한 관리자 웹을 예시 데이터로 실행한 화면입니다.'))
  C=[('이메일','[[email]]','mailto:[[email]]')]+([('연락처',phone,'tel:+82'+phone.replace('-','')[1:])] if phone else [])+[('GitHub','[[github]]','https://[[github]]'),('3D 사이트','younggyun-portfolio.netlify.app ↗',S)]
  mt=lambda cl,a,d,u:f'<div class="c mt {cl}"><div><h2>{a}</h2><p>{d}</p></div>'+(f'<a class=bt href="{S}/portfolio/{u}">▶ 시연영상</a>' if u else '')+'</div>'
  P.append(page(15,3,f"""<div class=b><h1>연락처와 프로젝트 자료</h1><p class=l>끝까지 읽어 주셔서 감사합니다. 문서 자료는 메일로 요청해 주시면 보내 드립니다.</p>
  <div class="g g2" style="grid-template-rows:repeat(3,1fr)"><div class="c rows ct" style="grid-row:span 3">{''.join(f'<a href="{h}"><b>{a}</b><p>{v}</p></a>' for a,v,h in C)}</div>{mt('f','FIT-BTI 자료','기획 발표자료 · 데이터 분석<br>고객 여정지도 · 화면 시안','')}{mt('o','오운홈 자료','기획서 · 요구사항정의서 · 화면설계서<br>발표자료 · DB 요구사항 · 테이블명세서<br>빅데이터 분석정의서','ounhome-demo.mp4')}{mt('h','HALO 자료','작업자 · 관리자 앱 시안<br>40mm/44mm 워치 시안<br>관리자 웹 · 최종 발표자료','halo-demo.mp4')}</div></div>"""))
  return f'<!doctype html><html lang=ko><meta charset=utf-8><title>[[name]] 학습·프로젝트 포트폴리오</title><style>{CSS}{CSS2}</style>'+''.join(P)
CSS2="""
.b{bottom:62px;display:flex;flex-direction:column;--c:#4b4646}.b.o,.o{--c:#8a4a1c}.b.h,.h{--c:#17595a}.b.f,.f{--c:#4a6b1c;--s:#eaf2da}
.hy{padding:14px 24px 12px;display:flex;flex-direction:column}.hy h2{margin:0;font-size:21px}.hy>p{font-size:17.5px}.cap{font-size:15px;color:#6d6767}.hb{flex:1;display:grid;grid-template-columns:190px 1fr;gap:22px;align-items:center}.num b{font:700 54px/1 Out;color:var(--c);letter-spacing:-.02em}.num small{font-size:28px;margin-left:2px}.num p{font-size:16.5px;line-height:1.4;margin-top:8px}.hb .bars{height:112px}
.bars{flex:1;display:flex;flex-direction:column;justify-content:space-evenly}.bars>div{display:grid;grid-template-columns:92px 1fr;gap:12px;align-items:center;font-size:16px;line-height:1.2}.bars i{font-style:normal;display:flex;align-items:center;gap:8px;border-left:1px solid #b9b2b2}.bars u,.lg u{display:block;height:15px;background:#b4aeae;border-radius:0 4px 4px 0;flex:none}.bars b{font-weight:500}.bars .hi u,.two u,.lg u{background:#5b8423}.bars .hi b,.bars .hi span{font-weight:700}
.two i{flex-direction:column;align-items:stretch;gap:2px}.two em{font-style:normal;display:flex;align-items:center;gap:8px;font-size:14.5px;line-height:1}.two u{height:12px}.two .w u,.lg u.w{background:#8a6fc4}.lg{margin-left:14px}.lg u{display:inline-block;width:12px;height:12px;border-radius:3px;margin:0 3px 0 8px;vertical-align:-1px}
.pain .c{display:flex;flex-direction:column;justify-content:center;padding:12px 24px}.jm{padding:0;overflow:hidden;display:grid;grid-template-rows:auto repeat(3,1fr)}.jm p{display:flex;align-items:center}.jm>div{display:grid;grid-template-columns:96px repeat(5,1fr);border-top:1px solid #e2dcdc;align-items:stretch}.jm>.jh{border:0;background:var(--c)}.jh b{color:#fff!important;background:none!important;font-size:19px!important;padding:12px 16px!important}.jm b{color:var(--c);background:var(--s);font-size:18px;display:flex;align-items:center;justify-content:center}.jm p{font-size:18px;padding:11px 16px;border-left:1px solid #e2dcdc;line-height:1.45}
.tag{display:inline-block;background:var(--s);color:var(--c);font-size:16px;font-weight:700;border-radius:6px;padding:4px 11px;margin-bottom:9px}.mid h2{margin-bottom:3px!important}.pq{font-size:18px;color:#6d6767;margin-bottom:4px}.pq+h2{font-size:25px}
.jn{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:24px;margin-top:12px}.jn .c{position:relative;padding:22px 20px;height:190px}.jn .c h2{font-size:21px;margin:4px 0 8px;color:#3d3a3a;min-height:54px}.jn p{color:#6d6767;font-size:17.5px}.jn .c:not(:last-child):after{content:"";position:absolute;right:-17px;top:50%;width:9px;height:9px;border-top:3px solid var(--c);border-right:3px solid var(--c);transform:translateY(-50%) rotate(45deg)}.jn .end{background:var(--c);border-color:var(--c)}.jn .end h2,.jn .end p{color:#fff}
.it{border-top:3px solid var(--c);padding-top:18px}.it span{font:700 20px Out;color:var(--c)}.it h2{font-size:27px;margin:4px 0 2px}.it p{font-size:19px;color:#5e5858}
.app{flex:1;min-height:0;position:relative;overflow:hidden;background:linear-gradient(135deg,#dcebc4,#f3f7ea)}
.pn{position:absolute;width:226px;height:470px;background:#23291c;border-radius:32px;padding:7px;box-shadow:0 14px 30px #2d3f1440}.pn.a{left:66px;top:20px;transform:rotate(-5deg)}.pn.b2{right:62px;top:30px;transform:rotate(5deg)}.sc{height:100%;border-radius:26px;background:#fbfcf8;padding:9px 14px;overflow:hidden;color:#2f3329}
.pn *{line-height:1.35}.sb{display:flex;justify-content:space-between;align-items:center;font-size:10px}.sb i{width:18px;height:9px;border-radius:3px;background:#2f3329}.lg2{font:700 15px Out;color:#4a6b1c;margin-top:7px}.pn h3{font-size:16px;letter-spacing:-.02em;margin:3px 0 8px}
.ty{position:relative;background:#4a6b1c;color:#fff;border-radius:12px;padding:9px 12px}.ty small,.ty span{display:block;font-size:10.5px}.ty b{font:700 23px/1.2 Out}.ty .ic{position:absolute;right:10px;top:16px;width:40px;height:40px;stroke:#fff;background:none}
.bx{border:1px solid #dfe5d5;border-radius:12px;padding:7px 11px;margin-top:8px;background:#fff}.bx small{font-size:10.5px;color:#6d6767}.bx>b{float:right;font-size:12.5px;color:#4a6b1c}.wk{display:flex;justify-content:space-between;margin-top:6px}.wk span{width:21px;height:21px;border-radius:50%;background:#eceee7;font-size:9.5px;line-height:21px!important;text-align:center;color:#77736f}.wk .on{background:#5b8423;color:#fff}
.pn h4{font-size:12px;margin:9px 0 4px}.ic{width:24px;height:24px;fill:none;stroke:#4a6b1c;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;background:#eaf2da;border-radius:7px;padding:3px;flex:none}.rw{display:flex;align-items:center;gap:8px;font-size:12px;padding:3px 0}.pn em{font-style:normal;margin-left:auto;font-size:11px;font-weight:700;color:#4a6b1c}
.pn h5{font-size:13.5px;text-align:center;margin:9px 0 5px}.rt{font-size:11.5px;text-align:center}.rt b{color:#4a6b1c}.rd{display:block;width:192px;margin:6px auto 8px}.rd text{font:600 9px Pre;fill:#5e5858}.tb2{display:flex;background:#eceee7;border-radius:99px;font-size:11px;font-weight:600;text-align:center}.tb2 span{flex:1;padding:5px}.tb2 .on{background:#4a6b1c;color:#fff;border-radius:99px}
.mc{display:flex;align-items:center;gap:9px;border:1px solid #dfe5d5;border-radius:11px;background:#fff;padding:6px 9px;margin-top:7px}.mc b,.mc small{display:block;font-size:12px}.mc small{font-size:10px;color:#6d6767}.go{background:#4a6b1c;color:#fff;border-radius:99px;font-size:12px;font-weight:700;text-align:center;padding:8px;margin-top:9px}
.edc{display:flex;flex-direction:column;gap:14px}.ed{flex:1;min-height:0;padding:0;overflow:hidden;display:flex;flex-direction:column}.eh{display:flex;align-items:center;gap:12px;background:var(--s);padding:14px 20px}.eh span{width:30px;height:30px;border-radius:50%;background:var(--c);color:#fff;font:700 16px/30px Pre;text-align:center;flex:none}.eh h2{margin:0!important;font-size:21px}.eh p{margin-left:auto;font-size:16px;color:#6d6767}
.er{flex:1;display:flex;flex-direction:column;padding:4px 22px}.er div{flex:1;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #ece7e7}.er div:last-child{border:0}.er b{font-size:18.5px;font-weight:600;color:#3d3a3a}.er span{font-size:16.5px;color:#6d6767}
.ep{display:flex;align-items:center;gap:12px;background:var(--c);color:#fff;border-radius:10px;padding:15px 20px}.ep span{font-size:16px}.ep b{font-size:21px;font-weight:800}.ep i{font-style:normal;font-size:16px;margin-left:auto}
.two2{display:flex;flex-direction:column;justify-content:center}
.ul li{font-size:18.5px;color:#4b4646;padding-left:18px;position:relative}.ul li:before{content:"";position:absolute;left:2px;top:12px;width:6px;height:6px;border-radius:50%;background:var(--c)}
.ph{padding:0 0 16px;overflow:hidden;display:flex;flex-direction:column}.ph>div{flex:1;min-height:0;background:var(--s);padding:16px 0;margin-bottom:12px;display:flex;justify-content:center}.ph img{height:100%;border-radius:14px;box-shadow:0 3px 12px #0002}.ph h2,.ph p{padding:0 20px;margin:0!important}
.mt{display:grid;grid-template-columns:1fr auto;align-items:center;gap:16px}.mt .bt{font-size:17px;padding:9px 20px}.bar h2{color:var(--c)}.k{margin-bottom:16px}h1{flex:none}.l{font-size:20px}
.g{flex:1;min-height:0;display:grid;gap:24px;margin-top:24px}.g>*{min-width:0;min-height:0}.g2{grid-template-columns:repeat(2,minmax(0,1fr))}.g3{grid-template-columns:repeat(3,minmax(0,1fr))}.g4{grid-template-columns:repeat(4,minmax(0,1fr))}
p{font-size:18.5px;color:#4b4646}p.l{font-size:20px;color:#5e5858}h2{line-height:1.35}.sh{color:var(--c);padding-bottom:0;align-self:end}
.g4{row-gap:16px}
.tight .c{padding:13px 24px}.tight h2{margin-bottom:2px}
.no{display:block;width:40px;height:40px;border-radius:50%;background:var(--c);color:#fff;font:700 19px/40px Pre;text-align:center;margin-bottom:12px}
.mid{display:flex;flex-direction:column;justify-content:center;align-items:flex-start}.mid .bt{margin-top:14px;font-size:17px;padding:9px 20px}
.shot,.pic,.side{padding:0;overflow:hidden}.shot img{width:100%;object-fit:cover;border-bottom:1px solid #d3cdcd}.shot>div{padding:13px 22px 15px}.shot h2{margin-bottom:2px}
.pic{display:flex;flex-direction:column}.pic img[style*="flex:none"]+.bar{flex:1}.pic img{width:100%;flex:1;min-height:0;object-fit:cover}.bar{flex:0 0 auto;display:flex;align-items:center;gap:20px;padding:16px 24px;border-top:1px solid #d3cdcd}.bar span{font-size:16px;line-height:1.4;color:#6d6767}
.side{display:grid;grid-template-columns:256px 1fr;grid-template-rows:minmax(0,1fr)}.side img{width:100%;height:100%;object-fit:cover;object-position:left top;border-right:1px solid #d3cdcd}.side>div{align-self:center;padding:0 22px}
.rows{padding:4px 26px;display:flex;flex-direction:column}.rows>*{flex:1 1 auto;display:grid;grid-template-columns:142px 1fr;gap:16px;align-items:center;border-bottom:1px solid #e2dcdc}.rows>*:last-child{border:0}.rows b{font-size:18.5px;color:var(--c)}.rows small{font-size:15.5px;color:#6d6767}.ct p{font-size:22px}.ct b{font-size:20px}
.hero{flex:1;display:flex;flex-direction:column;justify-content:center}.big{font:700 150px/1 Out;letter-spacing:-.02em;font-variant-ligatures:none}.hero p{font-size:32px;font-weight:600;color:#5e5858;margin-top:24px}
.cv{display:flex;flex-direction:column;justify-content:center;padding:0 36px;border-top:6px solid var(--c)}.cv span{display:flex;justify-content:space-between;font-size:18px;font-weight:700;color:var(--c)}.cv i{font-style:normal;font-weight:500;color:#6d6767}.cv h1{font-size:38px;margin:6px 0 4px}.cv p{font-size:20px}
.site{margin-top:44px;font-size:18.5px;color:#5e5858}.site b{color:#17595a}
"""
HERE=Path(__file__).resolve().parent; DATA=HERE.parent/'content'/'portfolio.json'
def fill(html,data):
  def val(m):
    keys=m.group(1).split('.'); d=data
    if keys[-1]=='periodShort':
      a,b=val2(data,keys[:-1]+['period']).split('–'); f=lambda t:'.'.join(str(int(x)) for x in t.split('.')[-2:])
      return f(a)+'–'+f(b)
    return str(val2(data,keys))
  return re.sub(r'\[\[([\w.]+)\]\]',val,html)
def val2(d,keys):
  for k in keys: d=d[k]
  return d
async def main():
  phone=os.environ.get('PORTFOLIO_PHONE'); data=json.loads(DATA.read_text('utf-8'))
  jobs=[(None,HERE.parent/'static/portfolio/younggyun-portfolio.pdf')]
  if phone: jobs.append((phone,HERE/'out'/'submit.pdf')); (HERE/'out').mkdir(exist_ok=True)
  async with async_playwright() as p:
    b=await p.chromium.launch(channel='chromium'); g=await b.new_page(viewport={'width':1440,'height':810}); tmp=HERE/'_page.html'
    for ph,out in jobs:
      html=doc(ph); data['pdfPages']=html.count('<section ')
      tmp.write_text(fill(html,data),'utf-8'); await g.goto(tmp.as_uri()); await g.evaluate('document.fonts.ready.then(()=>1)')
      bad=await g.evaluate("[...document.querySelectorAll('.c')].filter(e=>e.scrollHeight>e.clientHeight+3||e.scrollWidth>e.clientWidth+3).map(e=>e.closest('.p').id+': '+e.innerText.slice(0,20))")
      if bad: print('칸보다 긴 글:',bad)
      await g.pdf(path=str(out),width='1440px',height='810px',print_background=True,prefer_css_page_size=True,tagged=True,outline=True); print(out,data['pdfPages'],'쪽')
    tmp.unlink()
  DATA.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n','utf-8') if json.loads(DATA.read_text('utf-8'))['pdfPages']!=data['pdfPages'] else None
asyncio.run(main())
