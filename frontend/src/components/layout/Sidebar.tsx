import React, { useState } from 'react';
import {
  Check,
  LogOut,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { Chat, User } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { ChatListSkeleton } from '../common/SkeletonLoader';

interface SidebarProps {
  isOpenMobile: boolean;
  isCollapsedDesktop: boolean;
  chats: Chat[];
  loading: boolean;
  activeChatId: string | null;
  searchQuery: string;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  user: User;
  onSearchChange: (q: string) => void;
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  onRenameChat: (chatId: string, newTitle: string) => Promise<void>;
  onTogglePin: (chatId: string, pinned: boolean) => Promise<void>;
  onDeleteChat: (chatId: string) => Promise<void>;
  onOpenAccount: () => void;
  onOpenUpgradeGuest: () => void;
  onLogout: () => Promise<void>;
  onCloseMobile: () => void;
}

export function Sidebar({
  isOpenMobile,
  isCollapsedDesktop,
  chats,
  loading,
  activeChatId,
  searchQuery,
  searchInputRef,
  user,
  onSearchChange,
  onNewChat,
  onSelectChat,
  onRenameChat,
  onTogglePin,
  onDeleteChat,
  onOpenAccount,
  onOpenUpgradeGuest,
  onLogout,
  onCloseMobile,
}: SidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<string>('ALL');
  const { t } = useLanguage();

  const folders = Array.from(
    new Set(chats.map((c) => c.folderName?.trim()).filter((f): f is string => Boolean(f)))
  );
  const visibleChats =
    selectedFolder === 'ALL'
      ? chats
      : chats.filter((c) => (c.folderName?.trim() || '') === selectedFolder);

  const pinnedChats = visibleChats.filter((c) => c.isPinned);
  const recentChats = visibleChats.filter((c) => !c.isPinned);

  const startRename = (chat: Chat) => {
    setEditingId(chat.id);
    setEditValue(chat.title);
    setConfirmDeleteId(null);
  };

  const commitRename = async (chatId: string) => {
    const trimmed = editValue.trim();
    setEditingId(null);
    if (trimmed) {
      await onRenameChat(chatId, trimmed);
    }
  };

  const renderChatGroup = (title: string, items: Chat[]) => {
    if (items.length === 0) return null;
    return (
      <div className="sidebar-group">
        <div className="sidebar-group-label">{title}</div>
        <ul className="chat-list">
          {items.map((chat) => {
            const isActive = chat.id === activeChatId;
            const isEditing = editingId === chat.id;
            const isConfirming = confirmDeleteId === chat.id;

            return (
              <li key={chat.id} className={`chat-list-item ${isActive ? 'active' : ''}`}>
                {isEditing ? (
                  <div className="chat-rename-row">
                    <input
                      type="text"
                      value={editValue}
                      autoFocus
                      onChange={(e) => setEditValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void commitRename(chat.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      aria-label="Rename conversation"
                    />
                    <button
                      type="button"
                      className="icon-btn-sm"
                      onClick={() => void commitRename(chat.id)}
                      aria-label="Save name"
                    >
                      <Check size={14} />
                    </button>
                  </div>
                ) : isConfirming ? (
                  <div className="chat-delete-confirm">
                    <span>Delete?</span>
                    <button
                      type="button"
                      className="btn btn-danger btn-xs"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        void onDeleteChat(chat.id);
                      }}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className="chat-item-btn"
                      onClick={() => {
                        onSelectChat(chat.id);
                        onCloseMobile();
                      }}
                    >
                      <MessageSquare size={15} aria-hidden="true" />
                      <span className="chat-item-title">{chat.title}</span>
                    </button>

                    <div className="chat-item-actions">
                      <button
                        type="button"
                        className="icon-btn-sm"
                        onClick={() => void onTogglePin(chat.id, !chat.isPinned)}
                        title={chat.isPinned ? 'Unpin' : 'Pin chat'}
                        aria-label={chat.isPinned ? 'Unpin chat' : 'Pin chat'}
                      >
                        {chat.isPinned ? <PinOff size={13} /> : <Pin size={13} />}
                      </button>
                      <button
                        type="button"
                        className="icon-btn-sm"
                        onClick={() => startRename(chat)}
                        title="Rename"
                        aria-label="Rename chat"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn-sm danger"
                        onClick={() => setConfirmDeleteId(chat.id)}
                        title="Delete"
                        aria-label="Delete chat"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <>
      {isOpenMobile && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`sidebar ${isOpenMobile ? 'open-mobile' : ''} ${
          isCollapsedDesktop ? 'collapsed-desktop' : ''
        }`}
        aria-label="Conversation history"
      >
        <div className="sidebar-top">
          <div className="sidebar-brand">
            <div className="brand-badge">
              <Sparkles size={16} aria-hidden="true" />
            </div>
            <span>NovaChat AI</span>
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={onCloseMobile}
              aria-label="Close sidebar"
            >
              <X size={18} />
            </button>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-full new-chat-btn"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
          >
            <Plus size={16} /> {t.newChat}
          </button>

          <div className="sidebar-search">
            <Search size={15} aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label="Search conversations"
            />
          </div>

          {folders.length > 0 && (
            <div className="folder-filter-bar" role="group" aria-label="Filter by folder">
              <button
                type="button"
                className={`folder-chip ${selectedFolder === 'ALL' ? 'active' : ''}`}
                onClick={() => setSelectedFolder('ALL')}
              >
                All
              </button>
              {folders.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`folder-chip ${selectedFolder === f ? 'active' : ''}`}
                  onClick={() => setSelectedFolder(f)}
                >
                  {f}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="sidebar-scroll">
          {loading ? (
            <ChatListSkeleton />
          ) : chats.length === 0 ? (
            <div className="sidebar-empty">
              {searchQuery ? 'No matching conversations.' : 'No chats yet. Start a new one!'}
            </div>
          ) : (
            <>
              {renderChatGroup('Pinned', pinnedChats)}
              {renderChatGroup('Recent', recentChats)}
            </>
          )}
        </div>

        <div className="sidebar-footer">
          {user.isGuest && (
            <div className="guest-banner">
              <p>Guest Mode — chats are temporary.</p>
              <button
                type="button"
                className="btn btn-primary btn-xs btn-full"
                onClick={onOpenUpgradeGuest}
              >
                <UserPlus size={13} /> Save & Sign Up
              </button>
            </div>
          )}

          <div className="user-footer-row">
            <button
              type="button"
              className="user-profile-btn"
              onClick={onOpenAccount}
              title="Account settings"
            >
              <span className="user-avatar">{user.name.charAt(0).toUpperCase()}</span>
              <span className="user-info">
                <strong>{user.name}</strong>
                <small>{user.isGuest ? 'Guest Session' : user.email}</small>
              </span>
              <Settings size={15} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => void onLogout()}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
