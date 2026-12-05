import React, { useState } from 'react';
import { Flag, X } from 'lucide-react';

interface ReportModalProps {
  onSubmit: (reason: 'inaccurate' | 'harmful' | 'off_topic' | 'formatting' | 'other', details: string) => Promise<void>;
  onClose: () => void;
}

const REASONS = [
  { value: 'inaccurate', label: 'Inaccurate or misleading information' },
  { value: 'harmful', label: 'Unsafe or harmful content' },
  { value: 'off_topic', label: 'Off-topic or ignored instructions' },
  { value: 'formatting', label: 'Broken Markdown / code / layout' },
  { value: 'other', label: 'Other issue' },
] as const;

export function ReportModal({ onSubmit, onClose }: ReportModalProps) {
  const [reason, setReason] = useState<(typeof REASONS)[number]['value']>('inaccurate');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit(reason, details);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <div className="modal-card modal-sm">
        <div className="modal-header">
          <div className="modal-title-row">
            <Flag size={18} aria-hidden="true" />
            <h2 id="report-title">Report Response</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="settings-form">
          <div className="radio-group">
            {REASONS.map((r) => (
              <label key={r.value} className="radio-option">
                <input
                  type="radio"
                  name="report-reason"
                  value={r.value}
                  checked={reason === r.value}
                  onChange={() => setReason(r.value)}
                />
                <span>{r.label}</span>
              </label>
            ))}
          </div>

          <label className="field">
            <span>Additional Details (optional)</span>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="What went wrong?"
              maxLength={1000}
            />
          </label>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
