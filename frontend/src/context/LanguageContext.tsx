import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

export type AppLanguage = 'en-US' | 'en-IN' | 'hi-IN';

export interface LanguageStrings {
  badgeLabel: string;
  heroTitle: string;
  newChat: string;
  searchPlaceholder: string;
  composerPlaceholder: string;
  listeningPlaceholder: string;
  phoneBtn: string;
  settingsBtn: string;
  shareBtn: string;
  starter1Title: string;
  starter1Prompt: string;
  starter2Title: string;
  starter2Prompt: string;
  starter3Title: string;
  starter3Prompt: string;
  starter4Title: string;
  starter4Prompt: string;
  disclaimer: string;
}

const TRANSLATIONS: Record<AppLanguage, LanguageStrings> = {
  'en-US': {
    badgeLabel: 'EN',
    heroTitle: 'How can I help you today?',
    newChat: 'New Chat',
    searchPlaceholder: 'Search chats (Ctrl+K)',
    composerPlaceholder: 'Message NovaChat... (Shift+Enter for new line)',
    listeningPlaceholder: 'Listening... speak now',
    phoneBtn: 'Phone',
    settingsBtn: 'Settings',
    shareBtn: 'Share',
    starter1Title: 'Write clean TypeScript',
    starter1Prompt: 'Write a reusable TypeScript debounce hook with unit tests and edge-case handling.',
    starter2Title: 'Compare architectures',
    starter2Prompt: 'Compare REST vs GraphQL vs tRPC in a crisp table for a mid-sized SaaS app.',
    starter3Title: 'Summarize a file',
    starter3Prompt: 'Explain how I can upload a PDF, Markdown, or CSV file here and get an instant summary.',
    starter4Title: 'Voice & Study Tutor',
    starter4Prompt: 'Explain how JWT httpOnly cookies protect web apps against XSS in simple steps.',
    disclaimer: 'AI can make mistakes. Verify important information. Drag & drop images, PDFs, docs, or audio up to 10 MB.',
  },
  'en-IN': {
    badgeLabel: 'IN',
    heroTitle: 'Aaj main aapki kya madad karun?',
    newChat: 'New Chat',
    searchPlaceholder: 'Chats search karein (Ctrl+K)',
    composerPlaceholder: 'NovaChat se poochhein ya phone command dein... (Shift+Enter new line)',
    listeningPlaceholder: 'Sun raha hoon... ab bolein',
    phoneBtn: 'Phone',
    settingsBtn: 'Settings',
    shareBtn: 'Share',
    starter1Title: 'Clean TypeScript likhein',
    starter1Prompt: 'Write a reusable TypeScript debounce hook with unit tests and explain it in simple Hinglish.',
    starter2Title: 'Architectures compare karein',
    starter2Prompt: 'Compare REST vs GraphQL vs tRPC in a crisp table for a mid-sized SaaS app.',
    starter3Title: 'Phone command try karein',
    starter3Prompt: 'Set alarm for 6:30 AM',
    starter4Title: 'Voice & Study Tutor',
    starter4Prompt: 'Explain how JWT httpOnly cookies protect web apps against XSS in simple Hinglish steps.',
    disclaimer: 'AI galti kar sakta hai — zaroori info verify karein. Images, PDFs, docs ya audio (10 MB tak) attach karein.',
  },
  'hi-IN': {
    badgeLabel: 'हिन्दी',
    heroTitle: 'आज मैं आपकी क्या मदद कर सकता हूँ?',
    newChat: 'नई चैट',
    searchPlaceholder: 'चैट खोजें (Ctrl+K)',
    composerPlaceholder: 'NovaChat से पूछें या फ़ोन कमांड दें... (Shift+Enter नई लाइन)',
    listeningPlaceholder: 'सुन रहा हूँ... अब बोलें',
    phoneBtn: 'फ़ोन',
    settingsBtn: 'सेटिंग्स',
    shareBtn: 'शेयर',
    starter1Title: 'TypeScript कोड लिखें',
    starter1Prompt: 'Write a reusable TypeScript debounce hook with unit tests and explain in Hindi.',
    starter2Title: 'तुलना तालिका बनाएं',
    starter2Prompt: 'Compare REST vs GraphQL vs tRPC in a crisp table with Hindi summary.',
    starter3Title: 'फ़ोन कमांड आज़माएँ',
    starter3Prompt: 'Set alarm for 6:30 AM',
    starter4Title: 'आसान भाषा में सीखें',
    starter4Prompt: 'JWT httpOnly cookies वेब ऐप्स को XSS से कैसे बचाती हैं, सरल हिंदी में समझाएं।',
    disclaimer: 'AI से गलती हो सकती है। महत्वपूर्ण जानकारी जांच लें। 10 MB तक की इमेज, PDF, डॉक या ऑडियो जोड़ें।',
  },
};

const STORAGE_KEY = 'novachat_lang';

function getStoredLanguage(): AppLanguage {
  try {
    const saved = window.localStorage?.getItem(STORAGE_KEY) as AppLanguage | null;
    return saved === 'en-US' || saved === 'en-IN' || saved === 'hi-IN' ? saved : 'en-IN';
  } catch {
    return 'en-IN';
  }
}

interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  cycleLanguage: () => void;
  t: LanguageStrings;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(getStoredLanguage);

  const setLanguage = useCallback((lang: AppLanguage) => {
    setLanguageState(lang);
    try {
      window.localStorage?.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const cycleLanguage = useCallback(() => {
    setLanguageState((prev) => {
      const next: AppLanguage =
        prev === 'en-IN' ? 'hi-IN' : prev === 'hi-IN' ? 'en-US' : 'en-IN';
      try {
        window.localStorage?.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      cycleLanguage,
      t: TRANSLATIONS[language],
    }),
    [language, setLanguage, cycleLanguage]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      language: 'en-IN' as AppLanguage,
      setLanguage: () => {},
      cycleLanguage: () => {},
      t: TRANSLATIONS['en-IN'],
    };
  }
  return ctx;
}
