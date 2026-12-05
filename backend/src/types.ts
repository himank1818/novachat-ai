export type ThemeMode = 'light' | 'dark' | 'system';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  is_guest: number;
  default_instructions: string;
  preferred_theme: ThemeMode;
  created_at: string;
  updated_at: string;
}

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  isGuest: boolean;
  defaultInstructions: string;
  preferredTheme: ThemeMode;
  createdAt: string;
}

export interface ChatRecord {
  id: string;
  user_id: string;
  title: string;
  model_id: string;
  persona_id: string;
  system_prompt: string;
  temperature: number;
  max_context_messages: number;
  is_pinned: number;
  folder_name: string;
  share_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttachmentRecord {
  id: string;
  user_id: string;
  chat_id: string | null;
  original_name: string;
  stored_name: string;
  mime_type: string;
  kind: 'image' | 'document' | 'audio';
  size_bytes: number;
  extracted_text: string | null;
  transcript: string | null;
  created_at: string;
}

export interface MessageRecord {
  id: string;
  chat_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model_id: string | null;
  attachment_ids_json: string;
  phone_command_json: string | null;
  tokens_used: number;
  status: 'complete' | 'stopped' | 'error';
  feedback: 'up' | 'down' | null;
  created_at: string;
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
  | 'notify'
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
