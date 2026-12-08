export type PaletteId =
  | 'emerald'
  | 'aurora'
  | 'rouge'
  | 'sakura'
  | 'glacier'
  | 'kyoto';

export type FormationMode =
  | 'tree'
  | 'heart'
  | 'lake'
  | 'constellation'
  | 'orbit';

export type ArrangementStyle = 'organic' | 'grid' | 'tower';

export type MochiMood = 'signature' | 'joyful' | 'serene';

export type MochiGlaze = 'original' | 'celadon' | 'amber' | 'velvet';

export type CameraPreset = 'standard' | 'low' | 'macro';

export type QualityTier = 'auto' | 'high' | 'eco';

export type PaperTheme = 'custard' | 'blush' | 'mint' | 'night';

export type PostcardFrameId = 'ivory' | 'midnight' | 'emerald' | 'rouge' | 'blush';

export interface NoteCard {
  id: string;
  to: string;
  body: string;
  from: string;
  paper: PaperTheme;
  isPreset?: boolean;
}

export interface AtmosphereFlags {
  snow: boolean;
  motes: boolean;
  fireflies: boolean;
  flurry: boolean;
  dome: boolean;
  music: boolean;
}

export interface AppState {
  palette: PaletteId;
  autoSymphony: boolean;
  mode: FormationMode;
  arrangement: ArrangementStyle;
  mood: MochiMood;
  glaze: MochiGlaze;
  camera: CameraPreset;
  quality: QualityTier;
  mochiCount: number;
  gather: number; // 0..1
  waveActive: boolean;
  ringGatherActive: boolean;
  elasticity: number; // 15..100
  tempo: number; // 10..100
  bloom: number; // 0..100
  atmosphere: AtmosphereFlags;
  notes: NoteCard[];
  activeNoteIndex: number;
}

export interface PhotoItem {
  id: string;
  name: string;
  dataUrl: string;
}

export const DEFAULT_NOTES: NoteCard[] = [
  {
    id: 'preset-1',
    to: '致特别的你',
    body: '愿你的冬天柔软、明亮，步履从容，所有微光都向你汇聚。',
    from: '✦ 冬日来信',
    paper: 'custard',
    isPreset: true
  },
  {
    id: 'preset-2',
    to: '亲爱的朋友',
    body: '星光落满松枝，暖意映在镜湖，愿你岁末欢愉，来年常安。',
    from: '暖意相伴',
    paper: 'blush',
    isPreset: true
  },
  {
    id: 'preset-3',
    to: '♡ 给此刻打开的你',
    body: '轻点这棵会呼吸的小树，把今天的烦恼交给微风，把好运留在身边。',
    from: 'Yours',
    paper: 'mint',
    isPreset: true
  },
  {
    id: 'preset-4',
    to: '冬至已至',
    body: '在最长的黑夜里，每一盏点亮的小灯都在替我祝你温暖顺遂。',
    from: '✦',
    paper: 'night',
    isPreset: true
  }
];

export const INSPIRE_QUOTES: Array<{ to: string; body: string; from: string }> = [
  {
    to: '致独一无二的你',
    body: '下雪的时候记得许愿，如果雪还没来，就先收下这棵闪闪发光的小树。',
    from: '想念你的人'
  },
  {
    to: '致最好的搭档',
    body: '这一年辛苦啦，愿新的一年灵感不断、万事顺意，天天都有好心情！',
    from: '一起同行'
  },
  {
    to: '亲爱的家人',
    body: '岁末天寒，愿家中常暖、三餐可口、平安喜乐常在左右。',
    from: '爱你们'
  },
  {
    to: '给未来的自己',
    body: '保持热爱与松弛，像这只圆滚滚的小团子一样，随时满血回弹。',
    from: '此刻的我'
  },
  {
    to: '冬日限定快乐',
    body: '愿所有的惊喜都不期而遇，所有的温柔都如约而至。',
    from: '✦ 星光邮差'
  }
];
