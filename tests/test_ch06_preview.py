"""CH-06: password-protected private preview, fail-closed gating and pack loading."""
import base64, io, json, tarfile

import pytest
from flask import Flask
from werkzeug.security import generate_password_hash

from christmas import pack
from christmas.web import bp, RELEASE

PASSWORD = "correct horse battery"


def make_app(tmp_path, **config):
    import christmas.web as web
    web._attempts.update(failures=0, locked_until=0.0)
    app = Flask(__name__, root_path=str(__import__("pathlib").Path(__file__).resolve().parents[1]))
    app.config.update(config)
    app.register_blueprint(bp)
    return app


def preview(tmp_path, **extra):
    return make_app(tmp_path, CHRISTMAS_PREVIEW_HASH=generate_password_hash(PASSWORD), CHRISTMAS_SECRET_KEY="k" * 40,
                    CHRISTMAS_PRIVATE_DIR=str(tmp_path), **extra)


def test_closed_without_configuration(tmp_path):
    c = make_app(tmp_path).test_client()
    for url in ("/christmas", "/christmas/login", "/api/christmas/campaign", "/static/christmas/game.js"):
        assert c.get(url, environ_overrides={"REMOTE_ADDR": "8.8.8.8"}).status_code == 404, url


def test_weak_or_missing_signing_key_fails_closed(tmp_path):
    app = make_app(tmp_path, CHRISTMAS_PREVIEW_HASH=generate_password_hash(PASSWORD), CHRISTMAS_SECRET_KEY="short")
    assert app.test_client().get("/christmas/login").status_code == 404


def test_unauthenticated_requests_are_refused(tmp_path):
    c = preview(tmp_path).test_client()
    r = c.get("/christmas"); assert r.status_code == 303 and r.headers["Location"].endswith("/christmas/login")
    assert c.get("/api/christmas/campaign?campaign=christmas-2026").status_code == 401
    assert c.get("/api/christmas/roads?campaign=christmas-2026").status_code == 401
    assert c.post("/api/christmas/complete", json={}).status_code == 401
    assert c.get("/api/christmas/media/x.png").status_code == 401
    assert c.get("/static/christmas/game.js").status_code == 404
    assert c.get("/christmas/login").status_code == 200


def test_login_cookie_flags_and_access(tmp_path):
    app = preview(tmp_path)
    c = app.test_client()
    bad = c.post("/christmas/login", data={"password": "nope"}); assert bad.status_code == 401
    ok = c.post("/christmas/login", data={"password": PASSWORD}, headers={"X-Forwarded-Proto": "https"})
    assert ok.status_code == 303
    cookie = ok.headers["Set-Cookie"]
    assert "HttpOnly" in cookie and "Secure" in cookie and "SameSite=Lax" in cookie
    assert c.get("/christmas").status_code == 200
    assert c.get("/static/christmas/game.js").status_code == 200
    assert c.get("/christmas", headers={}).headers["X-Robots-Tag"].startswith("noindex")
    c.post("/christmas/logout"); assert c.get("/christmas").status_code == 303


def test_forged_cookie_rejected(tmp_path):
    c = preview(tmp_path).test_client()
    c.set_cookie("christmas_preview", "ok"); assert c.get("/christmas").status_code == 303
    from itsdangerous import URLSafeTimedSerializer
    forged = URLSafeTimedSerializer("x" * 40, salt="christmas-preview-v1").dumps("ok")
    c.set_cookie("christmas_preview", forged); assert c.get("/christmas").status_code == 303


def test_brute_force_lockout(tmp_path):
    c = preview(tmp_path).test_client()
    import christmas.web as web
    import time as _t
    real = web.time.sleep; web.time.sleep = lambda s: None
    try:
        for _ in range(5): assert c.post("/christmas/login", data={"password": "x"}).status_code == 401
        assert c.post("/christmas/login", data={"password": PASSWORD}).status_code == 429
    finally:
        web.time.sleep = real


def test_cross_origin_post_blocked(tmp_path):
    c = preview(tmp_path).test_client()
    c.post("/christmas/login", data={"password": PASSWORD})
    assert c.post("/api/christmas/complete", json={}, headers={"Origin": "https://evil.example"}).status_code == 403


def test_local_mode_still_loopback_only(tmp_path):
    c = make_app(tmp_path, CHRISTMAS_HUNT_LOCAL=True).test_client()
    assert c.get("/christmas", base_url="http://localhost").status_code == 200
    assert c.get("/christmas", base_url="http://example.com").status_code == 404
    assert c.get("/christmas", environ_overrides={"REMOTE_ADDR": "8.8.8.8"}, base_url="http://localhost").status_code == 404


def archive(entries):
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        for name, data in entries.items():
            info = tarfile.TarInfo(name); info.size = len(data); tar.addfile(info, io.BytesIO(data))
    return base64.b64encode(buffer.getvalue())


def test_pack_roundtrip_and_split(tmp_path):
    data = archive({"christmas-2026/campaign.json": b'{"id":"x"}'})
    (tmp_path / "christmas-pack-1.b64").write_bytes(data[:50]); (tmp_path / "christmas-pack-2.b64").write_bytes(data[50:])
    out = pack.extract(sorted(str(p) for p in tmp_path.glob("christmas-pack-*.b64")), tmp_path / "out")
    assert json.loads((out / "christmas-2026" / "campaign.json").read_text()) == {"id": "x"}


def test_pack_rejects_path_escape_and_garbage(tmp_path):
    f = tmp_path / "p.b64"; f.write_bytes(archive({"../evil.txt": b"x"}))
    with pytest.raises(pack.PackError): pack.extract([str(f)], tmp_path / "out")
    f.write_bytes(b"not base64 !!"); 
    with pytest.raises(pack.PackError): pack.extract([str(f)], tmp_path / "out")
    assert not (tmp_path / "evil.txt").exists()


def test_build_identifier_shown_only_after_login(tmp_path, monkeypatch):
    monkeypatch.setenv("RENDER_GIT_COMMIT", "abc1234def5678")
    c = preview(tmp_path).test_client()
    assert b"abc1234" not in c.get("/christmas/login").data
    c.post("/christmas/login", data={"password": PASSWORD})
    assert f"{RELEASE} · abc1234" in c.get("/christmas").get_data(as_text=True)
