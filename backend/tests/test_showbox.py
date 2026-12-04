from email.message import Message
from io import BytesIO
from urllib.error import URLError

import pytest
from fastapi.testclient import TestClient

from app.api.routes import showbox
from app.main import create_app


@pytest.mark.parametrize("side", ["links", "rechts"])
def test_showbox_download_uses_a_fixed_channel_and_no_client_credentials(monkeypatch, side):
    requested = []

    def upstream(request, *, timeout):
        requested.append((request, timeout))
        response = BytesIO(b"{}")
        response.headers = Message()
        response.headers["Content-Type"] = "application/json"
        response.headers["Content-Length"] = "2"
        return response

    monkeypatch.setattr(showbox, "open_public_asset", upstream)
    client = TestClient(create_app())
    url = f"/api/showbox/v1/4allpass/{side}/current.json"
    result = client.get(url, headers={"Authorization": "Bearer demo-only", "Cookie": "demo=only"})
    assert result.status_code == 200 and result.json() == {}
    assert result.headers["Cache-Control"] == "no-store"
    request, timeout = requested[0]
    assert request.full_url == f"{showbox.SOURCE}/{side}/current.json"
    assert request.get_method() == "GET" and timeout <= 4
    assert request.get_header("Authorization") is None and request.get_header("Cookie") is None
    assert client.get(url + "?source=other").status_code == 404
    assert client.get("/api/showbox/v1/threaddesk/rechts/current.json").status_code == 404
    assert client.get("/api/showbox/v1/4allpass/mitte/current.json").status_code == 404
    assert len(requested) == 1


def test_showbox_declines_an_upstream_type_mismatch(monkeypatch):
    def upstream(_request, *, timeout):
        response = BytesIO(b"unusable")
        response.headers = Message()
        response.headers["Content-Type"] = "text/html"
        return response

    monkeypatch.setattr(showbox, "open_public_asset", upstream)
    client = TestClient(create_app())
    result = client.get("/api/showbox/v1/4allpass/links/pakete/hinweis/1/medien/karte.png")
    assert result.status_code == 502 and "unusable" not in result.text


def test_showbox_does_not_expose_transport_errors(monkeypatch):
    def upstream(_request, *, timeout):
        raise URLError("private transport detail")

    monkeypatch.setattr(showbox, "open_public_asset", upstream)
    client = TestClient(create_app())
    result = client.get("/api/showbox/v1/4allpass/rechts/current.json")
    assert result.status_code == 502
    assert result.json() == {"detail": "Showbox asset unavailable"}
