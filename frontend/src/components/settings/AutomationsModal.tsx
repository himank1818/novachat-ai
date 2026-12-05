import React, { useEffect, useState } from 'react';
import { Bell, Clock, Play, Plus, Trash2, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { AutomationItem } from '../../types';

interface AutomationsModalProps {
  onClose: () => void;
}

export function AutomationsModal({ onClose }: AutomationsModalProps) {
  const { addToast } = useToast();
  const [items, setItems] = useState<AutomationItem[]>([]);
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [timeHhmm, setTimeHhmm] = useState('08:00');
  const [repeatDaily, setRepeatDaily] = useState(true);
  const [sendToPhone, setSendToPhone] = useState(true);
  const [runningId, setRunningId] = useState<string | null>(null);

  useEffect(() => {
    api
      .listAutomations()
      .then((res) => setItems(res.automations))
      .catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { automation } = await api.createAutomation({
        title,
        prompt,
        timeHhmm,
        repeatDaily,
        sendToPhone,
      });
      setItems((prev) => [...prev, automation]);
      setTitle('');
      setPrompt('');
      addToast(`Scheduled "${automation.title}" for ${automation.timeHhmm}`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Unable to create automation', 'error');
    }
  };

  const handleRunNow = async (id: string) => {
    setRunningId(id);
    try {
      const { automation } = await api.runAutomation(id);
      setItems((prev) => prev.map((a) => (a.id === id ? automation : a)));
      addToast('Automation executed! Output updated & queued to phone if enabled.', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Execution failed', 'error');
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="auto-title">
      <div className="modal-card modal-md">
        <div className="modal-header">
          <div className="modal-title-row">
            <Clock size={19} aria-hidden="true" />
            <div>
              <h2 id="auto-title">Scheduled Briefings & Phone Alerts</h2>
              <p className="modal-subtitle">
                Automatically run AI prompts at a scheduled time and push alerts to your Android phone.
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="phone-modal-sections">
          <form onSubmit={handleCreate} className="phone-box">
            <h3>
              <Plus size={14} /> Schedule New Automation
            </h3>
            <div className="inline-form-grid">
              <input
                type="text"
                required
                placeholder="Title (e.g. Morning Briefing)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <input
                type="time"
                required
                value={timeHhmm}
                onChange={(e) => setTimeHhmm(e.target.value)}
                aria-label="Run time"
              />
            </div>
            <textarea
              rows={2}
              required
              placeholder="Prompt to run (e.g. Give me a motivating tip and 3 Python interview questions)"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid var(--border-color)',
                background: 'var(--bg-surface)',
              }}
            />
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: '0.84rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  checked={repeatDaily}
                  onChange={(e) => setRepeatDaily(e.target.checked)}
                />
                Repeat daily
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  checked={sendToPhone}
                  onChange={(e) => setSendToPhone(e.target.checked)}
                />
                <Bell size={13} /> Push notification to Android Bridge
              </label>
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              Create Schedule
            </button>
          </form>

          <ul className="device-list">
            {items.length === 0 ? (
              <p className="field-hint">No scheduled automations yet.</p>
            ) : (
              items.map((a) => (
                <li key={a.id} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div>
                      <strong>
                        {a.title} · <code>{a.timeHhmm}</code>
                      </strong>
                      <small>{a.prompt}</small>
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() => void handleRunNow(a.id)}
                        disabled={runningId === a.id}
                      >
                        <Play size={12} /> {runningId === a.id ? 'Running...' : 'Run Now'}
                      </button>
                      <button
                        type="button"
                        className="icon-btn-sm danger"
                        onClick={() =>
                          void api.deleteAutomation(a.id).then(() =>
                            setItems((prev) => prev.filter((x) => x.id !== a.id))
                          )
                        }
                        aria-label={`Delete ${a.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  {a.lastOutput && (
                    <div className="automation-last-output">
                      <strong>Last output ({a.lastRunDate || 'today'}):</strong> {a.lastOutput.slice(0, 220)}
                    </div>
                  )}
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
