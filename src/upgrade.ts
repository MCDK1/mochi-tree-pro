import { LZString } from './vendor';

export interface ShareCardItem {
  to: string;
  body: string;
  from: string;
  paper: string;
}

export interface CompactShareState {
  v: 2;
  pal: number;
  mode: string;
  pose: string;
  mood: string;
  glaze: string;
  lens: number;
  weather: number;
  globe: 0 | 1;
  count: number;
  notes?: Array<[string, string, string, string]>;
}

export function isWeChat(): boolean {
  return /MicroMessenger/i.test(navigator.userAgent);
}

export function isMobileEnv(): boolean {
  return /Android|iPhone|iPad|iPod|MicroMessenger/i.test(navigator.userAgent) || window.innerWidth <= 768;
}

export function encodeFullShareUrl(payload: Omit<CompactShareState, 'v'>): string {
  const full: CompactShareState = { v: 2, ...payload };
  const compressed = LZString.compressToEncodedURIComponent(JSON.stringify(full));
  const base = window.location.href.split('#')[0];
  return `${base}#s=${compressed}`;
}

export function decodeFullShareHash(): CompactShareState | null {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#s=')) return null;
  try {
    const raw = LZString.decompressFromEncodedURIComponent(hash.slice(3));
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<CompactShareState>;
    if (data.v !== 2) return null;
    return data as CompactShareState;
  } catch {
    return null;
  }
}

export async function copyTextCrossBrowser(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 降级 execCommand
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export interface VideoSupportInfo {
  supported: boolean;
  mimeType: string;
  ext: 'mp4' | 'webm';
  reason?: string;
}

export function detectOrbitVideoSupport(): VideoSupportInfo {
  const c = document.createElement('canvas');
  const hasCapture = typeof c.captureStream === 'function';
  const hasRecorder = typeof MediaRecorder !== 'undefined';

  if (!hasCapture || !hasRecorder) {
    return {
      supported: false,
      mimeType: '',
      ext: 'webm',
      reason: '当前浏览器（常见于部分 iOS 微信内置 WebView）暂不支持前端视频录制，建议直接切换「拍立得明信片」长按保存高清图片，或点右上角在系统浏览器中打开。'
    };
  }

  const list: Array<{ mime: string; ext: 'mp4' | 'webm' }> = [
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' }
  ];

  for (const item of list) {
    if (typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(item.mime)) {
      return { supported: true, mimeType: item.mime, ext: item.ext };
    }
  }

  return {
    supported: false,
    mimeType: '',
    ext: 'webm',
    reason: '当前设备未提供可用的前端视频编码器，建议直接保存高清「拍立得明信片」。'
  };
}

export function recordCanvasOrbitVideo(
  canvas: HTMLCanvasElement,
  durationMs: number,
  onTick: (progress: number) => void
): Promise<{ url: string; ext: 'mp4' | 'webm' }> {
  const cap = detectOrbitVideoSupport();
  if (!cap.supported) {
    return Promise.reject(new Error(cap.reason || '当前环境不支持视频录制'));
  }

  return new Promise((resolve, reject) => {
    let stream: MediaStream;
    let recorder: MediaRecorder;
    try {
      stream = canvas.captureStream(30);
      recorder = new MediaRecorder(stream, {
        mimeType: cap.mimeType,
        videoBitsPerSecond: 3_200_000
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error('启动录制失败'));
      return;
    }

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const start = performance.now();
    const timer = window.setInterval(() => {
      const p = Math.min(1, (performance.now() - start) / durationMs);
      onTick(p);
      if (p >= 1) {
        window.clearInterval(timer);
        if (recorder.state === 'recording') recorder.stop();
      }
    }, 33);

    recorder.onstop = () => {
      window.clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: cap.mimeType || 'video/webm' });
      resolve({ url: URL.createObjectURL(blob), ext: cap.ext });
    };

    recorder.onerror = () => {
      window.clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      reject(new Error('视频录制中断，请切换为拍立得明信片长按保存'));
    };

    recorder.start(250);
  });
}

let noticeTimer = 0;
export function showFriendlyNotice(message: string, durationMs = 2600): void {
  const el = document.getElementById('proToastBanner');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    el.classList.remove('show');
  }, durationMs);
}
