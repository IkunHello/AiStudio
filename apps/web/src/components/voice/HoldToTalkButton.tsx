import { Loader2, Mic, Square } from 'lucide-react';
import React, { useRef, useState } from 'react';

interface HoldToTalkButtonProps {
  onTranscribed: (text: string) => void;
  transcribeFn: (blob?: Blob, fallbackText?: string) => Promise<string>;
  disabled?: boolean;
}

/**
 * Tactile Monochrome Voice Input Button (SenseVoice ONNX CPU Pipeline).
 * Uses MediaRecorder when running in HTTPS/localhost with mic permission,
 * and gracefully falls back to simulated voice transcription in sandboxed demos.
 */
export const HoldToTalkButton: React.FC<HoldToTalkButtonProps> = ({
  onTranscribed,
  transcribeFn,
  disabled,
}) => {
  const [status, setStatus] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const stopRecording = async () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
      return;
    }
    // Simulated fallback completion
    setStatus('transcribing');
    const text = await transcribeFn(undefined);
    setStatus('idle');
    if (text) onTranscribed(text);
  };

  const toggleRecord = async () => {
    if (disabled || status === 'transcribing') return;
    if (status === 'recording') {
      await stopRecording();
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';
        const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        chunksRef.current = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunksRef.current, { type: mime || 'audio/webm' });
          setStatus('transcribing');
          const text = await transcribeFn(blob);
          setStatus('idle');
          if (text) onTranscribed(text);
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
    window.setTimeout(() => {
      void stopRecording();
    }, 1100);
  };

  return (
    <button
      type="button"
      disabled={disabled || status === 'transcribing'}
      onClick={toggleRecord}
      title={
        status === 'recording'
          ? '点击结束并经 SenseVoice CPU 转写'
          : '语音输入（SenseVoice ONNX · 0 显存占用）'
      }
      className="inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3 text-[12px] font-medium transition-all cursor-pointer"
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
          <span className="hidden sm:inline">录音中</span>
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
