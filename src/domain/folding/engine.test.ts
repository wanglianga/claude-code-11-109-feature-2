import { describe, expect, it } from 'vitest';
import {
  applyFold,
  cornerSources,
  finalState,
  foldGeometry,
  initialFoldState,
  simulate,
  stackKey,
  viewUnderside,
} from './engine';
import type { FoldCommand, FoldGrid } from './types';

const grid2x1: FoldGrid = { cols: 2, rows: 1 };
const grid4x4: FoldGrid = { cols: 4, rows: 4 };

function cmd(
  id: string,
  order: number,
  orientation: FoldCommand['orientation'],
  direction: FoldCommand['direction'],
): FoldCommand {
  return { id, order, orientation, direction };
}

describe('初始网格', () => {
  it('2×1 纸初始为两叠、各一片、正面朝上、无变换', () => {
    const s = initialFoldState(grid2x1);
    expect(Object.keys(s.stacks)).toHaveLength(2);
    expect(s.stacks[stackKey(0, 0)].pieceIds).toEqual(['0-0']);
    expect(s.stacks[stackKey(1, 0)].pieceIds).toEqual(['1-0']);
    expect(s.pieces['1-0'].side).toBe('front');
    expect(s.pieces['1-0'].transform).toEqual({ rx: false, ry: false, swap: false });
  });

  it('非法网格抛错', () => {
    expect(() => initialFoldState({ cols: 0, rows: 2 })).toThrow(/非法网格/);
  });
});

describe('2×1 右折左（题面首检）', () => {
  const fold = cmd('f1', 0, 'vertical', 'right-to-left');

  it('右格原背面在最上层，且不只是反射坐标（正背确实互换）', () => {
    const s = applyFold(initialFoldState(grid2x1), fold);
    // 只剩一个占用格
    expect(Object.keys(s.stacks)).toEqual([stackKey(0, 0)]);
    const stack = s.stacks[stackKey(0, 0)];
    // 两层：上层是右格(1-0)，下层是左格(0-0)
    expect(stack.pieceIds).toEqual(['1-0', '0-0']);
    // 关键：右格当前朝上的是其“背面”，正面被翻到朝下
    expect(s.pieces['1-0'].side).toBe('back');
    expect(s.pieces['0-0'].side).toBe('front');
    // 移动片累计一次水平反射与正背互换
    expect(s.pieces['1-0'].transform).toEqual({ rx: true, ry: false, swap: true });
    // 固定片不变
    expect(s.pieces['0-0'].transform).toEqual({ rx: false, ry: false, swap: false });
  });

  it('竖折反射公式 x -> 2c - x：折缝 c=0.5，列 1 映到列 0', () => {
    const geo = foldGeometry(initialFoldState(grid2x1).rect, fold);
    expect(geo.crease).toBe(0.5);
    expect(geo.reflect(1)).toBeCloseTo(0);
    expect(geo.reflect(0)).toBeCloseTo(1);
  });

  it('四角随变换：右格背面水平镜像后，显示左/右角取源格右/左角', () => {
    const s = applyFold(initialFoldState(grid2x1), fold);
    const sources = cornerSources(s.pieces['1-0'].transform);
    // 仅水平镜像：显示左上来自源右上，显示右上来自源左上；上下角不变
    expect(sources.TL).toBe('TR');
    expect(sources.TR).toBe('TL');
    expect(sources.BL).toBe('BR');
    expect(sources.BR).toBe('BL');
  });
});

describe('等半与越界拦截', () => {
  it('奇宽不能竖折（不等半）', () => {
    const s = initialFoldState({ cols: 3, rows: 1 });
    expect(() => applyFold(s, cmd('f1', 0, 'vertical', 'right-to-left'))).toThrow(/偶数/);
  });

  it('奇高不能横折（不等半）', () => {
    const s = initialFoldState({ cols: 2, rows: 3 });
    expect(() => applyFold(s, cmd('f1', 0, 'horizontal', 'bottom-to-top'))).toThrow(/偶数/);
  });

  it('已收缩到单列后再竖折被拦截', () => {
    const s = finalState(grid2x1, [cmd('f1', 0, 'vertical', 'right-to-left')]);
    expect(() => applyFold(s, cmd('f2', 1, 'vertical', 'right-to-left'))).toThrow(/偶数/);
  });
});

describe('4×4 双面纸四道折（右折左、下折上，再各同向等半一次）', () => {
  const folds: FoldCommand[] = [
    cmd('v1', 0, 'vertical', 'right-to-left'),
    cmd('h1', 1, 'horizontal', 'bottom-to-top'),
    cmd('v2', 2, 'vertical', 'right-to-left'),
    cmd('h2', 3, 'horizontal', 'bottom-to-top'),
  ];

  it('每步占用矩形依次收缩，末态只剩单一纸叠', () => {
    const states = simulate(grid4x4, folds);
    expect(states).toHaveLength(5);
    expect(states[1].rect).toMatchObject({ xMin: 0, xMax: 1, yMin: 0, yMax: 3 });
    expect(states[2].rect).toMatchObject({ xMin: 0, xMax: 1, yMin: 0, yMax: 1 });
    expect(states[3].rect).toMatchObject({ xMin: 0, xMax: 0, yMin: 0, yMax: 1 });
    expect(states[4].rect).toMatchObject({ xMin: 0, xMax: 0, yMin: 0, yMax: 0 });
    expect(Object.keys(states[4].stacks)).toHaveLength(1);
  });

  it('末态 16 层，恰好覆盖全部 16 个源格且不重不漏', () => {
    const s = finalState(grid4x4, folds);
    const stack = s.stacks[stackKey(0, 0)];
    expect(stack.pieceIds).toHaveLength(16);
    expect(new Set(stack.pieceIds).size).toBe(16);
    const expected = new Set(
      Array.from({ length: 4 }, (_, gy) =>
        Array.from({ length: 4 }, (_, gx) => `${gx}-${gy}`),
      ).flat(),
    );
    stack.pieceIds.forEach((id) => expect(expected.has(id)).toBe(true));
  });

  it('逻辑面总数为 32（16 格 × 正背）', () => {
    const s = finalState(grid4x4, folds);
    expect(Object.keys(s.pieces)).toHaveLength(16);
  });

  it('固定半始终不翻面：层片中 swap 奇偶等于其参与移动的次数', () => {
    const s = finalState(grid4x4, folds);
    Object.values(s.pieces).forEach((p) => {
      // swap 与 (rx xor 无关) 独立计数；这里只校验布尔域合法
      expect(typeof p.transform.swap).toBe('boolean');
      const flips = Number(p.transform.rx) + Number(p.transform.ry);
      expect(p.transform.swap).toBe(flips % 2 === 1);
    });
  });
});

describe('横折反射与层序反转', () => {
  it('1×2 下折上：下格背面在上，折缝 y=0.5，y 1->0', () => {
    const g: FoldGrid = { cols: 1, rows: 2 };
    const s = applyFold(initialFoldState(g), cmd('h', 0, 'horizontal', 'bottom-to-top'));
    const stack = s.stacks[stackKey(0, 0)];
    expect(stack.pieceIds).toEqual(['0-1', '0-0']);
    expect(s.pieces['0-1'].side).toBe('back');
    const geo = foldGeometry(initialFoldState(g).rect, cmd('h', 0, 'horizontal', 'bottom-to-top'));
    expect(geo.crease).toBe(0.5);
    expect(geo.reflect(1)).toBeCloseTo(0);
  });

  it('同位置移动纸叠先反转层序再压上：2×2 右折左后右列两格层序反转', () => {
    const g: FoldGrid = { cols: 2, rows: 2 };
    const s = applyFold(initialFoldState(g), cmd('v', 0, 'vertical', 'right-to-left'));
    // 右列原自上而下 [1-0, 1-1]，反转后压到左列各固定片之上
    expect(s.stacks[stackKey(0, 0)].pieceIds).toEqual(['1-0', '0-0']);
    expect(s.stacks[stackKey(0, 1)].pieceIds).toEqual(['1-1', '0-1']);
  });

  it('回归：横折后 x 范围大于 y 固定界时不误报越界（4×4 先横折）', () => {
    // 先横折后占用 4 列 × 2 行，此时移动半 x 仍在 0..3，不能拿去与 y 固定界 0..1 比较
    let s = applyFold(
      initialFoldState(grid4x4),
      cmd('h1', 0, 'horizontal', 'bottom-to-top'),
    );
    expect(Object.keys(s.stacks)).toHaveLength(8);
    s = applyFold(s, cmd('v2', 1, 'vertical', 'right-to-left'));
    expect(Object.keys(s.stacks)).toHaveLength(4);
    s = applyFold(s, cmd('h3', 2, 'horizontal', 'bottom-to-top'));
    expect(Object.keys(s.stacks)).toHaveLength(2);
    s = applyFold(s, cmd('v4', 3, 'vertical', 'right-to-left'));
    expect(Object.keys(s.stacks)).toHaveLength(1);
    expect(s.stacks[stackKey(0, 0)].pieceIds).toHaveLength(16);
  });
});

describe('每个物理格正背两面都可访问（选定组织后所有面仍能访问）', () => {
  const folds: FoldCommand[] = [
    cmd('v1', 0, 'vertical', 'right-to-left'),
    cmd('h1', 1, 'horizontal', 'bottom-to-top'),
    cmd('v2', 2, 'vertical', 'right-to-left'),
    cmd('h2', 3, 'horizontal', 'bottom-to-top'),
  ];

  it('viewUnderside 互换正背并叠加垂直反射，两次还原', () => {
    const s = finalState(grid4x4, folds);
    const top = s.pieces[s.stacks[stackKey(0, 0)].pieceIds[0]];
    const under = viewUnderside(top);
    expect(under.side).not.toBe(top.side);
    expect(under.transform.ry).toBe(!top.transform.ry);
    expect(under.transform.swap).toBe(!top.transform.swap);
    // 同一源格
    expect(under.origin).toEqual(top.origin);
    // 翻两次回到原面
    const back = viewUnderside(under);
    expect(back.side).toBe(top.side);
    expect(back.transform).toEqual(top.transform);
  });

  it('16 层逐层 + 翻面后可枚举 32 个互不相同的 (源格, 面)', () => {
    const s = finalState(grid4x4, folds);
    const ids = s.stacks[stackKey(0, 0)].pieceIds;
    const seen = new Set<string>();
    ids.forEach((id) => {
      const up = s.pieces[id];
      const down = viewUnderside(up);
      seen.add(`${up.pieceId}:${up.side}`);
      seen.add(`${down.pieceId}:${down.side}`);
    });
    expect(seen.size).toBe(32);
  });
});
