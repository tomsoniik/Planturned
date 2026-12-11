"use client";

/*
  Edytor planu bazy. Jeden płaski plan (bez pięter), białe klocki, kolor tylko z malowania.
  Tryb pracy: wklejanie > klocek w ręku > narzędzie (Zaznacz, Kształt, Maluj, Wyburz).
  Ctrl znaczy "dużo naraz": z klockiem wypełnia obszar, przy malowaniu i wyburzaniu działa jak pędzel.
  Układ ekranu i style: components/planner (Planner.module.css).
*/
import React, { useState, useMemo, useRef, useEffect, use } from 'react';
import Link from 'next/link';
import {
  ArrowArcLeft,
  ArrowArcRight,
  ArrowLeft,
  ClockCounterClockwise,
  Circle,
  Compass,
  Copy,
  CopySimple,
  Cursor,
  DownloadSimple,
  FolderOpen,
  FrameCorners,
  Hammer,
  Hexagon,
  House,
  Keyboard,
  Minus,
  PaintBrush,
  Plus,
  Question,
  Square,
  Trash,
  X,
} from '@phosphor-icons/react';
import styles from '../builder.module.css';
import s from '@/components/planner/Planner.module.css';
import { useAppStore } from '@/store/useAppStore';
import { exportProject, updateProject, type Project } from '@/lib/projects';
import { useProjectSync } from '@/lib/share/useProjectSync';
import { mergeItems } from '@/lib/share/shared';
import HistoryModal from '@/components/share/HistoryModal';
import { itemLabel } from '@/lib/i18n';
import { useI18n } from '@/components/I18nProvider';
import LangSwitch from '@/components/LangSwitch';
import PlanCanvas, { layerOf } from '@/components/PlanCanvas';
import PiecePalette, { PieceCanvas } from '@/components/planner/PiecePalette';
import { Modal, MoreMenu } from '@/components/planner/Overlays';
import Guide, { guideSeen } from '@/components/planner/Guide';
import { loadProps } from '@/lib/props';
import { PAINT_COLORS, itemColor } from '@/lib/look';
import {
  BED_CLAIM_RADIUS,
  LEVEL_HEIGHT,
  SHAPE_KINDS,
  SHAPE_TURN,
  baseGroups,
  canFill,
  computeFill,
  computePaste,
  computePlacement,
  computeShape,
  findDef,
  fitShapeBox,
  getPolygonVertices,
  isPropId,
  isRoofLayer,
  newItemId,
  normalizeAngle,
  planFloor,
  pointInPolygon,
  removeItems,
  resnapDoors,
  roofSupported,
  roundLevel,
  shapeAnchor,
  shapeSizeLabel,
  snapGroupDelta,
  wallMissingPillars,
  type BuildItem,
  type PlacedItem,
  type ShapeBox,
  type ShapeKind,
  type ShapeLayer,
  type ShapeOptions,
} from '@/lib/builder';

type Tool = 'select' | 'shape' | 'paint' | 'demolish';

/** Stałe klawisze narzędzi (KeyboardEvent.code: to samo miejsce na każdym układzie klawiatury). */
const TOOL_KEYS: Record<Tool, { code: string; label: string }> = {
  select: { code: 'KeyV', label: 'V' },
  shape: { code: 'KeyS', label: 'S' },
  paint: { code: 'KeyB', label: 'B' },
  demolish: { code: 'KeyX', label: 'X' },
};

function shapeIcon(kind: ShapeKind, size: number) {
  if (kind === 'rect') return <Square size={size} weight="bold" />;
  if (kind === 'hex') return <Hexagon size={size} weight="bold" />;
  return <Circle size={size} weight="bold" />;
}

const shapeClassFor = (def: BuildItem) => {
  switch (def.shape) {
    case 'bed': return styles.shapeBed;
    case 'wall': return def.part === 'rampart' ? styles.shapeRampart : styles.shapeWall;
    case 'pillar': return def.part === 'post' ? styles.shapePost : styles.shapePillar;
    case 'triangle': return styles.shapeTriangle;
    case 'hatch': return styles.shapeHatch;
    default: return styles.shapeSquare;
  }
};

const itemTransform = (def: BuildItem, rotation: number) =>
  def.shape === 'triangle'
    ? `translate(-50%, -66.666%) rotate(${rotation}deg)`
    : `translate(-50%, -50%) rotate(${rotation}deg)`;

/** Wnętrze podglądu w DOM (otwór, stopnie schodów). */
const renderInterior = (def: BuildItem) => {
  if (def.part === 'hole') return <span className={styles.holeCut} />;
  if (def.part === 'tri_hole') return <span className={styles.triHoleCut} />;
  if (def.part === 'stairs') return <span className={styles.stairsSteps} />;
  return null;
};

/** Obrys elementu do trafiania kursorem (jak w rzucie: ściana 60x5, filar 10x10...), z małym zapasem. */
const hitPolygon = (item: PlacedItem, def: BuildItem) => {
  if (def.shape === 'square' || def.shape === 'triangle') return getPolygonVertices(def.shape, item.x, item.y, item.rotation);
  const half: Record<string, [number, number]> = { wall: [30, 4], pillar: [6, 6], hatch: [11, 11], bed: [10, 20] };
  const [hw, hh] = half[def.shape] ?? [5, 5];
  const r = (item.rotation * Math.PI) / 180, c = Math.cos(r), sn = Math.sin(r);
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => ({ x: item.x + x * c - y * sn, y: item.y + x * sn + y * c }));
};

const isTypingTarget = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

/** Baza (połączone elementy) z ostatnio postawionym elementem: na niej otwiera się plan. */
const newestBase = (items: PlacedItem[]) => {
  const last = items.at(-1);
  return last ? baseGroups(items).find(g => g.some(i => i.id === last.id)) : undefined;
};

/** Kolory do malowania: biel (zdejmuje kolor) i paleta. value null = mieszane (nic nie zaznaczone). */
function Swatches({ value, onPick }: { value: string | null; onPick: (c: string) => void }) {
  const { t } = useI18n();
  const p = t.planner;
  return (
    <div className={s.swatches} role="radiogroup" aria-label={p.tools.paint}>
      <button
        className={s.swatch}
        data-white
        data-on={value === '' || undefined}
        style={{ '--c': '#f5f6f8' } as React.CSSProperties}
        role="radio"
        aria-checked={value === ''}
        aria-label={p.white}
        data-tip={p.white}
        onClick={() => onPick('')}
      />
      {PAINT_COLORS.map(c => (
        <button
          key={c}
          className={s.swatch}
          data-on={value === c || undefined}
          style={{ '--c': c } as React.CSSProperties}
          role="radio"
          aria-checked={value === c}
          aria-label={p.colorAria(c)}
          onClick={() => onPick(c)}
        />
      ))}
    </div>
  );
}

export default function BuilderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = use(params);
  /** ?ws=...: baza z cudzej kolekcji; kod dostępu bierzemy z listy wpisanych kodów (nie z adresu). */
  const wsParam = use(searchParams).ws;
  const ws = typeof wsParam === 'string' ? wsParam : null;
  const { addNotification } = useAppStore();
  const { t } = useI18n();
  const p = t.planner;

  // --- Elementy i historia ---
  const [placedItems, setPlacedItems] = useState<PlacedItem[]>([]);
  const [past, setPast] = useState<PlacedItem[][]>([]);
  const [future, setFuture] = useState<PlacedItem[][]>([]);
  const placedItemsRef = useRef<PlacedItem[]>([]);
  useEffect(() => {
    placedItemsRef.current = placedItems;
  }, [placedItems]);

  const pushPast = (snapshot: PlacedItem[]) => {
    setPast(prev => {
      const next = [...prev, snapshot];
      return next.length > 50 ? next.slice(next.length - 50) : next;
    });
    setFuture([]);
  };
  const commitAction = (newItems: PlacedItem[]) => {
    pushPast(placedItemsRef.current);
    setPlacedItems(newItems);
  };
  const undo = () => {
    if (past.length === 0) return;
    setFuture(f => [...f, placedItemsRef.current]);
    setPlacedItems(past[past.length - 1]);
    setPast(v => v.slice(0, v.length - 1));
  };
  const redo = () => {
    if (future.length === 0) return;
    setPast(v => [...v, placedItemsRef.current]);
    setPlacedItems(future[future.length - 1]);
    setFuture(f => f.slice(0, f.length - 1));
  };

  // --- Narzędzia ---
  const [tool, setTool] = useState<Tool>('select');
  /** Klocek w ręku (id definicji). */
  const [held, setHeld] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  /** Kolor pędzla; '' = biel (zdejmuje kolor). */
  const [paintColor, setPaintColor] = useState(PAINT_COLORS[0]);
  const [shapeOpts, setShapeOpts] = useState<ShapeOptions>({ kind: 'ellipse', material: 'maple', layer: 'floor', ring: 0 });
  const [clipboard, setClipboard] = useState<PlacedItem[]>([]);
  /** Wklejanie: podgląd schowka pod kursorem; turn = liczba obrotów o 90°. */
  const [paste, setPaste] = useState<{ turn: number } | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  /** Ramka zaznaczania; add: z Shift/Ctrl dokłada do zaznaczenia. */
  const [selectionBox, setSelectionBox] = useState<{ startX: number; startY: number; endX: number; endY: number; add: boolean } | null>(null);
  /** Wypełnianie obszaru: Ctrl + przeciągnięcie z klockiem w ręku. */
  const [fillBox, setFillBox] = useState<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  /** Ramka kształtu przed postawieniem: rysowana przeciągnięciem, potem rozciągana uchwytami i przesuwana. */
  const [shapeDraft, setShapeDraft] = useState<ShapeBox | null>(null);
  const [shapeOp, setShapeOp] = useState<
    | { kind: 'size'; anchor: { x: number; y: number }; fx: number | null; fy: number | null }
    | { kind: 'move'; start: { x: number; y: number }; a0: { x: number; y: number } }
    | null
  >(null);
  const [dragState, setDragState] = useState<{
    startMousePos: { x: number; y: number };
    initialItems: PlacedItem[];
    preDragState: PlacedItem[];
    dx: number;
    dy: number;
  } | null>(null);
  /** Pędzel (Ctrl + wciśnięty lewy): maluje albo wyburza wszystko pod kursorem, jeden krok cofania na całe pociągnięcie. */
  const brushRef = useRef<{ before: PlacedItem[]; ids: Set<string> } | null>(null);
  const [brushCount, setBrushCount] = useState<number | null>(null);

  // --- Okna ---
  const [keysOpen, setKeysOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  // --- Wczytanie, autozapis i współpraca na żywo ---
  /** Zmiana z zewnątrz (inna osoba, połączenie zmian): historia cofania też ją dostaje, żeby Ctrl Z jej nie zjadł. */
  const applyRemote = (next: PlacedItem[]) => {
    const cur = placedItemsRef.current;
    // Ktoś inny usunął co najmniej połowę planu: właściciel dowiaduje się od razu, jak to odkręcić
    if (!ws && project && cur.length >= 10 && next.length <= cur.length / 2) addNotification(p.sync.bigRemoteDelete, 'error');
    setPast(v => v.map(snap => mergeItems(cur, snap, next)));
    setFuture(v => v.map(snap => mergeItems(cur, snap, next)));
    placedItemsRef.current = next;
    setPlacedItems(next);
  };
  const loadItems = (proj: Project): PlacedItem[] => {
    // Dawny tryb skybase (z usuniętego widoku 3D) opuszczał świat pod bazą: elementy dostają swoją prawdziwą wysokość
    if (proj.scene?.mode !== 'sky') return proj.items;
    const lift = proj.scene.skyHeight / LEVEL_HEIGHT;
    const items = proj.items.map(i => ({ ...i, floor: roundLevel((i.floor || 0) + lift) }));
    updateProject(id, { items, scene: { ...proj.scene, mode: 'ground' } });
    return items;
  };
  const { project, notFound, pending, sync, guest, readOnly, rename: renameProject, refresh } = useProjectSync({
    id,
    ws,
    items: placedItems,
    applyRemote,
    onLoad: loadItems,
    onBlocked: () => addNotification(p.sync.viewOnlyBlocked, 'error'),
    busy: !!(dragState || selectionBox || fillBox || shapeOp || brushCount !== null),
  });

  // Starsze projekty: po wczytaniu rekwizytów drzwi na wysokość jak w grze, rekwizyty spoza katalogu znikają
  useEffect(() => {
    if (!project) return;
    let alive = true;
    loadProps().then(props => alive && setPlacedItems(items => {
      const known = props.length ? items.filter(i => !isPropId(i.itemId) || findDef(i.itemId)) : items;
      return resnapDoors(known.length === items.length ? items : known);
    }));
    return () => {
      alive = false;
    };
  }, [project]);

  /**
   * Poziom planu: najniższy poziom z elementami (stare projekty z 3D mają poziomy wyżej, np. 9 dla skybase'a).
   * Nowe klocki stają na nim, a łapią się krawędzi elementów z tego samego poziomu.
   */
  const level = useMemo(() => (placedItems.length ? Math.min(...placedItems.map(planFloor)) : 0), [placedItems]);

  // --- Widok ---
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [scale, setScale] = useState(1);
  const [isPanning, setIsPanning] = useState(false);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [hoverId, setHoverId] = useState<string | null>(null);
  const mousePosRef = useRef({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  /** Plan dopasowany do elementów (zoom i środek), z marginesem; bez elementów: punkt 0,0 na środku. */
  const fitItems = (items: PlacedItem[]) => {
    const r = containerRef.current?.getBoundingClientRect();
    if (!r) return;
    if (items.length === 0) {
      setScale(1);
      setPan({ x: r.width / 2, y: r.height / 2 });
      return;
    }
    const xs = items.map(i => i.x), ys = items.map(i => i.y);
    const w = Math.max(...xs) - Math.min(...xs) + 120, h = Math.max(...ys) - Math.min(...ys) + 120;
    // panele zasłaniają brzegi: dopasowanie do środkowej części ekranu, mała baza max 150%
    const next = Math.min(1.5, Math.max(0.2, Math.min((r.width - 420) / w, (r.height - 180) / h) * 0.9));
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    setScale(next);
    setPan({ x: r.width / 2 - cx * next, y: r.height / 2 - cy * next });
  };

  // Widok na ostatnio budowanej bazie przy pierwszym wczytaniu
  const centeredRef = useRef(false);
  useEffect(() => {
    if (!project || centeredRef.current) return;
    centeredRef.current = true;
    fitItems(newestBase(project.items) ?? []);
  }, [project]);

  // Blokada przewijania strony kółkiem nad płótnem
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const preventScroll = (e: WheelEvent) => {
      if (el.contains(e.target as Node)) e.preventDefault();
    };
    document.addEventListener('wheel', preventScroll, { passive: false });
    return () => document.removeEventListener('wheel', preventScroll);
  }, []);

  const heldDef = held ? findDef(held) : undefined;
  const mode: 'paste' | 'place' | Tool = paste ? 'paste' : heldDef ? 'place' : tool;
  const shapeActive = mode === 'shape';

  /** Element pod punktem planu: wyższy poziom, potem wyższa warstwa (dach > filar > ściana > płyta) wygrywa. */
  const hitTest = (pt: { x: number; y: number }) => {
    let best: string | null = null;
    let bestZ = -Infinity;
    for (const item of placedItems) {
      if (Math.abs(item.x - pt.x) > 45 || Math.abs(item.y - pt.y) > 45) continue;
      const def = findDef(item.itemId);
      if (!def) continue;
      const z = planFloor(item) * 40 + layerOf(def);
      if (z >= bestZ && pointInPolygon(pt, hitPolygon(item, def))) {
        best = item.id;
        bestZ = z;
      }
    }
    return best;
  };

  // --- Podglądy ---
  const placement = heldDef && mode === 'place'
    ? computePlacement({ def: heldDef, items: placedItems, cursor: mousePos, floor: level, turn })
    : null;
  const previewItem = placement?.preview ?? null;
  const isValidPlacement = placement?.valid ?? false;
  const pastePreview = useMemo(
    () => (paste && clipboard.length > 0
      ? computePaste({ clip: clipboard, items: placedItems, cursor: mousePos, floor: level, turn: paste.turn })
      : null),
    [paste, clipboard, placedItems, mousePos, level],
  );
  const snapPoint = pastePreview?.snapPoint ?? placement?.snapPoint ?? null;
  const fillPreview = useMemo(() => {
    const def = fillBox && held ? findDef(held) : undefined;
    return fillBox && def ? computeFill({ def, items: placedItems, a: fillBox.a, b: fillBox.b, floor: level, turn }) : [];
  }, [fillBox, held, placedItems, level, turn]);
  const shapePreview = useMemo(
    () => (shapeActive && shapeDraft ? computeShape({ opts: shapeOpts, items: placedItems, box: shapeDraft, floor: level }) : null),
    [shapeActive, shapeDraft, shapeOpts, placedItems, level],
  );

  // --- Kształt ---
  /** Osie ramki: u wzdłuż szerokości, v wzdłuż wysokości. */
  const shapeAxes = (rotation: number) => {
    const r = (rotation * Math.PI) / 180;
    return { u: { x: Math.cos(r), y: Math.sin(r) }, v: { x: -Math.sin(r), y: Math.cos(r) } };
  };
  const commitShape = () => {
    if (shapePreview && shapePreview.items.length > 0) {
      commitAction([...placedItems, ...shapePreview.items.map(i => ({ ...i, id: newItemId() }))]);
    }
    setShapeDraft(null);
    setShapeOp(null);
  };
  /** Uchwyt (hx, hy: 0, 0.5 albo 1 wzdłuż osi ramki): zaczep przechodzi na przeciwną stronę, uchwyt krawędzi zmienia jedną oś. */
  const startShapeResize = (e: React.PointerEvent, hx: number, hy: number) => {
    if (e.button !== 0 || !shapeDraft) return;
    e.stopPropagation();
    const { u, v } = shapeAxes(shapeDraft.rotation);
    const { w, h } = shapeDraft.fit;
    const ax = hx === 0 ? 1 : 0, ay = hy === 0 ? 1 : 0;
    const anchor = { x: shapeDraft.a.x + u.x * w * ax + v.x * h * ay, y: shapeDraft.a.y + u.y * w * ax + v.y * h * ay };
    setShapeOp({ kind: 'size', anchor, fx: hx === 0.5 ? w : null, fy: hy === 0.5 ? h : null });
    containerRef.current?.setPointerCapture(e.pointerId);
  };
  const startShapeMove = (e: React.PointerEvent) => {
    if (e.button !== 0 || !shapeDraft) return;
    e.stopPropagation();
    setShapeOp({ kind: 'move', start: mousePosRef.current, a0: shapeDraft.a });
    containerRef.current?.setPointerCapture(e.pointerId);
  };
  /** R przy narysowanej ramce: obrót o 30° wokół jej środka. */
  const rotateShape = () => {
    if (!shapeDraft) return;
    const { a, rotation, fit } = shapeDraft;
    const o = shapeAxes(rotation), n = shapeAxes(rotation + SHAPE_TURN);
    const c = { x: a.x + (o.u.x * fit.w + o.v.x * fit.h) / 2, y: a.y + (o.u.y * fit.w + o.v.y * fit.h) / 2 };
    const na = { x: c.x - (n.u.x * fit.w + n.v.x * fit.h) / 2, y: c.y - (n.u.y * fit.w + n.v.y * fit.h) / 2 };
    setShapeDraft({ a: { x: Math.round(na.x * 1000) / 1000, y: Math.round(na.y * 1000) / 1000 }, rotation: normalizeAngle(rotation + SHAPE_TURN), fit });
  };
  const pickShapeKind = (kind: ShapeKind) => {
    setShapeOpts(o => ({ ...o, kind }));
    setShapeDraft(d => (d ? { ...d, fit: fitShapeBox(kind, d.fit.w, d.fit.h) } : d));
  };

  // --- Wybór klocka i narzędzia ---
  const pickPiece = (pieceId: string) => {
    setPaste(null);
    setShapeDraft(null);
    setHeld(prev => (prev === pieceId ? null : pieceId));
    setTurn(0);
    if (tool !== 'select') setTool('select');
  };
  const pickTool = (next: Tool) => {
    setHeld(null);
    setPaste(null);
    setShapeDraft(null);
    setShapeOp(null);
    setTurn(0);
    // drugi klik w aktywne narzędzie wraca do zaznaczania
    setTool(next === tool && mode === next && next !== 'select' ? 'select' : next);
  };

  // --- Edycja ---
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedList = useMemo(() => placedItems.filter(i => selectedSet.has(i.id)), [placedItems, selectedSet]);

  const deselect = () => setSelectedIds([]);
  const deleteSelection = () => {
    if (selectedIds.length === 0) return;
    commitAction(removeItems(placedItems, new Set(selectedIds)));
    setSelectedIds([]);
  };
  const paintItems = (targets: string[], color: string) => {
    const set = new Set(targets);
    commitAction(placedItems.map(item => (set.has(item.id) ? { ...item, customColor: color || undefined } : item)));
  };
  const copySelection = () => {
    if (selectedList.length === 0) return;
    setClipboard(selectedList);
    addNotification(p.copied(selectedList.length), 'success');
  };
  const startPaste = (items: PlacedItem[]) => {
    if (items.length === 0) return;
    setClipboard(items);
    setHeld(null);
    setShapeDraft(null);
    deselect();
    setPaste({ turn: 0 });
  };
  const duplicateSelection = () => startPaste(selectedList);
  const commitPaste = (keepPasting: boolean) => {
    if (!pastePreview) return;
    if (!pastePreview.valid) {
      addNotification(pastePreview.items.length === 0 ? p.pasteSame : p.pasteOverlap, 'error');
      return;
    }
    const newItems = pastePreview.items.map(i => ({ ...i, id: newItemId() }));
    commitAction([...placedItems, ...newItems]);
    setSelectedIds(newItems.map(i => i.id));
    if (!keepPasting) setPaste(null);
  };
  const selectAll = () => setSelectedIds(placedItems.map(i => i.id));
  const exportNow = () => project && exportProject({ ...project, items: placedItems });
  const clearPlan = () => {
    if (placedItems.length > 0 && window.confirm(p.confirmClear)) {
      commitAction([]);
      deselect();
    }
  };

  // --- Pędzel ---
  /** Pociągnięcie pędzla po klocku: malowanie albo wyburzanie bez wpisu do historii (wpis dostaje całe pociągnięcie). */
  const brushHit = (hit: string | null) => {
    const b = brushRef.current;
    if (!b || !hit || b.ids.has(hit)) return;
    b.ids.add(hit);
    setBrushCount(b.ids.size);
    if (tool === 'demolish') setPlacedItems(prev => removeItems(prev, new Set([hit])));
    else setPlacedItems(prev => prev.map(i => (i.id === hit ? { ...i, customColor: paintColor || undefined } : i)));
  };
  const startBrush = (e: React.PointerEvent) => {
    brushRef.current = { before: placedItemsRef.current, ids: new Set() };
    setBrushCount(0);
    containerRef.current?.setPointerCapture(e.pointerId);
    brushHit(hitTest(mousePosRef.current));
  };
  const endBrush = () => {
    const b = brushRef.current;
    if (!b) return;
    if (b.ids.size > 0) pushPast(b.before);
    brushRef.current = null;
    setBrushCount(null);
  };

  // --- Mysz ---
  const toPlan = (e: React.PointerEvent | React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return mousePosRef.current;
    return { x: (e.clientX - rect.left - pan.x) / scale, y: (e.clientY - rect.top - pan.y) / scale };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) {
      setIsPanning(true);
      containerRef.current?.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    const pt = toPlan(e);
    mousePosRef.current = pt;
    const ctrl = e.ctrlKey || e.metaKey;

    if (mode === 'paste') {
      commitPaste(e.shiftKey);
      return;
    }

    if (mode === 'shape') {
      // klik obok narysowanej ramki stawia jej kształt i zaczyna następny
      if (shapeDraft) commitShape();
      const snap = shapeAnchor(placedItems, pt, level, shapeOpts.layer);
      const rotation = normalizeAngle((snap.rotation ?? 0) + turn * SHAPE_TURN);
      setShapeDraft({ a: snap.point, rotation, fit: fitShapeBox(shapeOpts.kind, 0, 0) });
      setShapeOp({ kind: 'size', anchor: snap.point, fx: null, fy: null });
      containerRef.current?.setPointerCapture(e.pointerId);
      return;
    }

    if (mode === 'place' && heldDef) {
      // Ctrl + przeciągnięcie: wypełnianie obszaru (stawia się po puszczeniu przycisku)
      if (ctrl && canFill(heldDef)) {
        setFillBox({ a: pt, b: pt });
        containerRef.current?.setPointerCapture(e.pointerId);
        return;
      }
      if (previewItem && isValidPlacement) {
        commitAction([...placedItems, { id: newItemId(), itemId: previewItem.itemId, x: previewItem.x, y: previewItem.y, rotation: previewItem.rotation, floor: previewItem.floor ?? level }]);
      }
      return;
    }

    const hit = hitTest(pt);

    if (mode === 'paint' || mode === 'demolish') {
      if (ctrl) {
        startBrush(e);
        return;
      }
      if (!hit) return;
      if (mode === 'demolish') commitAction(removeItems(placedItems, new Set([hit])));
      // klik w zaznaczony klocek maluje całe zaznaczenie
      else paintItems(selectedSet.has(hit) ? selectedIds : [hit], paintColor);
      return;
    }

    // Zaznacz
    const add = e.shiftKey || ctrl;
    if (!hit) {
      setSelectionBox({ startX: pt.x, startY: pt.y, endX: pt.x, endY: pt.y, add });
      return;
    }
    if (add) {
      setSelectedIds(ids => (ids.includes(hit) ? ids.filter(i => i !== hit) : [...ids, hit]));
      return;
    }
    const group = selectedSet.has(hit) ? selectedIds : [hit];
    if (!selectedSet.has(hit)) setSelectedIds([hit]);
    setDragState({ startMousePos: pt, initialItems: placedItems.filter(i => group.includes(i.id)), preDragState: placedItems, dx: 0, dy: 0 });
    containerRef.current?.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isPanning) {
      setPan(prev => ({ x: prev.x + e.movementX, y: prev.y + e.movementY }));
      return;
    }
    const pt = toPlan(e);
    setMousePos(pt);
    mousePosRef.current = pt;

    // pędzel: trwa albo zaczyna się, gdy w trakcie przytrzymania wciśniesz Ctrl
    if ((mode === 'paint' || mode === 'demolish') && (e.buttons & 1)) {
      if (!brushRef.current && (e.ctrlKey || e.metaKey)) startBrush(e);
      else brushHit(hitTest(pt));
    }

    if (!dragState && !selectionBox && (mode === 'select' || mode === 'paint' || mode === 'demolish')) {
      const hit = hitTest(pt);
      if (hit !== hoverId) setHoverId(hit);
    } else if (hoverId) {
      setHoverId(null);
    }

    if (dragState) {
      const moving = new Set(dragState.initialItems.map(i => i.id));
      const { dx, dy } = snapGroupDelta(
        dragState.initialItems,
        placedItems.filter(i => !moving.has(i.id)),
        { x: pt.x - dragState.startMousePos.x, y: pt.y - dragState.startMousePos.y },
      );
      setDragState(prev => (prev ? { ...prev, dx, dy } : null));
    } else if (selectionBox) {
      setSelectionBox(prev => (prev ? { ...prev, endX: pt.x, endY: pt.y } : null));
    } else if (fillBox) {
      setFillBox(prev => (prev ? { ...prev, b: pt } : null));
    } else if (shapeOp && shapeDraft) {
      if (shapeOp.kind === 'move') {
        const raw = { x: shapeOp.a0.x + pt.x - shapeOp.start.x, y: shapeOp.a0.y + pt.y - shapeOp.start.y };
        // prostokąt przyciąga narożnik do rogów płyt, inne kształty przesuwają się co pół płyty
        const a = shapeOpts.kind === 'rect'
          ? shapeAnchor(placedItems, raw, level, shapeOpts.layer).point
          : { x: Math.round(raw.x / 30) * 30, y: Math.round(raw.y / 30) * 30 };
        if (a.x !== shapeDraft.a.x || a.y !== shapeDraft.a.y) setShapeDraft({ ...shapeDraft, a });
      } else {
        const { u, v } = shapeAxes(shapeDraft.rotation);
        const d = { x: pt.x - shapeOp.anchor.x, y: pt.y - shapeOp.anchor.y };
        const fit = fitShapeBox(shapeOpts.kind, shapeOp.fx ?? d.x * u.x + d.y * u.y, shapeOp.fy ?? d.x * v.x + d.y * v.y, e.shiftKey);
        const a = shapeOp.anchor;
        if (fit.w !== shapeDraft.fit.w || fit.h !== shapeDraft.fit.h || a.x !== shapeDraft.a.x || a.y !== shapeDraft.a.y) {
          setShapeDraft({ ...shapeDraft, a, fit });
        }
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsPanning(false);
    if (containerRef.current?.hasPointerCapture(e.pointerId)) containerRef.current.releasePointerCapture(e.pointerId);
    endBrush();

    if (dragState) {
      if (dragState.dx !== 0 || dragState.dy !== 0) {
        const moved = new Map(dragState.initialItems.map(i => [i.id, i]));
        setPlacedItems(prev => prev.map(item => {
          const initial = moved.get(item.id);
          return initial ? { ...item, x: initial.x + dragState.dx, y: initial.y + dragState.dy } : item;
        }));
        pushPast(dragState.preDragState);
      }
      setDragState(null);
    }

    if (selectionBox) {
      const minX = Math.min(selectionBox.startX, selectionBox.endX), maxX = Math.max(selectionBox.startX, selectionBox.endX);
      const minY = Math.min(selectionBox.startY, selectionBox.endY), maxY = Math.max(selectionBox.startY, selectionBox.endY);
      if (maxX - minX > 5 || maxY - minY > 5) {
        const inBox = placedItems.filter(i => i.x >= minX && i.x <= maxX && i.y >= minY && i.y <= maxY).map(i => i.id);
        setSelectedIds(selectionBox.add ? [...new Set([...selectedIds, ...inBox])] : inBox);
      } else if (!selectionBox.add) {
        deselect();
      }
      setSelectionBox(null);
    }

    if (fillBox) {
      if (fillPreview.length > 0) commitAction([...placedItems, ...fillPreview.map(i => ({ ...i, id: newItemId() }))]);
      setFillBox(null);
    }

    if (shapeOp) setShapeOp(null);
  };

  /** Dwuklik w element: cała baza (połączone elementy); z Shift/Ctrl dokłada ją do zaznaczenia. */
  const handleDoubleClick = (e: React.MouseEvent) => {
    if (mode !== 'select') return;
    const hit = hitTest(toPlan(e));
    if (!hit) return;
    const group = baseGroups(placedItems).find(g => g.some(i => i.id === hit));
    if (!group) return;
    const ids = group.map(i => i.id);
    setSelectedIds(e.shiftKey || e.ctrlKey || e.metaKey ? [...new Set([...selectedIds, ...ids])] : ids);
  };

  const zoomAt = (mouseX: number, mouseY: number, newScale: number) => {
    const cx = (mouseX - pan.x) / scale, cy = (mouseY - pan.y) / scale;
    setPan({ x: mouseX - cx * newScale, y: mouseY - cy * newScale });
    setScale(newScale);
  };
  const handleWheel = (e: React.WheelEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? Math.min(scale * 1.1, 4) : Math.max(scale / 1.1, 0.2));
  };
  const zoomTo = (next: number) => {
    const r = containerRef.current?.getBoundingClientRect();
    if (r) zoomAt(r.width / 2, r.height / 2, Math.min(4, Math.max(0.2, next)));
  };

  // Przeciągane elementy rysuje osobna warstwa płótna z przesunięciem (plan nie przebudowuje się przy każdym ruchu)
  const draggedItems = dragState ? dragState.initialItems : null;
  const canvasItems = useMemo(() => {
    if (!draggedItems) return placedItems;
    const ids = new Set(draggedItems.map(i => i.id));
    return placedItems.filter(i => !ids.has(i.id));
  }, [placedItems, draggedItems]);
  const canvasHover = useMemo(
    () => (hoverId && !dragState && (mode === 'paint' || mode === 'demolish')
      ? { id: hoverId, mode: mode === 'demolish' ? 'remove' as const : 'paint' as const, color: paintColor }
      : null),
    [hoverId, dragState, mode, paintColor],
  );
  const canvasDrag = useMemo(
    () => (dragState ? { items: dragState.initialItems, dx: dragState.dx, dy: dragState.dy } : null),
    [dragState],
  );

  // Samouczek startuje sam przy pierwszym wejściu do edytora
  useEffect(() => {
    if (!project || guideOpen || guideSeen('planner')) return;
    const timer = setTimeout(() => setGuideOpen(true), 600);
    return () => clearTimeout(timer);
  }, [project, guideOpen]);

  // --- Klawiatura ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();

      if (e.key === 'Escape') {
        if (fillBox) setFillBox(null);
        else if (paste) setPaste(null);
        else if (held) setHeld(null);
        else if (shapeDraft) {
          setShapeDraft(null);
          setShapeOp(null);
        } else if (selectedIds.length) deselect();
        else setTool('select');
        return;
      }
      if (e.key === 'Enter' && shapeActive && shapeDraft) {
        e.preventDefault();
        commitShape();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelection();
        return;
      }
      if (mod) {
        if (k === 'z' && !e.shiftKey) undo();
        else if (k === 'y' || (k === 'z' && e.shiftKey)) redo();
        else if (k === 'a') selectAll();
        else if (k === 'c') copySelection();
        else if (k === 'd') duplicateSelection();
        else if (k === 'v' && clipboard.length > 0) startPaste(clipboard);
        else return;
        e.preventDefault();
        return;
      }
      if (e.code === 'KeyR') {
        if (paste) setPaste(v => (v ? { turn: v.turn + 1 } : v));
        else if (shapeActive && shapeDraft) rotateShape();
        else if (heldDef || shapeActive) setTurn(v => v + 1);
        return;
      }
      const next = (Object.keys(TOOL_KEYS) as Tool[]).find(tl => TOOL_KEYS[tl].code === e.code);
      if (next) pickTool(next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (notFound) {
    return (
      <div className={styles.missing}>
        <h1>{guest ? p.sync.missingTitle : p.notFoundTitle}</h1>
        <p>{guest ? (sync === 'denied' ? p.sync.revokedText : p.sync.missingText) : p.notFoundText}</p>
        <Link href="/builder" className="btn btn-primary">{t.common.myProjects}</Link>
      </div>
    );
  }

  // --- Podpowiedź: co teraz zrobi klik ---
  const hint: { text: string; tone: 'accent' | 'bad' | 'idle' } = fillBox
    ? { text: p.hint.fill(fillPreview.length), tone: fillPreview.length ? 'accent' : 'bad' }
    : brushCount !== null
    ? { text: tool === 'demolish' ? p.hint.demolish : p.hint.painting(brushCount), tone: 'accent' }
    : mode === 'paste' && pastePreview
    ? { text: p.hint.paste(pastePreview.items.length), tone: 'accent' }
    : mode === 'shape'
    ? shapePreview
      ? {
          text: shapePreview.total > 0 && shapePreview.items.length === 0
            ? shapeOpts.layer === 'roof' ? p.hint.roof : p.shape.nothing
            : p.shape.editing(shapePreview.items.length, shapePreview.total),
          tone: shapePreview.items.length ? 'accent' : 'bad',
        }
      : { text: p.shape.hint, tone: 'accent' }
    : mode === 'place' && heldDef
    ? {
        text: heldDef.shape === 'hatch' && !isValidPlacement
          ? p.hint.hatch
          : heldDef.shape === 'wall' && previewItem && wallMissingPillars(heldDef, previewItem, placedItems)
            ? p.hint.wall
            : isRoofLayer(heldDef) && previewItem && !roofSupported(heldDef, previewItem, placedItems)
              ? p.hint.roof
              : canFill(heldDef) ? p.hint.placingFill(itemLabel(heldDef, t)) : p.hint.placing(itemLabel(heldDef, t)),
        tone: previewItem && !isValidPlacement ? 'bad' : 'accent',
      }
    : mode === 'paint'
    ? { text: p.hint.paint, tone: 'accent' }
    : mode === 'demolish'
    ? { text: p.hint.demolish, tone: 'bad' }
    : selectedIds.length
    ? { text: p.hint.select, tone: 'idle' }
    : { text: p.hint.idle, tone: 'idle' };

  /** Ramka kształtu: przerywany obrys, 8 uchwytów (stały rozmiar na ekranie), wymiary w metrach nad nią. */
  const renderShapeBox = () => {
    if (!shapeActive || !shapeDraft) return null;
    const { a, rotation, fit } = shapeDraft;
    const handles: [number, number][] = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
    return (
      <div
        className={styles.shapeBox}
        style={{
          left: a.x,
          top: a.y,
          width: Math.abs(fit.w),
          height: Math.abs(fit.h),
          transform: `rotate(${rotation}deg) translate(${Math.min(0, fit.w)}px, ${Math.min(0, fit.h)}px)`,
          '--inv': 1 / scale,
        } as React.CSSProperties}
        onPointerDown={startShapeMove}
        onDoubleClick={e => {
          e.stopPropagation();
          commitShape();
        }}
      >
        <span className={styles.shapeSize}>{shapeSizeLabel(fit)}</span>
        {handles.map(([hx, hy]) => (
          <span
            key={`${hx}-${hy}`}
            className={styles.shapeHandle}
            data-axis={hx === 0.5 ? 'y' : hy === 0.5 ? 'x' : 'xy'}
            style={{ left: `${(fit.w < 0 ? 1 - hx : hx) * 100}%`, top: `${(fit.h < 0 ? 1 - hy : hy) * 100}%` }}
            onPointerDown={e => startShapeResize(e, hx, hy)}
          />
        ))}
      </div>
    );
  };

  /** Podgląd klocka w DOM (stawianie, wklejanie, wypełnianie, kształt). */
  const previewNode = (item: PlacedItem, def: BuildItem, opts: { bad?: boolean; group?: boolean; key?: string }) => (
    <div
      key={opts.key ?? item.id}
      className={`${styles.placedItem} ${styles.preview} ${shapeClassFor(def)}`}
      data-group={opts.group || undefined}
      data-part={def.part}
      data-invalid={opts.bad || undefined}
      style={{
        left: item.x,
        top: item.y,
        transform: itemTransform(def, item.rotation),
        transformOrigin: def.shape === 'triangle' ? '50% 66.666%' : '50% 50%',
        '--c': opts.bad ? 'var(--danger)' : itemColor(def, item.customColor),
        zIndex: 400 + layerOf(def),
      } as React.CSSProperties}
    >
      {renderInterior(def)}
    </div>
  );

  // --- Opcje bieżącego trybu (prawa część dolnego panelu) ---
  const tools: { id: Tool; icon: React.ReactNode; danger?: boolean }[] = [
    { id: 'select', icon: <Cursor size={18} weight="fill" /> },
    { id: 'shape', icon: shapeIcon(shapeOpts.kind, 18) },
    { id: 'paint', icon: <PaintBrush size={18} weight="duotone" /> },
    { id: 'demolish', icon: <Hammer size={18} weight="duotone" />, danger: true },
  ];
  const context = (() => {
    if (mode === 'place' && heldDef) {
      return (
        <>
          <span className={s.ctxLabel}>
            <PieceCanvas def={heldDef} unitsPx={0.42} bg="#1c1e22" />
            {itemLabel(heldDef, t)}
          </span>
          <button className={s.iconBtn} onClick={() => setHeld(null)} aria-label={p.drop} data-tip={p.drop}>
            <X size={16} weight="bold" />
          </button>
        </>
      );
    }
    if (mode === 'paint') return <Swatches value={paintColor} onPick={setPaintColor} />;
    if (mode === 'shape') {
      return (
        <>
          {SHAPE_KINDS.map(k => (
            <button key={k} className={s.segIcon} data-on={shapeOpts.kind === k || undefined} aria-label={p.shape.kinds[k]} data-tip={p.shape.kinds[k]} onClick={() => pickShapeKind(k)}>
              {shapeIcon(k, 16)}
            </button>
          ))}
          <span className={s.sep} />
          <button className={s.segBtn} data-on={shapeOpts.ring === 0 || undefined} onClick={() => setShapeOpts(o => ({ ...o, ring: 0 }))}>{p.shape.full}</button>
          {[1, 2, 3].map(n => (
            <button key={n} className={s.segIcon} data-on={shapeOpts.ring === n || undefined} aria-label={p.shape.ring(n)} data-tip={p.shape.ring(n)} onClick={() => setShapeOpts(o => ({ ...o, ring: n }))}>
              {n}
            </button>
          ))}
          <span className={s.sep} />
          {(['floor', 'roof'] as ShapeLayer[]).map(l => (
            <button key={l} className={s.segBtn} data-on={shapeOpts.layer === l || undefined} onClick={() => setShapeOpts(o => ({ ...o, layer: l }))}>{p.shape.layers[l]}</button>
          ))}
        </>
      );
    }
    if (mode === 'select' && selectedList.length > 0) {
      const ids = selectedList.map(i => i.id);
      const colors = new Set(selectedList.map(i => i.customColor ?? ''));
      return (
        <>
          <span className={s.ctxMuted}>{p.selected(selectedList.length)}</span>
          <Swatches value={colors.size === 1 ? [...colors][0] : null} onPick={c => paintItems(ids, c)} />
          <span className={s.sep} />
          <button className={s.iconBtn} onClick={copySelection} aria-label={p.copy} data-tip={p.copy}><Copy size={17} weight="duotone" /></button>
          <button className={s.iconBtn} onClick={duplicateSelection} aria-label={p.duplicate} data-tip={p.duplicate}><CopySimple size={17} weight="duotone" /></button>
          <button className={s.iconBtn} onClick={deleteSelection} aria-label={p.remove} data-tip={p.remove}><Trash size={17} weight="duotone" /></button>
          <button className={s.iconBtn} onClick={deselect} aria-label={p.deselect} data-tip={p.deselect}><X size={16} weight="bold" /></button>
        </>
      );
    }
    return null;
  })();

  const canvasMode = mode === 'demolish' ? 'remove' : mode === 'place' || mode === 'paste' || mode === 'shape' ? 'place' : mode === 'paint' ? 'paint' : 'select';

  return (
    <div className={s.root}>
      {/* Plan */}
      <div
        ref={containerRef}
        className={styles.canvasContainer}
        data-guide="canvas"
        data-mode={isPanning ? 'pan' : canvasMode}
        data-hover={hoverId ? 'item' : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
        onContextMenu={e => e.preventDefault()}
      >
        <PlanCanvas items={canvasItems} selectedIds={selectedSet} hover={canvasHover} drag={canvasDrag} pan={pan} scale={scale} />
        <div className={styles.canvas} style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})` }}>
          {heldDef && previewItem && !fillBox && mode === 'place' && (
            <>
              {heldDef.shape === 'bed' && (
                <div
                  className={styles.claim}
                  data-invalid={!isValidPlacement || undefined}
                  style={{ left: previewItem.x, top: previewItem.y, width: BED_CLAIM_RADIUS * 2, height: BED_CLAIM_RADIUS * 2 }}
                />
              )}
              {previewNode(previewItem, heldDef, { bad: !isValidPlacement, key: 'held' })}
            </>
          )}
          {pastePreview?.items.map(item => {
            const def = findDef(item.itemId);
            return def ? previewNode(item, def, { bad: pastePreview.invalid.has(item.id), key: `paste-${item.id}` }) : null;
          })}
          {fillBox && (
            <div
              className={styles.selectionBox}
              data-fill
              style={{
                left: Math.min(fillBox.a.x, fillBox.b.x),
                top: Math.min(fillBox.a.y, fillBox.b.y),
                width: Math.abs(fillBox.b.x - fillBox.a.x),
                height: Math.abs(fillBox.b.y - fillBox.a.y),
              }}
            />
          )}
          {renderShapeBox()}
          {(shapePreview ? shapePreview.items : fillPreview).map(item => {
            const def = findDef(item.itemId);
            return def ? previewNode(item, def, { group: true }) : null;
          })}
          {selectionBox && (
            <div
              className={styles.selectionBox}
              style={{
                left: Math.min(selectionBox.startX, selectionBox.endX),
                top: Math.min(selectionBox.startY, selectionBox.endY),
                width: Math.abs(selectionBox.endX - selectionBox.startX),
                height: Math.abs(selectionBox.endY - selectionBox.startY),
              }}
            />
          )}
          {snapPoint && <div className={styles.snapPoint} style={{ left: snapPoint.x, top: snapPoint.y }} />}
        </div>
        {project && placedItems.length === 0 && !heldDef && !shapeDraft && (
          <div className={s.empty}>
            <p>{p.empty}</p>
          </div>
        )}
      </div>

      {/* Lewy górny róg: powrót, nazwa, zapis */}
      <div className={`${s.pane} ${s.topLeft}`}>
        <Link href="/builder" className={s.iconBtn} aria-label={p.back} data-tip={p.back} data-tip-side="below">
          <ArrowLeft size={18} weight="bold" />
        </Link>
        <input
          key={project?.name ?? ''}
          className={s.name}
          defaultValue={project?.name ?? ''}
          readOnly={readOnly}
          aria-label={p.name}
          spellCheck={false}
          onBlur={e => renameProject(e.currentTarget.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === 'Escape') {
              if (e.key === 'Escape') e.currentTarget.value = project?.name ?? '';
              e.currentTarget.blur();
            }
          }}
        />
        <span className={s.status} data-sync={sync} aria-live="polite" title={sync === 'live' ? p.sync.liveTip : undefined}>
          {!project
            ? p.loading
            : sync === 'denied'
            ? p.sync.revoked
            : sync === 'offline'
            ? p.sync.offline
            : readOnly
            ? p.sync.viewOnly
            : pending
            ? p.saving
            : sync === 'live'
            ? p.sync.live
            : p.saved}
        </span>
      </div>

      {/* Prawy górny róg */}
      <div className={`${s.pane} ${s.topRight}`} data-guide="menu">
        {!readOnly && (
          <>
            <button className={s.iconBtn} onClick={undo} disabled={past.length === 0} aria-label={p.undo} data-tip={p.undo} data-tip-side="below">
              <ArrowArcLeft size={18} weight="bold" />
            </button>
            <button className={s.iconBtn} onClick={redo} disabled={future.length === 0} aria-label={p.redo} data-tip={p.redo} data-tip-side="below">
              <ArrowArcRight size={18} weight="bold" />
            </button>
            <span className={s.sep} />
          </>
        )}
        <button className={s.btn} onClick={() => setGuideOpen(true)}>
          <Question size={18} weight="bold" />
          <span className={s.helpText}>{p.help}</span>
        </button>
        <MoreMenu>
          {close => (
            <>
              <button className={s.menuItem} role="menuitem" onClick={() => { close(); exportNow(); }}>
                <DownloadSimple size={17} weight="duotone" />
                {p.export}
              </button>
              <button className={s.menuItem} role="menuitem" onClick={() => { close(); setKeysOpen(true); }}>
                <Keyboard size={17} weight="duotone" />
                {p.shortcuts}
              </button>
              <button className={s.menuItem} role="menuitem" onClick={() => { close(); setGuideOpen(true); }}>
                <Compass size={17} weight="duotone" />
                {p.guide}
              </button>
              {!guest && sync !== 'local' && (
                <button className={s.menuItem} role="menuitem" onClick={() => { close(); setHistoryOpen(true); }}>
                  <ClockCounterClockwise size={17} weight="duotone" />
                  {t.share.historyTitle}
                </button>
              )}
              <div className={s.menuSep} />
              <div className={s.menuRow}>
                {p.language}
                <LangSwitch />
              </div>
              <div className={s.menuSep} />
              <Link className={s.menuItem} role="menuitem" href="/builder">
                <FolderOpen size={17} weight="duotone" />
                {t.common.myProjects}
              </Link>
              <Link className={s.menuItem} role="menuitem" href="/">
                <House size={17} weight="duotone" />
                {p.home}
              </Link>
              {!readOnly && (
                <>
                  <div className={s.menuSep} />
                  <button className={s.menuItem} role="menuitem" data-danger onClick={() => { close(); clearPlan(); }}>
                    <Trash size={17} weight="duotone" />
                    {p.clear}
                  </button>
                </>
              )}
            </>
          )}
        </MoreMenu>
      </div>

      {!readOnly && <PiecePalette held={mode === 'place' ? held : null} onPick={pickPiece} />}

      <div className={s.hint} data-tone={readOnly ? 'idle' : hint.tone} data-guide="hint" aria-live="polite">{readOnly ? p.sync.viewOnlyHint : hint.text}</div>

      {/* Dół: narzędzia i opcje */}
      {!readOnly && (
      <div className={`${s.pane} ${s.dock}`} data-guide="tools">
        {tools.map(tl => {
          const label = p.tools[tl.id];
          return (
            <button
              key={tl.id}
              className={s.tool}
              data-on={mode === tl.id || undefined}
              data-danger={tl.danger || undefined}
              aria-pressed={mode === tl.id}
              aria-label={`${label} (${TOOL_KEYS[tl.id].label})`}
              data-tip={`${label} (${TOOL_KEYS[tl.id].label})`}
              onClick={() => pickTool(tl.id)}
            >
              {tl.icon}
              <span className={s.toolText}>{label}</span>
            </button>
          );
        })}
        {context && <span className={s.sep} />}
        {context && <div className={s.ctx}>{context}</div>}
      </div>
      )}

      {/* Zoom */}
      <div className={`${s.pane} ${s.zoom}`}>
        <button className={s.iconBtn} onClick={() => zoomTo(scale / 1.25)} aria-label={p.zoomOut} data-tip={p.zoomOut}>
          <Minus size={16} weight="bold" />
        </button>
        <button className={s.zoomValue} onClick={() => zoomTo(1)} data-tip="100%">{Math.round(scale * 100)}%</button>
        <button className={s.iconBtn} onClick={() => zoomTo(scale * 1.25)} aria-label={p.zoomIn} data-tip={p.zoomIn}>
          <Plus size={16} weight="bold" />
        </button>
        <button className={s.iconBtn} onClick={() => fitItems(placedItems)} aria-label={p.fit} data-tip={p.fit}>
          <FrameCorners size={17} weight="bold" />
        </button>
      </div>

      {keysOpen && (
        <Modal title={p.shortcuts} onClose={() => setKeysOpen(false)}>
          <dl className={s.keyList}>
            {p.keys.map(([keys, what]) => (
              <div key={what}>
                <dt>{keys.map(k => <kbd key={k}>{k}</kbd>)}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
      {historyOpen && <HistoryModal id={id} onClose={() => setHistoryOpen(false)} onRestored={refresh} />}
      {guideOpen && <Guide mode="planner" steps={t.guide.planner} onClose={() => setGuideOpen(false)} />}
    </div>
  );
}
