import React from 'react';
import { Code2, FileText, Table2, Volume2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { AIModel, Persona } from '../../types';
import { NovaOrb3D } from './NovaOrb3D';

interface EmptyStateProps {
  activeModel?: AIModel;
  activePersona?: Persona;
  onSelectPrompt: (prompt: string) => void;
}

export function EmptyState({ activeModel, activePersona, onSelectPrompt }: EmptyStateProps) {
  const { t } = useLanguage();

  const starterPrompts = [
    { icon: Code2, title: t.starter1Title, prompt: t.starter1Prompt },
    { icon: Table2, title: t.starter2Title, prompt: t.starter2Prompt },
    { icon: FileText, title: t.starter3Title, prompt: t.starter3Prompt },
    { icon: Volume2, title: t.starter4Title, prompt: t.starter4Prompt },
  ];

  const handleTiltMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const rx = ((e.clientY - rect.top) / rect.height - 0.5) * -10;
    const ry = ((e.clientX - rect.left) / rect.width - 0.5) * 12;
    el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
  };

  const handleTiltLeave = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.style.setProperty('--rx', '0deg');
    e.currentTarget.style.setProperty('--ry', '0deg');
  };

  return (
    <div className="empty-state">
      <NovaOrb3D size={136} />
      <h1 className="hero-gradient-title">{t.heroTitle}</h1>
      <p className="empty-state-subtitle">
        Running with <strong>{activeModel?.name ?? 'NovaChat'}</strong>
        {activeModel?.mode === 'mock' && <span className="pill pill-mock">Mock Mode</span>}
        {activeModel?.mode === 'live' && <span className="pill pill-live">Live API</span>}
        {activePersona && (
          <>
            {' '}
            · Persona: <strong>{activePersona.name}</strong>
          </>
        )}
      </p>

      <div className="starter-grid">
        {starterPrompts.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.title}
              type="button"
              className="starter-card card-3d"
              onPointerMove={handleTiltMove}
              onPointerLeave={handleTiltLeave}
              onClick={() => onSelectPrompt(item.prompt)}
            >
              <div className="starter-card-icon">
                <Icon size={18} aria-hidden="true" />
              </div>
              <div className="starter-card-text">
                <span className="starter-card-title">{item.title}</span>
                <span className="starter-card-prompt">{item.prompt}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
