# 게임 폴더(index.html + css + js)를 HTML 파일 하나로 묶는다.
#
# 사용법
#   python3 tools/build_artifact.py <게임 폴더> <출력.html>               claude.ai 링크(Artifact) 업로드용
#   python3 tools/build_artifact.py <게임 폴더> <출력.html> --standalone  파일 하나로 보내거나 더블클릭해서 여는 용
#
# claude.ai 업로드용은 <html>/<head> 없이 내용만 담는다 (claude.ai가 감싸준다).
# --standalone은 완전한 HTML 문서로 만든다.
import re
import sys
import pathlib

src = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
standalone = "--standalone" in sys.argv[3:]

html = (src / "index.html").read_text(encoding="utf-8")
title = re.search(r"<title>(.*?)</title>", html, re.S).group(1)
viewport = re.search(r'<meta name="viewport"[^>]*>', html).group(0)
body = re.search(r"<body>(.*)</body>", html, re.S).group(1)
scripts = re.findall(r'<script src="([^"]+)"></script>', body)
# CDN에서 받는 스크립트(Supabase 등)는 파일에 넣지 않고 태그 그대로 둔다
remote = [s for s in scripts if re.match(r"^(?:https?:)?//", s)]
local_scripts = [s for s in scripts if s not in remote]
body = re.sub(r'\s*<script src="(?!https?:|//)[^"]+"></script>', "", body).strip()
# 파일 하나로 묶으면 옆에 guide.html/privacy.html이 없으니, 풋터 링크는 배포 주소로 바꾼다
SITE = "https://battle-crossword.pages.dev"
body = body.replace('href="guide.html"', f'href="{SITE}/guide"').replace('href="privacy.html"', f'href="{SITE}/privacy"')
# style.css 만 넣으면 새 테마(arcade.css)·글꼴 정의(fonts.css)가 빠져 예전 모습으로 보인다.
# 순서도 index.html 과 같게 둔다: 토스페이스 → 글꼴 → style → 아케이드 테마
CSS_FILES = ["css/tossface.css", "css/fonts.css", "css/style.css", "css/arcade.css"]
css = "\n".join((src / f).read_text(encoding="utf-8") for f in CSS_FILES if (src / f).is_file())
# 파일 하나로 열면 옆에 assets/ 가 없으니 글꼴 파일은 배포 주소에서 받게 바꾼다
css = css.replace("url(../assets/", f"url({SITE}/assets/")
js = "\n\n".join((src / s.split("?")[0]).read_text(encoding="utf-8") for s in local_scripts)
# 파일 하나로 묶으면 옆에 assets/ 폴더가 없으니, 배경음악 3트랙과 승패 효과음은 배포 주소에서 받게 바꾼다
# (오프라인이면 재생만 안 되고 게임은 그대로 돈다)
js = js.replace("assets/bgm-", f"{SITE}/assets/bgm-").replace("assets/sfx-", f"{SITE}/assets/sfx-")
assert "</script" not in js.lower() and "</style" not in css.lower()

if standalone:
    doc = (
        '<!DOCTYPE html>\n<html lang="ko">\n<head>\n  <meta charset="UTF-8">\n'
        f"  {viewport}\n  <title>{title}</title>\n  <style>\n{css}\n  </style>\n</head>\n"
        f"<body>\n{body}\n<script>\n{js}\n</script>\n</body>\n</html>\n"
    )
else:
    doc = f"<title>{title}</title>\n<style>\n{css}\n</style>\n{body}\n<script>\n{js}\n</script>\n"

out.write_text(doc, encoding="utf-8")
print("scripts:", local_scripts, "remote:", remote, "bytes:", out.stat().st_size, "standalone:", standalone)
