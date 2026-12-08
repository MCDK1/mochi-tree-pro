import type { MochiGlaze, PaletteId, PostcardFrameId } from '../types';

export interface PaletteSpec {
  id: PaletteId;
  name: string;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  fogColor: string;
  keyLight: string;
  rimLight: string;
  fillLight: string;
  ribbonColor: string;
  starColor: string;
  ornamentColors: [string, string, string, string];
  particleAccent: string;
  uiAccent: string;
}

export const PALETTES: Record<PaletteId, PaletteSpec> = {
  emerald: {
    id: 'emerald',
    name: '祖母绿与香槟金',
    skyTop: '#0d3633',
    skyMid: '#133d3a',
    skyBottom: '#070e17',
    fogColor: '#0b2224',
    keyLight: '#fff3d6',
    rimLight: '#68f0cb',
    fillLight: '#2c6862',
    ribbonColor: '#ffe7b3',
    starColor: '#fff6d4',
    ornamentColors: ['#f8d88a', '#7cebd0', '#ffffff', '#f5a6c0'],
    particleAccent: '#ffe29a',
    uiAccent: '#f4c95d'
  },
  aurora: {
    id: 'aurora',
    name: '极光棱镜',
    skyTop: '#142652',
    skyMid: '#21225c',
    skyBottom: '#080c1c',
    fogColor: '#13193b',
    keyLight: '#eef4ff',
    rimLight: '#b38aff',
    fillLight: '#56b2ff',
    ribbonColor: '#c2e2ff',
    starColor: '#edf7ff',
    ornamentColors: ['#82caff', '#d19eff', '#7cf5e6', '#ffffff'],
    particleAccent: '#b394ff',
    uiAccent: '#90b8ff'
  },
  rouge: {
    id: 'rouge',
    name: '绯红鎏金',
    skyTop: '#260b14',
    skyMid: '#3a111d',
    skyBottom: '#0d060a',
    fogColor: '#210a12',
    keyLight: '#ffe9c9',
    rimLight: '#ff6e7f',
    fillLight: '#85283a',
    ribbonColor: '#ffd98e',
    starColor: '#fff1cc',
    ornamentColors: ['#e84358', '#ffd278', '#fff4e3', '#ff99a8'],
    particleAccent: '#ffca78',
    uiAccent: '#ff7083'
  },
  sakura: {
    id: 'sakura',
    name: '初樱钻光',
    skyTop: '#241428',
    skyMid: '#351c36',
    skyBottom: '#0e0914',
    fogColor: '#221325',
    keyLight: '#fff0f7',
    rimLight: '#ffadd2',
    fillLight: '#88568f',
    ribbonColor: '#ffe3f1',
    starColor: '#ffffff',
    ornamentColors: ['#ffadd0', '#ffffff', '#ffd99e', '#d6b6ff'],
    particleAccent: '#ffc2de',
    uiAccent: '#ffa6cd'
  },
  glacier: {
    id: 'glacier',
    name: '北欧青瓷冰川',
    skyTop: '#08202c',
    skyMid: '#103542',
    skyBottom: '#050d15',
    fogColor: '#0a212b',
    keyLight: '#e8fbff',
    rimLight: '#69f2df',
    fillLight: '#3b8ea8',
    ribbonColor: '#c2f7ff',
    starColor: '#eefcff',
    ornamentColors: ['#7ef2e2', '#b3ebff', '#ffffff', '#d8f8c4'],
    particleAccent: '#9bf5ea',
    uiAccent: '#69ebd9'
  },
  kyoto: {
    id: 'kyoto',
    name: '京都落日金箔',
    skyTop: '#24150d',
    skyMid: '#3b2114',
    skyBottom: '#0f0908',
    fogColor: '#21130c',
    keyLight: '#ffecd1',
    rimLight: '#ffaa5e',
    fillLight: '#8c4b27',
    ribbonColor: '#ffe099',
    starColor: '#fff5d6',
    ornamentColors: ['#ffad59', '#ffe18c', '#ff7b6b', '#fff5e0'],
    particleAccent: '#ffd485',
    uiAccent: '#ffb25c'
  }
};

export const PALETTE_ORDER: PaletteId[] = [
  'emerald',
  'aurora',
  'rouge',
  'sakura',
  'glacier',
  'kyoto'
];

export interface GlazeSpec {
  tint: string;
  bellyTint: string;
  emissive: string;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  sheen: number;
  sheenRoughness: number;
  sheenColor: string;
  envMapIntensity: number;
}

export const GLAZES: Record<MochiGlaze, GlazeSpec> = {
  original: {
    tint: '#f7b225',
    bellyTint: '#ffea9e',
    emissive: '#381d00',
    emissiveIntensity: 0.08,
    roughness: 0.36,
    metalness: 0.02,
    clearcoat: 0.28,
    clearcoatRoughness: 0.34,
    sheen: 0.3,
    sheenRoughness: 0.6,
    sheenColor: '#ffe285',
    envMapIntensity: 0.38
  },
  celadon: {
    tint: '#7ee0c3',
    bellyTint: '#e3fff6',
    emissive: '#083329',
    emissiveIntensity: 0.2,
    roughness: 0.14,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    sheen: 0.12,
    sheenRoughness: 0.4,
    sheenColor: '#d4fff2',
    envMapIntensity: 1.05
  },
  amber: {
    tint: '#ff9d2e',
    bellyTint: '#ffe099',
    emissive: '#612302',
    emissiveIntensity: 0.28,
    roughness: 0.12,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    sheen: 0.15,
    sheenRoughness: 0.3,
    sheenColor: '#ffd796',
    envMapIntensity: 1.15
  },
  velvet: {
    tint: '#ee89b4',
    bellyTint: '#ffe0ee',
    emissive: '#3d0c23',
    emissiveIntensity: 0.2,
    roughness: 0.78,
    metalness: 0.0,
    clearcoat: 0.04,
    clearcoatRoughness: 0.6,
    sheen: 1.0,
    sheenRoughness: 0.52,
    sheenColor: '#ffd9eb',
    envMapIntensity: 0.45
  }
};

export interface PostcardFrameStyle {
  bg: string;
  border: string;
  textMain: string;
  textSub: string;
  accent: string;
}

export const POSTCARD_FRAMES: Record<PostcardFrameId, PostcardFrameStyle> = {
  ivory: {
    bg: '#f7f3ea',
    border: '#e5dcc9',
    textMain: '#28221b',
    textSub: '#7a6c59',
    accent: '#c89438'
  },
  midnight: {
    bg: '#0f1d28',
    border: '#253c4d',
    textMain: '#f5efe2',
    textSub: '#9ab1c2',
    accent: '#f2cb6d'
  },
  emerald: {
    bg: '#10352c',
    border: '#24594c',
    textMain: '#f5f1e4',
    textSub: '#9ec9bc',
    accent: '#f4d482'
  },
  rouge: {
    bg: '#4b1623',
    border: '#76283b',
    textMain: '#fdf0e6',
    textSub: '#dfb0b9',
    accent: '#ffd37d'
  },
  blush: {
    bg: '#f6e1e8',
    border: '#e5c2ce',
    textMain: '#38202a',
    textSub: '#84596a',
    accent: '#cc688c'
  }
};
