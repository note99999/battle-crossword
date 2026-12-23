#!/usr/bin/env python3
"""카톡 공유 카드·공유 문구·결과 창 버튼 배치 시험.

확인하는 것
  - 카드 그림: assets/og-card-v6.png 가 1200×630 PNG 로 실제로 있는지, og:image·SHARE_IMG 가 그 파일을 보는지
  - 카드 색: 토스 스타일인지(라이트 그레이 바탕·토스 블루·연한 블루) / 어두운 네이비·빨강·노랑 액센트가 없는지
  - 공유 문구: 친구에게 말하듯 쓴 새 문구가 들어 있고, 번역투·AI 티 나던 예전 문구는 사라졌는지
  - 결과 창: 자랑 버튼 두 개는 한 줄(2열), 나가는 버튼 두 개도 한 줄 → 세로 4단 이하
  - 대기실: 기다리는 중 버튼 문구가 한 줄에 들어가게 짧아졌는지
  - 복사: 버튼 글자가 1.5초 동안 "✅ 복사 완료!" 로 바뀌었다 돌아오는지

네트워크·브라우저는 쓰지 않는다.

실행
  python3 tests/test_share_card_ui.py
"""
import json
import pathlib
import re
import struct
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = (ROOT / "js" / "app.js").read_text(encoding="utf-8")
INDEX = (ROOT / "index.html").read_text(encoding="utf-8")
GUIDE = (ROOT / "guide.html").read_text(encoding="utf-8")
CSS = (ROOT / "css" / "style.css").read_text(encoding="utf-8")
GEN = (ROOT / "tools" / "gen_og_card.py").read_text(encoding="utf-8")
CARD = ROOT / "assets" / "og-card-v6.png"
OLD = [ROOT / "assets" / "og-card-v5.png", ROOT / "assets" / "og-card-v4.png", ROOT / "assets" / "og-card-v3.png", ROOT / "assets" / "og-card-v2.png", ROOT / "assets" / "og-thumb.png"]

FAILED = []
COUNT = [0]


def check(name, cond, detail=""):
    COUNT[0] += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)))
    if not cond:
        FAILED.append(name)


def png_size(path):
    """PNG IHDR 에서 (가로, 세로)를 읽는다."""
    raw = path.read_bytes()[:24]
    if raw[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    return struct.unpack(">II", raw[16:24])


def main():
    # ---------- 카드 그림 ----------
    check("카드 파일이 있다", CARD.exists(), CARD)
    if CARD.exists():
        size = png_size(CARD)
        check("카드는 1200×630 PNG", size == (1200, 630), size)
        check("카드 용량이 비어 있지 않다", CARD.stat().st_size > 4_000, CARD.stat().st_size)  # 도트 그림은 잘 압축돼서 작다
    check("예전 파일명도 같은 카드로 맞춰 둔다",
          all(p.exists() and p.stat().st_size == CARD.stat().st_size for p in OLD), [p.name for p in OLD])
    check("index.html og:image = og-card-v6", "assets/og-card-v6.png?v=20261212" in INDEX)
    check("index.html twitter:image = og-card-v6", INDEX.count("og-card-v6.png") >= 2, INDEX.count("og-card-v6.png"))
    check("guide.html og:image = og-card-v6", "assets/og-card-v6.png?v=20261212" in GUIDE)
    check("app.js 카톡 카드 그림 = og-card-v6", 'assets/og-card-v6.png?v=20261212' in APP)
    check("공유 카드 규격이 1200×630 으로 넘어간다", "SHARE_IMG_W = 1200" in APP and "SHARE_IMG_H = 630" in APP)
    check("생성기가 v6 파일명으로 저장하고 예전 파일명도 같이 갱신한다", 'OUT_V6 = ROOT / "assets" / "og-card-v6.png"' in GEN and "og-card-v5.png" in GEN and "og-thumb.png" in GEN)
    check("생성기는 앱 아이콘과 같은 도트 그림을 쓴다", "from gen_app_icons import" in GEN and "emblem()" in GEN)

    # ---------- 카드 색 (도트 · 앱 아이콘과 같은 파랑) ----------
    if CARD.exists():
        try:
            from PIL import Image
        except ImportError:  # pragma: no cover
            print("SKIP 카드 색 검사 (Pillow 없음)")
            Image = None
        if Image:
            im = Image.open(CARD).convert("RGB")
            corners = [im.getpixel(p) for p in ((2, 2), (1197, 2), (2, 627), (1197, 627))]
            check("바탕은 아이콘 파랑(#1D368B)", all(c == (29, 54, 139) for c in corners), corners)
            mid = im.crop((285, 0, 915, 630)).convert("RGB")
            raw = mid.tobytes()
            px = [(raw[i], raw[i + 1], raw[i + 2]) for i in range(0, len(raw), 3)]
            check("가운데 1:1 안에 노란 칸 · 빨간 리본 · 금색 제목", (255, 220, 18) in px and (217, 60, 63) in px and (255, 200, 40) in px)

    # ---------- 공유 문구 ----------
    check("온라인 승리 문구", "🏆 ${score}점으로 1등 함" in APP)
    check("온라인 승리 설명", "방금 ${n}명 대결 이겼음 ㅋㅋ 한 판 붙자" in APP)
    check("공동 1위 문구", "🤝 ${score}점 공동 1위" in APP and "방금 아깝게 비겼음 ㅋㅋ 들어와 봐" in APP)
    check("패배 문구", "😤 ${score}점 · ${rank}위" in APP and "이 점수 깰 수 있냐?" in APP)
    check("AI·싱글 문구", "🏆 ${score}점 찍음" in APP and "3분 낱말 대결 한 판 할 사람?" in APP)
    check("방 초대 버튼 = 지금 바로 붙기", '"지금 바로 붙기"' in APP)
    check("일반 공유 버튼 = 나도 해보기", APP.count("나도 해보기") >= 2, APP.count("나도 해보기"))
    for old in ["이 방에서 나와 대결", "너라면 이길 수 있어", "친구 ${n - 1}명 제치고", "나도 도전하기", "플레이하기"]:
        check(f"예전 문구 삭제: {old}", old not in APP)

    # ---------- 결과 창 버튼 배치 ----------
    body_start = APP.index("function showBattleResult(")
    body_end = APP.index("function hostRematch(")
    result_body = APP[body_start:body_end]
    check("자랑 버튼은 2열 한 줄", 'class="res-actions two"' in result_body)
    check("카톡·복사 버튼이 같은 줄", 'id="resShareBtn"' in result_body and 'id="resCopyBtn"' in result_body)
    check("대기실로는 보조 버튼으로", 'label: "대기실로"' in result_body)
    check("방 나가기는 두 번째 보조 버튼", 'secondary2: online ? { label: "방 나가기"' in result_body)
    check("결과 창 안에 버튼을 따로 쌓지 않는다", "resLobbyBtn" not in APP)
    check("index.html 에 두 번째 보조 버튼", 'id="modalSecondary2"' in INDEX)
    check("보조 버튼 둘이면 50:50", ".modal-actions.split" in CSS and "grid-template-columns: 1fr 1fr;" in CSS)
    check("자랑 2열 CSS", ".res-actions.two" in CSS)
    check("openModal 이 두 번째 보조 버튼을 받는다", "secondary2" in APP and 'classList.toggle("split"' in APP)
    check("modalActions id 가 있다", 'id="modalActions"' in INDEX)

    # ---------- 대기실 문구 ----------
    check("기다리는 중 문구가 짧아졌다", '"친구를 기다리는 중… (AI 추가 가능)"' in APP)
    check("예전 긴 문구는 사라졌다", "빈 자리에 AI를 넣어도 돼요)" not in APP)

    # ---------- 복사 완료 피드백 ----------
    check("버튼 글자 잠깐 바꾸기", "function flashButtonLabel(" in APP and "1500" in APP)
    check("복사 완료 문구", '"복사 완료!"' in APP)
    check("복사 성공 때만 버튼 글자를 바꾼다", "if (ok) flashButtonLabel(btn" in APP)
    # 배틀·싱글은 서버 RP를 붙인 글(withServerRp)을, 타임어택은 copyText 를, 오늘의 퍼즐은 text 를 넘긴다
    copy_calls = re.findall(r"copyResultShare\([^\n]*e\.currentTarget\)", APP)
    check("복사 버튼 네 곳(배틀·싱글·타임어택·오늘의 퍼즐) 모두 버튼을 넘긴다", len(copy_calls) == 4, copy_calls)

    # ---------- 소리·배경음악 버튼 ----------
    VP = (ROOT / "js" / "viewport.js").read_text(encoding="utf-8")
    snd = APP[APP.index('document.querySelectorAll(".sound-toggle").forEach((btn) =>'):APP.index('document.querySelectorAll(".bgm-toggle").forEach((btn) =>')]
    check("🔊 를 누르면 🎵 버튼도 다시 그린다", "Sound.toggle();" in snd and "refreshBgmButtons();" in snd)
    bgm = APP[APP.index('document.querySelectorAll(".bgm-toggle").forEach((btn) =>'):APP.index("// 정답 입력창")]
    check("소리가 꺼져 있으면 🎵 는 설정을 바꾸지 않고 안내", bgm.index("Sound.isMuted()") < bgm.index("Sound.toggleBgm()") and "소리 버튼을 먼저 켜 주세요" in bgm)
    check("🎵 켜짐 = 배경음악 켜짐 + 소리 안 꺼짐", "Sound.isBgmOn() && !Sound.isMuted()" in APP)

    # ---------- 키보드 (viewport.js) ----------
    check("화면을 맨 위로 맞추는 건 kb-fit 이 켜질 때뿐", VP.count("scrollTo") == 1 and "scrollBy" not in VP and VP.count("toTop") == 4 and "if (!fit) return;\n    toTop();" in VP)
    check("키보드 값은 바뀔 때만 쓴다 (렉 방지)", "if (last[name] === px) return;" in VP and "if (fit === on) return;" in VP)
    ARC = (ROOT / "css" / "arcade.css").read_text(encoding="utf-8")
    check("칠 때: 판 전체가 키보드 위에 (kb-fit)", 'classList.toggle("kb-fit", fit)' in VP and "height: var(--kb-view);" in ARC and "body.kb-fit .grid-wrapper" in ARC)
    FIT = ARC[ARC.index(":root:root:root body.kb-fit {"):ARC.index("코드로 입장")]
    check("칠 때: 설명만 남기고 접는다 (시간 · 점수판 · 버튼 · 뜻풀이 목록)", all(f"  {x}" in FIT[:FIT.index("display: none;")] for x in ("#singleHeader,", "#battleHeader,", ".answer-tools,", ".submit-btn,", ".clues-drawer\n")))
    check("칠 때: 판 너비는 평소 그대로 (줄이지 않는다)", "flex: 0 1 min(calc(100vw - 24px), 366px);" in FIT and "aspect-ratio: 1;" not in FIT and "\n  max-width:" not in FIT)
    check("칠 때: 입력칸은 안 보여도 남아 있다 (없애면 키보드가 내려간다)", "opacity: 0;" in FIT and "#answerInput {\n  font-size: 16px;" in FIT and 'cell.classList.add("preview")' in APP)
    check("치는 글자는 모두 판에 쓴다 (공개된 글자가 있어도)", "placeTyped(aw, typedUnits(normalize(input.value)))" in APP and "if (typed.at[k]) {" in APP and "!letter && idx" not in APP)
    check("빈칸만 쳐도 정답으로 낸다", "text = fullAnswer(w, text);" in APP and APP.index("text = fullAnswer(w, text);") < APP.index("if (typedUnits(text).length !== w.len)"))
    auto = APP[APP.index("function autoSubmit(composing) {"):APP.index("  function submitAnswer() {")]
    check("다 채우면 저절로 제출: 맞으면 바로, 틀리면 잠깐 뒤", "if (right) {" in auto and 'verdict === "wait" ? AUTO_WRONG_MS : AUTO_WRONG_FAST_MS' in auto and "autoSubmit(e.isComposing);" in APP)
    check("칠 때: 힌트 버튼은 방향을 바꾸지 않는다", all(x in APP[APP.index('$("kbHintBtn").addEventListener("click"'):][:260] for x in ("e.stopPropagation();", "useHintItem();", "else useHint();")))
    check("칠 때: 설명 한 칸만 둔다 (얇은 줄 · 넘기기 · 전체 뜻풀이 버튼 없음)", all(x not in INDEX for x in ('id="kbStrip"', 'id="kbPrevBtn"', 'id="kbNextBtn"', 'id="kbListBtn"')) and all(x not in APP for x in ("kbStrip", "kbPrevBtn", "kbListBtn")) and "kb-strip" not in ARC)
    check("칠 때: 맨 오른쪽 전체 화면 버튼은 키보드만 내린다", INDEX.index('id="kbHintBtn"') < INDEX.index('id="fullViewBtn"') < INDEX.index("<!-- 정답 입력 -->") and all(x in APP[APP.index('$("fullViewBtn").addEventListener'):][:260] for x in ("e.stopPropagation();", "input.blur();")) and ".kb-items,\n.kb-full-btn {\n  display: none;" in ARC)
    check("칠 때: 힌트 칸은 하나뿐이다 (힌트 아이템은 힌트 개수에 합친다)", all(x in APP for x in ('if (kind === "hint") return;', '$("kbHintLeft").textContent = `x${S.hintsLeft + heldHintItems()}`;', 'S.me.items.some((k) => k !== "hint")', "if (heldHintItems()) useHintItem();")) and 'data-kind="hint"' not in ARC)
    check("힌트 아이템은 누르면 바로 글자를 연다 (횟수를 늘리지 않는다)", 'if (kind === "hint") {\n      useHintItem(i);\n      return;\n    }' in APP and all(x in APP[APP.index("  function useHintItem(i) {"):][:520] for x in ("const target = hintTarget();", "items.splice(at, 1);", 'sendItemMessage("hint", null);', "revealHint(target);")) and "S.hintsLeft += 1" not in APP and 'label: "힌트", desc: "누르면 글자 하나를 바로 열어요"' in APP)
    check("힌트가 0개여도 힌트 아이템이 있으면 힌트 버튼으로 쓸 수 있다", "if (hintsLimited() && S.hintsLeft <= 0) {\n      if (heldHintItems()) {\n        useHintItem();" in APP)
    check("칠 때: 같은 아이템은 한 칸에 모으고 개수를 x2 로 쓴다 (평소 화면은 네 칸 그대로)", all(x in APP for x in ("const g = groups.find((x) => x.kind === kind);", "if (g) g.count += 1;", '`<span class="it-count">x${count}</span>`', "bar.appendChild(itemButton(mine[i], i, 0));", 'btn.addEventListener("click", () => useItemAt(index));')) and ".it-count {\n  display: none;" in ARC)
    check("칠 때: 아이템 · 힌트 · 전체 버튼은 너비와 간격이 같다", "body.kb-fit .clue-banner {\n  gap: 4px;" in ARC and ARC.count("  width: 30px;") >= 3 and "  gap: 4px;\n  margin: 0;\n  padding: 0;" in ARC)
    check("칠 때: 힌트는 전구 그림 + 남은 개수(x2)", 'id="kbHintIco"' in INDEX and '$("kbHintIco").innerHTML = pixIcon("hint");' in APP and '$("kbHintLeft").textContent = `x${S.hintsLeft + heldHintItems()}`;' in APP and '$("kbHintLeft").textContent = hintsLimited() ? `x${S.hintsLeft}` : "∞";' in APP and "개 남음`" not in APP)
    sheet = APP[APP.index("function openClueSheet() {"):APP.index("  let drawerOpen = true;")]
    check("전체 뜻풀이 창: 낱말을 누르면 닫히고 그 낱말로 간다", 'id="clueSheet"' in INDEX and all(x in sheet for x in ("input.blur();", "closeClueSheet(false);", "changeWord(() => selectWordStart(w));", "esc(w.clue)", "esc(wordPattern(w))")) and ".clue-sheet {\n  position: fixed;" in ARC)
    check("전체 뜻풀이 창: 화면을 바꾸거나 판이 멈추면 닫힌다", '$("clueSheet").classList.add("hidden");' in APP[APP.index("function showScreen(name) {"):][:260] and "if (!playable) closeClueSheet(false);" in APP and '$("clueSheet").classList.toggle("inked", inked);' in APP)
    check("칠 때: 아이템은 배틀에서 들고 있을 때만, 설명 칸 안 힌트 왼쪽에 그림으로", INDEX.index('id="clueText"') < INDEX.index('id="kbItems"') < INDEX.index('id="kbHintBtn"') < INDEX.index('id="answerRow"' if 'id="answerRow"' in INDEX else "<!-- 정답 입력 -->") and 'groups.forEach((g) => kb.appendChild(itemButton(g.kind, g.index, g.count)));' in APP and 'const holding = !!(isBattle() && S.me && Array.isArray(S.me.items) && S.me.items.some((k) => k !== "hint"));' in APP and '$("kbItems").classList.toggle("hidden", !holding);' in APP and "body.kb-fit .kb-items :is(.item-slot.empty, .it-name, .item-bar-empty-hint) {\n  display: none;" in ARC)
    check("칠 때: 아이템 버튼은 방향을 바꾸지 않는다", '$("kbItems").addEventListener("click", (e) => e.stopPropagation());' in APP and "btn.dataset.kind = kind;" in APP)
    check("칠 때: 설명은 두 줄 자리에 맞춘다 (판을 줄이지 않는다)", all(x in APP for x in ("function fitClueText() {", "while (size > 11 && clueLines(el) > 2) {", 'el.style.lineHeight = "12px";', 'new ResizeObserver(() => fitClueText()).observe($("clueText"));')) and APP.count("fitClueText();") >= 1 and "var(--kb-clue-h, 40px)" in ARC)
    check("폰에서는 판 아래 뜻풀이 목록을 뺀다 (넓은 화면은 그대로)", "@media (max-width: 640px) {\n  :root:root:root .clues-drawer {\n    display: none;" in ARC and 'id="listBtn"' in INDEX and '$("listBtn").addEventListener("click", openClueSheet);' in APP)
    check("얼어 있으면 풀린 뒤에 제출", "S.me.freezeUntil - Date.now()" in auto)
    check("칠 때: 설명은 번호표 + 두 줄, 다음 칸이 깜빡인다", "text-wrap: balance;" in FIT and "background: var(--gold);" in FIT and "caret-blink" in FIT)
    check("코드로 입장: 방 만들기와 같은 초록 큰 버튼", 'type="submit">입장하기</button>' in INDEX and ".join-code-row #joinBtn" in ARC and "min-height: 54px;" in ARC)
    check("닉네임 없으면 큰 창에서 묻고 하던 일을 잇는다", all(x in APP for x in ("onlineNickname(() => createRoom(opts))", "onlineNickname(() => joinRoom(code))", "onlineNickname(quickMatch)")) and "#modal.name-ask" in ARC)
    check("--kb-h 는 maxH 기준(iOS 인앱)", "Math.max(maxH, window.innerHeight)" in VP)

    # ---------- 가이드 계급표 = 게임 계급 ----------
    ranks = json.loads(re.search(r"const RANKS = (\[[^\]]*\]);", APP).group(1))
    mins = [int(x) for x in re.search(r"const RANK_MIN = \[([^\]]*)\];", APP).group(1).split(",")]
    sec = GUIDE[GUIDE.index('id="ranks"'):]
    sec = sec[:sec.index("</table>")]
    rows = re.findall(r'<td class="rank-cell">([^<]+)</td><td class="num">([\d,]+)</td>', sec)
    check("가이드 계급표가 게임 계급(이름·필요 명성)과 같다", [(n, int(v.replace(",", ""))) for n, v in rows] == list(zip(ranks, mins)), rows)
    check("가이드에 옛 F~S 계급 표기가 없다", "F~S" not in GUIDE and "F → S" not in GUIDE)
    check("홈 계급 배지 기본값도 새 계급", 'data-rank="새싹"' in INDEX and "계급 E" not in INDEX)

    # ---------- 스토어 그래픽 이미지 ----------
    fg = ROOT / "store" / "feature-graphic-1024x500.png"
    head = fg.read_bytes()[:26] if fg.exists() else b""
    check("스토어 그래픽 이미지 1024×500", len(head) == 26 and struct.unpack(">II", head[16:24]) == (1024, 500))
    check("스토어 그래픽 이미지는 투명 없음(24비트 RGB)", len(head) == 26 and head[24] == 8 and head[25] == 2)

    # ---------- 도트 앱 아이콘 (사용자 시안: VS 리본 + 십자 칸) ----------
    def png_head(rel):
        f = ROOT / rel
        h = f.read_bytes()[:26] if f.exists() else b""
        return (struct.unpack(">II", h[16:24]), h[25]) if len(h) == 26 else (None, None)

    for rel, size, ctype in [
        ("assets/icon-512.png", (512, 512), 2),
        ("assets/icon-192.png", (192, 192), 2),
        ("assets/icon-maskable-512.png", (512, 512), 2),
        ("assets/apple-touch-icon.png", (180, 180), 2),
        ("resources/icon-only.png", (1024, 1024), 2),
        ("resources/icon-background.png", (1024, 1024), 2),
        ("resources/icon-foreground.png", (1024, 1024), 6),
        ("resources/splash.png", (2732, 2732), 2),
        ("assets/splash.png", (1280, 1920), 2),
    ]:
        check(f"{rel} {size[0]}×{size[1]} {'투명' if ctype == 6 else '불투명'}", png_head(rel) == (size, ctype), png_head(rel))
    ICON_GEN = (ROOT / "tools" / "gen_app_icons.py").read_text(encoding="utf-8")
    check("아이콘 생성기는 도트 격자 + NEAREST 확대 + 안전 원 검사", "GRID = 128" in ICON_GEN and "Image.Resampling.NEAREST" in ICON_GEN and "def check_safe" in ICON_GEN)
    CAP = (ROOT / "capacitor.config.json").read_text(encoding="utf-8")
    check("앱 스플래시 바탕색이 아이콘 파랑", '"backgroundColor": "#1D368B"' in CAP)
    MAN = (ROOT / "manifest.json").read_text(encoding="utf-8")
    check("PWA 바탕색 · 테마색도 파랑", '"background_color": "#1d368b"' in MAN and '"theme_color": "#1d4fc0"' in MAN)

    # ---------- 4인 점수판 배지 · 경고 알림 색 ----------
    check(
        "점수와 배지를 따로 감싼다 (sc-num · sc-badges)",
        '<span class="sc-num">${p.score}</span>${badgesHtml(p)}' in APP and 'return `<span class="sc-badges">' in APP,
    )

    # ---------- 아케이드 스킨 ----------
    ARC = (ROOT / "css" / "arcade.css").read_text(encoding="utf-8")
    FONTS = (ROOT / "css" / "fonts.css").read_text(encoding="utf-8")
    INDEX_HTML = (ROOT / "index.html").read_text(encoding="utf-8")
    check("아케이드 스킨을 style.css 다음에 읽는다", INDEX_HTML.index("css/style.css?v=") < INDEX_HTML.index("css/arcade.css?v="))
    check("제목 글꼴(카페24 써라운드) 파일과 라이선스", (ROOT / "assets/fonts/cafe24/Cafe24Ssurround.woff2").exists() and (ROOT / "assets/fonts/cafe24/LICENSE.txt").exists())
    check("fonts.css 에 카페24 써라운드", "font-family: 'Cafe24 Ssurround'" in FONTS and "cafe24/Cafe24Ssurround.woff2" in FONTS)
    check("홈 카드 순서: 혼자 하기 → 같이 하기, 오늘의 퍼즐은 혼자 하기 화면 안", INDEX_HTML.index('data-home="single"') < INDEX_HTML.index('data-home="online"') < INDEX_HTML.index('data-home="daily"'))
    check("오늘의 퍼즐 카드에 판 미리보기 · 주제", 'id="dailyMini"' in INDEX_HTML and 'id="dailyTheme"' in INDEX_HTML and "function dailyMini(" in APP)
    check("1:1 점수판에 캐릭터 + 미니 판", '<span class="vs-mm">${miniBoardHtml(p)}' in APP)
    check("싱글 화면 아래 내 기록 · 팁", 'id="singleStats"' in INDEX_HTML and 'id="singleTip"' in INDEX_HTML and "function renderSingleStats(" in APP)
    av_js = (ROOT / "js" / "avatars.js").read_text(encoding="utf-8")
    check("픽셀 캐릭터 파일 · 8종 (예전 id 그대로)", all(f'"{i}":' in av_js for i in ("baechu", "mu", "frog", "chick", "rabbit", "cat", "panda", "fox")))
    check("index 가 avatars.js 를 app.js 보다 먼저 부른다", INDEX_HTML.index("js/avatars.js") < INDEX_HTML.index("js/app.js"))
    check("CPU 도 픽셀 캐릭터 · 이모지는 픽셀로 바꿔 그림", '{ name: "판다", avatar: "panda" }' in APP and "function pixAvatarFor(" in APP)
    check("4인 점수판: 캐릭터 + 이름은 윗줄 (미니 판을 가리지 않는다)", 'grid-template-areas: "name name" "mid score" "badges badges";' in ARC and "left: 26px;\n  top: 26px;" not in ARC)
    check("내 정보 창 캐릭터 칸: 폭은 창에서만 (minmax(0,1fr)), 높이는 SVG 비율에서만", "grid-template-columns: repeat(4, minmax(0, 1fr));" in ARC and ".sheet-card .avatar-choice svg {\n  display: block;\n  width: 100%;\n  max-width: 100%;\n  height: auto;" in ARC)
    check("내 정보 창: 저장 표시 · 완료 버튼", 'id="profileSaved"' in INDEX_HTML and 'id="profileSheetDone"' in INDEX_HTML and "function flashSaved(" in APP)
    check("방 만들기 초록 · 방 만들기 전에는 카톡 버튼이 없다 (초대처럼 보여 헷갈림)", "#createRoomBtn {\n  --g1: #7ff0bd;" in ARC and 'id="entryShareBtn"' not in INDEX_HTML)
    check("뜻풀이 목록은 잘리지 않고 다 펼친다", ".clues-lists {\n  max-height: none;" in ARC)
    check("오늘 퍼즐 상태는 홈의 혼자 하기 버튼 안 한 줄로", 'tag.classList.toggle("done", !!entry);' in APP and ".duo-daily.done" in ARC)
    check("명성 칸 아래 로그인 한 줄 · 계정은 내 정보 창", 'id="kakaoAuthHome"' in INDEX_HTML and 'id="profileSheetAccount"' in INDEX_HTML and "function authRowHtml(" in APP and "function authAccountHtml(" in APP and 'id="homeShareBtn"' not in INDEX_HTML)
    check("계급은 명성 단위로 표시", "`명성 ${info.pts.toLocaleString()}`" in APP and "까지 명성 ${info.need.toLocaleString()}" in APP)
    check("맨 위 줄은 이름 · 전적만 (계급 · 점수 중복 없음)", '$("profileStats").textContent = recText;' in APP)
    check("닉네임 · 캐릭터는 내 정보 창으로", 'id="profileSheet"' in INDEX_HTML and INDEX_HTML.index('id="profileSheet"') < INDEX_HTML.index('id="nickname"') and 'id="meBarBtn"' in INDEX_HTML)
    check("닉네임이 틀리면 내 정보 창을 연다", 'if (el && el.id === "nickname") openProfileSheet();' in APP)
    check("캐릭터 8개가 4칸 두 줄로 다 보인다", "grid-template-columns: repeat(4, 1fr);" in ARC)
    check("온라인 화면 카톡 버튼(kakao-line)은 색을 따로 덮지 않는다 = 카카오 노랑", not re.search(r"\.kakao-share-btn\.kakao-line\s*\{[^}]*--g1", ARC))
    check("홈 카톡 초대는 흰 버튼 + 노란 카톡 아이콘 (노란 카카오 로그인과 노랑이 겹치지 않게 · 파랑/갈색 아님)", re.search(r"\.kakao-share-btn\.home-secondary\s*\{\s*--g1: #ffffff;\s*--g2: #f3f6fc;", ARC) and re.search(r"\.kakao-share-btn\.home-secondary \.kakao-ico\s*\{[^}]*background: #fee500;", ARC) and "--g2: #1c3d8f;" not in ARC and "--g2: #3c1e1e;" not in ARC and 'pixIcon("talk")' in APP)

    # ---------- 이름 변경 · 닉네임 6자 · 소리 볼륨 ----------
    check("홈 큰 제목 = 가로세로 낱말배틀", '<h1 class="hero-title">가로세로 낱말배틀</h1>' in INDEX_HTML)
    check("제목은 한 줄 고정 + 폰 폭별 크기", ":root:root:root .hero-title {\n  white-space: nowrap;" in ARC
          and "@media (max-width: 420px)" in ARC and "font-size: 37px;" in ARC
          and "@media (max-width: 360px)" in ARC and "font-size: 32px;" in ARC)
    subset = ROOT / "assets" / "fonts" / "galmuri" / "Galmuri14-title.subset.woff2"
    try:
        from fontTools.ttLib import TTFont  # noqa: F401
        cmap = TTFont(str(subset)).getBestCmap()
        check("제목 글꼴에 '가로세로 낱말배틀' 글자가 다 있다", all(ord(c) in cmap for c in "가로세로 낱말배틀"))
    except ImportError:
        print("SKIP 제목 글꼴 글자 검사 (fontTools 없음)")
    check("기록 불러오기 창 계정 버튼은 세로 1열", ".modal-body .auth-btns {\n  grid-template-columns: 1fr;" in ARC)
    check("닉네임 입력은 최대 6자", INDEX_HTML.count('maxlength="6"') == 2 and "2~6자" in INDEX_HTML)
    check("소리 설정 창: 배경음악 · 효과음 슬라이더", 'id="bgmVolRange" type="range"' in INDEX_HTML and 'id="sfxVolRange" type="range"' in INDEX_HTML)
    check("소리 설정 창: 켜기/끄기 토글", 'id="bgmSwitch"' in INDEX_HTML and 'id="sfxSwitch"' in INDEX_HTML)
    SOUND = (ROOT / "js" / "sound.js").read_text(encoding="utf-8")
    check("볼륨은 기기에 저장 (bcw_bgm_vol · bcw_sfx_vol)", 'Store.set("bcw_bgm_vol"' in SOUND and 'Store.set("bcw_sfx_vol"' in SOUND and 'Store.get("bcw_bgm_vol")' not in SOUND)
    check("볼륨 API (get/set)", "getSfxVol: () => sfxVol" in SOUND and "setBgmVol(v)" in SOUND and "setSfxVol(v)" in SOUND)
    check("소리 설정 버튼이 모든 머리줄에 있다", INDEX_HTML.count('class="icon-btn sound-set-btn"') == 5)
    check("연동 줄 문구가 짧다", "· 기록 저장 중</span>" in APP and "기록이 저장되고 있어요" not in APP)
    for i in ("profileAvatar", "profileName", "profileStats", "profileRank", "profileRankNext", "rankBar", "nickname", "avatarStrip", "rankBtn"):
        check(f"홈 요소 id 유지: {i}", f'id="{i}"' in INDEX_HTML)
    check("1:1 은 VS 점수판 (나 | 타이머 | 상대)", "el.className = \"scoreboard vs\"" in APP and "vsSideHtml(me, \"left\")" in APP and "mid.append(timer, rounds)" in APP)
    check("1:1 이 아니면 타이머를 위 줄로 되돌린다", "homeBattleClock(timer, rounds);" in APP)
    check("VS 점수판 · 크림 문제 패널 · 원목 판 스타일", ".scoreboard.vs {" in ARC and ".clue-banner {" in ARC and ".grid-wrapper {" in ARC)

    # ---------- 레트로 오락실 손질 ----------
    check("도트 글꼴(갈무리) 파일 · 라이선스 · @font-face", (ROOT / "assets/fonts/galmuri/Galmuri11-Bold.subset.woff2").exists() and (ROOT / "assets/fonts/galmuri/LICENSE.txt").exists() and "font-family: 'Galmuri11'" in FONTS)
    check("아이템 칸은 도트 아이콘", "pixIcon(kind) || item.icon" in APP and "function pixIcon(" in APP)
    check("콤보 배지도 도트 불꽃", '<b class="combo">${pixIcon("fire")}' in APP)
    check("카운트다운 READY? → GO!", 'class="cd-ready"' in INDEX_HTML and '"GO!"' in APP)
    check("결과 창 YOU WIN! · GAME OVER · DRAW", 'win: "YOU WIN!", lose: "GAME OVER", draw: "DRAW"' in APP and "iconHtml" in APP)
    check("랭킹 순위 1ST · 2ND · 3RD", "function ordinal(" in APP and "${ordinal(i + 1)}" in APP)
    check("1:1 점수는 0을 채운 4자리 + 1P/2P", "function padScore(" in APP and '"1P" : "2P"' in APP)
    check("아이템 알림 글에 이모지 없음", "const txt = got.map((k) => ITEMS[k].label)" in APP)
    check("타이머 깜빡임은 마지막 10초만", 'el.classList.toggle("final", S.running && t > 0 && t <= 10);' in APP and ".timer.final {" in ARC)
    check("홈 제목은 갈무리14 도트 글씨 (제목 글자만 자른 파일)", (ROOT / "assets/fonts/galmuri/Galmuri14-title.subset.woff2").exists() and "font-family: 'Galmuri14 Title'" in FONTS and '"Galmuri14 Title"' in ARC)
    many = CSS[CSS.index('.scoreboard.many .score-chip {\n  grid-template-areas'):]
    many = many[:many.index("/* ---------- 결과 화면")]
    check("4명일 때 배지는 칩 아래 줄 (잘리지 않게)", '"badges badges"' in many and "grid-area: badges;" in many and "display: contents;" in many)
    check("배지 줄은 늘 잡아 둔다 (판이 밀리지 않게)", "min-height: 12px;" in many)
    check("경고 색(--warn) 세 테마 모두", CSS.count("--warn:") == 3)
    for msg in ("서버 기록을 확인하지 못했어요", "로그인 전이라 이 판은 랭킹에 못 올렸어요", "오늘 랭킹 점수 상한을 다 채웠어요", "계정 삭제는 끝내지 못했으니", "너무 빨리 끝나", "로그인을 마치지 못했어요"):
        line = next((l for l in APP.splitlines() if msg in l), "")
        check(f"경고 알림은 --warn: {msg}", '"var(--warn)"' in line, line.strip()[:80])

    # 출시 전 다듬기: 뒤로가기 · 이모지 폰트 · AI 표기 · 가이드
    back = APP[APP.index("function handleAndroidBack()"):APP.index('toast("한 번 더 누르면 종료됩니다")')]
    check("뒤로가기: 내 정보 창부터 닫는다", 'if (!$("profileSheet").classList.contains("hidden")) {\n      closeProfileSheet();' in back)
    check("뒤로가기: 이모지 반응 창도 닫는다", '$("emotePop").classList.add("hidden");' in back)
    check("뒤로가기: 창 닫기가 게임 나가기 확인보다 먼저", back.index("closeProfileSheet()") < back.index("대전을 나갈까요?"))
    face = (ROOT / "css" / "tossface.css").read_text(encoding="utf-8")
    ranges = re.findall(r"unicode-range:\s*(.*?);", face, re.S)
    tokens = [t.strip().upper() for r in ranges for t in r.split(",")]
    check("Tossface 12벌", len(ranges) == 12)
    for bad in ("U+FE0F", "U+200D", "U+1F3FB-1F3FF", "U+2640", "U+2642"):
        check(f"Tossface 범위에 결합용 글자가 없다: {bad}", bad not in tokens)
    check("닫힌 결과 창에 기본 이모지가 없다 (홈에서 폰트를 안 받는다)", '<div class="modal-icon" id="modalIcon"></div>' in INDEX)
    for page in ("guide.html", "privacy.html", "delete-account.html"):
        text = (ROOT / page).read_text(encoding="utf-8")
        check(f"{page}: 이모지 폰트를 안 받는다", "tossface" not in text.lower() and "jsdelivr" not in text)
    check("문서 페이지 글꼴에 Tossface 가 없다", "Tossface" not in (ROOT / "css" / "pages.css").read_text(encoding="utf-8").split("font-family:", 1)[1].split(";", 1)[0])
    check("대기실: AI 난이도", '<div class="card-label">AI 난이도</div>' in INDEX and "CPU 난이도" not in INDEX)
    check("AI 이름은 'AI ' 로 시작하고, 예전 'CPU ' 도 떼어 보여준다", 'name: "AI " + p.name' in APP and APP.count('replace(/^(?:AI|CPU) /, "")') == 2)
    check("가이드: CPU 표기가 없다", "CPU" not in GUIDE)
    check("가이드: 닉네임·캐릭터는 내 정보 창에서", "내 정보 창이 열립니다" in GUIDE and "홈 화면 맨 위 닉네임 칸" not in GUIDE)
    check("가이드: 랭킹은 오른쪽 위", "홈 화면 오른쪽 위 <b>랭킹</b>" in GUIDE and "왼쪽 위" not in GUIDE)

    # 정답 알림에 캐릭터 id("mu", "fox")가 글자로 찍히지 않는다 (캐릭터가 이모지에서 픽셀 id 로 바뀐 뒤 남은 것)
    check("정답 알림: 캐릭터 id 를 글자로 찍지 않는다", "${player.avatar} ${player.name}" not in APP and APP.count("toast(`${player.name} '${w.word}' +${pts}`, player.color)") == 2)

    # 랭킹 목록은 100등까지 (내 순위는 맨 위 칸에 따로 · 가이드 문구도 같은 숫자)
    check("랭킹: 100등까지 불러온다", "const RANK_TOP = 100;" in APP and "api.leaderboard(RANK_TOP)" in APP and "leaderboard(20)" not in APP)
    check("랭킹: 가이드도 상위 100명", "상위 100명" in (ROOT / "guide.html").read_text(encoding="utf-8"))

    if FAILED:
        print(f"\n실패 {len(FAILED)}건: {', '.join(FAILED)}")
        sys.exit(1)
    print(f"\n전체 통과 ({COUNT[0]}개 항목)")


if __name__ == "__main__":
    main()
