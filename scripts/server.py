#!/usr/bin/env python3
"""Zero-unzip streaming HTTP server for IELTS Vocab E-Book Reader.

Features:
  - Serves static files from app/ directory.
  - Streams audio/uk/<slug>.mp3 and audio/us/<slug>.mp3 directly from .zip
    archives WITHOUT extracting a single file to disk.
  - Auto-discovers *.zip archives in app/audio/, repo root, and optional --extra-zip-dir.
  - Full HTTP Range (206 Partial Content) support for Safari / WKWebView / Edge <audio>.
  - Exposes GET /api/audio-status returning live counts of UK/US MP3s.
"""

import argparse
import json
import mimetypes
import posixpath
import re
import threading
import zipfile
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from socketserver import ThreadingMixIn
from urllib.parse import unquote, urlparse

DEFAULT_REPO_ROOT = Path(__file__).resolve().parent.parent
AUDIO_PATH_RE = re.compile(r"^/audio/(uk|us)/([a-z0-9_]+)\.mp3$")


class AudioArchiveIndex:
    """Thread-safe in-memory index over audio zip archives + loose files."""

    def __init__(self, app_dir: Path, extra_zip_dirs=None):
        self.app_dir = app_dir.resolve()
        self.audio_dir = self.app_dir / "audio"
        self.extra_zip_dirs = [Path(d).resolve() for d in (extra_zip_dirs or [])]
        self.archives = {}  # Path -> (ZipFile, threading.Lock)
        self.entries = {}   # (accent, slug) -> (zip_path, member_name, file_size)
        self.archive_names = []
        self._scan()

    def _candidate_zips(self):
        search_dirs = [self.audio_dir, self.app_dir.parent] + self.extra_zip_dirs
        found = []
        seen = set()
        for d in search_dirs:
            if not d.is_dir():
                continue
            for zp in sorted(d.glob("*.zip")):
                rp = zp.resolve()
                if rp not in seen:
                    seen.add(rp)
                    found.append(rp)
        return found

    def _scan(self):
        for zp in self._candidate_zips():
            try:
                zf = zipfile.ZipFile(zp, "r")
            except Exception:
                continue
            matched = 0
            for info in zf.infolist():
                if info.is_dir() or info.file_size <= 0:
                    continue
                name = info.filename.replace("\\", "/")
                if "__MACOSX" in name:
                    continue
                parts = [p for p in name.split("/") if p]
                if len(parts) < 2:
                    continue
                fname = parts[-1]
                parent = parts[-2].lower()
                if parent in ("uk", "us") and fname.lower().endswith(".mp3"):
                    slug = fname[:-4].lower()
                    key = (parent, slug)
                    if key not in self.entries:
                        self.entries[key] = (zp, info.filename, info.file_size)
                        matched += 1
            if matched > 0:
                self.archives[zp] = (zf, threading.Lock())
                self.archive_names.append(zp.name)
            else:
                zf.close()

    def get_loose_path(self, accent: str, slug: str):
        p = self.audio_dir / accent / f"{slug}.mp3"
        if p.is_file() and p.stat().st_size > 0:
            return p
        return None

    def read_mp3(self, accent: str, slug: str):
        loose = self.get_loose_path(accent, slug)
        if loose is not None:
            return loose.read_bytes()
        rec = self.entries.get((accent, slug))
        if not rec:
            return None
        zp, member_name, _ = rec
        zf, lock = self.archives[zp]
        with lock:
            return zf.read(member_name)

    def status(self) -> dict:
        uk_slugs = {s for (a, s) in self.entries if a == "uk"}
        us_slugs = {s for (a, s) in self.entries if a == "us"}
        for accent, target in (("uk", uk_slugs), ("us", us_slugs)):
            d = self.audio_dir / accent
            if d.is_dir():
                for f in d.glob("*.mp3"):
                    if f.is_file() and f.stat().st_size > 0:
                        target.add(f.stem.lower())
        return {
            "uk": len(uk_slugs),
            "us": len(us_slugs),
            "archives": self.archive_names,
            "mode": "zip-stream" if self.archive_names else "files",
        }

    def close(self):
        for zf, _ in self.archives.values():
            try:
                zf.close()
            except Exception:
                pass
        self.archives.clear()


class ThreadedHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def parse_range_header(header_val: str, total_len: int):
    if not header_val or not header_val.startswith("bytes="):
        return None
    spec = header_val[6:].split(",")[0].strip()
    if "-" not in spec:
        return None
    start_s, end_s = spec.split("-", 1)
    try:
        if start_s == "":
            suffix = int(end_s)
            if suffix <= 0:
                return None
            start = max(0, total_len - suffix)
            end = total_len - 1
        elif end_s == "":
            start = int(start_s)
            end = total_len - 1
        else:
            start = int(start_s)
            end = int(end_s)
    except ValueError:
        return None
    if start < 0 or start >= total_len or end < start:
        return None
    return start, min(end, total_len - 1)


def make_handler(app_dir: Path, audio_index: AudioArchiveIndex):
    root_resolved = app_dir.resolve()

    class EBookHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format, *args):
            pass

        def _send_bytes(self, body: bytes, content_type: str, status=HTTPStatus.OK,
                        cache_control="no-cache", head_only=False, extra_headers=None):
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache_control)
            self.send_header("Connection", "close")
            if extra_headers:
                for k, v in extra_headers.items():
                    self.send_header(k, v)
            self.end_headers()
            if not head_only and body:
                try:
                    self.wfile.write(body)
                except (BrokenPipeError, ConnectionResetError):
                    pass

        def _send_audio(self, accent: str, slug: str, head_only: bool):
            data = audio_index.read_mp3(accent, slug)
            if data is None:
                self._send_bytes(b"Audio not found\n", "text/plain; charset=utf-8",
                                 status=HTTPStatus.NOT_FOUND, head_only=head_only)
                return

            total = len(data)
            range_hdr = self.headers.get("Range")
            if range_hdr:
                parsed = parse_range_header(range_hdr, total)
                if parsed is None:
                    self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                    self.send_header("Content-Range", f"bytes */{total}")
                    self.send_header("Content-Length", "0")
                    self.send_header("Connection", "close")
                    self.end_headers()
                    return
                start, end = parsed
                chunk = data[start : end + 1]
                self._send_bytes(
                    chunk,
                    "audio/mpeg",
                    status=HTTPStatus.PARTIAL_CONTENT,
                    cache_control="public, max-age=86400",
                    head_only=head_only,
                    extra_headers={
                        "Accept-Ranges": "bytes",
                        "Content-Range": f"bytes {start}-{end}/{total}",
                    },
                )
            else:
                self._send_bytes(
                    data,
                    "audio/mpeg",
                    status=HTTPStatus.OK,
                    cache_control="public, max-age=86400",
                    head_only=head_only,
                    extra_headers={"Accept-Ranges": "bytes"},
                )

        def _handle(self, head_only: bool):
            parsed_url = urlparse(self.path)
            raw_path = unquote(parsed_url.path)

            if raw_path == "/api/audio-status":
                payload = json.dumps(audio_index.status(), ensure_ascii=False).encode("utf-8")
                self._send_bytes(payload, "application/json; charset=utf-8", head_only=head_only)
                return

            m = AUDIO_PATH_RE.match(raw_path)
            if m:
                self._send_audio(m.group(1), m.group(2), head_only=head_only)
                return

            rel = posixpath.normpath(raw_path).lstrip("/")
            if not rel or rel == ".":
                rel = "index.html"
            target = (root_resolved / rel).resolve()
            try:
                target.relative_to(root_resolved)
            except ValueError:
                self._send_bytes(b"Forbidden\n", "text/plain", status=HTTPStatus.FORBIDDEN, head_only=head_only)
                return

            if target.is_dir():
                target = target / "index.html"
            if not target.is_file():
                self._send_bytes(b"Not found\n", "text/plain", status=HTTPStatus.NOT_FOUND, head_only=head_only)
                return

            ctype, _ = mimetypes.guess_type(str(target))
            if not ctype:
                ctype = "application/octet-stream"
            if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
                ctype = f"{ctype}; charset=utf-8"
            self._send_bytes(target.read_bytes(), ctype, cache_control="no-cache", head_only=head_only)

        def do_GET(self):
            self._handle(head_only=False)

        def do_HEAD(self):
            self._handle(head_only=True)

    return EBookHandler


def resolve_app_dir(arg_dir: str) -> Path:
    if arg_dir:
        return Path(arg_dir).resolve()
    # Support both repo layout (<root>/scripts/server.py + <root>/app/) and bundled app layout
    cand = DEFAULT_REPO_ROOT / "app"
    if (cand / "index.html").is_file():
        return cand
    return DEFAULT_REPO_ROOT


def main():
    parser = argparse.ArgumentParser(description="Zero-unzip streaming server for IELTS Vocab E-Book Reader")
    parser.add_argument("--app-dir", default="", help="Path to app/ directory containing index.html")
    parser.add_argument("--extra-zip-dir", action="append", default=[], help="Additional folder(s) to scan for audio .zip packs")
    parser.add_argument("--port", type=int, default=8765, help="Port to bind (0 for automatic free port)")
    parser.add_argument("--bind", default="127.0.0.1", help="Bind address (default: 127.0.0.1)")
    parser.add_argument("--print-port", action="store_true", help="Print READY_PORT=<port> for desktop wrappers")
    args = parser.parse_args()

    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("audio/mpeg", ".mp3")
    mimetypes.add_type("text/css", ".css")

    app_dir = resolve_app_dir(args.app_dir)
    audio_index = AudioArchiveIndex(app_dir, args.extra_zip_dir)
    status = audio_index.status()

    server = ThreadedHTTPServer((args.bind, args.port), make_handler(app_dir, audio_index))
    actual_port = server.server_address[1]

    if args.print_port:
        print(f"READY_PORT={actual_port}", flush=True)
    print(
        f"Serving IELTS Vocab E-Book Reader at http://{args.bind}:{actual_port}/ "
        f"(UK={status['uk']}, US={status['us']}, archives={status['archives']})",
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        audio_index.close()


if __name__ == "__main__":
    main()
