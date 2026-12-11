"""
Play 스토어 그래픽 이미지(피처 그래픽) 생성기 — 1024×500, 앱 아이콘과 같은 도트 그림.

  python3 tools/gen_feature_graphic.py   → store/feature-graphic-1024x500.png   (Pillow 필요)

스토어 등록정보 맨 위에 걸리는 가로 배너다 (필수, 1024×500 JPG/24비트 PNG, 투명 없음).
가장자리는 기기마다 잘리거나 재생 버튼이 얹힐 수 있어서 그림과 글자는 가운데 쪽에 둔다.
도트·글자 모양은 gen_app_icons.py 의 것을 그대로 쓴다 (글꼴 파일 필요 없음).
"""
import pathlib
from PIL import Image

from gen_app_icons import (
    CLEAR, GLYPHS, INK, NAVY, RED, RED_DARK, RED_LIGHT, WHITE,
    blit, dot_background, emblem, glyph_size, rect, title_block, up,
)

ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H = 1024, 500
DOT_PX = 4  # 바탕 점 한 칸 = 4px (아이콘 512px 과 같은 크기)


def ribbon_label(rows, k):
    """빨간 리본 이름표 (계단 모서리 + 테두리), 글자 k배."""
    gw, gh = glyph_size(rows)
    w, h = gw + 10, gh + 6
    img = Image.new("RGBA", (w, h), CLEAR)
    rect(img, 1, 0, w - 1, h, INK)
    rect(img, 0, 1, w, h - 1, INK)
    rect(img, 1, 1, w - 1, h - 1, RED)
    rect(img, 1, 1, w - 1, 2, RED_LIGHT)
    blit(img, rows, 5 + 1, 3 + 1, RED_DARK)
    blit(img, rows, 5, 3, WHITE)
    return up(img, k)


def render():
    bg = up(dot_background(W // DOT_PX, H // DOT_PX + 1), DOT_PX).crop((0, 0, W, H)).convert("RGBA")

    em = up(emblem(), 3)
    bb = em.getbbox()
    em_w, em_h = bb[2] - bb[0], bb[3] - bb[1]
    em_cx = 262
    bg.alpha_composite(em, (em_cx - em_w // 2 - bb[0], (H - em_h) // 2 - bb[1]))

    label = ribbon_label(GLYPHS["RIBBON"], 2)
    title = title_block(5, 3)
    tag_rows = GLYPHS["TAG"]
    tw, th = glyph_size(tag_rows, 2)
    tag = Image.new("RGBA", (tw + 2, th + 2), CLEAR)
    blit(tag, tag_rows, 2, 2, NAVY, 2)
    blit(tag, tag_rows, 0, 0, (255, 232, 140), 2)

    gap1, gap2 = 22, 26
    block_h = label.height + gap1 + title.height + gap2 + tag.height
    y = (H - block_h) // 2
    text_cx = 680
    bg.alpha_composite(label, (text_cx - label.width // 2, y))
    y += label.height + gap1
    bg.alpha_composite(title, (text_cx - title.width // 2, y))
    y += title.height + gap2
    bg.alpha_composite(tag, (text_cx - tag.width // 2, y))
    return bg.convert("RGB")


def main():
    out = ROOT / "store" / "feature-graphic-1024x500.png"
    out.parent.mkdir(exist_ok=True)
    render().save(out, optimize=True)
    print("wrote", out)


if __name__ == "__main__":
    main()
