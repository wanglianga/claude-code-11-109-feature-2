import { describe, expect, it } from 'vitest';
import { finalState, simulate, stackKey } from './engine';
import {
  allFaces,
  createEvalCounter,
  eagerEvaluate,
  faceAtLayer,
  lazyEvaluate,
  reverseTrace,
  traceFace,
} from './trace';
import type { FoldCommand, FoldGrid } from './types';

const grid4x4: FoldGrid = { cols: 4, rows: 4 };
const folds: FoldCommand[] = [
  { id: 'v1', order: 0, orientation: 'vertical', direction: 'right-to-left' },
  { id: 'h1', order: 1, orientation: 'horizontal', direction: 'bottom-to-top' },
  { id: 'v2', order: 2, orientation: 'vertical', direction: 'right-to-left' },
  { id: 'h2', order: 3, orientation: 'horizontal', direction: 'bottom-to-top' },
];

describe('求值计数（题面算例）', () => {
  it('全量提前求值：32 面 × 4 步 = 128 次', () => {
    const state = finalState(grid4x4, folds);
    expect(allFaces(state)).toHaveLength(32);
    const counter = createEvalCounter();
    const total = eagerEvaluate(state, counter);
    expect(total).toBe(128);
    expect(counter.evaluations).toBe(128);
    expect(counter.log).toHaveLength(128);
  });

  it('只看 3 面延后逆推：3 × 4 = 12 次（不缓存，首次即少算）', () => {
    const counter = createEvalCounter();
    const results = lazyEvaluate(grid4x4, folds, [0, 5, 15], counter);
    expect(results).toHaveLength(3);
    expect(counter.evaluations).toBe(12);
    // 每面恰好回溯 4 道折令
    expect(counter.log.filter((l) => l.pieceId === 'layer-0')).toHaveLength(4);
  });

  it('反复查看同一面会重新求值，次数随查看次数累加', () => {
    const counter = createEvalCounter();
    lazyEvaluate(grid4x4, folds, [3, 3, 3], counter);
    expect(counter.evaluations).toBe(12);
  });
});

describe('前向与逆推来源一致（源格、面向、四角相同）', () => {
  const state = finalState(grid4x4, folds);
  const stack = state.stacks[stackKey(0, 0)];

  it('对全部 16 层逐张交叉核对：逆推结果 == 前向保存结果', () => {
    stack.pieceIds.forEach((pieceId, layerIndex) => {
      const forward = traceFace(state, pieceId, state.pieces[pieceId].side);
      const reverse = reverseTrace(grid4x4, folds, layerIndex);

      // 源格相同
      expect(reverse.origin).toEqual(forward.origin);
      // 面向相同
      expect(reverse.side).toBe(forward.side);
      expect(reverse.side).toBe(state.pieces[pieceId].side);
      // 累计变换相同
      expect(reverse.transform).toEqual(forward.transform);
      // 四角来源相同
      expect(reverse.cornerSources).toEqual(forward.cornerSources);
    });
  });

  it('逆推得到的源格坐标都在 4×4 范围内且不重样', () => {
    const origins = stack.pieceIds.map((_, i) => {
      const r = reverseTrace(grid4x4, folds, i);
      return `${r.origin.gx}-${r.origin.gy}`;
    });
    expect(new Set(origins).size).toBe(16);
    origins.forEach((o) => {
      const [gx, gy] = o.split('-').map(Number);
      expect(gx).toBeGreaterThanOrEqual(0);
      expect(gx).toBeLessThan(4);
      expect(gy).toBeGreaterThanOrEqual(0);
      expect(gy).toBeLessThan(4);
    });
  });

  it('正背分布：4 道折后每层朝向由移动奇偶决定，前向与逆推一致', () => {
    stack.pieceIds.forEach((pieceId, layerIndex) => {
      const reverse = reverseTrace(grid4x4, folds, layerIndex);
      const expectedSide = reverse.moveCount % 2 === 0 ? 'front' : 'back';
      expect(reverse.side).toBe(expectedSide);
      expect(state.pieces[pieceId].side).toBe(expectedSide);
    });
  });
});

describe('2×1 右折左的逆推', () => {
  const g: FoldGrid = { cols: 2, rows: 1 };
  const f: FoldCommand[] = [
    { id: 'v1', order: 0, orientation: 'vertical', direction: 'right-to-left' },
  ];
  const state = finalState(g, f);

  it('顶层（layer 0）逆推为源右格(1,0)、背面', () => {
    const top = reverseTrace(g, f, 0);
    expect(top.origin).toEqual({ gx: 1, gy: 0 });
    expect(top.side).toBe('back');
    expect(top.transform.rx).toBe(true);
  });

  it('底层（layer 1）逆推为源左格(0,0)、正面', () => {
    const bottom = reverseTrace(g, f, 1);
    expect(bottom.origin).toEqual({ gx: 0, gy: 0 });
    expect(bottom.side).toBe('front');
  });

  it('faceAtLayer 与逆推面向一致', () => {
    const face = faceAtLayer(state, 0);
    expect(face.pieceId).toBe('1-0');
    expect(face.side).toBe(reverseTrace(g, f, 0).side);
  });
});

describe('simulate 与逐态查看', () => {
  it('逐步状态可访问每一步后的全部层片（选定组织后所有面仍可访问）', () => {
    const states = simulate(grid4x4, folds);
    // 任意中间态都能枚举其全部面
    states.forEach((s) => {
      const faces = allFaces(s);
      faces.forEach(({ pieceId, side }) => {
        expect(s.pieces[pieceId]).toBeDefined();
        expect(['front', 'back']).toContain(side);
      });
    });
    // 初始 32 面，末态仍 32 面（面不丢失，只是叠起来）
    expect(allFaces(states[0])).toHaveLength(32);
    expect(allFaces(states[4])).toHaveLength(32);
  });
});
