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
| src/courses.js | 코스 3종 설정(이름, 바퀴 수, 허들 세트, 간식 세트, 지름길, AI 배율) |
| src/shortcuts.js | 코스별 지름길(벽 열림, 흙길, 통나무·물웅덩이, AI가 지름길 타는 판단) |
| src/records.js | 코스×난이도별 최고 기록(localStorage), 친구 기록 코드 만들기·읽기 |

## 코스 구조 메모
- 코스 3개는 **같은 맵(같은 트랙 곡선)** 위에서 바퀴 수·허들·간식·지름길을 바꾼 변형이다. 완전히 새 지형이 아니다.
- 지름길은 커브 안쪽 잔디밭을 가로지르는 흙길. 해당 코스에서만 벽이 열리고, 랩 판정은 원래 트랙 기준이라 지름길로 랩을 건너뛸 수 없다.
- 온라인 방에서는 방장이 고른 코스(presence의 `c`, race 공지의 `c`)를 모두가 따른다.

## 기록 메모
- 기록은 이 브라우저 localStorage(`nargp-rec-v1`, 친구 기록 `nargp-friends-v1`)에만 저장. 서버 없음, 기기 간 동기화 없음.
- 공유 코드 `NAR1.<base64>.<체크섬>`: 체크섬은 복사 실수만 잡는다. 사람이 고쳐 만든 기록은 막을 수 없다.
- 온라인 레이스 기록은 저장하지 않는다(혼자/AI 레이스만).

## 로딩 실패 처리
- WebGL을 만들 수 없으면 `src/render.js`가 'webgl' 에러를 던지고 `src/main.js`의 `failLoad`가 안내 화면 + 다시 시도 버튼을 띄운다.
- WebGL이 없는 브라우저(일부 AI·원격 브라우저 포함)에서는 코드로 해결할 수 없다. GPU나 소프트웨어 렌더링(SwiftShader)이 켜진 브라우저가 필요하다.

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
