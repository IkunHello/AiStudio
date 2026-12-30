import { Loader2, Mic, Square } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

interface HoldToTalkButtonProps {
  onTranscribed: (text: string) => void;
  transcribeFn: (blob?: Blob, fallbackText?: string) => Promise<string>;
  disabled?: boolean;
}

/**
 * Tactile Monochrome Voice Input Button (SenseVoice ONNX / faster-whisper CPU Pipeline).
 * Safely cleans up MediaRecorder streams and simulated fallback timers so toggling
 * recording never gets stuck in an active state.
 */
export const HoldToTalkButton: React.FC<HoldToTalkButtonProps> = ({
  onTranscribed,
  transcribeFn,
  disabled,
}) => {
  const [status, setStatus] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const simTimerRef = useRef<number | null>(null);
  const stoppingRef = useRef(false);

  const clearSimTimer = () => {
    if (simTimerRef.current !== null) {
      window.clearTimeout(simTimerRef.current);
      simTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearSimTimer();
      const rec = recorderRef.current;
      if (rec && rec.state !== 'inactive') {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const finishSimulatedCapture = async () => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;
    clearSimTimer();
    setStatus('transcribing');
    try {
      const text = await transcribeFn(undefined);
      if (text) onTranscribed(text);
    } finally {
      stoppingRef.current = false;
      setStatus('idle');
    }
  };

  const stopRecording = async () => {
    clearSimTimer();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
      return;
    }
    await finishSimulatedCapture();
  };

  const toggleRecord = async () => {
    if (disabled || status === 'transcribing') return;
    if (status === 'recording') {
      await stopRecording();
      return;
    }

    stoppingRef.current = false;
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';
        const recorder = mime
          ? new MediaRecorder(stream, { mimeType: mime })
          : new MediaRecorder(stream);
        chunksRef.current = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          recorderRef.current = null;
          const blob = new Blob(chunksRef.current, { type: mime || 'audio/webm' });
          setStatus('transcribing');
          try {
            const text = await transcribeFn(blob);
            if (text) onTranscribed(text);
          } finally {
            setStatus('idle');
          }
        };
        recorderRef.current = recorder;
        recorder.start();
        setStatus('recording');
        return;
      } catch {
        // Permission denied or headless browser — fall back to simulated capture
      }
    }

    setStatus('recording');
    clearSimTimer();
    simTimerRef.current = window.setTimeout(() => {
      void finishSimulatedCapture();
    }, 1000);
  };

  return (
    <button
      type="button"
      disabled={disabled || status === 'transcribing'}
      onClick={() => void toggleRecord()}
      title={
        status === 'recording'
          ? '点击结束并经 SenseVoice CPU 转写'
          : '语音输入（SenseVoice ONNX · 0 显存占用）'
      }
      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-3 text-[12px] font-medium transition-all cursor-pointer whitespace-nowrap"
      style={
        status === 'recording'
          ? {
              backgroundColor: 'var(--status-danger-soft)',
              color: 'var(--status-danger)',
              border: '1px solid rgba(220,38,38,0.28)',
            }
          : {
              backgroundColor: 'var(--bg-surface-2)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-subtle)',
            }
      }
    >
      {status === 'transcribing' ? (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span className="hidden sm:inline">转写中...</span>
        </>
      ) : status === 'recording' ? (
        <>
          <Square className="h-3 w-3 fill-current" />
          <span>停止</span>
        </>
      ) : (
        <>
          <Mic className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">语音</span>
        </>
      )}
    </button>
  );
};
