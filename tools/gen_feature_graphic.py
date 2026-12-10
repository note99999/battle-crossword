"""
Play 스토어 그래픽 이미지(피처 그래픽) 생성기 — 1024×500, 앱 아이콘과 같은 토스 스타일.

  python3 tools/gen_feature_graphic.py   → store/feature-graphic-1024x500.png

스토어 등록정보 맨 위에 걸리는 가로 배너다 (필수, 1024×500 JPG/24비트 PNG, 투명 없음).
가장자리는 기기마다 잘리거나 재생 버튼이 얹힐 수 있어서 글자는 가운데 쪽에 둔다.
글꼴: .tmp/fonts/Pretendard-*.otf (gen_app_icons.py 와 같은 글꼴), 없으면 macOS Apple SD Gothic Neo.
"""
import pathlib
from PIL import Image, ImageDraw, ImageFont

from gen_app_icons import BG_WHITE, DEEP_BLUE, SOFT_BLUE, TEXT_DARK, TEXT_SUB, TOSS_BLUE, draw_tiles

ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H = 1024, 500
SS = 2  # 2배로 그려서 줄인다 (글자 가장자리를 매끄럽게)

PRETENDARD_BLACK = ROOT / ".tmp" / "fonts" / "Pretendard-Black.otf"
PRETENDARD_BOLD = ROOT / ".tmp" / "fonts" / "Pretendard-Bold.otf"
APPLE_SD = pathlib.Path("/System/Library/Fonts/AppleSDGothicNeo.ttc")


def font(size, black=True):
    path = PRETENDARD_BLACK if black else PRETENDARD_BOLD
    if path.exists():
        return ImageFont.truetype(str(path), size)
    return ImageFont.truetype(str(APPLE_SD), size, index=14 if black else 6)


def pill(draw, x, y, text, f, bg, fg, pad_x, pad_y):
    bb = draw.textbbox((0, 0), text, font=f)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    w, h = tw + pad_x * 2, th + pad_y * 2
    draw.rounded_rectangle([x, y, x + w, y + h], radius=h / 2, fill=bg)
    draw.text((x + pad_x - bb[0], y + pad_y - bb[1]), text, font=f, fill=fg)
    return w


def render():
    w, h = W * SS, H * SS
    img = Image.new("RGB", (w, h), (242, 246, 252))
    draw = ImageDraw.Draw(img)

    # 오른쪽 가장자리에 옅은 낱말판 무늬 (배경 장식, 글자와 겹치지 않게 x ≥ 920)
    cell, gap = 46 * SS, 8 * SS
    ox, oy = 924 * SS, 24 * SS
    pattern = ["##", "#.", "##", ".#", "##", "#.", "##", "..", "##"]
    for r, row in enumerate(pattern):
        for c, ch in enumerate(row):
            y0 = oy + r * (cell + gap)
            if ch == "#" and y0 + cell <= h:
                x0 = ox + c * (cell + gap)
                draw.rounded_rectangle([x0, y0, x0 + cell, y0 + cell], radius=cell * 0.22, fill=(226, 235, 248))

    # 왼쪽: 앱 아이콘 타일 (흰 카드 위)
    card = 300 * SS
    cx, cy = 96 * SS, (h - card) // 2
    draw.rounded_rectangle([cx, cy, cx + card, cy + card], radius=card * 0.22, fill=BG_WHITE)
    pad = card * 0.14
    draw_tiles(draw, cx + pad, cy + pad, card - pad * 2, ss=SS)

    # 오른쪽: 제목 · 한 줄 설명 · 모드 칩
    tx = cx + card + 56 * SS
    f_title = font(70 * SS)
    draw.text((tx, 118 * SS), "배틀 가로세로", font=f_title, fill=TEXT_DARK)
    draw.text((tx, 200 * SS), "낱말맞추기", font=f_title, fill=TOSS_BLUE)
    draw.text((tx, 296 * SS), "사전 뜻풀이 보고 먼저 맞히는 한글 낱말 배틀", font=font(25 * SS, black=False), fill=TEXT_SUB)

    f_chip = font(22 * SS, black=False)
    x = tx
    for label in ("오늘의 퍼즐", "AI 배틀", "친구와 실시간 대전"):
        x += pill(draw, x, 348 * SS, label, f_chip, SOFT_BLUE, DEEP_BLUE, 16 * SS, 9 * SS) + 10 * SS

    return img.resize((W, H), Image.Resampling.LANCZOS)


def main():
    out = ROOT / "store"
    out.mkdir(exist_ok=True)
    path = out / "feature-graphic-1024x500.png"
    render().save(path, "PNG", optimize=True)
    print(f"[OK] {path.relative_to(ROOT)} ({W}×{H})")


if __name__ == "__main__":
    main()
