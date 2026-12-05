import { AlertTriangle, RefreshCw, ShieldAlert, WifiOff, X } from 'lucide-react';

interface ErrorBannerProps {
  variant?: 'error' | 'offline' | 'permission';
  title?: string;
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export function ErrorBanner({
  variant = 'error',
  title,
  message,
  onRetry,
  onDismiss,
}: ErrorBannerProps) {
  const Icon =
    variant === 'offline' ? WifiOff : variant === 'permission' ? ShieldAlert : AlertTriangle;

  return (
    <div className={`status-banner status-banner-${variant}`} role="alert">
      <div className="status-banner-icon">
        <Icon size={18} aria-hidden="true" />
      </div>
      <div className="status-banner-body">
        {title && <strong className="status-banner-title">{title}</strong>}
        <p className="status-banner-msg">{message}</p>
      </div>
      <div className="status-banner-actions">
        {onRetry && (
          <button type="button" className="btn btn-sm btn-secondary" onClick={onRetry}>
            <RefreshCw size={14} /> Retry
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            className="icon-btn-sm"
            onClick={onDismiss}
            aria-label="Dismiss alert"
          >
            <X size={15} />
          </button>
        )}
      </div>
    </div>
  );
}
