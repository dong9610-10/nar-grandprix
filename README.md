# 나르 그랑프리

퍼그 나르와 친구들이 어질리티 코스를 달리는 3D 웹 레이싱 게임이에요.

**플레이:** https://dong9610-10.github.io/nar-grandprix/

- 같은 주소로 들어온 사람끼리 같은 방에 모여요. 방장이 **다같이 출발!** 을 누르면 함께 달려요.
- 친구끼리만 달리려면 메뉴에서 **새 방**을 눌러 생긴 링크(`#방코드`)를 공유하세요.
- 조작: ←→ 조향 · ↑ 가속 · ↓ 브레이크 · Space 점프(누른 채 꺾으면 파워 슬라이드) · X 아이템 · Esc 일시정지

## 게임 요소

- **뼈다귀**: 코스 곳곳의 빛나는 뼈다귀를 먹으면 게이지가 차고, 10개를 모으면 자동으로 **우다다 질주**(무적 + 고속). 아이템에 맞으면 뼈다귀를 떨어뜨려요.
- **허들**: 노란 표지판과 바닥 화살표가 보이면 점프! 넘으면 짧은 대시, 걸리면 넘어져요.
- **아이템**: 뼈다귀 부스트 · 테니스공(앞 강아지 추적) · 진흙 웅덩이 · 육포 3개 · 삑삑이 · 우다다! · **다람쥐**(1등을 쫓아감) · **초인종 딩동**(앞에 있는 강아지 전부 멈춤). 뒤처질수록 역전 아이템이 잘 나와요.
- **슬립스트림**: 앞 강아지 바로 뒤에 붙어 달리면 바람을 타고 가속. 1등 머리 위엔 왕관이 떠요.
- **코스**: 스프링클러·소화전 물줄기(지나가면 시원해서 가속), 낙엽 더미, 오리 가족 횡단(부딪히면 한눈팔기), 굴러다니는 대왕 털실공·테니스공, 언덕 점프대와 타이어 링, 오르내리는 둔덕길.

## 빌드

```bash
npm install
npm run build
```

`src/`의 코드가 하나의 `index.html`로 묶여요. 강아지 모델은 `assets/`에 있어요.

## 3D 모델 출처

나르는 실제 사진으로 만든 모델이에요. 다른 강아지들은 아래 Sketchfab 공개 모델(CC BY 4.0, [Objaverse](https://huggingface.co/datasets/allenai/objaverse) 경유)을 `tools/`의 변환 스크립트로 하나의 메시·텍스처로 합치고, 털색을 다시 칠하고(초코·까미·구름·점박이·다운), 체형을 바꿔(콩이·다운: 시바 → 웰시코기, 짧은 다리·큰 귀·꼬리 제거) 사용했어요.

| 강아지 | 원본 모델 | 만든 사람 | 라이선스 |
|---|---|---|---|
| 보리·콩이·다운 | [Animated Dog, Shiba Inu](https://sketchfab.com/3d-models/animated-dog-shiba-inu-9abfce885a834399b2c3ccaed51cd474) | quander | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| 초코 | [Dog Dachshund -Tacskó](https://sketchfab.com/3d-models/dog-dachshund-tacsko-046f4d21810e4bf68feabe393a6b83cf) | PAndras | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| 까미 | [Retriever](https://sketchfab.com/3d-models/retriever-6ff3ec85501e444db8d0161c0dcfaedb) | FainoDS | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| 해피 | [fleegle the Beagle](https://sketchfab.com/3d-models/fleegle-the-beagle-fa387247575344d8af81c6932ae80887) | nyan cat | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| 점박이 | [Terrier](https://sketchfab.com/3d-models/terrier-54e67354447b41caa943c7ebd66b9732) | InaweofGod | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| 구름 | [Jack Russell](https://sketchfab.com/3d-models/jack-russell-45f1bbf15b67488fba6bea6822d8a7c3) | FainoDS | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
