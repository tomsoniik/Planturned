"use client";

/*
  Paleta klocków po lewej: wszystkie klocki naraz, w grupach (podłogi, ściany, filary, dachy, inne).
  Kafelek pokazuje klocek dokładnie tak, jak rysuje go plan (ta sama skala dla wszystkich, więc widać,
  że filar jest mały, a ściana długa i cienka). Nazwa w dymku.
*/
import { useEffect, useRef } from 'react';
import type { BuildItem } from '@/lib/builder';
import { itemLabel } from '@/lib/i18n';
import { PIECE_GROUPS, pieceDef } from '@/lib/look';
import { drawPiece } from '../PlanCanvas';
import { useT } from '../I18nProvider';
import s from './Planner.module.css';

/** Tło kafelka (--tile w Planner.module.css): przez nie widać otwór w dachu i obwódkę filara. */
const TILE_BG = '#222429';

/** Klocek narysowany na małym płótnie. */
export function PieceCanvas({ def, unitsPx = 0.62, bg = TILE_BG }: { def: BuildItem; unitsPx?: number; bg?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawPiece(ref.current, def, bg, unitsPx);
  }, [def, unitsPx, bg]);
  return <canvas ref={ref} aria-hidden />;
}

export default function PiecePalette({ held, onPick }: { held: string | null; onPick: (id: string) => void }) {
  const t = useT();
  return (
    <nav className={`${s.pane} ${s.pieces}`} aria-label={t.planner.pieces} data-guide="pieces">
      <h2 className={s.piecesTitle}>{t.planner.pieces}</h2>
      {PIECE_GROUPS.map((g) => (
        <div key={g.id} className={s.group}>
          <h3 className={s.groupLabel}>{t.planner.groups[g.id]}</h3>
          <div className={s.tiles}>
            {g.parts.map((part) => {
              const def = pieceDef(part);
              if (!def) return null;
              const name = itemLabel(def, t);
              return (
                <button
                  key={part}
                  className={s.tile}
                  data-on={held === def.id || undefined}
                  data-tip={name}
                  data-tip-side="right"
                  aria-label={name}
                  aria-pressed={held === def.id}
                  onClick={() => onPick(def.id)}
                >
                  <PieceCanvas def={def} />
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
