import { describe, expect, it } from 'vitest';
import {
  addAnnotation,
  addFold,
  confirmFoldCraft,
  createFoldDocument,
  ensureFoldDocument,
  removeAnnotation,
  removeFold,
  resetFolds,
  reverifyAnnotation,
  setArtworkLabel,
  setFoldGrid,
} from './foldState';

describe('折页文档初始化与兼容', () => {
  it('默认 4×4 带标准四道折', () => {
    const fold = createFoldDocument();
    expect(fold.grid).toEqual({ cols: 4, rows: 4 });
    expect(fold.folds).toHaveLength(4);
    expect(fold.status).toBe('draft');
  });

  it('非 4×4 网格初始无折令', () => {
    expect(createFoldDocument({ cols: 2, rows: 2 }).folds).toHaveLength(0);
  });

  it('旧工程缺 fold 区段时补默认值', () => {
    const fold = ensureFoldDocument(undefined);
    expect(fold.grid).toEqual({ cols: 4, rows: 4 });
    expect(Array.isArray(fold.annotations)).toBe(true);
  });
});

describe('追加/撤销折令与非法拦截', () => {
  it('合法折令被接受且 order 连续', () => {
    const fold = createFoldDocument({ cols: 2, rows: 1 });
    const r = addFold(fold, 'vertical', 'right-to-left');
    expect(r.error).toBeNull();
    expect(r.fold.folds).toHaveLength(1);
    expect(r.fold.folds[0].order).toBe(0);
  });

  it('不等半非法工艺被拒绝且状态不变', () => {
    const fold = createFoldDocument({ cols: 3, rows: 1 });
    const r = addFold(fold, 'vertical', 'right-to-left');
    expect(r.error).toContain('非法工艺');
    expect(r.fold).toBe(fold);
    expect(r.fold.folds).toHaveLength(0);
  });

  it('收缩到单列后再竖折被拦截', () => {
    let fold = createFoldDocument({ cols: 2, rows: 1 });
    fold = addFold(fold, 'vertical', 'right-to-left').fold;
    const again = addFold(fold, 'vertical', 'right-to-left');
    expect(again.error).toContain('偶数');
  });

  it('撤销折令后 order 重排', () => {
    const fold = createFoldDocument();
    const targetId = fold.folds[1].id;
    const next = removeFold(fold, targetId);
    expect(next.folds).toHaveLength(3);
    expect(next.folds.map((f) => f.order)).toEqual([0, 1, 2]);
  });

  it('清空折令', () => {
    expect(resetFolds(createFoldDocument()).folds).toHaveLength(0);
  });
});

describe('网格更换', () => {
  it('换网格后折令重置、标注标记来源待核、确认回退', () => {
    let fold = createFoldDocument();
    fold = addAnnotation(fold, '0-0', '看点').fold;
    fold = confirmFoldCraft(fold).fold;
    expect(fold.status).toBe('confirmed');

    const next = setFoldGrid(fold, { cols: 2, rows: 2 });
    expect(next.folds).toHaveLength(0);
    expect(next.status).toBe('draft');
    expect(next.annotations[0].status).toBe('source-stale');
  });

  it('相同网格或非法网格为空操作', () => {
    const fold = createFoldDocument();
    expect(setFoldGrid(fold, { cols: 4, rows: 4 })).toBe(fold);
    expect(setFoldGrid(fold, { cols: 0, rows: 2 })).toBe(fold);
  });
});

describe('源图替换', () => {
  it('设置与清除四角标记', () => {
    const fold = createFoldDocument({ cols: 2, rows: 1 });
    const set = setArtworkLabel(fold, 0, 0, 'front', 'TL', '定制');
    expect(set.artwork['0,0'].front!.TL).toBe('定制');
    const cleared = setArtworkLabel(set, 0, 0, 'front', 'TL', '   ');
    expect(cleared.artwork['0,0'].front!.TL).toBeUndefined();
  });

  it('换源图使确认态回退草稿', () => {
    let fold = confirmFoldCraft(createFoldDocument()).fold;
    expect(fold.status).toBe('confirmed');
    fold = setArtworkLabel(fold, 0, 0, 'back', 'BR', '新记号');
    expect(fold.status).toBe('draft');
  });
});

describe('标注与来源待核', () => {
  it('引用不存在层被拒绝', () => {
    const r = addAnnotation(createFoldDocument(), '9-9', 'x');
    expect(r.error).toContain('不存在的层');
    expect(r.fold.annotations).toHaveLength(0);
  });

  it('改第一折后旧标注来源待核，提示来源待核', () => {
    let fold = createFoldDocument();
    fold = addAnnotation(fold, '0-0', '首折标注').fold;
    expect(fold.annotations[0].status).toBe('ok');

    // 删除第一道折令即改变折序指纹，旧标注来源不再可靠
    const firstId = fold.folds[0].id;
    fold = removeFold(fold, firstId);
    expect(fold.annotations[0].status).toBe('source-stale');

    // 重新加一道不同方向的折令后仍待核（指纹依旧不同）
    fold = addFold(fold, 'vertical', 'left-to-right').fold;
    expect(fold.annotations[0].status).toBe('source-stale');
  });

  it('复核后标注恢复 ok 并刷新指纹', () => {
    let fold = createFoldDocument();
    fold = addAnnotation(fold, '0-0', '待复核').fold;
    fold = removeFold(fold, fold.folds[0].id);
    expect(fold.annotations[0].status).toBe('source-stale');
    const annId = fold.annotations[0].id;
    fold = reverifyAnnotation(fold, annId);
    expect(fold.annotations[0].status).toBe('ok');
  });

  it('删除标注', () => {
    let fold = addAnnotation(createFoldDocument(), '0-0', 'x').fold;
    const id = fold.annotations[0].id;
    expect(removeAnnotation(fold, id).annotations).toHaveLength(0);
  });
});

describe('工艺确认', () => {
  it('无折令不能确认', () => {
    const r = confirmFoldCraft(createFoldDocument({ cols: 2, rows: 2 }));
    expect(r.error).toContain('尚未添加');
  });

  it('合法 4×4 工艺可确认并记录指纹', () => {
    const r = confirmFoldCraft(createFoldDocument());
    expect(r.error).toBeNull();
    expect(r.fold.status).toBe('confirmed');
    expect(r.fold.confirmedFingerprint).not.toBeNull();
  });

  it('确认后改折令回退草稿，旧确认指纹清空（旧导出仍保留当时工艺）', () => {
    let fold = confirmFoldCraft(createFoldDocument()).fold;
    fold = removeFold(fold, fold.folds[3].id);
    expect(fold.status).toBe('draft');
    expect(fold.confirmedFingerprint).toBeNull();
  });
});
