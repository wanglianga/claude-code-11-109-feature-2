// 折页状态的纯函数助手：所有折页变更都在此收口，
// 统一处理折序指纹、标注“来源待核”、工艺确认回退与非法拦截。
// 不依赖 React，可单测。

import { finalState } from '../domain/folding/engine';
import { foldFingerprint } from '../domain/folding/artwork';
import {
  validateCommandAgainstState,
  validateFoldCraft,
} from '../domain/folding/validate';
import type {
  Corner,
  FoldAnnotation,
  FoldCommand,
  FoldDirection,
  FoldDocument,
  FoldGrid,
  FoldOrientation,
} from '../domain/folding/types';
import { FOLD_SCHEMA_VERSION } from '../domain/folding/types';
import { createId } from '../utils/id';

/** 题面标准 4×4 折序：右折左、下折上，再各同向等半折一次 */
export function standardFolds4x4(): FoldCommand[] {
  const spec: Array<[FoldOrientation, FoldDirection]> = [
    ['vertical', 'right-to-left'],
    ['horizontal', 'bottom-to-top'],
    ['vertical', 'right-to-left'],
    ['horizontal', 'bottom-to-top'],
  ];
  return spec.map(([orientation, direction], i) => ({
    id: createId('fold'),
    order: i,
    orientation,
    direction,
  }));
}

/** 新建折页区段，默认 4×4 + 标准四道折，便于首屏直接看到 16 层 32 面 */
export function createFoldDocument(grid: FoldGrid = { cols: 4, rows: 4 }): FoldDocument {
  const folds = grid.cols === 4 && grid.rows === 4 ? standardFolds4x4() : [];
  const doc: FoldDocument = {
    grid,
    folds,
    artwork: {},
    annotations: [],
    status: 'draft',
    confirmedFingerprint: null,
    schemaVersion: FOLD_SCHEMA_VERSION,
  };
  return doc;
}

/** 兼容旧工程：缺少 fold 区段时补默认值 */
export function ensureFoldDocument(input: Partial<FoldDocument> | undefined): FoldDocument {
  if (!input || !input.grid) return createFoldDocument();
  return {
    grid: input.grid,
    folds: Array.isArray(input.folds) ? input.folds : [],
    artwork: input.artwork ?? {},
    annotations: Array.isArray(input.annotations) ? input.annotations : [],
    status: input.status === 'confirmed' ? 'confirmed' : 'draft',
    confirmedFingerprint: input.confirmedFingerprint ?? null,
    schemaVersion: input.schemaVersion ?? FOLD_SCHEMA_VERSION,
  };
}

function currentFingerprint(fold: FoldDocument): string {
  return foldFingerprint(fold.grid, fold.folds, fold.artwork);
}

/**
 * 任何折令/网格/源图变更的统一收口：
 * - 工艺确认态一律退回草稿（旧确认指纹清空，旧导出仍保留当时工艺）；
 * - 按最新折序指纹刷新标注状态：指纹不匹配即“来源待核”。
 */
function touch(base: FoldDocument, patch: Partial<FoldDocument>): FoldDocument {
  const next: FoldDocument = {
    ...base,
    ...patch,
    status: 'draft',
    confirmedFingerprint: null,
  };
  const fp = currentFingerprint(next);
  next.annotations = next.annotations.map((a) =>
    refreshAnnotation(a, fp),
  );
  return next;
}

function refreshAnnotation(a: FoldAnnotation, fp: string): FoldAnnotation {
  return {
    ...a,
    status: a.foldFingerprintAtCreation === fp ? 'ok' : 'source-stale',
  };
}

export interface FoldMutation {
  fold: FoldDocument;
  /** 被拦截时的中文原因；null 表示已接受 */
  error: string | null;
}

/** 追加一道折令：先做静态+几何校验，非法则拒绝且不改动状态 */
export function addFold(
  base: FoldDocument,
  orientation: FoldOrientation,
  direction: FoldDirection,
): FoldMutation {
  const state = finalState(base.grid, base.folds);
  const candidate: FoldCommand = {
    id: createId('fold'),
    order: base.folds.length,
    orientation,
    direction,
  };
  const errors = validateCommandAgainstState(state, candidate);
  if (errors.length > 0) {
    return { fold: base, error: `非法工艺，已拒绝：${errors.join('；')}` };
  }
  const folds = [...base.folds, candidate].map((f, i) => ({ ...f, order: i }));
  return { fold: touch(base, { folds }), error: null };
}

/** 撤销指定折令（按 id），其后折令顺序号重排 */
export function removeFold(base: FoldDocument, foldId: string): FoldDocument {
  const folds = base.folds
    .filter((f) => f.id !== foldId)
    .map((f, i) => ({ ...f, order: i }));
  return touch(base, { folds });
}

/** 清空全部折令 */
export function resetFolds(base: FoldDocument): FoldDocument {
  return touch(base, { folds: [] });
}

/** 更换网格：网格一变，旧折令不再适用；标注对象保留但一律标记来源待核 */
export function setFoldGrid(base: FoldDocument, grid: FoldGrid): FoldDocument {
  if (grid.cols === base.grid.cols && grid.rows === base.grid.rows) return base;
  if (!Number.isInteger(grid.cols) || !Number.isInteger(grid.rows) ||
      grid.cols <= 0 || grid.rows <= 0) {
    return base;
  }
  const fresh = createFoldDocument(grid);
  const fp = currentFingerprint(fresh);
  return {
    ...fresh,
    // 旧标注引用的层片身份在新网格下待核，需人工复核后才能重新确认
    annotations: base.annotations.map((a) => refreshAnnotation(a, fp)),
    status: 'draft',
    confirmedFingerprint: null,
  };
}

/** 替换/编辑某格某面某角的源图标记（空字符串视为清除覆盖，回到默认标记） */
export function setArtworkLabel(
  base: FoldDocument,
  gx: number,
  gy: number,
  side: 'front' | 'back',
  corner: Corner,
  text: string,
): FoldDocument {
  const key = `${gx},${gy}`;
  const existing = base.artwork[key] ?? { front: {}, back: {} };
  const sidePatch = { ...(existing[side] ?? {}) };
  if (text.trim() === '') {
    delete sidePatch[corner];
  } else {
    sidePatch[corner] = text;
  }
  const cell = { ...existing, [side]: sidePatch };
  const artwork = { ...base.artwork, [key]: cell };
  return touch(base, { artwork });
}

/** 新增标注：引用层片必须存在，且记录创建时层索引、折令数与折序指纹 */
export function addAnnotation(
  base: FoldDocument,
  pieceId: string,
  text: string,
): FoldMutation {
  const state = finalState(base.grid, base.folds);
  if (!state.pieces[pieceId]) {
    return { fold: base, error: `引用了不存在的层：${pieceId}，不能添加标注` };
  }
  let layerIndexAtCreation = -1;
  Object.values(state.stacks).forEach((stack) => {
    const idx = stack.pieceIds.indexOf(pieceId);
    if (idx >= 0) layerIndexAtCreation = idx;
  });
  const fp = currentFingerprint(base);
  const annotation: FoldAnnotation = {
    id: createId('ann'),
    pieceId,
    layerIndexAtCreation,
    foldStepAtCreation: base.folds.length,
    foldFingerprintAtCreation: fp,
    text,
    status: 'ok',
    createdAt: Date.now(),
  };
  return { fold: { ...base, annotations: [...base.annotations, annotation] }, error: null };
}

export function removeAnnotation(base: FoldDocument, annotationId: string): FoldDocument {
  return {
    ...base,
    annotations: base.annotations.filter((a) => a.id !== annotationId),
  };
}

/** 人工复核后把来源待核的标注重新确认（按当前折序重盖指纹） */
export function reverifyAnnotation(base: FoldDocument, annotationId: string): FoldDocument {
  const fp = currentFingerprint(base);
  const state = finalState(base.grid, base.folds);
  let layerIndex = -1;
  Object.values(state.stacks).forEach((stack) => {
    const idx = stack.pieceIds.indexOf(
      base.annotations.find((a) => a.id === annotationId)?.pieceId ?? '',
    );
    if (idx >= 0) layerIndex = idx;
  });
  return {
    ...base,
    annotations: base.annotations.map((a) =>
      a.id === annotationId
        ? {
            ...a,
            status: 'ok',
            foldFingerprintAtCreation: fp,
            foldStepAtCreation: base.folds.length,
            layerIndexAtCreation: layerIndex >= 0 ? layerIndex : a.layerIndexAtCreation,
          }
        : a,
    ),
  };
}

/** 工艺确认：折序/图稿/标注引用全合法且至少一道折，才允许确认 */
export function confirmFoldCraft(base: FoldDocument): FoldMutation {
  if (base.folds.length === 0) {
    return { fold: base, error: '尚未添加任何折叠，不能确认工艺' };
  }
  const result = validateFoldCraft({
    grid: base.grid,
    folds: base.folds,
    artwork: base.artwork,
    annotationPieceIds: base.annotations.map((a) => a.pieceId),
  });
  if (!result.ok) {
    return { fold: base, error: `非法工艺不可确认：${result.errors.join('；')}` };
  }
  const fp = currentFingerprint(base);
  return {
    fold: {
      ...base,
      status: 'confirmed',
      confirmedFingerprint: fp,
      annotations: base.annotations.map((a) => refreshAnnotation(a, fp)),
    },
    error: null,
  };
}
