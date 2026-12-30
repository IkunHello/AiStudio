import json
import sqlite3
import time
from pathlib import Path
from typing import Any

from .config import settings


def _connect(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(str(path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    return conn


class StudioDatabase:
    """Dual SQLite WAL database: core.db (state/assets/tokens) & metrics.db (5s telemetry + audit)."""

    def __init__(self, data_dir: Path | None = None):
        base = data_dir or settings.data_dir
        base.mkdir(parents=True, exist_ok=True)
        self.core_path = base / "core.db"
        self.metrics_path = base / "metrics.db"
        self.core = _connect(self.core_path)
        self.metrics = _connect(self.metrics_path)
        self._init_schema()

    def _init_schema(self) -> None:
        self.core.executescript(
            """
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                category TEXT NOT NULL,
                model_id TEXT NOT NULL,
                model_name TEXT NOT NULL,
                compute_source TEXT NOT NULL,
                prompt TEXT NOT NULL,
                status TEXT NOT NULL,
                progress_pct INTEGER NOT NULL DEFAULT 0,
                step_label TEXT NOT NULL DEFAULT '',
                estimated_vram_gb REAL NOT NULL DEFAULT 0,
                estimated_ram_gb REAL NOT NULL DEFAULT 0,
                peak_vram_gb REAL,
                peak_ram_gb REAL,
                block_reason TEXT,
                params_json TEXT NOT NULL DEFAULT '{}',
                created_at INTEGER NOT NULL,
                completed_at INTEGER
            );

            CREATE TABLE IF NOT EXISTS assets (
                id TEXT PRIMARY KEY,
                task_id TEXT,
                kind TEXT NOT NULL,
                title TEXT NOT NULL,
                prompt TEXT,
                model_name TEXT NOT NULL,
                compute_source TEXT NOT NULL,
                rel_dir TEXT NOT NULL,
                thumbnail_rel TEXT,
                preview_rel TEXT,
                raw_rel TEXT,
                ue5_export_ready INTEGER NOT NULL DEFAULT 0,
                metrics_json TEXT NOT NULL DEFAULT '{}',
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings_kv (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS demo_tokens (
                id TEXT PRIMARY KEY,
                token TEXT UNIQUE NOT NULL,
                label TEXT NOT NULL,
                expires_at INTEGER NOT NULL,
                remaining_quota INTEGER NOT NULL,
                max_quota INTEGER NOT NULL,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS chat_messages (
                id TEXT PRIMARY KEY,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                model_name TEXT,
                route_source TEXT,
                voice_input INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            );
            """
        )
        self.core.commit()

        self.metrics.executescript(
            """
            CREATE TABLE IF NOT EXISTS hardware_samples (
                ts INTEGER PRIMARY KEY,
                gpu_temp REAL,
                cpu_temp REAL,
                ram_temp REAL,
                vram_used_gb REAL,
                ram_used_gb REAL,
                gpu_util INTEGER
            );

            CREATE TABLE IF NOT EXISTS guard_audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts INTEGER NOT NULL,
                action_type TEXT NOT NULL,
                model_id TEXT NOT NULL,
                allowed INTEGER NOT NULL,
                reason TEXT
            );
            """
        )
        self.metrics.commit()

    def get_kv(self, key: str, default: Any = None) -> Any:
        row = self.core.execute("SELECT value_json FROM settings_kv WHERE key = ?", (key,)).fetchone()
        if not row:
            return default
        return json.loads(row["value_json"])

    def set_kv(self, key: str, value: Any) -> None:
        self.core.execute(
            "INSERT INTO settings_kv(key, value_json) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
            (key, json.dumps(value)),
        )
        self.core.commit()

    def save_task(self, task: dict[str, Any]) -> None:
        self.core.execute(
            """
            INSERT INTO tasks(
                id, title, category, model_id, model_name, compute_source, prompt,
                status, progress_pct, step_label, estimated_vram_gb, estimated_ram_gb,
                peak_vram_gb, peak_ram_gb, block_reason, params_json, created_at, completed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                status=excluded.status,
                progress_pct=excluded.progress_pct,
                step_label=excluded.step_label,
                peak_vram_gb=excluded.peak_vram_gb,
                peak_ram_gb=excluded.peak_ram_gb,
                block_reason=excluded.block_reason,
                completed_at=excluded.completed_at
            """,
            (
                task["id"],
                task["title"],
                task["category"],
                task["modelId"],
                task["modelName"],
                task.get("computeSource", "local-4070ti"),
                task["prompt"],
                task["status"],
                task.get("progressPct", 0),
                task.get("stepLabel", ""),
                task.get("estimatedVramGb", 0.0),
                task.get("estimatedRamGb", 0.0),
                task.get("peakVramGb"),
                task.get("peakRamGb"),
                task.get("blockReason"),
                json.dumps(task.get("params", {})),
                task["createdAt"],
                task.get("completedAt"),
            ),
        )
        self.core.commit()

    def list_tasks(self, limit: int = 50) -> list[dict[str, Any]]:
        rows = self.core.execute(
            "SELECT * FROM tasks ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
        return [
            {
                "id": r["id"],
                "title": r["title"],
                "category": r["category"],
                "modelId": r["model_id"],
                "modelName": r["model_name"],
                "computeSource": r["compute_source"],
                "prompt": r["prompt"],
                "status": r["status"],
                "progressPct": r["progress_pct"],
                "stepLabel": r["step_label"],
                "estimatedVramGb": r["estimated_vram_gb"],
                "estimatedRamGb": r["estimated_ram_gb"],
                "peakVramGb": r["peak_vram_gb"],
                "peakRamGb": r["peak_ram_gb"],
                "blockReason": r["block_reason"],
                "params": json.loads(r["params_json"] or "{}"),
                "createdAt": r["created_at"],
                "completedAt": r["completed_at"],
            }
            for r in rows
        ]

    def save_asset(self, asset: dict[str, Any]) -> None:
        self.core.execute(
            """
            INSERT INTO assets(
                id, task_id, kind, title, prompt, model_name, compute_source,
                rel_dir, thumbnail_rel, preview_rel, raw_rel, ue5_export_ready,
                metrics_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                title=excluded.title,
                metrics_json=excluded.metrics_json
            """,
            (
                asset["id"],
                asset.get("taskId"),
                asset["kind"],
                asset["title"],
                asset.get("prompt"),
                asset["modelName"],
                asset["computeSource"],
                asset["relDir"],
                asset.get("thumbnailRel"),
                asset.get("previewRel"),
                asset.get("rawRel"),
                1 if asset.get("ue5ExportReady") else 0,
                json.dumps(asset.get("metrics", {})),
                asset["createdAt"],
            ),
        )
        self.core.commit()

    def list_assets(self, kind: str | None = None, limit: int = 60) -> list[dict[str, Any]]:
        if kind and kind != "all":
            rows = self.core.execute(
                "SELECT * FROM assets WHERE kind = ? ORDER BY created_at DESC LIMIT ?",
                (kind, limit),
            ).fetchall()
        else:
            rows = self.core.execute(
                "SELECT * FROM assets ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
        return [self._row_to_asset(r) for r in rows]

    def get_asset(self, asset_id: str) -> dict[str, Any] | None:
        r = self.core.execute("SELECT * FROM assets WHERE id = ?", (asset_id,)).fetchone()
        return self._row_to_asset(r) if r else None

    @staticmethod
    def _row_to_asset(r: sqlite3.Row) -> dict[str, Any]:
        return {
            "id": r["id"],
            "taskId": r["task_id"],
            "kind": r["kind"],
            "title": r["title"],
            "prompt": r["prompt"],
            "modelName": r["model_name"],
            "computeSource": r["compute_source"],
            "relDir": r["rel_dir"],
            "thumbnailRel": r["thumbnail_rel"],
            "previewRel": r["preview_rel"],
            "rawRel": r["raw_rel"],
            "thumbnailUrl": f"/api/v1/assets/{r['id']}/file/thumbnail" if r["thumbnail_rel"] else None,
            "previewUrl": f"/api/v1/assets/{r['id']}/file/preview" if r["preview_rel"] else None,
            "rawExportUrl": f"/api/v1/assets/{r['id']}/file/raw" if r["raw_rel"] else None,
            "ue5ExportReady": bool(r["ue5_export_ready"]),
            "metrics": json.loads(r["metrics_json"] or "{}"),
            "createdAt": r["created_at"],
        }

    def record_sample(self, point: dict[str, Any]) -> None:
        ts = int(point["timestamp"])
        self.metrics.execute(
            """
            INSERT OR REPLACE INTO hardware_samples(
                ts, gpu_temp, cpu_temp, ram_temp, vram_used_gb, ram_used_gb, gpu_util
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ts,
                point.get("gpuTemp"),
                point.get("cpuTemp"),
                point.get("ramTemp"),
                point.get("vramUsedGb"),
                point.get("ramUsedGb"),
                point.get("gpuUtil"),
            ),
        )
        # Keep 7 days rolling window
        cutoff = int(time.time() * 1000) - 7 * 86400 * 1000
        self.metrics.execute("DELETE FROM hardware_samples WHERE ts < ?", (cutoff,))
        self.metrics.commit()

    def list_recent_samples(self, limit: int = 60) -> list[dict[str, Any]]:
        rows = self.metrics.execute(
            "SELECT * FROM hardware_samples ORDER BY ts DESC LIMIT ?", (limit,)
        ).fetchall()
        out = []
        for r in reversed(rows):
            ts_sec = r["ts"] / 1000.0
            out.append(
                {
                    "time": time.strftime("%H:%M:%S", time.localtime(ts_sec)),
                    "timestamp": r["ts"],
                    "gpuTemp": r["gpu_temp"] or 0.0,
                    "cpuTemp": r["cpu_temp"] or 0.0,
                    "ramTemp": r["ram_temp"],
                    "vramUsedGb": r["vram_used_gb"] or 0.0,
                    "ramUsedGb": r["ram_used_gb"] or 0.0,
                    "gpuUtil": r["gpu_util"] or 0,
                }
            )
        return out

    def log_guard_audit(self, action_type: str, model_id: str, allowed: bool, reason: str = "") -> None:
        self.metrics.execute(
            "INSERT INTO guard_audit_logs(ts, action_type, model_id, allowed, reason) VALUES (?, ?, ?, ?, ?)",
            (int(time.time() * 1000), action_type, model_id, 1 if allowed else 0, reason),
        )
        self.metrics.commit()

    def create_demo_token(self, token_id: str, token: str, label: str, max_quota: int, ttl_days: int = 14) -> dict[str, Any]:
        now = int(time.time())
        expires_at = now + ttl_days * 86400
        self.core.execute(
            """
            INSERT INTO demo_tokens(id, token, label, expires_at, remaining_quota, max_quota, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (token_id, token, label, expires_at, max_quota, max_quota, now),
        )
        self.core.commit()
        return {
            "id": token_id,
            "token": token,
            "label": label,
            "expiresAt": time.strftime("%Y-%m-%d", time.localtime(expires_at)),
            "remainingQuota": max_quota,
            "maxQuota": max_quota,
        }

    def consume_demo_token(self, token: str) -> tuple[bool, str]:
        row = self.core.execute("SELECT * FROM demo_tokens WHERE token = ?", (token,)).fetchone()
        if not row:
            return False, "Invalid demo token"
        if row["expires_at"] < int(time.time()):
            return False, "Demo token expired"
        if row["remaining_quota"] <= 0:
            return False, "Demo chat quota exhausted"
        self.core.execute(
            "UPDATE demo_tokens SET remaining_quota = remaining_quota - 1 WHERE token = ?",
            (token,),
        )
        self.core.commit()
        return True, "ok"

    def verify_demo_token(self, token: str) -> dict[str, Any] | None:
        row = self.core.execute("SELECT * FROM demo_tokens WHERE token = ?", (token,)).fetchone()
        if not row or row["expires_at"] < int(time.time()):
            return None
        return {
            "id": row["id"],
            "label": row["label"],
            "remainingQuota": row["remaining_quota"],
            "maxQuota": row["max_quota"],
        }

    def save_chat_message(self, msg: dict[str, Any]) -> None:
        self.core.execute(
            """
            INSERT OR REPLACE INTO chat_messages(
                id, role, content, model_name, route_source, voice_input, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                msg["id"],
                msg["role"],
                msg["content"],
                msg.get("modelName"),
                msg.get("routeSource"),
                1 if msg.get("voiceInput") else 0,
                int(msg["createdAt"]),
            ),
        )
        self.core.commit()

    def list_chat_messages(self, limit: int = 80) -> list[dict[str, Any]]:
        rows = self.core.execute(
            "SELECT * FROM chat_messages ORDER BY created_at ASC LIMIT ?", (limit,)
        ).fetchall()
        return [
            {
                "id": r["id"],
                "role": r["role"],
                "content": r["content"],
                "modelName": r["model_name"],
                "routeSource": r["route_source"],
                "voiceInput": bool(r["voice_input"]),
                "createdAt": r["created_at"],
            }
            for r in rows
        ]

    def clear_chat_messages(self) -> None:
        self.core.execute("DELETE FROM chat_messages")
        self.core.commit()

