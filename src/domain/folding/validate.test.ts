import { describe, expect, it } from 'vitest';
import {
  validateAnnotationRefs,
  validateArtwork,
  validateCommandAgainstState,
  validateCommandShape,
  validateFoldCraft,
  validateFoldSequence,
} from './validate';
import { applyFold, initialFoldState } from './engine';
import type { FoldCommand, FoldGrid } from './types';

const grid4x4: FoldGrid = { cols: 4, rows: 4 };
const validFolds: FoldCommand[] = [
  { id: 'v1', order: 0, orientation: 'vertical', direction: 'right-to-left' },
  { id: 'h1', order: 1, orientation: 'horizontal', direction: 'bottom-to-top' },
  { id: 'v2', order: 2, orientation: 'vertical', direction: 'right-to-left' },
  { id: 'h2', order: 3, orientation: 'horizontal', direction: 'bottom-to-top' },
];

describe('折序校验', () => {
  it('合法四道折通过', () => {
    expect(validateFoldSequence(grid4x4, validFolds).ok).toBe(true);
  });

  it('重复命令（同 id）被拒绝', () => {
    const dup: FoldCommand[] = [
      validFolds[0],
      { ...validFolds[1], id: 'v1' },
    ];
    const r = validateFoldSequence(grid4x4, dup);
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('重复命令');
  });

  it('不等半（奇宽竖折）被拒绝且不可确认', () => {
    const r = validateFoldSequence({ cols: 3, rows: 2 }, [
      { id: 'v1', order: 0, orientation: 'vertical', direction: 'right-to-left' },
    ]);
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('偶数');
  });

  it('折缝方向与移动方向不匹配被拒绝', () => {
    const seen = new Set<string>();
    const errors = validateCommandShape(
      { id: 'x', order: 0, orientation: 'vertical', direction: 'bottom-to-top' },
      seen,
    );
    expect(errors.join()).toContain('不匹配');
  });

  it('在已收缩状态上再沿该方向折，试折拦截', () => {
    const state = initialFoldState({ cols: 2, rows: 1 });
    const errors = validateCommandAgainstState(state, {
      id: 'v1', order: 0, orientation: 'vertical', direction: 'right-to-left',
    });
    expect(errors).toEqual([]);
    // 折叠后单列，再竖折必失败
    const next = applyFold(state, {
      id: 'v1', order: 0, orientation: 'vertical', direction: 'right-to-left',
    });
    const again = validateCommandAgainstState(next, {
      id: 'v2', order: 1, orientation: 'vertical', direction: 'right-to-left',
    });
    expect(again.join()).toContain('偶数');
  });
});

describe('源图与标注校验', () => {
  it('源图替换坐标越界被拒绝', () => {
    const r = validateArtwork(grid4x4, { '9,9': { front: { TL: 'x' } } });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('超出');
  });

  it('合法坐标通过', () => {
    const r = validateArtwork(grid4x4, { '3,3': { back: { BR: '标记' } } });
    expect(r.ok).toBe(true);
  });

  it('标注引用不存在层被拒绝', () => {
    const r = validateAnnotationRefs(grid4x4, ['0-0', '9-9']);
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('不存在的层');
  });
});

describe('工艺确认总校验', () => {
  it('全部合法时允许确认', () => {
    const r = validateFoldCraft({
      grid: grid4x4,
      folds: validFolds,
      artwork: { '0,0': { front: { TL: 'A' } } },
      annotationPieceIds: ['0-0'],
    });
    expect(r.ok).toBe(true);
  });

  it('任一非法即不可确认', () => {
    const r = validateFoldCraft({
      grid: grid4x4,
      folds: [...validFolds, { id: 'v1', order: 9, orientation: 'vertical', direction: 'right-to-left' }],
      artwork: {},
      annotationPieceIds: [],
    });
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
  });
});
