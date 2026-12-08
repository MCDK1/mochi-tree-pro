import LZString from 'lz-string';
import type {
  AppState,
  ArrangementStyle,
  CameraPreset,
  FormationMode,
  MochiGlaze,
  MochiMood,
  NoteCard,
  PaletteId,
  PaperTheme,
  PostcardFrameId
} from '../types';
import { PALETTES, POSTCARD_FRAMES } from '../scene/Palettes';
import type { MochiScene } from '../scene/MochiScene';

interface CompactSharePayload {
  v: 1;
  p: PaletteId;
  m: FormationMode;
  a: ArrangementStyle;
  mo: MochiMood;
  g: MochiGlaze;
  c: CameraPreset;
  n: number;
  e: number;
  t: number;
  b: number;
  at: number; // 位掩码：snow(1), motes(2), fireflies(4), flurry(8), dome(16), music(32)
  ai: number;
  notes?: Array<[string, string, string, PaperTheme]>;
}

const VALID_PALETTES = new Set<string>(Object.keys(PALETTES));
const VALID_MODES = new Set<string>(['tree', 'heart', 'lake', 'constellation', 'orbit']);
const VALID_ARRANGEMENTS = new Set<string>(['organic', 'grid', 'tower']);
const VALID_MOODS = new Set<string>(['signature', 'joyful', 'serene']);
const VALID_GLAZES = new Set<string>(['original', 'celadon', 'amber', 'velvet']);
const VALID_CAMERAS = new Set<string>(['standard', 'low', 'macro']);
const VALID_PAPERS = new Set<string>(['custard', 'blush', 'mint', 'night']);

export function isWeChatBrowser(): boolean {
  return /MicroMessenger/i.test(navigator.userAgent);
}

export function isMobileDevice(): boolean {
  return /Android|iPhone|iPad|iPod|MicroMessenger/i.test(navigator.userAgent) || window.innerWidth < 768;
}

function packAtmosphereMask(atmo: AppState['atmosphere']): number {
  return (
    (atmo.snow ? 1 : 0) |
    (atmo.motes ? 2 : 0) |
    (atmo.fireflies ? 4 : 0) |
    (atmo.flurry ? 8 : 0) |
    (atmo.dome ? 16 : 0) |
    (atmo.music ? 32 : 0)
  );
}

function unpackAtmosphereMask(mask: number): AppState['atmosphere'] {
  return {
    snow: Boolean(mask & 1),
    motes: Boolean(mask & 2),
    fireflies: Boolean(mask & 4),
    flurry: Boolean(mask & 8),
    dome: Boolean(mask & 16),
    music: Boolean(mask & 32)
  };
}

/**
 * 将场景全部外观参数与自定义贺卡压缩进 URL Hash 短链（#s=...）
 */
export function buildShareUrl(state: AppState): string {
  const customNotes = state.notes
    .filter((n) => !n.isPreset)
    .slice(0, 8)
    .map<[string, string, string, PaperTheme]>((n) => [
      n.to.slice(0, 24),
      n.body.slice(0, 120),
      n.from.slice(0, 20),
      n.paper
    ]);

  const payload: CompactSharePayload = {
    v: 1,
    p: state.palette,
    m: state.mode,
    a: state.arrangement,
    mo: state.mood,
    g: state.glaze,
    c: state.camera,
    n: state.mochiCount,
    e: state.elasticity,
    t: state.tempo,
    b: state.bloom,
    at: packAtmosphereMask(state.atmosphere),
    ai: state.activeNoteIndex,
    ...(customNotes.length > 0 ? { notes: customNotes } : {})
  };

  const compressed = LZString.compressToEncodedURIComponent(JSON.stringify(payload));
  const base = `${window.location.origin === 'null' ? window.location.href.split('#')[0] : window.location.origin + window.location.pathname}`;
  return `${base}#s=${compressed}`;
}

/**
 * 启动时从 URL Hash 还原发件人定制的配色、形态、材质、氛围与全部贺卡
 */
export function restoreStateFromUrlHash(baseState: AppState): {
  state: AppState;
  restored: boolean;
  hasCustomNotes: boolean;
} {
  const hash = window.location.hash || '';
  const match = hash.match(/#s=([^&]+)/);
  if (!match) {
    return { state: baseState, restored: false, hasCustomNotes: false };
  }

  try {
    const raw = LZString.decompressFromEncodedURIComponent(match[1]);
    if (!raw) return { state: baseState, restored: false, hasCustomNotes: false };
    const data = JSON.parse(raw) as Partial<CompactSharePayload>;
    if (data.v !== 1) return { state: baseState, restored: false, hasCustomNotes: false };

    const next: AppState = {
      ...baseState,
      atmosphere: { ...baseState.atmosphere },
      notes: [...baseState.notes]
    };

    if (data.p && VALID_PALETTES.has(data.p)) next.palette = data.p;
    if (data.m && VALID_MODES.has(data.m)) next.mode = data.m;
    if (data.a && VALID_ARRANGEMENTS.has(data.a)) next.arrangement = data.a;
    if (data.mo && VALID_MOODS.has(data.mo)) next.mood = data.mo;
    if (data.g && VALID_GLAZES.has(data.g)) next.glaze = data.g;
    if (data.c && VALID_CAMERAS.has(data.c)) next.camera = data.c;
    if (typeof data.n === 'number' && Number.isFinite(data.n)) {
      next.mochiCount = Math.min(140, Math.max(20, Math.round(data.n)));
    }
    if (typeof data.e === 'number') next.elasticity = Math.min(100, Math.max(15, Math.round(data.e)));
    if (typeof data.t === 'number') next.tempo = Math.min(100, Math.max(10, Math.round(data.t)));
    if (typeof data.b === 'number') next.bloom = Math.min(100, Math.max(0, Math.round(data.b)));
    if (typeof data.at === 'number') {
      next.atmosphere = unpackAtmosphereMask(data.at);
      // 浏览器禁止无手势自动出声，进入页面先将音乐标记保持关闭由首次交互点亮
      next.atmosphere.music = false;
    }

    let hasCustomNotes = false;
    if (Array.isArray(data.notes) && data.notes.length > 0) {
      const restoredCustom: NoteCard[] = data.notes
        .filter((item) => Array.isArray(item) && item.length >= 4)
        .map((item, idx) => ({
          id: `shared-${idx}-${Date.now()}`,
          to: String(item[0] || '致特别的你').slice(0, 24),
          body: String(item[1] || '').slice(0, 120),
          from: String(item[2] || '✦').slice(0, 20),
          paper: VALID_PAPERS.has(item[3]) ? item[3] : 'custard',
          isPreset: false
        }));
      if (restoredCustom.length > 0) {
        hasCustomNotes = true;
        next.notes = [...restoredCustom, ...baseState.notes];
        next.activeNoteIndex = 0;
      }
    } else if (typeof data.ai === 'number') {
      next.activeNoteIndex = Math.max(0, Math.min(next.notes.length - 1, Math.round(data.ai)));
    }

    return { state: next, restored: true, hasCustomNotes };
  } catch {
    return { state: baseState, restored: false, hasCustomNotes: false };
  }
}

/**
 * 兼容微信 WebView 的可靠文本复制
 */
export async function copyTextReliable(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 降级到 execCommand
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const chars = Array.from(text);
  let line = '';
  let curY = y;
  let lineCount = 0;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '\n') {
      ctx.fillText(line, x, curY);
      line = '';
      curY += lineHeight;
      lineCount += 1;
      if (lineCount >= maxLines) return curY;
      continue;
    }
    const testLine = line + ch;
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
      ctx.fillText(line, x, curY);
      line = ch;
      curY += lineHeight;
      lineCount += 1;
      if (lineCount >= maxLines) return curY;
    } else {
      line = testLine;
    }
  }
  if (line && lineCount < maxLines) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

/**
 * 合成适合微信长按保存/发朋友圈的 900x1180 高清拍立得明信片
 */
export function renderPostcardDataUrl(
  sourceCanvas: HTMLCanvasElement,
  note: NoteCard,
  frameId: PostcardFrameId
): string {
  const width = 900;
  const height = 1180;
  const pad = 44;
  const photoW = width - pad * 2;
  const photoH = 820;

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d')!;
  const style = POSTCARD_FRAMES[frameId];

  // 1. 相纸底色与精致细框
  ctx.fillStyle = style.bg;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = style.border;
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, width - 28, height - 28);

  // 2. 等比 Cover 居中裁切 3D 画布，保持构图饱满无拉伸
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  const srcRatio = sw / Math.max(1, sh);
  const dstRatio = photoW / photoH;
  let sx = 0;
  let sy = 0;
  let cropW = sw;
  let cropH = sh;
  if (srcRatio > dstRatio) {
    cropW = sh * dstRatio;
    sx = (sw - cropW) * 0.5;
  } else {
    cropH = sw / dstRatio;
    sy = (sh - cropH) * 0.5;
  }

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, photoW, photoH, 16);
  ctx.clip();
  ctx.drawImage(sourceCanvas, sx, sy, cropW, cropH, pad, pad, photoW, photoH);
  ctx.restore();

  // 照片内细边
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pad, pad, photoW, photoH, 16);
  ctx.stroke();

  // 3. 拍立得下半部贺卡排版
  const textTop = pad + photoH + 54;
  ctx.fillStyle = style.accent;
  ctx.font = '600 26px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(note.to || '冬日祝福', pad + 6, textTop);

  ctx.fillStyle = style.textMain;
  ctx.font = '400 28px "PingFang SC", "Microsoft YaHei", sans-serif';
  drawWrappedText(ctx, note.body || '愿你岁末欢愉，冬日安暖。', pad + 6, textTop + 48, photoW - 12, 42, 3);

  // 底部分割线 + 署名与标识
  const footY = height - 48;
  ctx.strokeStyle = style.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad + 4, footY - 36);
  ctx.lineTo(width - pad - 4, footY - 36);
  ctx.stroke();

  ctx.fillStyle = style.textSub;
  ctx.font = '500 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`—— ${note.from || 'MochiTree'}`, pad + 6, footY);

  ctx.textAlign = 'right';
  const today = new Date().toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  ctx.fillText(`MochiTree Pro ✦ ${today}`, width - pad - 6, footY);

  return out.toDataURL('image/jpeg', 0.92);
}

export interface VideoCapability {
  supported: boolean;
  mimeType: string;
  ext: 'mp4' | 'webm';
  reason?: string;
}

export function detectVideoCapability(): VideoCapability {
  const testCanvas = document.createElement('canvas');
  const hasCapture = typeof testCanvas.captureStream === 'function';
  const hasRecorder = typeof MediaRecorder !== 'undefined';

  if (!hasCapture || !hasRecorder) {
    return {
      supported: false,
      mimeType: '',
      ext: 'webm',
      reason: '当前浏览器（常见于部分 iOS 微信内置 WebView）不支持前端视频录制，请使用「拍立得明信片」长按保存高清图片，或点右上角在系统浏览器中打开。'
    };
  }

  const candidates: Array<{ mime: string; ext: 'mp4' | 'webm' }> = [
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' }
  ];

  for (const c of candidates) {
    if (typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(c.mime)) {
      return { supported: true, mimeType: c.mime, ext: c.ext };
    }
  }

  return {
    supported: false,
    mimeType: '',
    ext: 'webm',
    reason: '当前设备未提供可用的视频编码器，建议直接保存高清「拍立得明信片」。'
  };
}

/**
 * 录制 6 秒 360° 环绕圣诞树短视频
 */
export function recordOrbitVideo(
  scene: MochiScene,
  durationMs: number,
  onProgress: (ratio: number) => void
): Promise<{ url: string; ext: 'mp4' | 'webm'; mimeType: string }> {
  const cap = detectVideoCapability();
  if (!cap.supported) {
    return Promise.reject(new Error(cap.reason || '当前环境不支持视频录制'));
  }

  return new Promise((resolve, reject) => {
    const canvas = scene.getCanvas();
    let stream: MediaStream;
    let recorder: MediaRecorder;

    try {
      stream = canvas.captureStream(30);
      recorder = new MediaRecorder(stream, {
        mimeType: cap.mimeType,
        videoBitsPerSecond: 3_200_000
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error('初始化视频录制失败'));
      return;
    }

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const startTime = performance.now();
    scene.setRecordingOrbit(true, 0);

    const timer = window.setInterval(() => {
      const ratio = Math.min(1, (performance.now() - startTime) / durationMs);
      scene.setRecordingOrbit(true, ratio);
      onProgress(ratio);
      if (ratio >= 1) {
        window.clearInterval(timer);
        if (recorder.state === 'recording') {
          recorder.stop();
        }
      }
    }, 33);

    recorder.onstop = () => {
      window.clearInterval(timer);
      scene.setRecordingOrbit(false, 0);
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: cap.mimeType || 'video/webm' });
      const url = URL.createObjectURL(blob);
      resolve({ url, ext: cap.ext, mimeType: cap.mimeType });
    };

    recorder.onerror = () => {
      window.clearInterval(timer);
      scene.setRecordingOrbit(false, 0);
      stream.getTracks().forEach((t) => t.stop());
      reject(new Error('视频录制中断，请切换为拍立得明信片保存'));
    };

    recorder.start(250);
  });
}
