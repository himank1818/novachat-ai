import { useEffect, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import type { AIModel, CanvasArtifact, Message, Persona } from '../../types';
import { EmptyState } from '../common/EmptyState';
import { ErrorBanner } from '../common/ErrorBanner';
import { MessageListSkeleton } from '../common/SkeletonLoader';
import { MessageBubble } from './MessageBubble';

interface ChatViewProps {
  messages: Message[];
  loading: boolean;
  isStreaming: boolean;
  isOnline: boolean;
  error: string | null;
  activeModel?: AIModel;
  activePersona?: Persona;
  speakingId: string | null;
  ttsSupported: boolean;
  onSelectStarterPrompt: (prompt: string) => void;
  onRegenerate: () => void;
  onEditMessage: (messageId: string, newContent: string) => void;
  onOpenCanvas: (artifact: CanvasArtifact) => void;
  onFeedback: (messageId: string, feedback: 'up' | 'down' | null) => void;
  onReport: (messageId: string) => void;
  onToggleSpeak: (messageId: string, content: string) => void;
  onRetryLoad?: () => void;
  onDismissError: () => void;
}

export function ChatView({
  messages,
  loading,
  isStreaming,
  isOnline,
  error,
  activeModel,
  activePersona,
  speakingId,
  ttsSupported,
  onSelectStarterPrompt,
  onRegenerate,
  onEditMessage,
  onOpenCanvas,
  onFeedback,
  onReport,
  onToggleSpeak,
  onRetryLoad,
  onDismissError,
}: ChatViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  const lastAssistantIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant') return i;
    }
    return -1;
  })();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 220 || isStreaming) {
      bottomRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth' });
    }
  }, [messages, isStreaming]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(distance > 200);
  };

  return (
    <div className="chat-scroll-area" ref={containerRef} onScroll={handleScroll}>
      <div className="chat-inner">
        {!isOnline && (
          <ErrorBanner
            variant="offline"
            title="You are offline"
            message="Viewing cached conversation. Reconnect to the internet to send new messages or upload files."
          />
        )}

        {error && (
          <ErrorBanner
            variant="error"
            title="Something went wrong"
            message={error}
            onRetry={onRetryLoad}
            onDismiss={onDismissError}
          />
        )}

        {loading ? (
          <MessageListSkeleton />
        ) : messages.length === 0 ? (
          <EmptyState
            activeModel={activeModel}
            activePersona={activePersona}
            onSelectPrompt={onSelectStarterPrompt}
          />
        ) : (
          <div className="message-list">
            {messages.map((msg, idx) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                isLastAssistant={idx === lastAssistantIdx}
                isStreamingAny={isStreaming}
                isSpeaking={speakingId === msg.id}
                ttsSupported={ttsSupported}
                onRegenerate={onRegenerate}
                onEditMessage={onEditMessage}
                onOpenCanvas={onOpenCanvas}
                onFeedback={onFeedback}
                onReport={onReport}
                onToggleSpeak={onToggleSpeak}
              />
            ))}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {showScrollBtn && (
        <button
          type="button"
          className="scroll-bottom-btn"
          onClick={() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' })}
          aria-label="Scroll to bottom"
        >
          <ArrowDown size={16} />
        </button>
      )}
    </div>
  );
}
