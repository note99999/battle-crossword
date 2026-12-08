# 카톡 피드·링크 미리보기(1200×630) OG 카드를 만든다.
#
# 사용법
#   python3 tools/gen_og_card.py
#     -> assets/og-card-v3.png      (1200×630, 카톡·OG 표준 · 지금 쓰는 파일)
#     -> assets/og-card-v2.png      (같은 그림, 이미 공유된 링크 호환)
#     -> assets/og-thumb.png        (같은 그림, 예전 파일명 호환)
#     -> .tmp/og-card-v2-square.png (중앙 1:1 크롭 검수본)
#     -> .tmp/og-card-v2-4x3.png    (중앙 4:3 크롭 검수본)
#
# 디자인
#   실제 모바일 게임 앱의 공식 공유 카드처럼 UI만으로 정리한다.
#   - 배경: 딥 네이비 그라데이션(#0F172A→#1E293B) + 은은한 블루/앰버 빛
#   - 왼쪽: "배틀 가로세로" 워드마크(실제 한글 고딕 볼드) + 부제 "1분 실시간 낱말 대결"
#   - 오른쪽: 게임 화면과 같은 둥근 타일 5×5 판 (내 칸=블루, 상대=레드, 입력 중=앰버)
#   금색 테두리·글로우 장식·영문 대문자 라벨·스캔라인 같은 아케이드 장식은 쓰지 않는다.
#
# 폰트
#   실제 볼드 한글 고딕이 필요하다. 아래 순서로 찾고, 없으면 내려받아 .tmp/fonts 에 캐시한다.
#     1) 환경변수 BCW_FONT_BLACK / BCW_FONT_BOLD
#     2) tools/fonts/*.otf|ttf (직접 넣어 둔 경우: 이름에 black/extrabold, bold 가 들어간 파일)
#     3) .tmp/fonts 캐시
#     4) 내려받기 (Pretendard Black·Bold, SIL OFL 1.1)
#     5) 맥/윈도 기본 고딕 볼드 (Apple SD Gothic Neo Bold, Malgun Gothic Bold)
import os
import pathlib
import sys
import urllib.request

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1200, 630
SS = 2  # 2배로 그려 줄여서 테두리·글자 가장자리를 매끄럽게
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_WIDE = ROOT / "assets" / "og-card-v3.png"
OUT_V2 = ROOT / "assets" / "og-card-v2.png"  # 이미 카톡에 뿌려진 링크도 새 그림이 되게 같이 갱신
OUT_LEGACY = ROOT / "assets" / "og-thumb.png"
TMP = ROOT / ".tmp"
FONT_DIR = ROOT / ".tmp" / "fonts"

PRETENDARD_URL = (
    "https://raw.githubusercontent.com/orioncactus/pretendard/main/packages/pretendard/dist/public/static/"
)

# ---------- 색 ----------
BG_TOP = (15, 23, 42)  # #0F172A
BG_BOT = (30, 41, 59)  # #1E293B
TEXT = (248, 250, 252)  # #F8FAFC
MUTED = (148, 163, 184)  # #94A3B8
MUTED_DIM = (125, 139, 163)
ACCENT = (245, 158, 11)  # #F59E0B
BLUE = (59, 130, 246)  # #3B82F6
RED = (239, 68, 68)  # #EF4444
TILE = (27, 36, 54)  # 빈 칸
TILE_LINE = (47, 62, 86)  # 빈 칸 테두리


def sp(v):
    """좌표·크기를 2배 좌표로."""
    return int(round(v * SS))


# ---------- 폰트 ----------
def _candidates(weight):
    env = os.environ.get(f"BCW_FONT_{weight.upper()}")
    if env:
        yield pathlib.Path(env)
    local = ROOT / "tools" / "fonts"
    if local.is_dir():
        keys = ("black", "extrabold", "extra-bold", "heavy") if weight == "black" else ("bold", "semibold", "semi-bold")
        for p in sorted(local.iterdir()):
            if p.suffix.lower() in (".otf", ".ttf") and any(k in p.name.lower() for k in keys):
                yield p
    for p in (FONT_DIR / f"Pretendard-{'Black' if weight == 'black' else 'Bold'}.otf",
              FONT_DIR / f"Pretendard-{'Black' if weight == 'black' else 'Bold'}.ttf"):
        if p.exists():
            yield p
    # 맥 기본 고딕 볼드 — 파일 하나에 여러 굵기가 들어 있어 인덱스로 고른다
    mac = pathlib.Path("/System/Library/Fonts/AppleSDGothicNeo.ttc")
    if mac.exists():
        yield mac
    win = pathlib.Path("C:/Windows/Fonts/malgunbd.ttf")
    if win.exists():
        yield win


def _download(name):
    FONT_DIR.mkdir(parents=True, exist_ok=True)
    dest = FONT_DIR / name
    if dest.exists() and dest.stat().st_size > 100_000:
        return dest
    url = PRETENDARD_URL + name
    print(f"[폰트] 내려받는 중 {url}")
    with urllib.request.urlopen(url, timeout=60) as r, open(dest, "wb") as f:
        f.write(r.read())
    return dest


def load_font(weight, size):
    """weight: black | bold. 실제 볼드 파일을 쓴다(가짜 볼드 금지)."""
    name = f"Pretendard-{'Black' if weight == 'black' else 'Bold'}.otf"
    for path in _candidates(weight):
        try:
            if path.suffix.lower() == ".ttc":
                # Apple SD Gothic Neo: 0 Regular, 2 Bold 근처. 굵은 쪽을 고른다
                for idx in (2, 3, 1, 0):
                    try:
                        return ImageFont.truetype(str(path), sp(size), index=idx)
                    except OSError:
                        continue
                continue
            return ImageFont.truetype(str(path), sp(size))
        except OSError:
            continue
    try:
        return ImageFont.truetype(str(_download(name)), sp(size))
    except Exception as e:  # pragma: no cover
        sys.exit(
            "볼드 한글 폰트를 찾지 못했습니다. Pretendard 볼드 파일을 tools/fonts/ 에 넣거나 "
            f"네트워크를 열어 주세요. ({e})"
        )


# ---------- 그리기 도구 ----------
def vgrad(size, top, bot):
    w, h = size
    img = Image.new("RGB", size, top)
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)))
    return img


def radial_glow(img, cx, cy, radius, color, alpha):
    """아주 옅은 빛 번짐. 장식이 아니라 배경 깊이용."""
    layer = Image.new("L", img.size, 0)
    steps = 28
    for i in range(steps, 0, -1):
        r = radius * i / steps
        a = int(alpha * (1 - i / steps) ** 1.6)
        ImageDraw.Draw(layer).ellipse([cx - r, cy - r, cx + r, cy + r], fill=a)
    layer = layer.filter(ImageFilter.GaussianBlur(sp(radius) * 0.06))
    tint = Image.new("RGB", img.size, color)
    return Image.composite(tint, img, layer)


def draw_tile(d, x, y, size, radius, fill, line, width=0):
    d.rounded_rectangle([x, y, x + size, y + size], radius=radius, fill=fill, outline=line, width=width)


def fit_font(weight, text, max_width, start, min_size=24):
    """max_width 안에 들어가는 가장 큰 크기. 자간 음수로 눌러 찌그러뜨리지 않는다."""
    size = start
    while size > min_size:
        f = load_font(weight, size)
        if d_probe.textlength(text, font=f) <= max_width:
            return f, size
        size -= 1
    return load_font(weight, min_size), min_size


# ---------- 배경 ----------
img = vgrad((W * SS, H * SS), BG_TOP, BG_BOT)
img = radial_glow(img, sp(980), sp(300), sp(430), (37, 99, 235), 46)   # 판 뒤 블루
img = radial_glow(img, sp(90), sp(640), sp(330), (245, 158, 11), 16)   # 왼쪽 아래 앰버

d = ImageDraw.Draw(img)

# ---------- 왼쪽: 워드마크 ----------
LEFT = 84
COL_W = 560  # 워드마크가 들어갈 폭 (오른쪽 판과 겹치지 않게)

d_probe = ImageDraw.Draw(Image.new("RGB", (10, 10)))
f_title, title_size = fit_font("black", "배틀 가로세로", sp(COL_W), sp(104), min_size=64)
f_sub = load_font("bold", 33)
f_info = load_font("bold", 23)

title_h = sp(title_size) * 1.0
sub_y = 0
# 세 줄 묶음의 높이를 재서 세로 가운데 정렬
ACCENT_H = sp(7)
ACCENT_W = sp(62)
GAP_ACCENT = sp(30)
GAP_SUB = sp(26)
GAP_INFO = sp(20)
title_top = sp(230)
sub_top = title_top + sp(title_size * 0.92) + GAP_SUB
info_top = sub_top + sp(33 * 1.15) + GAP_INFO

acc_y = title_top - GAP_ACCENT - ACCENT_H
d.rounded_rectangle([sp(LEFT), acc_y, sp(LEFT) + ACCENT_W, acc_y + ACCENT_H], radius=ACCENT_H / 2, fill=ACCENT)

# 워드마크: 흰색 한 덩어리. (금색 테두리·외곽선 없음)
d.text((sp(LEFT), title_top), "배틀 가로세로", font=f_title, fill=TEXT)

# 부제
d.text((sp(LEFT), sub_top), "1분 실시간 낱말 대결", font=f_sub, fill=MUTED)

# 한 줄 안내
d.text((sp(LEFT), info_top), "친구랑 2~4명 · 링크만 누르면 바로 시작", font=f_info, fill=MUTED_DIM)

# ---------- 오른쪽: 5×5 미니 판 ----------
N = 5
TILE_SIZE = 90
GAP = 10
BOARD = N * TILE_SIZE + (N - 1) * GAP  # 490
BX = 1200 - 42 - BOARD  # 오른쪽 여백 42
BY = (630 - BOARD) // 2
RADIUS = 20

bx, by = sp(BX), sp(BY)
ts, gap, rad = sp(TILE_SIZE), sp(GAP), sp(RADIUS)

# 판 그림자 (아주 옅게)
shadow = Image.new("L", img.size, 0)
ImageDraw.Draw(shadow).rounded_rectangle(
    [bx - sp(10), by - sp(6), bx + sp(BOARD) + sp(10), by + sp(BOARD) + sp(16)], radius=rad, fill=70
)
shadow = shadow.filter(ImageFilter.GaussianBlur(sp(22)))
img = Image.composite(Image.new("RGB", img.size, (5, 9, 16)), img, shadow)
d = ImageDraw.Draw(img)

# 글자·주인: 내 칸 B, 상대 R, 입력 중 A, 빈 칸 None
# 낱말 / 판정 / 답변 / 화가 가로세로로 이어지고, 말판·정답·변화가 세로로 엇갈린다
BOARD_CELLS = {
    (0, 0): ("낱", "B"),
    (0, 1): ("말", "B"),
    (1, 1): ("판", "B"),
    (1, 2): ("정", "R"),
    (2, 2): ("답", "A"),
    (2, 3): ("변", "R"),
    (3, 3): ("화", "R"),
    (3, 4): ("가", "B"),
}
FILL = {
    "B": (BLUE, (37, 99, 235)),
    "R": (RED, (220, 38, 38)),
    "A": (ACCENT, (217, 119, 6)),
}
f_cell = load_font("black", 46)

d = ImageDraw.Draw(img)

for r in range(N):
    for c in range(N):
        x = bx + c * (ts + gap)
        y = by + r * (ts + gap)
        cell = BOARD_CELLS.get((r, c))
        if not cell:
            draw_tile(d, x, y, ts, rad, TILE, TILE_LINE, width=SS)
            continue
        ch, owner = cell
        fill, line = FILL[owner]
        draw_tile(d, x, y, ts, rad, fill, line, width=SS * 2)
        ink = (15, 23, 42) if owner == "A" else (255, 255, 255)
        d.text((x + ts / 2, y + ts / 2 + sp(1)), ch, font=f_cell, fill=ink, anchor="mm")

# ---------- 저장 ----------
final = img.resize((W, H), Image.LANCZOS)
OUT_WIDE.parent.mkdir(parents=True, exist_ok=True)
final.save(OUT_WIDE, "PNG", optimize=True)
final.save(OUT_V2, "PNG", optimize=True)
final.save(OUT_LEGACY, "PNG", optimize=True)

TMP.mkdir(parents=True, exist_ok=True)
side = min(W, H)
final.crop(((W - side) // 2, (H - side) // 2, (W + side) // 2, (H + side) // 2)).save(
    TMP / "og-card-v2-square.png", "PNG")
crop_w = int(H * 4 / 3)
x0 = (W - crop_w) // 2
final.crop((x0, 0, x0 + crop_w, H)).save(TMP / "og-card-v2-4x3.png", "PNG")

print("saved", OUT_WIDE.relative_to(ROOT), final.size, OUT_WIDE.stat().st_size, "bytes")
print("saved", OUT_V2.relative_to(ROOT))
print("saved", OUT_LEGACY.relative_to(ROOT))
print("crop 1:1 ->", (TMP / "og-card-v2-square.png").relative_to(ROOT))
print("crop 4:3 ->", (TMP / "og-card-v2-4x3.png").relative_to(ROOT))
