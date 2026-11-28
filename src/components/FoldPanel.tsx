import { useMemo, useState } from 'react';
import {
  validateCommandAgainstState,
} from '../domain/folding/validate';
import { finalState } from '../domain/folding/engine';
import {
  CORNERS,
  CORNER_NAMES,
  SIDE_NAMES,
  type Corner,
  type FoldDirection,
  type FoldOrientation,
} from '../domain/folding/types';
import { useProject } from '../state/ProjectContext';

const DIRECTION_LABELS: Record<FoldDirection, string> = {
  'right-to-left': '右半折到左半',
  'left-to-right': '左半折到右半',
  'bottom-to-top': '下半折到上半',
  'top-to-bottom': '上半折到下半',
};

const FOLD_PRESETS: Array<{ orientation: FoldOrientation; direction: FoldDirection }> = [
  { orientation: 'vertical', direction: 'right-to-left' },
  { orientation: 'vertical', direction: 'left-to-right' },
  { orientation: 'horizontal', direction: 'bottom-to-top' },
  { orientation: 'horizontal', direction: 'top-to-bottom' },
];

/** 左侧折令与网格控制面板 */
export function FoldPanel() {
  const { doc, dispatch, foldError } = useProject();
  const fold = doc.fold;
  const [cols, setCols] = useState(fold.grid.cols);
  const [rows, setRows] = useState(fold.grid.rows);
  const [gx, setGx] = useState(0);
  const [gy, setGy] = useState(0);
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [corner, setCorner] = useState<Corner>('TL');
  const [labelText, setLabelText] = useState('');

  // 当前态试折：在按钮上即时提示某方向是否合法（不等半/越界）
  const currentState = useMemo(() => {
    try {
      return finalState(fold.grid, fold.folds);
    } catch {
      return null;
    }
  }, [fold.grid, fold.folds]);

  const presetErrors = useMemo(() => {
    if (!currentState) return FOLD_PRESETS.map(() => '当前折序无法求值');
    return FOLD_PRESETS.map((p) => {
      const errs = validateCommandAgainstState(currentState, {
        id: 'preview',
        order: fold.folds.length,
        orientation: p.orientation,
        direction: p.direction,
      });
      return errs.length > 0 ? errs.join('；') : '';
    });
  }, [currentState, fold.folds.length]);

  const applyGrid = () => {
    const c = Math.floor(cols);
    const r = Math.floor(rows);
    if (c <= 0 || r <= 0) return;
    if (c === fold.grid.cols && r === fold.grid.rows) return;
    if (
      window.confirm(
        `更换为 ${c}×${r} 网格将清空当前折令，并使旧标注变为“来源待核”，是否继续？`,
      )
    ) {
      dispatch({ type: 'foldSetGrid', grid: { cols: c, rows: r } });
    } else {
      setCols(fold.grid.cols);
      setRows(fold.grid.rows);
    }
  };

  const activeAnnotation = fold.annotations.find((a) => a.status === 'source-stale');

  return (
    <section className="panel fold-control" aria-label="折页工艺编辑">
      <header className="panel__header">
        <h2>折页工艺</h2>
        <span className={`status-tag status-tag--${fold.status === 'confirmed' ? 'confirmed' : 'draft'}`}>
          {fold.status === 'confirmed' ? '已定稿' : '草稿'}
        </span>
      </header>

      {foldError && <div className="fold-error" role="alert">{foldError}</div>}
      {activeAnnotation && (
        <div className="fold-stale-banner" role="alert">
          检测到 {fold.annotations.filter((a) => a.status === 'source-stale').length} 条旧标注
          “来源待核”：折序已变更，请在右侧逐层核对后再确认。
        </div>
      )}

      {/* 网格设置 */}
      <h3>初始网格</h3>
      <div className="fold-grid-form">
        <label className="field">
          列数
          <input
            className="input"
            type="number"
            min={1}
            value={cols}
            onChange={(e) => setCols(Number(e.target.value))}
          />
        </label>
        <label className="field">
          行数
          <input
            className="input"
            type="number"
            min={1}
            value={rows}
            onChange={(e) => setRows(Number(e.target.value))}
          />
        </label>
        <button type="button" className="btn" onClick={applyGrid}>
          应用网格
        </button>
      </div>

      {/* 折令编辑 */}
      <h3>折令序列（{fold.folds.length} 道，必须等半）</h3>
      <div className="fold-preset-row">
        {FOLD_PRESETS.map((p, i) => {
          const err = presetErrors[i];
          return (
            <button
              key={p.direction}
              type="button"
              className="btn btn--small"
              title={err || '添加该折'}
              disabled={Boolean(err)}
              onClick={() =>
                dispatch({
                  type: 'foldAdd',
                  orientation: p.orientation,
                  direction: p.direction,
                })
              }
            >
              ＋ {DIRECTION_LABELS[p.direction]}
            </button>
          );
        })}
      </div>
      {presetErrors.some(Boolean) && (
        <p className="panel__hint">灰色按钮表示当前占用矩形下该方向不等半或会越界，不可加入。</p>
      )}

      <ol className="fold-command-list">
        {fold.folds.map((f, i) => (
          <li key={f.id} className="fold-command">
            <span className="fold-command__no">第 {i + 1} 折</span>
            <span>
              {f.orientation === 'vertical' ? '竖折' : '横折'} · {DIRECTION_LABELS[f.direction]}
            </span>
            <button
              type="button"
              className="btn btn--small btn--danger"
              onClick={() => dispatch({ type: 'foldRemove', foldId: f.id })}
            >
              撤销
            </button>
          </li>
        ))}
      </ol>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => dispatch({ type: 'foldReset' })}>
          清空折令
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => dispatch({ type: 'foldConfirm' })}
        >
          确认工艺定稿
        </button>
      </div>
      {fold.status === 'confirmed' && fold.confirmedFingerprint && (
        <p className="fingerprint-line">
          工艺指纹：<code>{fold.confirmedFingerprint}</code>，改折令或换源图即回到草稿。
        </p>
      )}

      {/* 源图替换 */}
      <h3>源图四角标记替换</h3>
      <div className="fold-art-form">
        <div className="fold-art-coords">
          <label className="field">
            源格列 x
            <input
              className="input"
              type="number"
              min={0}
              max={fold.grid.cols - 1}
              value={gx}
              onChange={(e) => setGx(Math.max(0, Number(e.target.value)))}
            />
          </label>
          <label className="field">
            y
            <input
              className="input"
              type="number"
              min={0}
              max={fold.grid.rows - 1}
              value={gy}
              onChange={(e) => setGy(Math.max(0, Number(e.target.value)))}
            />
          </label>
        </div>
        <div className="fold-art-coords">
          <label className="field">
            面
            <select
              className="input"
              value={side}
              onChange={(e) => setSide(e.target.value as 'front' | 'back')}
            >
              <option value="front">{SIDE_NAMES.front}</option>
              <option value="back">{SIDE_NAMES.back}</option>
            </select>
          </label>
          <label className="field">
            角
            <select
              className="input"
              value={corner}
              onChange={(e) => setCorner(e.target.value as Corner)}
            >
              {CORNERS.map((c) => (
                <option key={c} value={c}>
                  {CORNER_NAMES[c]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          标记文字（留空清除覆盖）
          <input
            className="input"
            value={labelText}
            placeholder={`默认：${SIDE_NAMES[side]}(${gx},${gy})${CORNER_NAMES[corner]}`}
            onChange={(e) => setLabelText(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => {
            dispatch({
              type: 'foldSetLabel',
              gx,
              gy,
              side,
              corner,
              text: labelText,
            });
            setLabelText('');
          }}
        >
          写入标记
        </button>
      </div>
    </section>
  );
}
