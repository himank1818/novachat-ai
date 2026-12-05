import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  BatteryCharging,
  Check,
  Copy,
  KeyRound,
  Layers,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { PhoneBridgeInfo, PhoneCommandRecord, PhoneContact, PhoneRoutine } from '../../types';
import { ErrorBanner } from '../common/ErrorBanner';

interface PhoneConnectModalProps {
  onTryCommand: (commandText: string) => void;
  onClose: () => void;
}

type ModalTab = 'connect' | 'contacts' | 'routines' | 'queue';

const SAMPLE_COMMANDS = [
  'Call 9876543210',
  'WhatsApp 9876543210 saying Hello from NovaChat',
  'Set alarm for 6:30 AM',
  'Set timer for 5 minutes',
  'Open YouTube',
  'Turn flashlight on',
  'Mere phone ki battery kitni hai?',
  'Good night',
];

export function PhoneConnectModal({ onTryCommand, onClose }: PhoneConnectModalProps) {
  const { addToast } = useToast();
  const [tab, setTab] = useState<ModalTab>('connect');
  const [info, setInfo] = useState<PhoneBridgeInfo | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [commands, setCommands] = useState<PhoneCommandRecord[]>([]);
  const [contacts, setContacts] = useState<PhoneContact[]>([]);
  const [routines, setRoutines] = useState<PhoneRoutine[]>([]);
  const [pairCode, setPairCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Contact form
  const [cName, setCName] = useState('');
  const [cAlias, setCAlias] = useState('');
  const [cPhone, setCPhone] = useState('');

  // Routine form
  const [rName, setRName] = useState('');
  const [rTrigger, setRTrigger] = useState('');
  const [rAction, setRAction] = useState<'toggle_setting' | 'set_alarm' | 'open_app'>('toggle_setting');
  const [rSetting, setRSetting] = useState('dnd');
  const [rValue, setRValue] = useState('on');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [phoneInfo, cmdList, contactList, routineList] = await Promise.all([
        api.getPhoneInfo(),
        api.listPhoneCommands(),
        api.listContacts(),
        api.listRoutines(),
      ]);
      setInfo(phoneInfo);
      setCommands(cmdList.commands);
      setContacts(contactList.contacts);
      setRoutines(routineList.routines);
      const qr = await QRCode.toDataURL(phoneInfo.webUrl, { width: 168, margin: 1 });
      setQrDataUrl(qr);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load phone bridge status');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleGenerateCode = async () => {
    try {
      const res = await api.createPairCode();
      setPairCode(res);
      addToast('6-digit pairing code generated (valid for 10 min).', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Unable to generate code', 'error');
    }
  };

  const handleUnpair = async (id: string) => {
    try {
      await api.unpairDevice(id);
      setInfo((prev) =>
        prev ? { ...prev, devices: prev.devices.filter((d) => d.id !== id) } : prev
      );
      addToast('Device unpaired.', 'info');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to unpair device', 'error');
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { contact } = await api.createContact({
        name: cName,
        alias: cAlias,
        phoneNumber: cPhone,
      });
      setContacts((prev) => [...prev, contact]);
      setCName('');
      setCAlias('');
      setCPhone('');
      addToast(`Saved contact "${contact.name}"`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Unable to save contact', 'error');
    }
  };

  const handleDeleteContact = async (id: string) => {
    await api.deleteContact(id);
    setContacts((prev) => prev.filter((c) => c.id !== id));
  };

  const handleAddRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const actions =
        rAction === 'set_alarm'
          ? [{ action: 'set_alarm' as const, params: { hour: 7, minute: 0, label: rName } }]
          : rAction === 'open_app'
            ? [{ action: 'open_app' as const, params: { appName: 'YouTube', packageName: 'com.google.android.youtube' } }]
            : [{ action: 'toggle_setting' as const, params: { setting: rSetting, value: rValue } }];

      const { routine } = await api.createRoutine({
        name: rName,
        triggerPhrase: rTrigger,
        actions,
      });
      setRoutines((prev) => [...prev, routine]);
      setRName('');
      setRTrigger('');
      addToast(`Routine "${routine.name}" saved`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Unable to create routine', 'error');
    }
  };

  const handleCopyUrl = async () => {
    if (!info) return;
    await navigator.clipboard.writeText(info.webUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="phone-modal-title">
      <div className="modal-card modal-lg">
        <div className="modal-header">
          <div className="modal-title-row">
            <Smartphone size={20} aria-hidden="true" />
            <div>
              <h2 id="phone-modal-title">Personal Android Phone Hub</h2>
              <p className="modal-subtitle">
                QR PWA Access, Contacts Book, Multi-Step Routines, Live Telemetry & Remote HTTPS
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="phone-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'connect'}
            className={`tab-btn ${tab === 'connect' ? 'active' : ''}`}
            onClick={() => setTab('connect')}
          >
            <Wifi size={14} /> Connect & QR
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'contacts'}
            className={`tab-btn ${tab === 'contacts' ? 'active' : ''}`}
            onClick={() => setTab('contacts')}
          >
            <Users size={14} /> Contacts ({contacts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'routines'}
            className={`tab-btn ${tab === 'routines' ? 'active' : ''}`}
            onClick={() => setTab('routines')}
          >
            <Layers size={14} /> Routines ({routines.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'queue'}
            className={`tab-btn ${tab === 'queue' ? 'active' : ''}`}
            onClick={() => setTab('queue')}
          >
            <ShieldCheck size={14} /> Queue & Remote
          </button>
        </div>

        {error && <ErrorBanner message={error} onRetry={loadAll} onDismiss={() => setError(null)} />}

        {info && tab === 'connect' && (
          <div className="phone-modal-sections">
            <section className="phone-box phone-qr-grid">
              {qrDataUrl && (
                <div className="phone-qr-wrap">
                  <img src={qrDataUrl} alt="QR code to open NovaChat on your Android phone" />
                  <small>Scan with Phone Camera</small>
                </div>
              )}
              <div className="phone-qr-details">
                <h3>
                  <Wifi size={16} /> Same Wi-Fi PWA URL
                </h3>
                <p className="field-hint">
                  Scan QR or open in Android Chrome → <strong>Add to Home screen / Install app</strong>:
                </p>
                <div className="share-link-box">
                  <input type="text" readOnly value={info.webUrl} aria-label="Mobile Wi-Fi URL" />
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyUrl}>
                    {copiedUrl ? <Check size={14} /> : <Copy size={14} />}
                    {copiedUrl ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="field-hint">
                  API Bridge: <code>{info.apiUrl}</code>
                </p>
              </div>
            </section>

            <section className="phone-box">
              <div className="phone-box-header">
                <h3>
                  <KeyRound size={16} /> Paired Android Bridge (Termux / MacroDroid)
                </h3>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleGenerateCode}>
                  Generate Pairing Code
                </button>
              </div>

              {pairCode && (
                <div className="pair-code-banner">
                  <span>Pairing Code:</span>
                  <strong className="pair-code-digits">{pairCode.code}</strong>
                  <small>Expires {new Date(pairCode.expiresAt).toLocaleTimeString()}</small>
                </div>
              )}

              {info.devices.length === 0 ? (
                <p className="field-hint">
                  No Android bridge paired yet. Run <code>android-bridge/termux-bridge.sh</code> in Termux to pair.
                </p>
              ) : (
                <ul className="device-list">
                  {info.devices.map((d) => (
                    <li key={d.id}>
                      <div>
                        <strong>{d.deviceName}</strong>
                        <small>
                          Last seen: {d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString() : 'Never'}
                        </small>
                        {d.telemetry?.batteryPct !== undefined && (
                          <span className="pill pill-live" style={{ marginTop: 4 }}>
                            <BatteryCharging size={12} style={{ marginRight: 4 }} />
                            {d.telemetry.batteryPct}% {d.telemetry.isCharging ? 'Charging' : ''}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="icon-btn-sm danger"
                        onClick={() => void handleUnpair(d.id)}
                        title="Unpair device"
                      >
                        <Trash2 size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="phone-box">
              <h3>Quick Phone Commands</h3>
              <div className="sample-cmd-chips">
                {SAMPLE_COMMANDS.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => {
                      onTryCommand(cmd);
                      onClose();
                    }}
                  >
                    {cmd}
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === 'contacts' && (
          <div className="phone-modal-sections">
            <form onSubmit={handleAddContact} className="phone-box">
              <h3>
                <Plus size={15} /> Add Personal Contact for Voice/Text Commands
              </h3>
              <p className="field-hint">
                Save contacts like <strong>Mom</strong> or <strong>Rahul</strong> so commands like{' '}
                <code>"Mom ko call lagao"</code> resolve automatically.
              </p>
              <div className="inline-form-grid">
                <input
                  type="text"
                  required
                  placeholder="Name (e.g. Rahul Sharma)"
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Alias (e.g. Bhai, Mom)"
                  value={cAlias}
                  onChange={(e) => setCAlias(e.target.value)}
                />
                <input
                  type="tel"
                  required
                  placeholder="+919876543210"
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm">
                  Save
                </button>
              </div>
            </form>

            <section className="phone-box">
              <h3>Saved Contacts</h3>
              {contacts.length === 0 ? (
                <p className="field-hint">No contacts saved yet.</p>
              ) : (
                <ul className="device-list">
                  {contacts.map((c) => (
                    <li key={c.id}>
                      <div>
                        <strong>
                          {c.name} {c.alias ? `(${c.alias})` : ''}
                        </strong>
                        <small>{c.phoneNumber}</small>
                      </div>
                      <button
                        type="button"
                        className="icon-btn-sm danger"
                        onClick={() => void handleDeleteContact(c.id)}
                        aria-label={`Delete ${c.name}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {tab === 'routines' && (
          <div className="phone-modal-sections">
            <section className="phone-box">
              <h3>Your Routines (Say or click trigger phrase in chat)</h3>
              <ul className="device-list">
                {routines.map((r) => (
                  <li key={r.id}>
                    <div>
                      <strong>
                        {r.name} — trigger: <code>"{r.triggerPhrase}"</code>
                      </strong>
                      <small>{r.actions.map((a) => a.action).join(' → ')}</small>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        onClick={() => {
                          onTryCommand(r.triggerPhrase);
                          onClose();
                        }}
                      >
                        <Play size={12} /> Run
                      </button>
                      <button
                        type="button"
                        className="icon-btn-sm danger"
                        onClick={() =>
                          void api.deleteRoutine(r.id).then(() =>
                            setRoutines((prev) => prev.filter((x) => x.id !== r.id))
                          )
                        }
                        aria-label={`Delete ${r.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <form onSubmit={handleAddRoutine} className="phone-box">
              <h3>Create Custom Routine</h3>
              <div className="inline-form-grid">
                <input
                  type="text"
                  required
                  placeholder="Routine Name (e.g. Driving Mode)"
                  value={rName}
                  onChange={(e) => setRName(e.target.value)}
                />
                <input
                  type="text"
                  required
                  placeholder="Trigger phrase (e.g. driving mode)"
                  value={rTrigger}
                  onChange={(e) => setRTrigger(e.target.value)}
                />
                <select
                  value={rAction}
                  onChange={(e) =>
                    setRAction(e.target.value as 'toggle_setting' | 'set_alarm' | 'open_app')
                  }
                >
                  <option value="toggle_setting">Toggle Setting</option>
                  <option value="set_alarm">Set 7:00 AM Alarm</option>
                  <option value="open_app">Open YouTube</option>
                </select>
                {rAction === 'toggle_setting' && (
                  <>
                    <select value={rSetting} onChange={(e) => setRSetting(e.target.value)}>
                      <option value="dnd">DND</option>
                      <option value="flashlight">Flashlight</option>
                      <option value="wifi">Wi-Fi</option>
                    </select>
                    <select value={rValue} onChange={(e) => setRValue(e.target.value)}>
                      <option value="on">On</option>
                      <option value="off">Off</option>
                    </select>
                  </>
                )}
                <button type="submit" className="btn btn-primary btn-sm">
                  Add Routine
                </button>
              </div>
            </form>
          </div>
        )}

        {tab === 'queue' && (
          <div className="phone-modal-sections">
            <section className="phone-box">
              <div className="phone-box-header">
                <h3>Recent Bridge Command Queue</h3>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => void loadAll()}
                  disabled={loading}
                >
                  <RefreshCw size={13} /> Refresh
                </button>
              </div>
              {commands.length === 0 ? (
                <p className="field-hint">No commands queued yet.</p>
              ) : (
                <ul className="device-list">
                  {commands.slice(0, 8).map((c) => (
                    <li key={c.id}>
                      <div>
                        <strong>{c.action}</strong>
                        <small>{JSON.stringify(c.params)}</small>
                      </div>
                      <span
                        className={`pill ${
                          c.status === 'completed'
                            ? 'pill-live'
                            : c.status === 'failed'
                              ? 'pill-error'
                              : 'pill-warn'
                        }`}
                      >
                        {c.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="phone-box">
              <h3>Remote Access Outside Wi-Fi (4G/5G + HTTPS)</h3>
              <p className="field-hint">
                To use Voice Mic & PWA outside home Wi-Fi over HTTPS:
              </p>
              <ul className="remote-guide-list">
                <li>
                  <strong>Option A (Tailscale):</strong> Install Tailscale on Windows + Android and open{' '}
                  <code>http://&lt;tailscale-ip&gt;:5173</code>.
                </li>
                <li>
                  <strong>Option B (Cloudflare Tunnel):</strong> Run{' '}
                  <code>cloudflared tunnel --url http://localhost:5173</code> on PC for instant{' '}
                  <code>https://*.trycloudflare.com</code> access.
                </li>
              </ul>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
