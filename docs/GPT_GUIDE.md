# 나르 그랑프리 코드 안내 (다른 AI와 같이 수정할 때 읽는 문서)

- 플레이: https://dong9610-10.github.io/nar-grandprix/
- 저장소: https://github.com/dong9610-10/nar-grandprix
- 원본 파일 주소 형식: https://raw.githubusercontent.com/dong9610-10/nar-grandprix/main/src/<파일명>

## 구조
three.js(r160) 3D 웹게임. `src/`의 모듈을 esbuild로 묶어 `index.html` 한 파일로 만든다.
**`index.html`은 빌드 결과물이라 직접 고치지 말고 `src/`를 고친다.**

| 파일 | 내용 |
|---|---|
| src/dogs.js | 강아지 9마리 설정(이름, 능력치, 크기 glbH, 눈 위치 eye, 귀 크기 earS, 밝기 texMul) |
| src/glbdog.js | 3D 강아지 모델 로딩·뼈대 자동 리깅, 눈·꼬리 붙이기(dressDog) |
| src/game.js | 레이스 규칙, 아이템 14종(ITEMS), AI, 충돌, 점프·허들 판정 |
| src/agility.js | 허들, 점프대 공중 뼈다귀, A-프레임, 길 위 뼈다귀 |
| src/fun.js | 땅파기·바비큐·침대·비눗방울 등 맵 요소 |
| src/world.js | 맵 지형·건물·나무·점프대 |
| src/track.js | 코스 곡선(인덱스 0~2399, 1칸≈0.925m) |
| src/audio.js | 효과음·강아지 소리·BGM(전부 Web Audio로 합성) |
| src/main.js | 메뉴·UI·화면 연결 |
| src/mp.js, net.js | 링크 공유 멀티플레이(PeerJS) |
| src/template.html | HTML/CSS 뼈대 |

## 강아지 눈 고치는 법 (src/dogs.js)
`eye: { x, y, r, depth, yaw, iris }` — 머리 반지름 기준 비율
- x: 좌우 간격(클수록 바깥) / y: 높이(+위, −아래)
- r: 눈 크기(기본 0.1) / depth: 얼굴 속으로 들어간 정도(기본 0.5, 클수록 덜 튀어나옴)
- yaw: 바깥쪽으로 돌아간 각도 / iris: 홍채 색
- `eye`를 지우면 텍스처에 그려진 원래 눈만 보인다.

## 빌드
```
npm install
node build.mjs src/main.js index.html src/template.html
```
그 다음 `npx serve .` 같은 로컬 서버로 index.html을 연다.
