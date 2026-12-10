"use client";

import React, { useState, useMemo, useRef, useEffect, use } from 'react';
import Link from 'next/link';
import {
  ArrowCounterClockwise,
  ArrowsOutCardinal,
  Bed,
  ChartBar,
  Compass,
  Copy,
  CopySimple,
  CornersOut,
  Cube,
  Cursor,
  DownloadSimple,
  FloppyDisk,
  FolderOpen,
  FrameCorners,
  GridFour,
  Circle,
  Hammer,
  Hexagon,
  Square,
  House,
  Keyboard,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  PaintBrush,
  PaintBucket,
  Plus,
  SelectionAll,
  SidebarSimple,
  Trash,
  Translate,
} from '@phosphor-icons/react';
import styles from '../builder.module.css';
import { useAppStore } from '@/store/useAppStore';
import { exportProject, getProject, updateProject, type Project } from '@/lib/projects';
import { itemFullLabel } from '@/lib/i18n';
import { useI18n } from '@/components/I18nProvider';
import TopBar, { Dialog, type MenuEntry } from '@/components/editor/TopBar';
import { FloorStack, OptionsBar, ToolRail, ViewBar, ViewMenu, type OptButton, type ToolDef, type ViewItem } from '@/components/editor/ViewportChrome';
import Guide, { guideSeen } from '@/components/editor/Guide';
import { Actions, Field, Fields, Inspector, ObjHead, Palette, PanelSlot, RaidSection, Section, SectionTool, type InspectorTab } from '@/components/editor/Inspector';
import Dock from '@/components/editor/Dock';
import sh from '@/components/editor/EditorShell.module.css';
import LangSwitch from '@/components/LangSwitch';
import PlanCanvas, { layerOf } from '@/components/PlanCanvas';
import KeybindsPanel from '@/components/KeybindsPanel';
import ItemIcon from '@/components/ItemIcon';
import { BuildWindow } from '@/components/BuildWindow';
import BasesPanel, { useBases, type BaseInfo } from '@/components/BasesPanel';
import MaterialsPanel from '@/components/MaterialsPanel';
import { loadProps } from '@/lib/props';
import { SLOT_ACTIONS, keyLabel, useKeybinds } from '@/lib/keybinds';
import {
  BED,
  BED_CLAIM_RADIUS,
  baseGroups,
  FLOORS,
  LEVEL_HEIGHT,
  REMOVER,
  UNITS_PER_METER,
  canFill,
  computeFill,
  computePaste,
  computeShape,
  fitShapeBox,
  iconUrl,
  normalizeAngle,
  shapeAnchor,
  shapeSizeLabel,
  SHAPE_TURN,
  type ShapeBox,
  MATERIALS,
  SHAPE_KINDS,
  type ShapeKind,
  type ShapeLayer,
  type ShapeOptions,
  computePlacement,
  findDef,
  isPropId,
  removeItems,
  resnapDoors,
  getPolygonVertices,
  newItemId,
  normalizeHotbar,
  planFloor,
  roundLevel,
  pointInPolygon,
  snapGroupDelta,
  type BuildItem,
  type Hotbar as HotbarSlots,
  type MaterialId,
  type PlacedItem,
  isRoofLayer,
  roofSupported,
  wallMissingPillars,
} from '@/lib/builder';

/** Ikona rodzaju kształtu (narzędzie w pasku i pasek opcji). */
function shapeIcon(kind: ShapeKind, size: number) {
  if (kind === 'rect') return <Square size={size} weight="bold" />;
  if (kind === 'hex') return <Hexagon size={size} weight="bold" />;
  return <Circle size={size} weight="bold" />;
}

/** Surowiec materiału (ikona w pasku opcji kształtu): kłoda klonu, brzozy, sosny, blacha, cegły. */
const MATERIAL_RESOURCE: Record<MaterialId, number> = { maple: 39, birch: 37, pine: 41, metal: 68, brick: 74 };

const PAINT_COLORS = ['#d9534f', '#e8692f', '#e2b93b', '#8dc46f', '#3e8ed0', '#8e6bbf', '#c9ccd1', '#3a3d42'];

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

/** Wnętrze elementu w rzucie 2D (otwór, stopnie schodów, ikona łóżka). */
const renderInterior = (def: BuildItem) => {
  if (def.shape === 'bed') return <img src={def.icon} alt="" className={styles.bedIcon} />;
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
  const r = (item.rotation * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => ({ x: item.x + x * c - y * s, y: item.y + x * s + y * c }));
};


const isTypingTarget = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

/** Baza (połączone elementy) z ostatnio postawionym elementem: na niej otwiera się plan. */
const newestBase = (items: PlacedItem[]) => {
  const last = items.at(-1);
  return last ? baseGroups(items).find(g => g.some(i => i.id === last.id)) : undefined;
};

export default function BuilderCanvas({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { addNotification } = useAppStore();
  const { t } = useI18n();
  const binds = useKeybinds(s => s.binds);
  const hydrateKeybinds = useKeybinds(s => s.hydrate);
  useEffect(() => hydrateKeybinds(), [hydrateKeybinds]);
  const keyName = (code: string) => keyLabel(code, { space: t.keys.space, shift: t.keys.shift });

  const [project, setProject] = useState<Project | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  const [activeItem, setActiveItem] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  /** Ramka zaznaczania; add: z Shift/Ctrl dokłada do zaznaczenia zamiast je zastępować. */
  const [selectionBox, setSelectionBox] = useState<{ startX: number; startY: number; endX: number; endY: number; add: boolean } | null>(null);
  /** Wypełnianie obszaru: Ctrl + przeciągnięcie z trzymanym elementem (od a do b w jednostkach planu). */
  const [fillBox, setFillBox] = useState<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  /** Narzędzie Kształt (2D): koło, sześciokąt albo prostokąt z płyt, rysowany przeciągnięciem (od a do b). */
  const [shapeOn, setShapeOn] = useState(false);
  const [shapeOpts, setShapeOpts] = useState<ShapeOptions>({ kind: 'ellipse', material: 'maple', layer: 'floor', ring: 0 });
  /** Ramka kształtu przed postawieniem: rysowana przeciągnięciem, potem rozciągana uchwytami i przesuwana. */
  const [shapeDraft, setShapeDraft] = useState<ShapeBox | null>(null);
  /**
   * Trwające przeciąganie ramki: rozmiar (rysowanie albo uchwyt; zaczep po przeciwnej stronie, fx/fy = stały wymiar
   * osi, której uchwyt krawędzi nie zmienia) albo przesuwanie.
   */
  const [shapeOp, setShapeOp] = useState<
    | { kind: 'size'; anchor: { x: number; y: number }; fx: number | null; fy: number | null }
    | { kind: 'move'; start: { x: number; y: number }; a0: { x: number; y: number } }
    | null
  >(null);
  const [dragState, setDragState] = useState<{
    isDragging: boolean;
    startMousePos: { x: number; y: number };
    initialItems: PlacedItem[];
    preDragState: PlacedItem[];
    dx: number;
    dy: number;
  } | null>(null);
  const [clipboard, setClipboard] = useState<PlacedItem[]>([]);
  /** Tryb wklejania: podgląd schowka pod kursorem; turn = liczba obrotów o 90°. */
  const [paste, setPaste] = useState<{ turn: number } | null>(null);
  const [placedItems, setPlacedItems] = useState<PlacedItem[]>([]);
  const [past, setPast] = useState<PlacedItem[][]>([]);
  const [future, setFuture] = useState<PlacedItem[][]>([]);
  const placedItemsRef = useRef<PlacedItem[]>([]);
  const lastSavedRef = useRef<string>('');

  useEffect(() => {
    placedItemsRef.current = placedItems;
  }, [placedItems]);

  const commitAction = (newItems: PlacedItem[]) => {
    setPast(prev => {
      const nextPast = [...prev, placedItemsRef.current];
      return nextPast.length > 50 ? nextPast.slice(nextPast.length - 50) : nextPast;
    });
    setFuture([]);
    setPlacedItems(newItems);
  };

  const undo = () => {
    if (past.length === 0) return;
    setFuture(f => [...f, placedItemsRef.current]);
    setPlacedItems(past[past.length - 1]);
    setPast(p => p.slice(0, p.length - 1));
  };

  const redo = () => {
    if (future.length === 0) return;
    setPast(p => [...p, placedItemsRef.current]);
    setPlacedItems(future[future.length - 1]);
    setFuture(f => f.slice(0, f.length - 1));
  };

  const [selectedColor, setSelectedColor] = useState<string>(''); // '' = bez malowania, 'clear' = zdejmij kolor
  // Okno wszystkich klocków nad planem (E, narzędzie Wstaw, przycisk przy pasku)
  const [windowOpen, setWindowOpen] = useState(false);
  const [showBedAreas, setShowBedAreas] = useState(true);
  const [currentFloor, setCurrentFloor] = useState(0);

  // Shell edytora: inspektor, siatka, okna Pomocy
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('props');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [dialog, setDialog] = useState<'keys' | null>(null);
  /** Samouczek krok po kroku. */
  const [guideOpen, setGuideOpen] = useState(false);
  /** Ostatni kolor malowania: narzędzie Maluj wraca do niego po wyłączeniu. */
  const [lastPaint, setLastPaint] = useState(PAINT_COLORS[0]);
  // Wąski ekran: inspektor zasłaniałby plan, więc startuje schowany (przełącznik na pasku widoku)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (window.innerWidth <= 900) setInspectorOpen(false);
  }, []);

  // Pasek 9 slotów (per projekt) i wybrany slot
  const hotbar = useMemo(() => normalizeHotbar(project?.hotbar), [project?.hotbar]);
  const [slot, setSlot] = useState<number | null>(null);
  const setHotbar = (next: HotbarSlots) => {
    if (!project) return;
    updateProject(id, { hotbar: next });
    setProject({ ...project, hotbar: next });
  };

  // Wczytanie projektu z localStorage
  useEffect(() => {
    const p = getProject(id);
    if (!p) {
      // localStorage jest dostępny dopiero po montażu
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNotFound(true);
      return;
    }
    // Dawny tryb skybase (z usuniętego widoku 3D) opuszczał świat pod bazą: elementy dostają swoją prawdziwą wysokość
    if (p.scene?.mode === 'sky') {
      const lift = p.scene.skyHeight / LEVEL_HEIGHT;
      const items = p.items.map(i => ({ ...i, floor: roundLevel((i.floor || 0) + lift) }));
      const scene = { ...p.scene, mode: 'ground' as const };
      updateProject(id, { items, scene });
      Object.assign(p, { items, scene });
    }
    setProject(p);
    setPlacedItems(p.items);
    // plan otwiera się na ostatnio budowanej bazie, na jej najniższym poziomie (skybase stoi np. na poziomie 9, nie na 0)
    if (p.items.length) setCurrentFloor(Math.min(...(newestBase(p.items) ?? p.items).map(planFloor)));
    lastSavedRef.current = JSON.stringify(p.items);
  }, [id]);

  // Dawne wersje: po wczytaniu rekwizytów (findDef zna wtedy prop_<id>) drzwi na wysokość jak w grze,
  // a rekwizyty usunięte z planera (spoza propCatalog) znikają z projektu
  useEffect(() => {
    if (!project) return;
    let alive = true;
    loadProps().then(props => alive && setPlacedItems(items => {
      // bez listy rekwizytów (błąd sieci) niczego nie usuwamy
      const known = props.length ? items.filter(i => !isPropId(i.itemId) || findDef(i.itemId)) : items;
      return resnapDoors(known.length === items.length ? items : known);
    }));
    return () => {
      alive = false;
    };
  }, [project]);

  // Autozapis (debounce)
  useEffect(() => {
    if (!project) return;
    const dataStr = JSON.stringify(placedItems);
    if (dataStr === lastSavedRef.current) return;
    const timeout = setTimeout(() => {
      updateProject(id, { items: placedItems });
      lastSavedRef.current = dataStr;
      setSavedAt(new Date());
    }, 400);
    return () => clearTimeout(timeout);
  }, [placedItems, project, id]);

  // Piętra liczone od najniższego poziomu z elementami (to on jest "Parterem"): stare projekty z 3D mają elementy
  // na wysokości terenu albo wysoko (skybase), więc piętro = najbliższy pełny poziom, np. 9 dla skybase'a na 40 m.
  const floorBase = useMemo(() => (placedItems.length ? Math.min(...placedItems.map(planFloor)) : 0), [placedItems]);
  // Lista: parter i 3 piętra, piętra z elementami oraz jedno nad najwyższym (bez setek pustych przycisków).
  const floorsList = useMemo(() => {
    const levels = placedItems.map(planFloor);
    const set = new Set([...FLOORS.map(f => f + floorBase), ...levels, currentFloor, Math.max(floorBase + FLOORS.length - 1, ...levels) + 1]);
    return [...set].sort((a, b) => a - b);
  }, [placedItems, floorBase, currentFloor]);

  const renameProject = (name: string) => {
    if (!project) return;
    updateProject(id, { name });
    setProject({ ...project, name });
  };


  /** Przybornik: wybór elementu (bez odkładania przy drugim kliknięciu, to robi Esc). */
  const pickItem = (itemId: string) => {
    setPaste(null);
    setActiveItem(itemId);
    setTurn(0);
  };

  const selectItem = (itemId: string | null) => {
    setPaste(null);
    setActiveItem(prev => (prev === itemId ? null : itemId));
    setTurn(0);
  };

  // Widok 2D
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [scale, setScale] = useState(1);
  const [isPanning, setIsPanning] = useState(false);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [hoverId, setHoverId] = useState<string | null>(null);
  const mousePosRef = useRef({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  // Wyśrodkowanie widoku na bazie przy pierwszym wczytaniu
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
    // mała baza nie wypełnia całego ekranu (max 150%)
    const next = Math.min(1.5, Math.max(0.2, Math.min(r.width / w, r.height / h) * 0.85));
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    setScale(next);
    setPan({ x: r.width / 2 - cx * next, y: r.height / 2 - cy * next });
  };

  // Widok na bazie przy pierwszym wczytaniu
  const centeredRef = useRef(false);
  useEffect(() => {
    if (!project || centeredRef.current) return;
    centeredRef.current = true;
    // piętro (najniższe ostatnio budowanej bazy) ustawia efekt wczytania projektu
    const base = newestBase(project.items) ?? [];
    const level = base.length ? Math.min(...base.map(planFloor)) : 0;
    fitItems(base.filter(i => planFloor(i) === level));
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

  const activeDef = activeItem ? findDef(activeItem) : undefined;
  // Kształt działa, dopóki nie wybierzesz innego narzędzia (trzymany element, wklejanie, przesuwanie, malowanie)
  const shapeActive = shapeOn && !activeItem && !paste && !selectedColor;
  const isRemoverActive = activeDef?.shape === 'remover';

  /** Slot podświetlony na pasku: wybrany (także pusty) albo ten, w którym leży trzymany element. */
  const heldSlot = slot !== null && (hotbar[slot] ?? null) === activeItem
    ? slot
    : activeItem && hotbar.includes(activeItem) ? hotbar.indexOf(activeItem) : null;

  /** Klocek z okna: już jest na pasku, to ten slot; inaczej trafia do wybranego slotu (jak w ekwipunku gry). */
  const takeItem = (itemId: string) => {
    pickItem(itemId);
    const def = findDef(itemId);
    if (!def?.part) return; // wyburzanie i łóżko mają własne klawisze
    const at = hotbar.indexOf(itemId);
    if (at >= 0) {
      setSlot(at);
      return;
    }
    const target = heldSlot ?? slot ?? (hotbar.indexOf(null) >= 0 ? hotbar.indexOf(null) : 0);
    setHotbar(hotbar.map((v, i) => (i === target ? itemId : v)));
    setSlot(target);
  };

  // itemId: przedmiot właśnie włożony do slotu (pasek w tym renderze jest jeszcze sprzed zapisu)
  const selectSlot = (i: number, itemId?: string | null) => {
    setSlot(i);
    setPaste(null);
    setActiveItem(itemId !== undefined ? itemId : hotbar[i] ?? null);
    setTurn(0);
  };

  const deleteSelection = () => {
    if (selectedItemIds.length > 0) {
      commitAction(removeItems(placedItems, new Set(selectedItemIds)));
      setSelectedItemIds([]);
    } else if (selectedItemId) {
      commitAction(removeItems(placedItems, new Set([selectedItemId])));
    }
    setSelectedItemId(null);
  };

  // --- Bazy (grupy połączonych elementów) ---
  const deleteBase = (b: BaseInfo) => {
    if (!window.confirm(t.bases.confirmDelete(b.items.length))) return;
    const ids = new Set(b.items.map(i => i.id));
    commitAction(removeItems(placedItems, ids));
    setSelectedItemIds(prev => prev.filter(i => !ids.has(i)));
  };
  /** Plan przybliżony do bazy, jej najniższe piętro, cała baza zaznaczona. */
  const showBase = (b: BaseInfo) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) setPan({ x: rect.width / 2 - b.cx * scale, y: rect.height / 2 - b.cy * scale });
    setCurrentFloor(Math.min(...b.items.map(planFloor)));
    setSelectedItemIds(b.items.map(i => i.id));
  };

  // Podgląd stawianego elementu (snapowanie do krawędzi)
  const placement = activeDef && !isRemoverActive
    ? computePlacement({ def: activeDef, items: placedItems, cursor: mousePos, floor: currentFloor, turn })
    : null;
  const previewItem = placement?.preview ?? null;
  const isValidPlacement = placement?.valid ?? false;
  const pastePreview = useMemo(
    () => (paste && clipboard.length > 0
      ? computePaste({ clip: clipboard, items: placedItems, cursor: mousePos, floor: currentFloor, turn: paste.turn })
      : null),
    [paste, clipboard, placedItems, mousePos, currentFloor],
  );
  const snapPoint = pastePreview?.snapPoint ?? placement?.snapPoint ?? null;
  const fillPreview = useMemo(() => {
    const def = fillBox && activeItem ? findDef(activeItem) : undefined;
    return fillBox && def ? computeFill({ def, items: placedItems, a: fillBox.a, b: fillBox.b, floor: currentFloor, turn }) : [];
  }, [fillBox, activeItem, placedItems, currentFloor, turn]);
  const shapePreview = useMemo(
    () => (shapeActive && shapeDraft ? computeShape({ opts: shapeOpts, items: placedItems, box: shapeDraft, floor: currentFloor }) : null),
    [shapeActive, shapeDraft, shapeOpts, placedItems, currentFloor],
  );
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

  const commitPaste = (keepPasting: boolean) => {
    if (!pastePreview) return;
    if (!pastePreview.valid) {
      addNotification(pastePreview.items.length === 0 ? t.editor.pasteSame : t.editor.pasteOverlap, 'error');
      return;
    }
    const newItems = pastePreview.items.map(i => ({ ...i, id: newItemId() }));
    commitAction([...placedItems, ...newItems]);
    setSelectedItemIds(newItems.map(i => i.id));
    if (!keepPasting) setPaste(null);
  };

  /** Element bieżącego piętra pod punktem planu: wyższa warstwa (dach > filar > ściana > płyta) wygrywa. */
  const hitTest = (p: { x: number; y: number }) => {
    let best: string | null = null;
    let bestLayer = -1;
    for (const item of placedItems) {
      if (planFloor(item) !== currentFloor) continue;
      if (Math.abs(item.x - p.x) > 45 || Math.abs(item.y - p.y) > 45) continue;
      const def = findDef(item.itemId);
      if (!def) continue;
      const layer = layerOf(def);
      if (layer >= bestLayer && pointInPolygon(p, hitPolygon(item, def))) {
        best = item.id;
        bestLayer = layer;
      }
    }
    return best;
  };

  const handlePointerDownCanvas = (e: React.PointerEvent) => {
    // Narzędzie Kształt: przeciągnięcie od środka (koło, sześciokąt) albo od narożnika (prostokąt)
    if (shapeActive && e.button === 0) {
      // klik obok narysowanej ramki stawia jej kształt i zaczyna następny
      if (shapeDraft) commitShape();
      const snap = shapeAnchor(placedItems, mousePosRef.current, currentFloor, shapeOpts.layer);
      const rotation = normalizeAngle((snap.rotation ?? 0) + turn * SHAPE_TURN);
      setShapeDraft({ a: snap.point, rotation, fit: fitShapeBox(shapeOpts.kind, 0, 0) });
      setShapeOp({ kind: 'size', anchor: snap.point, fx: null, fy: null });
      containerRef.current?.setPointerCapture(e.pointerId);
      return;
    }
    // Klik w element (zaznaczanie, przeciąganie, wyburzanie, malowanie); stawianie idzie dalej.
    if (e.button === 0 && !paste && (isRemoverActive || activeItem === null)) {
      const hit = hitTest(mousePosRef.current);
      if (hit) {
        handleItemPointerDown(e, hit);
        return;
      }
    }
    if (e.button === 2) {
      setIsPanning(true);
      containerRef.current?.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;

    if (paste) {
      commitPaste(e.shiftKey);
      return;
    }

    // Ctrl + przeciągnięcie z trzymanym elementem: wypełnianie obszaru (stawia się po puszczeniu przycisku)
    if ((e.ctrlKey || e.metaKey) && activeDef && canFill(activeDef)) {
      const p = mousePosRef.current;
      setFillBox({ a: p, b: p });
      containerRef.current?.setPointerCapture(e.pointerId);
      return;
    }

    if (!activeItem) {
      setSelectionBox({ startX: mousePos.x, startY: mousePos.y, endX: mousePos.x, endY: mousePos.y, add: e.shiftKey || e.ctrlKey || e.metaKey });
    }
    if (selectedItemId) setSelectedItemId(null);

    if (previewItem && isValidPlacement) {
      commitAction([...placedItems, {
        id: newItemId(),
        itemId: previewItem.itemId,
        x: previewItem.x,
        y: previewItem.y,
        rotation: previewItem.rotation,
        customColor: (selectedColor && selectedColor !== 'clear') ? selectedColor : undefined,
        floor: currentFloor,
      }]);
    }
  };

  const handlePointerMoveCanvas = (e: React.PointerEvent) => {
    if (isPanning) {
      setPan(prev => ({ x: prev.x + e.movementX, y: prev.y + e.movementY }));
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = (e.clientX - rect.left - pan.x) / scale;
    const my = (e.clientY - rect.top - pan.y) / scale;
    setMousePos({ x: mx, y: my });
    mousePosRef.current = { x: mx, y: my };
    if (!dragState && !selectionBox && !paste && !shapeActive && (activeItem === null || isRemoverActive)) {
      const hit = hitTest({ x: mx, y: my });
      if (hit !== hoverId) setHoverId(hit);
    } else if (hoverId) {
      setHoverId(null);
    }

    if (dragState) {
      const moving = new Set(dragState.initialItems.map(i => i.id));
      const { dx, dy } = snapGroupDelta(
        dragState.initialItems,
        placedItems.filter(i => !moving.has(i.id)),
        { x: mx - dragState.startMousePos.x, y: my - dragState.startMousePos.y },
      );
      setDragState(prev => (prev ? { ...prev, dx, dy } : null));
    } else if (selectionBox) {
      setSelectionBox(prev => (prev ? { ...prev, endX: mx, endY: my } : null));
    } else if (fillBox) {
      setFillBox(prev => (prev ? { ...prev, b: { x: mx, y: my } } : null));
    } else if (shapeOp && shapeDraft) {
      if (shapeOp.kind === 'move') {
        const raw = { x: shapeOp.a0.x + mx - shapeOp.start.x, y: shapeOp.a0.y + my - shapeOp.start.y };
        // prostokąt przyciąga narożnik do rogów płyt, inne kształty przesuwają się co pół płyty
        const a = shapeOpts.kind === 'rect'
          ? shapeAnchor(placedItems, raw, currentFloor, shapeOpts.layer).point
          : { x: Math.round(raw.x / 30) * 30, y: Math.round(raw.y / 30) * 30 };
        if (a.x !== shapeDraft.a.x || a.y !== shapeDraft.a.y) setShapeDraft({ ...shapeDraft, a });
      } else {
        const { u, v } = shapeAxes(shapeDraft.rotation);
        const d = { x: mx - shapeOp.anchor.x, y: my - shapeOp.anchor.y };
        const fit = fitShapeBox(shapeOpts.kind, shapeOp.fx ?? d.x * u.x + d.y * u.y, shapeOp.fy ?? d.x * v.x + d.y * v.y, e.shiftKey);
        const a = shapeOp.anchor;
        if (fit.w !== shapeDraft.fit.w || fit.h !== shapeDraft.fit.h || a.x !== shapeDraft.a.x || a.y !== shapeDraft.a.y) {
          setShapeDraft({ ...shapeDraft, a, fit });
        }
      }
    }
  };

  const handlePointerUpCanvas = (e: React.PointerEvent) => {
    setIsPanning(false);
    containerRef.current?.releasePointerCapture(e.pointerId);

    if (dragState) {
      if (dragState.dx !== 0 || dragState.dy !== 0) {
        setPlacedItems(prev => prev.map(item => {
          const initial = dragState.initialItems.find(i => i.id === item.id);
          return initial ? { ...item, x: initial.x + dragState.dx, y: initial.y + dragState.dy } : item;
        }));
        setPast(prev => {
          const nextPast = [...prev, dragState.preDragState];
          return nextPast.length > 50 ? nextPast.slice(nextPast.length - 50) : nextPast;
        });
        setFuture([]);
      }
      setDragState(null);
    }

    if (selectionBox) {
      const minX = Math.min(selectionBox.startX, selectionBox.endX);
      const maxX = Math.max(selectionBox.startX, selectionBox.endX);
      const minY = Math.min(selectionBox.startY, selectionBox.endY);
      const maxY = Math.max(selectionBox.startY, selectionBox.endY);

      if (maxX - minX > 5 || maxY - minY > 5) {
        const inBox = placedItems
          .filter(item => planFloor(item) === currentFloor && item.x >= minX && item.x <= maxX && item.y >= minY && item.y <= maxY)
          .map(i => i.id);
        setSelectedItemIds(selectionBox.add ? [...new Set([...selectedItemIds, ...inBox])] : inBox);
      } else if (!selectionBox.add) {
        setSelectedItemIds([]);
      }
      setSelectionBox(null);
    }

    if (fillBox) {
      if (fillPreview.length > 0) {
        const color = selectedColor && selectedColor !== 'clear' ? selectedColor : undefined;
        commitAction([...placedItems, ...fillPreview.map(i => ({ ...i, id: newItemId(), customColor: color }))]);
      }
      setFillBox(null);
    }

    if (shapeOp) setShapeOp(null);
  };

  /** Dwuklik w element: cała baza (połączone elementy); z Shift/Ctrl dokłada ją do zaznaczenia. */
  const handleDoubleClickCanvas = (e: React.MouseEvent) => {
    if (activeItem !== null || paste || selectedColor || shapeActive) return;
    const hit = hitTest(mousePosRef.current);
    if (!hit) return;
    const group = baseGroups(placedItems).find(g => g.some(i => i.id === hit));
    if (!group) return;
    const ids = group.map(i => i.id);
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    setSelectedItemIds(add ? [...new Set([...selectedItemIds, ...ids])] : ids);
    setSelectedItemId(null);
  };

  const zoomAt = (mouseX: number, mouseY: number, newScale: number) => {
    const canvasX = (mouseX - pan.x) / scale;
    const canvasY = (mouseY - pan.y) / scale;
    setPan({ x: mouseX - canvasX * newScale, y: mouseY - canvasY * newScale });
    setScale(newScale);
  };

  const handleWheel = (e: React.WheelEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const newScale = e.deltaY < 0 ? Math.min(scale * 1.1, 4) : Math.max(scale / 1.1, 0.2);
    zoomAt(e.clientX - rect.left, e.clientY - rect.top, newScale);
  };

  /** color: kolor z palety inspektora; bez niego kolor narzędzia Maluj ('clear' zdejmuje kolor). */
  const paintItems = (targets: string[], color = selectedColor) => {
    const set = new Set(targets);
    commitAction(placedItems.map(item =>
      set.has(item.id) ? { ...item, customColor: color === 'clear' ? undefined : color } : item
    ));
  };

  const handleItemPointerDown = (e: React.PointerEvent, itemId: string) => {
    if (e.button !== 0 || paste) return;

    if (isRemoverActive) {
      e.stopPropagation();
      commitAction(removeItems(placedItems, new Set([itemId])));
      return;
    }
    if (activeItem !== null) return;
    e.stopPropagation();

    if (selectedColor !== '') {
      paintItems(selectedItemIds.includes(itemId) ? selectedItemIds : [itemId]);
      return;
    }

    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (selectedItemIds.includes(itemId) && !add) {
      setDragState({
        isDragging: true,
        startMousePos: mousePosRef.current,
        initialItems: placedItems.filter(i => selectedItemIds.includes(i.id)),
        preDragState: placedItems,
        dx: 0,
        dy: 0,
      });
      containerRef.current?.setPointerCapture(e.pointerId);
    } else {
      const newSelection = add
        ? (selectedItemIds.includes(itemId) ? selectedItemIds.filter(i => i !== itemId) : [...selectedItemIds, itemId])
        : [itemId];
      setSelectedItemIds(newSelection);

      if (!add) {
        setDragState({
          isDragging: true,
          startMousePos: mousePosRef.current,
          initialItems: placedItems.filter(i => i.id === itemId),
          preDragState: placedItems,
          dx: 0,
          dy: 0,
        });
        containerRef.current?.setPointerCapture(e.pointerId);
      }
    }
    setSelectedItemId(itemId);
  };



  const selectedSet = useMemo(
    () => new Set(selectedItemId ? [...selectedItemIds, selectedItemId] : selectedItemIds),
    [selectedItemId, selectedItemIds],
  );
  // Przeciągane elementy rysuje osobna warstwa płótna z przesunięciem.
  // Zależność od samej tablicy (nie od dx/dy), żeby plan nie przebudowywał się przy każdym ruchu.
  const draggedItems = dragState?.isDragging ? dragState.initialItems : null;
  const canvasItems = useMemo(() => {
    if (!draggedItems) return placedItems;
    const ids = new Set(draggedItems.map(i => i.id));
    return placedItems.filter(i => !ids.has(i.id));
  }, [placedItems, draggedItems]);
  const canvasHover = useMemo(
    () => (hoverId && !dragState && (isRemoverActive || selectedColor !== '')
      ? { id: hoverId, mode: isRemoverActive ? 'remove' as const : 'paint' as const }
      : null),
    [hoverId, dragState, isRemoverActive, selectedColor],
  );
  const canvasDrag = useMemo(
    () => (dragState?.isDragging ? { items: dragState.initialItems, dx: dragState.dx, dy: dragState.dy } : null),
    [dragState],
  );

  // --- Akcje shellu (menu, inspektor, narzędzia) ---
  const bases = useBases(placedItems);
  const selectedList = useMemo(() => placedItems.filter(i => selectedSet.has(i.id)), [placedItems, selectedSet]);

  const saveNow = () => {
    if (!project) return;
    updateProject(id, { items: placedItems });
    lastSavedRef.current = JSON.stringify(placedItems);
    setSavedAt(new Date());
    addNotification(t.shell.savedNow, 'success');
  };
  const exportNow = () => project && exportProject({ ...project, items: placedItems });
  const clearProject = () => {
    if (placedItems.length > 0 && window.confirm(t.editor.confirmClear)) commitAction([]);
  };
  const deselect = () => {
    setSelectedItemIds([]);
    setSelectedItemId(null);
  };
  const copySelection = () => {
    if (selectedList.length === 0) return;
    setClipboard(selectedList);
    addNotification(t.editor.copied(selectedList.length), 'success');
  };
  const pasteClipboard = () => {
    if (clipboard.length === 0) return;
    setActiveItem(null);
    deselect();
    setPaste({ turn: 0 });
  };
  /** Duplikuj: kopia zaznaczenia od razu wisi pod kursorem do wstawienia. */
  const duplicateSelection = () => {
    if (selectedList.length === 0) return;
    setClipboard(selectedList);
    setActiveItem(null);
    deselect();
    setPaste({ turn: 0 });
  };
  const selectAll = () => {
    setSelectedItemIds(placedItems.filter(i => planFloor(i) === currentFloor).map(i => i.id));
    setSelectedItemId(null);
  };
  /** Cała baza: połączone elementy, do których należy zaznaczenie. */
  const selectBase = () => {
    const ids = new Set(baseGroups(placedItems).filter(g => g.some(i => selectedSet.has(i.id))).flat().map(i => i.id));
    setSelectedItemIds([...ids]);
    setSelectedItemId(null);
  };
  const addToBar = (itemId: string) => {
    if (hotbar.includes(itemId)) return;
    const target = hotbar.indexOf(null) >= 0 ? hotbar.indexOf(null) : slot ?? 0;
    setHotbar(hotbar.map((v, i) => (i === target ? itemId : v)));
  };
  const zoomTo = (next: number) => {
    const r = containerRef.current?.getBoundingClientRect();
    if (r) zoomAt(r.width / 2, r.height / 2, Math.min(4, Math.max(0.2, next)));
  };
  /** Wyśrodkuj: plan dopasowany do elementów bieżącego piętra (albo całego projektu). */
  const fitView = () => {
    const onFloor = placedItems.filter(i => planFloor(i) === currentFloor);
    fitItems(onFloor.length ? onFloor : placedItems);
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  };
  const selectTool = () => {
    setShapeOn(false);
    setShapeDraft(null);
    setPaste(null);
    setActiveItem(null);
    if (selectedColor) {
      setLastPaint(selectedColor);
      setSelectedColor('');
    }
  };
  const togglePaint = () => {
    if (selectedColor) {
      setLastPaint(selectedColor);
      setSelectedColor('');
      return;
    }
    setPaste(null);
    setActiveItem(null);
    setShapeOn(false);
    setShapeDraft(null);
    setSelectedColor(lastPaint);
    setInspectorTab('props');
  };
  const pickPaint = (color: string) => {
    if (color && color !== 'clear') setLastPaint(color);
    setSelectedColor(color);
  };
  const toggleShape = () => {
    if (shapeActive) {
      setShapeOn(false);
      setShapeDraft(null);
      return;
    }
    // materiał i warstwa z trzymanej płyty, żeby kształt był z tego, czym właśnie budujesz
    if (activeDef?.material && (activeDef.shape === 'square' || activeDef.shape === 'triangle')) {
      const material = activeDef.material;
      const layer: ShapeLayer = isRoofLayer(activeDef) ? 'roof' : 'floor';
      setShapeOpts(o => ({ ...o, material, layer }));
    }
    setPaste(null);
    setActiveItem(null);
    if (selectedColor) {
      setLastPaint(selectedColor);
      setSelectedColor('');
    }
    setShapeOn(true);
    setTurn(0);
    setInspectorTab('props');
  };
  const openBlocks = () => setWindowOpen(true);

  // Samouczek startuje sam przy pierwszym wejściu do edytora (gdy nic innego nie jest otwarte)
  useEffect(() => {
    if (!project || guideOpen || dialog || guideSeen('planner')) return;
    const timer = setTimeout(() => setGuideOpen(true), 600);
    return () => clearTimeout(timer);
  }, [project, guideOpen, dialog]);

  // Skróty klawiszowe
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();

      if (windowOpen && (e.key === 'Escape' || (!mod && e.code === binds.inventory))) {
        e.preventDefault();
        setWindowOpen(false);
        return;
      }
      if (!mod && e.code === binds.inventory) {
        e.preventDefault();
        setWindowOpen(true);
        return;
      }

      if (e.key === 'Escape' && fillBox) {
        setFillBox(null);
        return;
      }
      if (e.key === 'Escape' && shapeActive && shapeDraft) {
        setShapeDraft(null);
        setShapeOp(null);
        return;
      }
      if (e.key === 'Enter' && shapeActive && shapeDraft) {
        e.preventDefault();
        commitShape();
        return;
      }
      if (e.key === 'Escape' && shapeActive) {
        setShapeOn(false);
        return;
      }
      if (e.key === 'Escape') {
        setPaste(null);
        setActiveItem(null);
        setSelectedItemId(null);
        setSelectedItemIds([]);
      }
      if (e.code === binds.deleteSelected) deleteSelection();
      if (mod && k === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      }
      if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      }
      if (mod && k === 's') {
        e.preventDefault();
        saveNow();
        return;
      }
      if (mod && k === 'd') {
        e.preventDefault();
        duplicateSelection();
        return;
      }
      if (mod && k === 'a') {
        e.preventDefault();
        selectAll();
        return;
      }
      if (mod && k === 'c') {
        const itemsToCopy = placedItems.filter(i => selectedItemIds.includes(i.id));
        setClipboard(itemsToCopy);
        if (itemsToCopy.length > 0) addNotification(t.editor.copied(itemsToCopy.length), 'success');
      }
      if (mod && k === 'v' && clipboard.length > 0) {
        e.preventDefault();
        setActiveItem(null);
        setSelectedItemIds([]);
        setSelectedItemId(null);
        setPaste({ turn: 0 });
      }
      if (mod) return;
      const code = e.code;
      if (code === binds.rotate && paste) setPaste(p => (p ? { turn: p.turn + 1 } : p));
      if (code === binds.rotate && shapeActive && shapeDraft) rotateShape();
      if (code === binds.rotate && (activeDef || shapeActive)) setTurn(t => t + 1);
      if (code === binds.demolish) selectItem(REMOVER.id);
      if (code === binds.bed) selectItem(BED.id);
      if (code === binds.floorUp) {
        e.preventDefault();
        setCurrentFloor(f => floorsList.find(l => l > f) ?? f);
      }
      if (code === binds.floorDown) {
        e.preventDefault();
        setCurrentFloor(f => [...floorsList].reverse().find(l => l < f) ?? f);
      }
      const slotKey = SLOT_ACTIONS.findIndex(a => binds[a] === code);
      if (slotKey >= 0) selectSlot(slotKey);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  if (notFound) {
    return (
      <div className={styles.missing}>
        <h1>{t.editor.notFoundTitle}</h1>
        <p>{t.editor.notFoundText}</p>
        <Link href="/builder" className="btn btn-primary">{t.common.myProjects}</Link>
      </div>
    );
  }

  const gridMinor = 30 * scale;
  const gridMajor = 120 * scale;
  const floorName = (lvl: number) => t.editor.floorLabel(lvl - floorBase);
  const floorCounts = new Map<number, number>();
  for (const i of placedItems) floorCounts.set(planFloor(i), (floorCounts.get(planFloor(i)) ?? 0) + 1);
  const floorsUsed = floorCounts.size;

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

  // Podpowiedź u dołu planu, zawsze widoczna: mówi, co teraz zrobi klik
  const hint: { text: string; tone: 'accent' | 'bad' | 'idle' } = fillBox
    ? { text: t.editor.fillHint(fillPreview.length), tone: fillPreview.length ? 'accent' : 'bad' }
    : shapePreview
    ? {
        text: shapeOpts.layer === 'floor' && currentFloor > 0
          ? t.editor.floorHint
          : shapePreview.total > 0 && shapePreview.items.length === 0 && shapeOpts.layer === 'roof'
            ? t.editor.roofHint
            : shapePreview.items.length === 0 && shapePreview.total > 0
              ? t.shape.nothing
              : t.shape.editing(shapePreview.items.length, shapePreview.total, keyName(binds.rotate)),
        tone: shapePreview.items.length ? 'accent' : 'bad',
      }
    : shapeActive
    ? { text: t.shape.hint, tone: 'accent' }
    : pastePreview
    ? { text: t.editor.pasteHint(pastePreview.items.length, keyName(binds.rotate)), tone: 'accent' }
    : activeDef
      ? {
          text: isRemoverActive
            ? t.editor.demolishHint
            : activeDef.shape === 'hatch' && !isValidPlacement
              ? t.editor.hatchHint
              : (activeDef.part === 'floor' || activeDef.part === 'tri_floor') && currentFloor > 0
                ? t.editor.floorHint
                : activeDef.shape === 'wall' && previewItem && wallMissingPillars(activeDef, previewItem, placedItems)
                  ? t.editor.wallHint
                  : isRoofLayer(activeDef) && previewItem && !roofSupported(activeDef, previewItem, placedItems)
                    ? t.editor.roofHint
                    : canFill(activeDef)
                      ? t.editor.placingFillHint(itemFullLabel(activeDef, t), keyName(binds.rotate))
                      : t.editor.placingHint(itemFullLabel(activeDef, t), keyName(binds.rotate)),
          tone: isRemoverActive || (previewItem && !isValidPlacement) ? 'bad' : 'accent',
        }
      : selectedColor
        ? { text: t.toolbox.paint(selectedColor === 'clear' ? t.editor.colorDefault : selectedColor), tone: 'accent' }
        : selectedSet.size > 0
          ? { text: t.shell.selectHint, tone: 'idle' }
          : { text: t.shell.idleHint(`${keyName(binds.slot1)}-${keyName(binds.slot9)}`, keyName(binds.inventory)), tone: 'idle' };

  // --- Menu górnego paska ---
  const appMenu: MenuEntry[] = [
    { label: t.common.home, icon: <House size={16} weight="duotone" />, href: '/' },
    { label: t.common.myProjects, icon: <FolderOpen size={16} weight="duotone" />, href: '/builder' },
    { label: t.changelog.nav, icon: <ArrowCounterClockwise size={16} weight="duotone" />, href: '/changelog' },
  ];
  const hasSelection = selectedList.length > 0;
  const menus: Record<'file' | 'edit' | 'view' | 'help', MenuEntry[]> = {
    file: [
      { label: t.shell.save, icon: <FloppyDisk size={16} weight="duotone" />, hint: 'Ctrl S', onClick: saveNow },
      { label: t.editor.export, icon: <DownloadSimple size={16} weight="duotone" />, onClick: exportNow },
      'rule',
      { label: t.editor.clear, icon: <Trash size={16} weight="duotone" />, danger: true, onClick: clearProject },
    ],
    edit: [
      { label: t.shell.undo, hint: 'Ctrl Z', disabled: past.length === 0, onClick: undo },
      { label: t.shell.redo, hint: 'Ctrl Y', disabled: future.length === 0, onClick: redo },
      'rule',
      { label: t.shell.copy, icon: <Copy size={16} weight="duotone" />, hint: 'Ctrl C', disabled: !hasSelection, onClick: copySelection },
      { label: t.shell.paste, hint: 'Ctrl V', disabled: clipboard.length === 0, onClick: pasteClipboard },
      { label: t.shell.duplicate, icon: <CopySimple size={16} weight="duotone" />, hint: 'Ctrl D', disabled: !hasSelection, onClick: duplicateSelection },
      { label: t.shell.remove, icon: <Trash size={16} weight="duotone" />, hint: keyName(binds.deleteSelected), disabled: !hasSelection, onClick: deleteSelection },
      'rule',
      { label: t.shell.selectAll, icon: <SelectionAll size={16} weight="duotone" />, hint: 'Ctrl A', onClick: selectAll },
      { label: t.shell.deselect, hint: 'Esc', disabled: !hasSelection, onClick: deselect },
    ],
    view: [
      { label: t.shell.beds, icon: <Bed size={16} weight="duotone" />, checked: showBedAreas, onClick: () => setShowBedAreas(v => !v) },
      { label: t.shell.grid, icon: <GridFour size={16} weight="duotone" />, checked: showGrid, onClick: () => setShowGrid(v => !v) },
      { label: t.shell.inspector, icon: <SidebarSimple size={16} weight="duotone" />, checked: inspectorOpen, onClick: () => setInspectorOpen(v => !v) },
      'rule',
      { label: t.shell.fit, icon: <FrameCorners size={16} weight="duotone" />, onClick: fitView },
      { label: t.shell.zoomReset, onClick: () => zoomTo(1) },
      { label: t.shell.fullscreen, icon: <CornersOut size={16} weight="duotone" />, onClick: toggleFullscreen },
    ],
    help: [
      { label: t.shell.guide, icon: <Compass size={16} weight="duotone" />, onClick: () => setGuideOpen(true) },
      { label: t.shell.keys, icon: <Keyboard size={16} weight="duotone" />, onClick: () => setDialog('keys') },
      'rule',
      { label: t.common.language, icon: <Translate size={16} weight="duotone" />, extra: <LangSwitch /> },
    ],
  };

  // --- Pasek widoku nad planem: zoom i panel właściwości ---
  const viewGroups: ViewItem[][] = [
    [
      {
        id: 'zoom',
        node: (
          <ViewMenu
            label={`${Math.round(scale * 100)}%`}
            entries={[
              { label: t.editor.zoomIn, icon: <MagnifyingGlassPlus size={16} weight="duotone" />, onClick: () => zoomTo(scale * 1.2) },
              { label: t.editor.zoomOut, icon: <MagnifyingGlassMinus size={16} weight="duotone" />, onClick: () => zoomTo(scale / 1.2) },
              'rule',
              { label: '50%', checked: Math.abs(scale - 0.5) < 0.01, onClick: () => zoomTo(0.5) },
              { label: '100%', checked: Math.abs(scale - 1) < 0.01, onClick: () => zoomTo(1) },
              { label: '200%', checked: Math.abs(scale - 2) < 0.01, onClick: () => zoomTo(2) },
              'rule',
              { label: t.shell.fit, icon: <FrameCorners size={16} weight="duotone" />, onClick: fitView },
            ]}
          />
        ),
      },
      { id: 'inspector', label: t.shell.inspector, icon: <SidebarSimple size={15} weight="duotone" />, on: inspectorOpen, compact: true, onClick: () => setInspectorOpen(v => !v) },
    ],
  ];

  // --- Pasek opcji narzędzia Kształt: rodzaj, wypełnienie, warstwa, materiał (ikony z gry) ---
  const shapeBar = shapeActive ? (
    <OptionsBar
      label={t.shape.tool}
      groups={[
        SHAPE_KINDS.map((k): OptButton => ({ id: k, label: t.shape.kinds[k], icon: shapeIcon(k, 16), on: shapeOpts.kind === k, onClick: () => pickShapeKind(k) })),
        [
          { id: 'full', label: t.shape.full, icon: <Circle size={16} weight="fill" />, on: shapeOpts.ring === 0, onClick: () => setShapeOpts(o => ({ ...o, ring: 0 })) },
          ...[1, 2, 3].map((n): OptButton => ({ id: `ring${n}`, label: t.shape.ring(n), icon: <span>{n}</span>, on: shapeOpts.ring === n, onClick: () => setShapeOpts(o => ({ ...o, ring: n })) })),
        ],
        (['floor', 'roof'] as ShapeLayer[]).map((l): OptButton => ({
          id: l,
          label: t.shape.layers[l],
          icon: <ItemIcon src={findDef(`${shapeOpts.material}_${l}`)?.icon ?? ''} name={t.shape.layers[l]} size={20} eager />,
          on: shapeOpts.layer === l,
          onClick: () => setShapeOpts(o => ({ ...o, layer: l })),
        })),
        MATERIALS.map((m): OptButton => ({
          id: m.id,
          label: t.materials[m.id],
          icon: <ItemIcon src={iconUrl(MATERIAL_RESOURCE[m.id])} name={t.materials[m.id]} size={20} eager />,
          on: shapeOpts.material === m.id,
          onClick: () => setShapeOpts(o => ({ ...o, material: m.id })),
        })),
      ]}
    />
  ) : undefined;

  // --- Rail narzędzi (z podpisami pod ikonami) ---
  const tools: ToolDef[] = [
    { id: 'place', label: t.shell.tool.place, short: t.shell.toolShort.place, icon: <Plus size={18} weight="bold" />, on: !!activeDef && !isRemoverActive, more: true, kbd: keyName(binds.inventory), onClick: openBlocks },
    { id: 'select', label: t.shell.tool.select, short: t.shell.toolShort.select, icon: <Cursor size={18} weight="fill" />, on: !activeItem && !selectedColor && !paste && !shapeActive, onClick: selectTool },
    { id: 'demolish', label: t.shell.tool.demolish, short: t.shell.toolShort.demolish, icon: <Hammer size={18} weight="duotone" />, on: isRemoverActive, danger: true, kbd: keyName(binds.demolish), onClick: () => selectItem(REMOVER.id) },
    { id: 'shape', label: t.shape.tool, short: t.shell.toolShort.shape, icon: shapeIcon(shapeOpts.kind, 18), on: shapeActive, onClick: toggleShape },
    { id: 'paint', label: t.shell.tool.paint, short: t.shell.toolShort.paint, icon: <PaintBucket size={18} weight="duotone" />, on: !!selectedColor && !activeItem, onClick: togglePaint },
  ];

  // --- Inspektor: właściwości zaznaczenia, opcje narzędzia Maluj, trzymany element albo projekt ---
  const renderProps = () => {
    const selIds = selectedList.map(i => i.id);
    // narzędzie Maluj: jego jedyne ustawienie to kolor (trafia na klikane elementy i na nowe)
    if (selectedColor && !activeItem) {
      return (
        <>
          <ObjHead glyph={<PaintBucket size={18} weight="duotone" />} title={t.shell.tool.paint} sub={t.shell.paintHint} />
          <Section icon={<PaintBrush size={15} weight="duotone" />} title={t.shell.color}>
            <Palette
              colors={PAINT_COLORS}
              value={selectedColor}
              onPick={pickPaint}
              extra={[{ id: 'clear', label: t.editor.colorDefault, on: selectedColor === 'clear', onClick: () => pickPaint('clear') }]}
            />
          </Section>
        </>
      );
    }
    if (selectedList.length > 0) {
      const single = selectedList.length === 1 ? selectedList[0] : null;
      const def = single ? findDef(single.itemId) : undefined;
      const actions = (
        <Actions
          items={[
            { id: 'copy', label: t.shell.copy, icon: <Copy size={17} weight="duotone" />, onClick: copySelection },
            { id: 'dup', label: t.shell.duplicate, icon: <CopySimple size={17} weight="duotone" />, onClick: duplicateSelection },
            { id: 'base', label: t.shell.selectBase, icon: <SelectionAll size={17} weight="duotone" />, onClick: selectBase },
            { id: 'del', label: t.shell.remove, icon: <Trash size={17} weight="duotone" />, danger: true, onClick: deleteSelection },
          ]}
        />
      );
      if (single && def) {
        const color = single.customColor || def.color;
        const rot = Math.round(((single.rotation % 360) + 360) % 360);
        return (
          <>
            <ObjHead def={def} title={itemFullLabel(def, t)} sub={floorName(planFloor(single))} />
            {actions}
            <Section icon={<ArrowsOutCardinal size={15} weight="duotone" />} title={t.shell.position}>
              <Fields>
                <Field label="X" value={(single.x / UNITS_PER_METER).toFixed(1)} unit="m" />
                <Field label="Y" value={(single.y / UNITS_PER_METER).toFixed(1)} unit="m" />
                <Field label={t.shell.rotation} value={`${rot}°`} />
                <Field label={t.shell.level} value={planFloor(single) - floorBase} />
              </Fields>
            </Section>
            <Section
              icon={<PaintBrush size={15} weight="duotone" />}
              title={t.shell.appearance}
              tool={single.customColor ? <SectionTool label={t.shell.colorReset} icon={<ArrowCounterClockwise size={14} weight="bold" />} onClick={() => paintItems(selIds, 'clear')} /> : undefined}
            >
              <Fields>
                <Field label={t.shell.color} value={color.toUpperCase()} lead={<span className={sh.swatchDot} style={{ background: color }} />} />
                {def.material && <Field label={t.shell.material} value={t.materials[def.material]} />}
              </Fields>
              <Palette colors={PAINT_COLORS} value={single.customColor ?? ''} onPick={c => paintItems(selIds, c)} />
            </Section>
            <RaidSection def={def} />
          </>
        );
      }
      return (
        <>
          <ObjHead glyph={<SelectionAll size={18} weight="duotone" />} title={t.shell.selection(selectedList.length)} sub={floorName(currentFloor)} />
          {actions}
          <Section
            icon={<PaintBrush size={15} weight="duotone" />}
            title={t.shell.appearance}
            tool={<SectionTool label={t.shell.colorReset} icon={<ArrowCounterClockwise size={14} weight="bold" />} onClick={() => paintItems(selIds, 'clear')} />}
          >
            <Palette colors={PAINT_COLORS} value="" onPick={c => paintItems(selIds, c)} />
          </Section>
        </>
      );
    }
    if (activeDef && isRemoverActive) {
      return (
        <>
          <ObjHead glyph={<Hammer size={18} weight="duotone" />} title={t.tools.remover} sub={t.editor.demolishHint} />
          <p className={sh.note}>{t.shell.pickHint}</p>
        </>
      );
    }
    if (activeDef) {
      return (
        <>
          <ObjHead def={activeDef} title={itemFullLabel(activeDef, t)} sub={`${t.shell.holding}, ${t.shell.rotateKey(keyName(binds.rotate))}`} />
          <RaidSection def={activeDef} />
        </>
      );
    }
    return (
      <>
        <ObjHead glyph={<Cube size={18} weight="duotone" />} title={project?.name || t.editor.loading} />
        <Section icon={<ChartBar size={15} weight="duotone" />} title={t.shell.stats}>
          <Fields>
            <Field label={t.shell.statElements} value={placedItems.length} wide />
            <Field label={t.shell.statFloors} value={floorsUsed} />
            <Field label={t.shell.statBases} value={bases.length} />
          </Fields>
        </Section>
        <p className={sh.note}>{t.shell.pickHint}</p>
      </>
    );
  };
  const footDef = selectedList.length === 1 ? findDef(selectedList[0].itemId) : activeDef && !isRemoverActive ? activeDef : undefined;
  const footSlot = footDef ? hotbar.indexOf(footDef.id) : -1;
  const inspectorFooter = !footDef?.part ? null : footSlot >= 0 ? (
    <span>{t.shell.inBar(keyName(binds[SLOT_ACTIONS[footSlot]]))}</span>
  ) : (
    <button className={sh.footBtn} onClick={() => addToBar(footDef.id)}>
      <Plus size={14} weight="bold" />
      {t.shell.addToBar}
    </button>
  );

  // --- Piętra planu (najwyższe u góry) ---
  const floorRows = [...floorsList].reverse().map(lvl => ({ level: lvl, label: floorName(lvl), count: floorCounts.get(lvl) ?? 0 }));
  const addFloor = () => setCurrentFloor(Math.max(...floorsList) + 1);

  return (
    <div className={sh.shell}>
      <TopBar
        appMenu={appMenu}
        menus={menus}
        name={project?.name ?? ''}
        saved={!!savedAt}
        onRename={renameProject}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={undo}
        onRedo={redo}
        onExport={exportNow}
        onHelp={() => setGuideOpen(true)}
      />

      <div className={sh.main}>
        <div className={sh.viewport}>
          {/* Płótno */}
          <div
            ref={containerRef}
            className={styles.canvasContainer}
            data-guide="canvas"
            data-mode={isRemoverActive ? 'remove' : activeItem ? 'place' : 'select'}
            data-hover={hoverId ? 'item' : undefined}
            onPointerDown={handlePointerDownCanvas}
            onPointerMove={handlePointerMoveCanvas}
            onPointerUp={handlePointerUpCanvas}
            onDoubleClick={handleDoubleClickCanvas}
            onWheel={handleWheel}
            onContextMenu={e => e.preventDefault()}
          >
            {showGrid && (
              <div
                className={styles.grid}
                style={{
                  inset: -gridMajor,
                  backgroundSize: `${gridMajor}px ${gridMajor}px, ${gridMajor}px ${gridMajor}px, ${gridMinor}px ${gridMinor}px, ${gridMinor}px ${gridMinor}px`,
                  transform: `translate3d(${((pan.x % gridMajor) + gridMajor) % gridMajor}px, ${((pan.y % gridMajor) + gridMajor) % gridMajor}px, 0)`,
                }}
              />
            )}
            <PlanCanvas
              items={canvasItems}
              currentFloor={currentFloor}
              showBedAreas={showBedAreas}
              selectedIds={selectedSet}
              hover={canvasHover}
              drag={canvasDrag}
              pan={pan}
              scale={scale}
            />
            <div
              className={styles.canvas}
              style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})` }}
            >
              {activeDef && previewItem && !fillBox && (
                <>
                  {activeDef.shape === 'bed' && showBedAreas && (
                    <div
                      className={styles.claim}
                      data-invalid={!isValidPlacement || undefined}
                      style={{ left: previewItem.x, top: previewItem.y, width: BED_CLAIM_RADIUS * 2, height: BED_CLAIM_RADIUS * 2 }}
                    />
                  )}
                  <div
                    className={`${styles.placedItem} ${styles.preview} ${shapeClassFor(activeDef)}`}
                    data-part={activeDef.part}
                    data-material={activeDef.material}
                    data-invalid={!isValidPlacement || undefined}
                    style={{
                      left: previewItem.x,
                      top: previewItem.y,
                      transform: itemTransform(activeDef, previewItem.rotation),
                      transformOrigin: activeDef.shape === 'triangle' ? '50% 66.666%' : '50% 50%',
                      '--c': isValidPlacement
                        ? ((selectedColor && selectedColor !== 'clear') ? selectedColor : activeDef.color)
                        : 'var(--danger)',
                    } as React.CSSProperties}
                  >
                    {renderInterior(activeDef)}
                  </div>
                </>
              )}

              {pastePreview?.items.map(item => {
                const def = findDef(item.itemId);
                if (!def) return null;
                const bad = pastePreview.invalid.has(item.id);
                return (
                  <div
                    key={`paste-${item.id}`}
                    className={`${styles.placedItem} ${styles.preview} ${shapeClassFor(def)}`}
                    data-part={def.part}
                    data-material={def.material}
                    data-invalid={bad || undefined}
                    style={{
                      left: item.x,
                      top: item.y,
                      transform: itemTransform(def, item.rotation),
                      transformOrigin: def.shape === 'triangle' ? '50% 66.666%' : '50% 50%',
                      '--c': bad ? 'var(--danger)' : item.customColor || def.color,
                      opacity: planFloor(item) === currentFloor ? undefined : 0.3,
                      zIndex: 400 + layerOf(def),
                    } as React.CSSProperties}
                  >
                    {renderInterior(def)}
                  </div>
                );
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
                if (!def) return null;
                return (
                  <div
                    key={item.id}
                    className={`${styles.placedItem} ${styles.preview} ${shapeClassFor(def)}`}
                    data-group
                    data-part={def.part}
                    data-material={def.material}
                    style={{
                      left: item.x,
                      top: item.y,
                      transform: itemTransform(def, item.rotation),
                      transformOrigin: '50% 50%',
                      '--c': (selectedColor && selectedColor !== 'clear') ? selectedColor : def.color,
                      zIndex: 400 + layerOf(def),
                    } as React.CSSProperties}
                  >
                    {renderInterior(def)}
                  </div>
                );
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

              {snapPoint && (
                <div className={styles.snapPoint} style={{ left: snapPoint.x, top: snapPoint.y }} />
              )}
            </div>

            {placedItems.length === 0 && !activeItem && (
              <div className={styles.emptyHint}>
                <p>{t.editor.emptyHint[0]} <kbd>{keyName(binds.slot1)}</kbd> {t.editor.emptyHint[1]}</p>
              </div>
            )}
          </div>

          <ViewBar lead={shapeBar} groups={viewGroups} />
          <ToolRail tools={tools} />
          <div className={sh.hint} data-tone={hint.tone} data-guide="hint" aria-live="polite">{hint.text}</div>
          <FloorStack floors={floorRows} current={currentFloor} onPick={setCurrentFloor} onAdd={addFloor} />
          {windowOpen && (
            <BuildWindow
              activeItem={activeItem}
              hotbar={hotbar}
              onPick={itemId => {
                takeItem(itemId);
                setWindowOpen(false);
              }}
              onClose={() => setWindowOpen(false)}
            />
          )}
        </div>

        {inspectorOpen && (
          <Inspector tab={inspectorTab} onTab={setInspectorTab} footer={inspectorTab === 'props' ? inspectorFooter : null}>
            {inspectorTab === 'props' && renderProps()}
            {inspectorTab === 'bases' && (
              <PanelSlot>
                <BasesPanel items={placedItems} onShow={showBase} onDelete={deleteBase} />
              </PanelSlot>
            )}
            {inspectorTab === 'materials' && (
              <PanelSlot>
                <MaterialsPanel items={placedItems} projectName={project?.name ?? ''} />
              </PanelSlot>
            )}
          </Inspector>
        )}
      </div>

      <Dock
        hotbar={hotbar}
        selected={heldSlot}
        onSlot={selectSlot}
        onClearSlot={i => {
          setHotbar(hotbar.map((v, k) => (k === i ? null : v)));
          // wyczyszczony slot w ręku: ręka pusta (jak po wybraniu pustego slotu)
          if (i === heldSlot) setActiveItem(null);
        }}
        onOpenAll={openBlocks}
      />

      {dialog === 'keys' && (
        <Dialog title={t.shell.keys} icon={<Keyboard size={18} weight="duotone" />} onClose={() => setDialog(null)}>
          <KeybindsPanel />
        </Dialog>
      )}
      {guideOpen && (
        <Guide mode="planner" steps={t.guide.planner(a => keyName(binds[a]))} onClose={() => setGuideOpen(false)} />
      )}
    </div>
  );
}
