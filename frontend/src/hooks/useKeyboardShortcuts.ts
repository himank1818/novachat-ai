import { useEffect } from 'react';

interface ShortcutHandlers {
  onNewChat: () => void;
  onFocusSearch: () => void;
  onToggleSidebar: () => void;
  onShowShortcuts: () => void;
  onEscape: () => void;
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (e.key === 'Escape') {
        handlers.onEscape();
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handlers.onFocusSearch();
        return;
      }

      if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handlers.onToggleSidebar();
        return;
      }

      if ((mod && e.shiftKey && e.key.toLowerCase() === 'o') || (e.altKey && e.key.toLowerCase() === 'n')) {
        e.preventDefault();
        handlers.onNewChat();
        return;
      }

      if ((mod && e.key === '/') || (!isInput && e.key === '?')) {
        e.preventDefault();
        handlers.onShowShortcuts();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlers]);
}
