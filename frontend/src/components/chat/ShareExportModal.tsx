import { useState } from 'react';
import { Check, Copy, Download, Link2, Trash2, X } from 'lucide-react';
import type { Chat } from '../../types';

interface ShareExportModalProps {
  chat: Chat;
  onCreateShare: () => Promise<string>;
  onRevokeShare: () => Promise<void>;
  onClose: () => void;
}

export function ShareExportModal({
  chat,
  onCreateShare,
  onRevokeShare,
  onClose,
}: ShareExportModalProps) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const shareUrl = chat.shareId ? `${window.location.origin}/?share=${chat.shareId}` : null;

  const handleCopy = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCreate = async () => {
    setBusy(true);
    try {
      await onCreateShare();
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    setBusy(true);
    try {
      await onRevokeShare();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="share-modal-title">
      <div className="modal-card modal-sm">
        <div className="modal-header">
          <h2 id="share-modal-title">Export & Share Chat</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="settings-form">
          <div className="export-section">
            <h3>Download Conversation</h3>
            <div className="export-buttons">
              <a
                href={`/api/chats/${chat.id}/export?format=md`}
                className="btn btn-secondary"
                download
              >
                <Download size={15} /> Markdown (.md)
              </a>
              <a
                href={`/api/chats/${chat.id}/export?format=json`}
                className="btn btn-secondary"
                download
              >
                <Download size={15} /> JSON (.json)
              </a>
            </div>
          </div>

          <div className="export-section">
            <h3>Public Read-Only Share Link</h3>
            <p className="field-hint">
              Anyone with this link can read a snapshot of this conversation. You can revoke access anytime.
            </p>
            {shareUrl ? (
              <div className="share-link-box">
                <input type="text" readOnly value={shareUrl} aria-label="Share URL" />
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  className="btn btn-danger-outline btn-sm"
                  onClick={handleRevoke}
                  disabled={busy}
                  title="Revoke share link"
                >
                  <Trash2 size={14} /> Revoke
                </button>
              </div>
            ) : (
              <button type="button" className="btn btn-primary" onClick={handleCreate} disabled={busy}>
                <Link2 size={15} /> {busy ? 'Creating...' : 'Create Share Link'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
