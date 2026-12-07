# 앱 아이콘 · 스플래시 · 파비콘 · PWA 아이콘 · Capacitor 리소스를 한 번에 만든다.
#
# 사용법
#   python3 tools/gen_app_icons.py          -> 아래 파일을 모두 새로 만든다
#
# 만드는 파일
#   assets/icon-512.png            PWA 아이콘 (512×512)
#   assets/icon-192.png            PWA 아이콘 (192×192)
#   assets/icon-maskable-512.png   Android 마스크용(안전 영역 안에 그림) 512×512
#   assets/apple-touch-icon.png    iOS 홈 화면 아이콘 (180×180, 투명 없음)
#   assets/splash.png              PWA·앱 시작 화면 (1280×1920)
#   favicon.ico                    16/32/48 멀티 아이콘 (사이트 탭 아이콘)
#   resources/icon.png             1024×1024  (@capacitor/assets 입력)
#   resources/splash.png           2732×2732  (@capacitor/assets 입력)
#   resources/icon-foreground.png  1024×1024  적응형 아이콘 앞면(투명, 안전 영역)
#   resources/icon-background.png  1024×1024  적응형 아이콘 배경
#
# 디자인: 레트로 아케이드 — 어두운 남색 + 노란 포인트 + 낱말 십자(배·틀·가·로·세)
import pathlib
import struct

from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT_KR = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"
FONT_MONO = "/usr/share/fonts/pickle-hwp/NotoSansMonoCJKkr-Regular.otf"

BG_TOP = (11, 15, 22)
BG_BOT = (23, 32, 46)
AMBER = (245, 158, 11)
AMBER_HI = (251, 191, 36)
CREAM = (240, 244, 252)
MUTED = (141, 155, 176)
CELL = (37, 50, 69)
CELL_HI = (46, 62, 85)
LINE = (64, 84, 114)
DARK_TEXT = (20, 26, 36)

SS = 4  # 슈퍼샘플링 배수 (크게 그린 뒤 줄여서 가장자리를 부드럽게)


# ---------------------------------------------------------------- 공통 그리기
def gradient(size, top=BG_TOP, bot=BG_BOT):
    """세로 그라데이션 배경."""
    w, h = size
    col = Image.new("RGB", (1, h))
    d = ImageDraw.Draw(col)
    for y in range(h):
        t = y / max(1, h - 1)
        d.point((0, y), tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)))
    return col.resize((w, h), Image.BILINEAR).convert("RGBA")


def add_glow(img, center, radius, color, strength=1.0):
    """부드러운 빛 번짐 한 덩어리."""
    w, h = img.size
    layer = Image.new("RGB", (w, h), (0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = center
    d.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=color)
    layer = layer.filter(ImageFilter.GaussianBlur(radius * 0.55))
    if strength < 1.0:
        layer = Image.blend(Image.new("RGB", (w, h), (0, 0, 0)), layer, strength)
    return Image.composite(layer.convert("RGBA"), img, layer.convert("L"))


def add_grid(img, step, alpha=10, color=(255, 255, 255)):
    w, h = img.size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for x in range(step, w, step):
        d.line([(x, 0), (x, h)], fill=color + (alpha,))
    for y in range(step, h, step):
        d.line([(0, y), (w, y)], fill=color + (alpha,))
    return Image.alpha_composite(img, layer)


def add_scanlines(img, period=4, alpha=14):
    w, h = img.size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for y in range(0, h, period):
        d.line([(0, y), (w, y)], fill=(0, 0, 0, alpha))
    return Image.alpha_composite(img.convert("RGBA"), layer)


def add_vignette(img, strength=70):
    w, h = img.size
    mask = Image.new("L", (w, h), 255)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle(
        [int(-w * 0.16), int(-h * 0.16), int(w * 1.16), int(h * 1.16)],
        radius=int(min(w, h) * 0.22),
        fill=0,
    )
    mask = mask.filter(ImageFilter.GaussianBlur(min(w, h) * 0.09))
    dark = Image.new("RGBA", (w, h), (0, 0, 0, 255))
    dark.putalpha(mask.point(lambda v: int(v * strength / 255)))
    return Image.alpha_composite(img.convert("RGBA"), dark)


def tile(img, box, radius, top_color, bot_color, border=None, width=0):
    """살짝 입체감 있는 타일 한 개 (img에 바로 그린다)."""
    x0, y0, x1, y1 = [int(v) for v in box]
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    grad = Image.new("RGBA", (1, h))
    gd = ImageDraw.Draw(grad)
    for y in range(h):
        t = y / max(1, h - 1)
        gd.point((0, y), tuple(int(top_color[i] + (bot_color[i] - top_color[i]) * t) for i in range(3)) + (255,))
    grad = grad.resize((w, h))
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=255)
    img.paste(grad, (x0, y0), mask)
    d = ImageDraw.Draw(img)
    if border:
        d.rounded_rectangle([x0, y0, x1 - 1, y1 - 1], radius=radius, outline=border, width=max(1, width))
    # 위쪽 모서리 얇은 하이라이트 (RGBA는 ImageDraw가 알파를 그대로 덮어써서 따로 합성한다)
    hl = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(hl).rounded_rectangle(
        [width + 1, width + 1, w - width - 2, int(h * 0.10)],
        radius=max(1, radius // 2), fill=(255, 255, 255, 12))
    img.alpha_composite(hl, (x0, y0))


def centered_text(img, box, text, font, fill, stroke_width=0, stroke_fill=None):
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    l, t, r, b = d.textbbox((0, 0), text, font=font, stroke_width=stroke_width)
    d.text(
        (x0 + (x1 - x0 - (r - l)) / 2 - l, y0 + (y1 - y0 - (b - t)) / 2 - t),
        text,
        font=font,
        fill=fill,
        stroke_width=stroke_width,
        stroke_fill=stroke_fill,
    )


# ---------------------------------------------------------------- 아이콘 그림
def draw_board(img, center, board_size, show_label=True):
    """낱말 십자 보드(배·틀·가·로·세)를 그린다."""
    cx, cy = center
    bs = board_size
    x0, y0 = cx - bs / 2, cy - bs / 2
    pad = bs * 0.10
    grid0 = x0 + pad
    grid1 = x0 + bs - pad

    # 보드 뒤 그림자
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle(
        [x0 + bs * 0.03, y0 + bs * 0.06, x0 + bs * 1.03, y0 + bs * 1.06],
        radius=bs * 0.16,
        fill=(0, 0, 0, 160),
    )
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(bs * 0.05)))

    d = ImageDraw.Draw(img)
    d.rounded_rectangle([x0, y0, x0 + bs, y0 + bs], radius=bs * 0.16, fill=(17, 24, 35, 255),
                        outline=LINE + (255,), width=max(1, int(bs * 0.008)))

    # 3×3 칸
    cell = (grid1 - grid0) / 3 * 0.86
    gap = (grid1 - grid0 - cell * 3) / 2
    cells = {(0, 1): "배", (1, 0): "틀", (1, 1): "가", (1, 2): "로", (2, 1): "세"}
    radius = int(cell * 0.20)
    font = ImageFont.truetype(FONT_KR, int(cell * 0.56))
    for (row, col), ch in cells.items():
        tx = grid0 + col * (cell + gap)
        ty = grid0 + row * (cell + gap)
        box = [tx, ty, tx + cell, ty + cell]
        if (row, col) == (1, 1):
            glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
            gd = ImageDraw.Draw(glow)
            gd.rounded_rectangle([tx - cell * 0.25, ty - cell * 0.25, tx + cell * 1.25, ty + cell * 1.25],
                                 radius=int(cell * 0.3), fill=(245, 158, 11, 120))
            img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(cell * 0.22)))
            tile(img, box, radius, AMBER_HI, AMBER, border=(255, 214, 128, 255), width=int(bs * 0.006))
            centered_text(img, box, ch, font, DARK_TEXT)
        else:
            tile(img, box, radius, CELL_HI, CELL, border=LINE + (255,), width=int(bs * 0.005))
            centered_text(img, box, ch, font, CREAM)

    if not show_label:
        return

    # 보드 위 작은 라벨 "7 × 7"
    d = ImageDraw.Draw(img)
    f_lab = ImageFont.truetype(FONT_MONO, int(bs * 0.062))
    label = "7 × 7"
    l, t, r, b = d.textbbox((0, 0), label, font=f_lab)
    pill_w, pill_h = (r - l) + bs * 0.09, (b - t) + bs * 0.055
    px = x0 + bs * 0.06
    py = y0 + bs * 0.055
    d.rounded_rectangle([px, py, px + pill_w, py + pill_h], radius=pill_h / 2, fill=AMBER + (255,))
    d.text((px + (pill_w - (r - l)) / 2 - l, py + (pill_h - (b - t)) / 2 - t), label, font=f_lab, fill=DARK_TEXT)


def render_icon(size, board_ratio=0.74, maskable=False):
    """앱 아이콘 한 장. maskable이면 안전 영역(가운데 80%) 안으로 줄인다."""
    W = size * SS
    img = gradient((W, W))
    img = add_glow(img, (W * 0.5, W * 0.80), W * 0.52, (58, 37, 4), 0.95)
    img = add_glow(img, (W * 0.10, W * 0.06), W * 0.22, (10, 32, 30), 0.7)
    img = add_grid(img, max(2, W // 26), alpha=9)

    board = W * board_ratio * (0.80 if maskable else 1.0)
    draw_board(img, (W * 0.5, W * 0.5), board, show_label=False)

    img = img.resize((size, size), Image.LANCZOS)
    img = add_scanlines(img, period=max(3, size // 96), alpha=12)
    if not maskable:
        img = add_vignette(img, 34)
    return img.convert("RGB")


def render_splash(w, h, centered=False):
    """시작 화면. centered=True면 어떤 비율로 잘라도 살아남게 가운데에 모은다."""
    W, H = w * 2, h * 2
    img = gradient((W, H))
    img = add_glow(img, (W * 0.5, H * 0.30), W * 0.55, (52, 34, 4), 0.9)
    img = add_glow(img, (W * 0.5, H * 0.92), W * 0.40, (8, 26, 24), 0.6)
    img = add_grid(img, max(2, W // 24), alpha=8)

    icon_size = int(min(W, H) * (0.26 if centered else 0.30))
    title_size = int(icon_size * 0.30)
    sub_size = int(icon_size * 0.112)

    f_title_k = ImageFont.truetype(FONT_KR, title_size)
    f_title = ImageFont.truetype(FONT_KR, int(title_size * 0.86))
    f_sub = ImageFont.truetype(FONT_KR, sub_size)
    f_mono = ImageFont.truetype(FONT_MONO, int(icon_size * 0.085))

    block_h = icon_size + title_size * 2.6
    top = (H - block_h) / 2

    icon = render_icon(icon_size, board_ratio=0.90)
    mask = Image.new("L", (icon_size, icon_size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, icon_size - 1, icon_size - 1],
                                           radius=int(icon_size * 0.22), fill=255)
    img.paste(icon, (int((W - icon_size) / 2), int(top)), mask)

    d = ImageDraw.Draw(img)
    ty = top + icon_size + title_size * 0.55
    t1, t2 = "배틀", "가로세로 낱말맞추기"
    l1, _, r1, _ = d.textbbox((0, 0), t1, font=f_title_k, stroke_width=max(1, title_size // 30))
    d.text(((W - (r1 - l1)) / 2 - l1, ty), t1, font=f_title_k, fill=AMBER_HI,
           stroke_width=max(1, title_size // 30), stroke_fill=AMBER)
    ty += title_size * 1.10
    l2, _, r2, _ = d.textbbox((0, 0), t2, font=f_title, stroke_width=max(1, title_size // 40))
    d.text(((W - (r2 - l2)) / 2 - l2, ty), t2, font=f_title, fill=CREAM,
           stroke_width=max(1, title_size // 40), stroke_fill=(0, 0, 0))

    ty += title_size * 1.18
    sub = "뜻풀이를 보고 단어를 먼저 맞히는 7×7 낱말 배틀"
    ls, _, rs, _ = d.textbbox((0, 0), sub, font=f_sub)
    d.text(((W - (rs - ls)) / 2 - ls, ty), sub, font=f_sub, fill=MUTED)

    chips = [("2~4명 실시간 대전", (16, 185, 129)), ("링크만 누르면 참가", (59, 130, 246)), ("무료", AMBER)]
    chip_f = ImageFont.truetype(FONT_MONO, int(sub_size * 0.86))
    gap = icon_size * 0.05
    widths = []
    for label, _ in chips:
        l, _, r, _ = d.textbbox((0, 0), label, font=chip_f)
        widths.append((r - l) + sub_size * 1.4)
    total = sum(widths) + gap * (len(chips) - 1)
    cx = (W - total) / 2
    cy = ty + sub_size * 2.5
    for (label, col), cw in zip(chips, widths):
        d.rounded_rectangle([cx, cy, cx + cw, cy + sub_size * 2.0], radius=sub_size * 0.45,
                            outline=col, width=max(1, int(sub_size * 0.10)))
        l, t, r, b = d.textbbox((0, 0), label, font=chip_f)
        d.text((cx + (cw - (r - l)) / 2 - l, cy + (sub_size * 2.0 - (b - t)) / 2 - t),
               label, font=chip_f, fill=col)
        cx += cw + gap

    label = "BATTLE  CROSSWORD"
    l, _, r, _ = d.textbbox((0, 0), label, font=f_mono)
    d.text(((W - (r - l)) / 2 - l, H * 0.905), label, font=f_mono, fill=(90, 104, 124))

    img = img.resize((w, h), Image.LANCZOS)
    img = add_scanlines(img, period=max(3, h // 360), alpha=10)
    img = add_vignette(img, 70)
    return img.convert("RGB")


def render_favicon(size):
    """탭 아이콘용 단순형: 글자 없이 타일 십자만."""
    W = size * SS
    img = gradient((W, W))
    img = add_glow(img, (W * 0.5, W * 0.62), W * 0.55, (70, 44, 4), 0.9)
    d = ImageDraw.Draw(img)
    x0 = y0 = W * 0.06
    bs = W * 0.88
    d.rounded_rectangle([x0, y0, x0 + bs, y0 + bs], radius=bs * 0.22, fill=(17, 24, 35),
                        outline=LINE, width=max(1, int(W * 0.012)))
    cell = bs * 0.27
    gap = bs * 0.065
    gx = x0 + (bs - cell * 3 - gap * 2) / 2
    gy = y0 + (bs - cell * 3 - gap * 2) / 2
    cells = {(0, 1): CELL, (1, 0): CELL, (1, 1): AMBER, (1, 2): CELL, (2, 1): CELL}
    for (r, c), col in cells.items():
        tx = gx + c * (cell + gap)
        ty = gy + r * (cell + gap)
        top = tuple(min(255, v + 14) for v in col)
        tile(img, [tx, ty, tx + cell, ty + cell], int(cell * 0.22), top, col,
             border=(255, 214, 128) if col == AMBER else LINE, width=int(W * 0.008))
    return img.resize((size, size), Image.LANCZOS).convert("RGBA")


# ---------------------------------------------------------------- 저장
def save(img, rel, fmt, **kw):
    path = ROOT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, fmt, **kw)
    print(f"  {rel:40s} {img.size[0]:>4}×{img.size[1]:<4} {path.stat().st_size / 1024:8.1f} KB")


def write_ico(path, frames):
    """여러 크기를 각각 또렷하게 담은 ICO를 직접 쓴다 (PNG 압축 방식)."""
    blobs = []
    for size in sorted(frames):
        from io import BytesIO

        buf = BytesIO()
        frames[size].save(buf, format="PNG", optimize=True)
        blobs.append((size, buf.getvalue()))
    header = struct.pack("<HHH", 0, 1, len(blobs))
    offset = 6 + 16 * len(blobs)
    entries, data = b"", b""
    for size, blob in blobs:
        entries += struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(blob), offset)
        data += blob
        offset += len(blob)
    path.write_bytes(header + entries + data)


def main():
    print("앱 아이콘 · 스플래시 생성")
    save(render_icon(512), "assets/icon-512.png", "PNG", optimize=True)
    save(render_icon(192), "assets/icon-192.png", "PNG", optimize=True)
    save(render_icon(512, maskable=True), "assets/icon-maskable-512.png", "PNG", optimize=True)
    save(render_icon(180).convert("RGB"), "assets/apple-touch-icon.png", "PNG", optimize=True)
    save(render_splash(1280, 1920), "assets/splash.png", "PNG", optimize=True)

    fav = ROOT / "favicon.ico"
    write_ico(fav, {16: render_favicon(16), 32: render_favicon(32), 48: render_favicon(48)})
    print(f"  {'favicon.ico':40s} 16/32/48  {fav.stat().st_size / 1024:8.1f} KB")

    save(render_icon(1024, board_ratio=0.78), "resources/icon.png", "PNG", optimize=True)
    save(render_splash(2732, 2732, centered=True), "resources/splash.png", "PNG", optimize=True)
    fg = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    draw_board(fg, (512, 512), 560, show_label=False)
    save(fg, "resources/icon-foreground.png", "PNG", optimize=True)
    bg = gradient((1024, 1024))
    bg = add_glow(bg, (512, 700), 520, (58, 37, 4), 0.95)
    bg = add_grid(bg, 64, alpha=10)
    save(bg.convert("RGB"), "resources/icon-background.png", "PNG", optimize=True)

    print("완료.")


if __name__ == "__main__":
    main()
