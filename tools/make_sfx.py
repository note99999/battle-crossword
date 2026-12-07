#!/usr/bin/env python3
"""승패 보이스 효과음(assets/sfx-win.mp3 · sfx-lose.mp3 · sfx-draw.mp3)을 만든다.

구성 = edge-tts 영어 아나운서 보이스 + numpy로 합성한 짧은 팡파레를 ffmpeg로 믹싱.
  win  : "You win!"  + 올라가는 장3화음 아르페지오 + 반짝임 화음
  lose : "You lose." + 내려가는 단화음 + 낮게 깔리는 신음
  draw : "Draw!"     + 두 음 왕복 (어리둥절한 톤)

사용법
  python3 tools/make_sfx.py            assets/sfx-*.mp3 를 새로 만든다
  (준비물: ffmpeg, pip install edge-tts numpy)
"""
import asyncio
import pathlib
import subprocess
import tempfile
import wave

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "assets"
SR = 24000  # 보이스(24kHz mono)와 같은 레이트로 맞춰 리샘플을 없앤다
VOICE = "en-US-AriaNeural"  # 밝고 또렷한 게임 아나운서 톤

# ---- 보이스: 문장 / 피치 / 속도 / 시작 위치(초) ----
VOICE_SPEC = {
    "win": {"text": "You win!", "pitch": "+15Hz", "rate": "+8%", "at": 0.16},
    "lose": {"text": "You lose.", "pitch": "-8Hz", "rate": "-6%", "at": 0.14},
    "draw": {"text": "Draw!", "pitch": "+10Hz", "rate": "+4%", "at": 0.12},
}


def note(freq, dur, vol=0.5, kind="triangle", decay=6.0):
    """짧게 톡 떨어지는 단음 (마림바 느낌)."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    ph = 2 * np.pi * freq * t
    if kind == "triangle":
        w = 2 / np.pi * np.arcsin(np.sin(ph))
    elif kind == "square":
        w = np.sign(np.sin(ph)) * 0.6
    else:
        w = np.sin(ph)
    env = np.exp(-decay * t) * np.minimum(1, t / 0.004)  # 4ms 어택
    return w * env * vol


def seq(notes, gap, dur=0.18, vol=0.5, kind="triangle", decay=6.0):
    """음들을 gap 간격으로 이어 붙인 트랙."""
    buf = np.zeros(int(SR * (gap * (len(notes) - 1) + dur)) + 1)
    for i, f in enumerate(notes):
        s = int(SR * i * gap)
        v = note(f, dur, vol, kind, decay)
        buf[s : s + len(v)] += v
    return buf


def pad(buf, n):
    """길이를 n 샘플로 맞춘다 (길면 자르고, 짧으면 0으로 채운다)."""
    if len(buf) >= n:
        return buf[:n]
    return np.concatenate([buf, np.zeros(n - len(buf))])


def overlay(base, track, at):
    """base 의 at 초 지점부터 track 을 더한다."""
    s = int(SR * at)
    out = pad(base, max(len(base), s + len(track)))
    out[s : s + len(track)] += track
    return out


def fanfare(name):
    if name == "win":
        b = seq([523, 659, 784, 1046], 0.085, dur=0.30, vol=0.42, decay=5.0)
        b = overlay(b, seq([1568, 2093], 0.09, dur=0.40, vol=0.17, decay=3.4), 0.34)
        chord = sum(note(f, 0.55, v, decay=4.0) for f, v in ((523, 0.15), (659, 0.13), (784, 0.12)))
        b = overlay(b, chord, 0.58)
        b = overlay(b, sum(note(f, 0.45, v, decay=5.0) for f, v in ((784, 0.10), (1046, 0.10))), 0.92)
        return b
    if name == "lose":
        b = seq([440, 349, 294], 0.17, dur=0.34, vol=0.36, decay=4.2)
        b = overlay(b, seq([147], 0, dur=0.85, vol=0.26, kind="sine", decay=2.0), 0.42)
        b = overlay(b, sum(note(f, 0.8, v, decay=2.2) for f, v in ((220, 0.10), (262, 0.08))), 0.62)
        return b
    # draw: G5-D5-G5 왕복 + 낮게 받쳐 주는 5도 (어리둥절한 톤)
    b = seq([784, 587, 784], 0.15, dur=0.28, vol=0.34, kind="square", decay=5.2)
    b = overlay(b, sum(note(f, 0.75, v, decay=3.0) for f, v in ((392, 0.14), (587, 0.10))), 0.46)
    return b


def write_wav(path, data):
    data = np.clip(data, -1.0, 1.0)
    pcm = (data * 32767).astype(np.int16)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def read_wav(path):
    with wave.open(str(path), "rb") as w:
        assert w.getframerate() == SR and w.getnchannels() == 1, "보이스는 24kHz mono여야 한다"
        raw = w.readframes(w.getnframes())
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


async def make_voice(name, spec, tmp):
    import edge_tts

    mp3 = tmp / f"{name}_raw.mp3"
    wav = tmp / f"{name}_trim.wav"
    await edge_tts.Communicate(spec["text"], VOICE, pitch=spec["pitch"], rate=spec["rate"]).save(str(mp3))
    # 앞뒤 무음 제거 (남는 침묵 때문에 버튼을 누른 뒤 반응이 늦어 보이는 것을 막는다)
    subprocess.run(
        [
            "ffmpeg", "-v", "error", "-y", "-i", str(mp3),
            "-af",
            "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,"
            "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse",
            "-ar", str(SR), "-ac", "1", str(wav),
        ],
        check=True,
    )
    return read_wav(wav)


async def main():
    OUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        tmp = pathlib.Path(td)
        for name, spec in VOICE_SPEC.items():
            voice = await make_voice(name, spec, tmp)
            mix = overlay(fanfare(name), voice * 0.95, spec["at"])
            # 아주 짧은 페이드아웃으로 끝맺음 정리
            fade = min(int(SR * 0.06), len(mix))
            mix[-fade:] *= np.linspace(1, 0, fade)
            # 피크 정규화 (모바일 스피커에서 묻히지 않게 -1dBFS 근처로)
            peak = float(np.max(np.abs(mix))) or 1.0
            mix = mix / peak * 0.89
            wav = tmp / f"{name}.wav"
            write_wav(wav, mix)
            dst = OUT / f"sfx-{name}.mp3"
            subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-ac", "1", "-ar", str(SR), "-b:a", "64k", str(dst)],
                check=True,
            )
            print(f"{dst.name}: {len(mix) / SR:.2f}s, {dst.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    asyncio.run(main())
