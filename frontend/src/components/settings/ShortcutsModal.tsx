import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: 'Enter', desc: 'Send message' },
  { keys: 'Shift + Enter', desc: 'Insert new line' },
  { keys: 'Esc', desc: 'Stop AI streaming or close active modal' },
  { keys: 'Ctrl / Cmd + K', desc: 'Focus conversation search' },
  { keys: 'Ctrl / Cmd + B', desc: 'Toggle sidebar' },
  { keys: 'Alt + N', desc: 'Start a new chat' },
  { keys: '?  or  Ctrl + /', desc: 'Show this shortcuts guide' },
];

export function ShortcutsModal({ onClose }: ShortcutsModalProps) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
      <div className="modal-card modal-sm">
        <div className="modal-header">
          <div className="modal-title-row">
            <Keyboard size={18} aria-hidden="true" />
            <h2 id="shortcuts-title">Keyboard Shortcuts</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <ul className="shortcuts-list">
          {SHORTCUTS.map((s) => (
            <li key={s.keys}>
              <span>{s.desc}</span>
              <kbd>{s.keys}</kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
