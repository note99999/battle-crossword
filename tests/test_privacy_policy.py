#!/usr/bin/env python3
"""스토어 심사 대비 A안 — 문서와 코드가 서로 어긋나지 않는지 보는 시험.

개인정보처리방침(privacy.html)·가이드(guide.html)가 약속한 것과 실제 코드가 같은지 확인한다.
  - 기기 데이터를 지워도 서버 사본은 남는다 (예전 문장은 이제 거짓이므로 없어야 한다)
  - 앱 안에 '계정 삭제' 버튼과 확인 창이 있고, delete_my_data RPC 를 부른다 (기록 + 계정)
  - 웹에서 볼 수 있는 계정·데이터 삭제 안내 페이지(delete-account.html)가 있고 방침·앱 사본에 연결돼 있다
  - 삭제가 성공했을 때만 이 기기 기록을 0으로 돌린다
  - 소셜 로그인 뒤 닉네임을 채울 때 이메일·이메일 앞부분을 쓰지 않는다
  - 서버 조회 실패 때 로컬 기록을 지우지 않는다 (SB.syncPlan → error)

네트워크·브라우저는 쓰지 않는다 (글자 검사).

실행
  python3 tests/test_privacy_policy.py
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PRIVACY = (ROOT / "privacy.html").read_text(encoding="utf-8")
GUIDE = (ROOT / "guide.html").read_text(encoding="utf-8")
INDEX = (ROOT / "index.html").read_text(encoding="utf-8")
APP = (ROOT / "js" / "app.js").read_text(encoding="utf-8")
SB = (ROOT / "js" / "sb.js").read_text(encoding="utf-8")
CSS = (ROOT / "css" / "style.css").read_text(encoding="utf-8")
DELETE_PATH = ROOT / "delete-account.html"
DELETE_PAGE = DELETE_PATH.read_text(encoding="utf-8") if DELETE_PATH.is_file() else ""
SITEMAP = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
SYNC = (ROOT / "tools" / "sync_www.py").read_text(encoding="utf-8")

FAILED = []
COUNT = [0]


def check(name, cond, detail=""):
    COUNT[0] += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)))
    if not cond:
        FAILED.append(name)


def main():
    # ---------- 개인정보처리방침 ----------
    check("privacy: 버전 1.9 · 시행일이 위아래 같음", "시행일 <b>2026-12-15</b> · 버전 <b>1.9</b>" in PRIVACY and "개인정보처리방침 · 시행일 2026-12-15 ·" in PRIVACY, "버전·시행일 표시 없음")
    check("privacy: 계정 삭제 안내 있음", PRIVACY.count("계정 삭제") >= 5, PRIVACY.count("계정 삭제"))
    check("privacy: 예전 버튼 이름은 변경 이력에만 남음", PRIVACY.count("서버 기록 삭제") == 1 and "앱 안 <b>서버 기록 삭제</b>(프로필·경기 기록 직접 삭제)" in PRIVACY, PRIVACY.count("서버 기록 삭제"))
    check("privacy: 계정 자체도 지운다고 적음", "계정 자체(익명 식별자와 카카오·Google 로그인 연결 정보)" in PRIVACY)
    check("privacy: 삭제 뒤 새 익명 계정이 만들어진다고 적음", "새 익명 계정이 자동으로 만들어지고" in PRIVACY)
    check("privacy: 삭제 안내 페이지 링크", PRIVACY.count('href="delete-account.html"') >= 3, PRIVACY.count('href="delete-account.html"'))
    check(
        "privacy: 기기 데이터를 지워도 서버 사본이 남는다고 적음",
        "서버(Supabase)의 랭킹 사본은 <b>함께 지워지지 않고 그대로 남습니다.</b>" in PRIVACY
        and "기기 데이터만 지워서는 서버 사본이 지워지지 않습니다." in PRIVACY,
        "서버 사본 보존 문장 없음",
    )
    check(
        "privacy: 예전 거짓 문장이 없다 (기록과 랭킹 사본이 함께 사라짐)",
        "랭킹 사본이 함께 사라지고" not in PRIVACY,
        "예전 문장 남음",
    )
    check(
        "privacy: 이메일은 닉네임이 되지 않는다 · 도전자123",
        "이메일은 닉네임이 되지 않습니다" in PRIVACY and "도전자123" in PRIVACY,
        "닉네임 규칙 문장 없음",
    )
    check("privacy: Google 이름도 자동 닉네임으로 쓰지 않음", "Google 이름은 실명일 수 있어 쓰지 않습니다" in PRIVACY)
    check("privacy: RP 는 서버가 계산한다고 적음", "서버가 그것으로 RP와 전적을 계산해" in PRIVACY)
    check("privacy: 사사회원 삭제 함수 설명(RP·승패·경기 기록)", "프로필(닉네임·캐릭터·RP·승패·최고 점수)과 경기 기록" in PRIVACY)
    check("privacy: 변경 이력 1.9·1.8·1.7·1.6", "변경 이력 · 1.9 (2026-12-15)" in PRIVACY and "· 1.8 (2026-12-09)" in PRIVACY and "· 1.7 (2026-12-08)" in PRIVACY and "· 1.6 (2026-12-08)" in PRIVACY)
    check("privacy: 싱글·AI 대결 결과도 랭킹에 기록", "싱글·CPU 배틀만 이용" not in PRIVACY and "싱글·AI 대결을 포함한 모든 모드" in PRIVACY)
    body = PRIVACY[: PRIVACY.find("변경 이력 ·")]
    check("privacy: 본문에 예전 표현(F~S · CPU)이 없다", "F~S" not in body and "CPU" not in body)
    check("privacy: 계급 이름이 게임의 처음·끝 계급과 같다", "계급(새싹~전설)" in PRIVACY and 'const RANKS = ["새싹",' in APP and '"영웅", "전설"];' in APP)
    check("privacy: 오늘의 퍼즐 기록·음량도 저장 항목에 적음", "오늘의 퍼즐 기록(걸린 시간·힌트 수 등)" in PRIVACY and "켜고 끄기와 음량, AI 난이도" in PRIVACY)
    check("guide: 예전 거짓 문장이 없다", "랭킹 사본이 함께 사라지고" not in GUIDE)
    check("guide: 계정 삭제 안내", GUIDE.count("계정 삭제") >= 2 and "서버 기록 삭제" not in GUIDE, GUIDE.count("계정 삭제"))

    # ---------- 앱 화면 (삭제 버튼) ----------
    check("index: 홈 풋터에 계정 삭제 버튼", 'id="deleteServerDataBtn" type="button">계정 삭제</button>' in INDEX and "서버 기록 삭제" not in INDEX)
    footer = INDEX[INDEX.find('<footer class="home-footer">') : INDEX.find("</footer>") + 9]
    check("index: 버튼이 홈 풋터 안에 있음", "deleteServerDataBtn" in footer, footer[:120])
    check("css: 풋터 버튼 스타일", ".home-footer .footer-link" in CSS)
    check("app: 버튼 → 확인 창 연결", 'deleteServerBtn.addEventListener("click", askDeleteServerData)' in APP)
    check("app: 확인 창 제목", "계정을 삭제할까요?" in APP)
    check("app: delete_my_data 호출 (확인 창을 연 계정 그대로인지 확인)", "const uid = window.SB.userId;" in APP and "window.SB.deleteMyData({ expectUserId: uid })" in APP)
    ok_row = APP.find("if (res && res.ok) {", APP.find("function askDeleteServerData"))
    reset_row = APP.find("resetLocalProgress();", ok_row if ok_row >= 0 else 0)
    check("app: 삭제 성공 뒤에만 로컬 초기화", ok_row > 0 and reset_row > ok_row, (ok_row, reset_row))
    check("sb: 삭제 RPC 이름", 'rpc("delete_my_data")' in SB)
    fn = APP[APP.find("function askDeleteServerData") : APP.find("// 로그인에서 돌아온 결과 처리")]
    check("app: 삭제 전에 서버 쓰기를 멈춘다", 0 < fn.find("freezeCloud();") < fn.find("window.SB.deleteMyData("), "freezeCloud 위치")
    check("app: 끝나면(성공·실패 모두) 다시 푼다", "} finally {" in fn and "unfreezeCloud();" in fn)
    check("app: 예약된 저장 취소", "function freezeCloud() {" in APP and "clearTimeout(cloudTimer);" in APP[APP.find("function freezeCloud() {") : APP.find("function unfreezeCloud() {")])
    check("app: 멈춘 동안에는 저장 예약·경기 제출을 하지 않는다", "if (!window.SB || cloudFrozen) return;" in APP and "if (!window.SB || cloudFrozen) return ticket;" in APP)
    check("app: 삭제 전 요청의 늦은 응답은 버린다", "if (cloudFrozen || epoch !== cloudEpoch) return;" in APP)
    check("app: 계정이 바뀌었으면 멈춘다", 'res.reason === "account_changed"' in fn)
    check("app: 계정까지 못 지웠으면 그렇게 알린다", "if (!res.account) {" in fn and "계정 삭제는 끝내지 못했으니" in fn)
    check("sb: 지금 세션의 계정 확인", "SB.sessionUserId = async () =>" in SB and 'return { ok: false, reason: "account_changed" };' in SB)
    check("sb: 계정 삭제 뒤 이 기기만 로그아웃 + 새 익명 계정", 'signOut({ scope: "local" })' in SB and "async function freshAnonymous()" in SB)

    # ---------- 웹 삭제 안내 페이지 (구글 플레이 계정 삭제 URL 용) ----------
    check("delete-account.html 있음", bool(DELETE_PAGE), "파일 없음")
    check("삭제 안내: 앱 이름", "가로세로 낱말배틀" in DELETE_PAGE)
    check("삭제 안내: 앱 안 삭제 절차", "홈 화면" in DELETE_PAGE and DELETE_PAGE.count("계정 삭제") >= 3)
    check("삭제 안내: 지워지는 정보", "프로필" in DELETE_PAGE and "경기 기록" in DELETE_PAGE and "익명 식별자(uuid)와 카카오·Google 로그인 연결 정보" in DELETE_PAGE)
    check("삭제 안내: 남는 정보", "남는 정보" in DELETE_PAGE and "새 익명 계정" in DELETE_PAGE)
    mail = re.search(r'<dt>이메일</dt><dd><a href="mailto:([^"?]+)', PRIVACY)
    check("삭제 안내: 방침과 같은 문의 주소", bool(mail) and ("mailto:" + mail.group(1)) in DELETE_PAGE)
    check("삭제 안내: 고유 주소", '<link rel="canonical" href="https://battle-crossword.pages.dev/delete-account">' in DELETE_PAGE)
    check("sitemap: 삭제 안내 주소", "https://battle-crossword.pages.dev/delete-account" in SITEMAP)
    check("sync_www: 앱 사본에 삭제 안내 포함", SYNC.count('"delete-account.html"') >= 3, SYNC.count('"delete-account.html"'))

    # ---------- 닉네임 (이메일 노출 금지) ----------
    check("app: 닉네임 입력에서 이메일 차단", "nameIsEmail(v)" in APP and '닉네임에는 이메일 주소를 쓸 수 없어요' in APP)
    check(
        "app: 이메일 붙여넣기는 beforeinput 에서 먼저 막음(maxlength 로 잘리기 전)",
        APP.count('addEventListener("beforeinput", guardNameInput)') == 2 and "data.indexOf(\"@\") < 0" in APP and "e.preventDefault();" in APP,
    )
    check("app: 두 입력칸이 같은 처리", APP.count("applyNameInput(e.target, e.target.value)") == 2)
    check("app: 자동 닉네임은 suggestNickname", "ev.suggestNickname" in APP and "split(\"@\")[0]" not in APP)
    check("sb: 이메일 형태 판별", "const isEmailLike" in SB and "SB.isEmailLike" in SB)
    # 이메일은 validateNickname 이 code 'email' 로 거르고, cleanNickname 은 규칙에 안 맞으면 '플레이어'를 쓴다
    check(
        "sb: 이메일이면 플레이어",
        'SB.cleanNickname = (v)' in SB and 'if (isEmailLike(s, SB.authUser)) return { ok: false, code: "email"' in SB
        and 'return res.ok ? res.name : "플레이어";' in SB,
    )
    check("sb: 가린 이메일 표시", 'local.slice(0, Math.min(2, local.length)) + "***"' in SB)

    # ---------- 닉네임 규칙 (2~6자·한글/영문/숫자·금칙어) ----------
    check("sb: 닉네임 최대 6자 (4인 점수판에서 안 잘림)", "const NICK_MAX = 6;" in SB and "닉네임 정책: 2~6자" in SB)
    check("sb: 기본 랜덤 닉네임도 6자", '"도전자" + String(100 + Math.floor(Math.random() * 900))' in SB)
    check("sb: 이메일은 자르기 전에 거른다 (앞부분이 남지 않게)", "if (isEmailLike(full, SB.authUser)) return \"플레이어\";" in SB)
    check("app: 닉네임 길이 상수가 6", "const NICK_LEN_MAX = 6;" in APP and "NICK_LEN_MAX" in APP)
    apply_body = APP[APP.find("function applyNameInput("):APP.find("function finishNameInput(")]
    check("app: 치는 중에는 금칙어로 입력을 되돌리지 않는다", "isBadNickname" not in apply_body and "Store.set(\"bcw_name\", name)" in apply_body)
    check("app: 입력을 마치면(change) 이유 안내", APP.count('addEventListener("change", (e) => finishNameInput(e.target))') == 2)
    check("app: 카카오 닉네임이 규칙에 안 맞으면 랜덤 닉네임", "if (!validateNameValue(name, false).ok) name = (window.SB.randomNickname" in APP)
    check("app: 예전 닉네임 다듬기", "window.SB.fitNickname(saved)" in APP)
    check("sb: 짧은 금칙어는 닉네임 전체일 때만", "BAD_NICK_WHOLE" in SB and "BAD_NICK_PARTS" in SB)

    # ---------- 안드로이드 뒤로가기 ----------
    PKG = (ROOT / "package.json").read_text(encoding="utf-8")
    check("package.json: @capacitor/app (뒤로가기 이벤트)", '"@capacitor/app"' in PKG)
    check("app: backButton 연결", 'App.addListener("backButton", handleAndroidBack)' in APP)

    # ---------- 계정 전환·복원 실패 시 로컬 보존 ----------
    check("app: 동기화 판단은 SB.syncPlan", "api.syncPlan(" in APP)
    check("app: 조회 실패면 로컬 보존 + 안내", 'plan === "error"' in APP and "이 기기 기록은 그대로예요" in APP)
    check("app: 실패 때 복원 성공 안내 금지", "afterAuthEvent(ev, { cloudOk: false })" in APP)
    check("app: 전환 대기 표시", "bcw_auth_switch_pending" in APP and "markSwitchPending()" in APP)
    check("sb: 전환 판단표", 'SB.syncPlan = (state)' in SB and 'if (!s.ok) return "error";' in SB)

    # ---------- 경기 중복 제출 방지 ----------
    check("app: 한 판 = 한 client_match_id", "clientMatchIdFor(info)" in APP and "clientMatchId })" in APP)
    check("sb: client_match_id 인자", "p_client_match_id: clientMatchId" in SB)
    check("sb: 재시도에 같은 id", SB.find("const clientMatchId = cleanMatchId") < SB.find("for (let attempt = 0; attempt < 2; attempt++)"))

    print("\n" + ("전체 통과 ({}개 항목)".format(COUNT[0]) if not FAILED else "실패 {}건: {}".format(len(FAILED), ", ".join(FAILED))))
    return 0 if not FAILED else 1


if __name__ == "__main__":
    sys.exit(main())
