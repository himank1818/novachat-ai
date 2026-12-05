import React, { useState } from 'react';
import {
  Cpu,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Smartphone,
  Sparkles,
  User as UserIcon,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import { ErrorBanner } from '../common/ErrorBanner';
import { NovaOrb3D } from '../common/NovaOrb3D';

type AuthTab = 'login' | 'signup' | 'forgot' | 'reset' | 'upgrade';

interface AuthModalProps {
  initialTab?: AuthTab;
  closable?: boolean;
  onClose?: () => void;
}

export function AuthModal({ initialTab = 'login', closable = false, onClose }: AuthModalProps) {
  const { setUser, continueAsGuest } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { addToast } = useToast();

  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [devResetHint, setDevResetHint] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fillDemo = () => {
    setTab('login');
    setEmail('demo@novachat.local');
    setPassword('DemoPass123!');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (tab === 'login') {
        const { user } = await api.login({ email, password });
        setUser(user);
        addToast(`Welcome back, ${user.name}!`, 'success');
        onClose?.();
      } else if (tab === 'signup') {
        const { user } = await api.signup({ name, email, password });
        setUser(user);
        addToast('Account created successfully!', 'success');
        onClose?.();
      } else if (tab === 'upgrade') {
        const { user } = await api.upgradeGuest({ name, email, password });
        setUser(user);
        addToast('Guest account upgraded! All chats preserved.', 'success');
        onClose?.();
      } else if (tab === 'forgot') {
        const res = await api.forgotPassword(email);
        setDevResetHint(res.devResetCode ?? null);
        if (res.devResetCode) {
          setResetCode(res.devResetCode);
        }
        addToast(res.message, 'info');
        setTab('reset');
      } else if (tab === 'reset') {
        const res = await api.resetPassword({ email, token: resetCode, newPassword: password });
        addToast(res.message, 'success');
        setPassword('');
        setTab('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuest = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await continueAsGuest();
      addToast('Signed in as Guest. Sign up anytime to save your chats.', 'info');
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start guest session');
    } finally {
      setSubmitting(false);
    }
  };

  const cardContent = (
    <div className="auth-card">
      {closable && onClose && (
        <button type="button" className="icon-btn modal-close-btn" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      )}

      <div className="auth-header">
        {closable && (
          <div className="auth-orb-wrap">
            <NovaOrb3D size={84} />
          </div>
        )}
        <h1 id="auth-title">
          {tab === 'login' && 'Sign in to NovaChat AI'}
          {tab === 'signup' && 'Create your account'}
          {tab === 'upgrade' && 'Save your Guest chats'}
          {tab === 'forgot' && 'Reset your password'}
          {tab === 'reset' && 'Enter reset code'}
        </h1>
        <p>
          {tab === 'upgrade'
            ? 'Upgrade to a permanent account without losing your current conversations.'
            : 'Sign in to NovaChat AI for synced history, memory & phone commands.'}
        </p>
      </div>

      {(tab === 'login' || tab === 'signup') && (
        <div className="tab-switch" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'login'}
            className={`tab-btn ${tab === 'login' ? 'active' : ''}`}
            onClick={() => {
              setTab('login');
              setError(null);
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'signup'}
            className={`tab-btn ${tab === 'signup' ? 'active' : ''}`}
            onClick={() => {
              setTab('signup');
              setError(null);
            }}
          >
            Sign Up
          </button>
        </div>
      )}

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {devResetHint && tab === 'reset' && (
        <div className="dev-hint-box">
          <KeyRound size={15} />
          <span>
            Dev/Mock Reset Code: <strong>{devResetHint}</strong> (auto-filled below)
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="auth-form">
        {(tab === 'signup' || tab === 'upgrade') && (
          <label className="field">
            <span>Full Name</span>
            <div className="input-icon-wrap">
              <UserIcon size={15} className="input-icon" aria-hidden="true" />
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Priya Sharma"
                autoComplete="name"
              />
            </div>
          </label>
        )}

        <label className="field">
          <span>Email Address</span>
          <div className="input-icon-wrap">
            <Mail size={15} className="input-icon" aria-hidden="true" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
            />
          </div>
        </label>

        {tab === 'reset' && (
          <label className="field">
            <span>Reset Code</span>
            <div className="input-icon-wrap">
              <KeyRound size={15} className="input-icon" aria-hidden="true" />
              <input
                type="text"
                required
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value)}
                placeholder="8-character reset code"
              />
            </div>
          </label>
        )}

        {tab !== 'forgot' && (
          <label className="field">
            <span>{tab === 'reset' ? 'New Password' : 'Password'}</span>
            <div className="input-icon-wrap">
              <Lock size={15} className="input-icon" aria-hidden="true" />
              <input
                type="password"
                required
                minLength={tab === 'login' ? 1 : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={tab === 'login' ? 'Enter password' : 'Minimum 8 characters'}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              />
            </div>
          </label>
        )}

        <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
          {submitting && <Loader2 size={16} className="spin" />}
          {tab === 'login' && 'Sign In to NovaChat'}
          {tab === 'signup' && 'Create Account'}
          {tab === 'upgrade' && 'Save & Upgrade Account'}
          {tab === 'forgot' && 'Generate Reset Code'}
          {tab === 'reset' && 'Update Password'}
        </button>
      </form>

      <div className="auth-links">
        {tab === 'login' && (
          <>
            <button type="button" className="link-btn" onClick={() => setTab('forgot')}>
              Forgot password?
            </button>
            <button type="button" className="link-btn" onClick={fillDemo}>
              Fill demo account
            </button>
          </>
        )}
        {(tab === 'forgot' || tab === 'reset') && (
          <button type="button" className="link-btn" onClick={() => setTab('login')}>
            Back to Sign In
          </button>
        )}
      </div>

      {tab !== 'upgrade' && (
        <>
          <div className="auth-divider">
            <span>or</span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-full"
            onClick={handleGuest}
            disabled={submitting}
          >
            <UserCheck size={16} /> Continue as Guest
          </button>
        </>
      )}
    </div>
  );

  if (closable) {
    return (
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        {cardContent}
      </div>
    );
  }

  return (
    <div className="auth-screen" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      <div className="bg-grid-mesh" aria-hidden="true" />
      <div className="ambient-aurora" aria-hidden="true">
        <span className="aurora-blob blob-1" />
        <span className="aurora-blob blob-2" />
      </div>

      <button
        type="button"
        className="btn btn-secondary btn-sm auth-theme-btn"
        onClick={toggleTheme}
        aria-label="Toggle dark or light theme"
      >
        {resolvedTheme === 'dark' ? '☀️ Light' : '🌙 Dark'}
      </button>

      <div className="auth-split-shell">
        <section className="auth-showcase" aria-hidden="true">
          <div className="auth-brand-pill">
            <Sparkles size={15} />
            <span>NovaChat AI Workspace</span>
          </div>

          <div className="auth-showcase-orb">
            <NovaOrb3D size={168} active />
          </div>

          <h2 className="hero-gradient-title">
            Think Faster. Build Smarter. Control Your Phone.
          </h2>
          <p className="auth-showcase-desc">
            Real-time Gemini streaming, interactive 3D code canvas, long-term memory vault, and personal Android command bridge — all in one private workspace.
          </p>

          <div className="auth-feature-pills">
            <div className="auth-feature-item">
              <Cpu size={16} />
              <div>
                <strong>Live Multimodal AI</strong>
                <span>Text, vision, PDFs, voice & web search</span>
              </div>
            </div>
            <div className="auth-feature-item">
              <Smartphone size={16} />
              <div>
                <strong>Personal Android Bridge</strong>
                <span>Calls, WhatsApp, alarms & routines over Wi-Fi</span>
              </div>
            </div>
          </div>
        </section>

        <section className="auth-form-col">{cardContent}</section>
      </div>
    </div>
  );
}
