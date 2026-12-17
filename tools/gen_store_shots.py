"""플레이 스토어 스크린샷(1080×1920) 7장을 만든다: 위에 문구, 아래에 실제 게임 화면.

    python3 tools/gen_store_shots.py        # store/raw/*.png → store/screenshots/NN-이름.png

- store/raw/ 는 게임 화면을 390×844(2배 = 780×1688)로 그대로 찍은 것. 화면이 바뀌면 다시 찍어 넣는다.
  online 은 내용이 짧아 아래가 비어 보여서 344×744(2배 = 688×1488)로 찍었다.
- 글씨는 게임 제목과 같은 카페24 써라운드 (assets/fonts/cafe24, woff2 → 메모리에서 ttf 로 풀어 씀).
- Pillow · fonttools · brotli 가 필요하다.
"""
import io
import pathlib

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "store" / "raw"
OUT = ROOT / "store" / "screenshots"
W, H = 1080, 1920
INK, GOLD, RED, WHITE, FRAME = "#06103a", "#ffdc12", "#d93c3f", "#ffffff", "#5c8dff"

# (파일 이름, 큰 문구 두 줄, 빨간 띠 문구) — 순서가 스토어에 올리는 순서
SHOTS = [
    ("home", ["하루 한 판,", "오늘의 십자말"], "매일 새 주제 · 모두 같은 문제로 겨뤄요"),
    ("duel", ["먼저 맞히면", "그 칸은 내 것!"], "실시간 1:1 낱말 배틀 · 아이템으로 역전"),
    ("ffa", ["최대 4명이", "한 판에서 대결"], "개인전 · 2:2 팀전 · AI 상대도 OK"),
    ("daily", ["뜻풀이를 보고", "낱말을 채워요"], "스포츠 · 음식 · 한국사 등 14개 주제"),
    ("win", ["이기면", "카톡으로 자랑!"], "전적과 계급이 차곡차곡 쌓여요"),
    ("online", ["카톡 초대로", "친구와 바로 대전"], "방 코드 5자리 · 빠른 대전 랜덤 매칭"),
    ("profile", ["귀여운 픽셀", "캐릭터 8종"], "닉네임과 캐릭터로 나를 꾸며요"),
]


def load_font():
    f = TTFont(str(ROOT / "assets" / "fonts" / "cafe24" / "Cafe24Ssurround.woff2"))
    f.flavor = None
    buf = io.BytesIO()
    f.save(buf)
    data = buf.getvalue()
    return lambda size: ImageFont.truetype(io.BytesIO(data), size)


def background():
    img = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(img)
    top, mid, bot = (0x24, 0x46, 0xB0), (0x1D, 0x36, 0x8B), (0x15, 0x2A, 0x73)
    for y in range(H):
        t = y / (H - 1)
        a, b, k = (top, mid, t / 0.45) if t < 0.45 else (mid, bot, (t - 0.45) / 0.55)
        d.line([(0, y), (W, y)], fill=tuple(round(a[i] + (b[i] - a[i]) * k) for i in range(3)))
    # 게임 배경과 같은 점무늬 (도트 느낌으로 네모 점)
    for y in range(22, H, 44):
        for x in range(22, W, 44):
            d.rectangle([x - 3, y - 3, x + 2, y + 2], fill="#4f74d8")
    return img


def centered(d, text, font, y, fill, stroke=0, stroke_fill=None):
    w = d.textlength(text, font=font)
    d.text(((W - w) / 2, y), text, font=font, fill=fill, stroke_width=stroke, stroke_fill=stroke_fill)


def compose(font, name, title, sub):
    img = background()
    d = ImageDraw.Draw(img)
    f_title, f_sub = font(88), font(35)
    y = 62
    for line in title:
        centered(d, line, f_title, y + 14, INK, 7, INK)  # 아래로 떨어지는 그림자
        centered(d, line, f_title, y, GOLD, 7, INK)
        y += 108
    # 빨간 띠
    tw = d.textlength(sub, font=f_sub)
    bx0, by0 = (W - tw) / 2 - 30, y + 30
    bx1, by1 = (W + tw) / 2 + 30, by0 + 66
    d.rectangle([bx0 - 6, by0 - 6, bx1 + 6, by1 + 16], fill=INK)
    d.rectangle([bx0, by0, bx1, by1], fill=RED)
    d.text(((W - tw) / 2, by0 + 12), sub, font=f_sub, fill=WHITE)
    # 화면: 도트 테두리 (어둠 · 파랑 · 어둠) + 오른쪽 아래 그림자
    pw, ph = 676, 1463
    px, py = (W - pw) // 2, 428
    shot = Image.open(RAW / f"{name}.png").convert("RGB").resize((pw, ph), Image.LANCZOS)
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rectangle([px - 26 + 22, py - 26 + 30, px + pw + 26 + 22, py + ph + 26 + 30], fill=(3, 9, 36, 115))
    img.paste(shadow, (0, 0), shadow)
    d = ImageDraw.Draw(img)
    d.rectangle([px - 26, py - 26, px + pw + 25, py + ph + 25], fill=INK)
    d.rectangle([px - 18, py - 18, px + pw + 17, py + ph + 17], fill=FRAME)
    d.rectangle([px - 10, py - 10, px + pw + 9, py + ph + 9], fill=INK)
    img.paste(shot, (px, py))
    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    font = load_font()
    for i, (name, title, sub) in enumerate(SHOTS, 1):
        out = OUT / f"{i:02d}-{name}.png"
        compose(font, name, title, sub).save(out, optimize=True)
        print(out.relative_to(ROOT), out.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
