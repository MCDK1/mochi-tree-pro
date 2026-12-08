import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MochiGlaze, MochiMood } from '../types';
import { GLAZES } from './Palettes';

export interface MochiSoftUniforms {
  uTime: { value: number };
  uElasticity: { value: number };
  uTempo: { value: number };
  uBreeze: { value: number };
  uBreezeDir: { value: THREE.Vector2 };
}

export interface MochiRig {
  bodyMesh: THREE.InstancedMesh;
  ringMesh: THREE.InstancedMesh;
  uniforms: MochiSoftUniforms;
  bounceAttr: THREE.InstancedBufferAttribute;
  phaseAttr: THREE.InstancedBufferAttribute;
  setMood: (mood: MochiMood) => void;
  setGlaze: (glaze: MochiGlaze) => void;
  dispose: () => void;
}

/**
 * 生成高精度 Mochi 软体身体 + 交叉抱胸双臂几何体（合并为单 Geometry，仅需 1 Draw Call）
 * 身体原点在中心偏下，高度约 [-0.50, +0.52]，正脸面向 +Z。
 */
function buildMochiBodyGeometry(): THREE.BufferGeometry {
  // 1. 梨形圆润软糯轮廓（修长饱满的萌系团子身材，头圆肩顺、肚圆坐稳）
  // phiStart = Math.PI 让 UV 接缝落在背后 (-Z)，正脸 (+Z) 精准处于 u = 0.5
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.54),
    new THREE.Vector2(0.18, -0.53),
    new THREE.Vector2(0.34, -0.47),
    new THREE.Vector2(0.43, -0.34),
    new THREE.Vector2(0.45, -0.17),
    new THREE.Vector2(0.41, 0.01),
    new THREE.Vector2(0.35, 0.17),
    new THREE.Vector2(0.29, 0.33),
    new THREE.Vector2(0.24, 0.46),
    new THREE.Vector2(0.16, 0.55),
    new THREE.Vector2(0.07, 0.59),
    new THREE.Vector2(0.0, 0.6)
  ];

  const body = new THREE.LatheGeometry(profile, 32, Math.PI, Math.PI * 2);
  // 轻微前后略微饱满椭圆化，让小团子侧看也立体 Q 弹
  const bodyPos = body.attributes.position;
  for (let i = 0; i < bodyPos.count; i++) {
    const x = bodyPos.getX(i);
    const y = bodyPos.getY(i);
    const z = bodyPos.getZ(i);
    const bellyBoost = y < 0.02 && z > 0 ? 1.06 : 1.0;
    bodyPos.setXYZ(i, x * 1.0, y, z * 0.92 * bellyBoost);
  }
  body.computeVertexNormals();

  // 2. 标志性双臂紧贴胸前交叉抱胸（纤巧圆润，不显臃肿）
  const leftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, 0.12, 0.04),
    new THREE.Vector3(-0.37, 0.01, 0.23),
    new THREE.Vector3(-0.15, -0.05, 0.37),
    new THREE.Vector3(0.14, -0.01, 0.36)
  ]);

  const rightCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.34, 0.12, 0.04),
    new THREE.Vector3(0.37, 0.02, 0.24),
    new THREE.Vector3(0.15, 0.01, 0.4),
    new THREE.Vector3(-0.14, -0.03, 0.39)
  ]);

  const armRadius = 0.072;
  const leftArm = new THREE.TubeGeometry(leftCurve, 18, armRadius, 12, false);
  const rightArm = new THREE.TubeGeometry(rightCurve, 18, armRadius, 12, false);

  const leftHand = new THREE.SphereGeometry(armRadius * 0.96, 12, 10);
  leftHand.translate(0.14, -0.01, 0.36);

  const rightHand = new THREE.SphereGeometry(armRadius * 0.96, 12, 10);
  rightHand.translate(-0.14, -0.03, 0.39);

  const leftShoulder = new THREE.SphereGeometry(armRadius * 1.0, 10, 8);
  leftShoulder.translate(-0.34, 0.12, 0.04);

  const rightShoulder = new THREE.SphereGeometry(armRadius * 1.0, 10, 8);
  rightShoulder.translate(0.34, 0.12, 0.04);

  // 将所有手臂几何体 UV 映射到贴图背后的纯色过渡区，避免映出脸部五官
  const armParts = [leftArm, rightArm, leftHand, rightHand, leftShoulder, rightShoulder];
  for (const part of armParts) {
    const uv = part.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, 0.06, 0.56);
    }
  }

  const normalized = [body, ...armParts].map((g) => {
    const nonIdx = g.index ? g.toNonIndexed() : g;
    // 确保只保留 position / normal / uv 三项一致属性
    for (const key of Object.keys(nonIdx.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        nonIdx.deleteAttribute(key);
      }
    }
    return nonIdx;
  });

  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  body.dispose();
  armParts.forEach((g) => g.dispose());

  if (!merged) {
    throw new Error('Failed to merge Mochi body geometry');
  }
  merged.computeBoundingSphere();
  return merged;
}

/**
 * 头顶香槟金挂环 + 扣座几何体
 */
function buildRingGeometry(): THREE.BufferGeometry {
  const torus = new THREE.TorusGeometry(0.06, 0.015, 10, 20);
  torus.translate(0, 0.665, 0);

  const cap = new THREE.CylinderGeometry(0.036, 0.048, 0.045, 14);
  cap.translate(0, 0.605, 0);

  const parts = [torus, cap].map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  torus.dispose();
  cap.dispose();

  if (!merged) {
    throw new Error('Failed to merge Mochi ring geometry');
  }
  merged.computeBoundingSphere();
  return merged;
}

/**
 * 程序化绘制高清 Mochi 表面渐变 + 三种神态表情贴图
 * u = 0.5 为正脸 (+Z)，v = 0 为底部、v = 1 为头顶（Canvas Y 轴向下，对应 yCanvas = (1 - v) * H）
 */
function createMochiTexture(mood: MochiMood, glaze: MochiGlaze): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const spec = GLAZES[glaze];

  // 1. 整体温暖立体纵向渐变底色（饱和蛋黄暖金 + 下沿柔和暖阴影）
  const baseGrad = ctx.createLinearGradient(0, 0, 0, height);
  baseGrad.addColorStop(0.0, spec.bellyTint);
  baseGrad.addColorStop(0.18, spec.tint);
  baseGrad.addColorStop(0.72, spec.tint);
  baseGrad.addColorStop(1.0, shadeHex(spec.tint, -42));
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. 前腹柔和浅奶油高光斑（围绕 u = 0.5, 下腹区域）
  const bellyGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.68,
    12,
    width * 0.5,
    height * 0.68,
    142
  );
  bellyGrad.addColorStop(0, hexToRgba(spec.bellyTint, 0.85));
  bellyGrad.addColorStop(0.55, hexToRgba(spec.bellyTint, 0.3));
  bellyGrad.addColorStop(1, hexToRgba(spec.bellyTint, 0));
  ctx.fillStyle = bellyGrad;
  ctx.beginPath();
  ctx.ellipse(width * 0.5, height * 0.68, 148, 118, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. 脸部区域（大眼萌系比例，远看近看都一眼辨识神态）
  const cx = width * 0.5;
  const eyeY = height * 0.27;
  const eyeSpan = 62;

  // 柔粉蜜桃腮红
  const drawBlush = (x: number, y: number) => {
    const g = ctx.createRadialGradient(x, y, 4, x, y, 36);
    g.addColorStop(0, 'rgba(255, 110, 128, 0.52)');
    g.addColorStop(1, 'rgba(255, 110, 128, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, 36, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  drawBlush(cx - eyeSpan - 18, eyeY + 26);
  drawBlush(cx + eyeSpan + 18, eyeY + 26);

  // 五官绘制
  ctx.strokeStyle = '#1b1612';
  ctx.fillStyle = '#181411';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (mood === 'signature') {
    for (const dir of [-1, 1]) {
      const ex = cx + dir * eyeSpan;
      // 灵动翡翠柔光外环（致敬原版标志性眼神细节）
      ctx.fillStyle = 'rgba(64, 152, 108, 0.52)';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 23.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#161311';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 18.5, 20.0, 0, 0, Math.PI * 2);
      ctx.fill();

      // 明亮大星光高光 + 副高光
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 6.2, eyeY - 6.8, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 5.8, eyeY + 6.4, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 醒目傲娇微笑
    ctx.lineWidth = 6.8;
    ctx.beginPath();
    ctx.moveTo(cx - 24, eyeY + 34);
    ctx.quadraticCurveTo(cx, eyeY + 50, cx + 24, eyeY + 34);
    ctx.stroke();
  } else if (mood === 'joyful') {
    ctx.lineWidth = 8.4;
    for (const dir of [-1, 1]) {
      const ex = cx + dir * eyeSpan;
      ctx.beginPath();
      ctx.arc(ex, eyeY + 10, 21, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
    ctx.fillStyle = '#e56576';
    ctx.beginPath();
    ctx.arc(cx, eyeY + 36, 18.5, 0, Math.PI);
    ctx.fill();
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.arc(cx, eyeY + 36, 18.5, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.stroke();
  } else {
    ctx.lineWidth = 7.2;
    for (const dir of [-1, 1]) {
      const ex = cx + dir * eyeSpan;
      ctx.beginPath();
      ctx.arc(ex, eyeY - 2, 20, Math.PI * 0.14, Math.PI * 0.86);
      ctx.stroke();
    }
    ctx.lineWidth = 6.0;
    ctx.beginPath();
    ctx.moveTo(cx - 18, eyeY + 34);
    ctx.quadraticCurveTo(cx, eyeY + 44, cx + 18, eyeY + 34);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function shadeHex(hex: string, delta: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 255) + delta));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 255) + delta));
  const b = Math.min(255, Math.max(0, (num & 255) + delta));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * 为 MeshPhysicalMaterial 注入 GPU 软体果冻形变（锚点在挂环，腹部随节奏/微风/点击 Q 弹）
 */
function injectSoftBodyShader(
  material: THREE.MeshPhysicalMaterial,
  uniforms: MochiSoftUniforms
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uElasticity = uniforms.uElasticity;
    shader.uniforms.uTempo = uniforms.uTempo;
    shader.uniforms.uBreeze = uniforms.uBreeze;
    shader.uniforms.uBreezeDir = uniforms.uBreezeDir;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aPhase;
        attribute float aBounce;
        uniform float uTime;
        uniform float uElasticity;
        uniform float uTempo;
        uniform float uBreeze;
        uniform vec2 uBreezeDir;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hang = clamp((0.60 - transformed.y) / 1.14, 0.0, 1.0);
        float speed = 1.45 + uTempo * 2.6;
        float elastic = 0.25 + uElasticity * 1.15;

        // 体积守恒呼吸伸缩
        float breath = sin(uTime * speed + aPhase) * 0.042 * elastic;
        // 点击/挤出触发的果冻阻尼震荡
        float jelly = sin(uTime * 15.0 + aPhase * 2.0) * aBounce * 0.22 * elastic;
        float sy = 1.0 + (breath + jelly) * hang;
        float sxz = 1.0 / sqrt(max(0.75, sy));

        transformed.x *= sxz;
        transformed.z *= sxz;
        transformed.y = 0.60 - (0.60 - transformed.y) * sy;

        // 悬挂式微风柔摆（顶部不动，下腹微晃）
        float sway = sin(uTime * (speed * 0.85) + aPhase * 1.7) * (0.048 + uBreeze * 0.16) * elastic;
        float bend = hang * hang;
        transformed.x += (sway + uBreeze * uBreezeDir.x * 0.14) * bend;
        transformed.z += (cos(uTime * (speed * 0.7) + aPhase) * 0.032 * elastic + uBreeze * uBreezeDir.y * 0.14) * bend;`
      );
  };
  material.customProgramCacheKey = () => 'mochi-softbody-v1';
}

export function createMochiRig(
  maxCount: number,
  initialMood: MochiMood,
  initialGlaze: MochiGlaze
): MochiRig {
  const bodyGeo = buildMochiBodyGeometry();
  const ringGeo = buildRingGeometry();

  const phaseArray = new Float32Array(maxCount);
  const bounceArray = new Float32Array(maxCount);
  for (let i = 0; i < maxCount; i++) {
    phaseArray[i] = Math.random() * Math.PI * 2;
    bounceArray[i] = 0;
  }

  const phaseAttr = new THREE.InstancedBufferAttribute(phaseArray, 1);
  const bounceAttr = new THREE.InstancedBufferAttribute(bounceArray, 1);
  bounceAttr.setUsage(THREE.DynamicDrawUsage);

  bodyGeo.setAttribute('aPhase', phaseAttr);
  bodyGeo.setAttribute('aBounce', bounceAttr);

  const uniforms: MochiSoftUniforms = {
    uTime: { value: 0 },
    uElasticity: { value: 0.82 },
    uTempo: { value: 0.68 },
    uBreeze: { value: 0.0 },
    uBreezeDir: { value: new THREE.Vector2(1, 0.35) }
  };

  let currentMood = initialMood;
  let currentGlaze = initialGlaze;
  let currentMap = createMochiTexture(currentMood, currentGlaze);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    map: currentMap,
    color: new THREE.Color('#ffffff'),
    emissive: new THREE.Color(GLAZES[currentGlaze].emissive),
    emissiveIntensity: GLAZES[currentGlaze].emissiveIntensity,
    roughness: GLAZES[currentGlaze].roughness,
    metalness: GLAZES[currentGlaze].metalness,
    clearcoat: GLAZES[currentGlaze].clearcoat,
    clearcoatRoughness: GLAZES[currentGlaze].clearcoatRoughness,
    sheen: GLAZES[currentGlaze].sheen,
    sheenRoughness: GLAZES[currentGlaze].sheenRoughness,
    sheenColor: new THREE.Color(GLAZES[currentGlaze].sheenColor),
    envMapIntensity: GLAZES[currentGlaze].envMapIntensity
  });
  injectSoftBodyShader(bodyMat, uniforms);

  const ringMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f7d88b'),
    metalness: 0.88,
    roughness: 0.18,
    emissive: new THREE.Color('#6b4a10'),
    emissiveIntensity: 0.25
  });

  const bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, maxCount);
  bodyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bodyMesh.frustumCulled = false;

  const ringMesh = new THREE.InstancedMesh(ringGeo, ringMat, maxCount);
  ringMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ringMesh.frustumCulled = false;

  const rebuildTexture = () => {
    const next = createMochiTexture(currentMood, currentGlaze);
    bodyMat.map = next;
    currentMap.dispose();
    currentMap = next;
    bodyMat.needsUpdate = true;
  };

  const applyGlazeProps = () => {
    const g = GLAZES[currentGlaze];
    bodyMat.emissive.set(g.emissive);
    bodyMat.emissiveIntensity = g.emissiveIntensity;
    bodyMat.roughness = g.roughness;
    bodyMat.metalness = g.metalness;
    bodyMat.clearcoat = g.clearcoat;
    bodyMat.clearcoatRoughness = g.clearcoatRoughness;
    bodyMat.sheen = g.sheen;
    bodyMat.sheenRoughness = g.sheenRoughness;
    bodyMat.sheenColor.set(g.sheenColor);
    bodyMat.envMapIntensity = g.envMapIntensity;
  };

  return {
    bodyMesh,
    ringMesh,
    uniforms,
    bounceAttr,
    phaseAttr,
    setMood(mood: MochiMood) {
      if (mood === currentMood) return;
      currentMood = mood;
      rebuildTexture();
    },
    setGlaze(glaze: MochiGlaze) {
      if (glaze === currentGlaze) return;
      currentGlaze = glaze;
      applyGlazeProps();
      rebuildTexture();
    },
    dispose() {
      currentMap.dispose();
      bodyGeo.dispose();
      ringGeo.dispose();
      bodyMat.dispose();
      ringMat.dispose();
    }
  };
}
