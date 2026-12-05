import type {
  AIModel,
  AutomationItem,
  Chat,
  KnowledgeItem,
  Message,
  Persona,
  PhoneBridgeInfo,
  PhoneCommandPayload,
  PhoneCommandRecord,
  PhoneContact,
  PhoneRoutine,
  PromptTemplate,
  UsageStats,
  User,
} from '../types';

const DEMO_STORE_KEY = 'novachat_static_demo_v1';

interface DemoState {
  user: User | null;
  chats: Chat[];
  messages: Record<string, Message[]>;
  contacts: PhoneContact[];
  routines: PhoneRoutine[];
  prompts: PromptTemplate[];
  knowledge: KnowledgeItem[];
  automations: AutomationItem[];
  commands: PhoneCommandRecord[];
}

export const DEMO_MODELS: AIModel[] = [
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash-Lite',
    provider: 'gemini',
    tagline: 'Ultra-fast & lightweight multimodal (~1s)',
    description: 'Static Demo fallback active on GitHub Pages — deploy backend on Render for Live API.',
    capabilities: ['text', 'vision', 'documents', 'audio', 'fast'],
    contextWindow: 1000000,
    maxOutputTokens: 8192,
    speedTier: 'Fast',
    limitsNote: 'GitHub Pages Demo Mode (no backend server attached).',
    supportsVision: true,
    supportsDocuments: true,
    supportsAudio: true,
    mode: 'mock',
  },
  {
    id: 'nova-fast',
    name: 'Nova Fast (Demo)',
    provider: 'mock',
    tagline: 'Built-in client-side demo model',
    description: 'Runs offline/static in your browser with Markdown, code blocks, tables & phone deep-links.',
    capabilities: ['text', 'vision', 'documents', 'audio', 'fast'],
    contextWindow: 128000,
    maxOutputTokens: 8192,
    speedTier: 'Fast',
    limitsNote: 'Client-side Demo Mode.',
    supportsVision: true,
    supportsDocuments: true,
    supportsAudio: true,
    mode: 'mock',
  },
];

export const DEMO_PERSONAS: Persona[] = [
  {
    id: 'general',
    name: 'Nova Assistant',
    icon: 'sparkles',
    description: 'Clear, helpful responses for everyday tasks.',
    systemPrompt: 'You are Nova, a helpful AI assistant.',
    recommendedTemperature: 0.7,
  },
  {
    id: 'coder',
    name: 'Code Architect',
    icon: 'code',
    description: 'Clean TypeScript & architecture help.',
    systemPrompt: 'You are a senior software architect.',
    recommendedTemperature: 0.3,
  },
  {
    id: 'phone',
    name: 'Phone Assistant',
    icon: 'smartphone',
    description: 'Android voice & text deep-link commands.',
    systemPrompt: 'You help users trigger phone commands safely.',
    recommendedTemperature: 0.3,
  },
];

function createDefaultState(): DemoState {
  const now = new Date().toISOString();
  const chatId = 'demo-welcome-chat';
  return {
    user: {
      id: 'demo-user',
      name: 'Demo Explorer',
      email: 'demo@novachat.local',
      isGuest: false,
      defaultInstructions: '',
      preferredTheme: 'dark',
      createdAt: now,
    },
    chats: [
      {
        id: chatId,
        title: 'Welcome to NovaChat AI (Pages Demo)',
        modelId: 'gemini-3.5-flash-lite',
        personaId: 'general',
        systemPrompt: '',
        temperature: 0.7,
        maxContextMessages: 20,
        isPinned: true,
        folderName: '',
        shareId: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    messages: {
      [chatId]: [
        {
          id: 'demo-msg-1',
          chatId,
          role: 'assistant',
          content: `Welcome to **NovaChat AI** on **GitHub Pages**!

Because GitHub Pages hosts static files only (no Node.js server), this preview is running in **Browser Demo Mode** using \`localStorage\`.

- Try **3D UI**, **Dark/Light theme**, **Prompt Library**, **Canvas HTML/Mermaid**, and **Phone deep-links** (like \`"Call 9876543210"\` or \`"Open YouTube"\`).
- For **Live Gemini AI**, **SQLite persistence**, and **Android Bridge**, deploy the full-stack repo to **Render.com** using the included \`render.yaml\`!`,
          modelId: 'nova-fast',
          attachments: [],
          status: 'complete',
          feedback: null,
          createdAt: now,
        },
      ],
    },
    contacts: [],
    routines: [
      {
        id: 'r-goodnight',
        name: 'Good Night',
        triggerPhrase: 'good night',
        actions: [{ action: 'set_alarm', params: { hour: 7, minute: 0, label: 'Morning Alarm' } }],
        createdAt: now,
      },
    ],
    prompts: [
      {
        id: 'p-1',
        title: 'TypeScript Helper',
        category: 'Coding',
        content: 'Write a clean TypeScript helper for:\n\n',
        createdAt: now,
      },
    ],
    knowledge: [],
    automations: [],
    commands: [],
  };
}

function loadState(): DemoState {
  try {
    const raw = window.localStorage?.getItem(DEMO_STORE_KEY);
    if (raw) return JSON.parse(raw) as DemoState;
  } catch {
    // ignore
  }
  const initial = createDefaultState();
  saveState(initial);
  return initial;
}

function saveState(state: DemoState): void {
  try {
    window.localStorage?.setItem(DEMO_STORE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function parseLocalPhoneCommand(text: string): PhoneCommandPayload | null {
  const num = text.match(/(\+?\d[\d\s-]{5,15}\d)/)?.[1]?.replace(/[^\d+]/g, '');
  if (/\b(call|dial|lagao)\b/i.test(text) && num) {
    return {
      action: 'make_call',
      label: `Call ${num}`,
      summary: `Place call to ${num}`,
      risk: 'confirm',
      params: { phoneNumber: num },
      deepLinkUrl: `tel:${num}`,
    };
  }
  if (/\bwhatsapp\b/i.test(text)) {
    return {
      action: 'send_whatsapp',
      label: num ? `WhatsApp ${num}` : 'Open WhatsApp',
      summary: `Open WhatsApp composer`,
      risk: 'confirm',
      params: { phoneNumber: num || '', message: 'Hello!' },
      deepLinkUrl: `https://wa.me/${(num || '').replace(/^\+/, '')}?text=Hello!`,
    };
  }
  if (/\byoutube\b/i.test(text)) {
    return {
      action: 'open_app',
      label: 'Open YouTube',
      summary: 'Launch YouTube',
      risk: 'low',
      params: { appName: 'YouTube', packageName: 'com.google.android.youtube' },
      deepLinkUrl: 'https://m.youtube.com',
    };
  }
  return null;
}

export function buildDemoReply(prompt: string): string {
  const lower = prompt.toLowerCase();
  if (lower.includes('table') || lower.includes('compare')) {
    return `Here is a comparison table *(GitHub Pages Demo Mode)*:\n\n| Feature | GitHub Pages Demo | Full-Stack Render Deploy |\n| :--- | :--- | :--- |\n| **3D UI & Canvas** | Yes | Yes |\n| **Live Gemini AI** | Requires Backend | **Live Streaming** |\n| **SQLite + Auth** | Local Browser Storage | **Persistent Server DB** |`;
  }
  if (lower.includes('html') || lower.includes('canvas')) {
    return `Try clicking **Open in Canvas** on this block:\n\n\`\`\`html\n<div style="font-family:sans-serif;padding:24px;text-align:center;">\n  <h2 style="color:#4f46e5;">NovaChat Live Canvas</h2>\n  <p>Edit this HTML live in the Canvas tab!</p>\n</div>\n\`\`\``;
  }
  return `You asked: **"${prompt}"**\n\n*(Running in GitHub Pages Static Demo Mode — connect a Render/Railway backend with \`render.yaml\` for Live Gemini AI & server persistence.)*\n\n\`\`\`typescript\nexport const helloNova = (name: string) => \`Hello, \${name}!\`;\n\`\`\``;
}

export const browserDemo = {
  getMe: () => ({ user: loadState().user }),
  login: (email: string) => {
    const s = loadState();
    s.user = {
      id: 'demo-user',
      name: email.split('@')[0] || 'Demo User',
      email,
      isGuest: false,
      defaultInstructions: '',
      preferredTheme: 'dark',
      createdAt: new Date().toISOString(),
    };
    saveState(s);
    return { user: s.user };
  },
  guestLogin: () => {
    const s = loadState();
    s.user = {
      id: 'demo-guest',
      name: 'Guest Explorer',
      email: 'guest@novachat.local',
      isGuest: true,
      defaultInstructions: '',
      preferredTheme: 'dark',
      createdAt: new Date().toISOString(),
    };
    saveState(s);
    return { user: s.user };
  },
  logout: () => {
    const s = loadState();
    s.user = null;
    saveState(s);
    return { ok: true };
  },
  listChats: (q?: string) => {
    const s = loadState();
    const chats = q
      ? s.chats.filter((c) => c.title.toLowerCase().includes(q.toLowerCase()))
      : s.chats;
    return { chats };
  },
  createChat: (payload?: Partial<Chat>) => {
    const s = loadState();
    const now = new Date().toISOString();
    const chat: Chat = {
      id: `demo-${Date.now()}`,
      title: payload?.title ?? 'New Chat',
      modelId: payload?.modelId ?? 'gemini-3.5-flash-lite',
      personaId: payload?.personaId ?? 'general',
      systemPrompt: payload?.systemPrompt ?? '',
      temperature: payload?.temperature ?? 0.7,
      maxContextMessages: 20,
      isPinned: false,
      folderName: payload?.folderName ?? '',
      shareId: null,
      createdAt: now,
      updatedAt: now,
    };
    s.chats.unshift(chat);
    s.messages[chat.id] = [];
    saveState(s);
    return { chat };
  },
  getChat: (chatId: string) => {
    const s = loadState();
    const chat = s.chats.find((c) => c.id === chatId) ?? s.chats[0];
    return { chat, messages: s.messages[chat.id] ?? [] };
  },
  updateChat: (chatId: string, payload: Partial<Chat>) => {
    const s = loadState();
    s.chats = s.chats.map((c) => (c.id === chatId ? { ...c, ...payload } : c));
    saveState(s);
    return { chat: s.chats.find((c) => c.id === chatId)! };
  },
  deleteChat: (chatId: string) => {
    const s = loadState();
    s.chats = s.chats.filter((c) => c.id !== chatId);
    delete s.messages[chatId];
    saveState(s);
    return { ok: true };
  },
  getPhoneInfo: (): PhoneBridgeInfo => ({
    lanIp: window.location.hostname,
    webUrl: window.location.href.split('?')[0],
    apiUrl: window.location.origin,
    devices: [],
  }),
  getUsageStats: (): UsageStats => {
    const s = loadState();
    const msgs = Object.values(s.messages).flat();
    return {
      totalChats: s.chats.length,
      totalMessages: msgs.length,
      totalTokens: msgs.reduce((acc, m) => acc + Math.ceil(m.content.length / 4), 0),
      totalPhoneCommands: s.commands.length,
      byModel: [],
    };
  },
  listPrompts: () => ({ prompts: loadState().prompts }),
  listKnowledge: () => ({ items: loadState().knowledge }),
  listAutomations: () => ({ automations: loadState().automations }),
  listContacts: () => ({ contacts: loadState().contacts }),
  listRoutines: () => ({ routines: loadState().routines }),
  listPhoneCommands: () => ({ commands: loadState().commands }),
  saveDemoTurn: (chatId: string, userContent: string, modelId: string) => {
    const s = loadState();
    const now = new Date().toISOString();
    const userMsg: Message = {
      id: `u-${Date.now()}`,
      chatId,
      role: 'user',
      content: userContent,
      modelId: null,
      attachments: [],
      status: 'complete',
      feedback: null,
      createdAt: now,
    };
    const phoneCommand = parseLocalPhoneCommand(userContent);
    const aiText = phoneCommand
      ? `**Phone Command Ready:** ${phoneCommand.summary}\n\nClick **Open on Phone** below to execute.`
      : buildDemoReply(userContent);
    const aiMsg: Message = {
      id: `a-${Date.now() + 1}`,
      chatId,
      role: 'assistant',
      content: aiText,
      modelId,
      attachments: [],
      phoneCommand,
      status: 'complete',
      feedback: null,
      createdAt: now,
    };
    const arr = s.messages[chatId] ?? [];
    arr.push(userMsg, aiMsg);
    s.messages[chatId] = arr;
    s.chats = s.chats.map((c) =>
      c.id === chatId && c.title === 'New Chat'
        ? { ...c, title: userContent.slice(0, 42) || 'Demo Chat', updatedAt: now }
        : c
    );
    saveState(s);
    return { userMsg, aiMsg, chatTitle: s.chats.find((c) => c.id === chatId)?.title || 'Chat' };
  },
};
