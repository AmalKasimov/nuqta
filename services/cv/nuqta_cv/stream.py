"""Живые веб-камеры → прямой URL потока для YOLO. Видео читается потоком, на диск ничего не пишется.

Поддержано (проверено 20.12.2026):
- прямые ссылки: .m3u8 / .mp4 / rtsp:// / rtmp://
- YouTube (watch, live, embed, youtu.be) — через yt-dlp
- страницы с YouTube-плеером: worldviewstream.com, webcamtaxi.com, camstreamer.com/live (id ролика в HTML)
- SkylineWebcams — HLS hd-auth.skylinewebcams.com (нужен Referer)
- EarthCam — HLS videos-N.earthcam.com с токеном из JSON страницы
- любые страницы, где в HTML лежит .m3u8; последний шанс — общий экстрактор yt-dlp
"""
from __future__ import annotations

import html as htmllib
import json
import re
import urllib.parse
import urllib.request
from dataclasses import dataclass, field

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
YT_RE = re.compile(r"(?:youtube(?:-nocookie)?\.com/(?:watch\?v=|embed/|live/)|youtu\.be/)([A-Za-z0-9_-]{11})")
DIRECT = (".m3u8", ".mp4", "rtsp://", "rtmp://")
M3U8_RE = re.compile(r"""(https?:)?//[^\s"'<>]+?\.m3u8[^\s"'<>]*""")
IFRAME_RE = re.compile(r"""<iframe[^>]+src=["']([^"']+)["']""", re.I)


@dataclass(frozen=True)
class Source:
    url: str
    headers: dict[str, str] = field(default_factory=dict)
    provider: str = "direct"


def _unescape(s: str) -> str:
    """JSON-экранирование в HTML: \\/ и \\u002F → /."""
    return s.replace("\\u002F", "/").replace("\\/", "/").replace("\\u0026", "&")


def youtube_id(text: str) -> str | None:
    m = YT_RE.search(_unescape(text))
    return m.group(1) if m else None


def skyline(page_url: str, html: str) -> Source | None:
    m = re.search(r"""(livee?\.m3u8\?a=[A-Za-z0-9]+)""", html)
    if "skylinewebcams.com" not in page_url or not m:
        return None
    path = m.group(1).replace("livee.m3u8", "live.m3u8")
    return Source(f"https://hd-auth.skylinewebcams.com/{path}", {"Referer": "https://www.skylinewebcams.com/"}, "skylinewebcams")


def earthcam(page_url: str, html: str) -> Source | None:
    if "earthcam" not in page_url:
        return None
    s = _unescape(html)
    dom = re.search(r'"html5_streamingdomain":"([^"]+)"', s)
    path = re.search(r'"html5_streampath":"([^"]+)"', s)  # первая камера на странице = выбранная
    if not dom or not path:
        return None
    return Source(dom.group(1) + path.group(1), {"Referer": "https://www.earthcam.com/"}, "earthcam")


def generic_m3u8(page_url: str, html: str) -> Source | None:
    for m in M3U8_RE.finditer(_unescape(html)):
        u = htmllib.unescape(m.group(0))
        u = "https:" + u if u.startswith("//") else u
        return Source(u, {"Referer": page_url}, "page-m3u8")
    return None


def _fetch(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read().decode("utf-8", "replace")


def _youtube(vid: str, max_height: int) -> Source:
    import yt_dlp

    opts = {"quiet": True, "no_warnings": True, "format": f"best[height<={max_height}]/best"}
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(f"https://www.youtube.com/watch?v={vid}", download=False)
    return Source(info["url"], dict(info.get("http_headers") or {}), "youtube")


def _ytdlp_generic(url: str, max_height: int) -> Source | None:
    import yt_dlp

    opts = {"quiet": True, "no_warnings": True, "format": f"best[height<={max_height}]/best"}
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
    except Exception:
        return None
    if not info or not info.get("url") or "example.mp4" in info["url"]:
        return None
    return Source(info["url"], dict(info.get("http_headers") or {}), f"yt-dlp:{info.get('extractor_key', '?')}")


def resolve_source(url: str, max_height: int = 720, _depth: int = 0) -> Source:
    """Прямой источник для ffmpeg. Бросает SystemExit, если поток не найден."""
    if any(t in url.lower() for t in DIRECT):
        return Source(url)
    if vid := youtube_id(url):
        return _youtube(vid, max_height)
    page = _fetch(url)
    for provider in (skyline, earthcam):
        if src := provider(url, page):
            return src
    if vid := youtube_id(page):
        return _youtube(vid, max_height)
    if src := generic_m3u8(url, page):
        return src
    if _depth == 0:  # плеер во фрейме: заходим на один уровень
        for frame in IFRAME_RE.findall(page):
            frame = urllib.parse.urljoin(url, htmllib.unescape(frame))
            if frame.startswith("http") and frame != url:
                try:
                    return resolve_source(frame, max_height, 1)
                except SystemExit:
                    continue
    if src := _ytdlp_generic(url, max_height):
        return src
    raise SystemExit(f"не нашёл видеопоток на странице: {url}")


def resolve(url: str, max_height: int = 720) -> str:
    """Совместимость: только URL."""
    return resolve_source(url, max_height).url


def ffmpeg_header_args(headers: dict[str, str]) -> list[str]:
    keep = {k: v for k, v in headers.items() if k.lower() in ("referer", "user-agent", "origin", "cookie")}
    if not keep:
        return []
    return ["-headers", "".join(f"{k}: {v}\r\n" for k, v in keep.items())]


if __name__ == "__main__":  # python -m nuqta_cv.stream <url> — показать, во что резолвится
    import sys

    s = resolve_source(sys.argv[1])
    print(json.dumps({"provider": s.provider, "url": s.url[:160], "headers": list(s.headers)}, ensure_ascii=False))
