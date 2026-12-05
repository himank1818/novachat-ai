export type ThemeMode = 'light' | 'dark' | 'system';

export interface User {
  id: string;
  name: string;
  email: string;
  isGuest: boolean;
  defaultInstructions: string;
  preferredTheme: ThemeMode;
  createdAt: string;
}

export type ModelCapability = 'text' | 'vision' | 'documents' | 'audio' | 'reasoning' | 'fast';

export interface AIModel {
  id: string;
  name: string;
  provider: 'openai' | 'gemini' | 'mock';
  tagline: string;
  description: string;
  capabilities: ModelCapability[];
  contextWindow: number;
  maxOutputTokens: number;
  speedTier: 'Fast' | 'Balanced' | 'Deep';
  limitsNote: string;
  supportsVision: boolean;
  supportsDocuments: boolean;
  supportsAudio: boolean;
  mode: 'live' | 'mock';
}

export interface Persona {
  id: string;
  name: string;
  icon: string;
  description: string;
  systemPrompt: string;
  recommendedTemperature: number;
}

export interface Attachment {
  id: string;
  originalName: string;
  mimeType: string;
  kind: 'image' | 'document' | 'audio';
  sizeBytes: number;
  transcript?: string | null;
  extractedPreview?: string | null;
  url: string;
}

export interface Chat {
  id: string;
  title: string;
  modelId: string;
  personaId: string;
  systemPrompt: string;
  temperature: number;
  maxContextMessages: number;
  isPinned: boolean;
  folderName: string;
  shareId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PhoneActionType =
  | 'make_call'
  | 'send_sms'
  | 'send_whatsapp'
  | 'open_app'
  | 'set_alarm'
  | 'set_timer'
  | 'open_maps'
  | 'toggle_setting'
  | 'search_web'
  | 'routine';

export interface RoutineStep {
  action: Exclude<PhoneActionType, 'routine'>;
  params: Record<string, string | number>;
}

export interface PhoneCommandPayload {
  action: PhoneActionType;
  label: string;
  summary: string;
  risk: 'low' | 'confirm';
  params: Record<string, string | number>;
  steps?: RoutineStep[];
  deepLinkUrl?: string;
}

export interface PairedDevice {
  id: string;
  deviceName: string;
  platform: string;
  telemetry?: {
    batteryPct?: number;
    isCharging?: boolean;
    notifications?: Array<{ title?: string; content?: string }>;
  } | null;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface PhoneContact {
  id: string;
  name: string;
  alias: string;
  phoneNumber: string;
  createdAt: string;
}

export interface PhoneRoutine {
  id: string;
  name: string;
  triggerPhrase: string;
  actions: RoutineStep[];
  createdAt: string;
}

export interface PromptTemplate {
  id: string;
  title: string;
  category: string;
  content: string;
  createdAt: string;
}

export interface UsageStats {
  totalChats: number;
  totalMessages: number;
  totalTokens: number;
  totalPhoneCommands: number;
  byModel: Array<{ modelId: string; messages: number; tokens: number }>;
}

export interface KnowledgeItem {
  id: string;
  title: string;
  sourceType: 'note' | 'file' | 'url';
  content: string;
  createdAt: string;
}

export interface AutomationItem {
  id: string;
  title: string;
  prompt: string;
  timeHhmm: string;
  repeatDaily: boolean;
  sendToPhone: boolean;
  enabled: boolean;
  lastRunDate: string | null;
  lastOutput: string | null;
  createdAt: string;
}

export interface CompareResult {
  modelId: string;
  content: string;
  mode: 'live' | 'mock';
  durationMs: number;
}

export interface CanvasArtifact {
  language: 'html' | 'svg' | 'mermaid';
  code: string;
  title: string;
}

export interface PhoneCommandRecord {
  id: string;
  action: PhoneActionType;
  params: Record<string, string | number>;
  status: 'pending' | 'dispatched' | 'completed' | 'failed' | 'dismissed';
  resultMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PhoneBridgeInfo {
  lanIp: string;
  webUrl: string;
  apiUrl: string;
  devices: PairedDevice[];
}

export interface Message {
  id: string;
  chatId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  modelId: string | null;
  attachments: Attachment[];
  phoneCommand?: PhoneCommandPayload | null;
  status: 'complete' | 'stopped' | 'error' | 'streaming';
  feedback: 'up' | 'down' | null;
  createdAt: string;
}

export interface SharedChatData {
  chat: {
    title: string;
    modelId: string;
    personaId: string;
    updatedAt: string;
  };
  messages: Array<{
    id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    modelId: string | null;
    status: string;
    createdAt: string;
  }>;
}
