# 오디오·폰트·생성 자산 라이선스 정리

> 이 문서는 **배틀 가로세로**(`note99999/battle-crossword`)에 들어 있는 모든 오디오와 화면 자산의 출처·라이선스를 정리한 것이다.
> 앱스토어(Google Play·App Store)·앱인토스 심사에서 "음원·폰트 권리 확인"을 요구할 때 이 문서 하나로 답할 수 있게 쓰였다.
> 최종 확인일: **2026-12-08 (KST)**

## 한 줄 요약

| 구분 | 결론 |
| --- | --- |
| 배경음악 3곡 | **CC0 1.0 (퍼블릭 도메인)** 원음을 OpenGameArt.org 에서 받아 구간 편집·루프 처리만 했다. 출처 표기는 의무가 아니지만 원저작자를 아래에 적어 두었다. |
| 승패 보이스 3종 | **Piper TTS**(빌드 도구) + **en_US-ljspeech-medium** 보이스(**LJ Speech 데이터셋 = 퍼블릭 도메인**). 출력 음성에 별도 이용 제한 없음. |
| 효과음(Web Audio) | 게임 코드(`js/sound.js`)가 브라우저 오디오로 직접 합성한다. **자체 저작물**. |
| 폰트 | Tossface(토스페이스 라이선스, CDN 참조), Pretendard·시스템 폰트(이름만 지정, 파일 미포함) |
| 아이콘·썸네일 이미지 | 저장소 안 파이썬 스크립트(Pillow)로 그린 **자체 저작물** |

---

## 1. 배경음악 3곡 (`assets/bgm-*.mp3`)

세 곡 모두 OpenGameArt.org 페이지에 **CC0 1.0 (Public Domain Dedication)** 으로 표기된 작품이고, 페이지의 CC0 배지가 `https://creativecommons.org/publicdomain/zero/1.0/` 로 연결되는 것을 2026-12-08 에 직접 확인했다. CC0 1.0 은 저작권자가 권리를 포기한 상태라 **상업적 이용·수정·재배포에 아무 제한이 없고, 출처 표기도 의무가 아니다**. 아래 원저작자 표기는 예의상 남긴 것이다.

| 앱 파일 | 길이·용량 | 원곡 | 원저작자 | 라이선스 | 원본 파일 | 출처(검증) 페이지 |
| --- | --- | --- | --- | --- | --- | --- |
| `assets/bgm-lobby.mp3` | 47.0초 · 642 KB | Town Theme RPG | cynicmusic (Pixelsphere) | **CC0 1.0** | `TownTheme.mp3` (97.5초, 1.3 MB) | https://opengameart.org/content/town-theme-rpg |
| `assets/bgm-play.mp3` | 55.4초 · 758 KB | Tower Defense Theme | DST (nosoapradio.us) | **CC0 1.0** | `DST-TowerDefenseTheme_1.mp3` (199.4초, 8 MB) | https://opengameart.org/content/tower-defense-theme |
| `assets/bgm-fever.mp3` | 47.4초 · 649 KB | Epic Boss Battle (Boss Battle Music) | Juhani Junkala / OGA 계정 SubspaceAudio | **CC0 1.0** | `Juhani Junkala - Epic Boss Battle [Seamlessly Looping].wav` (123.4초, 21.8 MB) | https://opengameart.org/content/boss-battle-music |

원본 내려받기 주소(위 페이지의 File(s) 링크 그대로):

- `https://opengameart.org/sites/default/files/TownTheme.mp3`
- `https://opengameart.org/sites/default/files/DST-TowerDefenseTheme_1.mp3`
- `https://opengameart.org/sites/default/files/Juhani%20Junkala%20-%20Epic%20Boss%20Battle%20%5BSeamlessly%20Looping%5D.wav`

### 가공 내용 (원곡을 새로 작곡한 것이 아니라 편집만 했다)

`tools/make_bgm.py` 가 하는 일은 다음 셋뿐이다.

1. **구간 선택** — 마디 배수로 잘라 루프가 음악적으로 맞도록 했다.
   - lobby: 92 BPM · 18마디 = 46.96초
   - play: 130 BPM · 30마디 = 55.38초
   - fever: 172 BPM · 34마디 = 47.44초
2. **루프 이음매** — 끝 다음 1.2초를 앞머리에 이퀄파워 크로스페이드로 겹쳐, 반복 재생할 때 끊김이 없게 만들었다(이음매 샘플 차이 0.005~0.09).
3. **음량 정리** — 통합 라우드니스 **-16.4 LUFS**, 트루피크 상한 -1.5 dBTP. 게인은 선형으로만 주고, 상한을 넘는 순간은 알리미터로 짧게 눌렀다.

출력은 44.1 kHz 스테레오 MP3 112 kbps 3곡 합계 약 2.0 MB 다. 게임에서는 장면(로비 → 플레이 → 피버)에 따라 볼륨 0.22로 재생되고, 효과음이 묻히지 않게 페이드로 전환한다.

재생성:

```bash
python3 tools/make_bgm.py \
  --lobby TownTheme.mp3 \
  --play  DST-TowerDefenseTheme_1.mp3 \
  --fever "Juhani Junkala - Epic Boss Battle [Seamlessly Looping].wav"
```

---

## 2. 승패 보이스 3종 (`assets/sfx-win.mp3` · `sfx-lose.mp3` · `sfx-draw.mp3`)

구성 = **영어 아나운서 보이스** + 게임 코드로 합성한 **numpy 팡파레**를 ffmpeg로 믹싱한 1.2~1.4초 파일.

| 앱 파일 | 보이스 문장 | 길이 | 보이스 엔진 | 보이스 모델 | 라이선스 |
| --- | --- | --- | --- | --- | --- |
| `assets/sfx-win.mp3` | "You win!" | 1.37초 | Piper TTS | `en_US-ljspeech-medium` | 모델: LJ Speech Dataset(**퍼블릭 도메인**) 학습 · 저장소 `rhasspy/piper-voices`: **MIT** |
| `assets/sfx-lose.mp3` | "You lose." | 1.42초 | Piper TTS | `en_US-ljspeech-medium` | 위와 같음 |
| `assets/sfx-draw.mp3` | "Draw!" | 1.21초 | Piper TTS | `en_US-ljspeech-medium` | 위와 같음 |

- 보이스 모델 출처: https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/medium
  - 모델 카드: "Dataset URL: https://keithito.com/LJ-Speech-Dataset/ · **License: public domain** · US English female voice"
  - 모델 파일: `en_US-ljspeech-medium.onnx` (63.5 MB) + `en_US-ljspeech-medium.onnx.json`. 저장소에는 넣지 않는다(빌드할 때만 내려받는다).
- 팡파레(`numpy` 사인·삼각파 합성 + 엔벨로프)는 **이 저장소의 자체 저작물**이다.
- 생성 스크립트: `tools/make_sfx.py` (보이스 문장·속도·믹싱 위치가 코드에 그대로 있다).

### 빌드 도구 라이선스에 대한 정확한 설명

- `piper-tts` 1.9.0 (GitHub `OHF-Voice/piper1-gpl`) 은 **GPL-3.0-or-later** 다. 다만 이 프로그램은 **음성 파일을 만들 때만 실행하는 빌드 도구**이고, 저장소나 앱 번들에 바이너리·소스가 포함되지 않으며, 산출된 MP3 는 프로그램 코드를 담고 있지 않아 GPL 이 전염되지 않는다. (TTS 출력물은 일반적으로 해당 엔진의 2차적 저작물이 아니다.)
- 보이스 **모델**은 MIT 저장소에서 배포되고, 학습 데이터인 LJ Speech 는 퍼블릭 도메인이다. 즉 **앱에 들어가는 소리 자체에는 이용 제한이 없다.**
- 참고: 예전 버전(1.2.0, `rhasspy/piper`)은 MIT 였으나, 현재 PyPI 배포판은 위 GPL 판본이다. 어느 쪽을 쓰든 산출 음성의 권리 상태는 같다.

재생성:

```bash
pip install piper-tts
curl -L -o models/piper/en_US-ljspeech-medium.onnx \
  "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ljspeech/medium/en_US-ljspeech-medium.onnx?download=true"
curl -L -o models/piper/en_US-ljspeech-medium.onnx.json \
  "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ljspeech/medium/en_US-ljspeech-medium.onnx.json?download=true"
python3 tools/make_sfx.py
```

### 이전 음원에서 바꾼 이유 (교체 이력)

| 자산 | 이전 | 왜 바꿨나 |
| --- | --- | --- |
| `sfx-win/lose/draw.mp3` | **edge-tts**(Microsoft Edge 온라인 음성 서비스)로 생성 | 서비스 이용약관·음성 사용 조건에 의존해 "상업 이용 100% 보장"이라고 단정할 수 없었다. 모델·데이터 라이선스가 명확한 Piper + LJ Speech 로 교체하고, `tools/make_sfx.py` 에서 `edge-tts` 의존을 완전히 제거했다. |
| `bgm-lobby/play/fever.mp3` | AI 음악 생성 도구 산출물 | 산출물의 상업 이용 조건이 도구 약관에 달려 있고, 학습 데이터 출처를 확인할 수 없었다. **CC0 1.0 로 명시된 실제 게임 음악**으로 교체했다. |

---

## 3. Web Audio 효과음 (`js/sound.js`)

| 자산 | 내용 | 라이선스 |
| --- | --- | --- |
| 버튼·정답·오답·카운트다운·계급 상승 등 모든 UI 효과음, 정답 벨 차임 | `js/sound.js` 가 `OscillatorNode`·`GainNode` 로 실시간 합성 (외부 음원 파일 없음) | **자체 저작물** (저장소 라이선스 따름) |
| 승패 보이스가 재생되지 않을 때의 대체 팡파레 | 같은 파일의 `seq()` 합성음 | **자체 저작물** |

즉 효과음은 파일이 아니라 코드이므로, 별도 음원 라이선스가 존재하지 않는다.

---

## 4. 폰트

| 폰트 | 쓰는 곳 | 라이선스 | 배포 방식 |
| --- | --- | --- | --- |
| **Tossface** (토스페이스) | 이모지 아이콘 (`css/tossface.css`, `font-family: Tossface`) | **토스페이스 라이선스** (OFL 계열이 아닌 토스 자체 라이선스) — https://toss.im/tossface/copyright · 전문: https://github.com/toss/tossface/blob/main/LICENSE | jsDelivr CDN 에서 웹폰트로 불러온다. 폰트 파일을 저장소·앱 번들에 넣지 않는다(재배포 아님). 라이선스는 폰트 자체 판매·불법 사용·무단 수정본 배포를 금지하며, 이 게임은 화면 표시 용도로만 쓴다. |
| **Pretendard** / Pretendard Variable | 한글 본문 (`font-family` 목록에 이름만 지정) | SIL Open Font License 1.1 | 파일을 포함하지 않는다. 기기에 설치돼 있으면 쓰이고, 없으면 다음 폰트로 넘어간다. |
| 시스템 폰트 (Apple SD Gothic Neo, Malgun Gothic, system-ui 등) | 한글 본문 대체 | OS 라이선스 | 파일 미포함 |

> `css/tossface.css` 는 공식 CDN 배포본의 `unicode-range` 오류 두 곳을 고쳐 쓰는 파일이다(숫자·기본 기호를 본문 폰트로 넘김). 폰트 파일 자체는 수정하지 않는다.

---

## 5. 이미지·아이콘 등 코드 생성 자산

| 자산 | 만드는 방법 | 라이선스 |
| --- | --- | --- |
| `assets/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`, `splash.png`, `favicon.ico`, `resources/*` | `tools/gen_app_icons.py` (Python Pillow 로 직접 그린다) | **자체 저작물** |
| `assets/og-card-v2.png`, `og-thumb.png` (카톡·SNS 미리보기) | `tools/gen_og_card.py` (Pillow). 글자 렌더링에만 빌드 PC의 `Noto Sans CJK KR`(SIL OFL 1.1)을 쓴다 | 그림: **자체 저작물** / 폰트: SIL OFL 1.1 (이미지에 렌더된 글자, 폰트 파일 미배포) |
| 게임 아바타 8종·격자·UI | `js/app.js` 안의 인라인 SVG | **자체 저작물** |

---

## 6. 그 밖의 외부 의존 (참고)

| 항목 | 쓰임 | 라이선스/약관 |
| --- | --- | --- |
| 카카오 JavaScript SDK | 카톡 공유 버튼 | 카카오 개발자 약관 (SDK 는 CDN 에서 로드) |
| Google Analytics 4 (`gtag.js`) | 접속 통계 (측정 ID 입력 시에만) | Google 서비스 약관 |
| 공개 MQTT 브로커 (`broker.emqx.io`, `broker.hivemq.com`) | 온라인 대전 방 코드 중계 (음원 아님) | 각 브로커 공개 정책 |
| Capacitor 9 · `@capacitor/*` | 안드로이드/iOS 패키징 | MIT |
| `@apps-in-toss/web-framework` | 앱인토스 번들 | 토스 측 배포 조건 |

---

## 7. 스토어 심사용 영문 요약

> **Audio & font licensing summary**
>
> - Background music (3 tracks, `assets/bgm-*.mp3`): sourced from OpenGameArt.org under **CC0 1.0 Public Domain Dedication** — no restrictions on commercial use. Original works: "Town Theme RPG" by cynicmusic, "Tower Defense Theme" by DST, "Epic Boss Battle" by Juhani Junkala (SubspaceAudio). We only trimmed, looped (1.2 s equal-power crossfade) and loudness-normalized them (-16.4 LUFS, -1.5 dBTP ceiling).
> - Win/lose/draw voice clips (`assets/sfx-*.mp3`): synthesized locally with **Piper TTS** using the **`en_US-ljspeech-medium`** voice, trained on the **public-domain LJ Speech Dataset** (model repo: MIT). The accompanying fanfares are original code-synthesized audio. The build tool itself is not distributed in the app bundle.
> - UI sound effects: generated at runtime by the game's own Web Audio code (original work). No sample files.
> - Fonts: **Tossface** (Toss's own emoji font licence, loaded from jsDelivr CDN, not redistributed), **Pretendard** and system fonts referenced by name only, not bundled.
> - All icons, splash screens and social preview images are drawn by our own scripts (original works).

---

## 8. 확인 방법 (감사 대응)

1. 위 OpenGameArt 페이지를 열면 작품 정보에 **License: CC0** 배지가 있고, 이 배지가 `creativecommons.org/publicdomain/zero/1.0/` 로 연결된다. 페이지 안에서 `Ctrl+F` 로 "CC0" 을 찾으면 즉시 확인된다.
2. 보이스 모델은 Hugging Face 모델 카드의 `License: public domain`(데이터셋) 항목으로 확인한다.
3. 오디오 파일 자체를 다시 검증하려면: `python3 tools/make_bgm.py --help`, `python3 tools/make_sfx.py --help` (원음만 있으면 동일한 결과를 재생성할 수 있다).
