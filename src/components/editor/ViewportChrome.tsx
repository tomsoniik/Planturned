"use client";

/*
  Elementy nad planem: pasek widoku (opcje narzędzia po lewej, zoom i panel po prawej),
  pionowy rail narzędzi z podpisami przy lewej krawędzi i lista pięter przy prawej.
*/
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CaretDown, Plus, Stack } from '@phosphor-icons/react';
import { MenuList, useDismiss, type MenuEntry } from './TopBar';
import { useT } from '../I18nProvider';
import s from './EditorShell.module.css';

export interface ViewToggle {
  id: string;
  label: string;
  icon: ReactNode;
  /** Przełącznik włączony; undefined = zwykły przycisk. */
  on?: boolean;
  kbd?: string;
  /** Tylko ikona (podpis w dymku). */
  compact?: boolean;
  onClick: () => void;
}

/** Przycisk paska widoku z rozwijanym menu (np. zoom 100%). */
export function ViewMenu({ label, icon, entries }: { label: string; icon?: ReactNode; entries: MenuEntry[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  return (
    <div className={s.menuWrap} ref={ref}>
      <button className={s.viewBtn} data-on={open || undefined} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {icon}
        {label}
        <CaretDown size={11} weight="bold" />
      </button>
      {open && <MenuList entries={entries} onDone={() => setOpen(false)} align="right" />}
    </div>
  );
}

/** Pozycja paska widoku: przełącznik albo gotowy węzeł (np. menu zoomu). */
export type ViewItem = ViewToggle | { id: string; node: ReactNode };

/** Pasek widoku: po lewej opcje aktywnego narzędzia (np. Kształt), po prawej zoom i panel. */
export function ViewBar({ lead, groups }: { lead?: ReactNode; groups: ViewItem[][] }) {
  return (
    <div className={s.viewBar}>
      {lead ?? <span />}
      <div className={s.viewGroup} data-guide="viewbar">
        {groups.flatMap((g, gi) => [
          gi > 0 ? <span key={`rule${gi}`} className={s.viewRule} aria-hidden /> : null,
          ...g.map((b) =>
            'node' in b ? (
              <span key={b.id} style={{ display: 'contents' }}>
                {b.node}
              </span>
            ) : (
              <button
                key={b.id}
                className={s.viewBtn}
                data-on={b.on || undefined}
                aria-pressed={b.on}
                title={b.kbd ? `${b.label} (${b.kbd})` : b.label}
                aria-label={b.compact ? b.label : undefined}
                onClick={b.onClick}
              >
                {b.icon}
                {!b.compact && b.label}
              </button>
            ),
          ),
        ])}
      </div>
    </div>
  );
}

/** Przycisk paska opcji narzędzia: sama ikona, podpis w dymku pod spodem. */
export interface OptButton {
  id: string;
  label: string;
  icon: ReactNode;
  on: boolean;
  onClick: () => void;
}

/** Pasek opcji aktywnego narzędzia (lewy górny róg planu), jak w programach graficznych: grupy ikon. */
export function OptionsBar({ label, groups }: { label: string; groups: OptButton[][] }) {
  return (
    <div className={s.viewGroup} role="toolbar" aria-label={label}>
      {groups.flatMap((g, gi) => [
        gi > 0 ? <span key={`rule${gi}`} className={s.viewRule} aria-hidden /> : null,
        ...g.map((b) => (
          <button key={b.id} className={s.optBtn} data-on={b.on || undefined} aria-pressed={b.on} aria-label={b.label} onClick={b.onClick}>
            {b.icon}
            <span className={s.optTip} aria-hidden>
              {b.label}
            </span>
          </button>
        )),
      ])}
    </div>
  );
}

export interface ToolDef {
  id: string;
  label: string;
  icon: ReactNode;
  on: boolean;
  /** Krótki podpis pod ikoną (pełna nazwa i klawisz w dymku). */
  short: string;
  /** Klawisz narzędzia (w dymku). */
  kbd?: string;
  danger?: boolean;
  /** Narzędzie otwiera okno wyboru (róg w prawym dolnym rogu). */
  more?: boolean;
  onClick: () => void;
}

export function ToolRail({ tools }: { tools: ToolDef[] }) {
  const t = useT();
  return (
    <div className={s.rail} role="toolbar" aria-orientation="vertical" aria-label={t.shell.tools} data-guide="rail">
      {tools.map((tool) => (
        <button
          key={tool.id}
          className={s.tool}
          data-on={tool.on || undefined}
          data-danger={tool.danger || undefined}
          data-more={tool.more || undefined}
          aria-pressed={tool.on}
          aria-label={tool.label}
          onClick={tool.onClick}
        >
          {tool.icon}
          <span className={s.toolLabel} aria-hidden>
            {tool.short}
          </span>
          {/* pełna nazwa i klawisz od razu po najechaniu (zwykły title pojawia się po sekundzie) */}
          <span className={s.toolTip} aria-hidden>
            {tool.label}
            {tool.kbd && <kbd>{tool.kbd}</kbd>}
          </span>
        </button>
      ))}
    </div>
  );
}

export interface FloorRow {
  level: number;
  label: string;
  count: number;
}

/** Piętra planu: pionowa lista przy prawej krawędzi sceny (najwyższe u góry), plus dodaje piętro. */
export function FloorStack({ floors, current, onPick, onAdd }: { floors: FloorRow[]; current: number; onPick: (level: number) => void; onAdd: () => void }) {
  const t = useT();
  const listRef = useRef<HTMLDivElement>(null);
  // bieżące piętro zawsze widoczne (wysokie skybase'y mają kilkanaście pozycji)
  useEffect(() => {
    listRef.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [current]);
  return (
    <nav className={s.floors} aria-label={t.shell.floors} data-guide="floors">
      <div className={s.floorsHead}>
        <Stack size={14} weight="duotone" />
        <span>{t.shell.floors}</span>
        <button className={s.layerTool} onClick={onAdd} title={t.shell.addFloor} aria-label={t.shell.addFloor}>
          <Plus size={13} weight="bold" />
        </button>
      </div>
      <div className={s.floorList} ref={listRef}>
        {floors.map((f) => (
          <button key={f.level} className={s.layer} data-on={f.level === current || undefined} aria-current={f.level === current || undefined} onClick={() => onPick(f.level)}>
            <span>{f.label}</span>
            <em>{f.count || ''}</em>
          </button>
        ))}
      </div>
    </nav>
  );
}
