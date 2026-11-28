// 自定义折页校样：随题虚构网格协议的领域类型
// 仅模拟“等半对折”这一种受限工艺，不宣称模拟任意折纸。

/** 纸面方向：正面 / 背面 */
export type FoldSide = 'front' | 'back';

/** 单元格四角标识（按源纸正面俯视时的几何角，左上起顺时针） */
export type Corner = 'TL' | 'TR' | 'BR' | 'BL';

export const CORNERS: readonly Corner[] = ['TL', 'TR', 'BR', 'BL'];

export const CORNER_NAMES: Record<Corner, string> = {
  TL: '左上',
  TR: '右上',
  BR: '右下',
  BL: '左下',
};

export const SIDE_NAMES: Record<FoldSide, string> = {
  front: '正面',
  back: '背面',
};

/** 折缝方向：竖折（沿竖直边，左右对折）/ 横折（沿水平边，上下对折） */
export type FoldOrientation = 'vertical' | 'horizontal';

/**
 * 移动半方向：
 * - right-to-left：右半折到左半上（竖折）
 * - left-to-right：左半折到右半上（竖折）
 * - bottom-to-top：下半折到上半上（横折）
 * - top-to-bottom：上半折到下半上（横折）
 */
export type FoldDirection =
  | 'right-to-left'
  | 'left-to-right'
  | 'bottom-to-top'
  | 'top-to-bottom';

/** 一条折叠命令（折序中的一步） */
export interface FoldCommand {
  /** 稳定身份，重复 id 即“重复命令”，必须拒绝 */
  id: string;
  /** 折序序号（从 0 起），由命令在数组中的位置决定 */
  order: number;
  orientation: FoldOrientation;
  direction: FoldDirection;
}

/** 网格规格：初始矩形纸由 cols × rows 个等大格组成 */
export interface FoldGrid {
  cols: number;
  rows: number;
}

/** 某一格某一面的四角标记文字（可被源图替换覆盖） */
export type CornerLabels = Record<Corner, string>;

/** 单格图稿：正背各一套四角标记；缺省由网格坐标自动生成 */
export interface CellArtwork {
  front?: Partial<CornerLabels>;
  back?: Partial<CornerLabels>;
}

/** 以 "gx,gy" 为键的源图替换表 */
export type ArtworkOverrides = Record<string, CellArtwork>;

/**
 * 一个层片（一张移动后的格面）。
 * 同一物理格的正、背两面共享 origin 与 transform，靠 side 区分。
 */
export interface FoldPiece {
  /** 稳定身份：`${gx}-${gy}`，始终指向源纸某一格 */
  pieceId: string;
  /** 源纸格坐标（始终是初始网格坐标，不随折叠改变） */
  origin: { gx: number; gy: number };
  /** 当前朝上的面（移动一次正背互换一次） */
  side: FoldSide;
  /** 累计坐标/朝向变换（相对源纸） */
  transform: FoldTransform;
}

/** 累计变换：rx/ry 为反射奇偶，swap 为正背互换奇偶 */
export interface FoldTransform {
  /** 竖折反射次数奇偶（水平镜像） */
  rx: boolean;
  /** 横折反射次数奇偶（垂直镜像） */
  ry: boolean;
  /** 正背互换次数奇偶 */
  swap: boolean;
}

/** 一个占用格位置上的纸叠，pieceId 序列自顶向下，index 0 为最上层 */
export interface FoldStack {
  /** 该纸叠当前在（收缩后）占用矩形中的格坐标 */
  x: number;
  y: number;
  /** 自顶向下的层片 id */
  pieceIds: string[];
}

/** 折叠过程中占用矩形（始终是源纸坐标系内的整数格矩形） */
export interface OccupiedRect {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

/** 一步折叠后的完整前向状态 */
export interface FoldState {
  grid: FoldGrid;
  /** 已执行的折令数 */
  step: number;
  /** 当前占用矩形 */
  rect: OccupiedRect;
  /** 每个占用格一叠，键为 "x,y" */
  stacks: Record<string, FoldStack>;
  /** pieceId -> 层片（含累计变换与当前朝向） */
  pieces: Record<string, FoldPiece>;
}

/** 查看某个面时逆推/前向得到的来源信息 */
export interface FaceTrace {
  /** 所在纸叠位置（末态通常只有一格） */
  stackX: number;
  stackY: number;
  /** 层索引，0 为最上层 */
  layerIndex: number;
  /** 该面所属层片 */
  pieceId: string;
  /** 源纸格坐标 */
  origin: { gx: number; gy: number };
  /** 该面是源格的正面还是背面 */
  side: FoldSide;
  /** 累计变换（决定文字是否倒置/镜像，不做纠正） */
  transform: FoldTransform;
  /**
   * 当前显示位四角 -> 源格角标记。
   * 键为当前面俯视看到的角，值为该角来自源格的哪个角（取标记用）。
   */
  cornerSources: Record<Corner, Corner>;
}

/** 求值计数器：把“以一个面检查一步为一次求值”显性化，便于核对题面算例 */
export interface EvalCounter {
  evaluations: number;
  /** 记录每次求值对应的步骤与面，测试可断言 */
  log: Array<{ step: number; pieceId: string }>;
}

/** 标注：在某个层片面上做的人工标记，折叠变更后可能来源待核 */
export type AnnotationStatus = 'ok' | 'source-stale';

export interface FoldAnnotation {
  id: string;
  /** 引用的层片 */
  pieceId: string;
  /** 创建时的层索引快照（仅用于展示，逆推以当前折序为准） */
  layerIndexAtCreation: number;
  /** 创建时折令数；与当前不一致则来源待核 */
  foldStepAtCreation: number;
  /** 创建时折序指纹（grid + 折令），改任一步即不匹配 */
  foldFingerprintAtCreation: string;
  text: string;
  status: AnnotationStatus;
  createdAt: number;
}

/** 折页工艺确认状态（与拼版校样的 proofStatus 相互独立） */
export type FoldStatus = 'draft' | 'confirmed';

/** 工程文档中的折页区段 */
export interface FoldDocument {
  grid: FoldGrid;
  /** 折令序列（order 即数组下标） */
  folds: FoldCommand[];
  /** 源图四角标记替换 */
  artwork: ArtworkOverrides;
  annotations: FoldAnnotation[];
  status: FoldStatus;
  /** 确认时的折序+图稿指纹；改折令/换源图后回到草稿 */
  confirmedFingerprint: string | null;
  schemaVersion: number;
}

export const FOLD_SCHEMA_VERSION = 1;
