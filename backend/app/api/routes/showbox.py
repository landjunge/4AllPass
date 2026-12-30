"""Anonymous relay for fixed 4AllPass campaign and text-only story paths."""

import re
import ssl
import sys
from functools import lru_cache
from http.client import HTTPException as HTTPExchangeError
from pathlib import Path
from time import monotonic
from urllib.error import HTTPError, URLError
from urllib.request import (
    HTTPSHandler,
    HTTPRedirectHandler,
    ProxyHandler,
    Request,
    build_opener,
)

from fastapi import APIRouter, Depends, HTTPException, Request as IncomingRequest
from app.api.deps import get_session_store
from app.api.rate_limit import enforce_rate_limit
from fastapi.responses import Response

from app.core.config import get_settings

router = APIRouter()

SOURCE = "https://v2202608211799501333.goodsrv.de/showbox/v1/4allpass"
PACKAGE = re.compile(
    r"pakete/[A-Za-z0-9][A-Za-z0-9_-]{0,63}/[A-Za-z0-9][A-Za-z0-9._-]{0,63}/"
    r"(?:projekt\.json|medien/[A-Za-z0-9][A-Za-z0-9._-]{0,62}\.(?:png|mp4))"
)
MIME_AND_LIMIT = {
    "json": ("application/json", 64 * 1024),
    "png": ("image/png", 20 * 1024 * 1024),
    "mp4": ("video/mp4", 20 * 1024 * 1024),
}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@lru_cache(maxsize=1)
def public_asset_opener():
    # A frozen Mac sidecar may carry a build-host OpenSSL trust path. Use the
    # system's public CA bundle for this one fixed HTTPS feed.
    macos_roots = Path("/etc/ssl/cert.pem")
    cafile = (
        str(macos_roots) if sys.platform == "darwin" and macos_roots.is_file() else None
    )
    context = ssl.create_default_context(cafile=cafile)
    return build_opener(ProxyHandler({}), NoRedirect, HTTPSHandler(context=context))


def open_public_asset(request: Request, *, timeout: float):
    return public_asset_opener().open(request, timeout=timeout)


def read_public_asset(side: str, asset: str, mime: str, limit: int) -> bytes:
    url = (
        f"https://raw.githubusercontent.com/landjunge/KirasShowbox/main/stories/4allpass/{asset}"
        if side == "story"
        else f"{SOURCE}/{side}/{asset}"
    )
    upstream = Request(url, headers={"Accept": mime, "Accept-Encoding": "identity"})
    deadline = monotonic() + 10
    try:
        with open_public_asset(upstream, timeout=4) as response:
            if (
                response.headers.get_content_type()
                not in ({mime, "text/plain"} if side == "story" else {mime})
                or response.headers.get("Content-Encoding", "identity") != "identity"
            ):
                raise HTTPException(502, "Unexpected Showbox media format")
            length = response.headers.get("Content-Length")
            if length is not None and not 0 < int(length) <= limit:
                raise HTTPException(502, "Unexpected Showbox asset length")
            payload = bytearray()
            while True:
                chunk = response.read1(min(65536, limit - len(payload) + 1))
                if not chunk:
                    break
                payload.extend(chunk)
                if len(payload) > limit or monotonic() > deadline:
                    raise HTTPException(
                        502, "Showbox asset download exceeded its bounds"
                    )
            if not payload or (length is not None and len(payload) != int(length)):
                raise HTTPException(502, "Incomplete Showbox asset")
            return bytes(payload)
    except HTTPError as error:
        raise HTTPException(
            404 if error.code == 404 else 502, "Showbox asset unavailable"
        ) from None
    except (URLError, OSError, ValueError, HTTPExchangeError):
        raise HTTPException(502, "Showbox asset unavailable") from None


async def limit_assets(request: IncomingRequest, store=Depends(get_session_store)):
    await enforce_rate_limit(store, request, "public-asset", limit=120, window_seconds=60)


@router.get("/showbox/v1/4allpass/{side}/{asset:path}", dependencies=[Depends(limit_assets)])
def showbox_asset(side: str, asset: str, request: IncomingRequest) -> Response:
    story = side == "story" and asset in {"de.json", "en.json"}
    if (not story and side not in {"links", "rechts"}) or request.url.query:
        raise HTTPException(404, "Unknown Showbox path")
    if (
        not story
        and asset != "current.json"
        and (".." in asset or not PACKAGE.fullmatch(asset))
    ):
        raise HTTPException(404, "Unknown Showbox path")
    mime, limit = MIME_AND_LIMIT[asset.rsplit(".", 1)[-1]]
    body = read_public_asset(side, asset, mime, 65536 if story else limit)
    cache = (
        "no-store"
        if story or asset == "current.json"
        else "public, max-age=31536000, immutable"
    )
    headers = {"Cache-Control": cache, "X-Content-Type-Options": "nosniff"}
    # This anonymous route accepts the macOS scheme only on the owned local API.
    if (
        get_settings().is_local()
        and request.headers.get("origin") == "tauri://localhost"
    ):
        headers.update(
            {"Access-Control-Allow-Origin": "tauri://localhost", "Vary": "Origin"}
        )
    return Response(body, media_type=mime, headers=headers)
