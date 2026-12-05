import { useEffect, useRef, useState } from 'react';
import { Code2, Copy, Download, Eye, Play, X } from 'lucide-react';
import type { CanvasArtifact } from '../../types';

interface CanvasDrawerProps {
  artifact: CanvasArtifact;
  onClose: () => void;
}

export function CanvasDrawer({ artifact, onClose }: CanvasDrawerProps) {
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [code, setCode] = useState(artifact.code);
  const [mermaidSvg, setMermaidSvg] = useState<string | null>(null);
  const [mermaidErr, setMermaidErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const renderIdRef = useRef(0);

  useEffect(() => {
    setCode(artifact.code);
    setTab('preview');
  }, [artifact]);

  useEffect(() => {
    if (artifact.language !== 'mermaid' || tab !== 'preview') return;
    let active = true;
    const currentId = ++renderIdRef.current;
    setMermaidErr(null);

    import('mermaid')
      .then(async (mod) => {
        const mermaid = mod.default;
        mermaid.initialize({ startOnLoad: false, theme: 'default', securityLevel: 'strict' });
        const { svg } = await mermaid.render(`novachat-mmd-${currentId}`, code);
        if (active) setMermaidSvg(svg);
      })
      .catch((err) => {
        if (active) setMermaidErr(err instanceof Error ? err.message : 'Invalid Mermaid syntax');
      });

    return () => {
      active = false;
    };
  }, [artifact.language, code, tab]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownload = () => {
    const ext = artifact.language === 'html' ? 'html' : artifact.language === 'svg' ? 'svg' : 'mmd';
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `novachat-artifact.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const iframeDoc =
    artifact.language === 'svg'
      ? `<!doctype html><html><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#fff;">${code}</body></html>`
      : code;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="canvas-title">
      <div className="modal-card modal-xl">
        <div className="modal-header">
          <div className="modal-title-row">
            <Play size={18} aria-hidden="true" />
            <div>
              <h2 id="canvas-title">{artifact.title}</h2>
              <p className="modal-subtitle">
                Live Interactive Canvas ({artifact.language.toUpperCase()})
              </p>
            </div>
          </div>

          <div className="canvas-toolbar">
            <button
              type="button"
              className={`btn btn-sm ${tab === 'preview' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTab('preview')}
            >
              <Eye size={14} /> Preview
            </button>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'code' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTab('code')}
            >
              <Code2 size={14} /> Edit Code
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleCopy()}>
              <Copy size={14} /> {copied ? 'Copied' : 'Copy'}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownload}>
              <Download size={14} /> Save
            </button>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close canvas">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="canvas-body">
          {tab === 'code' ? (
            <textarea
              className="canvas-editor"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              aria-label="Edit artifact source code"
            />
          ) : artifact.language === 'mermaid' ? (
            <div className="canvas-mermaid-wrap">
              {mermaidErr ? (
                <div className="status-banner status-banner-error">{mermaidErr}</div>
              ) : mermaidSvg ? (
                <div dangerouslySetInnerHTML={{ __html: mermaidSvg }} />
              ) : (
                <p className="field-hint">Rendering diagram...</p>
              )}
            </div>
          ) : (
            <iframe
              title="Live HTML/SVG Preview"
              className="canvas-iframe"
              sandbox="allow-scripts"
              srcDoc={iframeDoc}
            />
          )}
        </div>
      </div>
    </div>
  );
}
