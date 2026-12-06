"""RAK Downloader Suite Backend — FastAPI + yt-dlp + Cobalt Fallback."""

import asyncio
import os
import re
import shutil
import tempfile
import uuid
from pathlib import Path
from typing import Any, Optional
from urllib.parse import quote

import httpx
import yt_dlp
from fastapi import BackgroundTasks, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

app = FastAPI(title="RAK Downloader Suite API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Limit concurrent heavy downloads so small/free hosting instances stay stable.
DOWNLOAD_SEMAPHORE = asyncio.Semaphore(int(os.getenv("MAX_CONCURRENT_DOWNLOADS", "2")))
MAX_FILESIZE_BYTES = int(os.getenv("MAX_FILESIZE_MB", "400")) * 1024 * 1024
COBALT_API_URL = os.getenv("COBALT_API_URL", "https://api.cobalt.tools").rstrip("/")
COBALT_API_KEY = os.getenv("COBALT_API_KEY", "")

QUALITY_MAP = {
    "4k": "bestvideo[height<=2160]+bestaudio/best[height<=2160]/best",
    "2k": "bestvideo[height<=1440]+bestaudio/best[height<=1440]/best",
    "1080p": "bestvideo[height<=1080]+bestaudio/best[height<=1080]/best",
    "720p": "bestvideo[height<=720]+bestaudio/best[height<=720]/best",
    "480p": "bestvideo[height<=480]+bestaudio/best[height<=480]/best",
    "360p": "bestvideo[height<=360]+bestaudio/best[height<=360]/best",
    "240p": "bestvideo[height<=240]+bestaudio/best[height<=240]/best",
    "best": "bestvideo+bestaudio/best",
    "mp3": "bestaudio/best",
}

COBALT_QUALITY_MAP = {
    "4k": "2160",
    "2k": "1440",
    "1080p": "1080",
    "720p": "720",
    "480p": "480",
    "360p": "360",
    "240p": "240",
    "best": "max",
    "mp3": "128",
}


class AnalyzeRequest(BaseModel):
    url: str
    quality: str = "1080p"
    remove_watermark: bool = True


class ChannelScanRequest(BaseModel):
    url: str
    prefix: str = ""
    limit: int = 200


def sanitize_filename(name: str, max_len: int = 80) -> str:
    cleaned = re.sub(r'[\\/*?:"<>|\r\n]+', "_", name).strip(" ._")
    return (cleaned[:max_len] or "video").strip(" ._")


def detect_platform(url: str) -> str:
    low = url.lower()
    if "tiktok.com" in low:
        return "TikTok"
    if "youtube.com" in low or "youtu.be" in low:
        return "YouTube"
    if "instagram.com" in low:
        return "Instagram"
    if "facebook.com" in low or "fb.watch" in low:
        return "Facebook"
    if "snapchat.com" in low:
        return "Snapchat"
    return "Video"


def format_duration(seconds: Optional[float]) -> str:
    if not seconds:
        return "0:00"
    total = int(seconds)
    hrs, rem = divmod(total, 3600)
    mins, secs = divmod(rem, 60)
    if hrs > 0:
        return f"{hrs}:{mins:02d}:{secs:02d}"
    return f"{mins}:{secs:02d}"


def format_size(size_bytes: Optional[int]) -> str:
    if not size_bytes or size_bytes <= 0:
        return "HD"
    mb = size_bytes / (1024 * 1024)
    return f"{mb:.1f} MB"


def base_ydl_opts() -> dict[str, Any]:
    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "socket_timeout": 20,
        "retries": 3,
        "http_headers": {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/131.0.0.0 Safari/537.36"
            )
        },
    }
    cookies_file = os.getenv("YTDLP_COOKIES_FILE")
    if cookies_file and Path(cookies_file).exists():
        opts["cookiefile"] = cookies_file
    return opts


async def try_cobalt(url: str, quality: str) -> Optional[dict[str, Any]]:
    """Fallback to Cobalt API when yt-dlp fails or hits rate limits."""
    if not COBALT_API_URL:
        return None
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    if COBALT_API_KEY:
        headers["Authorization"] = f"Api-Key {COBALT_API_KEY}"

    payload: dict[str, Any] = {
        "url": url,
        "videoQuality": COBALT_QUALITY_MAP.get(quality, "1080"),
        "filenameStyle": "pretty",
    }
    if quality == "mp3":
        payload["downloadMode"] = "audio"
        payload["audioFormat"] = "mp3"

    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(f"{COBALT_API_URL}/", json=payload, headers=headers)
            if resp.status_code != 200:
                return None
            data = resp.json()
            if data.get("status") in ("tunnel", "redirect") and data.get("url"):
                return {
                    "download_url": data["url"],
                    "filename": data.get("filename") or f"RAK_Video_{uuid.uuid4().hex[:6]}.mp4",
                }
            if data.get("status") == "picker" and data.get("picker"):
                first = data["picker"][0]
                return {
                    "download_url": first.get("url"),
                    "filename": f"RAK_Video_{uuid.uuid4().hex[:6]}.mp4",
                }
    except Exception:
        return None
    return None


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {"status": "online", "ok": True, "service": "RAK Downloader Suite"}


@app.post("/api/analyze")
async def analyze_video(req: AnalyzeRequest) -> JSONResponse:
    url = req.url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL is required")

    platform = detect_platform(url)

    def _extract() -> dict[str, Any]:
        opts = base_ydl_opts()
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
            if "entries" in info and info["entries"]:
                info = info["entries"][0]
            return info

    try:
        info = await asyncio.to_thread(_extract)
        title = info.get("title") or f"{platform} Video"
        duration = format_duration(info.get("duration"))
        thumbnail = info.get("thumbnail") or ""
        filesize = info.get("filesize") or info.get("filesize_approx")
        uploader = info.get("uploader") or info.get("channel") or ""
        return JSONResponse(
            {
                "ok": True,
                "platform": platform,
                "title": title,
                "duration": duration,
                "thumbnail": thumbnail,
                "filesize": format_size(filesize),
                "uploader": uploader,
                "quality": req.quality.upper(),
                "url": url,
            }
        )
    except Exception as exc:
        cobalt = await try_cobalt(url, req.quality)
        if cobalt:
            return JSONResponse(
                {
                    "ok": True,
                    "platform": platform,
                    "title": cobalt["filename"],
                    "duration": "0:00",
                    "thumbnail": "",
                    "filesize": "HD",
                    "uploader": "Cobalt Engine",
                    "quality": req.quality.upper(),
                    "url": url,
                    "engine": "cobalt",
                }
            )
        raise HTTPException(status_code=422, detail=f"Could not analyze link: {str(exc)[:180]}")


@app.post("/api/channel-scan")
async def channel_scan(req: ChannelScanRequest) -> JSONResponse:
    url = req.url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="Channel/Profile URL is required")

    platform = detect_platform(url)
    limit = max(1, min(req.limit, 300))

    def _scan() -> dict[str, Any]:
        opts = base_ydl_opts()
        opts["noplaylist"] = False
        opts["extract_flat"] = "in_playlist"
        opts["playlistend"] = limit
        with yt_dlp.YoutubeDL(opts) as ydl:
            return ydl.extract_info(url, download=False)

    try:
        info = await asyncio.to_thread(_scan)
        entries = info.get("entries") or []
        channel_name = info.get("uploader") or info.get("channel") or info.get("title") or "channel"
        videos = []
        for idx, entry in enumerate(entries, start=1):
            if not entry:
                continue
            vid_url = entry.get("webpage_url") or entry.get("url")
            if not vid_url:
                continue
            thumbs = entry.get("thumbnails") or []
            thumb = entry.get("thumbnail") or (thumbs[-1].get("url") if thumbs else "")
            height = entry.get("height")
            videos.append(
                {
                    "index": idx,
                    "id": entry.get("id") or str(idx),
                    "title": entry.get("title") or f"{platform} Video #{idx}",
                    "url": vid_url,
                    "thumbnail": thumb,
                    "duration": format_duration(entry.get("duration")),
                    "platform": platform,
                    "channel": f"@{channel_name.lstrip('@')}",
                    "filesize": format_size(entry.get("filesize") or entry.get("filesize_approx")),
                    "quality": f"{height}p" if height else "HD",
                }
            )
        return JSONResponse(
            {
                "ok": True,
                "count": len(videos),
                "channel": channel_name,
                "platform": platform,
                "videos": videos,
            }
        )
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Channel scan failed: {str(exc)[:180]}")


@app.get("/api/download")
async def download_video(
    background_tasks: BackgroundTasks,
    url: str = Query(..., description="Video URL"),
    quality: str = Query("1080p", description="Quality key"),
    remove_watermark: bool = Query(True),
    prefix: str = Query("", description="Optional filename prefix"),
):
    url = url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL is required")

    q_key = quality.lower()
    fmt = QUALITY_MAP.get(q_key, QUALITY_MAP["best"])
    platform = detect_platform(url)

    async with DOWNLOAD_SEMAPHORE:
        tmp_dir = Path(tempfile.mkdtemp(prefix="rak_dl_"))

        def _cleanup() -> None:
            shutil.rmtree(tmp_dir, ignore_errors=True)

        def _download_ytdlp() -> tuple[Path, str]:
            opts = base_ydl_opts()
            opts["format"] = fmt
            opts["max_filesize"] = MAX_FILESIZE_BYTES
            opts["outtmpl"] = str(tmp_dir / "%(title).70s_%(id)s.%(ext)s")
            if q_key == "mp3":
                opts["postprocessors"] = [
                    {
                        "key": "FFmpegExtractAudio",
                        "preferredcodec": "mp3",
                        "preferredquality": "192",
                    }
                ]
            else:
                opts["merge_output_format"] = "mp4"

            with yt_dlp.YoutubeDL(opts) as ydl:
                info = ydl.extract_info(url, download=True)
                if "entries" in info and info["entries"]:
                    info = info["entries"][0]
                files = [p for p in tmp_dir.iterdir() if p.is_file()]
                if not files:
                    raise RuntimeError("No output file produced")
                out_file = max(files, key=lambda p: p.stat().st_size)
                raw_title = info.get("title") or f"{platform}_Video"
                ext = out_file.suffix or (".mp3" if q_key == "mp3" else ".mp4")
                safe_title = sanitize_filename(raw_title)
                if prefix.strip():
                    safe_prefix = sanitize_filename(prefix.strip(), max_len=30)
                    final_name = f"{safe_prefix}_{safe_title}{ext}"
                else:
                    final_name = f"{safe_title}{ext}"
                return out_file, final_name

        try:
            out_file, final_name = await asyncio.to_thread(_download_ytdlp)
            background_tasks.add_task(_cleanup)
            media_type = "audio/mpeg" if final_name.endswith(".mp3") else "video/mp4"
            return FileResponse(
                path=str(out_file),
                filename=final_name,
                media_type=media_type,
                headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(final_name)}"},
            )
        except Exception as exc:
            _cleanup()
            cobalt = await try_cobalt(url, q_key)
            if cobalt and cobalt.get("download_url"):
                return RedirectResponse(url=cobalt["download_url"], status_code=302)
            raise HTTPException(status_code=422, detail=f"Download failed: {str(exc)[:180]}")


# Serve static frontend if present (useful for local & single-container Render runs)
FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
