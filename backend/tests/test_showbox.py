from email.message import Message
from io import BytesIO

from fastapi.testclient import TestClient

from app.api.routes import showbox
from app.main import create_app, local_csp


def test_showbox_download_uses_a_fixed_public_channel_and_no_request_credentials(
    monkeypatch,
):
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
    url = "/api/showbox/v1/4allpass/rechts/current.json"
    result = client.get(
        url, headers={"Authorization": "Bearer demo-only", "Cookie": "demo=only"}
    )
    assert result.status_code == 200 and result.json() == {}
    assert result.headers["Cache-Control"] == "no-store"
    request, timeout = requested[0]
    assert request.full_url == showbox.SOURCE + "/rechts/current.json"
    assert request.get_method() == "GET" and timeout <= 4
    assert (
        request.get_header("Authorization") is None
        and request.get_header("Cookie") is None
    )
    assert client.get(url + "?source=other").status_code == 404
    assert (
        client.get("/api/showbox/v1/threaddesk/rechts/current.json").status_code == 404
    )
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
    result = client.get(
        "/api/showbox/v1/4allpass/links/pakete/hinweis/1/medien/karte.png"
    )
    assert result.status_code == 502 and "unusable" not in result.text
    csp = local_csp("http://127.0.0.1:8788").decode()
    assert "connect-src 'self' http://127.0.0.1:8788;" in csp
    assert "img-src 'self' data: blob:; media-src blob:;" in csp


def test_story_relay_is_bound_to_the_vault_and_anonymous(monkeypatch):
    def upstream(request, *, timeout):
        assert (
            request.full_url
            == "https://raw.githubusercontent.com/landjunge/KirasShowbox/main/stories/4allpass/de.json"
        )
        assert not request.has_header("Authorization") and not request.has_header(
            "Cookie"
        )
        response = BytesIO(b"{}")
        response.headers = Message()
        response.headers["Content-Type"] = "text/plain"
        return response

    monkeypatch.setattr(showbox, "open_public_asset", upstream)
    client = TestClient(create_app())
    base = "/api/showbox/v1/4allpass/story/"
    assert (
        client.get(
            base + "de.json", headers={"Authorization": "Bearer example"}
        ).status_code
        == 200
    )
    for other in ("de.json?url=other", "threaddesk/de.json", "current.json", "de.js"):
        assert client.get(base + other).status_code == 404


def test_public_asset_limit_precedes_network(monkeypatch):
    from app.core.sessions import MemorySessionStore
    from app.api.deps import get_session_store
    app = create_app()
    store = MemorySessionStore()
    app.dependency_overrides[get_session_store] = lambda: store
    hits = []
    monkeypatch.setattr(showbox, "read_public_asset", lambda *args: hits.append(True) or b"{}")
    with TestClient(app) as client:
        for i in range(121):
            result = client.get("/api/showbox/v1/4allpass/links/current.json")
            assert result.status_code == (200 if i < 120 else 429)
    assert len(hits) == 120
