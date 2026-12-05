import {
  Brain,
  Clock,
  Columns2,
  Keyboard,
  Languages,
  Menu,
  Moon,
  PanelLeft,
  Share2,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import type { AIModel, Chat } from '../../types';

interface HeaderProps {
  activeChat: Chat | null;
  activeModel?: AIModel;
  isStreaming?: boolean;
  onOpenMobileMenu: () => void;
  onToggleDesktopSidebar: () => void;
  onOpenModels: () => void;
  onOpenPhone: () => void;
  onOpenKnowledge: () => void;
  onOpenAutomations: () => void;
  onOpenCompare: () => void;
  onOpenChatSettings: () => void;
  onOpenShareExport: () => void;
  onOpenShortcuts: () => void;
}

export function Header({
  activeChat,
  activeModel,
  isStreaming = false,
  onOpenMobileMenu,
  onToggleDesktopSidebar,
  onOpenModels,
  onOpenPhone,
  onOpenKnowledge,
  onOpenAutomations,
  onOpenCompare,
  onOpenChatSettings,
  onOpenShareExport,
  onOpenShortcuts,
}: HeaderProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { language, cycleLanguage, t } = useLanguage();

  return (
    <header className="app-header">
      <div className="header-left">
        <button
          type="button"
          className="icon-btn mobile-only"
          onClick={onOpenMobileMenu}
          aria-label="Open conversations menu"
        >
          <Menu size={20} />
        </button>

        <button
          type="button"
          className="icon-btn desktop-only"
          onClick={onToggleDesktopSidebar}
          title="Toggle sidebar (Ctrl+B)"
          aria-label="Toggle sidebar"
        >
          <PanelLeft size={18} />
        </button>

        <div
          className={`header-brand-pill ${isStreaming ? 'streaming' : ''}`}
          title={isStreaming ? 'NovaChat is generating...' : 'NovaChat AI'}
        >
          <Sparkles size={14} aria-hidden="true" />
        </div>

        <div className="header-title-wrap">
          <h2 className="header-chat-title">{activeChat?.title ?? 'New Chat'}</h2>
          {activeModel && (
            <button
              type="button"
              className="header-model-tag"
              onClick={onOpenModels}
              title="Change AI model"
            >
              <span className={`live-dot ${activeModel.mode === 'live' ? 'live' : 'mock'}`} />
              <span>{activeModel.name}</span>
              <span className={`pill ${activeModel.mode === 'live' ? 'pill-live' : 'pill-mock'}`}>
                {activeModel.mode === 'live' ? 'Live' : 'Mock Mode'}
              </span>
            </button>
          )}
        </div>
      </div>

      <div className="header-right">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onOpenPhone}
          title="Connect Android Phone & Commands"
        >
          <Smartphone size={15} />
          <span className="hide-xs">{t.phoneBtn}</span>
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={cycleLanguage}
          title={`Switch UI & Voice Language (Current: ${language})`}
          aria-label="Switch UI and Voice Language"
        >
          <Languages size={15} />
          <span>{t.badgeLabel}</span>
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onOpenKnowledge}
          title="Personal Knowledge Base (Long-Term Memory)"
          aria-label="Open Knowledge Base"
        >
          <Brain size={17} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onOpenAutomations}
          title="Scheduled Reminders & Briefings"
          aria-label="Open Automations"
        >
          <Clock size={17} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onOpenCompare}
          title="Side-by-Side Model Compare"
          aria-label="Compare AI Models"
        >
          <Columns2 size={17} />
        </button>

        {activeChat && (
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenChatSettings}
              title="Personas & System Instructions"
            >
              <SlidersHorizontal size={15} />
              <span className="hide-xs">{t.settingsBtn}</span>
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenShareExport}
              title="Export or Share chat"
            >
              <Share2 size={15} />
              <span className="hide-xs">{t.shareBtn}</span>
            </button>
          </>
        )}

        <button
          type="button"
          className="icon-btn"
          onClick={onOpenShortcuts}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
        >
          <Keyboard size={18} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={toggleTheme}
          title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
          aria-label="Toggle dark or light theme"
        >
          {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>
    </header>
  );
}
