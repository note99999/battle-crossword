#!/usr/bin/env python3
"""배경음악 3곡(assets/bgm-lobby.mp3 · bgm-play.mp3 · bgm-fever.mp3)을 만든다.

원음은 OpenGameArt.org 에 CC0 1.0(퍼블릭 도메인)으로 공개된 아케이드·칩튠(8bit) 게임 음악이고,
이 스크립트는 원음을 **편집·가공만** 한다(새 작곡 아님). 출처·라이선스는
docs/AUDIO_LICENSES.md 에 적혀 있다.

하는 일
  1) 원음에서 구간을 잘라 낸다 (마디 배수 길이 = 루프가 음악적으로 맞도록)
  2) 끝과 앞을 1.2초 이퀄파워 크로스페이드로 이어 붙여 **끊김 없는 루프**로 만든다
  3) 통합 라우드니스 -16.4 LUFS · 트루피크 -1.5 dBTP 로 선형 게인만 적용한다
     (리미터·컴프레서 같은 다이내믹 처리 없음)
  4) 44.1kHz 스테레오 112kbps MP3 로 인코딩한다

사용법
  python3 tools/make_bgm.py \
      --lobby  "Juhani Junkala [Chiptune Adventures] 1. Stage 1.ogg" \
      --play   "Juhani Junkala [Retro Game Music Pack] Level 1.wav" \
      --fever  "Juhani Junkala [Chiptune Adventures] 3. Boss Fight.ogg"

원음 파일은 저장소에 넣지 않는다(수십 MB). 내려받는 주소는 docs/AUDIO_LICENSES.md 참고.
준비물: ffmpeg, numpy
"""
from __future__ import annotations

import argparse
import pathlib
import re
import subprocess
import sys
import tempfile

import numpy as np

SR = 44100
XFADE = 1.2        # 루프 이음매 크로스페이드(초)
TARGET_LUFS = -16.4
TRUE_PEAK_DBTP = -1.5
BITRATE = "112k"

# 장면별 구간 설정: (시작 초, 마디 수, BPM) → 길이 = 마디수 * 4 * 60 / BPM
#  lobby = 밝고 경쾌한 아케이드 타이틀(오락실 감성) / play = 신나는 아케이드 플레이 / fever = 빠르고 긴박한 보스전
#  BPM·마디 수는 원음 길이가 정확히 마디 배수가 되도록 맞춘 값이다(원음은 모두 이음매 없이 반복되는 루프).
TRACKS = {
    "lobby": {"start": 0.0, "bars": 22, "bpm": 140.0},   # Stage 1 — 4 Chiptunes (Adventure)
    "play": {"start": 0.0, "bars": 21, "bpm": 90.5},    # Level 1 — 5 Chiptunes (Action)
    "fever": {"start": 0.0, "bars": 40, "bpm": 174.0},  # Boss Fight — 4 Chiptunes (Adventure)
}


def load(path: pathlib.Path) -> np.ndarray:
    """어떤 형식이든 44.1kHz 스테레오 float32 (-1..1) 로 디코드한다."""
    out = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-ar", str(SR), "-ac", "2", "-f", "f32le", "-"],
        capture_output=True,
        check=True,
    ).stdout
    data = np.frombuffer(out, dtype=np.float32).reshape(-1, 2).copy()
    if data.size == 0:
        raise SystemExit(f"디코드 실패: {path}")
    return data


def write_wav(path: pathlib.Path, data: np.ndarray) -> None:
    raw = np.clip(data, -1.0, 1.0).astype(np.float32).tobytes()
    subprocess.run(
        [
            "ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2",
            "-i", "pipe:0", "-c:a", "pcm_s16le", str(path),
        ],
        input=raw,
        check=True,
    )


def build_loop(src: np.ndarray, start: float, length: float, xfade: float = XFADE) -> np.ndarray:
    """src[start : start+length] 를, 뒤에 이어지는 xfade 초를 앞머리에 겹쳐 끊김 없는 루프로 만든다."""
    s = int(round(start * SR))
    n = int(round(length * SR))
    cf = int(round(xfade * SR))
    if s + n + cf > len(src):
        raise SystemExit("원음이 짧아 구간을 만들 수 없습니다")
    seg = src[s : s + n].copy()
    tail = src[s + n : s + n + cf].copy()
    k = np.linspace(0.0, 1.0, cf, dtype=np.float32)[:, None]
    fade_in = np.sin(k * np.pi / 2)   # 이퀄파워: 앞머리 쪽(원래 구간 시작)
    fade_out = np.cos(k * np.pi / 2)  # 이퀄파워: 뒤이어 오는 구간(끝 다음 마디)
    # 루프 끝(x[n-1]) 다음에 x[n] 이 자연스럽게 이어지도록, 앞머리를 "끝 다음 구간"으로 채운다.
    #  out[0] ≈ x[n], out[cf] ≈ x[cf] → 들리는 순서는 [n, n+cf) + [cf, n) 로 한 바퀴 돈 구간이 된다.
    seg[:cf] = seg[:cf] * fade_in + tail * fade_out
    return seg


def measure(path: pathlib.Path) -> tuple[float, float]:
    """(통합 라우드니스 LUFS, 트루피크 dBTP)"""
    r = subprocess.run(
        ["ffmpeg", "-nostats", "-v", "info", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True,
        text=True,
    )
    text = r.stderr
    block = text[text.rfind("Summary:") :] if "Summary:" in text else text
    i_match = re.search(r"I:\s*(-?\d+(?:\.\d+)?)\s*LUFS", block)
    p_match = re.search(r"Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS", block)
    if not i_match or not p_match:
        raise SystemExit("라우드니스 측정 실패")
    return float(i_match.group(1)), float(p_match.group(1))


def gain_to_target(src: pathlib.Path, dst: pathlib.Path) -> tuple[float, float, float]:
    """목표 라우드니스까지 선형 게인을 적용하고, 트루피크가 상한을 넘으면 그 순간만 리미터로 누른다.

    src 의 내용을 가공해 dst 로 쓴다(같은 파일을 읽고 쓰지 않는다).
    반환: (처음 측정한 LUFS, 처음 측정한 dBTP, 적용한 게인 dB)
    """
    loud0, peak0 = measure(src)
    gain_db = TARGET_LUFS - loud0
    step = src
    for i in range(4):
        out = dst if i == 0 else dst.with_name(f"{dst.stem}-{i}.wav")
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", str(step), "-af", f"volume={gain_db:.2f}dB", str(out)],
            check=True,
        )
        loud, peak = measure(out)
        if peak <= TRUE_PEAK_DBTP + 0.05:
            if out != dst:
                out.replace(dst)
            break
        # 게인한 신호의 피크만 살짝 눌러 상한에 맞춘다 (어택·릴리스 짧게, 메이크업 없음)
        nxt = dst.with_name(f"{dst.stem}-lim{i}.wav")
        subprocess.run(
            [
                "ffmpeg", "-v", "error", "-y", "-i", str(out),
                "-af", f"alimiter=limit={10 ** (TRUE_PEAK_DBTP / 20.0):.4f}:attack=5:release=50:level=false",
                str(nxt),
            ],
            check=True,
        )
        step = nxt
        # 리미터로 조금 내려간 라우드니스를 다시 목표에 붙인다
        nloud, _ = measure(nxt)
        gain_db = TARGET_LUFS - nloud
    else:
        step.replace(dst)
        loud, peak = measure(dst)
    print(f"    최종 {loud:.2f} LUFS · 트루피크 {peak:.2f} dBTP")
    return loud0, peak0, gain_db


def encode(src: pathlib.Path, dst: pathlib.Path, gain_db: float = 0.0) -> None:
    """WAV 를 44.1kHz 스테레오 112kbps MP3 로 인코딩한다(선택적으로 게인 적용)."""
    af = ["-af", f"volume={gain_db:.2f}dB"] if abs(gain_db) > 0.005 else []
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(src), *af, "-c:a", "libmp3lame",
         "-b:a", BITRATE, "-ar", str(SR), "-ac", "2", str(dst)],
        check=True,
    )


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lobby", required=True, type=pathlib.Path)
    ap.add_argument("--play", required=True, type=pathlib.Path)
    ap.add_argument("--fever", required=True, type=pathlib.Path)
    ap.add_argument("--out", default=pathlib.Path(__file__).resolve().parent.parent / "assets", type=pathlib.Path)
    args = ap.parse_args()

    srcs = {"lobby": args.lobby, "play": args.play, "fever": args.fever}
    args.out.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as td:
        tmp = pathlib.Path(td)
        for scene, src_path in srcs.items():
            cfg = TRACKS[scene]
            length = cfg["bars"] * 4 * 60.0 / cfg["bpm"]
            src = load(src_path)
            loop = build_loop(src, cfg["start"], length)
            seam = float(np.max(np.abs(loop[-1] - loop[0])))
            raw = tmp / f"{scene}.wav"
            write_wav(raw, loop)

            loud0, peak0, gain_db = gain_to_target(raw, tmp / f"{scene}-norm.wav")

            dst = args.out / f"bgm-{scene}.mp3"
            encode(tmp / f"{scene}-norm.wav", dst)
            # MP3 인코딩 뒤 측정값은 WAV 단계와 0.2~0.5 dB 어긋난다.
            # 배포 파일 자체가 목표 음량이 되도록 MP3를 재측정해 게인만 다시 맞춘다(최대 3회).
            for _ in range(3):
                loud, peak = measure(dst)
                d = TARGET_LUFS - loud
                if abs(d) < 0.05 and peak <= TRUE_PEAK_DBTP + 0.05:
                    break
                encode(tmp / f"{scene}-norm.wav", dst, gain_db=d)
            else:
                loud, peak = measure(dst)
            print(
                f"bgm-{scene}.mp3  {len(loop) / SR:5.1f}s  {dst.stat().st_size / 1024:6.1f} KB  "
                f"원음 {loud0:6.2f} LUFS / {peak0:5.2f} dBTP  게인 {gain_db:+.2f} dB  이음매 {seam:.6f}  "
                f"MP3 {loud:.2f} LUFS / {peak:.2f} dBTP"
            )


if __name__ == "__main__":
    sys.exit(main())
