import React, { useEffect, useRef, useState } from 'react';
import { Brain, FileUp, Plus, Trash2, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { KnowledgeItem } from '../../types';

interface KnowledgeModalProps {
  onClose: () => void;
}

export function KnowledgeModal({ onClose }: KnowledgeModalProps) {
  const { addToast } = useToast();
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api
      .listKnowledge()
      .then((res) => setItems(res.items))
      .catch(() => {});
  }, []);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { item } = await api.addKnowledgeNote({ title, content });
      setItems((prev) => [item, ...prev]);
      setTitle('');
      setContent('');
      addToast('Saved to your long-term Knowledge Base.', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Unable to save memory', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadDoc = async (file: File) => {
    setBusy(true);
    try {
      const { item } = await api.uploadKnowledgeFile(file);
      setItems((prev) => [item, ...prev]);
      addToast(`Indexed "${item.title}" in Knowledge Base.`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Document indexing failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="kb-title">
      <div className="modal-card modal-md">
        <div className="modal-header">
          <div className="modal-title-row">
            <Brain size={19} aria-hidden="true" />
            <div>
              <h2 id="kb-title">Personal Knowledge Base (Long-Term Memory)</h2>
              <p className="modal-subtitle">
                Notes & documents saved here are automatically recalled across every new chat.
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="phone-modal-sections">
          <form onSubmit={handleAddNote} className="phone-box">
            <div className="phone-box-header">
              <h3>
                <Plus size={14} /> Add Memory Note or Upload Document
              </h3>
              <input
                ref={fileRef}
                type="file"
                hidden
                accept=".txt,.md,.csv,.json,.pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadDoc(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
              >
                <FileUp size={13} /> Upload PDF / TXT / MD
              </button>
            </div>

            <input
              type="text"
              required
              placeholder="Title (e.g. My Profile & Preferences, Project Specs)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid var(--border-color)',
                background: 'var(--bg-surface)',
              }}
            />
            <textarea
              rows={3}
              required
              placeholder="Fact or knowledge to remember across chats..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid var(--border-color)',
                background: 'var(--bg-surface)',
              }}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              Save to Knowledge Base
            </button>
          </form>

          <ul className="device-list">
            {items.length === 0 ? (
              <p className="field-hint">No long-term knowledge saved yet.</p>
            ) : (
              items.map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>
                      {item.title}{' '}
                      <span className="pill pill-live" style={{ marginLeft: 6 }}>
                        {item.sourceType}
                      </span>
                    </strong>
                    <small>{item.content.slice(0, 140)}...</small>
                  </div>
                  <button
                    type="button"
                    className="icon-btn-sm danger"
                    onClick={() =>
                      void api.deleteKnowledge(item.id).then(() =>
                        setItems((prev) => prev.filter((x) => x.id !== item.id))
                      )
                    }
                    aria-label={`Delete ${item.title}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
