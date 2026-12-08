# 카톡 피드·링크 미리보기(1200×630) OG 카드를 만든다. — 토스 스타일 v4
#
# 사용법
#   python3 tools/gen_og_card.py
#     -> assets/og-card-v4.png      (1200×630, 카톡·OG 표준 · 지금 쓰는 파일)
#     -> assets/og-card-v3.png      (같은 그림, 이미 공유된 링크 호환)
#     -> assets/og-card-v2.png      (같은 그림, 이미 공유된 링크 호환)
#     -> assets/og-thumb.png        (같은 그림, 예전 파일명 호환)
#     -> .tmp/og-card-v4-square.png (중앙 1:1 크롭 검수본)
#     -> .tmp/og-card-v4-4x3.png    (중앙 4:3 크롭 검수본)
#
# 디자인 (토스 / 토스 미니앱 UI 느낌)
#   - 배경: 토스 라이트 그레이 #F2F4F6 단색. 그라데이션·글로우·질감 없음.
#   - 왼쪽: 라벨 필(#E8F3FF 바탕 + #3182F6 글자) · 제목 "배틀 가로세로"(#191F28)
#           · 부제 "친구랑 1분 만에 한 판 붙기"(#6B7684). 두 줄로 끝낸다.
#   - 오른쪽: 둥근 흰 카드(radius 32, 아주 옅은 소프트 그림자) 안의 4×4 미니 가로세로.
#             빈 칸 #F2F4F6, 내 낱말 토스 블루 #3182F6(흰 글자),
#             상대 낱말 연한 블루 #E8F3FF(#1B64DA 글자) — 이 2톤만 쓴다.
#   어두운 네이비 배경·빛번짐·노란 액센트 막대·원색(빨강/노랑) 블록은 쓰지 않는다.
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
OUT_V4 = ROOT / "assets" / "og-card-v4.png"
OUT_V3 = ROOT / "assets" / "og-card-v3.png"  # 이미 카톡에 뿌려진 링크도 새 그림이 되게 같이 갱신
OUT_V2 = ROOT / "assets" / "og-card-v2.png"  # 위와 같은 이유
OUT_LEGACY = ROOT / "assets" / "og-thumb.png"
TMP = ROOT / ".tmp"
FONT_DIR = ROOT / ".tmp" / "fonts"

PRETENDARD_URL = (
    "https://raw.githubusercontent.com/orioncactus/pretendard/main/packages/pretendard/dist/public/static/"
)

# ---------- 토스 팔레트 ----------
BG = (242, 244, 246)       # #F2F4F6  토스 라이트 그레이
WHITE = (255, 255, 255)
INK = (25, 31, 40)         # #191F28  진한 차콜
SUB = (107, 118, 132)      # #6B7684  차분한 그레이
BLUE = (49, 130, 246)      # #3182F6  토스 블루
BLUE_SOFT = (232, 243, 255)  # #E8F3FF
BLUE_DEEP = (27, 100, 218)   # #1B64DA
CELL_EMPTY = (242, 244, 246)  # #F2F4F6  빈 칸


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


# ---------- 글자 (자간 지정) ----------
def text_width(text, font, tracking=0.0):
    """자간(tracking, 2배 좌표 px)을 반영한 글자 폭."""
    total = 0.0
    for i, ch in enumerate(text):
        total += font.getlength(ch)
        if i < len(text) - 1:
            total += tracking
    return total


def draw_text(d, xy, text, font, fill, tracking=0.0, anchor="ls"):
    """한 글자씩 그려 자간을 맞춘다. anchor 는 세로 기준(y)만 쓴다: ls=왼쪽+베이스라인."""
    x, y = xy
    if anchor == "ms":
        x -= text_width(text, font, tracking) / 2
    for i, ch in enumerate(text):
        d.text((x, y), ch, font=font, fill=fill, anchor="ls")
        x += font.getlength(ch) + (tracking if i < len(text) - 1 else 0)


def fit_font(weight, text, max_width, start, min_size=24, tracking_ratio=0.0):
    """max_width 안에 들어가는 가장 큰 크기. 자간 음수로 눌러 찌그러뜨리지 않는다."""
    size = start
    while size > min_size:
        f = load_font(weight, size)
        if text_width(text, f, tracking_ratio * sp(size)) <= max_width:
            return f, size
        size -= 1
    f = load_font(weight, min_size)
    return f, min_size


# ---------- 그리기 도구 ----------
def soft_shadow(img, box, radius, blur, offset_y, alpha):
    """토스식 아주 옅은 그림자: 아래로 살짝, 넓게 번지게."""
    layer = Image.new("L", img.size, 0)
    x0, y0, x1, y1 = box
    ImageDraw.Draw(layer).rounded_rectangle(
        [x0, y0 + offset_y, x1, y1 + offset_y], radius=radius, fill=alpha
    )
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    return Image.composite(Image.new("RGB", img.size, (17, 24, 39)), img, layer)


def cell(d, x, y, size, radius, fill):
    d.rounded_rectangle([x, y, x + size, y + size], radius=radius, fill=fill)


# ---------- 배경 ----------
img = Image.new("RGB", (W * SS, H * SS), BG)

# ---------- 오른쪽: 둥근 흰 카드 ----------
CARD_W, CARD_H = 452, 452
CARD_X = W - 78 - CARD_W          # 670
CARD_Y = (H - CARD_H) // 2        # 89
CARD_R = 32

card_box = (sp(CARD_X), sp(CARD_Y), sp(CARD_X + CARD_W), sp(CARD_Y + CARD_H))
img = soft_shadow(img, card_box, sp(CARD_R), sp(W // 64), sp(10), 20)
d = ImageDraw.Draw(img)
d.rounded_rectangle(card_box, radius=sp(CARD_R), fill=WHITE)

# ---------- 오른쪽: 4×4 미니 가로세로 ----------
N = 4
GRID = 372                     # 판 전체 폭
GAP = 12
TILE = (GRID - GAP * (N - 1)) // N   # 84
GRID_X = CARD_X + (CARD_W - GRID) // 2
GRID_Y = CARD_Y + (CARD_H - GRID) // 2
RAD = 18

# 주인: M=내 낱말(토스 블루), O=상대 낱말(연한 블루). None=빈 칸
#  가로 "가로세로"(내 것) / 그 아래 "배틀"(상대 것) — 낱말은 색마다 한 덩어리로 끝낸다
BOARD_CELLS = {
    (0, 0): ("가", "M"),
    (0, 1): ("로", "M"),
    (0, 2): ("세", "M"),
    (0, 3): ("로", "M"),
    (2, 1): ("배", "O"),
    (2, 2): ("틀", "O"),
}
STYLE = {
    "M": (BLUE, WHITE),
    "O": (BLUE_SOFT, BLUE_DEEP),
}
f_cell = load_font("bold", 44)

ts = sp(TILE)
gx, gy = sp(GRID_X), sp(GRID_Y)
gap, rad = sp(GAP), sp(RAD)
for r in range(N):
    for c in range(N):
        x = gx + c * (ts + gap)
        y = gy + r * (ts + gap)
        info = BOARD_CELLS.get((r, c))
        if not info:
            cell(d, x, y, ts, rad, CELL_EMPTY)
            continue
        ch, owner = info
        fill, ink = STYLE[owner]
        cell(d, x, y, ts, rad, fill)
        d.text((x + ts / 2, y + ts / 2 + sp(2)), ch, font=f_cell, fill=ink, anchor="mm")

# ---------- 왼쪽: 라벨 필 · 제목 · 부제 ----------
LEFT = 88
COL_W = CARD_X - 46 - LEFT          # 536

f_label = load_font("bold", 21)
LABEL = "실시간 낱말 대결"
pill_h = 46
pill_pad = 22
pill_w = text_width(LABEL, f_label) / SS + pill_pad * 2

f_title, title_size = fit_font("bold", "배틀 가로세로", sp(COL_W), sp(82), min_size=56, tracking_ratio=-0.008)
TITLE_TRACK = -0.008 * sp(title_size)
f_sub = load_font("bold", 26)

# 세 덩어리 높이를 재서 세로 가운데 정렬
GAP_PILL = 30
GAP_TITLE = 30
SUB_SIZE = 26
block_h = pill_h + GAP_PILL + title_size * 0.95 + GAP_TITLE + SUB_SIZE * 1.25
top = (H - block_h) / 2 + 8  # 카드 쪽 무게가 조금 더 잴어 왼쪽 글은 살짝 내린다(광학 중심)

d.rounded_rectangle(
    [sp(LEFT), sp(top), sp(LEFT + pill_w), sp(top + pill_h)],
    radius=sp(pill_h / 2), fill=BLUE_SOFT,
)
draw_text(d, (sp(LEFT) + sp(pill_pad), sp(top + pill_h / 2 + 8)), LABEL, f_label, BLUE, tracking=-0.01 * sp(21))

title_base = top + pill_h + GAP_PILL + title_size * 0.86
draw_text(d, (sp(LEFT), sp(title_base)), "배틀 가로세로", f_title, INK, tracking=TITLE_TRACK)

sub_base = title_base + GAP_TITLE + SUB_SIZE * 0.98
draw_text(d, (sp(LEFT), sp(sub_base)), "친구랑 1분 만에 한 판 붙기", f_sub, SUB, tracking=-0.01 * sp(SUB_SIZE))

# ---------- 저장 ----------
final = img.resize((W, H), Image.LANCZOS)
OUT_V4.parent.mkdir(parents=True, exist_ok=True)
for path in (OUT_V4, OUT_V3, OUT_V2, OUT_LEGACY):
    final.save(path, "PNG", optimize=True)

TMP.mkdir(parents=True, exist_ok=True)
side = min(W, H)
final.crop(((W - side) // 2, (H - side) // 2, (W + side) // 2, (H + side) // 2)).save(
    TMP / "og-card-v4-square.png", "PNG")
crop_w = int(H * 4 / 3)
x0 = (W - crop_w) // 2
final.crop((x0, 0, x0 + crop_w, H)).save(TMP / "og-card-v4-4x3.png", "PNG")

print("saved", OUT_V4.relative_to(ROOT), final.size, OUT_V4.stat().st_size, "bytes")
for path in (OUT_V3, OUT_V2, OUT_LEGACY):
    print("saved", path.relative_to(ROOT))
print("crop 1:1 ->", (TMP / "og-card-v4-square.png").relative_to(ROOT))
print("crop 4:3 ->", (TMP / "og-card-v4-4x3.png").relative_to(ROOT))
