# Young Gyun's Park

최영균의 3D 포트폴리오입니다. → **https://younggyun-portfolio.netlify.app**

 호수공원을 달리며 편의점(프로젝트), 카페(기술·자격), 자전거 대여소(연락처)를 둘러볼 수 있습니다.

- Projects: 오운홈 (OWN HOME), HALO, Young Gyun's Park
- Contact: [github.com/poohaha0331](https://github.com/poohaha0331) · poohaha0331@gmail.com

## Run

```bash
npm install
npm run dev     # local development
npm run build   # production build in dist/
```

## 내용 고치기

이름, 이메일, 프로젝트 기간, 팀, 역할은 `content/portfolio.json` 한 곳에만 있습니다. 사이트와 PDF가 모두 이 파일을 읽습니다.

1. `content/portfolio.json`을 고칩니다.
2. `python3 pdf/build.py`로 PDF를 다시 만듭니다. (Python, Playwright 필요)
3. 새 브랜치에 올려 Pull request를 만들면 Netlify 미리보기로 확인할 수 있고, `main`에 합치면 실제 사이트가 바뀝니다.

전화번호는 저장소에 넣지 않습니다. 제출용 PDF는 `PORTFOLIO_PHONE` 환경 변수를 주면 `pdf/out/submit.pdf`로 만들어집니다.

## Credits

This project is based on [folio-2025](https://github.com/brunosimon/folio-2025) by **Bruno Simon**, shared under the MIT license (see `license.md`, which must be kept).
The map, buildings, props, texts and pictures were changed for this portfolio. Music by Kounine (CC0).
