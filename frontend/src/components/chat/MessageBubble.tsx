import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import {
  Bot,
  Check,
  Copy,
  FileText,
  Flag,
  Music2,
  Pencil,
  Play,
  RefreshCw,
  Square,
  ThumbsDown,
  ThumbsUp,
  User as UserIcon,
  Volume2,
} from 'lucide-react';
import type { CanvasArtifact, Message } from '../../types';
import { PhoneActionCard } from './PhoneActionCard';

interface MessageBubbleProps {
  message: Message;
  isLastAssistant: boolean;
  isStreamingAny: boolean;
  isSpeaking: boolean;
  ttsSupported: boolean;
  onRegenerate: () => void;
  onEditMessage?: (messageId: string, newContent: string) => void;
  onOpenCanvas?: (artifact: CanvasArtifact) => void;
  onFeedback: (messageId: string, feedback: 'up' | 'down' | null) => void;
  onReport: (messageId: string) => void;
  onToggleSpeak: (messageId: string, content: string) => void;
}

function CodeBlock({
  className,
  children,
  onOpenCanvas,
  ...props
}: React.HTMLAttributes<HTMLElement> & {
  inline?: boolean;
  onOpenCanvas?: (artifact: CanvasArtifact) => void;
}) {
  const [copied, setCopied] = useState(false);
  const match = /language-(\w+)/.exec(className || '');
  const lang = (match?.[1] ?? '').toLowerCase();
  const isBlock = Boolean(match) || String(children).includes('\n');

  if (!isBlock) {
    return (
      <code className={`inline-code ${className || ''}`} {...props}>
        {children}
      </code>
    );
  }

  const extractText = (node: React.ReactNode): string => {
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(extractText).join('');
    if (React.isValidElement(node)) {
      return extractText((node.props as { children?: React.ReactNode }).children);
    }
    return '';
  };

  const rawCode = extractText(children).replace(/\n$/, '');
  const canCanvas = lang === 'html' || lang === 'svg' || lang === 'mermaid';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="code-block-wrap">
      <div className="code-block-header">
        <span className="code-lang">{lang || 'code'}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {canCanvas && onOpenCanvas && (
            <button
              type="button"
              className="code-copy-btn"
              onClick={() =>
                onOpenCanvas({
                  language: lang as CanvasArtifact['language'],
                  code: rawCode,
                  title: `${lang.toUpperCase()} Artifact`,
                })
              }
            >
              <Play size={12} /> Open in Canvas
            </button>
          )}
          <button
            type="button"
            className="code-copy-btn"
            onClick={handleCopy}
            aria-label="Copy code block"
          >
            {copied ? (
              <>
                <Check size={13} /> Copied
              </>
            ) : (
              <>
                <Copy size={13} /> Copy
              </>
            )}
          </button>
        </div>
      </div>
      <pre>
        <code className={className} {...props}>
          {children}
        </code>
      </pre>
    </div>
  );
}

export function MessageBubble({
  message,
  isLastAssistant,
  isStreamingAny,
  isSpeaking,
  ttsSupported,
  onRegenerate,
  onEditMessage,
  onOpenCanvas,
  onFeedback,
  onReport,
  onToggleSpeak,
}: MessageBubbleProps) {
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.content);

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 1800);
    } catch {
      // ignore
    }
  };

  const isUser = message.role === 'user';
  const isStreaming = message.status === 'streaming';

  return (
    <article
      className={`message-row ${isUser ? 'message-user' : 'message-assistant'}`}
      aria-label={isUser ? 'Your message' : 'Assistant response'}
    >
      <div className="message-avatar" aria-hidden="true">
        {isUser ? <UserIcon size={16} /> : <Bot size={16} />}
      </div>

      <div className="message-body">
        <div className="message-meta">
          <span className="message-sender">{isUser ? 'You' : 'NovaChat'}</span>
          {!isUser && message.modelId && <span className="message-model-tag">{message.modelId}</span>}
          {message.status === 'stopped' && <span className="pill pill-warn">Stopped</span>}
          {message.status === 'error' && <span className="pill pill-error">Error</span>}
        </div>

        {message.attachments.length > 0 && (
          <div className="message-attachments">
            {message.attachments.map((att) => (
              <div key={att.id} className="attachment-card">
                {att.kind === 'image' ? (
                  <a href={att.url} target="_blank" rel="noreferrer" className="attachment-image-link">
                    <img src={att.url} alt={att.originalName} className="attachment-thumb" loading="lazy" />
                    <span>{att.originalName}</span>
                  </a>
                ) : att.kind === 'audio' ? (
                  <div className="attachment-audio-box">
                    <div className="attachment-file-label">
                      <Music2 size={15} aria-hidden="true" />
                      <span>{att.originalName}</span>
                    </div>
                    <audio controls preload="none" src={att.url} className="attachment-audio-player" />
                  </div>
                ) : (
                  <a href={att.url} target="_blank" rel="noreferrer" className="attachment-doc-chip">
                    <FileText size={15} aria-hidden="true" />
                    <span>{att.originalName}</span>
                  </a>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="message-markdown">
          {editing ? (
            <div className="inline-edit-box">
              <textarea
                rows={3}
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                aria-label="Edit message"
              />
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => {
                    setEditing(false);
                    setEditDraft(message.content);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-xs"
                  onClick={() => {
                    const trimmed = editDraft.trim();
                    setEditing(false);
                    if (trimmed && onEditMessage) {
                      onEditMessage(message.id, trimmed);
                    }
                  }}
                >
                  Save & Resend
                </button>
              </div>
            </div>
          ) : isStreaming && !message.content ? (
            <div className="typing-indicator" aria-label="AI is typing">
              <span />
              <span />
              <span />
            </div>
          ) : (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeHighlight]}
              components={{
                code: ((codeProps: React.HTMLAttributes<HTMLElement>) => (
                  <CodeBlock {...codeProps} onOpenCanvas={onOpenCanvas} />
                )) as never,
                table: ({ children }) => (
                  <div className="table-wrap">
                    <table>{children}</table>
                  </div>
                ),
              }}
            >
              {message.content}
            </ReactMarkdown>
          )}
          {isStreaming && message.content && <span className="stream-cursor" aria-hidden="true" />}
        </div>

        {isUser && !editing && !isStreamingAny && onEditMessage && (
          <div className="message-actions">
            <button
              type="button"
              className="msg-action-btn"
              onClick={() => {
                setEditDraft(message.content);
                setEditing(true);
              }}
              aria-label="Edit message"
            >
              <Pencil size={13} />
              <span>Edit</span>
            </button>
          </div>
        )}

        {!isUser && message.phoneCommand && (
          <PhoneActionCard
            command={message.phoneCommand}
            chatId={message.chatId}
            messageId={message.id}
          />
        )}

        {!isUser && !isStreaming && (
          <div className="message-actions">
            <button
              type="button"
              className="msg-action-btn"
              onClick={handleCopyMessage}
              title="Copy message"
              aria-label="Copy message"
            >
              {copiedMsg ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedMsg ? 'Copied' : 'Copy'}</span>
            </button>

            {ttsSupported && (
              <button
                type="button"
                className={`msg-action-btn ${isSpeaking ? 'active' : ''}`}
                onClick={() => onToggleSpeak(message.id, message.content)}
                title={isSpeaking ? 'Stop reading aloud' : 'Read aloud'}
                aria-label={isSpeaking ? 'Stop reading aloud' : 'Read aloud'}
              >
                {isSpeaking ? <Square size={13} /> : <Volume2 size={14} />}
                <span>{isSpeaking ? 'Stop' : 'Listen'}</span>
              </button>
            )}

            <button
              type="button"
              className={`msg-action-btn ${message.feedback === 'up' ? 'active-up' : ''}`}
              onClick={() => onFeedback(message.id, message.feedback === 'up' ? null : 'up')}
              title="Helpful response"
              aria-label="Thumbs up"
              aria-pressed={message.feedback === 'up'}
            >
              <ThumbsUp size={14} />
            </button>

            <button
              type="button"
              className={`msg-action-btn ${message.feedback === 'down' ? 'active-down' : ''}`}
              onClick={() => onFeedback(message.id, message.feedback === 'down' ? null : 'down')}
              title="Unhelpful response"
              aria-label="Thumbs down"
              aria-pressed={message.feedback === 'down'}
            >
              <ThumbsDown size={14} />
            </button>

            {isLastAssistant && !isStreamingAny && (
              <button
                type="button"
                className="msg-action-btn"
                onClick={onRegenerate}
                title="Regenerate response"
                aria-label="Regenerate response"
              >
                <RefreshCw size={14} />
                <span>Regenerate</span>
              </button>
            )}

            <button
              type="button"
              className="msg-action-btn"
              onClick={() => onReport(message.id)}
              title="Report response"
              aria-label="Report response"
            >
              <Flag size={14} />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
