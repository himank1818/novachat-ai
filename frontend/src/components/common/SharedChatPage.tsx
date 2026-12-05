import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { ArrowLeft, Bot, Sparkles, User as UserIcon } from 'lucide-react';
import { api } from '../../services/api';
import type { SharedChatData } from '../../types';
import { ErrorBanner } from './ErrorBanner';
import { MessageListSkeleton } from './SkeletonLoader';

interface SharedChatPageProps {
  shareId: string;
  onExitShare: () => void;
}

export function SharedChatPage({ shareId, onExitShare }: SharedChatPageProps) {
  const [data, setData] = useState<SharedChatData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    api
      .getSharedChat(shareId)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load shared chat.'))
      .finally(() => setLoading(false));
  }, [shareId]);

  return (
    <div className="shared-page">
      <header className="shared-header">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onExitShare}>
          <ArrowLeft size={16} /> Open NovaChat
        </button>
        <div className="shared-brand">
          <Sparkles size={16} />
          <span>Shared Read-Only Conversation</span>
        </div>
      </header>

      <main className="shared-main">
        {loading && <MessageListSkeleton />}
        {error && <ErrorBanner title="Shared link unavailable" message={error} />}
        {data && (
          <>
            <div className="shared-meta">
              <h1>{data.chat.title}</h1>
              <p>
                Model: <strong>{data.chat.modelId}</strong> · Updated{' '}
                {new Date(data.chat.updatedAt).toLocaleString()}
              </p>
            </div>
            <div className="shared-messages">
              {data.messages.map((m) => (
                <article
                  key={m.id}
                  className={`message-row ${m.role === 'user' ? 'message-user' : 'message-assistant'}`}
                >
                  <div className="message-avatar" aria-hidden="true">
                    {m.role === 'user' ? <UserIcon size={16} /> : <Bot size={16} />}
                  </div>
                  <div className="message-body">
                    <div className="message-markdown">
                      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
                        {m.content}
                      </ReactMarkdown>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
