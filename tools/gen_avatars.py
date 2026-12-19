"""캐릭터 아바타 8종을 픽셀 그림(24×24)으로 짠다: 동물 후드를 쓴 꼬마 (머리 크게 · 눈 반짝).
색은 빨(무) 주(여우) 노(병아리) 초(개구리) 파(토끼) 남(고양이) 보(배추) + 판다(흰색).

    python3 tools/gen_avatars.py            # js/avatars.js 를 다시 쓴다
    python3 tools/gen_avatars.py --preview out.png   # 확대 미리보기 PNG (Pillow 필요)

js/avatars.js 는 window.BCW_AVATAR_PIX = { id: { rows: [...], pal: {...} } } 를 내보내고,
app.js 가 그걸 SVG(<rect> 칸)로 그린다. id 는 예전 캐릭터와 같아서 저장된 선택이 그대로 이어진다.
"""
import json
import sys

N = 24
OUT = "#2a1a3a"  # 바깥 테두리
SKIN = "#ffe3c8"
SKIN_D = "#f6c7a0"
EYE = "#2a1a3a"
SHINE = "#ffffff"
BLUSH = "#ff8fab"
MOUTH = "#c2415d"


def blank():
    return [[None] * N for _ in range(N)]


def ell(g, cx, cy, rx, ry, col, only=None):
    for y in range(N):
        for x in range(N):
            if ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1:
                if only is None or g[y][x] in only:
                    g[y][x] = col


def rect(g, x0, y0, x1, y1, col):
    for y in range(max(0, y0), min(N, y1 + 1)):
        for x in range(max(0, x0), min(N, x1 + 1)):
            g[y][x] = col


def px(g, pts, col):
    for x, y in pts:
        if 0 <= x < N and 0 <= y < N:
            g[y][x] = col


def mirror(pts):
    return pts + [(N - 1 - x, y) for x, y in pts]


def kid(hood, hood_d, hood_l=None, ears=None, extra=None, face_col=SKIN):
    """후드 꼬마 한 명. ears(g) 는 머리 위 장식, extra(g) 는 얼굴 그린 뒤 덧칠."""
    g = blank()
    # 몸(어깨) + 후드 머리
    rect(g, 6, 20, 17, 23, hood)
    ell(g, 12, 12.5, 10.2, 9.3, hood)
    if ears:
        ears(g)
    # 후드 윗부분 하이라이트
    if hood_l:
        px(g, [(7, 5), (8, 4), (9, 4), (6, 6)], hood_l)
    # 얼굴 구멍 + 그 둘레 후드 안쪽 그림자
    ell(g, 12, 14.2, 8.2, 6.6, hood_d)
    ell(g, 12, 14.4, 7.3, 5.8, face_col)
    # 앞머리 (얼굴 위쪽 살짝)
    px(g, [(9, 9), (10, 9), (11, 9), (12, 9), (13, 9), (14, 9), (10, 10), (13, 10)], hood_d)
    # 볼 그림자
    px(g, [(6, 17), (17, 17), (7, 18), (16, 18)], SKIN_D)
    # 눈: 2×3 + 반짝
    for ex in (7, 15):
        rect(g, ex, 12, ex + 1, 14, EYE)
        px(g, [(ex, 12)], SHINE)
        px(g, [(ex + 1, 14)], "#5b4a7a")
    # 볼터치 · 입
    px(g, [(5, 15), (6, 15), (17, 15), (18, 15)], BLUSH)
    px(g, [(10, 16), (13, 16)], EYE)
    px(g, [(11, 17), (12, 17)], MOUTH)
    if extra:
        extra(g)
    # 몸 가운데 단추 줄
    px(g, [(11, 21), (12, 21)], hood_d)
    px(g, [(11, 22), (12, 22)], hood_l or hood_d)
    outline(g)
    return g


def outline(g):
    add = []
    for y in range(N):
        for x in range(N):
            if g[y][x] is not None:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                xx, yy = x + dx, y + dy
                if 0 <= xx < N and 0 <= yy < N and g[yy][xx] not in (None, OUT):
                    add.append((x, y))
                    break
    px(g, add, OUT)


# ---------- 캐릭터 ----------
def baechu():
    # 보라 양배추 (무지개 색 가운데 보라) + 진보라 겉잎
    G, GD, GL = "#c9a6f7", "#8a5bd6", "#efe2ff"
    LEAF, VEIN = "#7a3fd0", "#d9c2ff"

    def ears(g):
        # 머리 위 겉잎 세 장 (가운데 잎에 잎맥)
        ell(g, 6.5, 5, 3.4, 3.8, LEAF)
        ell(g, 17.5, 5, 3.4, 3.8, LEAF)
        ell(g, 12, 3, 3.6, 3.4, LEAF)
        px(g, [(12, 1), (12, 2), (12, 3), (12, 4), (11, 3), (13, 3), (6, 4), (6, 5), (17, 4), (17, 5)], VEIN)

    def extra(g):
        # 옆머리 잎맥
        px(g, [(3, 11), (3, 12), (4, 13), (20, 11), (20, 12), (19, 13)], GD)

    return kid(G, GD, GL, ears, extra)


def mu():
    # 빨간 무 (무청은 초록 그대로)
    W, WD, WL = "#f25555", "#b62626", "#ffb0b0"
    L, LD = "#4ccb5a", "#238a3a"

    def ears(g):
        # 무청: 위로 솟은 잎 세 가닥
        ell(g, 8, 3, 2.2, 3.6, L)
        ell(g, 16, 3, 2.2, 3.6, L)
        ell(g, 12, 2, 2.4, 3.2, LD)
        px(g, [(12, 0), (12, 1), (8, 1), (16, 1)], "#8ee07a")

    def extra(g):
        px(g, [(3, 13), (20, 13), (4, 17), (19, 17)], "#ffb0b0")

    return kid(W, WD, WL, ears, extra)


def frog():
    G, GD, GL = "#5ccf4a", "#2f8f2d", "#a7ef7a"

    def ears(g):
        # 머리 위 개구리 눈 두 개
        for cx in (6.5, 17.5):
            ell(g, cx, 4.2, 3.4, 3.2, G)
            ell(g, cx, 4.2, 2.2, 2.0, SHINE)
            ell(g, cx + 0.3, 4.5, 1.1, 1.1, EYE)

    return kid(G, GD, GL, ears)


def chick():
    Y, YD, YL = "#ffd23f", "#e8a317", "#fff3a0"

    def ears(g):
        # 정수리 깃털 세 가닥
        px(g, [(11, 1), (12, 0), (12, 1), (13, 1), (10, 2), (11, 2), (12, 2), (13, 2), (14, 2)], Y)
        px(g, [(12, 0)], YL)

    def extra(g):
        # 이마의 주황 부리 + 날개
        px(g, [(11, 6), (12, 6), (10, 7), (11, 7), (12, 7), (13, 7)], "#ff8a1f")
        px(g, [(4, 20), (5, 20), (4, 21), (19, 20), (18, 20), (19, 21)], YD)

    return kid(Y, YD, YL, ears, extra)


def rabbit():
    # 하늘색 토끼 (남보라 고양이와 멀리 떨어지게 밝게)
    W, WD, WL, P = "#7fd0ff", "#3a9be6", "#dcf3ff", "#ffb3cf"

    def ears(g):
        # 긴 귀 (안쪽 분홍)
        for x0 in (6, 15):
            rect(g, x0, 0, x0 + 2, 6, W)
            px(g, [(x0 + 1, 1), (x0 + 1, 2), (x0 + 1, 3), (x0 + 1, 4)], P)

    return kid(W, WD, WL, ears)


def cat():
    # 남보라 줄무늬 고양이 (남색 배경에 묻히지 않게 한 톤 밝게)
    O, OD, OL, ST = "#6a5fe6", "#3f36ad", "#b3adfa", "#2e2787"

    def ears(g):
        # 세모 귀 (안쪽 분홍)
        for (x0, d) in ((3, 1), (20, -1)):
            for i in range(5):
                for j in range(5 - i):
                    px(g, [(x0 + d * j, 2 + i)], O)
            px(g, [(x0 + d, 4), (x0 + d, 5), (x0 + 2 * d, 5)], "#ffb3cf")

    def extra(g):
        # 이마 줄무늬 · 옆 줄무늬 · 수염
        px(g, [(11, 4), (12, 4), (11, 5), (12, 5), (9, 5), (14, 5), (8, 6), (15, 6)], ST)
        px(g, [(3, 12), (4, 12), (20, 12), (19, 12), (3, 18), (20, 18)], ST)
        px(g, [(3, 15), (4, 16), (20, 15), (19, 16)], OUT)

    return kid(O, OD, OL, ears, extra)


def panda():
    W, WD, WL, K = "#f7f8fb", "#c9cfdb", "#ffffff", "#2b2d3a"

    def ears(g):
        ell(g, 5, 4.5, 3.2, 3.2, K)
        ell(g, 19, 4.5, 3.2, 3.2, K)

    def extra(g):
        # 눈 둘레 검은 무늬 (눈은 다시 그림)
        for ex in (7, 15):
            rect(g, ex - 1, 11, ex + 2, 15, K)
            rect(g, ex, 12, ex + 1, 14, EYE)
            px(g, [(ex, 12)], SHINE)
            px(g, [(ex + 1, 13)], SHINE)
        px(g, [(11, 15), (12, 15)], K)
        # 팔
        px(g, [(5, 20), (5, 21), (6, 21), (18, 20), (18, 21), (17, 21)], K)

    return kid(W, WD, WL, ears, extra, face_col="#ffffff")


def fox():
    O, OD, OL, C = "#ff7b2e", "#c4501a", "#ffb37a", "#fff1dc"

    def ears(g):
        for (x0, d) in ((2, 1), (21, -1)):
            for i in range(6):
                for j in range(6 - i):
                    px(g, [(x0 + d * j, 1 + i)], O)
            px(g, [(x0, 1), (x0, 2), (x0 + d, 2)], "#3a2216")
            px(g, [(x0 + d, 4), (x0 + d, 5), (x0 + 2 * d, 5)], C)

    def extra(g):
        # 얼굴 아래쪽 흰 털 + 가슴 털
        px(g, [(9, 19), (10, 19), (11, 19), (12, 19), (13, 19), (14, 19)], C)
        rect(g, 10, 20, 13, 22, C)

    return kid(O, OD, OL, ears, extra)


ORDER = [("baechu", baechu), ("mu", mu), ("frog", frog), ("chick", chick), ("rabbit", rabbit), ("cat", cat), ("panda", panda), ("fox", fox)]


def encode(g):
    pal = {}
    rows = []
    for row in g:
        s = ""
        for c in row:
            if c is None:
                s += "."
                continue
            if c not in pal:
                pal[c] = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJ"[len(pal)]
            s += pal[c]
        rows.append(s)
    return {"rows": rows, "pal": {v: k for k, v in pal.items()}}


def main():
    data = {name: encode(fn()) for name, fn in ORDER}
    if "--preview" in sys.argv:
        from PIL import Image

        out = sys.argv[sys.argv.index("--preview") + 1]
        S = 12
        img = Image.new("RGB", (len(ORDER) * (N + 2) * S, (N + 2) * S), "#1d368b")
        for i, (name, _) in enumerate(ORDER):
            d = data[name]
            for y, row in enumerate(d["rows"]):
                for x, ch in enumerate(row):
                    if ch == ".":
                        continue
                    col = d["pal"][ch]
                    ox, oy = (i * (N + 2) + 1 + x) * S, (1 + y) * S
                    img.paste(col, (ox, oy, ox + S, oy + S))
        img.save(out)
        print("preview", out)
        return
    js = (
        "/* 캐릭터 아바타 픽셀 그림 (24×24) — tools/gen_avatars.py 가 만든 파일, 손으로 고치지 말 것 */\n"
        "window.BCW_AVATAR_PIX = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
    )
    open("js/avatars.js", "w", encoding="utf-8").write(js)
    print("wrote js/avatars.js", len(js), "bytes")


if __name__ == "__main__":
    main()
