import * as THREE from 'three';
import type { NoteCard, PhotoItem } from '../types';

interface HangingFrame {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  baseYaw: number;
  phase: number;
  kind: 'note' | 'photo';
  refId: string;
}

const PAPER_BG: Record<NoteCard['paper'], { bg: string; accent: string; ink: string }> = {
  custard: { bg: '#fff5d9', accent: '#d89b32', ink: '#3a2b16' },
  blush: { bg: '#ffe6ef', accent: '#d4638c', ink: '#3f1e2c' },
  mint: { bg: '#e2faef', accent: '#2f9e7a', ink: '#173a2f' },
  night: { bg: '#162436', accent: '#f2ca68', ink: '#f7efd8' }
};

function createNoteEnvelopeTexture(note: NoteCard): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  const theme = PAPER_BG[note.paper] || PAPER_BG.custard;

  // 信封卡片主体
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, c.width, c.height);

  // 烫金细边
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20);

  // 信封三角折痕
  ctx.strokeStyle = theme.accent;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(14, 14);
  ctx.lineTo(128, 96);
  ctx.lineTo(242, 14);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // 火漆星标
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(128, 96, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = theme.bg;
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('✦', 128, 97);

  // 收件人短字
  ctx.fillStyle = theme.ink;
  ctx.font = '600 20px "PingFang SC", "Microsoft YaHei", sans-serif';
  const label = (note.to || '冬日贺卡').slice(0, 8);
  ctx.fillText(label, 128, 152);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createProceduralArtTexture(variant: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 300;
  const ctx = c.getContext('2d')!;

  // 拍立得白相纸边框
  ctx.fillStyle = '#faf6ee';
  ctx.fillRect(0, 0, 256, 300);

  // 内框冬日抽象画
  const x = 18;
  const y = 18;
  const w = 220;
  const h = 220;
  const palettes = [
    ['#0b2538', '#1e5c6b', '#f8d78c'],
    ['#2a1130', '#703063', '#ffb8d2'],
    ['#10261e', '#246b53', '#b8f2dc'],
    ['#29160d', '#7c3f1d', '#ffd485']
  ];
  const [c1, c2, c3] = palettes[variant % palettes.length];
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  // 月亮与雪山剪影
  ctx.fillStyle = c3;
  ctx.beginPath();
  ctx.arc(x + 150 - (variant % 2) * 70, y + 66, 26, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x + 74, y + 128);
  ctx.lineTo(x + 148, y + h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.beginPath();
  ctx.moveTo(x + 70, y + h);
  ctx.lineTo(x + 162, y + 110);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#7e705e';
  ctx.font = '14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WINTER MEMORY', 128, 274);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 将用户上传图片在客户端压缩裁切为 512x580 拍立得画框纹理，防止原图撑爆手机显存
 */
export async function compressPhotoToPolaroid(file: File): Promise<PhotoItem> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法读取该图片文件'));
      el.src = bitmapUrl;
    });

    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 590;
    const ctx = c.getContext('2d')!;

    ctx.fillStyle = '#fbf7ef';
    ctx.fillRect(0, 0, c.width, c.height);

    // 居中裁切正方形显示区
    const pad = 28;
    const targetSize = c.width - pad * 2;
    const srcSize = Math.min(img.width, img.height);
    const sx = (img.width - srcSize) * 0.5;
    const sy = (img.height - srcSize) * 0.5;
    ctx.drawImage(img, sx, sy, srcSize, srcSize, pad, pad, targetSize, targetSize);

    // 轻微内阴影边框
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, targetSize, targetSize);

    ctx.fillStyle = '#736556';
    ctx.font = '500 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    const caption = file.name.replace(/\.[^.]+$/, '').slice(0, 14) || '冬日留影';
    ctx.fillText(caption, c.width / 2, 548);

    const dataUrl = c.toDataURL('image/jpeg', 0.86);
    return {
      id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: caption,
      dataUrl
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export class ArtworkCardsSystem {
  public readonly group = new THREE.Group();
  private frames: HangingFrame[] = [];
  private noteGeo = new THREE.BoxGeometry(0.56, 0.42, 0.03);
  private photoGeo = new THREE.BoxGeometry(0.54, 0.63, 0.032);
  private sideMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f7eedb'),
    roughness: 0.45,
    metalness: 0.1
  });
  private textures: THREE.Texture[] = [];

  public sync(notes: NoteCard[], photos: PhotoItem[]): void {
    this.clearFrames();

    // 1. 挂贺卡信封（最多在树上挂 8 张显眼位置）
    const displayNotes = notes.slice(0, 8);
    displayNotes.forEach((note, idx) => {
      const tex = createNoteEnvelopeTexture(note);
      this.textures.push(tex);
      const faceMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.38,
        metalness: 0.05,
        emissive: new THREE.Color('#302618'),
        emissiveIntensity: 0.16
      });
      const mats = [this.sideMat, this.sideMat, this.sideMat, this.sideMat, faceMat, faceMat];
      const mesh = new THREE.Mesh(this.noteGeo, mats);
      mesh.userData = { cardKind: 'note', noteId: note.id, noteIndex: idx };

      const hFrac = 0.22 + (idx / Math.max(1, displayNotes.length)) * 0.62;
      const radius = (1 - hFrac) * 3.22 + 0.55;
      const angle = idx * 2.15 + 0.4;
      const basePos = new THREE.Vector3(Math.cos(angle) * radius, -3.1 + hFrac * 7.2, Math.sin(angle) * radius);
      const baseYaw = Math.atan2(basePos.x, basePos.z);
      mesh.position.copy(basePos);
      mesh.rotation.y = baseYaw;

      this.group.add(mesh);
      this.frames.push({
        mesh,
        basePos,
        baseYaw,
        phase: idx * 1.1,
        kind: 'note',
        refId: note.id
      });
    });

    // 2. 挂拍立得画作（有用户上传照片优先挂用户照片，否则挂 4 张精选冬日小画）
    const useUserPhotos = photos.length > 0;
    const count = useUserPhotos ? Math.min(photos.length, 12) : 4;

    for (let i = 0; i < count; i++) {
      let tex: THREE.Texture;
      let refId: string;

      if (useUserPhotos) {
        const photo = photos[i];
        refId = photo.id;
        const img = new Image();
        tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        img.onload = () => {
          tex.needsUpdate = true;
        };
        img.src = photo.dataUrl;
      } else {
        refId = `art-${i}`;
        tex = createProceduralArtTexture(i);
      }

      this.textures.push(tex);
      const faceMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.32,
        metalness: 0.04,
        emissive: new THREE.Color('#221f1a'),
        emissiveIntensity: 0.14
      });
      const mats = [this.sideMat, this.sideMat, this.sideMat, this.sideMat, faceMat, faceMat];
      const mesh = new THREE.Mesh(this.photoGeo, mats);
      mesh.userData = { cardKind: 'photo', photoId: refId };

      const hFrac = 0.14 + ((i + 0.5) / count) * 0.68;
      const radius = (1 - hFrac) * 3.3 + 0.62;
      const angle = i * 2.4 + 1.55;
      const basePos = new THREE.Vector3(Math.cos(angle) * radius, -3.05 + hFrac * 7.2, Math.sin(angle) * radius);
      const baseYaw = Math.atan2(basePos.x, basePos.z);
      mesh.position.copy(basePos);
      mesh.rotation.y = baseYaw;

      this.group.add(mesh);
      this.frames.push({
        mesh,
        basePos,
        baseYaw,
        phase: i * 1.45 + 0.7,
        kind: 'photo',
        refId
      });
    }
  }

  public getInteractableMeshes(): THREE.Object3D[] {
    return this.frames.map((f) => f.mesh);
  }

  public update(elapsed: number, breeze: number, gather: number): void {
    const tighten = 1 - gather * 0.58;
    for (const f of this.frames) {
      const sway = Math.sin(elapsed * 1.35 + f.phase) * (0.08 + breeze * 0.28);
      f.mesh.position.set(
        f.basePos.x * tighten,
        f.basePos.y * (1 - gather * 0.34) + Math.sin(elapsed * 1.1 + f.phase) * 0.05,
        f.basePos.z * tighten
      );
      f.mesh.rotation.set(sway * 0.45, f.baseYaw + sway * 0.7, sway * 0.35);
    }
  }

  private clearFrames(): void {
    for (const f of this.frames) {
      this.group.remove(f.mesh);
      const mats = f.mesh.material;
      if (Array.isArray(mats)) {
        mats.forEach((m) => {
          if (m !== this.sideMat) m.dispose();
        });
      }
    }
    for (const t of this.textures) {
      t.dispose();
    }
    this.frames = [];
    this.textures = [];
  }

  public dispose(): void {
    this.clearFrames();
    this.noteGeo.dispose();
    this.photoGeo.dispose();
    this.sideMat.dispose();
  }
}
