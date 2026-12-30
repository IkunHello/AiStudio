from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="KUN_", env_file=".env", extra="ignore")

    host: str = "0.0.0.0"
    port: int = 8420
    owner_token: str = "kun-owner-dev-token"
    internal_secret: str = "kun-dify-internal-secret"
    # Only loopback (127.0.0.1/::1) requests WITHOUT proxy headers may skip Owner Token
    allow_local_no_auth: bool = True

    dify_base_url: str = "http://127.0.0.1:8080/v1"
    dify_api_key: str = ""
    litellm_base_url: str = "http://127.0.0.1:4000/v1"
    litellm_api_key: str = "sk-kun-litellm-local"
    # Optional direct cloud fallback when neither Dify nor LiteLLM is started yet
    cloud_llm_base_url: str = "https://api.deepseek.com/v1"
    cloud_llm_api_key: str = ""
    cloud_llm_model: str = "deepseek-chat"

    ollama_base_url: str = "http://127.0.0.1:11434"
    comfyui_base_url: str = "http://127.0.0.1:8188"
    lhm_http_url: str = "http://127.0.0.1:8085/data.json"

    ffmpeg_bin: str = "ffmpeg"
    colmap_bin: str = "colmap"
    brush_bin: str = "brush_app"

    sensevoice_model_dir: str = ""
    whisper_cpu_model: str = "small"

    runninghub_api_key: str = ""
    public_base_url: str = "https://demo.kun-ai.studio"

    data_dir: Path = Path(__file__).resolve().parent.parent / "data"
    web_dist_dir: Path = Path(__file__).resolve().parent.parent.parent / "web" / "dist"


settings = Settings()
settings.data_dir.mkdir(parents=True, exist_ok=True)
(settings.data_dir / "assets").mkdir(parents=True, exist_ok=True)
(settings.data_dir / "uploads").mkdir(parents=True, exist_ok=True)
