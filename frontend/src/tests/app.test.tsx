import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthModal } from '../components/auth/AuthModal';
import { EmptyState } from '../components/common/EmptyState';
import { MessageBubble } from '../components/chat/MessageBubble';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider, useLanguage } from '../context/LanguageContext';
import type { AIModel, Message } from '../types';

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>{ui}</AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

describe('NovaChat Frontend Components', () => {
  it('renders AuthModal with Sign In, Sign Up, Demo fill, and Guest Mode', () => {
    renderWithProviders(<AuthModal />);
    expect(screen.getByText('Sign in to NovaChat AI')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continue as guest/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /fill demo account/i }));
    expect(screen.getByPlaceholderText('you@example.com')).toHaveValue('demo@novachat.local');
  });

  it('renders EmptyState with Mock Mode badge and starter prompts', () => {
    const onSelect = vi.fn();
    const mockModel: AIModel = {
      id: 'nova-fast',
      name: 'Nova Fast',
      provider: 'mock',
      tagline: 'Fast',
      description: 'Test',
      capabilities: ['text', 'fast'],
      contextWindow: 128000,
      maxOutputTokens: 8192,
      speedTier: 'Fast',
      limitsNote: 'Simulated',
      supportsVision: true,
      supportsDocuments: true,
      supportsAudio: true,
      mode: 'mock',
    };

    render(<EmptyState activeModel={mockModel} onSelectPrompt={onSelect} />);
    expect(screen.getByText('Mock Mode')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Clean TypeScript likhein'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('renders MessageBubble with Markdown table, code block copy button, and feedback actions', () => {
    const onFeedback = vi.fn();
    const onReport = vi.fn();
    const onRegenerate = vi.fn();

    const message: Message = {
      id: 'm1',
      chatId: 'c1',
      role: 'assistant',
      content: '### Heading\n\n| Col1 | Col2 |\n| --- | --- |\n| A | B |\n\n```ts\nconst x = 1;\n```',
      modelId: 'nova-fast',
      attachments: [],
      status: 'complete',
      feedback: null,
      createdAt: new Date().toISOString(),
    };

    render(
      <MessageBubble
        message={message}
        isLastAssistant
        isStreamingAny={false}
        isSpeaking={false}
        ttsSupported={false}
        onRegenerate={onRegenerate}
        onFeedback={onFeedback}
        onReport={onReport}
        onToggleSpeak={() => {}}
      />
    );

    expect(screen.getByText('Heading')).toBeInTheDocument();
    expect(screen.getByText('Col1')).toBeInTheDocument();
    expect(screen.getByLabelText('Copy code block')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Thumbs up'));
    expect(onFeedback).toHaveBeenCalledWith('m1', 'up');

    fireEvent.click(screen.getByLabelText('Regenerate response'));
    expect(onRegenerate).toHaveBeenCalledTimes(1);
  });

  it('shows Open in Canvas for HTML/Mermaid blocks and Edit on user messages', () => {
    const onCanvas = vi.fn();
    const onEdit = vi.fn();

    const aiHtmlMsg: Message = {
      id: 'm2',
      chatId: 'c1',
      role: 'assistant',
      content: '```html\n<h1>Hello Canvas</h1>\n```',
      modelId: 'nova-fast',
      attachments: [],
      status: 'complete',
      feedback: null,
      createdAt: new Date().toISOString(),
    };

    render(
      <MessageBubble
        message={aiHtmlMsg}
        isLastAssistant={false}
        isStreamingAny={false}
        isSpeaking={false}
        ttsSupported={false}
        onRegenerate={() => {}}
        onOpenCanvas={onCanvas}
        onFeedback={() => {}}
        onReport={() => {}}
        onToggleSpeak={() => {}}
      />
    );

    fireEvent.click(screen.getByText('Open in Canvas'));
    expect(onCanvas).toHaveBeenCalledTimes(1);

    const userMsg: Message = {
      id: 'm3',
      chatId: 'c1',
      role: 'user',
      content: 'Original question',
      modelId: null,
      attachments: [],
      status: 'complete',
      feedback: null,
      createdAt: new Date().toISOString(),
    };

    render(
      <MessageBubble
        message={userMsg}
        isLastAssistant={false}
        isStreamingAny={false}
        isSpeaking={false}
        ttsSupported={false}
        onRegenerate={() => {}}
        onEditMessage={onEdit}
        onFeedback={() => {}}
        onReport={() => {}}
        onToggleSpeak={() => {}}
      />
    );

    fireEvent.click(screen.getByLabelText('Edit message'));
    fireEvent.change(screen.getByLabelText('Edit message'), {
      target: { value: 'Updated question' },
    });
    fireEvent.click(screen.getByText('Save & Resend'));
    expect(onEdit).toHaveBeenCalledWith('m3', 'Updated question');
  });

  it('cycles UI and voice language across en-IN, hi-IN, and en-US', () => {
    function LangProbe() {
      const { language, cycleLanguage, t } = useLanguage();
      return (
        <div>
          <span data-testid="lang-code">{language}</span>
          <span data-testid="hero-title">{t.heroTitle}</span>
          <button type="button" onClick={cycleLanguage}>
            Switch
          </button>
        </div>
      );
    }

    render(
      <LanguageProvider>
        <LangProbe />
      </LanguageProvider>
    );

    expect(screen.getByTestId('lang-code')).toHaveTextContent('en-IN');
    fireEvent.click(screen.getByText('Switch'));
    expect(screen.getByTestId('lang-code')).toHaveTextContent('hi-IN');
    expect(screen.getByTestId('hero-title')).toHaveTextContent('आज मैं आपकी क्या मदद कर सकता हूँ?');
    fireEvent.click(screen.getByText('Switch'));
    expect(screen.getByTestId('lang-code')).toHaveTextContent('en-US');
  });
});
