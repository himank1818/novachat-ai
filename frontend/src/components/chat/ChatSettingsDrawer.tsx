import React, { useState } from 'react';
import { SlidersHorizontal, Sparkles, X } from 'lucide-react';
import type { AIModel, Chat, Persona } from '../../types';

interface ChatSettingsDrawerProps {
  chat: Chat;
  models: AIModel[];
  personas: Persona[];
  onSave: (updates: {
    modelId: string;
    personaId: string;
    folderName: string;
    systemPrompt: string;
    temperature: number;
    maxContextMessages: number;
  }) => Promise<void>;
  onClose: () => void;
}

export function ChatSettingsDrawer({
  chat,
  models,
  personas,
  onSave,
  onClose,
}: ChatSettingsDrawerProps) {
  const [modelId, setModelId] = useState(chat.modelId);
  const [personaId, setPersonaId] = useState(chat.personaId);
  const [folderName, setFolderName] = useState(chat.folderName || '');
  const [systemPrompt, setSystemPrompt] = useState(chat.systemPrompt);
  const [temperature, setTemperature] = useState(chat.temperature);
  const [maxContextMessages, setMaxContextMessages] = useState(chat.maxContextMessages);
  const [saving, setSaving] = useState(false);

  const handleSelectPersona = (p: Persona) => {
    setPersonaId(p.id);
    setTemperature(p.recommendedTemperature);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        modelId,
        personaId,
        folderName: folderName.trim(),
        systemPrompt,
        temperature,
        maxContextMessages,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const activePersona = personas.find((p) => p.id === personaId);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="chat-settings-title">
      <div className="modal-card modal-md">
        <div className="modal-header">
          <div className="modal-title-row">
            <SlidersHorizontal size={18} aria-hidden="true" />
            <h2 id="chat-settings-title">Chat Settings & Persona</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="settings-form">
          <div className="field">
            <span>Assistant Persona</span>
            <div className="persona-grid">
              {personas.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`persona-chip ${personaId === p.id ? 'active' : ''}`}
                  onClick={() => handleSelectPersona(p)}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  <div>
                    <strong>{p.name}</strong>
                    <small>{p.description}</small>
                  </div>
                </button>
              ))}
            </div>
            {activePersona && (
              <p className="field-hint">
                <strong>Base persona prompt:</strong> {activePersona.systemPrompt}
              </p>
            )}
          </div>

          <label className="field">
            <span>Model for this chat</span>
            <select value={modelId} onChange={(e) => setModelId(e.target.value)}>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.mode === 'live' ? 'Live' : 'Mock'})
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Folder / Tag (optional)</span>
            <input
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder="e.g., Work, Phone, Coding, Study"
              maxLength={40}
            />
          </label>

          <label className="field">
            <span>Chat-Specific System Instructions</span>
            <textarea
              rows={3}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="e.g., Always answer in Hinglish with bullet points and TypeScript examples..."
              maxLength={4000}
            />
          </label>

          <div className="slider-row">
            <label className="field">
              <span>Creativity (Temperature): {temperature.toFixed(1)}</span>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.1}
                value={temperature}
                onChange={(e) => setTemperature(parseFloat(e.target.value))}
              />
            </label>

            <label className="field">
              <span>Context Window (Messages): {maxContextMessages}</span>
              <input
                type="range"
                min={4}
                max={50}
                step={2}
                value={maxContextMessages}
                onChange={(e) => setMaxContextMessages(parseInt(e.target.value, 10))}
              />
            </label>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Chat Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
