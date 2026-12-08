import * as THREE from 'three';
import type { AtmosphereFlags, FormationMode, PaletteId } from '../types';
import { PALETTES } from './Palettes';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,248,225,0.72)');
  g.addColorStop(0.55, 'rgba(255,230,175,0.18)');
  g.addColorStop(1.0, 'rgba(255,220,160,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class AtmosphereSystem {
  public readonly group = new THREE.Group();

  // 背景穹顶
  private skyMat: THREE.ShaderMaterial;
  private skyTopCur = new THREE.Color();
  private skyMidCur = new THREE.Color();
  private skyBotCur = new THREE.Color();
  private skyTopTgt = new THREE.Color();
  private skyMidTgt = new THREE.Color();
  private skyBotTgt = new THREE.Color();

  // 树干、底座、星顶、螺旋光带
  private trunkMesh: THREE.Mesh;
  private baseGroup: THREE.Group;
  private baseRings: THREE.Mesh[] = [];
  private starGroup: THREE.Group;
  private starCoreMat: THREE.MeshStandardMaterial;
  private starRingA: THREE.Mesh;
  private starRingB: THREE.Mesh;
  private starHaloSprite: THREE.Sprite;
  private ribbonGroup: THREE.Group;
  private ribbonMat: THREE.MeshBasicMaterial;
  private ribbonDustPoints: THREE.Points;
  private ribbonDustMat: THREE.ShaderMaterial;

  // 装饰球与水晶棱晶（InstancedMesh）
  private baubleMesh: THREE.InstancedMesh;
  private prismMesh: THREE.InstancedMesh;
  private baubleCount = 72;
  private prismCount = 34;
  private baubleBasePos: THREE.Vector3[] = [];
  private prismBasePos: THREE.Vector3[] = [];
  private dummy = new THREE.Object3D();

  // GPU 粒子氛围 + 水晶罩
  private snowPoints: THREE.Points;
  private snowMat: THREE.ShaderMaterial;
  private motesPoints: THREE.Points;
  private motesMat: THREE.ShaderMaterial;
  private firefliesPoints: THREE.Points;
  private firefliesMat: THREE.ShaderMaterial;
  private domeMesh: THREE.Mesh;
  private domeMat: THREE.ShaderMaterial;

  private glowTex: THREE.CanvasTexture;
  private currentMode: FormationMode = 'tree';
  private baseYTarget = -3.85;
  private trunkScaleTarget = 1;
  private ribbonOpacityTarget = 0.55;

  constructor(initialPalette: PaletteId, isMobile: boolean) {
    const pal = PALETTES[initialPalette];
    this.glowTex = createGlowSpriteTexture();

    this.skyTopCur.set(pal.skyTop);
    this.skyMidCur.set(pal.skyMid);
    this.skyBotCur.set(pal.skyBottom);
    this.skyTopTgt.copy(this.skyTopCur);
    this.skyMidTgt.copy(this.skyMidCur);
    this.skyBotTgt.copy(this.skyBotCur);

    // 1. 渐变星空穹顶
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: this.skyTopCur },
        uMid: { value: this.skyMidCur },
        uBottom: { value: this.skyBotCur }
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uBottom;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(vWorldPos.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uBottom, uMid, smoothstep(0.08, 0.48, h));
          col = mix(col, uTop, smoothstep(0.48, 0.88, h));
          // 顶部柔和极光氛围散射光
          float crown = pow(max(0.0, vWorldPos.y + 0.25), 2.4) * 0.22;
          col += uMid * crown;
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(42, 24, 18), this.skyMat);
    this.group.add(skyMesh);

    // 2. 中心香槟暖木细树干（纤细优雅，不抢挂件主角风头）
    const trunkGeo = new THREE.CylinderGeometry(0.032, 0.15, 7.6, 16, 1);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ad855c'),
      roughness: 0.62,
      metalness: 0.22,
      emissive: new THREE.Color('#2c1e10'),
      emissiveIntensity: 0.24
    });
    this.trunkMesh = new THREE.Mesh(trunkGeo, trunkMat);
    this.trunkMesh.position.y = 0.2;
    this.group.add(this.trunkMesh);

    // 3. 底部流光舞台圆盘 / 镜湖水面
    this.baseGroup = new THREE.Group();
    this.baseGroup.position.y = -3.85;

    const discGeo = new THREE.CircleGeometry(3.45, 48);
    discGeo.rotateX(-Math.PI / 2);
    const discMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#09131c'),
      roughness: 0.22,
      metalness: 0.55,
      clearcoat: 0.85,
      transparent: true,
      opacity: 0.46
    });
    const discMesh = new THREE.Mesh(discGeo, discMat);
    this.baseGroup.add(discMesh);

    const ringRadii = [1.55, 2.45, 3.35];
    ringRadii.forEach((r, idx) => {
      const rg = new THREE.RingGeometry(r - 0.025, r + 0.025, 64);
      rg.rotateX(-Math.PI / 2);
      const rm = new THREE.MeshBasicMaterial({
        color: new THREE.Color(pal.ribbonColor),
        transparent: true,
        opacity: 0.55 - idx * 0.12,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(rg, rm);
      mesh.position.y = 0.02 + idx * 0.005;
      this.baseGroup.add(mesh);
      this.baseRings.push(mesh);
    });
    this.group.add(this.baseGroup);

    // 4. 树顶发光棱晶星冠
    this.starGroup = new THREE.Group();
    this.starGroup.position.set(0, 4.55, 0);

    const starCoreGeo = new THREE.OctahedronGeometry(0.48, 0);
    starCoreGeo.scale(0.76, 1.38, 0.76);
    this.starCoreMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      emissive: new THREE.Color(pal.starColor),
      emissiveIntensity: 2.1,
      roughness: 0.08,
      metalness: 0.3
    });
    const starCore = new THREE.Mesh(starCoreGeo, this.starCoreMat);
    this.starGroup.add(starCore);

    const starRingGeo = new THREE.TorusGeometry(0.68, 0.018, 10, 48);
    const starRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(pal.ribbonColor),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending
    });
    this.starRingA = new THREE.Mesh(starRingGeo, starRingMat);
    this.starRingA.rotation.x = Math.PI * 0.38;
    this.starRingB = new THREE.Mesh(starRingGeo, starRingMat);
    this.starRingB.scale.setScalar(1.22);
    this.starRingB.rotation.set(Math.PI * 0.62, Math.PI * 0.25, 0);
    this.starGroup.add(this.starRingA, this.starRingB);

    const haloMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: new THREE.Color(pal.starColor),
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.starHaloSprite = new THREE.Sprite(haloMat);
    this.starHaloSprite.scale.set(2.8, 2.8, 1);
    this.starGroup.add(this.starHaloSprite);
    this.group.add(this.starGroup);

    // 5. 螺旋光丝与沿线流动星尘
    this.ribbonGroup = new THREE.Group();
    const spiralPts: THREE.Vector3[] = [];
    const turns = 6.2;
    const steps = 160;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const r = (1 - f) * 3.45 + 0.14;
      const a = f * Math.PI * 2 * turns;
      const y = -3.45 + f * 7.8;
      spiralPts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const spiralCurve = new THREE.CatmullRomCurve3(spiralPts);
    const tubeGeo = new THREE.TubeGeometry(spiralCurve, 180, 0.016, 6, false);
    this.ribbonMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(pal.ribbonColor),
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.ribbonGroup.add(new THREE.Mesh(tubeGeo, this.ribbonMat));

    // 沿螺旋线排布的闪烁光点
    const dustCount = isMobile ? 280 : 420;
    const dustPos = new Float32Array(dustCount * 3);
    const dustPhase = new Float32Array(dustCount);
    const dustSize = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      const f = i / dustCount;
      const pt = spiralCurve.getPoint(f);
      const jitter = 0.24 * (1 - f * 0.5);
      dustPos[i * 3] = pt.x + (Math.random() - 0.5) * jitter;
      dustPos[i * 3 + 1] = pt.y + (Math.random() - 0.5) * jitter;
      dustPos[i * 3 + 2] = pt.z + (Math.random() - 0.5) * jitter;
      dustPhase[i] = Math.random() * Math.PI * 2;
      dustSize[i] = 0.7 + Math.random() * 1.4;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhase, 1));
    dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSize, 1));

    this.ribbonDustMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(pal.ribbonColor) },
        uOpacity: { value: 0.9 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.75) }
      },
      vertexShader: `
        attribute float aPhase;
        attribute float aSize;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vTwinkle;
        void main() {
          vTwinkle = 0.42 + 0.58 * sin(uTime * 2.8 + aPhase);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (18.0 / max(2.5, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float alpha = smoothstep(0.5, 0.06, d) * vTwinkle * uOpacity;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(uColor * 1.35, alpha);
        }
      `
    });
    this.ribbonDustPoints = new THREE.Points(dustGeo, this.ribbonDustMat);
    this.ribbonGroup.add(this.ribbonDustPoints);
    this.group.add(this.ribbonGroup);

    // 6. 珠光彩球 & 水晶棱晶装饰挂件（InstancedMesh）
    const baubleGeo = new THREE.SphereGeometry(0.16, 16, 12);
    const baubleMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: 0.14,
      metalness: 0.55,
      clearcoat: 1.0,
      emissive: new THREE.Color('#221a12'),
      emissiveIntensity: 0.35
    });
    this.baubleMesh = new THREE.InstancedMesh(baubleGeo, baubleMat, this.baubleCount);

    const prismGeo = new THREE.OctahedronGeometry(0.17, 0);
    prismGeo.scale(0.75, 1.32, 0.75);
    const prismMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: 0.08,
      metalness: 0.2,
      clearcoat: 1.0,
      emissive: new THREE.Color('#2a2a38'),
      emissiveIntensity: 0.55
    });
    this.prismMesh = new THREE.InstancedMesh(prismGeo, prismMat, this.prismCount);

    this.initOrnamentSlots();
    this.applyOrnamentPalette(initialPalette);
    this.group.add(this.baubleMesh, this.prismMesh);

    // 7. 飘雪 GPU 粒子
    const snowCount = isMobile ? 210 : 340;
    this.snowMat = this.createAmbientParticleMaterial(pal.starColor, 0.85);
    this.snowPoints = this.createFieldPoints(snowCount, 18, 14, this.snowMat);
    this.group.add(this.snowPoints);

    // 8. 暖金微粒
    const motesCount = isMobile ? 100 : 160;
    this.motesMat = this.createAmbientParticleMaterial(pal.particleAccent, 0.72);
    this.motesPoints = this.createFieldPoints(motesCount, 12, 11, this.motesMat);
    this.group.add(this.motesPoints);

    // 9. 萤火虫（树周飞舞）
    const fireflyCount = isMobile ? 36 : 56;
    this.firefliesMat = this.createAmbientParticleMaterial(pal.particleAccent, 1.0);
    this.firefliesPoints = this.createFieldPoints(fireflyCount, 8.5, 8.5, this.firefliesMat);
    this.firefliesPoints.visible = false;
    this.group.add(this.firefliesPoints);

    // 10. 通透水晶球玻璃罩（菲涅尔边缘光）
    const domeGeo = new THREE.SphereGeometry(5.1, 36, 28);
    this.domeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(pal.ribbonColor) },
        uTime: { value: 0 }
      },
      vertexShader: `
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uTime;
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(dot(normalize(vNormalW), normalize(vViewDir)), 0.0, 1.0);
          float fresnel = pow(1.0 - ndv, 3.4);
          float shimmer = 0.85 + 0.15 * sin(uTime * 1.4 + vNormalW.y * 6.0);
          gl_FragColor = vec4(mix(vec3(1.0), uColor, 0.55), fresnel * 0.52 * shimmer);
        }
      `
    });
    this.domeMesh = new THREE.Mesh(domeGeo, this.domeMat);
    this.domeMesh.position.y = 0.45;
    this.domeMesh.visible = false;
    this.group.add(this.domeMesh);
  }

  private createAmbientParticleMaterial(colorHex: string, opacity: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(colorHex) },
        uOpacity: { value: opacity },
        uMode: { value: 0 }, // 0=snow, 1=motes, 2=fireflies
        uWind: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.75) }
      },
      vertexShader: `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform float uMode;
        uniform float uWind;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          if (uMode < 0.5) {
            // 雪花：缓降 + 风吹摆动
            float speed = (0.45 + aSeed.x * 0.55) * (1.0 + uWind * 1.4);
            p.y = mod(p.y - uTime * speed + 7.0, 14.0) - 7.0;
            p.x += sin(uTime * 0.7 + aSeed.y * 6.28) * (0.45 + uWind * 1.3) + uTime * uWind * 0.75;
            p.x = mod(p.x + 9.0, 18.0) - 9.0;
            vAlpha = 0.38 + 0.48 * aSeed.z;
          } else if (uMode < 1.5) {
            // 暖金微粒：慢升闪烁
            p.y = mod(p.y + uTime * (0.22 + aSeed.x * 0.25) + 5.5, 11.0) - 5.5;
            p.x += cos(uTime * 0.5 + aSeed.y * 6.28) * 0.3;
            vAlpha = (0.3 + 0.7 * (0.5 + 0.5 * sin(uTime * 2.2 + aSeed.z * 6.28))) * 0.85;
          } else {
            // 萤火虫：环绕飞舞呼吸
            float ang = aSeed.y * 6.283 + uTime * (0.35 + aSeed.x * 0.35);
            float rad = 1.6 + aSeed.z * 3.2;
            p.x = cos(ang) * rad;
            p.z = sin(ang) * rad;
            p.y = sin(uTime * 0.9 + aSeed.y * 12.0) * 3.4 + 0.3;
            vAlpha = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * 3.6 + aSeed.x * 14.0), 2.0);
          }
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float baseSize = uMode > 1.5 ? 2.4 : (1.1 + aSeed.z * 1.6);
          gl_PointSize = baseSize * uPixelRatio * (26.0 / max(3.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float soft = smoothstep(0.5, 0.08, d);
          float alpha = soft * vAlpha * uOpacity;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(uColor * 1.25, alpha);
        }
      `
    });
  }

  private createFieldPoints(
    count: number,
    spreadXZ: number,
    spreadY: number,
    mat: THREE.ShaderMaterial
  ): THREE.Points {
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * spreadXZ;
      pos[i * 3 + 1] = (Math.random() - 0.5) * spreadY;
      pos[i * 3 + 2] = (Math.random() - 0.5) * spreadXZ;
      seed[i * 3] = Math.random();
      seed[i * 3 + 1] = Math.random();
      seed[i * 3 + 2] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    return new THREE.Points(geo, mat);
  }

  private initOrnamentSlots(): void {
    this.baubleBasePos = [];
    this.prismBasePos = [];

    for (let i = 0; i < this.baubleCount; i++) {
      const t = (i + 0.5) / this.baubleCount;
      const h = 1 - Math.sqrt(1 - t * 0.94);
      const r = (1 - h) * 2.85 + 0.25;
      const a = i * GOLDEN_ANGLE + 1.1;
      this.baubleBasePos.push(new THREE.Vector3(Math.cos(a) * r, -3.2 + h * 7.2, Math.sin(a) * r));
    }
    for (let i = 0; i < this.prismCount; i++) {
      const t = (i + 0.5) / this.prismCount;
      const h = t * 0.9;
      const r = (1 - h) * 3.05 + 0.35;
      const a = i * GOLDEN_ANGLE + 2.35;
      this.prismBasePos.push(new THREE.Vector3(Math.cos(a) * r, -3.0 + h * 7.1, Math.sin(a) * r));
    }
  }

  private applyOrnamentPalette(paletteId: PaletteId): void {
    const cols = PALETTES[paletteId].ornamentColors.map((c) => new THREE.Color(c));
    for (let i = 0; i < this.baubleCount; i++) {
      this.baubleMesh.setColorAt(i, cols[i % cols.length]);
    }
    for (let i = 0; i < this.prismCount; i++) {
      this.prismMesh.setColorAt(i, cols[(i + 1) % cols.length]);
    }
    if (this.baubleMesh.instanceColor) this.baubleMesh.instanceColor.needsUpdate = true;
    if (this.prismMesh.instanceColor) this.prismMesh.instanceColor.needsUpdate = true;
  }

  public setPalette(paletteId: PaletteId): void {
    const pal = PALETTES[paletteId];
    this.skyTopTgt.set(pal.skyTop);
    this.skyMidTgt.set(pal.skyMid);
    this.skyBotTgt.set(pal.skyBottom);

    this.starCoreMat.emissive.set(pal.starColor);
    this.starHaloSprite.material.color.set(pal.starColor);
    this.ribbonMat.color.set(pal.ribbonColor);
    this.ribbonDustMat.uniforms.uColor.value.set(pal.ribbonColor);
    this.motesMat.uniforms.uColor.value.set(pal.particleAccent);
    this.firefliesMat.uniforms.uColor.value.set(pal.particleAccent);
    this.domeMat.uniforms.uColor.value.set(pal.ribbonColor);

    this.baseRings.forEach((m) => {
      (m.material as THREE.MeshBasicMaterial).color.set(pal.ribbonColor);
    });
    this.applyOrnamentPalette(paletteId);
  }

  public setMode(mode: FormationMode): void {
    this.currentMode = mode;
    this.trunkScaleTarget = mode === 'tree' ? 1 : mode === 'lake' ? 0.52 : 0.001;
    this.baseYTarget = mode === 'lake' ? 0 : -3.85;
    this.ribbonOpacityTarget = mode === 'tree' ? 0.45 : mode === 'orbit' ? 0.22 : 0.1;
  }

  public setAtmosphere(flags: AtmosphereFlags): void {
    this.snowPoints.visible = flags.snow;
    this.motesPoints.visible = flags.motes;
    this.firefliesPoints.visible = flags.fireflies;
    this.domeMesh.visible = flags.dome;
    this.snowMat.uniforms.uMode.value = 0;
    this.motesMat.uniforms.uMode.value = 1;
    this.firefliesMat.uniforms.uMode.value = 2;
  }

  public setPixelRatio(dpr: number): void {
    this.ribbonDustMat.uniforms.uPixelRatio.value = dpr;
    this.snowMat.uniforms.uPixelRatio.value = dpr;
    this.motesMat.uniforms.uPixelRatio.value = dpr;
    this.firefliesMat.uniforms.uPixelRatio.value = dpr;
  }

  public update(
    dt: number,
    elapsed: number,
    breezeStrength: number,
    flurryOn: boolean,
    gather: number,
    bloomBoost: number
  ): void {
    // 丝滑过渡背景色
    const lerpRate = Math.min(1, dt * 3.5);
    this.skyTopCur.lerp(this.skyTopTgt, lerpRate);
    this.skyMidCur.lerp(this.skyMidTgt, lerpRate);
    this.skyBotCur.lerp(this.skyBotTgt, lerpRate);

    // 树干与底座过渡
    const curTrunk = this.trunkMesh.scale.y;
    const nextTrunk = THREE.MathUtils.lerp(curTrunk, this.trunkScaleTarget, lerpRate * 1.4);
    this.trunkMesh.scale.set(nextTrunk > 0.05 ? 1 : nextTrunk * 20, Math.max(0.001, nextTrunk), nextTrunk > 0.05 ? 1 : nextTrunk * 20);
    this.trunkMesh.visible = nextTrunk > 0.02;

    this.baseGroup.position.y = THREE.MathUtils.lerp(this.baseGroup.position.y, this.baseYTarget, lerpRate * 1.5);
    this.baseGroup.rotation.y += dt * 0.12;

    // 星冠旋转与微呼吸
    this.starGroup.position.y = THREE.MathUtils.lerp(
      this.starGroup.position.y,
      this.currentMode === 'tree' ? 4.55 : this.currentMode === 'lake' ? 4.35 : 4.2,
      lerpRate
    );
    this.starGroup.rotation.y = elapsed * 0.55;
    this.starRingA.rotation.z = elapsed * 0.9;
    this.starRingB.rotation.y = -elapsed * 0.72;
    const haloScale = 2.4 + Math.sin(elapsed * 2.4) * 0.25 + bloomBoost * 0.9;
    this.starHaloSprite.scale.set(haloScale, haloScale, 1);
    this.starCoreMat.emissiveIntensity = 1.65 + bloomBoost * 1.1;

    // 螺旋光带缓慢自转与淡入淡出
    this.ribbonGroup.rotation.y = elapsed * 0.14;
    this.ribbonMat.opacity = THREE.MathUtils.lerp(this.ribbonMat.opacity, this.ribbonOpacityTarget, lerpRate);
    this.ribbonDustMat.uniforms.uTime.value = elapsed;
    this.ribbonDustMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(
      this.ribbonDustMat.uniforms.uOpacity.value,
      this.currentMode === 'tree' ? 0.92 : 0.42,
      lerpRate
    );

    // 更新装饰球与棱晶（根据聚拢与微风柔动）
    const tighten = 1 - gather * 0.58;
    const modeSpread = this.currentMode === 'tree' ? 1.0 : this.currentMode === 'constellation' ? 1.25 : 0.95;

    for (let i = 0; i < this.baubleCount; i++) {
      const p = this.baubleBasePos[i];
      const sway = Math.sin(elapsed * 1.6 + i * 0.7) * (0.04 + breezeStrength * 0.15);
      this.dummy.position.set(p.x * tighten * modeSpread + sway, p.y * (1 - gather * 0.32), p.z * tighten * modeSpread);
      const s = 0.72 + 0.28 * Math.sin(i * 1.3);
      this.dummy.scale.setScalar(s);
      this.dummy.rotation.set(0, elapsed * 0.4 + i, 0);
      this.dummy.updateMatrix();
      this.baubleMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.baubleMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.prismCount; i++) {
      const p = this.prismBasePos[i];
      const bob = Math.sin(elapsed * 1.8 + i) * 0.08;
      this.dummy.position.set(p.x * tighten * modeSpread, p.y * (1 - gather * 0.32) + bob, p.z * tighten * modeSpread);
      this.dummy.scale.setScalar(0.85 + 0.22 * Math.cos(i * 1.7));
      this.dummy.rotation.set(elapsed * 0.3, elapsed * 0.8 + i, Math.sin(elapsed + i) * 0.2);
      this.dummy.updateMatrix();
      this.prismMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.prismMesh.instanceMatrix.needsUpdate = true;

    // 更新粒子 uniforms
    const wind = (flurryOn ? 1.15 : 0.15) + breezeStrength * 1.6;
    this.snowMat.uniforms.uTime.value = elapsed;
    this.snowMat.uniforms.uWind.value = wind;
    this.motesMat.uniforms.uTime.value = elapsed;
    this.firefliesMat.uniforms.uTime.value = elapsed;
    this.domeMat.uniforms.uTime.value = elapsed;
  }

  public dispose(): void {
    this.glowTex.dispose();
    this.group.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) {
        (obj as THREE.Mesh).geometry.dispose();
      }
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  }
}
