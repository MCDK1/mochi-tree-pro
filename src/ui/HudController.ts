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
  PhotoItem,
  PostcardFrameId,
  QualityTier
} from '../types';
import { INSPIRE_QUOTES } from '../types';
import { PALETTES } from '../scene/Palettes';
import type { MochiScene } from '../scene/MochiScene';
import type { MusicBox } from '../audio/MusicBox';
import { compressPhotoToPolaroid } from '../scene/ArtworkCards';
import {
  buildShareUrl,
  copyTextReliable,
  detectVideoCapability,
  isWeChatBrowser,
  recordOrbitVideo,
  renderPostcardDataUrl
} from '../features/ShareAndExport';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

export class HudController {
  private state: AppState;
  private scene: MochiScene;
  private audio: MusicBox;
  private photos: PhotoItem[] = [];

  private selectedPaper: PaperTheme = 'custard';
  private selectedFrame: PostcardFrameId = 'ivory';
  private inspireIdx = 0;
  private toastTimer = 0;
  private waveRaf = 0;
  private latestPostcardDataUrl = '';
  private recordedVideoUrl = '';
  private isRecording = false;

  // 核心缓存 DOM
  private stageBar = byId<HTMLDivElement>('stageBar');
  private mochiCountBadge = byId<HTMLSpanElement>('mochiCountBadge');
  private noteCountBadge = byId<HTMLSpanElement>('noteCountBadge');
  private studioPanel = byId<HTMLElement>('studioPanel');
  private studioBtn = byId<HTMLButtonElement>('studioBtn');
  private audioBtn = byId<HTMLButtonElement>('audioBtn');
  private waveCanvas = byId<HTMLCanvasElement>('waveCanvas');
  private toastEl = byId<HTMLDivElement>('toast');

  constructor(state: AppState, scene: MochiScene, audio: MusicBox) {
    this.state = state;
    this.scene = scene;
    this.audio = audio;

    // 手机窄屏默认先折叠左上角舞台栏，并在窗口缩放进入手机宽度时自动收起，保证顶部单行清爽
    const syncCompactStageBar = () => {
      if (window.innerWidth <= 680) {
        this.stageBar.classList.add('collapsed');
      }
    };
    syncCompactStageBar();
    window.addEventListener('resize', syncCompactStageBar);

    this.bindControls();
    this.syncAllUi();
    this.startWavePreview();
  }

  public showToast(msg: string, duration = 2600): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, duration);
  }

  public openNoteViewer(index?: number): void {
    if (typeof index === 'number' && index >= 0 && index < this.state.notes.length) {
      this.state.activeNoteIndex = index;
    }
    this.renderViewerModal();
    this.openModal('viewerModal');
  }

  public openPhotoManager(): void {
    this.renderPhotoGrid();
    this.openModal('photoModal');
  }

  public onExternalPaletteChange(paletteId: PaletteId): void {
    this.state.palette = paletteId;
    this.syncPaletteHighlight();
  }

  private bindControls(): void {
    // 1. 首次触摸自动解锁微信/iOS Web Audio 上下文
    const unlockOnce = () => {
      this.audio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('touchstart', unlockOnce, { passive: true });

    // 2. 左上角舞台栏
    byId<HTMLButtonElement>('stageCollapseBtn').addEventListener('click', () => {
      this.stageBar.classList.toggle('collapsed');
    });

    document.querySelectorAll<HTMLButtonElement>('[data-arrangement]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const arr = btn.dataset.arrangement as ArrangementStyle;
        this.state.arrangement = arr;
        this.state.ringGatherActive = false;
        this.scene.applyState(this.state);
        this.syncAllUi();
        this.audio.playBoing(2);
      });
    });

    byId<HTMLButtonElement>('waveBtn').addEventListener('click', () => {
      this.state.waveActive = !this.state.waveActive;
      this.syncAllUi();
      this.audio.playBoing(4);
    });

    byId<HTMLButtonElement>('gatherRingBtn').addEventListener('click', () => {
      this.state.ringGatherActive = !this.state.ringGatherActive;
      this.scene.applyState(this.state);
      this.syncAllUi();
      this.audio.playBoing(5);
    });

    // 3. 左侧色板栏
    document.querySelectorAll<HTMLButtonElement>('[data-palette]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.palette = btn.dataset.palette as PaletteId;
        this.state.autoSymphony = false;
        this.scene.applyState(this.state);
        this.syncPaletteHighlight();
        this.showToast(`已切换配色：${PALETTES[this.state.palette].name}`, 1800);
        this.audio.playBoing(3);
      });
    });

    byId<HTMLButtonElement>('autoSymphonyBtn').addEventListener('click', () => {
      this.state.autoSymphony = !this.state.autoSymphony;
      this.syncPaletteHighlight();
      this.showToast(this.state.autoSymphony ? '已开启自动流光色序' : '已暂停自动换色', 1800);
    });

    // 4. 右侧挤出分发器
    const extrudeSlider = byId<HTMLInputElement>('extrudeSlider');
    const extrudeKnob = byId<HTMLDivElement>('extrudeKnob');
    let extrudeArmed = true;

    extrudeSlider.addEventListener('input', () => {
      const val = Number(extrudeSlider.value);
      const maxTop = extrudeSlider.parentElement ? extrudeSlider.parentElement.clientHeight - 32 : 56;
      extrudeKnob.style.top = `${6 + (val / 100) * Math.max(24, maxTop - 6)}px`;
      if (val >= 78 && extrudeArmed) {
        extrudeArmed = false;
        this.handleDispense(3);
      }
    });

    const resetExtrude = () => {
      extrudeSlider.value = '0';
      extrudeKnob.style.top = '6px';
      extrudeArmed = true;
    };
    extrudeSlider.addEventListener('change', resetExtrude);
    extrudeSlider.addEventListener('pointerup', resetExtrude);

    byId<HTMLButtonElement>('dispenseOneBtn').addEventListener('click', () => this.handleDispense(1));
    byId<HTMLButtonElement>('dispenseCascadeBtn').addEventListener('click', () => this.handleDispense(8));

    // 5. 底部聚拢滑块与空间控制栏
    const gatherSlider = byId<HTMLInputElement>('gatherSlider');
    gatherSlider.addEventListener('input', () => {
      this.state.gather = Number(gatherSlider.value) / 100;
      this.scene.recomputeFormationTargets();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.mode = btn.dataset.mode as FormationMode;
        this.state.ringGatherActive = false;
        this.scene.applyState(this.state);
        this.syncAllUi();
        this.audio.playBoing(1);
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-mood]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.mood = btn.dataset.mood as MochiMood;
        this.scene.applyState(this.state);
        this.syncAllUi();
        this.audio.playBoing(6);
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-glaze]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.glaze = btn.dataset.glaze as MochiGlaze;
        this.scene.applyState(this.state);
        this.syncAllUi();
        this.audio.playBoing(4);
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-camera]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cam = btn.dataset.camera as CameraPreset;
        this.state.camera = cam;
        this.scene.setCameraPreset(cam);
        this.syncAllUi();
      });
    });

    // 6. 右上角工具栏
    byId<HTMLButtonElement>('composeBtn').addEventListener('click', () => {
      this.studioPanel.classList.add('hidden');
      this.studioBtn.classList.remove('active');
      this.openModal('composeModal');
    });

    byId<HTMLButtonElement>('readNotesBtn').addEventListener('click', () => {
      this.studioPanel.classList.add('hidden');
      this.studioBtn.classList.remove('active');
      this.openNoteViewer();
    });

    this.studioBtn.addEventListener('click', () => {
      const opening = this.studioPanel.classList.toggle('hidden') === false;
      this.studioBtn.classList.toggle('active', opening);
    });

    byId<HTMLButtonElement>('breezeBtn').addEventListener('click', () => {
      this.scene.triggerBreeze(1.15);
      this.audio.playBreezeChime();
      this.showToast('一阵冬日微风吹过树梢 ❄', 1600);
    });

    // 上传本地照片挂树
    const fileInput = byId<HTMLInputElement>('photoFileInput');
    byId<HTMLButtonElement>('uploadPhotoBtn').addEventListener('click', () => {
      if (this.photos.length > 0) {
        this.openPhotoManager();
      } else {
        fileInput.click();
      }
    });

    byId<HTMLButtonElement>('addMorePhotosBtn').addEventListener('click', () => fileInput.click());
    byId<HTMLButtonElement>('clearPhotosBtn').addEventListener('click', () => {
      this.photos = [];
      this.scene.syncArtworks(this.state.notes, this.photos);
      this.renderPhotoGrid();
      this.showToast('已恢复默认冬日画作');
    });

    fileInput.addEventListener('change', async () => {
      const files = Array.from(fileInput.files || []).slice(0, 8);
      fileInput.value = '';
      if (files.length === 0) return;

      this.showToast(`正在压缩并挂上 ${files.length} 张照片…`, 2200);
      let added = 0;
      for (const f of files) {
        if (this.photos.length >= 12) break;
        try {
          const item = await compressPhotoToPolaroid(f);
          this.photos.push(item);
          added += 1;
        } catch {
          // 跳过不可解码的损坏图片
        }
      }

      if (added > 0) {
        this.scene.syncArtworks(this.state.notes, this.photos);
        this.renderPhotoGrid();
        this.showToast(`已将 ${added} 张照片挂到树上！点击树上相框可管理`);
      } else {
        this.showToast('未能读取所选图片，请重试');
      }
    });

    // 明信片 & 短视频导出
    byId<HTMLButtonElement>('exportBtn').addEventListener('click', () => {
      this.studioPanel.classList.add('hidden');
      this.studioBtn.classList.remove('active');
      this.openExportModal();
    });

    // 声音主开关
    this.audioBtn.addEventListener('click', () => {
      const next = !this.audio.isEnabled();
      this.audio.setEnabled(next);
      if (next && !this.state.atmosphere.music) {
        this.state.atmosphere.music = true;
        this.audio.setMusicBoxPlaying(true);
      } else if (!next) {
        this.state.atmosphere.music = false;
        this.audio.setMusicBoxPlaying(false);
      }
      this.syncAllUi();
      this.showToast(next ? '八音盒与交互音效已开启 ♪' : '已静音', 1600);
    });

    // 7. 质感与氛围面板内部交互
    document.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tier = btn.dataset.quality as QualityTier;
        this.scene.applyQuality(tier);
        this.syncAllUi();
        const label = tier === 'high' ? '极致光效' : tier === 'eco' ? '省电流畅' : '自动适配';
        this.showToast(`渲染画质已切换：${label}`, 1800);
      });
    });

    const elRange = byId<HTMLInputElement>('elasticityRange');
    const tpRange = byId<HTMLInputElement>('tempoRange');
    const blRange = byId<HTMLInputElement>('bloomRange');

    elRange.addEventListener('input', () => {
      this.state.elasticity = Number(elRange.value);
      byId<HTMLElement>('elasticityVal').textContent = String(this.state.elasticity);
      this.scene.applyState(this.state);
    });

    tpRange.addEventListener('input', () => {
      this.state.tempo = Number(tpRange.value);
      byId<HTMLElement>('tempoVal').textContent = String(this.state.tempo);
      this.audio.setTempo(this.state.tempo);
      this.scene.applyState(this.state);
    });

    blRange.addEventListener('input', () => {
      this.state.bloom = Number(blRange.value);
      byId<HTMLElement>('bloomVal').textContent = String(this.state.bloom);
      this.scene.applyState(this.state);
    });

    document.querySelectorAll<HTMLButtonElement>('[data-atmo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.atmo as keyof AppState['atmosphere'];
        this.state.atmosphere[key] = !this.state.atmosphere[key];
        if (key === 'music') {
          this.audio.setMusicBoxPlaying(this.state.atmosphere.music);
        }
        this.scene.applyState(this.state);
        this.syncAllUi();
      });
    });

    // 8. 写贺卡弹窗逻辑
    document.querySelectorAll<HTMLButtonElement>('[data-paper]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedPaper = btn.dataset.paper as PaperTheme;
        document.querySelectorAll<HTMLButtonElement>('[data-paper]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        const preview = byId<HTMLDivElement>('composePreview');
        preview.className = `note-paper paper-${this.selectedPaper}`;
      });
    });

    byId<HTMLButtonElement>('inspireBtn').addEventListener('click', () => {
      const q = INSPIRE_QUOTES[this.inspireIdx % INSPIRE_QUOTES.length];
      this.inspireIdx += 1;
      byId<HTMLInputElement>('noteToInput').value = q.to;
      byId<HTMLTextAreaElement>('noteBodyInput').value = q.body;
      byId<HTMLInputElement>('noteFromInput').value = q.from;
    });

    byId<HTMLButtonElement>('hangNoteBtn').addEventListener('click', () => {
      const to = byId<HTMLInputElement>('noteToInput').value.trim() || '致特别的你';
      const body = byId<HTMLTextAreaElement>('noteBodyInput').value.trim();
      const from = byId<HTMLInputElement>('noteFromInput').value.trim() || '✦';
      if (!body) {
        this.showToast('先写一句祝福语再挂上树吧～');
        return;
      }

      const newNote: NoteCard = {
        id: `user-${Date.now()}`,
        to,
        body,
        from,
        paper: this.selectedPaper,
        isPreset: false
      };
      this.state.notes.unshift(newNote);
      this.state.activeNoteIndex = 0;
      this.scene.syncArtworks(this.state.notes, this.photos);
      this.syncAllUi();

      byId<HTMLInputElement>('noteToInput').value = '';
      byId<HTMLTextAreaElement>('noteBodyInput').value = '';
      byId<HTMLInputElement>('noteFromInput').value = '';

      this.closeModal('composeModal');
      this.audio.playDispensePop(true);
      this.showToast('贺卡已挂上圣诞树！点「查看祝福」可复制分享短链');
    });

    // 9. 翻阅贺卡与复制全状态分享短链
    byId<HTMLButtonElement>('prevNoteBtn').addEventListener('click', () => {
      const len = this.state.notes.length;
      this.state.activeNoteIndex = (this.state.activeNoteIndex - 1 + len) % len;
      this.renderViewerModal();
    });

    byId<HTMLButtonElement>('nextNoteBtn').addEventListener('click', () => {
      const len = this.state.notes.length;
      this.state.activeNoteIndex = (this.state.activeNoteIndex + 1) % len;
      this.renderViewerModal();
    });

    byId<HTMLButtonElement>('deleteNoteBtn').addEventListener('click', () => {
      const cur = this.state.notes[this.state.activeNoteIndex];
      if (!cur || cur.isPreset) return;
      this.state.notes.splice(this.state.activeNoteIndex, 1);
      this.state.activeNoteIndex = Math.max(0, this.state.activeNoteIndex - 1);
      this.scene.syncArtworks(this.state.notes, this.photos);
      this.syncAllUi();
      this.renderViewerModal();
      this.showToast('已删除该条自定义贺卡');
    });

    byId<HTMLButtonElement>('copyShareLinkBtn').addEventListener('click', async () => {
      const shareUrl = buildShareUrl(this.state);
      // 顺便同步地址栏，方便用户在微信右上角直接「转发给朋友」
      try {
        window.history.replaceState(null, '', shareUrl);
      } catch {
        // file:// 环境下忽略 history 限制
      }
      const copied = await copyTextReliable(shareUrl);
      if (copied) {
        this.showToast('已复制完整分享短链，去微信粘贴发给好友吧 ✦', 3000);
      } else {
        this.showToast('链接已更新到地址栏，点微信右上角「…」即可直接转发', 3400);
      }
    });

    // 10. 导出弹窗（明信片与 6 秒环绕视频）
    document.querySelectorAll<HTMLButtonElement>('[data-export-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.exportTab;
        document.querySelectorAll<HTMLButtonElement>('[data-export-tab]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        byId<HTMLDivElement>('postcardTab').classList.toggle('hidden', tab !== 'postcard');
        byId<HTMLDivElement>('videoTab').classList.toggle('hidden', tab !== 'video');
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-frame]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedFrame = btn.dataset.frame as PostcardFrameId;
        document.querySelectorAll<HTMLButtonElement>('[data-frame]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        this.refreshPostcardPreview();
      });
    });

    byId<HTMLButtonElement>('refreshPostcardBtn').addEventListener('click', () => {
      this.refreshPostcardPreview();
      this.showToast('已重新抓拍当前角度', 1500);
    });

    byId<HTMLButtonElement>('downloadPostcardBtn').addEventListener('click', () => {
      if (!this.latestPostcardDataUrl) return;
      if (isWeChatBrowser()) {
        this.showToast('微信内请直接长按上方明信片图片保存或发送给好友', 3000);
        return;
      }
      const a = document.createElement('a');
      a.href = this.latestPostcardDataUrl;
      a.download = `mochi-tree-postcard-${Date.now()}.jpg`;
      a.click();
      this.showToast('高清拍立得明信片已开始下载');
    });

    byId<HTMLButtonElement>('startRecordBtn').addEventListener('click', () => {
      void this.handleRecordVideo();
    });

    // 11. 通用弹窗关闭（按钮 + 背景点击）
    document.querySelectorAll<HTMLButtonElement>('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.closeModal;
        if (id) this.closeModal(id);
      });
    });

    document.querySelectorAll<HTMLDivElement>('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop && !this.isRecording) {
          backdrop.classList.add('hidden');
        }
      });
    });
  }

  private handleDispense(amount: number): void {
    const added = this.scene.dispenseMochi(amount);
    if (added > 0) {
      this.syncAllUi();
      this.audio.playDispensePop(amount > 1);
      if (amount > 1) {
        this.showToast(`瀑布连发 +${added} 只 Mochi ✦`, 1500);
      }
    } else {
      this.showToast(`已达到当前设备流畅上限（${this.scene.maxMochi} 只）`, 2000);
    }
  }

  private openExportModal(): void {
    // 默认先切回拍立得标签并实时渲染最新画面
    document.querySelectorAll<HTMLButtonElement>('[data-export-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.exportTab === 'postcard');
    });
    byId<HTMLDivElement>('postcardTab').classList.remove('hidden');
    byId<HTMLDivElement>('videoTab').classList.add('hidden');

    // 检查微信环境，突出长按提示
    const dlBtn = byId<HTMLButtonElement>('downloadPostcardBtn');
    dlBtn.textContent = isWeChatBrowser() ? '微信请长按上方图片保存' : '下载高清明信片';

    // 探测视频录制支持情况
    const cap = detectVideoCapability();
    const notice = byId<HTMLDivElement>('videoCompatNotice');
    const startBtn = byId<HTMLButtonElement>('startRecordBtn');
    if (!cap.supported) {
      notice.textContent = cap.reason || '当前浏览器不支持视频录制';
      notice.classList.remove('hidden');
      startBtn.disabled = true;
    } else {
      notice.classList.add('hidden');
      startBtn.disabled = false;
    }

    this.refreshPostcardPreview();
    this.openModal('exportModal');
  }

  private refreshPostcardPreview(): void {
    const note = this.state.notes[this.state.activeNoteIndex] || this.state.notes[0];
    const snap = this.scene.captureFrameCanvas();
    this.latestPostcardDataUrl = renderPostcardDataUrl(snap, note, this.selectedFrame);
    byId<HTMLImageElement>('postcardImg').src = this.latestPostcardDataUrl;
  }

  private async handleRecordVideo(): Promise<void> {
    if (this.isRecording) return;
    this.isRecording = true;

    const startBtn = byId<HTMLButtonElement>('startRecordBtn');
    const dlLink = byId<HTMLAnchorElement>('downloadVideoLink');
    const videoEl = byId<HTMLVideoElement>('recordedVideo');
    const placeholder = byId<HTMLDivElement>('videoPlaceholder');
    const progressWrap = byId<HTMLDivElement>('recordProgressWrap');
    const barFill = byId<HTMLDivElement>('recordBarFill');
    const statusText = byId<HTMLSpanElement>('recordStatusText');

    startBtn.disabled = true;
    dlLink.classList.add('hidden');
    videoEl.classList.add('hidden');
    placeholder.classList.add('hidden');
    progressWrap.classList.remove('hidden');
    barFill.style.width = '0%';
    statusText.textContent = '正在环绕录制 6 秒高清 3D 视频… 0%';

    // 临时让弹窗轻微半透明，方便用户看见背后的 3D 环绕拍摄过程
    const exportModal = byId<HTMLDivElement>('exportModal');
    exportModal.style.opacity = '0.92';

    try {
      const result = await recordOrbitVideo(this.scene, 6000, (ratio) => {
        const pct = Math.round(ratio * 100);
        barFill.style.width = `${pct}%`;
        statusText.textContent = `正在环绕录制 6 秒高清 3D 视频… ${pct}%`;
      });

      if (this.recordedVideoUrl) URL.revokeObjectURL(this.recordedVideoUrl);
      this.recordedVideoUrl = result.url;

      videoEl.src = result.url;
      videoEl.classList.remove('hidden');
      progressWrap.classList.add('hidden');

      dlLink.href = result.url;
      dlLink.download = `mochi-tree-orbit.${result.ext}`;
      dlLink.textContent = `保存 6 秒环绕视频（.${result.ext.toUpperCase()}）`;
      dlLink.classList.remove('hidden');

      startBtn.textContent = '重新录制';
      startBtn.disabled = false;
      this.showToast('6 秒环绕短视频录制完成！');
    } catch (err) {
      progressWrap.classList.add('hidden');
      placeholder.classList.remove('hidden');
      const notice = byId<HTMLDivElement>('videoCompatNotice');
      notice.textContent = err instanceof Error ? err.message : '录制失败，请改用拍立得明信片保存';
      notice.classList.remove('hidden');
      startBtn.disabled = false;
    } finally {
      exportModal.style.opacity = '';
      this.isRecording = false;
    }
  }

  private renderViewerModal(): void {
    const notes = this.state.notes;
    const idx = Math.max(0, Math.min(notes.length - 1, this.state.activeNoteIndex));
    this.state.activeNoteIndex = idx;
    const note = notes[idx];

    byId<HTMLSpanElement>('viewerCounter').textContent = `${idx + 1} / ${notes.length}`;
    byId<HTMLDivElement>('viewerPaper').className = `note-paper viewer-paper paper-${note.paper}`;
    byId<HTMLDivElement>('viewerTo').textContent = note.to;
    byId<HTMLParagraphElement>('viewerBody').textContent = note.body;
    byId<HTMLDivElement>('viewerFrom').textContent = `—— ${note.from}`;
    byId<HTMLButtonElement>('deleteNoteBtn').classList.toggle('hidden', Boolean(note.isPreset));
  }

  private renderPhotoGrid(): void {
    const grid = byId<HTMLDivElement>('photoGrid');
    grid.innerHTML = '';
    if (this.photos.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'photo-empty';
      empty.textContent = '还没有自定义照片，点击下方按钮从相册选择照片挂到树上吧';
      grid.appendChild(empty);
      return;
    }

    this.photos.forEach((p, idx) => {
      const card = document.createElement('div');
      card.className = 'photo-thumb-item';
      const img = document.createElement('img');
      img.src = p.dataUrl;
      img.alt = p.name;

      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'photo-remove-btn';
      rm.textContent = '✕';
      rm.title = '移除照片';
      rm.addEventListener('click', () => {
        this.photos.splice(idx, 1);
        this.scene.syncArtworks(this.state.notes, this.photos);
        this.renderPhotoGrid();
      });

      card.append(img, rm);
      grid.appendChild(card);
    });
  }

  private openModal(id: string): void {
    byId<HTMLElement>(id).classList.remove('hidden');
  }

  private closeModal(id: string): void {
    byId<HTMLElement>(id).classList.add('hidden');
  }

  private syncPaletteHighlight(): void {
    const pal = PALETTES[this.state.palette];
    document.documentElement.style.setProperty('--accent', pal.uiAccent);
    document.querySelectorAll<HTMLButtonElement>('[data-palette]').forEach((b) => {
      b.classList.toggle('active', b.dataset.palette === this.state.palette);
    });
    byId<HTMLButtonElement>('autoSymphonyBtn').classList.toggle('active', this.state.autoSymphony);
  }

  private syncAllUi(): void {
    this.mochiCountBadge.textContent = String(this.state.mochiCount);
    this.noteCountBadge.textContent = String(this.state.notes.length);

    document.querySelectorAll<HTMLButtonElement>('[data-arrangement]').forEach((b) => {
      b.classList.toggle('active', b.dataset.arrangement === this.state.arrangement);
    });
    byId<HTMLButtonElement>('waveBtn').classList.toggle('active', this.state.waveActive);
    byId<HTMLButtonElement>('gatherRingBtn').classList.toggle('active', this.state.ringGatherActive);

    document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === this.state.mode);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-mood]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mood === this.state.mood);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-glaze]').forEach((b) => {
      b.classList.toggle('active', b.dataset.glaze === this.state.glaze);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-camera]').forEach((b) => {
      b.classList.toggle('active', b.dataset.camera === this.state.camera);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((b) => {
      b.classList.toggle('active', b.dataset.quality === this.state.quality);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-atmo]').forEach((b) => {
      const k = b.dataset.atmo as keyof AppState['atmosphere'];
      b.classList.toggle('active', this.state.atmosphere[k]);
    });

    byId<HTMLInputElement>('elasticityRange').value = String(this.state.elasticity);
    byId<HTMLElement>('elasticityVal').textContent = String(this.state.elasticity);
    byId<HTMLInputElement>('tempoRange').value = String(this.state.tempo);
    byId<HTMLElement>('tempoVal').textContent = String(this.state.tempo);
    byId<HTMLInputElement>('bloomRange').value = String(this.state.bloom);
    byId<HTMLElement>('bloomVal').textContent = String(this.state.bloom);

    this.audioBtn.classList.toggle('muted', !this.audio.isEnabled());
    this.syncPaletteHighlight();
  }

  private startWavePreview(): void {
    const ctx = this.waveCanvas.getContext('2d');
    if (!ctx) return;

    const draw = (now: number) => {
      this.waveRaf = window.requestAnimationFrame(draw);
      if (this.studioPanel.classList.contains('hidden')) return;

      const w = this.waveCanvas.width;
      const h = this.waveCanvas.height;
      ctx.clearRect(0, 0, w, h);

      const accent = PALETTES[this.state.palette].uiAccent;
      const t = now * 0.001 * (1.2 + (this.state.tempo / 100) * 3.0);
      const amp = (h * 0.34) * (0.25 + (this.state.elasticity / 100) * 0.75);

      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 3) {
        const u = x / w;
        const env = Math.sin(u * Math.PI);
        const y = h * 0.5 + Math.sin(u * 16 - t) * amp * env;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    this.waveRaf = window.requestAnimationFrame(draw);
  }

  public dispose(): void {
    window.cancelAnimationFrame(this.waveRaf);
    if (this.recordedVideoUrl) URL.revokeObjectURL(this.recordedVideoUrl);
  }
}
