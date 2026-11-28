// 逆推来源与求值计数。
// 两种求值组织都给出完全相同的源格、面向与四角，差别只在“算了多少没人看的面”：
// - 提前（eager）：逐步算完全部坐标朝向并保存，查看直接读取，但把没人看的面也算了；
// - 延后（lazy）：只保存折序与层数，查看某面时才凭折序逆推来源，首次少算，但要反推层序，
//   反复查看同一面会重新求值（不缓存）。
// 题面算例：4×4 双面纸 4 道折，末态 16 层 32 面，全量 32×4=128 次；只看 3 面逆推 3×4=12 次。

import { cornerSources, foldGeometry, initialFoldState, singleStackKey } from './engine';
import type {
  EvalCounter,
  FoldCommand,
  FoldGrid,
  FoldSide,
  FoldState,
  FoldTransform,
  FaceTrace,
  OccupiedRect,
  Corner,
} from './types';

export function createEvalCounter(): EvalCounter {
  return { evaluations: 0, log: [] };
}

/** 一个面在某一步上的检查记一次求值 */
function record(counter: EvalCounter | undefined, step: number, pieceId: string): void {
  if (!counter) return;
  counter.evaluations += 1;
  counter.log.push({ step, pieceId });
}

/** 全部逻辑面：每个物理格正、背各一面（4×4 -> 32 面） */
export function allFaces(state: FoldState): Array<{ pieceId: string; side: FoldSide }> {
  const faces: Array<{ pieceId: string; side: FoldSide }> = [];
  Object.keys(state.pieces)
    .sort()
    .forEach((pieceId) => {
      faces.push({ pieceId, side: 'front' });
      faces.push({ pieceId, side: 'back' });
    });
  return faces;
}

/** 只走矩形几何（不含任何面），得到每一步后的占用矩形，供逆推定位，不计面求值 */
function rectProgression(grid: FoldGrid, folds: FoldCommand[]): OccupiedRect[] {
  const rects: OccupiedRect[] = [initialFoldState(grid).rect];
  folds.forEach((cmd) => {
    const prev = rects[rects.length - 1];
    const geo = foldGeometry(prev, cmd);
    rects.push(
      geo.vertical
        ? { ...prev, xMin: geo.fixedMin, xMax: geo.fixedMax }
        : { ...prev, yMin: geo.fixedMin, yMax: geo.fixedMax },
    );
  });
  return rects;
}

export interface ReverseTraceResult {
  origin: { gx: number; gy: number };
  side: FoldSide;
  transform: FoldTransform;
  cornerSources: Record<Corner, Corner>;
  /** 该面在回溯中经过移动半的次数（= 正背互换次数） */
  moveCount: number;
}

/**
 * 纯逆推：只凭折序与末态层索引，反推该层来自哪个源格、当前是正还是背、四角如何对应。
 * 不读取前向保存的 pieces 表，因此可与前向结果交叉核对。
 * 每回溯一道折令记一次求值，故查看一个面的成本 = 折令数。
 */
export function reverseTrace(
  grid: FoldGrid,
  folds: FoldCommand[],
  finalLayerIndex: number,
  counter?: EvalCounter,
): ReverseTraceResult {
  const n = folds.length;
  const rects = rectProgression(grid, folds);
  const lastRect = rects[n];
  // 末态为单一纸叠，其坐标即固定半一角
  let cx = lastRect.xMin;
  let cy = lastRect.yMin;
  let layer = finalLayerIndex;

  const transform: FoldTransform = { rx: false, ry: false, swap: false };
  let moveCount = 0;

  for (let k = n - 1; k >= 0; k -= 1) {
    const cmd = folds[k];
    const geo = foldGeometry(rects[k], cmd);
    record(counter, k + 1, `layer-${finalLayerIndex}`);
    // 合并后纸叠 = 移动半（反转后压在上）+ 固定半，各占 2^k 层；index 0 为最上层
    const halfSize = 2 ** k;
    if (layer >= halfSize) {
      // 来自固定半（下层）：仅还原其在固定叠内的层序，坐标、朝向不变
      layer = layer - halfSize;
      continue;
    }
    // 来自移动半（上层）：movedOnTop 是移动叠的逆序，先还原原层序，再反射坐标、翻面
    const movedIndex = layer;
    layer = halfSize - 1 - movedIndex;
    if (geo.vertical) {
      cx = Math.round(geo.reflect(cx));
      transform.rx = !transform.rx;
    } else {
      cy = Math.round(geo.reflect(cy));
      transform.ry = !transform.ry;
    }
    transform.swap = !transform.swap;
    moveCount += 1;
  }

  const side: FoldSide = moveCount % 2 === 0 ? 'front' : 'back';
  return {
    origin: { gx: cx, gy: cy },
    side,
    transform,
    cornerSources: cornerSources(transform),
    moveCount,
  };
}

/** 前向保存态下直接读取某层片的来源（提前求值的读取路径） */
export function traceFace(
  state: FoldState,
  pieceId: string,
  side: FoldSide,
  counter?: EvalCounter,
): FaceTrace {
  const piece = state.pieces[pieceId];
  if (!piece) throw new Error(`引用了不存在的层片：${pieceId}`);

  const key = singleStackKey(state);
  const stack = state.stacks[key];
  const layerIndex = stack.pieceIds.indexOf(pieceId);
  if (layerIndex < 0) throw new Error(`层片 ${pieceId} 不在末态纸叠中，层序反推失败`);
  const [sx, sy] = key.split(',').map(Number);

  for (let step = state.step; step >= 1; step -= 1) {
    record(counter, step, pieceId);
  }

  return {
    stackX: sx,
    stackY: sy,
    layerIndex,
    pieceId,
    origin: { ...piece.origin },
    side,
    transform: { ...piece.transform },
    cornerSources: cornerSources(piece.transform),
  };
}

/** 提前求值：把全部面在每一道折令上都算一遍并保存，返回求值次数 */
export function eagerEvaluate(state: FoldState, counter?: EvalCounter): number {
  const c = counter ?? createEvalCounter();
  const faces = allFaces(state);
  for (let step = 1; step <= state.step; step += 1) {
    faces.forEach(({ pieceId }) => record(c, step, pieceId));
  }
  return c.evaluations;
}

/** 延后求值：仅对实际查看的若干面逆推，每面成本为折令数；反复查看会重新求值 */
export function lazyEvaluate(
  grid: FoldGrid,
  folds: FoldCommand[],
  viewedLayerIndexes: number[],
  counter?: EvalCounter,
): ReverseTraceResult[] {
  const c = counter ?? createEvalCounter();
  return viewedLayerIndexes.map((layerIndex) => reverseTrace(grid, folds, layerIndex, c));
}

/** 按层索引取该层当前朝上的面（前向态） */
export function faceAtLayer(state: FoldState, layerIndex: number): {
  pieceId: string;
  side: FoldSide;
} {
  const key = singleStackKey(state);
  const pieceId = state.stacks[key].pieceIds[layerIndex];
  if (!pieceId) throw new Error(`引用了不存在的层索引：${layerIndex}`);
  return { pieceId, side: state.pieces[pieceId].side };
}
