import { useCallback, useRef, useState } from 'react';
import { api } from '../services/api';

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export type VoiceStatus = 'idle' | 'listening' | 'recording' | 'transcribing' | 'permission-denied' | 'error';

export function useSpeechRecognition(
  onTranscript: (text: string) => void,
  lang: string = 'en-IN'
) {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const stopRecordingFallback = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    stopRecordingFallback();
    setStatus((prev) => (prev === 'listening' || prev === 'recording' ? 'idle' : prev));
  }, [stopRecordingFallback]);

  const startRecordingFallback = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStatus('error');
      setErrorMessage('Voice input is not supported in this browser. Try uploading an audio file instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) {
          setStatus('idle');
          return;
        }
        setStatus('transcribing');
        try {
          const { transcript } = await api.transcribeAudio(blob);
          onTranscript(transcript);
          setStatus('idle');
        } catch (err) {
          setStatus('error');
          setErrorMessage(err instanceof Error ? err.message : 'Audio transcription failed.');
        }
      };

      recorder.start();
      setStatus('recording');
      setErrorMessage(null);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setStatus('permission-denied');
        setErrorMessage('Microphone permission was denied. Enable mic access in browser site settings.');
      } else {
        setStatus('error');
        setErrorMessage('Unable to access microphone.');
      }
    }
  }, [onTranscript]);

  const toggleListening = useCallback(() => {
    if (status === 'listening' || status === 'recording') {
      stopListening();
      return;
    }

    setErrorMessage(null);
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!Recognition) {
      void startRecordingFallback();
      return;
    }

    try {
      const rec = new Recognition();
      rec.lang = lang;
      rec.interimResults = false;
      rec.continuous = false;

      rec.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          parts.push(event.results[i][0].transcript);
        }
        const combined = parts.join(' ').trim();
        if (combined) onTranscript(combined);
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setStatus('permission-denied');
          setErrorMessage('Microphone permission denied. Please allow microphone access in your browser.');
        } else if (event.error === 'no-speech') {
          setStatus('idle');
        } else {
          // Fall back to MediaRecorder + backend transcription if speech service fails
          void startRecordingFallback();
        }
      };

      rec.onend = () => {
        setStatus((prev) => (prev === 'listening' ? 'idle' : prev));
      };

      recognitionRef.current = rec;
      setStatus('listening');
      rec.start();
    } catch {
      void startRecordingFallback();
    }
  }, [lang, onTranscript, startRecordingFallback, status, stopListening]);

  const clearVoiceError = useCallback(() => {
    setErrorMessage(null);
    setStatus('idle');
  }, []);

  return {
    status,
    errorMessage,
    toggleListening,
    stopListening,
    clearVoiceError,
  };
}
