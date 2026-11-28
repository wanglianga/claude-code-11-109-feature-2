import { useMemo } from 'react';
import { resolveLabels } from '../domain/folding/artwork';
import { cornerSources } from '../domain/folding/engine';
import { CORNER_NAMES, SIDE_NAMES, type ArtworkOverrides, type Corner, type FoldPiece } from '../domain/folding/types';

const CELL = 220;
const PAD = 8;

/** 四角在“源面正向”坐标系中的位置（文字锚点） */
const CORNER_POS: Record<Corner, { x: number; y: number; anchor: 'start' | 'end' }> = {
  TL: { x: 10, y: 24, anchor: 'start' },
  TR: { x: CELL - 10, y: 24, anchor: 'end' },
  BR: { x: CELL - 10, y: CELL - 12, anchor: 'end' },
  BL: { x: 10, y: CELL - 12, anchor: 'start' },
};

interface FoldLayerViewProps {
  piece: FoldPiece;
  artwork: ArtworkOverrides;
  selected: boolean;
  onSelect?: (pieceId: string) => void;
}

/**
 * 单个可见面：先把源格某一面按正向画出四角标记，再对整组施加累计反射。
 * 文字随反射自然镜像/倒置——刻意不纠正为正向，以如实呈现折后朝向。
 */
export function FoldLayerView({ piece, artwork, selected, onSelect }: FoldLayerViewProps) {
  const labels = useMemo(
    () => resolveLabels(artwork, piece.origin.gx, piece.origin.gy, piece.side),
    [artwork, piece.origin.gx, piece.origin.gy, piece.side],
  );
  const { rx, ry } = piece.transform;
  const groupTransform = `translate(${rx ? CELL : 0} ${ry ? CELL : 0}) scale(${
    rx ? -1 : 1
  } ${ry ? -1 : 1})`;
  const sources = cornerSources(piece.transform);

  return (
    <svg
      viewBox={`0 0 ${CELL} ${CELL}`}
      className={`fold-face${selected ? ' fold-face--selected' : ''}${
        onSelect ? ' fold-face--clickable' : ''
      }`}
      role="img"
      aria-label={`源格 ${piece.origin.gx},${piece.origin.gy} 的${SIDE_NAMES[piece.side]}`}
      onClick={() => onSelect?.(piece.pieceId)}
    >
      <rect
        x={PAD / 2}
        y={PAD / 2}
        width={CELL - PAD}
        height={CELL - PAD}
        rx={6}
        fill="#ffffff"
        stroke={selected ? '#1d4ed8' : '#334155'}
        strokeWidth={selected ? 2.5 : 1.2}
      />
      <g transform={groupTransform}>
        {(Object.keys(CORNER_POS) as Corner[]).map((corner) => {
          const pos = CORNER_POS[corner];
          return (
            <text
              key={corner}
              x={pos.x}
              y={pos.y}
              textAnchor={pos.anchor}
              className="fold-corner-text"
            >
              {labels[corner]}
            </text>
          );
        })}
      </g>
      {/* 角来源提示不参与反射，保持界面文字可读 */}
      <text x={CELL / 2} y={CELL / 2 - 6} textAnchor="middle" className="fold-center-tag">
        {SIDE_NAMES[piece.side]}
      </text>
      <text x={CELL / 2} y={CELL / 2 + 12} textAnchor="middle" className="fold-center-sub">
        源 ({piece.origin.gx},{piece.origin.gy})
      </text>
      <text x={CELL / 2} y={CELL / 2 + 28} textAnchor="middle" className="fold-center-sub">
        显示左上←源{CORNER_NAMES[sources.TL]}
      </text>
    </svg>
  );
}

export { CELL as FOLD_FACE_SIZE };
