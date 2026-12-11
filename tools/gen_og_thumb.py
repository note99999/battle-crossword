# 카톡·문자 링크 미리보기용 예전 파일명(assets/og-thumb.png)을 지금 카드 그림으로 맞춘다.
#
# 사용법
#   python3 tools/gen_og_thumb.py       (먼저 python3 tools/gen_og_card.py 를 돌려 카드를 만든다)
#
# og-thumb.png 는 예전에 뿌린 링크 호환이라 그림을 따로 그리지 않고 og-card-v6.png 를 그대로 복사한다 (gen_og_card.py 도 같이 복사해 둔다).
# (예전에는 레트로 아케이드풍으로 따로 그렸지만, 지금은 카드 한 장으로 통일했다)
import pathlib
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "og-card-v6.png"
OUT = ROOT / "assets" / "og-thumb.png"

if not SRC.exists():
    sys.exit(f"{SRC.relative_to(ROOT)} 가 없습니다. 먼저 python3 tools/gen_og_card.py 를 실행하세요.")
shutil.copyfile(SRC, OUT)
print("saved", OUT.relative_to(ROOT), OUT.stat().st_size, "bytes")
