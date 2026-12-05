import { useEffect, useRef } from 'react';

interface NovaOrb3DProps {
  size?: number;
  active?: boolean;
}

interface Point3D {
  x: number;
  y: number;
  z: number;
}

export function NovaOrb3D({ size = 148, active = false }: NovaOrb3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const count = 78;
    const points: Point3D[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      points.push({
        x: Math.cos(theta) * radiusAtY,
        y,
        z: Math.sin(theta) * radiusAtY,
      });
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let animId = 0;
    let angleY = 0;
    let angleX = 0.25;
    let pointerX = 0;
    let pointerY = 0;

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width || 1);
      const ny = (e.clientY - (rect.top + rect.height / 2)) / (rect.height || 1);
      pointerX = Math.max(-0.5, Math.min(0.5, nx));
      pointerY = Math.max(-0.5, Math.min(0.5, ny));
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const draw = () => {
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const radius = size * 0.34;
      const speed = active ? 0.026 : 0.0085;

      if (!prefersReduced) {
        angleY += speed;
        angleX += (0.25 + pointerY * 0.5 - angleX) * 0.05;
      }

      // Luminous inner core sphere
      const coreGrad = ctx.createRadialGradient(cx - size * 0.07, cy - size * 0.07, 2, cx, cy, radius * 1.45);
      coreGrad.addColorStop(0, active ? 'rgba(56, 189, 248, 0.72)' : 'rgba(165, 180, 252, 0.55)');
      coreGrad.addColorStop(0.4, 'rgba(99, 102, 241, 0.34)');
      coreGrad.addColorStop(0.75, 'rgba(14, 165, 233, 0.12)');
      coreGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.45, 0, Math.PI * 2);
      ctx.fill();

      const cosY = Math.cos(angleY + pointerX * 0.55);
      const sinY = Math.sin(angleY + pointerX * 0.55);
      const cosX = Math.cos(angleX);
      const sinX = Math.sin(angleX);

      const projected = points.map((p) => {
        const x1 = p.x * cosY - p.z * sinY;
        const z1 = p.x * sinY + p.z * cosY;
        const y2 = p.y * cosX - z1 * sinX;
        const z2 = p.y * sinX + z1 * cosX;
        const perspective = 2.5 / (2.5 - z2);
        return {
          sx: cx + x1 * radius * perspective,
          sy: cy + y2 * radius * perspective,
          z: z2,
        };
      });

      // Draw subtle neural connections between nearby front points
      ctx.lineWidth = 0.7;
      for (let i = 0; i < projected.length; i++) {
        const a = projected[i];
        if (a.z < -0.1) continue;
        for (let j = i + 1; j < projected.length; j++) {
          const b = projected[j];
          if (b.z < -0.1) continue;
          const dx = a.sx - b.sx;
          const dy = a.sy - b.sy;
          const dist2 = dx * dx + dy * dy;
          const maxD = radius * 0.52;
          if (dist2 < maxD * maxD) {
            const lineAlpha = (1 - Math.sqrt(dist2) / maxD) * 0.25;
            ctx.strokeStyle = `rgba(125, 211, 252, ${lineAlpha.toFixed(2)})`;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.stroke();
          }
        }
      }

      projected.sort((a, b) => a.z - b.z);
      for (const pt of projected) {
        const depth = (pt.z + 1) / 2;
        const alpha = 0.2 + depth * 0.8;
        const dotR = (1.1 + depth * 1.85) * (active ? 1.15 : 1);
        ctx.fillStyle =
          depth > 0.65
            ? `rgba(125, 211, 252, ${alpha.toFixed(2)})`
            : `rgba(165, 180, 252, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReduced) {
        animId = requestAnimationFrame(draw);
      }
    };

    draw();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [size, active]);

  return (
    <div className={`nova-orb-shell ${active ? 'orb-active' : ''}`} aria-hidden="true">
      <div className="nova-orb-ring ring-1" />
      <div className="nova-orb-ring ring-2" />
      <canvas ref={canvasRef} style={{ width: size, height: size }} />
    </div>
  );
}
