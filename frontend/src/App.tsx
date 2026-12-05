import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthModal } from './components/auth/AuthModal';
import { CanvasDrawer } from './components/chat/CanvasDrawer';
import { ChatSettingsDrawer } from './components/chat/ChatSettingsDrawer';
import { ChatView } from './components/chat/ChatView';
import { CompareModelsModal } from './components/chat/CompareModelsModal';
import { Composer } from './components/chat/Composer';
import { ModelSelectorModal } from './components/chat/ModelSelectorModal';
import { PromptLibraryModal } from './components/chat/PromptLibraryModal';
import { ReportModal } from './components/chat/ReportModal';
import { ShareExportModal } from './components/chat/ShareExportModal';
import { SharedChatPage } from './components/common/SharedChatPage';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { PhoneConnectModal } from './components/phone/PhoneConnectModal';
import { AccountModal } from './components/settings/AccountModal';
import { AutomationsModal } from './components/settings/AutomationsModal';
import { KnowledgeModal } from './components/settings/KnowledgeModal';
import { ShortcutsModal } from './components/settings/ShortcutsModal';
import { useAuth } from './context/AuthContext';
import { useLanguage } from './context/LanguageContext';
import { useToast } from './context/ToastContext';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useTextToSpeech } from './hooks/useTextToSpeech';
import { api, ApiError } from './services/api';
import type {
  AIModel,
  Attachment,
  CanvasArtifact,
  Chat,
  Message,
  Persona,
  PhoneCommandPayload,
} from './types';

function getShareIdFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('share');
}

function getPrefillFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('prefill') ?? '';
}

export default function App() {
  const { user, loading: authLoading, logout } = useAuth();
  const { language } = useLanguage();
  const { addToast } = useToast();
  const isOnline = useOnlineStatus();
  const { supported: ttsSupported, speakingId, speak, stop: stopTts } = useTextToSpeech(language);

  const [shareId, setShareId] = useState<string | null>(getShareIdFromUrl);

  const [models, setModels] = useState<AIModel[]>([]);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [draftText, setDraftText] = useState(getPrefillFromUrl);
  const [draftAttachments, setDraftAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);

  const [selectedModelId, setSelectedModelId] = useState('gemini-3.5-flash-lite');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);

  const [showModelsModal, setShowModelsModal] = useState(false);
  const [showChatSettings, setShowChatSettings] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [showPromptLibrary, setShowPromptLibrary] = useState(false);
  const [showKnowledgeModal, setShowKnowledgeModal] = useState(false);
  const [showAutomationsModal, setShowAutomationsModal] = useState(false);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [canvasArtifact, setCanvasArtifact] = useState<CanvasArtifact | null>(null);
  const [webSearch, setWebSearch] = useState(false);
  const [generateImage, setGenerateImage] = useState(false);
  const [handsFreeMode, setHandsFreeMode] = useState(false);
  const [reportMessageId, setReportMessageId] = useState<string | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const autoSelectedUserRef = useRef<string | null>(null);
  const skipNextLoadChatIdRef = useRef<string | null>(null);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) ?? null,
    [chats, activeChatId]
  );

  const effectiveModelId = activeChat?.modelId ?? selectedModelId;
  const activeModel = useMemo(
    () => models.find((m) => m.id === effectiveModelId) ?? models[0],
    [models, effectiveModelId]
  );
  const activePersona = useMemo(
    () => personas.find((p) => p.id === (activeChat?.personaId ?? 'general')) ?? personas[0],
    [personas, activeChat?.personaId]
  );

  // Load models & personas once
  useEffect(() => {
    api
      .getSystemModels()
      .then((res) => setModels(res.models))
      .catch(() => {});
    api
      .getPersonas()
      .then((res) => setPersonas(res.personas))
      .catch(() => {});
  }, []);

  // Load chats when user logs in or search changes
  const fetchChats = useCallback(
    async (query?: string) => {
      if (!user) return;
      setChatsLoading(true);
      try {
        const res = await api.listChats(query);
        setChats(res.chats);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return;
        addToast(err instanceof Error ? err.message : 'Unable to load chats', 'error');
      } finally {
        setChatsLoading(false);
      }
    },
    [user, addToast]
  );

  useEffect(() => {
    if (!user) {
      setChats([]);
      setActiveChatId(null);
      setMessages([]);
      return;
    }
    const timer = setTimeout(() => {
      void fetchChats(searchQuery);
    }, searchQuery ? 220 : 0);
    return () => clearTimeout(timer);
  }, [user, searchQuery, fetchChats]);

  // Select first chat automatically once per login session
  useEffect(() => {
    if (!user) {
      autoSelectedUserRef.current = null;
      return;
    }
    if (
      autoSelectedUserRef.current !== user.id &&
      !activeChatId &&
      chats.length > 0 &&
      !searchQuery
    ) {
      autoSelectedUserRef.current = user.id;
      setActiveChatId(chats[0].id);
    }
  }, [user, activeChatId, chats, searchQuery]);

  const loadChatMessages = useCallback(async (chatId: string) => {
    setMessagesLoading(true);
    setChatError(null);
    try {
      const res = await api.getChat(chatId);
      setMessages(res.messages);
      setSelectedModelId(res.chat.modelId);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Failed to load conversation');
    } finally {
      setMessagesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeChatId && user) {
      if (skipNextLoadChatIdRef.current === activeChatId) {
        skipNextLoadChatIdRef.current = null;
        return;
      }
      void loadChatMessages(activeChatId);
    } else if (!activeChatId) {
      setMessages([]);
    }
  }, [activeChatId, user, loadChatMessages]);

  const handleNewChat = useCallback(() => {
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    setActiveChatId(null);
    setMessages([]);
    setDraftText('');
    setDraftAttachments([]);
    setChatError(null);
    setSelectedModelId('gemini-3.5-flash-lite');
    stopTts();
  }, [stopTts]);

  const handleUploadFiles = async (files: FileList | File[]) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;
    setUploading(true);
    try {
      for (const file of fileArray) {
        const { attachment } = await api.uploadFile(file);
        setDraftAttachments((prev) => [...prev, attachment]);
      }
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'File upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const runStream = async (
    chatId: string,
    mode: 'send' | 'regenerate' | 'edit',
    payload: { content?: string; attachmentIds?: string[]; modelId?: string; messageId?: string }
  ) => {
    const controller = new AbortController();
    streamAbortRef.current = controller;
    setIsStreaming(true);
    setChatError(null);

    const tempAssistantId = `temp-ai-${Date.now()}`;
    const optimisticModel = payload.modelId ?? effectiveModelId;

    if (mode === 'regenerate') {
      setMessages((prev) => {
        const copy = [...prev];
        if (copy.length > 0 && copy[copy.length - 1].role === 'assistant') {
          copy.pop();
        }
        return [
          ...copy,
          {
            id: tempAssistantId,
            chatId,
            role: 'assistant',
            content: '',
            modelId: optimisticModel,
            attachments: [],
            status: 'streaming',
            feedback: null,
            createdAt: new Date().toISOString(),
          },
        ];
      });
    } else if (mode === 'edit' && payload.messageId) {
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === payload.messageId);
        const kept = idx >= 0 ? prev.slice(0, idx + 1) : [...prev];
        const updated = kept.map((m) =>
          m.id === payload.messageId ? { ...m, content: payload.content ?? m.content } : m
        );
        return [
          ...updated,
          {
            id: tempAssistantId,
            chatId,
            role: 'assistant',
            content: '',
            modelId: optimisticModel,
            attachments: [],
            status: 'streaming',
            feedback: null,
            createdAt: new Date().toISOString(),
          },
        ];
      });
    }

    let realAssistantId = tempAssistantId;
    let streamedText = '';

    const handlers = {
      onMeta: (meta: {
        userMessage: Message;
        assistantMessageId: string;
        modelId: string;
        chatTitle: string;
        phoneCommand?: PhoneCommandPayload | null;
      }) => {
        realAssistantId = meta.assistantMessageId;
        setChats((prev) =>
          prev.map((c) =>
            c.id === chatId
              ? { ...c, title: meta.chatTitle, modelId: meta.modelId, updatedAt: new Date().toISOString() }
              : c
          )
        );
        setMessages((prev) => {
          if (mode === 'send') {
            return [
              ...prev,
              meta.userMessage,
              {
                id: meta.assistantMessageId,
                chatId,
                role: 'assistant',
                content: '',
                modelId: meta.modelId,
                attachments: [],
                phoneCommand: meta.phoneCommand ?? null,
                status: 'streaming',
                feedback: null,
                createdAt: new Date().toISOString(),
              },
            ];
          }
          return prev.map((m) =>
            m.id === tempAssistantId
              ? {
                  ...m,
                  id: meta.assistantMessageId,
                  modelId: meta.modelId,
                  phoneCommand: meta.phoneCommand ?? null,
                }
              : m
          );
        });
      },
      onChunk: (text: string) => {
        streamedText += text;
        setMessages((prev) =>
          prev.map((m) => (m.id === realAssistantId ? { ...m, content: m.content + text } : m))
        );
      },
      onDone: (done: {
        messageId: string;
        status: 'complete' | 'stopped';
        attachments?: Attachment[];
        fallbackReason?: string;
      }) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === done.messageId
              ? {
                  ...m,
                  status: done.status,
                  attachments:
                    done.attachments && done.attachments.length > 0 ? done.attachments : m.attachments,
                }
              : m
          )
        );
        if (done.fallbackReason) {
          addToast(`Switched to Mock Mode (${done.fallbackReason})`, 'info');
        }
        if (handsFreeMode && done.status === 'complete' && ttsSupported && streamedText) {
          speak(done.messageId, streamedText);
        }
      },
      onError: (msg: string) => {
        setChatError(msg);
        setMessages((prev) =>
          prev.map((m) => (m.id === realAssistantId ? { ...m, status: 'error' } : m))
        );
      },
    };

    try {
      if (mode === 'send') {
        await api.streamMessage(
          chatId,
          {
            content: payload.content ?? '',
            attachmentIds: payload.attachmentIds ?? [],
            modelId: optimisticModel,
            webSearch,
            generateImage,
          },
          controller.signal,
          handlers
        );
        if (generateImage) setGenerateImage(false);
      } else if (mode === 'edit' && payload.messageId) {
        await api.editAndStreamMessage(
          chatId,
          payload.messageId,
          {
            content: payload.content ?? '',
            modelId: optimisticModel,
            webSearch,
          },
          controller.signal,
          handlers
        );
      } else {
        await api.regenerateMessage(
          chatId,
          { modelId: optimisticModel },
          controller.signal,
          handlers
        );
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setChatError(err instanceof Error ? err.message : 'Streaming failed');
      }
    } finally {
      setIsStreaming(false);
      streamAbortRef.current = null;
      setMessages((prev) =>
        prev.map((m) => (m.status === 'streaming' ? { ...m, status: 'stopped' } : m))
      );
    }
  };

  const handleSend = async (overrideText?: string) => {
    const content = (overrideText ?? draftText).trim();
    const attachmentIds = draftAttachments.map((a) => a.id);
    if (!content && attachmentIds.length === 0) return;

    if (!overrideText) {
      setDraftText('');
      setDraftAttachments([]);
    }

    let targetChatId = activeChatId;
    if (!targetChatId) {
      try {
        const { chat } = await api.createChat({ modelId: selectedModelId });
        skipNextLoadChatIdRef.current = chat.id;
        setChats((prev) => [chat, ...prev]);
        setActiveChatId(chat.id);
        targetChatId = chat.id;
      } catch (err) {
        setChatError(err instanceof Error ? err.message : 'Could not create chat');
        return;
      }
    }

    await runStream(targetChatId, 'send', {
      content,
      attachmentIds,
      modelId: effectiveModelId,
    });
  };

  const handleStop = () => {
    streamAbortRef.current?.abort();
  };

  const handleRegenerate = async () => {
    if (!activeChatId || isStreaming) return;
    await runStream(activeChatId, 'regenerate', { modelId: effectiveModelId });
  };

  const handleEditMessage = async (messageId: string, newContent: string) => {
    if (!activeChatId || isStreaming) return;
    await runStream(activeChatId, 'edit', {
      messageId,
      content: newContent,
      modelId: effectiveModelId,
    });
  };

  const handleSelectModel = async (modelId: string) => {
    setSelectedModelId(modelId);
    if (activeChatId) {
      try {
        const { chat } = await api.updateChat(activeChatId, { modelId });
        setChats((prev) => prev.map((c) => (c.id === chat.id ? chat : c)));
      } catch {
        // ignore
      }
    }
  };

  const handleRenameChat = async (chatId: string, title: string) => {
    try {
      const { chat } = await api.updateChat(chatId, { title });
      setChats((prev) => prev.map((c) => (c.id === chat.id ? chat : c)));
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to rename chat', 'error');
    }
  };

  const handleTogglePin = async (chatId: string, isPinned: boolean) => {
    try {
      const { chat } = await api.updateChat(chatId, { isPinned });
      setChats((prev) =>
        prev
          .map((c) => (c.id === chat.id ? chat : c))
          .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.updatedAt.localeCompare(a.updatedAt))
      );
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to update pin', 'error');
    }
  };

  const handleDeleteChat = async (chatId: string) => {
    try {
      await api.deleteChat(chatId);
      setChats((prev) => prev.filter((c) => c.id !== chatId));
      if (activeChatId === chatId) {
        setActiveChatId(null);
        setMessages([]);
      }
      addToast('Conversation deleted', 'info');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to delete chat', 'error');
    }
  };

  const handleFeedback = async (messageId: string, feedback: 'up' | 'down' | null) => {
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, feedback } : m)));
    try {
      await api.sendFeedback(messageId, feedback);
    } catch {
      // ignore
    }
  };

  const shortcutHandlers = useMemo(
    () => ({
      onNewChat: handleNewChat,
      onFocusSearch: () => {
        setDesktopCollapsed(false);
        setMobileMenuOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 50);
      },
      onToggleSidebar: () => setDesktopCollapsed((c) => !c),
      onShowShortcuts: () => setShowShortcutsModal(true),
      onEscape: () => {
        if (isStreaming) handleStop();
        setShowModelsModal(false);
        setShowChatSettings(false);
        setShowShareModal(false);
        setShowAccountModal(false);
        setShowShortcutsModal(false);
        setShowUpgradeModal(false);
        setShowPhoneModal(false);
        setShowPromptLibrary(false);
        setShowKnowledgeModal(false);
        setShowAutomationsModal(false);
        setShowCompareModal(false);
        setCanvasArtifact(null);
        setReportMessageId(null);
      },
    }),
    [handleNewChat, isStreaming]
  );

  useKeyboardShortcuts(shortcutHandlers);

  if (shareId) {
    return (
      <SharedChatPage
        shareId={shareId}
        onExitShare={() => {
          window.history.replaceState({}, '', '/');
          setShareId(null);
        }}
      />
    );
  }

  if (authLoading) {
    return (
      <div className="splash-loader" role="status" aria-label="Loading NovaChat AI">
        <div className="spinner-lg" />
        <p>Loading NovaChat AI...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthModal />;
  }

  return (
    <div className="app-shell">
      <Sidebar
        isOpenMobile={mobileMenuOpen}
        isCollapsedDesktop={desktopCollapsed}
        chats={chats}
        loading={chatsLoading}
        activeChatId={activeChatId}
        searchQuery={searchQuery}
        searchInputRef={searchInputRef}
        user={user}
        onSearchChange={setSearchQuery}
        onNewChat={handleNewChat}
        onSelectChat={(id) => {
          streamAbortRef.current?.abort();
          setIsStreaming(false);
          setActiveChatId(id);
          stopTts();
        }}
        onRenameChat={handleRenameChat}
        onTogglePin={handleTogglePin}
        onDeleteChat={handleDeleteChat}
        onOpenAccount={() => setShowAccountModal(true)}
        onOpenUpgradeGuest={() => setShowUpgradeModal(true)}
        onLogout={logout}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="main-pane">
        <Header
          activeChat={activeChat}
          activeModel={activeModel}
          isStreaming={isStreaming}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onToggleDesktopSidebar={() => setDesktopCollapsed((c) => !c)}
          onOpenModels={() => setShowModelsModal(true)}
          onOpenPhone={() => setShowPhoneModal(true)}
          onOpenKnowledge={() => setShowKnowledgeModal(true)}
          onOpenAutomations={() => setShowAutomationsModal(true)}
          onOpenCompare={() => setShowCompareModal(true)}
          onOpenChatSettings={() => setShowChatSettings(true)}
          onOpenShareExport={() => setShowShareModal(true)}
          onOpenShortcuts={() => setShowShortcutsModal(true)}
        />

        <main className="main-content">
          <div className="bg-grid-mesh" aria-hidden="true" />
          <div className="ambient-aurora" aria-hidden="true">
            <span className="aurora-blob blob-1" />
            <span className="aurora-blob blob-2" />
          </div>
          <ChatView
            messages={messages}
            loading={messagesLoading}
            isStreaming={isStreaming}
            isOnline={isOnline}
            error={chatError}
            activeModel={activeModel}
            activePersona={activePersona}
            speakingId={speakingId}
            ttsSupported={ttsSupported}
            onSelectStarterPrompt={(prompt) => void handleSend(prompt)}
            onRegenerate={() => void handleRegenerate()}
            onEditMessage={(id, txt) => void handleEditMessage(id, txt)}
            onOpenCanvas={(art) => setCanvasArtifact(art)}
            onFeedback={handleFeedback}
            onReport={(id) => setReportMessageId(id)}
            onToggleSpeak={(id, text) => speak(id, text)}
            onRetryLoad={activeChatId ? () => void loadChatMessages(activeChatId) : undefined}
            onDismissError={() => setChatError(null)}
          />

          <Composer
            value={draftText}
            onChange={setDraftText}
            attachments={draftAttachments}
            uploading={uploading}
            isStreaming={isStreaming}
            isOnline={isOnline}
            activeModel={activeModel}
            webSearch={webSearch}
            generateImage={generateImage}
            handsFreeMode={handsFreeMode}
            onToggleWebSearch={() => setWebSearch((w) => !w)}
            onToggleGenerateImage={() => setGenerateImage((g) => !g)}
            onToggleHandsFree={() =>
              setHandsFreeMode((h) => {
                const next = !h;
                addToast(
                  next
                    ? 'Hands-Free Voice Mode ON: mic auto-sends & replies read aloud.'
                    : 'Hands-Free Voice Mode OFF.',
                  'info'
                );
                return next;
              })
            }
            onOpenPrompts={() => setShowPromptLibrary(true)}
            onUploadFiles={handleUploadFiles}
            onRemoveAttachment={(id) =>
              setDraftAttachments((prev) => prev.filter((a) => a.id !== id))
            }
            onSend={(override) => void handleSend(override)}
            onStop={handleStop}
            onOpenModels={() => setShowModelsModal(true)}
          />
        </main>
      </div>

      {showModelsModal && (
        <ModelSelectorModal
          models={models}
          selectedModelId={effectiveModelId}
          onSelect={(id) => void handleSelectModel(id)}
          onClose={() => setShowModelsModal(false)}
        />
      )}

      {showChatSettings && activeChat && (
        <ChatSettingsDrawer
          chat={activeChat}
          models={models}
          personas={personas}
          onSave={async (updates) => {
            const { chat } = await api.updateChat(activeChat.id, updates);
            setChats((prev) => prev.map((c) => (c.id === chat.id ? chat : c)));
            setSelectedModelId(chat.modelId);
            addToast('Chat settings updated', 'success');
          }}
          onClose={() => setShowChatSettings(false)}
        />
      )}

      {showShareModal && activeChat && (
        <ShareExportModal
          chat={activeChat}
          onCreateShare={async () => {
            const { shareId: newId } = await api.createShareLink(activeChat.id);
            setChats((prev) =>
              prev.map((c) => (c.id === activeChat.id ? { ...c, shareId: newId } : c))
            );
            addToast('Share link created', 'success');
            return newId;
          }}
          onRevokeShare={async () => {
            await api.revokeShareLink(activeChat.id);
            setChats((prev) =>
              prev.map((c) => (c.id === activeChat.id ? { ...c, shareId: null } : c))
            );
            addToast('Share link revoked', 'info');
          }}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {reportMessageId && (
        <ReportModal
          onSubmit={async (reason, details) => {
            await api.reportMessage(reportMessageId, { reason, details });
            addToast('Thank you — report submitted.', 'success');
          }}
          onClose={() => setReportMessageId(null)}
        />
      )}

      {showAccountModal && <AccountModal onClose={() => setShowAccountModal(false)} />}
      {showShortcutsModal && <ShortcutsModal onClose={() => setShowShortcutsModal(false)} />}
      {showPhoneModal && (
        <PhoneConnectModal
          onTryCommand={(cmdText) => void handleSend(cmdText)}
          onClose={() => setShowPhoneModal(false)}
        />
      )}
      {showPromptLibrary && (
        <PromptLibraryModal
          onSelectPrompt={(content) =>
            setDraftText((prev) => (prev ? `${prev}\n${content}` : content))
          }
          onClose={() => setShowPromptLibrary(false)}
        />
      )}
      {showKnowledgeModal && <KnowledgeModal onClose={() => setShowKnowledgeModal(false)} />}
      {showAutomationsModal && <AutomationsModal onClose={() => setShowAutomationsModal(false)} />}
      {showCompareModal && (
        <CompareModelsModal models={models} onClose={() => setShowCompareModal(false)} />
      )}
      {canvasArtifact && (
        <CanvasDrawer artifact={canvasArtifact} onClose={() => setCanvasArtifact(null)} />
      )}
      {showUpgradeModal && (
        <AuthModal
          initialTab="upgrade"
          closable
          onClose={() => setShowUpgradeModal(false)}
        />
      )}
    </div>
  );
}
