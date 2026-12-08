import * as THREE from 'three';
import LZString from 'lz-string';

export { THREE, LZString };

interface ConfettiOpts {
  particleCount?: number;
  spread?: number;
  origin?: { x?: number; y?: number };
  colors?: string[];
}

/**
 * 零外链轻量彩带粒子效果（替代 canvas-confetti CDN）
 */
export function localConfetti(opts: ConfettiOpts = {}): void {
  const count = Math.min(80, opts.particleCount ?? 36);
  const spread = ((opts.spread ?? 60) * Math.PI) / 180;
  const ox = (opts.origin?.x ?? 0.5) * window.innerWidth;
  const oy = (opts.origin?.y ?? 0.62) * window.innerHeight;
  const colors = opts.colors ?? ['#f5e7cb', '#e6cfa3', '#8cb5a6', '#f8ce46', '#d1886f'];

  const canvas = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:95;';
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }

  const pieces = Array.from({ length: count }, () => {
    const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * spread * 1.45;
    const speed = (6.5 + Math.random() * 8.5) * dpr;
    return {
      x: ox * dpr,
      y: oy * dpr,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      w: (5 + Math.random() * 5) * dpr,
      h: (3 + Math.random() * 4) * dpr,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 1
    };
  });

  let frame = 0;
  const tick = () => {
    frame += 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = 0;
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + 0.24 * dpr;
      p.rot += p.vrot;
      p.life -= 0.015;
      if (p.life <= 0) continue;
      alive += 1;
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 1.4);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
      ctx.restore();
    }
    if (alive > 0 && frame < 110) {
      requestAnimationFrame(tick);
    } else {
      canvas.remove();
    }
  };
  requestAnimationFrame(tick);
}

// 兼容原版 window 全局引用
(window as unknown as Record<string, unknown>).THREE = THREE;
(window as unknown as Record<string, unknown>).LZString = LZString;
(window as unknown as Record<string, unknown>).confetti = localConfetti;
