export function ChatListSkeleton() {
  return (
    <div className="skeleton-list" aria-label="Loading conversations" role="status">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="skeleton-item">
          <div className="skeleton-line skeleton-w-80" />
          <div className="skeleton-line skeleton-w-50" />
        </div>
      ))}
    </div>
  );
}

export function MessageListSkeleton() {
  return (
    <div className="message-skeletons" aria-label="Loading messages" role="status">
      <div className="skeleton-bubble skeleton-bubble-user" />
      <div className="skeleton-bubble skeleton-bubble-ai">
        <div className="skeleton-line skeleton-w-90" />
        <div className="skeleton-line skeleton-w-75" />
        <div className="skeleton-line skeleton-w-60" />
      </div>
    </div>
  );
}
