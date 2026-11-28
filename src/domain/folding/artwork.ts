// 四角标记图稿：默认按网格坐标生成，允许用“源图替换”覆盖；
// 标记随坐标变换（倒置/镜像由 transform 决定），本模块只负责取文字，不纠正方向。

import { cornerSources } from './engine';
import type {
  ArtworkOverrides,
  CellArtwork,
  Corner,
  CornerLabels,
  FoldGrid,
  FoldPiece,
  FoldSide,
  FoldTransform,
} from './types';
import { CORNERS } from './types';

export function cellKey(gx: number, gy: number): string {
  return `${gx},${gy}`;
}

/** 默认四角标记：角名 + 源格坐标，正面与背面用不同前缀区分 */
export function defaultLabels(gx: number, gy: number, side: FoldSide): CornerLabels {
  const tag = side === 'front' ? '正' : '背';
  const base = {
    TL: `${tag}(${gx},${gy})左上`,
    TR: `${tag}(${gx},${gy})右上`,
    BR: `${tag}(${gx},${gy})右下`,
    BL: `${tag}(${gx},${gy})左下`,
  } as CornerLabels;
  return base;
}

/** 解析某格某一面的完整四角标记（默认值 + 覆盖值合并） */
export function resolveLabels(
  artwork: ArtworkOverrides,
  gx: number,
  gy: number,
  side: FoldSide,
): CornerLabels {
  const base = defaultLabels(gx, gy, side);
  const override: CellArtwork | undefined = artwork[cellKey(gx, gy)];
  const patch = override ? override[side] : undefined;
  if (!patch) return base;
  const merged = { ...base };
  CORNERS.forEach((c) => {
    const v = patch[c];
    if (typeof v === 'string' && v.trim() !== '') merged[c] = v;
  });
  return merged;
}

/**
 * 取某个层片当前朝上的面在“显示位四角”上应出现的标记文字。
 * cornerSources 把显示角映射回源格物理角，再从该源面取对应标记；
 * 文字是否倒置由渲染层按 transform 旋转，这里保持原文不纠正。
 */
export function faceCornerTexts(
  artwork: ArtworkOverrides,
  piece: FoldPiece,
): Record<Corner, string> {
  const labels = resolveLabels(artwork, piece.origin.gx, piece.origin.gy, piece.side);
  const sources = cornerSources(piece.transform);
  const out = {} as Record<Corner, string>;
  CORNERS.forEach((display) => {
    out[display] = labels[sources[display]];
  });
  return out;
}

/** 文字朝向描述（不纠正，仅用于界面与导出标注） */
export function orientationText(transform: FoldTransform): string {
  const parts: string[] = [];
  if (transform.rx) parts.push('水平镜像');
  if (transform.ry) parts.push('垂直镜像');
  if (parts.length === 0) return '正向';
  return parts.join('＋');
}

/** 折序+网格+图稿指纹：改任一折令、网格或源图都会变化，用于标注来源待核与工艺确认 */
export function foldFingerprint(
  grid: FoldGrid,
  folds: Array<{ orientation: string; direction: string }>,
  artwork: ArtworkOverrides,
): string {
  const FNV_OFFSET = 0x811c9dc5;
  const FNV_PRIME = 0x01000193;
  const payload = JSON.stringify({
    v: 1,
    grid,
    folds: folds.map((f) => [f.orientation, f.direction]),
    artwork,
  });
  let hash = FNV_OFFSET;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
