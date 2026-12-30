import sys
from pathlib import Path

SERVER_ROOT = Path(__file__).resolve().parent.parent
if str(SERVER_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVER_ROOT))

from fastapi.testclient import TestClient

from core.config import settings
from main import app


def test_health_and_models():
    with TestClient(app) as client:
        res = client.get("/health")
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "ok"
        assert "vramTotalGb" in body

        models = client.get("/api/v1/models").json()
        assert any(m["id"] == "deepseek-chat-cloud" for m in models)
        assert any(m["id"] == "brush-3dgs" for m in models)


def test_resource_guard_cloud_bypass_and_game_mode_block():
    with TestClient(app) as client:
        # Enable game mode -> local 3D model should be blocked with cloud fallback suggestion
        r_pol = client.patch("/api/v1/guard/policy", json={"gameMode": True})
        assert r_pol.status_code == 200

        r_local = client.post(
            "/api/v1/guard/check",
            json={"actionType": "run-task", "modelId": "hunyuan3d-v2"},
        )
        assert r_local.status_code == 200
        verdict = r_local.json()
        assert verdict["allowed"] is False
        assert any(b["code"] == "GAME_MODE_ACTIVE" for b in verdict["blockers"])
        assert any(s["action"] == "fallback-cloud" for s in verdict["suggestions"])

        # Cloud fallback model bypasses local GPU lock & game mode
        r_cloud = client.post(
            "/api/v1/guard/check",
            json={"actionType": "run-task", "modelId": "runninghub-hunyuan3d-cloud"},
        )
        assert r_cloud.status_code == 200
        assert r_cloud.json()["allowed"] is True

        # Reset game mode
        client.patch("/api/v1/guard/policy", json={"gameMode": False})


def test_dify_internal_dispatch_and_asset_range_and_ue5_zip():
    with TestClient(app) as client:
        # Reject invalid secret
        r_bad = client.post(
            "/api/v1/internal/dispatch/3dgs",
            json={"category": "3dgs", "modelId": "brush-3dgs", "prompt": "test"},
        )
        assert r_bad.status_code == 403

        # Valid Dify internal callback returns task ticket immediately
        r_ok = client.post(
            "/api/v1/internal/dispatch/3dgs",
            headers={"X-Internal-Secret": settings.internal_secret},
            json={"category": "3dgs", "modelId": "brush-3dgs", "prompt": "Studio Courtyard 3DGS"},
        )
        assert r_ok.status_code == 200
        assert r_ok.json()["ok"] is True

        # Verify archived asset supports HTTP Range streaming and UE5 ZIP export
        import time

        time.sleep(0.6)
        assets = client.get("/api/v1/assets").json()
        assert len(assets) >= 1
        aid = assets[0]["id"]

        r_range = client.get(f"/api/v1/assets/{aid}/file/preview", headers={"Range": "bytes=0-15"})
        assert r_range.status_code == 206
        assert "bytes 0-15/" in r_range.headers["content-range"]

        r_zip = client.get(f"/api/v1/assets/{aid}/export/ue5")
        assert r_zip.status_code == 200
        assert r_zip.headers["content-type"] == "application/zip"


def test_demo_token_readonly_enforcement_and_chat_sse():
    with TestClient(app) as client:
        tok_res = client.post(
            "/api/v1/auth/demo-token",
            json={"label": "Interviewer Test", "max_quota": 2},
        )
        assert tok_res.status_code == 200
        url = tok_res.json()["url"]
        demo_tok = url.split("demo_token=")[1]

        # Demo user cannot modify guard policy
        r_forbid = client.patch(
            "/api/v1/guard/policy",
            headers={"Authorization": f"Bearer {demo_tok}"},
            json={"gameMode": True},
        )
        assert r_forbid.status_code == 403

        # Demo user can call SSE chat within quota
        r_sse = client.post(
            "/api/v1/chat/stream",
            headers={"Authorization": f"Bearer {demo_tok}"},
            json={"prompt": "Hello Kun Studio", "modelId": "deepseek-chat-cloud"},
        )
        assert r_sse.status_code == 200
        assert "data:" in r_sse.text
