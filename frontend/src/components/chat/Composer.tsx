import React, { useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  ChevronDown,
  FileText,
  Globe,
  Headphones,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Music2,
  Paperclip,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import type { AIModel, Attachment } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { ErrorBanner } from '../common/ErrorBanner';

interface ComposerProps {
  value: string;
  onChange: (val: string) => void;
  attachments: Attachment[];
  uploading: boolean;
  isStreaming: boolean;
  isOnline: boolean;
  activeModel?: AIModel;
  webSearch: boolean;
  generateImage: boolean;
  handsFreeMode: boolean;
  onToggleWebSearch: () => void;
  onToggleGenerateImage: () => void;
  onToggleHandsFree: () => void;
  onOpenPrompts: () => void;
  onUploadFiles: (files: FileList | File[]) => Promise<void>;
  onRemoveAttachment: (id: string) => void;
  onSend: (overrideText?: string) => void;
  onStop: () => void;
  onOpenModels: () => void;
}

export function Composer({
  value,
  onChange,
  attachments,
  uploading,
  isStreaming,
  isOnline,
  activeModel,
  webSearch,
  generateImage,
  handsFreeMode,
  onToggleWebSearch,
  onToggleGenerateImage,
  onToggleHandsFree,
  onOpenPrompts,
  onUploadFiles,
  onRemoveAttachment,
  onSend,
  onStop,
  onOpenModels,
}: ComposerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [dragging, setDragging] = useState(false);
  const { language, t } = useLanguage();

  const { status: voiceStatus, errorMessage: voiceError, toggleListening, clearVoiceError } =
    useSpeechRecognition((transcript) => {
      if (handsFreeMode) {
        onSend(transcript);
        return;
      }
      onChange(value ? `${value.trimEnd()} ${transcript}` : transcript);
      textareaRef.current?.focus();
    }, language);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && isOnline && (value.trim() || attachments.length > 0)) {
        onSend();
      }
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      void onUploadFiles(e.dataTransfer.files);
    }
  };

  const canSend =
    isOnline && !uploading && !isStreaming && (value.trim().length > 0 || attachments.length > 0);

  return (
    <div
      className={`composer-shell ${dragging ? 'composer-dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      {voiceError && (
        <ErrorBanner
          variant={voiceStatus === 'permission-denied' ? 'permission' : 'error'}
          title={voiceStatus === 'permission-denied' ? 'Microphone Access Denied' : 'Voice Input'}
          message={voiceError}
          onDismiss={clearVoiceError}
        />
      )}

      {attachments.length > 0 && (
        <div className="composer-attachments" aria-label="Attached files">
          {attachments.map((att) => (
            <div key={att.id} className="composer-chip">
              {att.kind === 'image' ? (
                <ImageIcon size={14} aria-hidden="true" />
              ) : att.kind === 'audio' ? (
                <Music2 size={14} aria-hidden="true" />
              ) : (
                <FileText size={14} aria-hidden="true" />
              )}
              <span className="composer-chip-name" title={att.originalName}>
                {att.originalName}
              </span>
              <button
                type="button"
                className="icon-btn-sm"
                onClick={() => onRemoveAttachment(att.id)}
                aria-label={`Remove ${att.originalName}`}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className={`composer-box ${isStreaming ? 'composer-streaming' : ''}`}>
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            !isOnline
              ? 'You are offline. Reconnect to send messages...'
              : voiceStatus === 'listening' || voiceStatus === 'recording'
                ? t.listeningPlaceholder
                : voiceStatus === 'transcribing'
                  ? 'Transcribing audio...'
                  : t.composerPlaceholder
          }
          aria-label="Message input"
          disabled={!isOnline}
          className="composer-textarea"
        />

        <div className="composer-toolbar">
          <div className="composer-left-tools">
            <input
              ref={fileInputRef}
              type="file"
              hidden
              multiple
              accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.md,.csv,.json,.mp3,.wav,.webm,.ogg,.m4a"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void onUploadFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              className="icon-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || !isOnline}
              title="Attach image, document, or audio"
              aria-label="Attach image, document, or audio"
            >
              {uploading ? <Loader2 size={18} className="spin" /> : <Paperclip size={18} />}
            </button>

            <button
              type="button"
              className={`icon-btn ${
                voiceStatus === 'listening' || voiceStatus === 'recording' ? 'btn-recording' : ''
              }`}
              onClick={toggleListening}
              disabled={!isOnline || voiceStatus === 'transcribing'}
              title={
                voiceStatus === 'listening' || voiceStatus === 'recording'
                  ? 'Stop voice input'
                  : 'Voice input'
              }
              aria-label="Toggle voice input"
            >
              {voiceStatus === 'transcribing' ? (
                <Loader2 size={18} className="spin" />
              ) : voiceStatus === 'permission-denied' ? (
                <MicOff size={18} />
              ) : (
                <Mic size={18} />
              )}
            </button>

            <button
              type="button"
              className="model-pill-btn"
              onClick={onOpenModels}
              title="Switch AI model"
            >
              <span>{activeModel?.name ?? 'Select Model'}</span>
              {activeModel?.mode === 'mock' && <span className="pill pill-mock">Mock</span>}
              <ChevronDown size={14} aria-hidden="true" />
            </button>

            <button
              type="button"
              className={`tool-pill-btn ${webSearch ? 'btn-toggle-active' : ''}`}
              onClick={onToggleWebSearch}
              title="Toggle Live Web Search Grounding"
              aria-label="Toggle Web Search"
              aria-pressed={webSearch}
            >
              <Globe size={15} />
              <span className="hide-xs">Web</span>
            </button>

            <button
              type="button"
              className={`tool-pill-btn ${generateImage ? 'btn-toggle-active' : ''}`}
              onClick={onToggleGenerateImage}
              title="Toggle AI Image Generation"
              aria-label="Toggle Image Generation"
              aria-pressed={generateImage}
            >
              <Wand2 size={15} />
              <span className="hide-xs">Image</span>
            </button>

            <button
              type="button"
              className={`tool-pill-btn ${handsFreeMode ? 'btn-toggle-active' : ''}`}
              onClick={onToggleHandsFree}
              title="Hands-Free Voice Mode (auto-send & auto-speak replies)"
              aria-label="Toggle Hands-Free Voice Mode"
              aria-pressed={handsFreeMode}
            >
              <Headphones size={15} />
              <span className="hide-xs">Voice</span>
            </button>

            <button
              type="button"
              className="tool-pill-btn"
              onClick={onOpenPrompts}
              title="Prompt Library Templates"
              aria-label="Open Prompt Library"
            >
              <BookOpen size={15} />
              <span className="hide-xs">Prompts</span>
            </button>
          </div>

          <div className="composer-right-tools">
            {isStreaming ? (
              <button
                type="button"
                className="btn-stop"
                onClick={onStop}
                title="Stop generating (Esc)"
                aria-label="Stop generating"
              >
                <Square size={14} fill="currentColor" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn-send"
                onClick={() => onSend()}
                disabled={!canSend}
                title="Send message (Enter)"
                aria-label="Send message"
              >
                <ArrowUp size={18} />
              </button>
            )}
          </div>
        </div>
      </div>

      <p className="composer-disclaimer">{t.disclaimer}</p>
    </div>
  );
}
