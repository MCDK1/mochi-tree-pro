import './styles/main.css';
import { DEFAULT_NOTES, type AppState } from './types';
import { MochiScene } from './scene/MochiScene';
import { MusicBox } from './audio/MusicBox';
import { HudController } from './ui/HudController';
import { restoreStateFromUrlHash } from './features/ShareAndExport';

function createInitialState(): AppState {
  return {
    palette: 'emerald',
    autoSymphony: false,
    mode: 'tree',
    arrangement: 'organic',
    mood: 'signature',
    glaze: 'original',
    camera: 'standard',
    quality: 'auto',
    mochiCount: 64,
    gather: 0,
    waveActive: false,
    ringGatherActive: false,
    elasticity: 82,
    tempo: 68,
    bloom: 78,
    atmosphere: {
      snow: true,
      motes: true,
      fireflies: false,
      flurry: false,
      dome: false,
      music: false
    },
    notes: DEFAULT_NOTES.map((n) => ({ ...n })),
    activeNoteIndex: 0
  };
}

function bootstrap(): void {
  const host = document.getElementById('canvasHost');
  const bootOverlay = document.getElementById('bootOverlay');
  if (!host) return;

  const { state, restored, hasCustomNotes } = restoreStateFromUrlHash(createInitialState());
  const audio = new MusicBox();
  audio.setTempo(state.tempo);

  let hud: HudController | null = null;

  const scene = new MochiScene(host, state, {
    onMochiTap(instanceId) {
      audio.playBoing(instanceId);
    },
    onNoteTap(noteIndex) {
      audio.playBoing(noteIndex + 2);
      hud?.openNoteViewer(noteIndex);
    },
    onPhotoTap() {
      hud?.openPhotoManager();
    },
    onAutoPaletteCycle(paletteId) {
      hud?.onExternalPaletteChange(paletteId);
    }
  });

  hud = new HudController(state, scene, audio);

  // 首帧渲染完成后淡出微光遮罩
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      bootOverlay?.classList.add('done');
      if (restored) {
        hud?.showToast(
          hasCustomNotes ? '已为你还原好友定制的圣诞树与专属祝福 ✦' : '已为你还原分享的专属圣诞树造型 ✦',
          3200
        );
        if (hasCustomNotes) {
          window.setTimeout(() => hud?.openNoteViewer(0), 650);
        }
      }
    });
  });

  window.addEventListener('beforeunload', () => {
    hud?.dispose();
    scene.dispose();
    audio.dispose();
  });
}

bootstrap();
