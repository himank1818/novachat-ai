import { useEffect, useState } from 'react';
import {
  AlarmClock,
  Check,
  ExternalLink,
  Layers,
  Loader2,
  MapPin,
  MessageSquare,
  Phone,
  Send,
  Sliders,
  Smartphone,
  Timer,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { PhoneCommandPayload, PhoneCommandRecord } from '../../types';

interface PhoneActionCardProps {
  command: PhoneCommandPayload;
  chatId: string;
  messageId: string;
}

function getActionIcon(action: PhoneCommandPayload['action']) {
  switch (action) {
    case 'make_call':
      return Phone;
    case 'send_sms':
    case 'send_whatsapp':
      return MessageSquare;
    case 'set_alarm':
      return AlarmClock;
    case 'set_timer':
      return Timer;
    case 'open_maps':
      return MapPin;
    case 'toggle_setting':
      return Sliders;
    case 'routine':
      return Layers;
    default:
      return Smartphone;
  }
}

export function PhoneActionCard({ command, chatId, messageId }: PhoneActionCardProps) {
  const { addToast } = useToast();
  const [queuing, setQueuing] = useState(false);
  const [queuedCmd, setQueuedCmd] = useState<PhoneCommandRecord | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!queuedCmd) return;
    if (queuedCmd.status === 'completed' || queuedCmd.status === 'failed') return;

    const timer = setInterval(async () => {
      try {
        const res = await api.getPhoneCommand(queuedCmd.id);
        setQueuedCmd(res.command);
        if (res.command.status === 'completed') {
          addToast(`Phone executed: ${command.label}`, 'success');
        } else if (res.command.status === 'failed') {
          addToast(res.command.resultMessage || `Phone command failed: ${command.label}`, 'error');
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [queuedCmd, command.label, addToast]);

  if (dismissed) return null;

  const Icon = getActionIcon(command.action);

  const handleQueueToBridge = async () => {
    setQueuing(true);
    try {
      const res = await api.queuePhoneCommand({
        chatId,
        messageId,
        action: command.action,
        params: command.params,
        steps: command.steps,
      });
      setQueuedCmd(res.command);
      addToast(`Queued "${command.label}" for your paired Android phone.`, 'info');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Unable to queue phone command', 'error');
    } finally {
      setQueuing(false);
    }
  };

  return (
    <div className="phone-action-card" role="region" aria-label={`Phone command: ${command.label}`}>
      <div className="phone-action-top">
        <div className="phone-action-icon">
          <Icon size={18} aria-hidden="true" />
        </div>
        <div className="phone-action-info">
          <div className="phone-action-title-row">
            <strong>{command.label}</strong>
            <span className={`pill ${command.risk === 'confirm' ? 'pill-warn' : 'pill-live'}`}>
              {command.risk === 'confirm' ? 'Confirm Action' : 'Safe Action'}
            </span>
            {queuedCmd && (
              <span
                className={`pill ${
                  queuedCmd.status === 'completed'
                    ? 'pill-live'
                    : queuedCmd.status === 'failed'
                      ? 'pill-error'
                      : 'pill-warn'
                }`}
              >
                Bridge: {queuedCmd.status}
              </span>
            )}
          </div>
          <p>{command.summary}</p>
        </div>
      </div>

      <div className="phone-action-buttons">
        {command.deepLinkUrl && (
          <a
            href={command.deepLinkUrl}
            target={command.deepLinkUrl.startsWith('http') ? '_blank' : undefined}
            rel="noreferrer"
            className="btn btn-primary btn-sm"
          >
            <ExternalLink size={14} /> Open on Phone
          </a>
        )}

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void handleQueueToBridge()}
          disabled={queuing || Boolean(queuedCmd)}
        >
          {queuedCmd ? (
            queuedCmd.status === 'completed' ? (
              <Check size={14} />
            ) : (
              <Loader2 size={14} className={queuedCmd.status !== 'failed' ? 'spin' : ''} />
            )
          ) : (
            <Send size={14} />
          )}
          <span>
            {queuedCmd
              ? queuedCmd.status === 'completed'
                ? 'Completed on Phone'
                : queuedCmd.status === 'failed'
                  ? 'Failed on Phone'
                  : 'Waiting for Bridge...'
              : queuing
                ? 'Sending...'
                : 'Run via Android Bridge'}
          </span>
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDismissed(true)}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
