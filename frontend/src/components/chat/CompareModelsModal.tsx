import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Columns2, Loader2, X } from 'lucide-react';
import { api } from '../../services/api';
import type { AIModel, CompareResult } from '../../types';
import { ErrorBanner } from '../common/ErrorBanner';

interface CompareModelsModalProps {
  models: AIModel[];
  onClose: () => void;
}

export function CompareModelsModal({ models, onClose }: CompareModelsModalProps) {
  const [modelA, setModelA] = useState(models[0]?.id ?? 'gemini-3.5-flash-lite');
  const [modelB, setModelB] = useState(models[1]?.id ?? 'nova-fast');
  const [prompt, setPrompt] = useState('');
  const [results, setResults] = useState<CompareResult[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setRunning(true);
    setError(null);
    try {
      const res = await api.compareModels({
        content: prompt,
        modelIds: [modelA, modelB],
      });
      setResults(res.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="compare-title">
      <div className="modal-card modal-xl">
        <div className="modal-header">
          <div className="modal-title-row">
            <Columns2 size={18} aria-hidden="true" />
            <div>
              <h2 id="compare-title">Side-by-Side Model Compare</h2>
              <p className="modal-subtitle">Test one prompt on two AI models in parallel and compare quality & speed.</p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

        <form onSubmit={handleCompare} className="settings-form" style={{ marginBottom: 16 }}>
          <div className="inline-form-grid">
            <select value={modelA} onChange={(e) => setModelA(e.target.value)} aria-label="Model A">
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  A: {m.name} ({m.mode})
                </option>
              ))}
            </select>
            <select value={modelB} onChange={(e) => setModelB(e.target.value)} aria-label="Model B">
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  B: {m.name} ({m.mode})
                </option>
              ))}
            </select>
          </div>
          <div className="share-link-box">
            <input
              type="text"
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Enter prompt to compare across both models..."
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={running}>
              {running && <Loader2 size={14} className="spin" />}
              {running ? 'Running...' : 'Compare'}
            </button>
          </div>
        </form>

        {results.length > 0 && (
          <div className="compare-grid">
            {results.map((r) => (
              <div key={r.modelId} className="compare-pane">
                <div className="compare-pane-header">
                  <strong>{r.modelId}</strong>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <span className={`pill ${r.mode === 'live' ? 'pill-live' : 'pill-mock'}`}>
                      {r.mode}
                    </span>
                    <span className="pill pill-warn">{r.durationMs} ms</span>
                  </div>
                </div>
                <div className="message-markdown">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{r.content}</ReactMarkdown>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
