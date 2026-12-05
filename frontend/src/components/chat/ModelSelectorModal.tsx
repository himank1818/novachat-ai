import { Check, Cpu, FileText, Image as ImageIcon, Music2, Sparkles, X, Zap } from 'lucide-react';
import type { AIModel } from '../../types';

interface ModelSelectorModalProps {
  models: AIModel[];
  selectedModelId: string;
  onSelect: (modelId: string) => void;
  onClose: () => void;
}

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(0)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

export function ModelSelectorModal({
  models,
  selectedModelId,
  onSelect,
  onClose,
}: ModelSelectorModalProps) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="model-modal-title">
      <div className="modal-card modal-lg">
        <div className="modal-header">
          <div>
            <h2 id="model-modal-title">Choose AI Model</h2>
            <p className="modal-subtitle">
              Compare capabilities, context limits, and whether live API keys or Mock Mode are active.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <div className="model-grid">
          {models.map((m) => {
            const active = m.id === selectedModelId;
            return (
              <button
                key={m.id}
                type="button"
                className={`model-card ${active ? 'active' : ''}`}
                onClick={() => {
                  onSelect(m.id);
                  onClose();
                }}
              >
                <div className="model-card-top">
                  <div>
                    <div className="model-card-title-row">
                      <strong>{m.name}</strong>
                      <span className={`pill ${m.mode === 'live' ? 'pill-live' : 'pill-mock'}`}>
                        {m.mode === 'live' ? 'Live API' : 'Mock Mode'}
                      </span>
                    </div>
                    <span className="model-tagline">{m.tagline}</span>
                  </div>
                  {active && <Check size={18} className="model-check" aria-hidden="true" />}
                </div>

                <p className="model-desc">{m.description}</p>

                <div className="model-badges">
                  {m.capabilities.includes('fast') && (
                    <span className="cap-badge">
                      <Zap size={12} /> Fast
                    </span>
                  )}
                  {m.capabilities.includes('reasoning') && (
                    <span className="cap-badge">
                      <Sparkles size={12} /> Reasoning
                    </span>
                  )}
                  {m.supportsVision && (
                    <span className="cap-badge">
                      <ImageIcon size={12} /> Vision
                    </span>
                  )}
                  {m.supportsDocuments && (
                    <span className="cap-badge">
                      <FileText size={12} /> Docs
                    </span>
                  )}
                  {m.supportsAudio && (
                    <span className="cap-badge">
                      <Music2 size={12} /> Audio
                    </span>
                  )}
                </div>

                <div className="model-limits">
                  <span>
                    <Cpu size={12} /> Context: {formatNumber(m.contextWindow)}
                  </span>
                  <span>Max output: {formatNumber(m.maxOutputTokens)}</span>
                  <span>Speed: {m.speedTier}</span>
                </div>
                <p className="model-limit-note">{m.limitsNote}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
