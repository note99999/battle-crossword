"""
배틀 가로세로 앱 아이콘 · 스플래시 생성기 (도트 그림).

사용자 확정 시안(파란 도트 바탕 + 빨간 VS 리본 + 가로·세로 십자 칸)을 128×128 도트 격자에 다시 그린다.
한 도트 = 1024px 기준 8px 이라 확대해도 경계가 칼같이 떨어진다 (NEAREST 확대).
글자 도트는 갈무리 글꼴(SIL OFL 1.1, assets/fonts/galmuri/LICENSE.txt)에서 뽑아 아래 GLYPHS 에 그대로 적어 두었다
— 글꼴 파일 없이도 돌아간다.

  python3 tools/gen_app_icons.py   (Pillow 필요)

생성 파일:
  assets/icon-512.png            PWA · 플레이 스토어 아이콘 (512×512, 모서리까지 꽉 찬 정사각형)
  assets/icon-192.png            PWA 아이콘 (192×192)
  assets/icon-maskable-512.png   안드로이드 마스커블 (안전 영역 80% 안에 그림)
  assets/apple-touch-icon.png    iOS 홈 화면 아이콘 (180×180, 불투명 RGB)
  favicon.ico                    16 · 32 · 48
  assets/splash.png              웹 시작 화면 (1280×1920)
  resources/icon-only.png        안드로이드 앱 아이콘 원본 (1024×1024) — npm run icons 가 mipmap 으로 바꾼다
  resources/icon-foreground.png  어댑티브 아이콘 앞면 (리본 + 십자 칸, 투명 바탕)
  resources/icon-background.png  어댑티브 아이콘 뒷면 (파란 도트 바탕)
  resources/splash.png           안드로이드 스플래시 원본 (2732×2732, 폰에서는 가운데 45% 폭만 보인다)
"""
import pathlib
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent

GRID = 128  # 아이콘 도트 격자

BLUE = (29, 54, 139)        # 바탕 #1D368B
BLUE_SHADOW = (16, 33, 96)  # 그림자
DOT = (226, 234, 255)       # 바탕 점
INK = (2, 2, 59)            # 테두리 #02023B
GLYPH = (20, 18, 91)        # 칸 글자
WHITE = (255, 255, 255)
YELLOW = (255, 220, 18)     # 가운데 칸 #FFDC12
RED = (217, 60, 63)         # 리본 #D93C3F
RED_LIGHT = (236, 104, 100)
RED_DARK = (160, 34, 48)
GOLD = (255, 200, 40)
GOLD_DARK = (180, 83, 9)
NAVY = (6, 16, 58)
CLEAR = (0, 0, 0, 0)

GLYPHS = {
    "세": [
        "..#...#.#",
        "..#...#.#",
        "..#...#.#",
        "..#.###.#",
        ".#.#..#.#",
        ".#.#..#.#",
        "#...#.#.#",
        "#...#.#.#",
        "......#.#",
    ],
    "가": [
        "#####..#.",
        "....#..#.",
        "....#..#.",
        "....#..#.",
        "...#...##",
        "...#...#.",
        "..#....#.",
        "##.....#.",
        ".......#.",
    ],
    "로": [
        ".#######.",
        ".......#.",
        ".#######.",
        ".#.......",
        ".#######.",
        "....#....",
        "....#....",
        "#########",
    ],
    "VS": [
        "##....##..#####.",
        "##....##.#######",
        "###..###.##...##",
        ".##..##..##.....",
        ".##..##..####...",
        ".######...#####.",
        "..####......####",
        "..####........##",
        "..####...##...##",
        "...##....#######",
        "...##.....#####.",
    ],
    "TITLE": [
        "#.....#..#..#...###########.........#######....#....###########......#.....#..#...###########.",
        "#.....#..#..#...#.........................#....#..............#......#.....#..#.............#.",
        "#.....#..#..#...###########...............#....#..............#......#.....#..#.............#.",
        "#.....#..#..#...#.........................#....#..............#......#.....#..#.............#.",
        "#.....#..#..#...#.........................#....#....###########......#.....#..#...###########.",
        "#######..#..#...###########..............#.....#....#................#..####..#...#...........",
        "#.....#..####............................#.....###..#...............#.#....#..#...#...........",
        "#.....#..#..#..#############............#......#....#...............#.#....#..#...#...........",
        "#.....#..#..#...........................#......#....###########.....#.#....#..#...###########.",
        "#.....#..#..#...###########............#.......#.........#.........#...#...#..#........#......",
        "#.....#..#..#.............#...........#........#.........#.........#...#...#..#........#......",
        "#######..#..#...###########.........##.........#.........#........#.....#..#..#........#......",
        ".........#..#...#..............................#...#############...........#..#..#############",
        ".........#..#...###########....................#...........................#..#...............",
    ],
    "SUB": [
        "##......##..######..##..######..##.......##.....######..##",
        "##......###.######..###.######..##...#########..######..##",
        "#######.###.##..##..###.##..##..###..#########......##..##",
        "#######.##..######..##..##..##..###....##.##........##..##",
        "............######..##..######..##...###...###......##..##",
        ".#########..............######..##.................###..##",
        ".##..........#########..............###########....##...##",
        ".#########.......#####...#########..###########...###...##",
        ".##..........####..........#####.........##.....####....##",
        ".#########...#########...####.####.......##.....###.....##",
        ".#########...#########...###...###.......##.............##",
    ],
    "RIBBON": [
        "..##....##....##....##..######..##.........##....##..######..##..######..##.......#####.#.##..######..##",
        "..##....##....##....##..######..##.........##....##..######..##..######..###......#####.#.##..######..##",
        ".####...##....##....##......##..###.......####...##....##....##..##..##..###......##....#.##....##..####",
        "######..##....##....##.....###..###......######..##....##....##..######..##.......##....#.##...####.####",
        "##..##..##...####...##..#####...##.......##..##..##...####...###.######..##.......##....####..######..##",
        ".............####...##..####....##....................####...###..................##....####..##..##..##",
        ".#########...####...##..........##........##.....##...####...##...#########.......##....#.##..........##",
        ".....#####..######..##...##...............#########..######..##.......#####.......##....#.##...##.......",
        ".####.......##..##..##...##...............##.....##..##..##..##...####............#####.#.##...##.......",
        ".#########..##..##..##...#########........#########..##..##..##...#########.......#####.#.##...#########",
        ".#########..........##...#########........#########..........##...#########.............#.##...#########",
    ],
    "TAG": [
        "...##...##...#########...#####..##........#####...##.....##..........##...##.......#######.##...##",
        "#######.##...#########..#######.##.......#######..#########.......##########.......#######.##...##",
        "#######.##..........##..##...##.##.......##...##..##.....##.........####..###.......##.##..###..##",
        "..###...##..........##..##...##.##............##..#########........##..##.###.......##.##..###..##",
        "###.###.##..........##..#######.###........#####...................######.##.......#######.##...##",
        "##...##.##..###########..#####..###........####..###########........####..##.......#######.##...##",
        "........##..###########....##...##............##......##..................##...............##...##",
        ".##..............##........##...##............##..##..##...........##...............##..........##",
        ".##..............##.....##########.......##...##..##...............##...............##............",
        ".#########.......##.....##########.......#######..#########........#########........#########...##",
        ".#########.......##.............##........#####...#########........#########........#########...##",
    ],
}


def rect(img, x0, y0, x1, y1, color):
    """[x0, x1) × [y0, y1) 칸을 칠한다 (격자 좌표)."""
    if img.mode == "RGBA" and len(color) == 3:
        color = color + (255,)
    for y in range(max(y0, 0), min(y1, img.height)):
        for x in range(max(x0, 0), min(x1, img.width)):
            img.putpixel((x, y), color)


def blit(img, rows, x0, y0, color, scale=1):
    for gy, row in enumerate(rows):
        for gx, ch in enumerate(row):
            if ch == "#":
                rect(img, x0 + gx * scale, y0 + gy * scale, x0 + (gx + 1) * scale, y0 + (gy + 1) * scale, color)


def glyph_size(rows, scale=1):
    return len(rows[0]) * scale, len(rows) * scale


def dot_background(w, h):
    """반듯한 격자 점: 6칸마다 한 줄, 8칸 간격, 줄마다 반 칸씩 엇갈림."""
    img = Image.new("RGB", (w, h), BLUE)
    for y in range(3, h, 6):
        off = 2 if (y // 6) % 2 == 0 else 6
        for x in range(off, w, 8):
            img.putpixel((x, y), DOT)
    return img


def cell(img, x0, y0, fill):
    """26×26 칸: 2도트 테두리 + 계단 모서리 (바깥 모서리는 깎고 안쪽 모서리 1도트는 테두리색)."""
    s = 26
    rect(img, x0 + 2, y0, x0 + s - 2, y0 + s, INK)
    rect(img, x0, y0 + 2, x0 + s, y0 + s - 2, INK)
    rect(img, x0 + 1, y0 + 1, x0 + s - 1, y0 + s - 1, INK)
    rect(img, x0 + 2, y0 + 2, x0 + s - 2, y0 + s - 2, fill)
    for cx, cy in ((x0 + 2, y0 + 2), (x0 + s - 3, y0 + 2), (x0 + 2, y0 + s - 3), (x0 + s - 3, y0 + s - 3)):
        rect(img, cx, cy, cx + 1, cy + 1, INK)


def emblem():
    """리본 + 십자 칸 (투명 바탕, 128×128 격자). 원형 마스크 안전 영역(반지름 58)을 넘지 않는다."""
    img = Image.new("RGBA", (GRID, GRID), CLEAR)
    shadow = Image.new("RGBA", (GRID, GRID), CLEAR)
    top = 15           # 리본 맨 위
    cross_top = 38     # 위 칸 맨 위
    pitch = 24         # 칸 간격 (테두리 2도트를 이웃과 함께 쓴다)
    cx0 = 64 - 13      # 가운데 칸 왼쪽
    bx0, bx1 = 42, 86  # 리본 본체

    # 리본 꼬리 (뒤쪽, 4도트 아래로 처짐) — 바깥 끝은 V자 제비꼬리
    t0, t1 = top + 4, top + 22
    mid = (t0 + t1) // 2
    for side in (-1, 1):
        lo, hi = (32, 46) if side < 0 else (82, 96)
        rect(shadow, lo + 3, t0 + 3, hi + 3, t1 + 3, BLUE_SHADOW)
        rect(img, lo, t0, hi, t1, INK)
        rect(img, lo + 2, t0 + 2, hi - 2, t1 - 2, RED)
        for y in range(t0, t1):
            depth = max(0, 6 - abs(y - mid) * 6 // (mid - t0))
            if depth == 0:
                continue
            if side < 0:
                rect(img, lo, y, lo + depth, y + 1, CLEAR)
                rect(shadow, lo + 3, y + 3, lo + depth + 3, y + 4, CLEAR)
                rect(img, lo + depth, y, lo + depth + 2, y + 1, INK)
            else:
                rect(img, hi - depth, y, hi, y + 1, CLEAR)
                rect(shadow, hi - depth + 3, y + 3, hi + 3, y + 4, CLEAR)
                rect(img, hi - depth - 2, y, hi - depth, y + 1, INK)
        # 본 리본 밑으로 접혀 들어가는 어두운 안쪽
        fx = bx0 - 2 if side < 0 else bx1 - 4
        rect(img, fx, t1 - 6, fx + 6, t1, INK)
        rect(img, fx + (2 if side < 0 else 0), t1 - 6, fx + (6 if side < 0 else 4), t1 - 2, RED_DARK)

    # 리본 본체
    rect(shadow, bx0 + 3, top + 3, bx1 + 3, top + 21, BLUE_SHADOW)
    rect(img, bx0, top, bx1, top + 18, INK)
    rect(img, bx0 + 2, top + 2, bx1 - 2, top + 16, RED)
    rect(img, bx0 + 2, top + 2, bx1 - 2, top + 3, RED_LIGHT)
    vs = GLYPHS["VS"]
    vw, vh = glyph_size(vs)
    vx, vy = 64 - vw // 2, top + 3 + (13 - vh) // 2
    blit(img, vs, vx + 1, vy + 1, RED_DARK)
    blit(img, vs, vx, vy, WHITE)

    # 십자 칸: 위 · 왼 · 가운데 · 오른 · 아래
    cells = [
        (0, -1, WHITE, "세"),
        (-1, 0, WHITE, "가"),
        (0, 0, YELLOW, "로"),
        (1, 0, WHITE, None),
        (0, 1, WHITE, None),
    ]
    for c, r, _, _ in cells:
        x0 = cx0 + c * pitch
        y0 = cross_top + (r + 1) * pitch
        rect(shadow, x0 + 4, y0 + 4, x0 + 29, y0 + 29, BLUE_SHADOW)
    for c, r, fill, ch in cells:
        x0 = cx0 + c * pitch
        y0 = cross_top + (r + 1) * pitch
        cell(img, x0, y0, fill)
        if ch:
            g = GLYPHS[ch]
            gw, gh = glyph_size(g, 2)
            blit(img, g, x0 + (26 - gw) // 2, y0 + (26 - gh) // 2, GLYPH, 2)

    out = Image.new("RGBA", (GRID, GRID), CLEAR)
    out.alpha_composite(shadow)
    out.alpha_composite(img)
    return out


def check_safe(em, radius=58):
    """안드로이드 어댑티브 아이콘 안전 원(지름 66/72) 밖으로 그림이 나가면 멈춘다."""
    worst = 0
    for y in range(GRID):
        for x in range(GRID):
            if em.getpixel((x, y))[3]:
                worst = max(worst, ((x + 0.5 - 64) ** 2 + (y + 0.5 - 64) ** 2) ** 0.5)
    assert worst <= radius, f"emblem pokes out of the safe circle: {worst:.1f} > {radius}"
    return worst


def up(img, k):
    return img.resize((img.width * k, img.height * k), Image.Resampling.NEAREST)


def icon(em, k=8):
    bg = dot_background(GRID, GRID).convert("RGBA")
    bg.alpha_composite(em)
    return up(bg.convert("RGB"), k)


def maskable(em, size=512):
    """마스커블: 바탕은 4배, 그림은 3배로 가운데 (안전 원 지름 80% 안)."""
    bg = up(dot_background(GRID, GRID), size // GRID).convert("RGBA")
    big = up(em, 3)
    off = (size - big.width) // 2
    bg.alpha_composite(big, (off, off))
    return bg.convert("RGB")


def title_block(k_title, k_sub):
    """'배틀 가로세로' (금색 + 계단 그림자, 홈 제목과 같은 모양) 와 '낱말맞추기' (흰색)."""
    t, s = GLYPHS["TITLE"], GLYPHS["SUB"]
    tw, th = glyph_size(t, k_title)
    sw, sh = glyph_size(s, k_sub)
    pad = 2 * k_title
    gap = 5 * k_title
    w = max(tw, sw) + pad
    h = th + gap + sh + pad
    img = Image.new("RGBA", (w, h), CLEAR)
    tx = (w - pad - tw) // 2
    # 획이 1도트라 그림자는 두 겹만 (주황 1 + 남색 1) — 더 두꺼우면 글자가 뭉개진다
    blit(img, t, tx + 2 * k_title, 2 * k_title, NAVY, k_title)
    blit(img, t, tx + k_title, k_title, GOLD_DARK, k_title)
    blit(img, t, tx, 0, GOLD, k_title)
    sx = (w - pad - sw) // 2
    blit(img, s, sx + k_sub, th + gap + k_sub, NAVY, k_sub)
    blit(img, s, sx, th + gap, WHITE, k_sub)
    return img


def splash(w, h, em, k_icon, k_title, k_sub, dot_px):
    """점 바탕(dot_px 배) + 가운데 엠블럼 + 제목."""
    bg = up(dot_background(-(-w // dot_px), -(-h // dot_px)), dot_px).crop((0, 0, w, h)).convert("RGBA")
    big = up(em, k_icon)
    tb = title_block(k_title, k_sub)
    bb = big.getbbox()
    em_h = bb[3] - bb[1]
    gap = k_icon * 8
    y = (h - (em_h + gap + tb.height)) // 2
    bg.alpha_composite(big, ((w - big.width) // 2, y - bb[1]))
    bg.alpha_composite(tb, ((w - tb.width) // 2, y + em_h + gap))
    return bg.convert("RGB")


def main():
    em = emblem()
    worst = check_safe(em)
    assets = ROOT / "assets"
    res = ROOT / "resources"
    big = icon(em, 8)  # 1024
    big.save(res / "icon-only.png", optimize=True)
    up(em, 8).save(res / "icon-foreground.png", optimize=True)
    up(dot_background(GRID, GRID), 8).save(res / "icon-background.png", optimize=True)
    icon(em, 4).save(assets / "icon-512.png", optimize=True)
    big.resize((192, 192), Image.Resampling.LANCZOS).save(assets / "icon-192.png", optimize=True)
    big.resize((180, 180), Image.Resampling.LANCZOS).save(assets / "apple-touch-icon.png", optimize=True)
    # 파비콘은 작아서 바탕 여백을 덜어내고 그림 쪽만 (가운데 96×96 도트)
    fav = big.crop((16 * 8, 12 * 8, 112 * 8, 108 * 8)).resize((256, 256), Image.Resampling.LANCZOS)
    fav.save(ROOT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    maskable(em).save(assets / "icon-maskable-512.png", optimize=True)
    splash(1280, 1920, em, 8, 7, 5, 8).save(assets / "splash.png", optimize=True)
    splash(2732, 2732, em, 9, 10, 7, 9).save(res / "splash.png", optimize=True)
    print(f"pixel icons + splash written (emblem radius {worst:.1f}/64)")


if __name__ == "__main__":
    main()
