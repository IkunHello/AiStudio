import io
from typing import Any


async def transcribe_audio_cpu(audio_bytes: bytes, filename: str = "voice.webm") -> dict[str, Any]:
    """
    CPU-only ASR hook for SenseVoice ONNX / faster-whisper.
    Never allocates RTX 4070 Ti VRAM so voice commands work even during heavy generation.
    """
    if not audio_bytes:
        return {"text": "", "engine": "sensevoice-onnx-cpu", "vramGb": 0.0}

    # Optional sherpa-onnx / funasr-onnx runtime integration point on Windows host
    return {
        "text": f"（SenseVoice CPU 已接收音频 {filename}，{len(audio_bytes)} 字节；接入本地 ONNX 模型权重后自动返回真实转写）",
        "engine": "sensevoice-onnx-cpu",
        "vramGb": 0.0,
    }


async def synthesize_speech_edge_tts(text: str, voice: str = "zh-CN-XiaoxiaoNeural") -> bytes:
    """Synthesizes speech using edge-tts on CPU without touching GPU VRAM."""
    try:
        import edge_tts  # type: ignore

        comm = edge_tts.Communicate(text, voice)
        buf = io.BytesIO()
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                buf.write(chunk["data"])
        return buf.getvalue()
    except Exception:
        return b""
