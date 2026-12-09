"""
배틀 가로세로 PWA·Android·iOS 앱 아이콘 및 스플래시 생성기 (토스 스타일 2D 플랫).

생성 파일:
  assets/icon-512.png            PWA·스토어 아이콘 (512×512)
  assets/icon-192.png            PWA 아이콘 (192×192)
  assets/icon-maskable-512.png   Android 어댑티브 마스크용(안전 영역 안 배치, 512×512)
  assets/apple-touch-icon.png    iOS 홈 화면 아이콘 (180×180, 불투명 RGB)
  assets/splash.png              앱 시작 화면 (1280×1920)
  resources/icon-only.png        안드로이드 앱 아이콘 원본 (1024×1024) — npm run icons 가 mipmap 으로 바꾼다
  resources/icon-foreground.png  어댑티브 아이콘 앞면 (1024×1024, 투명 바탕, 타일은 가운데 안전 영역 안)
  resources/icon-background.png  어댑티브 아이콘 뒷면 (1024×1024, 흰색)
  resources/splash.png           안드로이드 스플래시 원본 (2732×2732, 가운데만 보이게 잘린다)
"""
import pathlib
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT_BLACK = ROOT / ".tmp" / "fonts" / "Pretendard-Black.otf"
FONT_BOLD = ROOT / ".tmp" / "fonts" / "Pretendard-Bold.otf"
if not FONT_BLACK.exists():
    FONT_BLACK = pathlib.Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc")
if not FONT_BOLD.exists():
    FONT_BOLD = FONT_BLACK

BG_WHITE = (255, 255, 255)
BG_GRAY = (242, 244, 246)
TOSS_BLUE = (49, 130, 246)
SOFT_BLUE = (232, 243, 255)
DEEP_BLUE = (27, 100, 218)
TEXT_DARK = (25, 31, 40)
TEXT_SUB = (107, 118, 132)


def draw_tiles(draw, box_x, box_y, box_size, ss=1):
    """2×2 플랫 가로세로 타일('배틀 / 가로')을 지정 사각형 안에 그린다."""
    gap = box_size * 0.065
    cell = (box_size - gap) / 2
    radius = cell * 0.22
    f = ImageFont.truetype(str(FONT_BLACK), int(cell * 0.56))
    tiles = [
        [("배", TOSS_BLUE, BG_WHITE), ("틀", TOSS_BLUE, BG_WHITE)],
        [("가", SOFT_BLUE, DEEP_BLUE), ("로", SOFT_BLUE, DEEP_BLUE)],
    ]
    for r in range(2):
        for c in range(2):
            ch, bg, fg = tiles[r][c]
            x0 = box_x + c * (cell + gap)
            y0 = box_y + r * (cell + gap)
            x1 = x0 + cell
            y1 = y0 + cell
            draw.rounded_rectangle([x0, y0, x1, y1], radius=radius, fill=bg)
            bb = draw.textbbox((0, 0), ch, font=f)
            tw, th = bb[2] - bb[0], bb[3] - bb[1]
            tx = x0 + (cell - tw) / 2 - bb[0]
            ty = y0 + (cell - th) / 2 - bb[1]
            draw.text((tx, ty), ch, font=f, fill=fg)


def render_icon(size, maskable=False):
    ss = 2
    s = size * ss
    img = Image.new("RGB", (s, s), BG_WHITE)
    draw = ImageDraw.Draw(img)
    pad = s * (0.20 if maskable else 0.14)
    draw_tiles(draw, pad, pad, s - pad * 2, ss=ss)
    return img.resize((size, size), Image.Resampling.LANCZOS)


def render_splash(w=1280, h=1920):
    img = Image.new("RGB", (w, h), BG_WHITE)
    draw = ImageDraw.Draw(img)

    tile_box = 360
    bx = (w - tile_box) / 2
    by = h * 0.34
    draw_tiles(draw, bx, by, tile_box)

    f_title = ImageFont.truetype(str(FONT_BLACK), 86)
    title = "배틀 가로세로"
    bb = draw.textbbox((0, 0), title, font=f_title)
    tw = bb[2] - bb[0]
    draw.text(((w - tw) / 2 - bb[0], by + tile_box + 76 - bb[1]), title, font=f_title, fill=TEXT_DARK)

    f_sub = ImageFont.truetype(str(FONT_BOLD), 42)
    sub = "친구와 3분 만에 한 판 붙기"
    bb2 = draw.textbbox((0, 0), sub, font=f_sub)
    sw = bb2[2] - bb2[0]
    draw.text(((w - sw) / 2 - bb2[0], by + tile_box + 188 - bb2[1]), sub, font=f_sub, fill=TEXT_SUB)
    return img


def render_foreground(size=1024):
    """어댑티브 아이콘 앞면: 투명 바탕에 타일만. @capacitor/assets 가 16.7% 안쪽으로 한 번 더 줄이므로(안전 영역) 여백은 15%만 둔다."""
    ss = 2
    s = size * ss
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    pad = s * 0.15
    draw_tiles(draw, pad, pad, s - pad * 2, ss=ss)
    return img.resize((size, size), Image.Resampling.LANCZOS)


def render_square_splash(size=2732):
    """정사각 스플래시: 세로 스플래시를 가운데에 놓는다 (폰에서는 CENTER_CROP 으로 양옆이 잘린다)."""
    img = Image.new("RGB", (size, size), BG_WHITE)
    tall = render_splash(1280, 1920)
    scale = size / 1920 * 0.85
    tall = tall.resize((int(1280 * scale), int(1920 * scale)), Image.Resampling.LANCZOS)
    img.paste(tall, ((size - tall.width) // 2, (size - tall.height) // 2))
    return img


def main():
    assets = ROOT / "assets"
    render_icon(512).save(assets / "icon-512.png", "PNG", optimize=True)
    render_icon(192).save(assets / "icon-192.png", "PNG", optimize=True)
    render_icon(512, maskable=True).save(assets / "icon-maskable-512.png", "PNG", optimize=True)
    render_icon(180).save(assets / "apple-touch-icon.png", "PNG", optimize=True)
    render_splash(1280, 1920).save(assets / "splash.png", "PNG", optimize=True)
    res = ROOT / "resources"
    render_icon(1024).save(res / "icon-only.png", "PNG", optimize=True)
    render_foreground(1024).save(res / "icon-foreground.png", "PNG", optimize=True)
    Image.new("RGB", (1024, 1024), BG_WHITE).save(res / "icon-background.png", "PNG", optimize=True)
    render_square_splash(2732).save(res / "splash.png", "PNG", optimize=True)
    print("Generated Toss-style icons & splash in", assets, "and", res)


if __name__ == "__main__":
    main()
