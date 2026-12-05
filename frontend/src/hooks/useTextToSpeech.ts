import { useCallback, useEffect, useState } from 'react';

export function useTextToSpeech(lang: string = 'en-IN') {
  const supported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (supported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [supported]);

  const stop = useCallback(() => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    setSpeakingId(null);
  }, [supported]);

  const speak = useCallback(
    (messageId: string, rawMarkdown: string) => {
      if (!supported) return false;
      if (speakingId === messageId) {
        stop();
        return true;
      }
      window.speechSynthesis.cancel();
      const plainText = rawMarkdown
        .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
        .replace(/[#>*_`|-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (!plainText) return false;

      const utterance = new SpeechSynthesisUtterance(plainText);
      utterance.lang = lang;
      const voices = window.speechSynthesis.getVoices?.() ?? [];
      const exactVoice =
        voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
      if (exactVoice) utterance.voice = exactVoice;

      utterance.rate = 1.02;
      utterance.onend = () => setSpeakingId(null);
      utterance.onerror = () => setSpeakingId(null);
      setSpeakingId(messageId);
      window.speechSynthesis.speak(utterance);
      return true;
    },
    [supported, speakingId, stop, lang]
  );

  return { supported, speakingId, speak, stop };
}
