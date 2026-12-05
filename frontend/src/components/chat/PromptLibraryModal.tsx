import React, { useEffect, useState } from 'react';
import { BookOpen, Plus, Trash2, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { PromptTemplate } from '../../types';

interface PromptLibraryModalProps {
  onSelectPrompt: (content: string) => void;
  onClose: () => void;
}

export function PromptLibraryModal({ onSelectPrompt, onClose }: PromptLibraryModalProps) {
  const { addToast } = useToast();
  const [prompts, setPrompts] = useState<PromptTemplate[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('General');
  const [content, setContent] = useState('');

  useEffect(() => {
    api
      .listPrompts()
      .then((res) => setPrompts(res.prompts))
      .catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { prompt } = await api.createPrompt({ title, category, content });
      setPrompts((prev) => [prompt, ...prev]);
      setTitle('');
      setContent('');
      addToast('Prompt template saved.', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Unable to save template', 'error');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="prompt-lib-title">
      <div className="modal-card modal-md">
        <div className="modal-header">
          <div className="modal-title-row">
            <BookOpen size={18} aria-hidden="true" />
            <h2 id="prompt-lib-title">Prompt Library</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="phone-modal-sections">
          <form onSubmit={handleCreate} className="phone-box">
            <h3>
              <Plus size={14} /> Save New Template
            </h3>
            <div className="inline-form-grid">
              <input
                type="text"
                required
                placeholder="Template Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <input
                type="text"
                placeholder="Category (Coding, Phone, Study)"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>
            <textarea
              rows={2}
              required
              placeholder="Prompt template text..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              Save Template
            </button>
          </form>

          <ul className="device-list">
            {prompts.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="prompt-item-btn"
                  onClick={() => {
                    onSelectPrompt(p.content);
                    onClose();
                  }}
                >
                  <div>
                    <strong>{p.title}</strong>
                    <span className="pill pill-live" style={{ marginLeft: 6 }}>
                      {p.category}
                    </span>
                  </div>
                  <small>{p.content.slice(0, 110)}</small>
                </button>
                <button
                  type="button"
                  className="icon-btn-sm danger"
                  onClick={() =>
                    void api.deletePrompt(p.id).then(() =>
                      setPrompts((prev) => prev.filter((x) => x.id !== p.id))
                    )
                  }
                  aria-label={`Delete ${p.title}`}
                >
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
