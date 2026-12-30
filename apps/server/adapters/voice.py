import asyncio
import io
import shutil
import tempfile
import wave
from pathlib import Path
from typing import Any

from core.config import settings

_SENSEVOICE_RECOGNIZER: Any = None
_WHISPER_MODEL: Any = None


async def _convert_to_16k_wav(audio_bytes: bytes, suffix: str) -> Path:
    """Normalizes browser webm/opus or iOS Safari mp4 audio into 16kHz mono PCM WAV."""
    tmp_dir = Path(tempfile.mkdtemp(prefix="kun_voice_"))
    src = tmp_dir / f"input{suffix or '.webm'}"
    dst = tmp_dir / "audio_16k.wav"
    src.write_bytes(audio_bytes)

    if shutil.which(settings.ffmpeg_bin):
        proc = await asyncio.create_subprocess_exec(
            settings.ffmpeg_bin,
            "-y",
            "-i",
            str(src),
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "wav",
            str(dst),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        await proc.communicate()
        if dst.exists() and dst.stat().st_size > 44:
            return dst
    return src


def _run_sensevoice_onnx(wav_path: Path) -> str | None:
    """Runs sherpa-onnx SenseVoice-Small INT8 completely on CPU (0.0 GB GPU VRAM)."""
    global _SENSEVOICE_RECOGNIZER
    model_dir = Path(settings.sensevoice_model_dir) if settings.sensevoice_model_dir else None
    if not model_dir or not model_dir.exists():
        return None
    try:
        import sherpa_onnx  # type: ignore
    except ImportError:
        return None

    if _SENSEVOICE_RECOGNIZER is None:
        model_file = model_dir / "model.int8.onnx"
        if not model_file.exists():
            model_file = model_dir / "model.onnx"
        tokens_file = model_dir / "tokens.txt"
        if not model_file.exists() or not tokens_file.exists():
            return None
        _SENSEVOICE_RECOGNIZER = sherpa_onnx.OfflineRecognizer.from_sense_voice(
            model=str(model_file),
            tokens=str(tokens_file),
            num_threads=4,
            use_itn=True,
            provider="cpu",
        )

    with wave.open(str(wav_path), "rb") as wf:
        raw = wf.readframes(wf.getnframes())
        sample_rate = wf.getframerate()
    import struct

    samples = [s / 32768.0 for s in struct.unpack(f"<{len(raw) // 2}h", raw)]
    stream = _SENSEVOICE_RECOGNIZER.create_stream()
    stream.accept_waveform(sample_rate, samples)
    _SENSEVOICE_RECOGNIZER.decode_stream(stream)
    return str(stream.result.text).strip()


def _run_faster_whisper_cpu(audio_path: Path) -> str | None:
    """Fallback CPU INT8 ASR via faster-whisper (0.0 GB GPU VRAM)."""
    global _WHISPER_MODEL
    try:
        from faster_whisper import WhisperModel  # type: ignore
    except ImportError:
        return None

    if _WHISPER_MODEL is None:
        _WHISPER_MODEL = WhisperModel(
            settings.whisper_cpu_model,
            device="cpu",
            compute_type="int8",
            cpu_threads=4,
        )
    segments, _info = _WHISPER_MODEL.transcribe(str(audio_path), beam_size=2, vad_filter=True)
    return "".join(seg.text for seg in segments).strip()


async def transcribe_audio_cpu(audio_bytes: bytes, filename: str = "voice.webm") -> dict[str, Any]:
    """
    CPU-only ASR pipeline (0.0 GB VRAM):
      1. Normalizes webm/mp4 -> 16kHz WAV via ffmpeg
      2. Tries SenseVoice ONNX (sherpa-onnx) if KUN_SENSEVOICE_MODEL_DIR is configured
      3. Falls back to faster-whisper CPU INT8 if installed
      4. Gracefully reports install hint if neither ASR package is installed yet
    """
    if not audio_bytes:
        return {"text": "", "engine": "cpu-asr", "vramGb": 0.0}

    suffix = Path(filename).suffix or ".webm"
    audio_path = await _convert_to_16k_wav(audio_bytes, suffix)
    try:
        if audio_path.suffix == ".wav":
            sv_text = await asyncio.to_thread(_run_sensevoice_onnx, audio_path)
            if sv_text is not None:
                return {"text": sv_text, "engine": "sensevoice-onnx-cpu", "vramGb": 0.0}

        fw_text = await asyncio.to_thread(_run_faster_whisper_cpu, audio_path)
        if fw_text is not None:
            return {"text": fw_text, "engine": "faster-whisper-cpu-int8", "vramGb": 0.0}

        return {
            "text": (
                f"已收到音频 {filename}（{len(audio_bytes)} 字节）。"
                "请在主机 .venv 安装 `faster-whisper` 或配置 `KUN_SENSEVOICE_MODEL_DIR` + `sherpa-onnx` 以启用 CPU 离线语音转写。"
            ),
            "engine": "asr-not-installed",
            "vramGb": 0.0,
        }
    finally:
        shutil.rmtree(audio_path.parent, ignore_errors=True)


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
