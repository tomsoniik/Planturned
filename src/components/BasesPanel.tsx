"use client";

/*
  Lista baz w projekcie: każda grupa połączonych elementów to osobna baza (baseGroups).
  Pokaż przybliża plan i zaznacza bazę, kosz ją usuwa.
*/
import { useMemo } from 'react';
import { MagnifyingGlassPlus, Trash } from '@phosphor-icons/react';
import { baseGroups, type PlacedItem } from '@/lib/builder';
import { useT } from './I18nProvider';
import styles from './BasesPanel.module.css';

export interface BaseInfo {
  items: PlacedItem[];
  /** Środek w układzie planu. */
  cx: number;
  cy: number;
  /** Najniższy poziom bazy. */
  floor: number;
}

export function useBases(items: PlacedItem[]): BaseInfo[] {
  return useMemo(
    () =>
      baseGroups(items).map((g) => {
        const xs = g.map((i) => i.x), ys = g.map((i) => i.y);
        return {
          items: g,
          cx: (Math.min(...xs) + Math.max(...xs)) / 2,
          cy: (Math.min(...ys) + Math.max(...ys)) / 2,
          floor: Math.min(...g.map((i) => i.floor || 0)),
        };
      }),
    [items],
  );
}

export default function BasesPanel({
  items,
  onShow,
  onDelete,
}: {
  items: PlacedItem[];
  onShow: (b: BaseInfo) => void;
  onDelete: (b: BaseInfo) => void;
}) {
  const t = useT();
  const bases = useBases(items);

  if (bases.length === 0) return <p className={styles.hint}>{t.bases.empty}</p>;

  return (
    <div className={styles.panel}>
      <p className={styles.hint}>{t.bases.hint2d}</p>
      <ul className={styles.list}>
        {bases.map((b, i) => {
          return (
            <li key={b.items[0].id} className={styles.row}>
              <div className={styles.info}>
                <strong>{t.bases.name(i + 1)}</strong>
                <span>
                  {t.projects.elements(b.items.length)}
                </span>
              </div>
              <div className={styles.actions}>
                <button className="icon-btn" onClick={() => onShow(b)} title={t.bases.show} aria-label={t.bases.show}>
                  <MagnifyingGlassPlus size={16} weight="bold" />
                </button>
                <button className="icon-btn danger" onClick={() => onDelete(b)} title={t.bases.remove} aria-label={t.bases.remove}>
                  <Trash size={16} weight="bold" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
