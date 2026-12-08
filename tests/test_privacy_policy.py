#!/usr/bin/env python3
"""스토어 심사 대비 A안 — 문서와 코드가 서로 어긋나지 않는지 보는 시험.

개인정보처리방침(privacy.html)·가이드(guide.html)가 약속한 것과 실제 코드가 같은지 확인한다.
  - 기기 데이터를 지워도 서버 사본은 남는다 (예전 문장은 이제 거짓이므로 없어야 한다)
  - 앱 안에 '서버 기록 삭제' 버튼과 확인 창이 있고, delete_my_data RPC 를 부른다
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

FAILED = []
COUNT = [0]


def check(name, cond, detail=""):
    COUNT[0] += 1
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)))
    if not cond:
        FAILED.append(name)


def main():
    # ---------- 개인정보처리방침 ----------
    check("privacy: 버전 1.7", "버전 <b>1.7</b>" in PRIVACY, "버전 표시 없음")
    check("privacy: 서버 기록 삭제 안내 있음", PRIVACY.count("서버 기록 삭제") >= 3, PRIVACY.count("서버 기록 삭제"))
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
        "privacy: 이메일은 닉네임이 되지 않는다 · 도전자0000",
        "이메일은 닉네임이 되지 않습니다" in PRIVACY and "도전자0000" in PRIVACY,
        "닉네임 규칙 문장 없음",
    )
    check("privacy: Google 이름도 자동 닉네임으로 쓰지 않음", "Google 이름은 실명일 수 있어 쓰지 않습니다" in PRIVACY)
    check("privacy: RP 는 서버가 계산한다고 적음", "서버가 그것으로 RP와 전적을 계산해" in PRIVACY)
    check("privacy: 사사회원 삭제 함수 설명(RP·승패·경기 기록)", "프로필(닉네임·캐릭터·RP·승패·최고 점수)과 경기 기록" in PRIVACY)
    check("privacy: 변경 이력 1.7·1.6", "변경 이력 · 1.7" in PRIVACY and "· 1.6 (2026-12-08)" in PRIVACY)
    check("privacy: 싱글·CPU 결과도 랭킹에 기록", "싱글·CPU 배틀만 이용" not in PRIVACY and "싱글·CPU 배틀을 포함한 모든 모드" in PRIVACY)
    check("guide: 예전 거짓 문장이 없다", "랭킹 사본이 함께 사라지고" not in GUIDE)
    check("guide: 서버 기록 삭제 안내", "서버 기록 삭제" in GUIDE)

    # ---------- 앱 화면 (삭제 버튼) ----------
    check("index: 홈 풋터에 서버 기록 삭제 버튼", 'id="deleteServerDataBtn"' in INDEX and "서버 기록 삭제" in INDEX)
    footer = INDEX[INDEX.find('<footer class="home-footer">') : INDEX.find("</footer>") + 9]
    check("index: 버튼이 홈 풋터 안에 있음", "deleteServerDataBtn" in footer, footer[:120])
    check("css: 풋터 버튼 스타일", ".home-footer .footer-link" in CSS)
    check("app: 버튼 → 확인 창 연결", 'deleteServerBtn.addEventListener("click", askDeleteServerData)' in APP)
    check("app: 확인 창 제목", "서버 기록을 지울까요?" in APP)
    check("app: delete_my_data 호출", "window.SB.deleteMyData()" in APP)
    ok_row = APP.find("if (res && res.ok) {", APP.find("function askDeleteServerData"))
    reset_row = APP.find("resetLocalProgress();", ok_row if ok_row >= 0 else 0)
    check("app: 삭제 성공 뒤에만 로컬 초기화", ok_row > 0 and reset_row > ok_row, (ok_row, reset_row))
    check("sb: 삭제 RPC 이름", 'rpc("delete_my_data")' in SB)

    # ---------- 닉네임 (이메일 노출 금지) ----------
    check("app: 닉네임 입력에서 이메일 차단", "nameIsEmail(v)" in APP and '닉네임에는 이메일 주소를 쓸 수 없어요' in APP)
    check(
        "app: 이메일 붙여넣기는 beforeinput 에서 먼저 막음(maxlength 로 잘리기 전)",
        APP.count('addEventListener("beforeinput", guardNameInput)') == 2 and "data.indexOf(\"@\") < 0" in APP and "e.preventDefault();" in APP,
    )
    check("app: 두 입력칸이 같은 처리", APP.count("applyNameInput(e.target, e.target.value)") == 2)
    check("app: 자동 닉네임은 suggestNickname", "ev.suggestNickname" in APP and "split(\"@\")[0]" not in APP)
    check("sb: 이메일 형태 판별", "const isEmailLike" in SB and "SB.isEmailLike" in SB)
    check("sb: 이메일이면 플레이어", 'SB.cleanNickname = (v)' in SB and 'isEmailLike(s, SB.authUser) ? "플레이어"' in SB)
    check("sb: 가린 이메일 표시", 'local.slice(0, Math.min(2, local.length)) + "***"' in SB)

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
