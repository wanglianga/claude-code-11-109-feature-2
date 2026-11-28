import { useEffect, useMemo, useState } from 'react';
import {
  faceCornerTexts,
  orientationText,
} from '../domain/folding/artwork';
import { cornerSources, simulate, stackKey, viewUnderside } from '../domain/folding/engine';
import {
  allFaces,
  eagerEvaluate,
  reverseTrace,
} from '../domain/folding/trace';
import {
  CORNER_NAMES,
  SIDE_NAMES,
  type FoldState,
} from '../domain/folding/types';
import { useProject } from '../state/ProjectContext';
import { FoldLayerView } from './FoldLayerView';

const MINI = 16;

/** 在某状态中定位层片所在纸叠与层序 */
function locatePiece(
  state: FoldState,
  pieceId: string,
): { x: number; y: number; layerIndex: number } | null {
  for (const stack of Object.values(state.stacks)) {
    const layerIndex = stack.pieceIds.indexOf(pieceId);
    if (layerIndex >= 0) return { x: stack.x, y: stack.y, layerIndex };
  }
  return null;
}

/** 某一步的迷你网格：占用格画框，选中层片所在格高亮 */
function StepMiniGrid({
  state,
  step,
  selectedPieceId,
}: {
  state: FoldState;
  step: number;
  selectedPieceId: string | null;
}) {
  const { cols, rows } = state.grid;
  const loc = selectedPieceId ? locatePiece(state, selectedPieceId) : null;
  return (
    <svg
      viewBox={`0 0 ${cols * MINI} ${rows * MINI}`}
      className="fold-mini"
      role="img"
      aria-label={`第 ${step} 步占用示意`}
    >
      {Array.from({ length: rows }, (_, gy) =>
        Array.from({ length: cols }, (_, gx) => {
          const stack = state.stacks[stackKey(gx, gy)];
          const isSelected = loc !== null && loc.x === gx && loc.y === gy;
          return (
            <rect
              key={`${gx}-${gy}`}
              x={gx * MINI + 1}
              y={gy * MINI + 1}
              width={MINI - 2}
              height={MINI - 2}
              rx={2}
              fill={isSelected ? '#1d4ed8' : stack ? '#93c5fd' : '#f1f5f9'}
              stroke="#64748b"
              strokeWidth={0.6}
            />
          );
        }),
      )}
    </svg>
  );
}

/** 折页校样主面板：折叠示意、层索引、逐层翻看与源面联动反查 */
export function FoldPreview() {
  const { doc, dispatch, foldError } = useProject();
  const fold = doc.fold;
  const [selectedLayer, setSelectedLayer] = useState(0);
  const [viewCount, setViewCount] = useState(0);
  // 是否翻看该层朝下的另一面：绕下边翻面，使 32 个面都可被访问
  const [showUnderside, setShowUnderside] = useState(false);

  const states = useMemo(() => {
    try {
      return simulate(fold.grid, fold.folds);
    } catch {
      return [];
    }
  }, [fold.grid, fold.folds]);

  const finalState = states[states.length - 1];
  const isSingleStack = finalState && Object.keys(finalState.stacks).length === 1;
  const finalKey = isSingleStack ? Object.keys(finalState.stacks)[0] : null;
  const layerPieceIds: string[] = finalKey ? finalState.stacks[finalKey].pieceIds : [];

  // 折令变化导致层数变化时，把选中层夹回合法区间
  useEffect(() => {
    setSelectedLayer((prev) => Math.min(prev, Math.max(0, layerPieceIds.length - 1)));
  }, [layerPieceIds.length]);

  // 切换查看层即记一次“查看”（不缓存，重复查看也累加）
  const viewLayer = (index: number) => {
    setSelectedLayer(index);
    setViewCount((n) => n + 1);
  };

  if (!finalState) {
    return (
      <section className="panel fold-panel" aria-label="折页校样">
        <h2>自定义折页校样</h2>
        <p className="panel__hint">当前折序无法求值，请检查左侧折令。</p>
        {foldError && <div className="fold-error" role="alert">{foldError}</div>}
      </section>
    );
  }

  const selectedPieceId = layerPieceIds[selectedLayer] ?? null;
  const selectedPiece = selectedPieceId ? finalState.pieces[selectedPieceId] : null;
  // 翻看朝下那一面：绕下边翻面 = 再做一次垂直反射并互换正背
  const viewedPiece = selectedPiece
    ? showUnderside
      ? viewUnderside(selectedPiece)
      : selectedPiece
    : null;
  const stepCount = fold.folds.length;
  const totalFaces = allFaces(finalState).length;
  const eagerTotal = eagerEvaluate(finalState);
  const lazyTotal = viewCount * stepCount;

  const reverse =
    isSingleStack && selectedPieceId
      ? reverseTrace(fold.grid, fold.folds, selectedLayer)
      : null;

  const annotationsForPiece = fold.annotations.filter(
    (a) => a.pieceId === selectedPieceId,
  );

  return (
    <section className="panel fold-panel" aria-label="折页校样">
      <header className="panel__header">
        <h2>自定义折页校样（虚构网格对折协议）</h2>
        <span className={`status-tag status-tag--${fold.status === 'confirmed' ? 'confirmed' : 'draft'}`}>
          {fold.status === 'confirmed' ? '工艺已定稿' : '工艺草稿'}
        </span>
      </header>

      {foldError && <div className="fold-error" role="alert">{foldError}</div>}

      <p className="fold-protocol-note">
        仅支持等半对折：右折左/左折右、下折上/上折下；竖折 x→2c−x、横折 y→2c−y，
        移动面正背互换，同位置移动叠先反转层序再压到固定叠之上。文字随折反射，不纠正为正向。
      </p>

      {/* 折叠示意：逐步占用网格，选中层片在每步的位置高亮联动 */}
      <h3>折叠示意（深蓝＝当前翻看层片在该步的位置）</h3>
      <div className="fold-steps">
        {states.map((state, i) => (
          <div key={i} className="fold-step">
            <StepMiniGrid state={state} step={i} selectedPieceId={selectedPieceId} />
            <span className="fold-step__label">{i === 0 ? '初始' : `第 ${i} 折`}</span>
          </div>
        ))}
      </div>

      {!isSingleStack && (
        <p className="panel__hint">
          当前有 {Object.keys(finalState.stacks).length} 个占用格，尚未折成单一纸叠；
          添加折令后即可逐层翻看。
        </p>
      )}

      {isSingleStack && selectedPiece && reverse && (
        <div className="fold-work">
          {/* 层索引列表 */}
          <div className="fold-layers">
            <h3>层索引（共 {layerPieceIds.length} 层，0＝最上层）</h3>
            <ol className="fold-layer-list">
              {layerPieceIds.map((id, index) => {
                const piece = finalState.pieces[id];
                return (
                  <li key={id}>
                    <button
                      type="button"
                      className={`btn btn--small fold-layer-btn${
                        index === selectedLayer ? ' fold-layer-btn--active' : ''
                      }`}
                      onClick={() => viewLayer(index)}
                    >
                      层 {index} · 源({piece.origin.gx},{piece.origin.gy}) ·{' '}
                      {SIDE_NAMES[piece.side]}
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn--small"
                disabled={selectedLayer === 0}
                onClick={() => viewLayer(selectedLayer - 1)}
              >
                ↑ 上一层
              </button>
              <button
                type="button"
                className="btn btn--small"
                disabled={selectedLayer >= layerPieceIds.length - 1}
                onClick={() => viewLayer(selectedLayer + 1)}
              >
                下一层 ↓
              </button>
            </div>
          </div>

          {/* 当前翻看面 */}
          <div className="fold-viewer">
            <h3>逐层翻看（点击纸面反查原纸位置）</h3>
            <label className="fold-toggle">
              <input
                type="checkbox"
                checked={showUnderside}
                onChange={(e) => {
                  setShowUnderside(e.target.checked);
                  setViewCount((n) => n + 1);
                }}
              />
              翻看该层朝下的另一面（绕下边翻面，正背互换）
            </label>
            <div className="fold-viewer__face">
              <FoldLayerView
                piece={viewedPiece!}
                artwork={fold.artwork}
                selected
                onSelect={(pid) => viewLayer(layerPieceIds.indexOf(pid))}
              />
            </div>
            <div className="fold-meta">
              <div><b>当前朝向：</b>{orientationText(viewedPiece!.transform)}</div>
              <div><b>显示四角来源：</b>
                {(['TL', 'TR', 'BR', 'BL'] as const).map((c) => (
                  <span key={c} className="fold-corner-chip">
                    {CORNER_NAMES[c]}←{CORNER_NAMES[cornerSources(viewedPiece!.transform)[c]]}
                  </span>
                ))}
              </div>
            </div>

            {/* 反查：逆推来源 */}
            <div className="fold-reverse" role="status">
              <strong>从图稿点回原纸（逆推）：</strong>
              层 {selectedLayer} 来自源格 ({reverse.origin.gx},{reverse.origin.gy})；
              朝上为{SIDE_NAMES[reverse.side]}，{showUnderside ? '当前翻看其朝下的另一面（' + SIDE_NAMES[viewedPiece!.side] + '）' : '即当前翻看面'}，
              参与移动 {reverse.moveCount} 次。
              {!showUnderside &&
                (reverse.origin.gx === selectedPiece!.origin.gx &&
                reverse.origin.gy === selectedPiece!.origin.gy &&
                reverse.side === selectedPiece!.side
                  ? ' 逆推与前向结果一致 ✓'
                  : ' 逆推与前向结果不一致 ✗')}
            </div>

            {/* 四角文字（随变换，未转正） */}
            <div className="fold-texts">
              <h4>该面四角标记文字（保持折后朝向，未纠正）</h4>
              <ul>
                {(['TL', 'TR', 'BR', 'BL'] as const).map((c) => (
                  <li key={c}>
                    {CORNER_NAMES[c]}：{faceCornerTexts(fold.artwork, viewedPiece!)[c]}
                  </li>
                ))}
              </ul>
            </div>

            {/* 标注 */}
            <div className="fold-annotations">
              <h4>本层标注</h4>
              {annotationsForPiece.length === 0 && <p className="panel__hint">暂无标注。</p>}
              {annotationsForPiece.map((a) => (
                <div
                  key={a.id}
                  className={`fold-annotation fold-annotation--${a.status}`}
                >
                  <span>{a.text}</span>
                  {a.status === 'source-stale' && (
                    <span className="fold-stale-tag">来源待核（折序已变更）</span>
                  )}
                  <div className="btn-row">
                    {a.status === 'source-stale' && (
                      <button
                        type="button"
                        className="btn btn--small"
                        onClick={() =>
                          dispatch({ type: 'foldReverifyAnnotation', annotationId: a.id })
                        }
                      >
                        复核确认
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--small btn--danger"
                      onClick={() =>
                        dispatch({ type: 'foldRemoveAnnotation', annotationId: a.id })
                      }
                    >
                      删除
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="btn btn--small"
                onClick={() => {
                  const text = window.prompt('输入标注内容', `层 ${selectedLayer} 标注`);
                  if (text && text.trim()) {
                    dispatch({
                      type: 'foldAddAnnotation',
                      pieceId: selectedPiece.pieceId,
                      text: text.trim(),
                    });
                  }
                }}
              >
                ＋ 给当前层加标注
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 求值计数：提前 vs 延后 */}
      <div className="fold-eval">
        <h3>求值组织对比（以一个面检查一步为一次求值）</h3>
        <table className="candidate-table">
          <thead>
            <tr><th>组织</th><th>本次查看</th><th>求值次数</th><th>说明</th></tr>
          </thead>
          <tbody>
            <tr>
              <td>提前（全量保存）</td>
              <td>{totalFaces} 面</td>
              <td>{eagerTotal}</td>
              <td>{totalFaces} 面 × {stepCount} 步，含没人看的面</td>
            </tr>
            <tr className="is-chosen">
              <td>延后（查看时逆推）</td>
              <td>{viewCount} 面次</td>
              <td>{lazyTotal}</td>
              <td>{viewCount} × {stepCount} 步，不缓存，重复看重新求值</td>
            </tr>
          </tbody>
        </table>
        <p className="panel__hint">
          标准 4×4 四道折：全量 32×4＝128 次；只看 3 面逆推 3×4＝12 次，源格、面向与四角完全相同。
        </p>
      </div>
    </section>
  );
}
