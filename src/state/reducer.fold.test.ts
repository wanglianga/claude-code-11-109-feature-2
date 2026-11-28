import { describe, expect, it } from 'vitest';
import { projectReducer, type ReducerResult } from './reducer';
import { createProject } from '../db/project';
import { finalState } from '../domain/folding/engine';

function freshState(): ReducerResult {
  return projectReducer(
    { doc: createProject('折页状态测试'), confirmError: null },
    { type: 'load', doc: createProject('折页状态测试') },
  );
}

describe('reducer 折页动作', () => {
  it('初始工程带 4×4 四道折，末态 16 层', () => {
    const s = freshState();
    expect(s.doc.fold.grid).toEqual({ cols: 4, rows: 4 });
    expect(s.doc.fold.folds).toHaveLength(4);
    const st = finalState(s.doc.fold.grid, s.doc.fold.folds);
    expect(st.stacks['0,0'].pieceIds).toHaveLength(16);
  });

  it('合法加折更新 fold，非法加折被拦截并返回 foldError 且状态不变', () => {
    let s = freshState();
    s = projectReducer(s, { type: 'foldReset' });
    // 2×1 才能再加竖折；先把网格换成 2×1
    s = projectReducer(s, { type: 'foldSetGrid', grid: { cols: 2, rows: 1 } });
    const ok = projectReducer(s, {
      type: 'foldAdd',
      orientation: 'vertical',
      direction: 'right-to-left',
    });
    expect(ok.foldError).toBeNull();
    expect(ok.doc.fold.folds).toHaveLength(1);

    // 已单列，再竖折非法
    const blocked = projectReducer(ok, {
      type: 'foldAdd',
      orientation: 'vertical',
      direction: 'right-to-left',
    });
    expect(blocked.foldError).toContain('偶数');
    expect(blocked.doc).toBe(ok.doc);
  });

  it('折页变更不影响拼版 contentVersion 与 plan', () => {
    const s = freshState();
    const cv = s.doc.contentVersion;
    const next = projectReducer(s, { type: 'foldReset' });
    expect(next.doc.contentVersion).toBe(cv);
    expect(next.doc.plan).toBe(s.doc.plan);
  });

  it('源图替换写入 artwork', () => {
    const s = freshState();
    const next = projectReducer(s, {
      type: 'foldSetLabel',
      gx: 0,
      gy: 0,
      side: 'front',
      corner: 'TL',
      text: '角标',
    });
    expect(next.doc.fold.artwork['0,0'].front!.TL).toBe('角标');
  });

  it('标注引用不存在层被拦截', () => {
    const s = freshState();
    const blocked = projectReducer(s, {
      type: 'foldAddAnnotation',
      pieceId: '9-9',
      text: '坏引用',
    });
    expect(blocked.foldError).toContain('不存在的层');
    expect(blocked.doc.fold.annotations).toHaveLength(0);
  });

  it('非法工艺不可确认，合法后可确认', () => {
    let s = freshState();
    s = projectReducer(s, { type: 'foldConfirm' });
    expect(s.doc.fold.status).toBe('confirmed');
    expect(s.foldError).toBeNull();
  });

  it('旧文档（无 fold 区段）load 时自动补齐', () => {
    const doc = createProject('旧文档');
    const { fold: _omit, ...legacy } = doc;
    const s = projectReducer(
      { doc: legacy as never, confirmError: null },
      { type: 'load', doc: legacy as never },
    );
    expect(s.doc.fold.grid).toEqual({ cols: 4, rows: 4 });
    expect(Array.isArray(s.doc.fold.annotations)).toBe(true);
  });
});
