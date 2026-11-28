import { describe, expect, it } from 'vitest';
import {
  cellKey,
  defaultLabels,
  faceCornerTexts,
  foldFingerprint,
  orientationText,
  resolveLabels,
} from './artwork';
import { applyFold, finalState, initialFoldState } from './engine';
import type { FoldGrid } from './types';

const grid2x1: FoldGrid = { cols: 2, rows: 1 };
const grid4x4: FoldGrid = { cols: 4, rows: 4 };
const folds4 = [
  { id: 'v1', order: 0, orientation: 'vertical' as const, direction: 'right-to-left' as const },
  { id: 'h1', order: 1, orientation: 'horizontal' as const, direction: 'bottom-to-top' as const },
  { id: 'v2', order: 2, orientation: 'vertical' as const, direction: 'right-to-left' as const },
  { id: 'h2', order: 3, orientation: 'horizontal' as const, direction: 'bottom-to-top' as const },
];

describe('默认四角标记', () => {
  it('正背前缀不同且四角文字可区分', () => {
    const front = defaultLabels(1, 0, 'front');
    const back = defaultLabels(1, 0, 'back');
    expect(front.TL).toContain('正');
    expect(back.TL).toContain('背');
    expect(new Set(Object.values(front)).size).toBe(4);
  });
});

describe('源图替换合并', () => {
  it('覆盖单个角，其余取默认值', () => {
    const labels = resolveLabels(
      { [cellKey(1, 0)]: { front: { TL: '定制A' } } },
      1,
      0,
      'front',
    );
    expect(labels.TL).toBe('定制A');
    expect(labels.TR).toContain('右上');
  });

  it('空白字符串不覆盖默认值', () => {
    const labels = resolveLabels(
      { [cellKey(0, 0)]: { back: { BR: '   ' } } },
      0,
      0,
      'back',
    );
    expect(labels.BR).toContain('右下');
  });
});

describe('折叠后四角标记随坐标变换（不纠正方向）', () => {
  it('2×1 右折左：右格背面显示左角取源右角文字', () => {
    const state = applyFold(initialFoldState(grid2x1), {
      id: 'v1', order: 0, orientation: 'vertical', direction: 'right-to-left',
    });
    const texts = faceCornerTexts({}, state.pieces['1-0']);
    const backLabels = defaultLabels(1, 0, 'back');
    // 水平镜像：显示 TL 取源 TR
    expect(texts.TL).toBe(backLabels.TR);
    expect(texts.TR).toBe(backLabels.TL);
    expect(texts.BL).toBe(backLabels.BR);
    expect(texts.BR).toBe(backLabels.BL);
  });

  it('替换后的标记同样跟随变换，且文字保持原文不被转正', () => {
    const artwork = { [cellKey(1, 0)]: { back: { TR: '原右上角记号' } } };
    const state = applyFold(initialFoldState(grid2x1), {
      id: 'v1', order: 0, orientation: 'vertical', direction: 'right-to-left',
    });
    const texts = faceCornerTexts(artwork, state.pieces['1-0']);
    // 源 TR 的标记经水平镜像后出现在显示 TL
    expect(texts.TL).toBe('原右上角记号');
  });

  it('4×4 末态每层都能取出四角文字且非空', () => {
    const state = finalState(grid4x4, folds4);
    Object.values(state.pieces).forEach((piece) => {
      const texts = faceCornerTexts({}, piece);
      expect(Object.values(texts).every((t) => t.length > 0)).toBe(true);
    });
  });
});

describe('朝向描述', () => {
  it('无变换为正向，反射后给出镜像描述', () => {
    expect(orientationText({ rx: false, ry: false, swap: false })).toBe('正向');
    expect(orientationText({ rx: true, ry: false, swap: true })).toContain('水平镜像');
    expect(orientationText({ rx: true, ry: true, swap: false })).toContain('垂直镜像');
  });
});

describe('折序指纹', () => {
  it('改第一折后指纹变化（旧标注来源待核的判定依据）', () => {
    const before = foldFingerprint(grid4x4, folds4, {});
    const changed = foldFingerprint(
      grid4x4,
      [{ ...folds4[0], direction: 'left-to-right' }, ...folds4.slice(1)],
      {},
    );
    expect(changed).not.toBe(before);
  });

  it('换源图后指纹变化，相同输入指纹稳定', () => {
    const base = foldFingerprint(grid4x4, folds4, {});
    const replaced = foldFingerprint(grid4x4, folds4, { '0,0': { front: { TL: '新' } } });
    expect(replaced).not.toBe(base);
    expect(foldFingerprint(grid4x4, folds4, {})).toBe(base);
  });
});
