# 나르 그랑프리 코드 검토 요청 (코스·지름길·기록·로딩 오류)

너는 3D 웹게임 코드 리뷰어야. 아래 변경을 읽고 **버그, 놓친 경우, 과장된 설명**을 찾아 줘.
게임을 직접 실행할 수 없으면 코드만 보고 검토해도 돼. 실행 못 한 부분은 "코드만 보고 판단"이라고 표시해 줘.

## 링크
- 게임: https://dong9610-10.github.io/nar-grandprix/
- 저장소: https://github.com/dong9610-10/nar-grandprix
- 이번 변경 전체(diff): https://github.com/dong9610-10/nar-grandprix/commit/7dad5c3
- 코드 구조 안내: https://github.com/dong9610-10/nar-grandprix/blob/main/docs/GPT_GUIDE.md

## 꼭 볼 파일 (raw 링크)
| 파일 | 내용 |
|---|---|
| [src/courses.js](https://raw.githubusercontent.com/dong9610-10/nar-grandprix/main/src/courses.js) | 코스 3종 설정 |
| [src/shortcuts.js](https://raw.githubusercontent.com/dong9610-10/nar-grandprix/main/src/shortcuts.js) | 지름길: 벽 열기, 흙길, 통나무·웅덩이, AI 판단 |
| [src/records.js](https://raw.githubusercontent.com/dong9610-10/nar-grandprix/main/src/records.js) | 최고 기록 저장, 친구 코드 만들기·읽기 |
| [src/render.js](https://raw.githubusercontent.com/dong9610-10/nar-grandprix/main/src/render.js) | WebGL 생성 재시도 |
| [src/main.js](https://raw.githubusercontent.com/dong9610-10/nar-grandprix/main/src/main.js) | 메뉴·결과 화면·로딩 실패 처리(failLoad) |
| [src/game.js](https://raw.githubusercontent.com/dong9610-10/nar-grandprix/main/src/game.js) | 레이스 규칙(지름길 충돌, 통나무·웅덩이, 퍼펙트 점프) |
| [src/mp.js](https://raw.githubusercontent.com/dong9610-10/nar-grandprix/main/src/mp.js) | 온라인 방 코스 동기화 |
| [src/template.html](https://raw.githubusercontent.com/dong9610-10/nar-grandprix/main/src/template.html) | 로딩 오류 화면, 기록 창 HTML |

`index.html`은 빌드 결과물(약 920KB)이라 읽지 않아도 돼.

## 이번에 바꾼 것 (요약)
1. **코스 3종**: 산책길(2바퀴·허들 없음) / 그랑프리(원래) / 운동회(허들 3배·퍼펙트 점프). 같은 맵·같은 트랙 곡선 위의 규칙 변형.
2. **지름길**: 코스마다 1개. 커브 안쪽 잔디를 가로지르는 흙길. 그 코스일 때만 벽 일부가 열림. 통나무는 점프로 넘어야 하고, 웅덩이는 빠지면 느려짐.
   랩 판정은 원래 트랙 중심선 기준이라 지름길로 바퀴를 건너뛰면 안 되게 설계.
3. **기록**: 코스×난이도별 최고 기록을 localStorage에 저장. 20초~1시간 밖의 기록은 저장 안 함. 저장이 막히면 메모리에만 보관.
4. **친구 비교**: `NAR1.<base64 JSON>.<체크섬>` 코드·링크(`?vs=`). 같은 코스·난이도끼리만 비교. 체크섬은 복사 실수만 잡고 위조는 못 막음.
5. **로딩 실패**: WebGL 생성을 3가지 설정으로 재시도 → 전부 실패하면 안내 화면 + 다시 시도 버튼. 오래 걸리는 경우(25초 진행 없음)와 실패를 구분.
6. **온라인**: 방장의 코스를 presence와 출발 공지에 실어 보내고, 참가자는 코스 변경 불가.

## 이미 해 본 테스트 (헤드리스 크롬, SwiftShader)
- 3개 코스 완주(원래 길만 / 지름길 사용), 오류 없음, 바퀴 수 2·3·3, 허들 0·3·9개
- WebGL 끈 브라우저에서 안내 화면·다시 시도 버튼 확인
- 기록: 더 빠를 때만 갱신, 코스별 분리, 새로고침 유지, 링크·코드 가져오기, 망가진 코드·저장 데이터
- 온라인 2창: 방장 코스 변경 → 참가자 따라옴, 같은 코스로 출발
- 아이템 14종, 성능 비교

**테스트 못 한 것**: 실제 휴대폰, 사파리·파이어폭스, 저장 차단 브라우저, 휴대폰 공유 버튼.

## 특히 봐 줬으면 하는 점
1. 지름길로 **랩을 건너뛰거나 역주행·벽 통과**로 이득 보는 방법이 있는지 (`shortcuts.js`의 `constrain`, `game.js`의 랩 판정)
2. AI가 지름길 입구를 놓치거나 흙길 안에서 **멈출 수 있는 경우** (`aiTarget`)
3. `records.js`의 `decode`가 **어떤 입력에도 에러를 던지지 않는지**, 이상한 이름·시간이 화면에 그대로 찍혀 XSS가 될 여지는 없는지 (`main.js`의 `esc` 사용처)
4. 로딩 실패 처리에서 **여전히 "준비 중"에 멈출 수 있는 경로**가 남았는지
5. 온라인 방에서 방장이 바뀌거나 늦게 들어온 사람이 **다른 코스로 달릴 수 있는 경우**
6. UI 문구 중 **실제보다 과장된 설명**(예: 전 세계 랭킹처럼 읽히는 표현)

## 답변 형식
- 문제마다: 파일·함수 이름 / 무슨 일이 생기는지(재현 상황) / 심각도(높음·보통·낮음) / 고치는 방법
- 확실한 버그와 "가능성 있음"을 구분
- 마지막에 "고칠 것 우선순위 5개"
- 코드 전체를 다시 쓰지 말고, 바꿀 부분만 짧게
