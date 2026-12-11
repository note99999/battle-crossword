# 카톡 피드·링크 미리보기(1200×630) OG 카드를 만든다. — 도트(레트로 오락실) v5
#
# 사용법
#   python3 tools/gen_og_card.py      (Pillow 필요, 글꼴 파일 필요 없음)
#     -> assets/og-card-v6.png      (1200×630, 카톡·OG 표준 · 지금 쓰는 파일)
#     -> assets/og-card-v5.png      (같은 그림, 이미 공유된 링크 호환)
#     -> assets/og-card-v4.png      (같은 그림, 이미 공유된 링크 호환)
#     -> assets/og-card-v3.png      (같은 그림, 이미 공유된 링크 호환)
#     -> assets/og-card-v2.png      (같은 그림, 이미 공유된 링크 호환)
#     -> assets/og-thumb.png        (같은 그림, 예전 파일명 호환)
#     -> .tmp/og-card-v6-square.png (중앙 1:1 크롭 검수본)
#
# 디자인: 앱 아이콘과 같은 도트 그림 (tools/gen_app_icons.py 의 엠블럼 · 제목 글자 · 점 바탕).
#   카톡은 카드 그림을 1:1 · 4:3 등으로 가운데를 잘라 보여 줄 때가 있어서
#   엠블럼 · 제목 · 문구를 모두 가운데 630px 폭 안에 세로로 쌓는다.
#
# 카톡 CDN 은 같은 주소의 그림을 오래 기억하므로, 그림을 바꿀 때는 파일 이름(v5 → v6 → v7 …)을 바꾼다.
import pathlib
import shutil
import sys

from PIL import Image

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from gen_app_icons import (  # noqa: E402
    CLEAR, GLYPHS, NAVY,
    blit, dot_background, emblem, glyph_size, title_block, up,
)

W, H = 1200, 630
DOT_PX = 5
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_V6 = ROOT / "assets" / "og-card-v6.png"
OUT_OLD = [ROOT / "assets" / n for n in ("og-card-v5.png", "og-card-v4.png", "og-card-v3.png", "og-card-v2.png", "og-thumb.png")]
TMP = ROOT / ".tmp"


def render():
    bg = up(dot_background(W // DOT_PX + 1, H // DOT_PX + 1), DOT_PX).crop((0, 0, W, H)).convert("RGBA")

    em = up(emblem(), 3)
    bb = em.getbbox()
    em_h = bb[3] - bb[1]
    title = title_block(7, 5)
    tag_rows = GLYPHS["TAG"]
    tw, th = glyph_size(tag_rows, 2)
    tag = Image.new("RGBA", (tw + 2, th + 2), CLEAR)
    blit(tag, tag_rows, 2, 2, NAVY, 2)
    blit(tag, tag_rows, 0, 0, (255, 232, 140), 2)

    gap1, gap2 = 20, 18
    total = em_h + gap1 + title.height + gap2 + tag.height
    y = (H - total) // 2
    bg.alpha_composite(em, ((W - em.width) // 2, y - bb[1]))
    y += em_h + gap1
    bg.alpha_composite(title, ((W - title.width) // 2, y))
    y += title.height + gap2
    bg.alpha_composite(tag, ((W - tag.width) // 2, y))

    return bg.convert("RGB")


def main():
    card = render()
    card.save(OUT_V6, optimize=True)
    for p in OUT_OLD:
        shutil.copyfile(OUT_V6, p)
    TMP.mkdir(exist_ok=True)
    x0 = (W - H) // 2
    card.crop((x0, 0, x0 + H, H)).save(TMP / "og-card-v6-square.png")
    print("saved", OUT_V6.relative_to(ROOT), "+", ", ".join(p.name for p in OUT_OLD))


if __name__ == "__main__":
    main()
