// 前向折叠引擎：逐步执行受限的“等半对折”网格协议。
// 规则（随题虚构，不模拟任意折纸）：
// - 每步沿当前占用矩形网格边，把右半折到左半 / 左半折到右半 / 下半折到上半 / 上半折到下半；
// - 两半必须等宽/等高（等半），移动半反射后必须落在固定半内，不得越界；
// - 竖折对源纸坐标作 x -> 2c - x，横折作 y -> 2c - y（c 为半整数折缝）；
// - 移动面正背互换；同位置移动纸叠先反转上下层序，再整体压到固定纸叠之上；
// - 四角标记随坐标变换，不另把文字纠正为正向。

import type {
  Corner,
  FoldCommand,
  FoldDirection,
  FoldGrid,
  FoldPiece,
  FoldSide,
  FoldStack,
  FoldState,
  FoldTransform,
  OccupiedRect,
} from './types';

export function stackKey(x: number, y: number): string {
  return `${x},${y}`;
}

const IDENTITY_TRANSFORM: FoldTransform = { rx: false, ry: false, swap: false };

/** 初始状态：每个格一叠、每层一片，正面朝上，无任何变换 */
export function initialFoldState(grid: FoldGrid): FoldState {
  if (!Number.isInteger(grid.cols) || !Number.isInteger(grid.rows) ||
      grid.cols <= 0 || grid.rows <= 0) {
    throw new Error(`非法网格规格：${grid.cols}×${grid.rows}，行列都必须是正整数`);
  }
  const stacks: Record<string, FoldStack> = {};
  const pieces: Record<string, FoldPiece> = {};
  for (let gy = 0; gy < grid.rows; gy += 1) {
    for (let gx = 0; gx < grid.cols; gx += 1) {
      const pieceId = `${gx}-${gy}`;
      stacks[stackKey(gx, gy)] = { x: gx, y: gy, pieceIds: [pieceId] };
      pieces[pieceId] = {
        pieceId,
        origin: { gx, gy },
        side: 'front',
        transform: { ...IDENTITY_TRANSFORM },
      };
    }
  }
  const rect: OccupiedRect = { xMin: 0, yMin: 0, xMax: grid.cols - 1, yMax: grid.rows - 1 };
  return { grid, step: 0, rect, stacks, pieces };
}

function isVertical(direction: FoldDirection): boolean {
  return direction === 'right-to-left' || direction === 'left-to-right';
}

function flipSide(side: FoldSide): FoldSide {
  return side === 'front' ? 'back' : 'front';
}

/**
 * 计算一步折叠的几何参数。
 * 单元格中心用整数坐标，折缝在两列/行之间，故为半整数 c = mid - 0.5，
 * 反射公式 x' = 2c - x = 2mid - 1 - x。
 */
export interface FoldGeometry {
  vertical: boolean;
  /** 折缝（半整数） */
  crease: number;
  fixedMin: number;
  fixedMax: number;
  movingMin: number;
  movingMax: number;
  /** 反射后的坐标 */
  reflect: (coord: number) => number;
}

export function foldGeometry(rect: OccupiedRect, cmd: FoldCommand): FoldGeometry {
  const vertical = isVertical(cmd.direction);
  if (vertical && cmd.direction === 'bottom-to-top') {
    throw new Error('竖折命令不能使用横向方向');
  }
  if (vertical) {
    const width = rect.xMax - rect.xMin + 1;
    if (width % 2 !== 0) {
      throw new Error(`竖折要求当前占用宽度为偶数（等半），当前宽度 ${width} 为奇数`);
    }
    const mid = rect.xMin + width / 2;
    const crease = mid - 0.5;
    const rtl = cmd.direction === 'right-to-left';
    const fixedMin = rtl ? rect.xMin : mid;
    const fixedMax = rtl ? mid - 1 : rect.xMax;
    const movingMin = rtl ? mid : rect.xMin;
    const movingMax = rtl ? rect.xMax : mid - 1;
    return {
      vertical: true,
      crease,
      fixedMin,
      fixedMax,
      movingMin,
      movingMax,
      reflect: (x) => 2 * crease - x,
    };
  }

  const height = rect.yMax - rect.yMin + 1;
  if (height % 2 !== 0) {
    throw new Error(`横折要求当前占用高度为偶数（等半），当前高度 ${height} 为奇数`);
  }
  const mid = rect.yMin + height / 2;
  const crease = mid - 0.5;
  const btt = cmd.direction === 'bottom-to-top';
  const fixedMin = btt ? rect.yMin : mid;
  const fixedMax = btt ? mid - 1 : rect.yMax;
  const movingMin = btt ? mid : rect.yMin;
  const movingMax = btt ? rect.yMax : mid - 1;
  return {
    vertical: false,
    crease,
    fixedMin,
    fixedMax,
    movingMin,
    movingMax,
    reflect: (y) => 2 * crease - y,
  };
}

/** 执行一步折叠，返回新状态（不可变更新）；非法工艺抛错 */
export function applyFold(prev: FoldState, cmd: FoldCommand): FoldState {
  const geo = foldGeometry(prev.rect, cmd);
  const pieces: Record<string, FoldPiece> = Object.fromEntries(
    Object.entries(prev.pieces).map(([id, p]) => [id, { ...p, transform: { ...p.transform } }]),
  );
  const stacks: Record<string, FoldStack> = {};

  // 先复制固定半纸叠（保持原层序、原变换）
  Object.values(prev.stacks).forEach((stack) => {
    const inFixed = geo.vertical
      ? stack.x >= geo.fixedMin && stack.x <= geo.fixedMax
      : stack.y >= geo.fixedMin && stack.y <= geo.fixedMax;
    if (inFixed) {
      stacks[stackKey(stack.x, stack.y)] = { ...stack, pieceIds: [...stack.pieceIds] };
    }
  });

  // 再处理移动半：反射坐标、正背互换、累计变换，纸叠反转层序后压到固定叠之上
  Object.values(prev.stacks).forEach((stack) => {
    const inMoving = geo.vertical
      ? stack.x >= geo.movingMin && stack.x <= geo.movingMax
      : stack.y >= geo.movingMin && stack.y <= geo.movingMax;
    if (!inMoving) return;

    const nx = geo.vertical ? Math.round(geo.reflect(stack.x)) : stack.x;
    const ny = geo.vertical ? stack.y : Math.round(geo.reflect(stack.y));

    // 移动半不得超出固定半：竖折只校验反射后的 x，横折只校验反射后的 y
    const outOfFixed = geo.vertical
      ? nx < geo.fixedMin || nx > geo.fixedMax
      : ny < geo.fixedMin || ny > geo.fixedMax;
    if (outOfFixed) {
      throw new Error('移动半反射后超出固定半范围，非法工艺');
    }

    // 每片：正背互换 + 累计一次反射
    stack.pieceIds.forEach((pieceId) => {
      const piece = pieces[pieceId];
      piece.side = flipSide(piece.side);
      if (geo.vertical) piece.transform.rx = !piece.transform.rx;
      else piece.transform.ry = !piece.transform.ry;
      piece.transform.swap = !piece.transform.swap;
    });

    // 移动纸叠先反转上下层序，再整体压到固定纸叠之上（index 0 为最上层，故前置）
    const movedOnTop = [...stack.pieceIds].reverse();
    const targetKey = stackKey(nx, ny);
    const fixedStack = stacks[targetKey];
    if (!fixedStack) {
      // 理论上不会发生：等半反射必有对应固定叠；防御性校验
      throw new Error('反射目标缺少固定纸叠，工艺结构异常');
    }
    fixedStack.pieceIds = [...movedOnTop, ...fixedStack.pieceIds];
  });

  const rect: OccupiedRect = geo.vertical
    ? { ...prev.rect, xMin: geo.fixedMin, xMax: geo.fixedMax }
    : { ...prev.rect, yMin: geo.fixedMin, yMax: geo.fixedMax };

  return { ...prev, step: prev.step + 1, rect, stacks, pieces };
}

/** 依次执行整段折序，返回每一步后的状态（含初始状态，长度 = folds.length + 1） */
export function simulate(grid: FoldGrid, folds: FoldCommand[]): FoldState[] {
  const states: FoldState[] = [initialFoldState(grid)];
  folds.forEach((cmd) => {
    states.push(applyFold(states[states.length - 1], cmd));
  });
  return states;
}

/** 末态便捷取值 */
export function finalState(grid: FoldGrid, folds: FoldCommand[]): FoldState {
  return simulate(grid, folds)[folds.length];
}

function cornerFromSigns(u: 1 | -1, v: 1 | -1): Corner {
  if (u === -1 && v === -1) return 'TL';
  if (u === 1 && v === -1) return 'TR';
  if (u === 1 && v === 1) return 'BR';
  return 'BL';
}

function signsOfCorner(corner: Corner): { u: 1 | -1; v: 1 | -1 } {
  switch (corner) {
    case 'TL': return { u: -1, v: -1 };
    case 'TR': return { u: 1, v: -1 };
    case 'BR': return { u: 1, v: 1 };
    case 'BL': return { u: -1, v: 1 };
  }
}

/**
 * 当前显示位四角 -> 源格物理角。
 * 累计水平/垂直反射各做一次符号翻转；与当前查看的是正面还是背面无关，
 * 因为正背互换已计入 rx/ry 奇偶。
 */
export function cornerSources(transform: FoldTransform): Record<Corner, Corner> {
  const result = {} as Record<Corner, Corner>;
  (['TL', 'TR', 'BR', 'BL'] as Corner[]).forEach((display) => {
    const { u: du, v: dv } = signsOfCorner(display);
    const su = (transform.rx ? ((-du) as 1 | -1) : du);
    const sv = (transform.ry ? ((-dv) as 1 | -1) : dv);
    result[display] = cornerFromSigns(su, sv);
  });
  return result;
}

/** 末态占用格（协议折叠到最后只剩一个格位置时返回该位置） */
export function singleStackKey(state: FoldState): string {
  const keys = Object.keys(state.stacks);
  if (keys.length !== 1) {
    throw new Error(`当前有 ${keys.length} 个占用格，尚未折叠到单一纸叠`);
  }
  return keys[0];
}

/**
 * 翻看某层片朝下的另一面：绕该格下边做一次翻面，
 * 即再叠加一次垂直反射（ry 翻转）并互换正背（swap 翻转、side 切换）。
 * 用于让每个物理格的正、背两个面都可被查看（32 面全部可访问）。
 */
export function viewUnderside(piece: FoldPiece): FoldPiece {
  return {
    ...piece,
    side: piece.side === 'front' ? 'back' : 'front',
    transform: {
      ...piece.transform,
      ry: !piece.transform.ry,
      swap: !piece.transform.swap,
    },
  };
}
