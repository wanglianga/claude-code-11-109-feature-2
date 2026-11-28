// 折页工艺校验：非法工艺必须能被识别且不可确认。
// 覆盖：不等半、移动半越界、方向与折缝不匹配、重复命令（同 id）、
// 引用不存在层（标注）、源图替换坐标越界、折序与网格不一致。

import { applyFold, foldGeometry, initialFoldState } from './engine';
import type {
  ArtworkOverrides,
  FoldCommand,
  FoldDirection,
  FoldGrid,
  FoldState,
} from './types';

export interface FoldValidation {
  ok: boolean;
  errors: string[];
}

const VERTICAL_DIRECTIONS: FoldDirection[] = ['right-to-left', 'left-to-right'];
const HORIZONTAL_DIRECTIONS: FoldDirection[] = ['bottom-to-top', 'top-to-bottom'];

/** 单条折令的静态合法性（不依赖当前状态的部分） */
export function validateCommandShape(cmd: FoldCommand, seenIds: Set<string>): string[] {
  const errors: string[] = [];
  if (!cmd.id || typeof cmd.id !== 'string') {
    errors.push('折令缺少稳定 id');
  } else if (seenIds.has(cmd.id)) {
    errors.push(`重复命令：折令 id「${cmd.id}」已存在，不能重复加入`);
  }
  const vertical = VERTICAL_DIRECTIONS.includes(cmd.direction);
  const horizontal = HORIZONTAL_DIRECTIONS.includes(cmd.direction);
  if (!vertical && !horizontal) {
    errors.push(`未知折叠方向：${cmd.direction}`);
  } else if (
    (cmd.orientation === 'vertical' && !vertical) ||
    (cmd.orientation === 'horizontal' && !horizontal)
  ) {
    errors.push(`折缝方向（${cmd.orientation}）与移动方向（${cmd.direction}）不匹配`);
  }
  return errors;
}

/** 在当前状态上试折一条命令，捕获不等半 / 越界等几何非法项；不改变原状态 */
export function validateCommandAgainstState(state: FoldState, cmd: FoldCommand): string[] {
  try {
    foldGeometry(state.rect, cmd);
    applyFold(state, cmd);
  } catch (err) {
    return [err instanceof Error ? err.message : String(err)];
  }
  return [];
}

/** 校验整段折序：从初始态逐条试折，任一非法即汇总返回 */
export function validateFoldSequence(grid: FoldGrid, folds: FoldCommand[]): FoldValidation {
  const errors: string[] = [];
  if (grid.cols <= 0 || grid.rows <= 0) {
    errors.push(`非法网格 ${grid.cols}×${grid.rows}`);
    return { ok: false, errors };
  }

  const seenIds = new Set<string>();
  let state: FoldState;
  try {
    state = initialFoldState(grid);
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }

  folds.forEach((cmd, index) => {
    const shapeErrors = validateCommandShape(cmd, seenIds);
    if (shapeErrors.length > 0) {
      shapeErrors.forEach((e) => errors.push(`第 ${index + 1} 折：${e}`));
      // 形状已非法则不继续试折，避免连带误报
      return;
    }
    seenIds.add(cmd.id);
    try {
      state = applyFold(state, cmd);
    } catch (err) {
      errors.push(`第 ${index + 1} 折：${err instanceof Error ? err.message : String(err)}`);
    }
  });

  return { ok: errors.length === 0, errors };
}

/** 校验源图替换坐标都在网格内 */
export function validateArtwork(grid: FoldGrid, artwork: ArtworkOverrides): FoldValidation {
  const errors: string[] = [];
  Object.keys(artwork).forEach((key) => {
    const [gx, gy] = key.split(',').map(Number);
    if (
      !Number.isInteger(gx) || !Number.isInteger(gy) ||
      gx < 0 || gx >= grid.cols || gy < 0 || gy >= grid.rows
    ) {
      errors.push(`源图替换坐标 (${key}) 超出 ${grid.cols}×${grid.rows} 网格范围`);
    }
  });
  return { ok: errors.length === 0, errors };
}

/** 校验标注引用的层片仍存在于网格（格数不变则 pieceId 恒为 "gx-gy"） */
export function validateAnnotationRefs(
  grid: FoldGrid,
  annotationPieceIds: string[],
): FoldValidation {
  const errors: string[] = [];
  const valid = new Set<string>();
  for (let gy = 0; gy < grid.rows; gy += 1) {
    for (let gx = 0; gx < grid.cols; gx += 1) {
      valid.add(`${gx}-${gy}`);
    }
  }
  annotationPieceIds.forEach((id) => {
    if (!valid.has(id)) {
      errors.push(`标注引用了不存在的层：${id}`);
    }
  });
  return { ok: errors.length === 0, errors };
}

/** 工艺确认前的总校验：折序、图稿、标注引用全部合法才允许确认 */
export function validateFoldCraft(input: {
  grid: FoldGrid;
  annotationPieceIds: string[];
  artwork: ArtworkOverrides;
  folds: FoldCommand[];
}): FoldValidation {
  const seq = validateFoldSequence(input.grid, input.folds);
  const art = validateArtwork(input.grid, input.artwork);
  const refs = validateAnnotationRefs(input.grid, input.annotationPieceIds);
  const errors = [...seq.errors, ...art.errors, ...refs.errors];
  return { ok: errors.length === 0, errors };
}
