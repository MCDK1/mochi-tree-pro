import * as THREE from 'three';
import type { ArrangementStyle, FormationMode } from '../types';

export interface SlotTarget {
  position: THREE.Vector3;
  yaw: number;
  scale: number;
  layerNorm: number; // 0(bottom) .. 1(top)
}

export interface MochiUnitState {
  currentPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  velocity: THREE.Vector3;
  currentYaw: number;
  targetYaw: number;
  currentScale: number;
  targetScale: number;
  layerNorm: number;
  seed: number;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/**
 * 为第 index 个 Mochi（总数 activeCount）计算在指定空间形态 & 排列方式下的目标位姿
 */
export function computeSlotTarget(
  index: number,
  activeCount: number,
  mode: FormationMode,
  arrangement: ArrangementStyle,
  gather: number,
  ringGather: boolean,
  out: SlotTarget
): SlotTarget {
  const safeCount = Math.max(1, activeCount);
  const t = (index + 0.5) / safeCount; // 0..1

  let x = 0;
  let y = 0;
  let z = 0;
  let scale = 0.62;
  let layerNorm = 1 - t;

  if (ringGather) {
    // 环形聚拢：三层优雅浮空环
    const ringIdx = index % 3;
    const perRing = Math.ceil(safeCount / 3);
    const localIdx = Math.floor(index / 3);
    const angle = (localIdx / perRing) * Math.PI * 2 + ringIdx * 0.45;
    const radius = 2.45 + ringIdx * 0.85;
    x = Math.cos(angle) * radius;
    z = Math.sin(angle) * radius;
    y = (ringIdx - 1) * 1.15;
    scale = 0.62;
    layerNorm = ringIdx / 2;
  } else if (mode === 'tree') {
    const height = 7.6;
    const baseY = -3.35;

    if (arrangement === 'organic') {
      // 按面积加权分布，使宽底座挂得多、树尖错落饱满
      const yNorm = 1 - Math.sqrt(1 - t * 0.96); // 0(bottom) .. 0.8+(top)
      const hFrac = Math.min(0.95, yNorm * 1.03);
      const radius = (1 - hFrac) * 2.95 + 0.34;
      const angle = index * GOLDEN_ANGLE;
      x = Math.cos(angle) * radius;
      z = Math.sin(angle) * radius;
      y = baseY + hFrac * height;
      scale = 0.84 - hFrac * 0.22;
      layerNorm = hFrac;
    } else if (arrangement === 'grid') {
      // 对称多层圆环矩阵
      const rings = 7;
      const ringWeights = [16, 14, 12, 10, 8, 5, 3];
      let acc = 0;
      let chosenRing = 0;
      let idxInRing = 0;
      let totalInRing = 1;
      const scaledIdx = (index / safeCount) * 68;
      for (let r = 0; r < rings; r++) {
        if (scaledIdx < acc + ringWeights[r] || r === rings - 1) {
          chosenRing = r;
          idxInRing = Math.max(0, scaledIdx - acc);
          totalInRing = ringWeights[r];
          break;
        }
        acc += ringWeights[r];
      }
      const hFrac = chosenRing / (rings - 1);
      const radius = (1 - hFrac * 0.84) * 3.1;
      const angle = (idxInRing / totalInRing) * Math.PI * 2;
      x = Math.cos(angle) * radius;
      z = Math.sin(angle) * radius;
      y = baseY + hFrac * height * 0.94;
      scale = 0.7 - hFrac * 0.18;
      layerNorm = hFrac;
    } else {
      // 塔式紧凑螺旋
      const hFrac = t * 0.94;
      const radius = (1 - hFrac) * 2.75 + 0.38;
      const angle = t * Math.PI * 2 * 6.5;
      x = Math.cos(angle) * radius;
      z = Math.sin(angle) * radius;
      y = baseY + hFrac * height;
      scale = 0.68 - hFrac * 0.16;
      layerNorm = hFrac;
    }
  } else if (mode === 'heart') {
    // 立体双曲面心形装置
    const layer = index % 3; // 形成前后立体厚度
    const u = ((index * GOLDEN_ANGLE) % (Math.PI * 2));
    const hx = 16 * Math.pow(Math.sin(u), 3);
    const hy =
      13 * Math.cos(u) -
      5 * Math.cos(2 * u) -
      2 * Math.cos(3 * u) -
      Math.cos(4 * u);
    const radialScale = 0.175 + (layer === 1 ? 0.04 : -0.025) * (0.5 + 0.5 * Math.sin(index));
    const depth = (layer - 1) * 0.78 * (0.4 + 0.6 * Math.abs(Math.sin(u)));
    x = hx * radialScale;
    y = hy * radialScale + 0.7;
    z = depth + Math.cos(index * 1.9) * 0.35;
    scale = 0.58;
    layerNorm = THREE.MathUtils.clamp((y + 2.8) / 6.4, 0, 1);
  } else if (mode === 'lake') {
    // 镜湖倒影：上半实景圣诞树 + 下半倒影对称树
    const isMirror = index % 2 === 1;
    const halfCount = Math.ceil(safeCount / 2);
    const halfIdx = Math.floor(index / 2);
    const ht = (halfIdx + 0.5) / Math.max(1, halfCount);
    const hFrac = 1 - Math.sqrt(1 - ht * 0.94);
    const radius = (1 - hFrac) * 2.85 + 0.35;
    const angle = halfIdx * GOLDEN_ANGLE;
    x = Math.cos(angle) * radius;
    z = Math.sin(angle) * radius;
    const treeH = 3.75;
    y = isMirror ? -0.32 - hFrac * treeH : 0.32 + hFrac * treeH;
    scale = isMirror ? 0.54 : 0.62;
    layerNorm = hFrac;
  } else if (mode === 'constellation') {
    // 斐波那契球壳星云
    const phi = Math.acos(1 - 2 * t);
    const theta = index * GOLDEN_ANGLE;
    const r = 3.25 + Math.sin(index * 3.1) * 0.62;
    x = r * Math.sin(phi) * Math.cos(theta);
    y = r * Math.cos(phi) + 0.45;
    z = r * Math.sin(phi) * Math.sin(theta);
    scale = 0.56 + 0.08 * Math.sin(index);
    layerNorm = 1 - t;
  } else {
    // 星环轨道：两条优雅斜交行星光环
    const ring = index % 2;
    const localIdx = Math.floor(index / 2);
    const perRing = Math.ceil(safeCount / 2);
    const angle = (localIdx / perRing) * Math.PI * 2;
    const rx = ring === 0 ? 3.85 : 2.95;
    const rz = ring === 0 ? 3.85 : 2.95;
    const tilt = ring === 0 ? 0.42 : -0.58;
    const px = Math.cos(angle) * rx;
    const pz = Math.sin(angle) * rz;
    x = px;
    y = pz * Math.sin(tilt) + 0.35;
    z = pz * Math.cos(tilt);
    scale = ring === 0 ? 0.58 : 0.52;
    layerNorm = ring === 0 ? 0.65 : 0.35;
  }

  // 滑动聚拢：0 保持原形态，1 聚拢成紧凑发光核心团
  if (gather > 0.001) {
    const g = THREE.MathUtils.clamp(gather, 0, 1);
    const tighten = 1 - g * 0.66;
    x *= tighten;
    z *= tighten;
    y = THREE.MathUtils.lerp(y, y * 0.42 + 0.35, g);
    scale *= 1 - g * 0.14;
  }

  out.position.set(x, y, z);
  // 所有小人自然面朝外侧，方便 360° 欣赏表情与抱臂姿态
  out.yaw = Math.atan2(x, z);
  out.scale = scale;
  out.layerNorm = layerNorm;
  return out;
}
