# 카톡·문자 링크 미리보기용 OG 썸네일을 만든다.
#
# 사용법
#   python3 tools/gen_og_thumb.py            -> assets/og-thumb.png (1200x630)
#
# 레트로 아케이드 느낌: 어두운 남색 배경 + 스캔라인 + 노란 포인트 + 7×7 보드 그래픽
import pathlib
import random

from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "og-thumb.png"

FONT_KR = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"
FONT_MONO = "/usr/share/fonts/pickle-hwp/NotoSansMonoCJKkr-Regular.otf"

BG = (15, 20, 28)
BG2 = (22, 30, 43)
AMBER = (245, 158, 11)
AMBER_SOFT = (251, 191, 36)
GREEN = (16, 185, 129)
BLUE = (59, 130, 246)
PURPLE = (139, 92, 246)
TEXT = (240, 244, 252)
MUTED = (141, 155, 176)
CELL = (34, 45, 63)
CELL_LINE = (51, 68, 94)

random.seed(20261207)

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)

# 세로 그라데이션
for y in range(H):
    t = y / H
    c = tuple(int(BG[i] + (BG2[i] - BG[i]) * t) for i in range(3))
    d.line([(0, y), (W, y)], fill=c)

# 흐린 격자
for x in range(0, W, 40):
    d.line([(x, 0), (x, H)], fill=(255, 255, 255, 6))
for y in range(0, H, 40):
    d.line([(0, y), (W, y)], fill=(255, 255, 255, 6))

# 왼쪽 위 노란 글로우
glow = Image.new("RGB", (W, H), (0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse([-260, -300, 620, 320], fill=(70, 45, 6))
from PIL import ImageFilter  # noqa: E402

glow = glow.filter(ImageFilter.GaussianBlur(120))
img = Image.blend(img, Image.composite(glow, img, glow.convert("L")), 0.55)
d = ImageDraw.Draw(img)

f_badge = ImageFont.truetype(FONT_KR, 34)
f_title = ImageFont.truetype(FONT_KR, 96)
f_sub = ImageFont.truetype(FONT_KR, 40)
f_small = ImageFont.truetype(FONT_KR, 26)
f_mono = ImageFont.truetype(FONT_MONO, 26)
f_cell = ImageFont.truetype(FONT_KR, 34)

# ---- 배지: ⚔ BATTLE ----
d.rounded_rectangle([72, 66, 320, 126], radius=30, fill=(245, 158, 11, 255))
d.text((98, 78), "◆ BATTLE", font=f_badge, fill=(20, 26, 36))

# ---- 제목 ----
d.text((72, 160), "배틀", font=f_title, fill=AMBER_SOFT, stroke_width=3, stroke_fill=AMBER)
d.text((72, 264), "가로세로", font=f_title, fill=TEXT, stroke_width=2, stroke_fill=(0, 0, 0))
d.text((72, 368), "낱말맞추기", font=f_title, fill=TEXT, stroke_width=2, stroke_fill=(0, 0, 0))

# ---- 부제 ----
d.text((76, 508), "뜻풀이 보고 단어를 먼저 맞히는 7×7 낱말 배틀", font=f_small, fill=MUTED)

# ---- 작은 칩 ----
chips = [("2~4명 실시간 대전", GREEN), ("링크만 누르면 참가", BLUE), ("무료", AMBER)]
cx = 76
for label, col in chips:
    tw = d.textlength(label, font=f_mono)
    box = [cx, 560, cx + tw + 34, 604]
    d.rounded_rectangle(box, radius=12, outline=col, width=2)
    d.text((cx + 17, 566), label, font=f_mono, fill=col)
    cx = box[2] + 12

# ---- 오른쪽: 7×7 보드 ----
N = 7
cell, gap = 62, 6
bw = N * cell + (N - 1) * gap
bx = W - bw - 96
by = (H - bw) // 2 - 14

# 보드 뒤 그림자/테두리
d.rounded_rectangle([bx - 18, by - 18, bx + bw + 18, by + bw + 18], radius=22, fill=(10, 14, 20), outline=(51, 68, 94), width=3)

letters = [
    ["배", "", "가", "", "", "단", ""],
    ["", "틀", "", "", "어", "", ""],
    ["낱", "", "말", "", "", "맞", ""],
    ["", "추", "", "기", "", "", ""],
    ["", "", "", "", "점", "", ""],
    ["", "수", "", "", "", "", ""],
    ["", "", "", "", "", "", ""],
]
# 맞힌 칸(노란/초록) 위치
won = {(0, 0), (0, 2), (1, 1), (2, 0), (2, 2), (2, 5), (3, 1), (3, 3), (4, 4)}
active = (3, 1)

for r in range(N):
    for c in range(N):
        x = bx + c * (cell + gap)
        y = by + r * (cell + gap)
        if (r, c) in won:
            fill = AMBER if (r, c) == active else (39, 50, 68)
            outline = AMBER if (r, c) == active else CELL_LINE
        else:
            fill = CELL
            outline = CELL_LINE
        d.rounded_rectangle([x, y, x + cell, y + cell], radius=10, fill=fill, outline=outline, width=2)
        ch = letters[r][c]
        if ch:
            col = (24, 28, 36) if (r, c) == active else TEXT
            tw = d.textlength(ch, font=f_cell)
            d.text((x + (cell - tw) / 2, y + 8), ch, font=f_cell, fill=col)

# 보드 위 작은 라벨
label = "BATTLE CROSS"
tw = d.textlength(label, font=f_mono)
d.text((bx + (bw - tw) / 2, by - 58), label, font=f_mono, fill=AMBER)

# ---- 스캔라인 ----
scan = Image.new("RGBA", (W, H), (0, 0, 0, 0))
sd = ImageDraw.Draw(scan)
for y in range(0, H, 4):
    sd.line([(0, y), (W, y)], fill=(0, 0, 0, 26))
img = Image.alpha_composite(img.convert("RGBA"), scan).convert("RGB")

# 가장자리 비네트
vign = Image.new("L", (W, H), 0)
vd = ImageDraw.Draw(vign)
vd.rectangle([0, 0, W, H], fill=255)
vd.rounded_rectangle([-160, -160, W + 160, H + 160], radius=260, fill=0)
vign = vign.filter(ImageFilter.GaussianBlur(90))
img = Image.composite(Image.new("RGB", (W, H), (0, 0, 0)), img, vign)

# 하단 얇은 노란 라인
d = ImageDraw.Draw(img)
d.rectangle([0, H - 8, W, H], fill=AMBER)

OUT.parent.mkdir(parents=True, exist_ok=True)
img.save(OUT, "PNG", optimize=True)
print("saved", OUT, img.size, OUT.stat().st_size, "bytes")
