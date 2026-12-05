import React, { useEffect, useState } from 'react';
import { BarChart3, Download, KeyRound, ShieldAlert, Trash2, User as UserIcon, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { ThemeMode, UsageStats } from '../../types';
import { ErrorBanner } from '../common/ErrorBanner';

interface AccountModalProps {
  onClose: () => void;
}

export function AccountModal({ onClose }: AccountModalProps) {
  const { user, setUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const { addToast } = useToast();

  const [name, setName] = useState(user?.name ?? '');
  const [defaultInstructions, setDefaultInstructions] = useState(user?.defaultInstructions ?? '');
  const [preferredTheme, setPreferredTheme] = useState<ThemeMode>(user?.preferredTheme ?? theme);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usage, setUsage] = useState<UsageStats | null>(null);

  useEffect(() => {
    api.getUsageStats().then(setUsage).catch(() => {});
  }, []);

  if (!user) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { user: updated } = await api.updateProfile({
        name,
        defaultInstructions,
        preferredTheme,
      });
      setUser(updated);
      setTheme(preferredTheme);
      addToast('Profile & preferences saved.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.changePassword({ currentPassword, newPassword });
      addToast(res.message, 'success');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change password');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.deleteAccount(
        user.isGuest ? { confirmText: deleteConfirmText } : { password: deletePassword }
      );
      setUser(null);
      addToast('Account deleted permanently.', 'info');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete account');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="account-modal-title">
      <div className="modal-card modal-md">
        <div className="modal-header">
          <div className="modal-title-row">
            <UserIcon size={18} aria-hidden="true" />
            <h2 id="account-modal-title">Account & Privacy Settings</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

        <div className="account-sections">
          <form onSubmit={handleSaveProfile} className="settings-form">
            <h3>Profile & Default Instructions</h3>
            <label className="field">
              <span>Display Name</span>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <label className="field">
              <span>Theme Preference</span>
              <select
                value={preferredTheme}
                onChange={(e) => setPreferredTheme(e.target.value as ThemeMode)}
              >
                <option value="system">Match System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>

            <label className="field">
              <span>Global Custom Instructions (applied across chats)</span>
              <textarea
                rows={3}
                value={defaultInstructions}
                onChange={(e) => setDefaultInstructions(e.target.value)}
                placeholder="e.g., Keep answers concise and prefer modern TypeScript."
                maxLength={4000}
              />
            </label>

            <button type="submit" className="btn btn-primary" disabled={busy}>
              Save Profile
            </button>
          </form>

          {!user.isGuest && (
            <form onSubmit={handleChangePassword} className="settings-form section-divider">
              <h3>
                <KeyRound size={15} /> Change Password
              </h3>
              <label className="field">
                <span>Current Password</span>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </label>
              <label className="field">
                <span>New Password</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                />
              </label>
              <button type="submit" className="btn btn-secondary" disabled={busy}>
                Update Password
              </button>
            </form>
          )}

          <div className="settings-form section-divider">
            <h3>
              <BarChart3 size={15} /> Usage & Token Dashboard
            </h3>
            {usage ? (
              <div className="usage-grid">
                <div className="usage-stat">
                  <strong>{usage.totalChats}</strong>
                  <span>Chats</span>
                </div>
                <div className="usage-stat">
                  <strong>{usage.totalMessages}</strong>
                  <span>Messages</span>
                </div>
                <div className="usage-stat">
                  <strong>{usage.totalTokens.toLocaleString()}</strong>
                  <span>Est. Tokens</span>
                </div>
                <div className="usage-stat">
                  <strong>{usage.totalPhoneCommands}</strong>
                  <span>Phone Commands</span>
                </div>
              </div>
            ) : (
              <p className="field-hint">Loading usage metrics...</p>
            )}
          </div>

          <div className="settings-form section-divider">
            <h3>Your Data & Privacy</h3>
            <p className="field-hint">
              Download a full JSON archive of your profile, chats, and messages, or permanently remove your account.
            </p>
            <div className="export-buttons">
              <a href="/api/account/export" className="btn btn-secondary" download>
                <Download size={15} /> Export All Data (.json)
              </a>
              <button
                type="button"
                className="btn btn-danger-outline"
                onClick={() => setShowDeleteConfirm((s) => !s)}
              >
                <Trash2 size={15} /> Delete Account
              </button>
            </div>

            {showDeleteConfirm && (
              <form onSubmit={handleDeleteAccount} className="danger-box">
                <div className="danger-box-title">
                  <ShieldAlert size={16} />
                  <strong>This action cannot be undone.</strong>
                </div>
                {user.isGuest ? (
                  <label className="field">
                    <span>Type DELETE to confirm</span>
                    <input
                      type="text"
                      required
                      value={deleteConfirmText}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                      placeholder="DELETE"
                    />
                  </label>
                ) : (
                  <label className="field">
                    <span>Enter your password to confirm</span>
                    <input
                      type="password"
                      required
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                    />
                  </label>
                )}
                <button type="submit" className="btn btn-danger" disabled={busy}>
                  Permanently Delete My Account
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
