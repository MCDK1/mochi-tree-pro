import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  KernelSize,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode
} from 'postprocessing';
import type {
  AppState,
  CameraPreset,
  NoteCard,
  PhotoItem,
  QualityTier
} from '../types';
import { PALETTE_ORDER, PALETTES } from './Palettes';
import { createMochiRig, type MochiRig } from './MochiFactory';
import { computeSlotTarget, type MochiUnitState, type SlotTarget } from './Formations';
import { AtmosphereSystem } from './Atmosphere';
import { ArtworkCardsSystem } from './ArtworkCards';

export interface SceneCallbacks {
  onMochiTap: (instanceId: number) => void;
  onNoteTap: (noteIndex: number) => void;
  onPhotoTap: (photoId: string) => void;
  onAutoPaletteCycle: (paletteId: AppState['palette']) => void;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  standard: { pos: [0, 0.9, 11.8], target: [0, 0.35, 0] },
  low: { pos: [0, -2.5, 10.6], target: [0, 1.35, 0] },
  macro: { pos: [0.4, 0.35, 6.2], target: [0, 0.25, 0] }
};

export class MochiScene {
  public readonly maxMochi: number;
  private readonly isMobile: boolean;

  private host: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;

  // 灯光
  private ambientLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.PointLight;
  private fillLight: THREE.PointLight;

  // 后处理
  private composer: EffectComposer | null = null;
  private bloomEffect: BloomEffect | null = null;
  private useComposer = true;

  // 场景子系统
  private mochiRig: MochiRig;
  private units: MochiUnitState[] = [];
  private atmosphere: AtmosphereSystem;
  private artworks: ArtworkCardsSystem;

  // 动画状态
  private state: AppState;
  private callbacks: SceneCallbacks;
  private rafId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private breezeEnergy = 0;
  private autoPaletteTimer = 0;
  private activeQuality: 'high' | 'eco' = 'high';
  private fpsAccum = 0;
  private fpsFrames = 0;
  private autoEvaluated = false;

  // 相机过渡 & 录屏 360° 环绕
  private camLerpActive = false;
  private camGoalPos = new THREE.Vector3();
  private camGoalTarget = new THREE.Vector3();
  private recordingOrbitActive = false;
  private recordingOrbitStartAngle = 0;
  private recordingOrbitRadius = 11.6;
  private recordingOrbitY = 0.85;
  private recordingOrbitProgress = 0;

  // 交互射线与临时变量
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownXY = { x: 0, y: 0, t: 0 };
  private dummy = new THREE.Object3D();
  private slotTmp: SlotTarget = {
    position: new THREE.Vector3(),
    yaw: 0,
    scale: 0.6,
    layerNorm: 0.5
  };

  constructor(host: HTMLElement, initialState: AppState, callbacks: SceneCallbacks) {
    this.host = host;
    this.state = initialState;
    this.callbacks = callbacks;
    this.isMobile = /Android|iPhone|iPad|iPod|MicroMessenger/i.test(navigator.userAgent) || window.innerWidth < 768;
    this.maxMochi = this.isMobile ? 120 : 160;

    // 1. Renderer（针对移动端控制显存与功耗）
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setSize(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight);
    host.appendChild(this.renderer.domElement);

    // 2. Scene & PMREM 环境反射贴图（零外部 HDR 文件）
    this.scene = new THREE.Scene();
    const pal = PALETTES[initialState.palette];
    this.scene.fog = new THREE.FogExp2(pal.fogColor, 0.024);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;

    // 3. Camera & OrbitControls（根据纵横比自适应竖屏机位，确保手机端星冠与底盘完整居中）
    const aspect = (host.clientWidth || window.innerWidth) / Math.max(1, host.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(aspect < 0.75 ? 46 : 42, aspect, 0.1, 100);
    const startCam = CAMERA_PRESETS[initialState.camera];
    const distScale = this.computeResponsiveDistanceScale(aspect);
    this.camera.position.set(
      startCam.pos[0],
      startCam.pos[1],
      startCam.pos[2] * distScale
    );

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 4.6;
    this.controls.maxDistance = 23.0;
    this.controls.maxPolarAngle = Math.PI * 0.84;
    this.controls.minPolarAngle = Math.PI * 0.14;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.55;
    this.controls.target.set(...startCam.target);
    this.controls.addEventListener('start', () => {
      this.camLerpActive = false;
    });

    // 4. 三点电影布光（克制曝光，让黄色 Mochi 饱满立体、五官清脆不被冲白）
    this.ambientLight = new THREE.HemisphereLight('#fff5e0', pal.fillLight, 0.52);
    this.keyLight = new THREE.DirectionalLight(pal.keyLight, 1.42);
    this.keyLight.position.set(5.5, 9.5, 7.2);

    this.rimLight = new THREE.PointLight(pal.rimLight, 18, 22, 1.6);
    this.rimLight.position.set(-5.2, 4.4, -5.5);

    this.fillLight = new THREE.PointLight(pal.fillLight, 12, 20, 1.6);
    this.fillLight.position.set(4.5, -2.5, 5.0);

    this.scene.add(this.ambientLight, this.keyLight, this.rimLight, this.fillLight);

    // 5. 构建子系统
    this.atmosphere = new AtmosphereSystem(initialState.palette, this.isMobile);
    this.scene.add(this.atmosphere.group);

    this.mochiRig = createMochiRig(this.maxMochi, initialState.mood, initialState.glaze);
    this.scene.add(this.mochiRig.bodyMesh, this.mochiRig.ringMesh);

    this.artworks = new ArtworkCardsSystem();
    this.scene.add(this.artworks.group);

    this.initMochiUnits();
    this.initPostProcessing();
    this.applyQuality(initialState.quality);
    this.applyState(initialState, []);
    this.bindEvents();
    this.start();
  }

  private initMochiUnits(): void {
    this.units = [];
    for (let i = 0; i < this.maxMochi; i++) {
      computeSlotTarget(
        i,
        this.state.mochiCount,
        this.state.mode,
        this.state.arrangement,
        this.state.gather,
        this.state.ringGatherActive,
        this.slotTmp
      );
      this.units.push({
        currentPos: this.slotTmp.position.clone().multiplyScalar(0.88),
        targetPos: this.slotTmp.position.clone(),
        velocity: new THREE.Vector3(),
        currentYaw: this.slotTmp.yaw,
        targetYaw: this.slotTmp.yaw,
        currentScale: i < this.state.mochiCount ? this.slotTmp.scale : 0.0001,
        targetScale: i < this.state.mochiCount ? this.slotTmp.scale : 0.0001,
        layerNorm: this.slotTmp.layerNorm,
        seed: Math.random() * Math.PI * 2
      });
    }
    this.mochiRig.bodyMesh.count = this.state.mochiCount;
    this.mochiRig.ringMesh.count = this.state.mochiCount;
  }

  private initPostProcessing(): void {
    try {
      const isWebGL2 = this.renderer.capabilities.isWebGL2;
      this.composer = new EffectComposer(this.renderer, {
        frameBufferType: isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType,
        multisampling: this.isMobile ? 0 : 2
      });
      const renderPass = new RenderPass(this.scene, this.camera);
      // 选择性泛光：阈值 > 1.0，让星冠/星尘/萤火梦幻泛光，而 Mochi 保持浓郁饱满不糊白
      this.bloomEffect = new BloomEffect({
        mipmapBlur: true,
        luminanceThreshold: 1.05,
        luminanceSmoothing: 0.25,
        intensity: (this.state.bloom / 100) * 1.05,
        radius: 0.65,
        resolutionScale: this.isMobile ? 0.45 : 0.6,
        kernelSize: KernelSize.SMALL
      });
      const toneMapping = new ToneMappingEffect({
        mode: ToneMappingMode.ACES_FILMIC
      });
      const effectPass = new EffectPass(this.camera, this.bloomEffect, toneMapping);
      this.composer.addPass(renderPass);
      this.composer.addPass(effectPass);
      this.useComposer = true;
    } catch {
      this.composer = null;
      this.bloomEffect = null;
      this.useComposer = false;
    }
  }

  public applyQuality(tier: QualityTier): void {
    this.state.quality = tier;
    if (tier === 'eco') {
      this.setEffectiveQuality('eco');
    } else if (tier === 'high') {
      this.setEffectiveQuality('high');
    } else {
      // 自动模式：根据设备类型起步，随后按实测 FPS 自适应
      this.autoEvaluated = false;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      this.setEffectiveQuality(this.isMobile && (navigator.hardwareConcurrency || 4) <= 4 ? 'eco' : 'high');
    }
  }

  private setEffectiveQuality(mode: 'high' | 'eco'): void {
    this.activeQuality = mode;
    const rawDpr = window.devicePixelRatio || 1;
    const maxDpr = mode === 'eco' ? 1.15 : this.isMobile ? 1.65 : 2.0;
    const dpr = Math.min(rawDpr, maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.atmosphere.setPixelRatio(dpr);

    this.useComposer = mode === 'high' && this.composer !== null && this.state.bloom > 2;
    this.renderer.toneMapping = this.useComposer ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    this.handleResize();
  }

  public applyState(state: AppState, photos?: PhotoItem[]): void {
    this.state = state;
    const pal = PALETTES[state.palette];
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.set(pal.fogColor);
    }
    this.keyLight.color.set(pal.keyLight);
    this.rimLight.color.set(pal.rimLight);
    this.fillLight.color.set(pal.fillLight);
    this.ambientLight.groundColor.set(pal.fillLight);

    this.atmosphere.setPalette(state.palette);
    this.atmosphere.setMode(state.mode);
    this.atmosphere.setAtmosphere(state.atmosphere);

    this.mochiRig.setMood(state.mood);
    this.mochiRig.setGlaze(state.glaze);
    this.mochiRig.uniforms.uElasticity.value = state.elasticity / 100;
    this.mochiRig.uniforms.uTempo.value = state.tempo / 100;

    if (this.bloomEffect) {
      this.bloomEffect.intensity = (state.bloom / 100) * 1.15;
    }
    this.useComposer = this.activeQuality === 'high' && this.composer !== null && state.bloom > 2;
    this.renderer.toneMapping = this.useComposer ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;

    this.recomputeFormationTargets();

    if (photos !== undefined) {
      this.artworks.sync(state.notes, photos);
    }
  }

  public syncArtworks(notes: NoteCard[], photos: PhotoItem[]): void {
    this.artworks.sync(notes, photos);
  }

  public recomputeFormationTargets(): void {
    const count = Math.min(this.maxMochi, Math.max(12, this.state.mochiCount));
    this.mochiRig.bodyMesh.count = count;
    this.mochiRig.ringMesh.count = count;

    for (let i = 0; i < count; i++) {
      computeSlotTarget(
        i,
        count,
        this.state.mode,
        this.state.arrangement,
        this.state.gather,
        this.state.ringGatherActive,
        this.slotTmp
      );
      const u = this.units[i];
      u.targetPos.copy(this.slotTmp.position);
      u.targetYaw = this.slotTmp.yaw;
      u.targetScale = this.slotTmp.scale;
      u.layerNorm = this.slotTmp.layerNorm;
    }
  }

  private computeResponsiveDistanceScale(aspect: number): number {
    // 竖屏手机（如 390x844, aspect≈0.46）需要适当拉远，完整装下树冠与左右挂件
    if (aspect < 0.6) return 1.56;
    if (aspect < 0.8) return 1.32;
    return 1.0;
  }

  public setCameraPreset(preset: CameraPreset): void {
    const spec = CAMERA_PRESETS[preset];
    const distScale = this.computeResponsiveDistanceScale(this.camera.aspect);
    this.camGoalPos.set(spec.pos[0], spec.pos[1], spec.pos[2] * distScale);
    this.camGoalTarget.set(...spec.target);
    this.camLerpActive = true;
  }

  public triggerBreeze(strength = 1.0): void {
    this.breezeEnergy = Math.min(1.8, this.breezeEnergy + strength);
    const arr = this.mochiRig.bounceAttr.array as Float32Array;
    const count = this.mochiRig.bodyMesh.count;
    for (let i = 0; i < count; i++) {
      arr[i] = Math.max(arr[i], 0.35 + Math.random() * 0.45);
    }
    this.mochiRig.bounceAttr.needsUpdate = true;
  }

  /**
   * 从右侧挤出器生成 1 个或瀑布式多个新 Mochi 挂件，带跃出抛物线与果冻回弹
   */
  public dispenseMochi(amount: number): number {
    const prev = this.state.mochiCount;
    const next = Math.min(this.maxMochi, prev + amount);
    const added = next - prev;
    if (added <= 0) return 0;

    this.state.mochiCount = next;
    this.recomputeFormationTargets();

    const bounceArr = this.mochiRig.bounceAttr.array as Float32Array;
    for (let i = prev; i < next; i++) {
      const u = this.units[i];
      // 从右侧挤出滑轨区域弹跳飞入目标槽位
      u.currentPos.set(4.8 + Math.random() * 0.8, 1.4 - (i - prev) * 0.25, 1.8 + Math.random() * 0.6);
      u.currentScale = 0.08;
      bounceArr[i] = 1.0;
    }
    this.mochiRig.bounceAttr.needsUpdate = true;
    return added;
  }

  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  /**
   * 同步渲染一帧并抓取高清画布图像（避免常驻 preserveDrawingBuffer 消耗手机带宽）
   */
  public captureFrameCanvas(): HTMLCanvasElement {
    this.renderSingleFrame();
    return this.renderer.domElement;
  }

  /**
   * 开启/关闭 6 秒环绕视频拍摄模式
   */
  public setRecordingOrbit(active: boolean, progress = 0): void {
    if (active && !this.recordingOrbitActive) {
      const dx = this.camera.position.x - this.controls.target.x;
      const dz = this.camera.position.z - this.controls.target.z;
      this.recordingOrbitStartAngle = Math.atan2(dx, dz);
      this.recordingOrbitRadius = Math.max(8.2, Math.hypot(dx, dz));
      this.recordingOrbitY = this.camera.position.y;
      this.camLerpActive = false;
    }
    this.recordingOrbitActive = active;
    this.recordingOrbitProgress = progress;
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown, { passive: true });
    dom.addEventListener('pointerup', this.handlePointerUp, { passive: true });
  }

  private handleResize = (): void => {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    const prevAspect = this.camera.aspect;
    const nextAspect = w / Math.max(1, h);
    this.camera.aspect = nextAspect;
    this.camera.fov = nextAspect < 0.75 ? 46 : 42;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    // 当横竖屏切换时自动同步机位距离，避免星冠顶出屏幕
    if (Math.abs(prevAspect - nextAspect) > 0.25 && !this.recordingOrbitActive) {
      this.setCameraPreset(this.state.camera);
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownXY = { x: e.clientX, y: e.clientY, t: performance.now() };
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const dx = e.clientX - this.pointerDownXY.x;
    const dy = e.clientY - this.pointerDownXY.y;
    const dt = performance.now() - this.pointerDownXY.t;
    // 只有短促轻点才触发交互拾取，不干扰旋转拖动
    if (Math.hypot(dx, dy) > 10 || dt > 340) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 优先检测树上贺卡与照片挂画
    const cardHits = this.raycaster.intersectObjects(this.artworks.getInteractableMeshes(), false);
    if (cardHits.length > 0) {
      const ud = cardHits[0].object.userData;
      if (ud.cardKind === 'note' && typeof ud.noteIndex === 'number') {
        this.callbacks.onNoteTap(ud.noteIndex);
        return;
      }
      if (ud.cardKind === 'photo' && typeof ud.photoId === 'string') {
        this.callbacks.onPhotoTap(ud.photoId);
        return;
      }
    }

    // 再检测 Mochi 小人 Q 弹点击回弹
    const mochiHits = this.raycaster.intersectObject(this.mochiRig.bodyMesh, false);
    if (mochiHits.length > 0 && mochiHits[0].instanceId !== undefined) {
      const hitId = mochiHits[0].instanceId;
      this.pokeMochi(hitId);
      this.callbacks.onMochiTap(hitId);
    }
  };

  private pokeMochi(centerIdx: number): void {
    const arr = this.mochiRig.bounceAttr.array as Float32Array;
    const origin = this.units[centerIdx]?.currentPos;
    if (!origin) return;

    arr[centerIdx] = 1.0;
    const count = this.mochiRig.bodyMesh.count;
    for (let i = 0; i < count; i++) {
      if (i === centerIdx) continue;
      const dist = this.units[i].currentPos.distanceTo(origin);
      if (dist < 2.2) {
        arr[i] = Math.max(arr[i], (1 - dist / 2.2) * 0.72);
      }
    }
    this.mochiRig.bounceAttr.needsUpdate = true;
  }

  private start(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      this.rafId = window.requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.step(dt);
      this.renderSingleFrame();
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private step(dt: number): void {
    this.elapsed += dt;

    // 自动画质首 3 秒性能巡检（防止低端微信机掉帧）
    if (this.state.quality === 'auto' && !this.autoEvaluated && this.elapsed > 0.6) {
      this.fpsAccum += dt;
      this.fpsFrames += 1;
      if (this.fpsAccum >= 2.6) {
        const avgFps = this.fpsFrames / this.fpsAccum;
        this.autoEvaluated = true;
        if (avgFps < 30 && this.activeQuality === 'high') {
          this.setEffectiveQuality('eco');
        }
      }
    }

    // 自动流光色序
    if (this.state.autoSymphony) {
      this.autoPaletteTimer += dt;
      if (this.autoPaletteTimer >= 6.5) {
        this.autoPaletteTimer = 0;
        const curIdx = PALETTE_ORDER.indexOf(this.state.palette);
        const nextPal = PALETTE_ORDER[(curIdx + 1) % PALETTE_ORDER.length];
        this.state.palette = nextPal;
        this.applyState(this.state);
        this.callbacks.onAutoPaletteCycle(nextPal);
      }
    }

    // 微风阻尼衰减
    this.breezeEnergy = Math.max(0, this.breezeEnergy - dt * 0.65);
    const activeWind = this.breezeEnergy + (this.state.atmosphere.flurry ? 0.55 : 0);
    this.mochiRig.uniforms.uTime.value = this.elapsed;
    this.mochiRig.uniforms.uBreeze.value = activeWind;
    this.mochiRig.uniforms.uBreezeDir.value.set(
      Math.cos(this.elapsed * 0.6),
      Math.sin(this.elapsed * 0.45)
    );

    // 衰减所有实例点击回弹能量
    const bounceArr = this.mochiRig.bounceAttr.array as Float32Array;
    let bounceDirty = false;
    const count = this.mochiRig.bodyMesh.count;
    for (let i = 0; i < count; i++) {
      if (bounceArr[i] > 0.004) {
        bounceArr[i] *= Math.exp(-dt * 2.8);
        if (bounceArr[i] < 0.005) bounceArr[i] = 0;
        bounceDirty = true;
      }
    }
    if (bounceDirty) this.mochiRig.bounceAttr.needsUpdate = true;

    // 推进每个 Mochi 的平滑弹簧位移 + 谐波律动 + 轨道旋转
    const smoothPos = 1 - Math.exp(-dt * 5.2);
    const smoothScale = 1 - Math.exp(-dt * 6.5);
    const tempoSpeed = 1.1 + (this.state.tempo / 100) * 2.2;
    const waveOn = this.state.waveActive;
    const orbitSpin = this.state.mode === 'orbit' ? this.elapsed * 0.42 : 0;

    for (let i = 0; i < count; i++) {
      const u = this.units[i];
      u.currentPos.lerp(u.targetPos, smoothPos);
      u.currentScale = THREE.MathUtils.lerp(u.currentScale, u.targetScale, smoothScale);

      // 最短角插值朝向
      let diffYaw = u.targetYaw - u.currentYaw;
      while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
      while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
      u.currentYaw += diffYaw * smoothPos;

      let px = u.currentPos.x;
      let py = u.currentPos.y;
      let pz = u.currentPos.z;

      if (orbitSpin > 0) {
        const c = Math.cos(orbitSpin);
        const s = Math.sin(orbitSpin);
        const rx = px * c - pz * s;
        const rz = px * s + pz * c;
        px = rx;
        pz = rz;
      }

      if (waveOn) {
        const wavePhase = u.layerNorm * 6.5 - this.elapsed * tempoSpeed * 1.6;
        const waveAmp = 0.24 * (0.4 + (this.state.elasticity / 100) * 0.8);
        py += Math.sin(wavePhase) * waveAmp;
        const radialPulse = 1 + Math.cos(wavePhase) * 0.09;
        px *= radialPulse;
        pz *= radialPulse;
      }

      const gentleBob = Math.sin(this.elapsed * (0.9 + tempoSpeed * 0.3) + u.seed) * 0.04;
      this.dummy.position.set(px, py + gentleBob, pz);
      this.dummy.rotation.set(
        Math.sin(this.elapsed * 1.1 + u.seed) * 0.04,
        u.currentYaw + orbitSpin,
        Math.cos(this.elapsed * 0.9 + u.seed) * (0.04 + activeWind * 0.06)
      );
      this.dummy.scale.setScalar(u.currentScale);
      this.dummy.updateMatrix();
      this.mochiRig.bodyMesh.setMatrixAt(i, this.dummy.matrix);
      this.mochiRig.ringMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.mochiRig.bodyMesh.instanceMatrix.needsUpdate = true;
    this.mochiRig.ringMesh.instanceMatrix.needsUpdate = true;

    // 氛围与挂画更新
    this.atmosphere.update(
      dt,
      this.elapsed,
      this.breezeEnergy,
      this.state.atmosphere.flurry,
      this.state.gather,
      this.state.bloom / 100
    );
    this.artworks.update(this.elapsed, activeWind, this.state.gather);

    // 相机更新（录制 360° 环绕 > 预设过渡 > 用户 OrbitControls）
    if (this.recordingOrbitActive) {
      const ang = this.recordingOrbitStartAngle + this.recordingOrbitProgress * Math.PI * 2;
      this.camera.position.set(
        this.controls.target.x + Math.sin(ang) * this.recordingOrbitRadius,
        this.recordingOrbitY + Math.sin(this.recordingOrbitProgress * Math.PI * 2) * 0.5,
        this.controls.target.z + Math.cos(ang) * this.recordingOrbitRadius
      );
      this.camera.lookAt(this.controls.target);
    } else {
      if (this.camLerpActive) {
        const t = 1 - Math.exp(-dt * 4.5);
        this.camera.position.lerp(this.camGoalPos, t);
        this.controls.target.lerp(this.camGoalTarget, t);
        if (this.camera.position.distanceTo(this.camGoalPos) < 0.04) {
          this.camLerpActive = false;
        }
      }
      this.controls.autoRotateSpeed = 0.28 + (this.state.tempo / 100) * 0.55;
      this.controls.update();
    }
  }

  private renderSingleFrame(): void {
    if (this.useComposer && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    window.cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    this.controls.dispose();
    this.mochiRig.dispose();
    this.atmosphere.dispose();
    this.artworks.dispose();
    this.composer?.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    dom.remove();
  }
}
