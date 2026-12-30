import struct
import sys
import tempfile
from pathlib import Path

SERVER_ROOT = Path(__file__).resolve().parent.parent
if str(SERVER_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVER_ROOT))

from fastapi.testclient import TestClient

from adapters.comfyui import extract_comfyui_output_entries, render_workflow_template
from adapters.gsplat_worker import convert_binary_ply_to_splat
from collectors.hardware import parse_lhm_tree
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

        r_cloud = client.post(
            "/api/v1/guard/check",
            json={"actionType": "run-task", "modelId": "runninghub-hunyuan3d-cloud"},
        )
        assert r_cloud.status_code == 200
        assert r_cloud.json()["allowed"] is True

        client.patch("/api/v1/guard/policy", json={"gameMode": False})


def test_dify_internal_dispatch_and_asset_range_and_ue5_zip():
    with TestClient(app) as client:
        r_bad = client.post(
            "/api/v1/internal/dispatch/3dgs",
            json={"category": "3dgs", "modelId": "brush-3dgs", "prompt": "test"},
        )
        assert r_bad.status_code == 403

        r_ok = client.post(
            "/api/v1/internal/dispatch/3dgs",
            headers={"X-Internal-Secret": settings.internal_secret},
            json={"category": "3dgs", "modelId": "brush-3dgs", "prompt": "Studio Courtyard 3DGS"},
        )
        assert r_ok.status_code == 200
        assert r_ok.json()["ok"] is True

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

        r_forbid = client.patch(
            "/api/v1/guard/policy",
            headers={"Authorization": f"Bearer {demo_tok}"},
            json={"gameMode": True},
        )
        assert r_forbid.status_code == 403

        r_sse = client.post(
            "/api/v1/chat/stream",
            headers={"Authorization": f"Bearer {demo_tok}"},
            json={"prompt": "Hello Kun Studio", "modelId": "deepseek-chat-cloud"},
        )
        assert r_sse.status_code == 200
        assert "data:" in r_sse.text


def test_lhm_sensor_tree_parser():
    mock_tree = {
        "Text": "Computer",
        "Children": [
            {
                "Text": "AMD Ryzen 9 7950X CPU",
                "Children": [
                    {"Text": "Temperatures", "Children": [{"Text": "Core (Tctl/Tdie)", "Value": "62.4 °C"}]},
                    {"Text": "Powers", "Children": [{"Text": "Package", "Value": "88.5 W"}]},
                    {"Text": "Clocks", "Children": [{"Text": "Core #1", "Value": "5150.0 MHz"}]},
                ],
            },
            {
                "Text": "Generic Memory",
                "Children": [
                    {
                        "Text": "Temperatures",
                        "Children": [
                            {"Text": "DIMM #1", "Value": "41.5 °C"},
                            {"Text": "DIMM #2", "Value": "42.8 °C"},
                        ],
                    }
                ],
            },
            {
                "Text": "Samsung 990 PRO NVMe SSD",
                "Children": [
                    {"Text": "Temperatures", "Children": [{"Text": "Composite Temperature", "Value": "39.0 °C"}]}
                ],
            },
        ],
    }
    parsed = parse_lhm_tree(mock_tree)
    assert parsed["cpu_temp"] == 62.4
    assert parsed["cpu_power"] == 88.5
    assert parsed["cpu_clock_ghz"] == 5.15
    assert len(parsed["dimms"]) == 2
    assert parsed["dimms"][1]["tempC"] == 42.8
    assert parsed["disk_temp"] == 39.0


def test_comfyui_template_and_history_extraction():
    wf = render_workflow_template(
        "text2img_api.json",
        {"PROMPT": "Minimalist studio", "WIDTH": 1024, "HEIGHT": 1024, "STEPS": 8, "SEED": 42},
    )
    assert wf["3"]["inputs"]["steps"] == 8
    assert wf["6"]["inputs"]["text"] == "Minimalist studio"

    entries = extract_comfyui_output_entries(
        {
            "outputs": {
                "9": {"images": [{"filename": "kun_0001.png", "subfolder": "", "type": "output"}]},
                "4": {"meshes": [{"filename": "asset.glb", "subfolder": "3d", "type": "output"}]},
            }
        }
    )
    assert len(entries) == 2
    assert entries[1]["filename"] == "asset.glb"


def test_3dgs_video_upload_and_binary_ply_to_splat():
    with TestClient(app) as client:
        res = client.post(
            "/api/v1/tasks/upload-video",
            files={"file": ("courtyard_scan.mov", b"fake-mp4-video-bytes-123456", "video/quicktime")},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["uploadId"].startswith("vid_")
        assert body["filename"] == "courtyard_scan.mov"

        r_voice = client.post(
            "/api/v1/voice/transcribe",
            files={"file": ("cmd.webm", b"fake-audio", "audio/webm")},
        )
        assert r_voice.status_code == 200
        assert r_voice.json()["vramGb"] == 0.0

    # Test real binary_little_endian .ply -> compact 32-byte .splat conversion
    with tempfile.TemporaryDirectory() as td:
        ply_p = Path(td) / "test.ply"
        splat_p = Path(td) / "test.splat"
        header = (
            "ply\nformat binary_little_endian 1.0\nelement vertex 2\n"
            "property float x\nproperty float y\nproperty float z\n"
            "property float f_dc_0\nproperty float f_dc_1\nproperty float f_dc_2\n"
            "property float opacity\n"
            "property float scale_0\nproperty float scale_1\nproperty float scale_2\n"
            "property float rot_0\nproperty float rot_1\nproperty float rot_2\nproperty float rot_3\n"
            "end_header\n"
        ).encode("ascii")
        v1 = struct.pack("<14f", 0.1, 0.2, 0.3, 0.5, 0.5, 0.5, 1.5, -3.0, -3.0, -3.0, 1.0, 0.0, 0.0, 0.0)
        v2 = struct.pack("<14f", -0.4, 0.5, 0.6, 0.2, 0.3, 0.4, 2.0, -2.5, -2.5, -2.5, 1.0, 0.0, 0.0, 0.0)
        ply_p.write_bytes(header + v1 + v2)

        n = convert_binary_ply_to_splat(ply_p, splat_p)
        assert n == 2
        assert splat_p.stat().st_size == 64


def test_p0_security_and_missing_routes_and_chat_persistence():
    with TestClient(app) as client:
        # 1. Proxied request (Cloudflare Tunnel) with NO token MUST be rejected (401), never promoted to owner!
        r_cf = client.patch(
            "/api/v1/guard/policy",
            headers={"CF-Connecting-IP": "203.0.113.42"},
            json={"gameMode": True},
        )
        assert r_cf.status_code == 401

        r_me = client.get("/api/v1/auth/me", headers={"CF-Connecting-IP": "203.0.113.42"})
        assert r_me.status_code == 200
        assert r_me.json()["role"] == "anonymous"

        # 2. Models endpoint returns full ModelProfile fields (no undefined crashes on ModelsPage)
        models = client.get("/api/v1/models").json()
        assert len(models) >= 10
        for m in models:
            assert m["family"]
            assert m["quantization"]
            assert m["description"]

        # 3. /models/{id}/load, /tasks/upload-image, /tasks/{id}/cancel, and /v1/chat/completions exist
        r_load = client.post("/api/v1/models/qwen3-14b-q4/load")
        assert r_load.status_code == 200

        r_img = client.post(
            "/api/v1/tasks/upload-image",
            files={"file": ("concept.png", b"\x89PNG\r\n\x1a\nfake", "image/png")},
        )
        assert r_img.status_code == 200
        assert r_img.json()["comfyName"] == "concept.png"

        r_cancel = client.post("/api/v1/tasks/nonexistent-task/cancel")
        assert r_cancel.status_code == 200

        r_v1 = client.post(
            "/v1/chat/completions",
            json={"model": "deepseek-chat-cloud", "messages": [{"role": "user", "content": "ping"}]},
        )
        assert r_v1.status_code == 200
        assert "choices" in r_v1.json()

        # 4. Chat history persists in SQLite and can be cleared
        client.delete("/api/v1/chat/history")
        r_chat = client.post(
            "/api/v1/chat/stream",
            json={"prompt": "Persist check", "modelId": "deepseek-chat-cloud"},
        )
        assert r_chat.status_code == 200
        hist = client.get("/api/v1/chat/history").json()
        assert len(hist) >= 2
        assert hist[0]["content"] == "Persist check"
        client.delete("/api/v1/chat/history")

        # 5. Telemetry history endpoint returns real sampled points
        r_hist = client.get("/api/v1/telemetry/history?limit=30")
        assert r_hist.status_code == 200
        assert isinstance(r_hist.json(), list)

