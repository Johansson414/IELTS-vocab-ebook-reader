#!/usr/bin/env python3
"""Optional helper: generate British English MP3 audio files using edge-tts.

Install:
    pip install edge-tts

Usage:
    # Generate audio for all words in app/data/book_data.json (or demo dataset)
    python3 scripts/generate_audio_edge.py

    # Pack generated audio into a zip for zero-unzip streaming
    python3 scripts/generate_audio_edge.py --zip app/audio/my-uk-audio.zip
"""

import argparse
import asyncio
import json
import re
import sys
import unicodedata
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "app" / "data"
AUDIO_UK_DIR = ROOT / "app" / "audio" / "uk"
VOICE_UK = "en-GB-SoniaNeural"


def to_slug(word: str) -> str:
    s = unicodedata.normalize("NFD", str(word or "").strip().lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_")


def load_words(input_path: Path) -> list:
    raw = input_path.read_text(encoding="utf-8")
    if input_path.suffix == ".js":
        m = re.search(r"=\s*(\{.*\})\s*;?\s*$", raw, re.S)
        if not m:
            raise ValueError(f"Could not parse JS data file: {input_path}")
        data = json.loads(m.group(1))
    else:
        data = json.loads(raw)

    seen = {}
    for pg in data.get("pages", []):
        if pg.get("type") != "vocab":
            continue
        for e in pg.get("left", []) + pg.get("right", []):
            w = str(e.get("word", "")).strip()
            sl = to_slug(w)
            if sl:
                seen.setdefault(sl, w)
    return sorted(seen.items(), key=lambda x: x[0])


async def synth_one(edge_tts, sem, slug: str, word: str, force: bool):
    AUDIO_UK_DIR.mkdir(parents=True, exist_ok=True)
    out = AUDIO_UK_DIR / f"{slug}.mp3"
    if not force and out.exists() and out.stat().st_size > 0:
        return ("skipped", slug, "")
    async with sem:
        tmp = out.with_suffix(".mp3.part")
        try:
            await edge_tts.Communicate(word, VOICE_UK).save(str(tmp))
            if tmp.exists() and tmp.stat().st_size > 0:
                tmp.replace(out)
                return ("ok", slug, "")
            return ("failed", slug, "empty output")
        except Exception as exc:
            if tmp.exists():
                tmp.unlink()
            return ("failed", slug, str(exc))


async def main_async(args) -> int:
    try:
        import edge_tts
    except ImportError:
        print("Please install edge-tts first: pip install edge-tts", file=sys.stderr)
        return 1

    in_path = args.input
    if in_path is None:
        cand = DATA_DIR / "book_data.json"
        in_path = cand if cand.exists() else (DATA_DIR / "demo_book_data.js")

    words = load_words(in_path)
    print(f"Loaded {len(words)} words from {in_path}")
    sem = asyncio.Semaphore(max(1, args.concurrency))
    tasks = [synth_one(edge_tts, sem, sl, w, args.force) for sl, w in words]

    ok = skipped = failed = 0
    for coro in asyncio.as_completed(tasks):
        st, sl, err = await coro
        if st == "ok":
            ok += 1
        elif st == "skipped":
            skipped += 1
        else:
            failed += 1
            print(f"  [FAIL] {sl}: {err}", file=sys.stderr)

    print(f"Done: ok={ok}, skipped={skipped}, failed={failed}")
    if args.zip:
        args.zip.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(args.zip, "w", compression=zipfile.ZIP_STORED) as zf:
            for sl, _ in words:
                f = AUDIO_UK_DIR / f"{sl}.mp3"
                if f.exists() and f.stat().st_size > 0:
                    zf.write(f, arcname=f"uk/{sl}.mp3")
        print(f"Packed zip archive: {args.zip}")
    return 0 if failed == 0 else 2


def main():
    parser = argparse.ArgumentParser(description="Generate UK MP3 audio using edge-tts.")
    parser.add_argument("--input", type=Path, help="Path to book_data.json or demo_book_data.js")
    parser.add_argument("--zip", type=Path, help="Optional output zip path for zero-unzip streaming")
    parser.add_argument("--concurrency", type=int, default=4)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    raise SystemExit(asyncio.run(main_async(args)))


if __name__ == "__main__":
    main()
