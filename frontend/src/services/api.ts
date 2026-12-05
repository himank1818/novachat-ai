import type {
  AIModel,
  Attachment,
  AutomationItem,
  Chat,
  CompareResult,
  KnowledgeItem,
  Message,
  Persona,
  PhoneBridgeInfo,
  PhoneCommandPayload,
  PhoneCommandRecord,
  PhoneContact,
  PhoneRoutine,
  PromptTemplate,
  RoutineStep,
  SharedChatData,
  ThemeMode,
  UsageStats,
  User,
} from '../types';
import { browserDemo, DEMO_MODELS, DEMO_PERSONAS } from './browserDemo';

const IS_STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === 'true';
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(0, 'Network connection lost. Please check your internet and try again.', 'NETWORK_ERROR');
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code = 'API_ERROR';
    try {
      const data = (await res.json()) as { error?: string; code?: string };
      if (data.error) message = data.error;
      if (data.code) code = data.code;
    } catch {
      // Ignore parse failures
    }
    throw new ApiError(res.status, message, code);
  }

  return (await res.json()) as T;
}

export interface StreamHandlers {
  onMeta?: (meta: {
    userMessage: Message;
    assistantMessageId: string;
    modelId: string;
    chatTitle: string;
    phoneCommand?: PhoneCommandPayload | null;
  }) => void;
  onChunk?: (text: string) => void;
  onDone?: (done: {
    messageId: string;
    status: 'complete' | 'stopped';
    mode: 'live' | 'mock';
    tokensUsed?: number;
    attachments?: Attachment[];
    fallbackReason?: string;
    createdAt: string;
  }) => void;
  onError?: (message: string) => void;
}

async function readSseStream(
  url: string,
  body: Record<string, unknown>,
  signal: AbortSignal,
  handlers: StreamHandlers
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${url}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (signal.aborted) return;
    throw new ApiError(
      0,
      err instanceof Error ? err.message : 'Unable to reach server.',
      'NETWORK_ERROR'
    );
  }

  if (!res.ok || !res.body) {
    let msg = `Stream failed (${res.status})`;
    let code = 'STREAM_ERROR';
    try {
      const data = (await res.json()) as { error?: string; code?: string };
      if (data.error) msg = data.error;
      if (data.code) code = data.code;
    } catch {
      // ignore
    }
    throw new ApiError(res.status, msg, code);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchEvent = (rawBlock: string) => {
    const lines = rawBlock.split('\n');
    let eventName = 'message';
    let dataLine = '';
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
    }
    if (!dataLine) return;
    const payload = JSON.parse(dataLine);
    if (eventName === 'meta') handlers.onMeta?.(payload);
    else if (eventName === 'chunk') handlers.onChunk?.(payload.text ?? '');
    else if (eventName === 'done') handlers.onDone?.(payload);
    else if (eventName === 'error') handlers.onError?.(payload.message ?? 'Generation error');
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';
    for (const block of parts) {
      if (block.trim()) dispatchEvent(block);
    }
  }
  if (buffer.trim()) {
    dispatchEvent(buffer);
  }
}

async function runDemoStream(
  chatId: string,
  content: string,
  modelId: string,
  signal: AbortSignal,
  handlers: StreamHandlers
): Promise<void> {
  const { userMsg, aiMsg, chatTitle } = browserDemo.saveDemoTurn(chatId, content, modelId);
  handlers.onMeta?.({
    userMessage: userMsg,
    assistantMessageId: aiMsg.id,
    modelId,
    chatTitle,
    phoneCommand: aiMsg.phoneCommand,
  });
  const tokens = aiMsg.content.match(/\S+\s*/g) ?? [aiMsg.content];
  for (const tok of tokens) {
    if (signal.aborted) break;
    handlers.onChunk?.(tok);
    await new Promise((r) => setTimeout(r, 14));
  }
  handlers.onDone?.({
    messageId: aiMsg.id,
    status: signal.aborted ? 'stopped' : 'complete',
    mode: 'mock',
    createdAt: aiMsg.createdAt,
  });
}

async function runDemoRegenerate(
  chatId: string,
  modelId: string,
  signal: AbortSignal,
  handlers: StreamHandlers
): Promise<void> {
  const { userMsg, aiMsg, chatTitle } = browserDemo.replaceLastAssistantReply(chatId, modelId);
  handlers.onMeta?.({
    userMessage: userMsg,
    assistantMessageId: aiMsg.id,
    modelId,
    chatTitle,
    phoneCommand: aiMsg.phoneCommand,
  });
  const tokens = aiMsg.content.match(/\S+\s*/g) ?? [aiMsg.content];
  for (const tok of tokens) {
    if (signal.aborted) break;
    handlers.onChunk?.(tok);
    await new Promise((r) => setTimeout(r, 12));
  }
  handlers.onDone?.({
    messageId: aiMsg.id,
    status: signal.aborted ? 'stopped' : 'complete',
    mode: 'mock',
    createdAt: aiMsg.createdAt,
  });
}

async function runDemoEditStream(
  chatId: string,
  messageId: string,
  content: string,
  modelId: string,
  signal: AbortSignal,
  handlers: StreamHandlers
): Promise<void> {
  const { userMsg, aiMsg, chatTitle } = browserDemo.editDemoTurn(chatId, messageId, content, modelId);
  handlers.onMeta?.({
    userMessage: userMsg,
    assistantMessageId: aiMsg.id,
    modelId,
    chatTitle,
    phoneCommand: aiMsg.phoneCommand,
  });
  const tokens = aiMsg.content.match(/\S+\s*/g) ?? [aiMsg.content];
  for (const tok of tokens) {
    if (signal.aborted) break;
    handlers.onChunk?.(tok);
    await new Promise((r) => setTimeout(r, 12));
  }
  handlers.onDone?.({
    messageId: aiMsg.id,
    status: signal.aborted ? 'stopped' : 'complete',
    mode: 'mock',
    createdAt: aiMsg.createdAt,
  });
}

export const api = {
  getSystemModels: () =>
    IS_STATIC_DEMO
      ? Promise.resolve({ models: DEMO_MODELS, anyLiveConfigured: false })
      : request<{ models: AIModel[]; anyLiveConfigured: boolean }>('/api/system/models'),
  getPersonas: () =>
    IS_STATIC_DEMO
      ? Promise.resolve({ personas: DEMO_PERSONAS })
      : request<{ personas: Persona[] }>('/api/system/personas'),
  getSharedChat: (shareId: string) => request<SharedChatData>(`/api/system/share/${shareId}`),

  getMe: () =>
    IS_STATIC_DEMO ? Promise.resolve(browserDemo.getMe()) : request<{ user: User | null }>('/api/auth/me'),
  signup: (payload: { name: string; email: string; password: string }) =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.login(payload.email))
      : request<{ user: User }>('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
  login: (payload: { email: string; password: string }) =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.login(payload.email))
      : request<{ user: User }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
  guestLogin: () =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.guestLogin())
      : request<{ user: User }>('/api/auth/guest', { method: 'POST' }),
  upgradeGuest: (payload: { name: string; email: string; password: string }) =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.login(payload.email))
      : request<{ user: User }>('/api/auth/upgrade-guest', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
  logout: () =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.logout())
      : request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  forgotPassword: (email: string) =>
    request<{ message: string; devResetCode?: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  resetPassword: (payload: { email: string; token: string; newPassword: string }) =>
    request<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProfile: (payload: {
    name?: string;
    defaultInstructions?: string;
    preferredTheme?: ThemeMode;
  }) =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.updateProfile(payload))
      : request<{ user: User }>('/api/account/profile', {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),
  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    request<{ message: string }>('/api/account/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteAccount: (payload: { password?: string; confirmText?: string }) =>
    request<{ ok: boolean; message: string }>('/api/account', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    }),

  listChats: (q?: string) =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.listChats(q))
      : request<{ chats: Chat[] }>(`/api/chats${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  createChat: (payload?: Partial<Pick<Chat, 'title' | 'modelId' | 'personaId' | 'systemPrompt' | 'temperature' | 'maxContextMessages'>>) =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.createChat(payload))
      : request<{ chat: Chat }>('/api/chats', {
          method: 'POST',
          body: JSON.stringify(payload ?? {}),
        }),
  getChat: (chatId: string) =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.getChat(chatId))
      : request<{ chat: Chat; messages: Message[] }>(`/api/chats/${chatId}`),
  updateChat: (
    chatId: string,
    payload: Partial<
      Pick<
        Chat,
        'title' | 'isPinned' | 'folderName' | 'modelId' | 'personaId' | 'systemPrompt' | 'temperature' | 'maxContextMessages'
      >
    >
  ) =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.updateChat(chatId, payload))
      : request<{ chat: Chat }>(`/api/chats/${chatId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),
  deleteChat: (chatId: string) =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.deleteChat(chatId))
      : request<{ ok: boolean }>(`/api/chats/${chatId}`, { method: 'DELETE' }),
  createShareLink: (chatId: string) =>
    request<{ shareId: string }>(`/api/chats/${chatId}/share`, { method: 'POST' }),
  revokeShareLink: (chatId: string) =>
    request<{ ok: boolean }>(`/api/chats/${chatId}/share`, { method: 'DELETE' }),

  streamMessage: (
    chatId: string,
    payload: {
      content: string;
      attachmentIds: string[];
      modelId?: string;
      webSearch?: boolean;
      generateImage?: boolean;
    },
    signal: AbortSignal,
    handlers: StreamHandlers
  ) =>
    IS_STATIC_DEMO
      ? runDemoStream(chatId, payload.content, payload.modelId ?? 'nova-fast', signal, handlers)
      : readSseStream(`/api/chats/${chatId}/messages/stream`, payload, signal, handlers),

  regenerateMessage: (
    chatId: string,
    payload: { modelId?: string },
    signal: AbortSignal,
    handlers: StreamHandlers
  ) =>
    IS_STATIC_DEMO
      ? runDemoRegenerate(chatId, payload.modelId ?? 'gemini-3.5-flash-lite', signal, handlers)
      : readSseStream(`/api/chats/${chatId}/regenerate`, payload, signal, handlers),

  editAndStreamMessage: (
    chatId: string,
    messageId: string,
    payload: { content: string; modelId?: string; webSearch?: boolean },
    signal: AbortSignal,
    handlers: StreamHandlers
  ) =>
    IS_STATIC_DEMO
      ? runDemoEditStream(
          chatId,
          messageId,
          payload.content,
          payload.modelId ?? 'gemini-3.5-flash-lite',
          signal,
          handlers
        )
      : readSseStream(
          `/api/chats/${chatId}/messages/${messageId}/edit-stream`,
          payload,
          signal,
          handlers
        ),

  compareModels: (payload: { content: string; modelIds: [string, string] }) =>
    request<{ results: CompareResult[] }>('/api/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  sendFeedback: (messageId: string, feedback: 'up' | 'down' | null) =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.sendFeedback(messageId, feedback))
      : request<{ ok: boolean; feedback: 'up' | 'down' | null }>(
          `/api/messages/${messageId}/feedback`,
          {
            method: 'PATCH',
            body: JSON.stringify({ feedback }),
          }
        ),

  reportMessage: (
    messageId: string,
    payload: { reason: 'inaccurate' | 'harmful' | 'off_topic' | 'formatting' | 'other'; details: string }
  ) =>
    request<{ ok: boolean; reportId: string }>(`/api/messages/${messageId}/report`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  uploadFile: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ attachment: Attachment }>('/api/files/upload', {
      method: 'POST',
      body: form,
    });
  },

  transcribeAudio: (blob: Blob, filename = 'voice-input.webm') => {
    const form = new FormData();
    form.append('audio', blob, filename);
    return request<{ transcript: string; mode: 'live' | 'mock' }>('/api/files/transcribe', {
      method: 'POST',
      body: form,
    });
  },

  getPhoneInfo: () =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.getPhoneInfo())
      : request<PhoneBridgeInfo>('/api/phone/info'),
  createPairCode: () => request<{ code: string; expiresAt: string }>('/api/phone/pair-code', { method: 'POST' }),
  unpairDevice: (deviceId: string) =>
    request<{ ok: boolean }>(`/api/phone/devices/${deviceId}`, { method: 'DELETE' }),
  queuePhoneCommand: (payload: {
    chatId?: string;
    messageId?: string;
    action: PhoneCommandPayload['action'];
    params: Record<string, string | number>;
    steps?: RoutineStep[];
  }) =>
    request<{ command: PhoneCommandRecord }>('/api/phone/commands', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPhoneCommand: (id: string) =>
    request<{ command: PhoneCommandRecord }>(`/api/phone/commands/${id}`),
  listPhoneCommands: () =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.listPhoneCommands())
      : request<{ commands: PhoneCommandRecord[] }>('/api/phone/commands'),

  listContacts: () =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.listContacts())
      : request<{ contacts: PhoneContact[] }>('/api/phone/contacts'),
  createContact: (payload: { name: string; alias: string; phoneNumber: string }) =>
    request<{ contact: PhoneContact }>('/api/phone/contacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteContact: (id: string) =>
    request<{ ok: boolean }>(`/api/phone/contacts/${id}`, { method: 'DELETE' }),

  listRoutines: () =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.listRoutines())
      : request<{ routines: PhoneRoutine[] }>('/api/phone/routines'),
  createRoutine: (payload: { name: string; triggerPhrase: string; actions: RoutineStep[] }) =>
    request<{ routine: PhoneRoutine }>('/api/phone/routines', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteRoutine: (id: string) =>
    request<{ ok: boolean }>(`/api/phone/routines/${id}`, { method: 'DELETE' }),

  getUsageStats: () =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.getUsageStats())
      : request<UsageStats>('/api/account/usage'),
  listPrompts: () =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.listPrompts())
      : request<{ prompts: PromptTemplate[] }>('/api/prompts'),
  createPrompt: (payload: { title: string; category: string; content: string }) =>
    request<{ prompt: PromptTemplate }>('/api/prompts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deletePrompt: (id: string) =>
    request<{ ok: boolean }>(`/api/prompts/${id}`, { method: 'DELETE' }),

  listKnowledge: () =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.listKnowledge())
      : request<{ items: KnowledgeItem[] }>('/api/knowledge'),
  addKnowledgeNote: (payload: { title: string; content: string }) =>
    request<{ item: KnowledgeItem }>('/api/knowledge', {
      method: 'POST',
      body: JSON.stringify({ ...payload, sourceType: 'note' }),
    }),
  uploadKnowledgeFile: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ item: KnowledgeItem }>('/api/knowledge/upload', {
      method: 'POST',
      body: form,
    });
  },
  deleteKnowledge: (id: string) =>
    request<{ ok: boolean }>(`/api/knowledge/${id}`, { method: 'DELETE' }),

  listAutomations: () =>
    IS_STATIC_DEMO
      ? Promise.resolve(browserDemo.listAutomations())
      : request<{ automations: AutomationItem[] }>('/api/automations'),
  createAutomation: (payload: {
    title: string;
    prompt: string;
    timeHhmm: string;
    repeatDaily: boolean;
    sendToPhone: boolean;
  }) =>
    request<{ automation: AutomationItem }>('/api/automations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAutomation: (
    id: string,
    payload: { enabled?: boolean; timeHhmm?: string; sendToPhone?: boolean }
  ) =>
    request<{ automation: AutomationItem }>(`/api/automations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  runAutomation: (id: string) =>
    request<{ output: string; automation: AutomationItem }>(`/api/automations/${id}/run`, {
      method: 'POST',
    }),
  deleteAutomation: (id: string) =>
    request<{ ok: boolean }>(`/api/automations/${id}`, { method: 'DELETE' }),
};
