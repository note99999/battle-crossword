# 카톡 피드(1:1 크롭)와 링크 미리보기(1200x630) 양쪽에서 안 잘리는 OG 카드를 만든다.
#
# 사용법
#   python3 tools/gen_og_card.py
#     -> assets/og-card-v2.png (1200x630)
#     -> assets/og-thumb.png   (같은 그림, 예전 링크 호환)
#     -> .tmp/og-card-v2-square.png (중앙 1:1 크롭 시뮬레이션, 검수용)
#     -> .tmp/og-card-v2-4x3.png    (중앙 4:3 크롭 시뮬레이션, 검수용)
#
# 설계 원칙
#   - 글자·로고·격자·배지는 모두 캔버스 중앙 600x600 안에만 둔다.
#   - 카드는 중앙 560x560 (사방 20px 여유) → 1:1 크롭에서도 테두리가 잘리지 않는다.
#   - 바깥(좌우 300px)은 그라데이션 + 흐린 격자 + 모서리 장식만 두어 크롭에서 잘려도 티가 안 난다.
import pathlib

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

W, H = 1200, 630
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_WIDE = ROOT / "assets" / "og-card-v2.png"
OUT_LEGACY = ROOT / "assets" / "og-thumb.png"
TMP = ROOT / ".tmp"

FONT_KR = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"
FONT_MONO = "/usr/share/fonts/pickle-hwp/NotoSansMonoCJKkr-Regular.otf"

BG_TOP = (8, 12, 19)
BG_BOT = (21, 31, 47)
PANEL_TOP = (26, 36, 53)
PANEL_BOT = (13, 19, 29)
AMBER = (245, 158, 11)
AMBER_LIGHT = (252, 196, 44)
AMBER_DEEP = (122, 72, 4)
GREEN = (52, 211, 153)
BLUE = (96, 165, 250)
TEXT = (243, 247, 253)
MUTED = (172, 185, 204)
CELL = (28, 38, 54)
CELL_SOLVED = (46, 61, 84)
CELL_LINE = (66, 85, 114)

SAFE = 600
SX = (W - SAFE) // 2
SY = (H - SAFE) // 2

CARD = 560
PX = (W - CARD) // 2  # 320
PY = (H - CARD) // 2  # 35
CX = PX + CARD / 2


def vgrad(size, top, bot):
    w, h = size
    img = Image.new("RGB", size, top)
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)))
    return img


def screen(base, top):
    return ImageChops.screen(base, top)


def glow(img, box, color, blur):
    layer = Image.new("RGB", img.size, (0, 0, 0))
    ImageDraw.Draw(layer).ellipse(box, fill=color)
    return screen(img, layer.filter(ImageFilter.GaussianBlur(blur)))


def spaced(d, xy, text, font, fill, spacing=0):
    """가운데 정렬 + 자간을 넣어 그린다."""
    widths = [d.textlength(ch, font=font) for ch in text]
    total = sum(widths) + spacing * (len(text) - 1)
    x = xy[0] - total / 2
    for ch, w in zip(text, widths):
        d.text((x, xy[1]), ch, font=font, fill=fill)
        x += w + spacing
    return total


def bold_text(d, xy, text, font, fill, outline):
    """Regular 폰트뿐이라 외곽선 + 같은 색 외곽선을 겹쳐 굵게 만든다."""
    d.text(xy, text, font=font, fill=fill, stroke_width=5, stroke_fill=outline)
    d.text(xy, text, font=font, fill=fill, stroke_width=2, stroke_fill=fill)


# ---------- 배경 ----------
img = vgrad((W, H), BG_TOP, BG_BOT)
img = glow(img, [W / 2 - 470, -380, W / 2 + 470, 350], (92, 58, 8), 150)
img = glow(img, [W - 580, H - 320, W + 260, H + 360], (12, 34, 92), 160)
img = glow(img, [-280, H - 280, 360, H + 320], (9, 28, 66), 150)

# 아주 옅은 대형 격자 + 가끔 켜진 칸 (아케이드 바닥 느낌)
tile = Image.new("RGBA", (W, H), (0, 0, 0, 0))
td = ImageDraw.Draw(tile)
step = 90
lit = {(0, 1), (3, 0), (6, 2), (9, 1), (11, 3), (2, 5), (8, 6), (12, 5)}
for gx in range(-1, 14):
    for gy in range(-1, 8):
        x, y = gx * step, gy * step
        box = [x + 6, y + 6, x + step - 14, y + step - 14]
        if (gx, gy) in lit:
            td.rounded_rectangle(box, radius=5, fill=(245, 158, 11, 12), outline=(245, 158, 11, 26), width=1)
        else:
            td.rounded_rectangle(box, radius=5, outline=(130, 165, 220, 20), width=1)
for x in range(0, W + 1, 30):
    td.line([(x, 0), (x, H)], fill=(120, 150, 200, 9))
for y in range(0, H + 1, 30):
    td.line([(0, y), (W, y)], fill=(120, 150, 200, 9))
img = Image.alpha_composite(img.convert("RGBA"), tile).convert("RGB")

# 모서리 브래킷 (1:1 크롭 밖 장식)
d = ImageDraw.Draw(img)
for cx, cy, dx, dy in [(26, 26, 1, 1), (W - 26, 26, -1, 1), (26, H - 26, 1, -1), (W - 26, H - 26, -1, -1)]:
    d.line([(cx, cy), (cx + dx * 48, cy)], fill=AMBER, width=2)
    d.line([(cx, cy), (cx, cy + dy * 48)], fill=AMBER, width=2)

# ---------- 스캔라인 · 비네트 (카드 위에 덮지 않고 배경에만) ----------
scan = Image.new("RGBA", (W, H), (0, 0, 0, 0))
sdw = ImageDraw.Draw(scan)
for y in range(0, H, 4):
    sdw.line([(0, y), (W, y)], fill=(0, 0, 0, 16))
img = Image.alpha_composite(img.convert("RGBA"), scan).convert("RGB")

vign = Image.new("L", (W, H), 0)
vd = ImageDraw.Draw(vign)
vd.rounded_rectangle([10, 8, W - 10, H - 8], radius=200, fill=255)
vign = vign.filter(ImageFilter.GaussianBlur(80))
img = Image.composite(Image.new("RGB", (W, H), (0, 0, 0)), img, vign.point(lambda v: 255 - int(v * 0.62)))

# ---------- 카드 ----------
# 카드 뒤 앰버 글로우
pg = Image.new("RGB", (W, H), (0, 0, 0))
ImageDraw.Draw(pg).rounded_rectangle([PX - 2, PY - 2, PX + CARD + 2, PY + CARD + 2], radius=46, fill=(112, 70, 9))
img = screen(img, pg.filter(ImageFilter.GaussianBlur(28)))
d = ImageDraw.Draw(img)

card = vgrad((CARD, CARD), PANEL_TOP, PANEL_BOT).convert("RGBA")
mask = Image.new("L", (CARD, CARD), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, CARD - 1, CARD - 1], radius=44, fill=255)
img.paste(card, (PX, PY), mask)
d = ImageDraw.Draw(img)

# 카드 안쪽 격자
inner = Image.new("RGBA", (W, H), (0, 0, 0, 0))
ig = ImageDraw.Draw(inner)
for x in range(PX + 30, PX + CARD - 20, 30):
    ig.line([(x, PY + 26), (x, PY + CARD - 26)], fill=(140, 175, 225, 10))
for y in range(PY + 30, PY + CARD - 20, 30):
    ig.line([(PX + 26, y), (PX + CARD - 26, y)], fill=(140, 175, 225, 10))
img = Image.alpha_composite(img.convert("RGBA"), inner).convert("RGB")

# 카드 상단 빛
top_light = Image.new("RGB", (W, H), (0, 0, 0))
ImageDraw.Draw(top_light).ellipse([CX - 300, PY - 220, CX + 300, PY + 130], fill=(52, 35, 7))
top_light = top_light.filter(ImageFilter.GaussianBlur(60))
tl_mask = Image.new("L", (W, H), 0)
ImageDraw.Draw(tl_mask).rounded_rectangle([PX, PY, PX + CARD, PY + CARD], radius=44, fill=255)
img = Image.composite(screen(img, top_light), img, tl_mask)

# 카드 왼쪽 위 은은한 하이라이트 (부드러운 원형)
shine = Image.new("L", (W, H), 0)
ImageDraw.Draw(shine).ellipse([PX - 60, PY - 90, PX + 300, PY + 190], fill=20)
shine = shine.filter(ImageFilter.GaussianBlur(50))
shine_mask = Image.new("L", (W, H), 0)
ImageDraw.Draw(shine_mask).rounded_rectangle([PX, PY, PX + CARD, PY + CARD], radius=44, fill=255)
shine = ImageChops.multiply(shine, shine_mask)
img = Image.composite(Image.new("RGB", (W, H), (255, 255, 255)), img, shine)

d = ImageDraw.Draw(img)
# 테두리: 앰버 라인 + 안쪽 하이라이트
d.rounded_rectangle([PX, PY, PX + CARD - 1, PY + CARD - 1], radius=44, outline=(214, 133, 12), width=2)
d.rounded_rectangle([PX + 4, PY + 4, PX + CARD - 5, PY + CARD - 5], radius=40, outline=(255, 255, 255, 20), width=1)
# 카드 안쪽 모서리 브래킷
for ox, oy, dx, dy in [(16, 16, 1, 1), (CARD - 16, 16, -1, 1), (16, CARD - 16, 1, -1), (CARD - 16, CARD - 16, -1, -1)]:
    d.line([(PX + ox, PY + oy), (PX + ox + dx * 26, PY + oy)], fill=(245, 158, 11, 120), width=2)
    d.line([(PX + ox, PY + oy), (PX + ox, PY + oy + dy * 26)], fill=(245, 158, 11, 120), width=2)

# ---------- 글꼴 ----------
f_label = ImageFont.truetype(FONT_MONO, 21)
f_title = ImageFont.truetype(FONT_KR, 70)
f_tag = ImageFont.truetype(FONT_KR, 21)
f_chip = ImageFont.truetype(FONT_KR, 17)
f_cell = ImageFont.truetype(FONT_KR, 29)

# ---------- 상단 라벨 ----------
spaced(d, (CX, PY + 36), "BATTLE CROSSWORD", f_label, AMBER, spacing=3.6)
d.line([(CX - 170, PY + 47), (CX - 122, PY + 47)], fill=(245, 158, 11), width=1)
d.line([(CX + 122, PY + 47), (CX + 170, PY + 47)], fill=(245, 158, 11), width=1)

# ---------- 타이틀 ----------
title_y = PY + 62
t1, t2 = "배틀", "가로세로"
w1 = d.textlength(t1, font=f_title)
w2 = d.textlength(t2, font=f_title)
gap = 18
tx = CX - (w1 + gap + w2) / 2
bold_text(d, (tx, title_y), t1, f_title, AMBER_LIGHT, (74, 42, 0))
bold_text(d, (tx + w1 + gap, title_y), t2, f_title, TEXT, (6, 9, 14))
d.rounded_rectangle([CX - 40, title_y + 96, CX + 40, title_y + 99], radius=2, fill=AMBER)

# ---------- 미니 7x7 격자 ----------
N = 7
cell, gap = 37, 4
bw = N * cell + (N - 1) * gap  # 289
bx = CX - bw / 2
by = PY + 172

# 격자 그림자
sh = Image.new("RGB", (W, H), (0, 0, 0))
ImageDraw.Draw(sh).rounded_rectangle([bx - 12, by - 10, bx + bw + 12, by + bw + 18], radius=20, fill=(0, 0, 0))
sh = sh.filter(ImageFilter.GaussianBlur(20)).convert("L")
img = Image.composite(Image.new("RGB", (W, H), (3, 5, 9)), img, sh.point(lambda v: int(v * 0.75)))
d = ImageDraw.Draw(img)

letters = {
    (0, 0): "배", (0, 2): "가", (0, 5): "단",
    (1, 1): "틀", (1, 4): "어",
    (2, 0): "낱", (2, 2): "말", (2, 5): "맞",
    (3, 1): "추", (3, 3): "기",
    (4, 4): "점",
    (5, 1): "수",
}
solved = {(0, 0), (1, 1), (2, 2), (5, 1)}
active = (3, 1)

for r in range(N):
    for c in range(N):
        x = bx + c * (cell + gap)
        y = by + r * (cell + gap)
        ch = letters.get((r, c))
        if (r, c) == active:
            fill, outline, ow = AMBER, AMBER_LIGHT, 2
        elif ch is None:
            fill, outline, ow = (21, 29, 42), (38, 51, 70), 1
        elif (r, c) in solved:
            fill, outline, ow = CELL_SOLVED, (92, 118, 154), 1
        else:
            fill, outline, ow = CELL, CELL_LINE, 1
        d.rounded_rectangle([x, y, x + cell, y + cell], radius=7, fill=fill, outline=outline, width=ow)
        if ch:
            col = (28, 32, 40) if (r, c) == active else (AMBER_LIGHT if (r, c) in solved else TEXT)
            d.text((x + cell / 2, y + cell / 2 - 1), ch, font=f_cell, fill=col, anchor="mm")

# 활성 칸 글로우
ag = Image.new("RGB", (W, H), (0, 0, 0))
ax = bx + 1 * (cell + gap) + cell / 2
ay = by + 3 * (cell + gap) + cell / 2
ImageDraw.Draw(ag).ellipse([ax - 52, ay - 52, ax + 52, ay + 52], fill=(130, 78, 12))
img = screen(img, ag.filter(ImageFilter.GaussianBlur(24)))
d = ImageDraw.Draw(img)

# ---------- 태그라인 ----------
d.text((CX, PY + 475), "뜻풀이를 보고 단어를 먼저 맞히는", font=f_tag, fill=MUTED, anchor="mm")

# ---------- 칩 ----------
chips = [("2~4명 실시간 대전", GREEN), ("링크만 누르면 참가", BLUE), ("무료", AMBER_LIGHT)]
pad_x, chip_h, chip_gap = 15, 33, 10
widths = [d.textlength(t, font=f_chip) + pad_x * 2 for t, _ in chips]
total_w = sum(widths) + chip_gap * (len(chips) - 1)
cx0 = CX - total_w / 2
cy0 = PY + 497
for (label, color), cw in zip(chips, widths):
    d.rounded_rectangle([cx0, cy0, cx0 + cw, cy0 + chip_h], radius=chip_h / 2,
                        fill=(color[0] // 8, color[1] // 8, color[2] // 8), outline=color, width=1)
    d.text((cx0 + cw / 2, cy0 + chip_h / 2 - 1), label, font=f_chip, fill=color, anchor="mm")
    cx0 += cw + chip_gap

# ---------- 양옆 세로 라벨 (와이드 미리보기 장식, 1:1 크롭 밖) ----------
def side_label(x, text, color):
    probe = ImageFont.truetype(FONT_MONO, 15)
    meas = ImageDraw.Draw(img)
    widths = [meas.textlength(ch, font=probe) for ch in text]
    strip = Image.new("RGBA", (int(sum(widths) + 6 * (len(text) - 1)) + 12, 26), (0, 0, 0, 0))
    sd = ImageDraw.Draw(strip)
    xx = 6
    for ch, cw in zip(text, widths):
        sd.text((xx, 4), ch, font=probe, fill=color)
        xx += cw + 6
    strip = strip.rotate(90, expand=True)
    img.paste(strip, (int(x - strip.width / 2), int(H / 2 - strip.height / 2)), strip)


side_label(240, "REALTIME WORD BATTLE", (150, 118, 58, 230))
side_label(960, "2~4 PLAYERS", (150, 118, 58, 230))


OUT_WIDE.parent.mkdir(parents=True, exist_ok=True)
img.save(OUT_WIDE, "PNG", optimize=True)
img.save(OUT_LEGACY, "PNG", optimize=True)

TMP.mkdir(parents=True, exist_ok=True)
img.crop((SX, SY, SX + SAFE, SY + SAFE)).save(TMP / "og-card-v2-square.png", "PNG")
crop_w = int(H * 4 / 3)
x0 = (W - crop_w) // 2
img.crop((x0, 0, x0 + crop_w, H)).save(TMP / "og-card-v2-4x3.png", "PNG")

print("saved", OUT_WIDE, img.size, OUT_WIDE.stat().st_size, "bytes")
print("saved", OUT_LEGACY)
print("crop 1:1 ->", TMP / "og-card-v2-square.png")
print("crop 4:3 ->", TMP / "og-card-v2-4x3.png")
