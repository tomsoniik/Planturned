"use client";

/*
  Plan 2D na jednym <canvas>.
  Zamiast tysięcy elementów DOM: elementy są grupowane (poziom, warstwa, wygląd), każda grupa to jedna Path2D
  budowana tylko przy zmianie planu. Klatka to setTransform widoku i kilkadziesiąt wypełnień.
  Klocki są białe (lib/look), rozpoznaje się je po kształcie i znakach: kreskowanie dachów, przerwa w ścianie
  z drzwiami, pas okna, stopnie schodów. Plan jest jedną warstwą: wszystkie poziomy widać naraz.
*/
import { useEffect, useMemo, useRef, useState } from 'react';
import { BED_CLAIM_RADIUS, TRI_H, TRI_R, UNITS_PER_METER, findDef, isClaim, isRoofLayer, planFloor, type BuildItem, type PlacedItem } from '@/lib/builder';
import { itemColor } from '@/lib/look';
import { loadProps, usePropsStore } from '@/lib/props';

/** Kolejność warstw w rzucie: płyty, ściany, filary, dachy na wierzchu. */
export const layerOf = (def: BuildItem) => {
  if (isRoofLayer(def)) return 30;
  if (def.shape === 'hatch') return 35;
  if (def.shape === 'wall') return 20;
  if (def.shape === 'pillar') return 25;
  if (def.shape === 'bed') return 15;
  if (def.shape === 'prop') return 17;
  return 10;
};

export type HoverMode = 'paint' | 'remove';

interface Props {
  /** Elementy do narysowania (bez aktualnie przeciąganych). */
  items: PlacedItem[];
  selectedIds: ReadonlySet<string>;
  /** Element pod kursorem przy malowaniu (color: kolor pędzla, '' = biel) albo wyburzaniu. */
  hover: { id: string; mode: HoverMode; color?: string } | null;
  drag: { items: PlacedItem[]; dx: number; dy: number } | null;
  pan: { x: number; y: number };
  scale: number;
}

type Paint = string | CanvasPattern | CanvasGradient;
interface Op {
  path: Path2D;
  fill?: Paint;
  stroke?: Paint;
  lineWidth?: number;
  dash?: number[];
  alpha: number;
}
const ROOF_ALPHA = 0.86;
/** Ramka, poduszka i brzeg kołdry łóżka. */
const BED_FRAME = '#1b1e23';
const DARK = (a: number) => `rgba(0,0,0,${a})`;
const LIGHT = (a: number) => `rgba(255,255,255,${a})`;

// --- Kształty lokalne (środek elementu w 0,0, przed obrotem) ---

const rectPath = (x: number, y: number, w: number, h: number) => {
  const p = new Path2D();
  p.rect(x, y, w, h);
  return p;
};
const centered = (hw: number, hh: number) => rectPath(-hw, -hh, hw * 2, hh * 2);
const triPath = (grow = 0) => {
  // trójkąt ze środkiem w centroidzie; grow > 0 powiększa go o tyle jednostek (obrys zaznaczenia)
  const k = (TRI_R + grow) / TRI_R;
  const p = new Path2D();
  p.moveTo(-30 * k, TRI_R * k);
  p.lineTo(30 * k, TRI_R * k);
  p.lineTo(0, (TRI_R - TRI_H) * k);
  p.closePath();
  return p;
};

// Path2D istnieje tylko w przeglądarce: kształty powstają przy pierwszym rysowaniu, nie przy imporcie modułu
// (inaczej renderowanie strony edytora na serwerze kończy się ReferenceError i błędem 500).
const buildShapes = () => ({
  square: centered(30, 30),
  squareInset: centered(29.5, 29.5),
  tri: triPath(),
  triInset: triPath(-0.5),
  wall: centered(30, 2.5),
  wallOutline: centered(31, 3.5),
  rampart: centered(30, 1.5),
  rampartOutline: centered(31, 2.5),
  doorway: (() => {
    const p = rectPath(-30, -2.5, 21.6, 5);
    p.rect(8.4, -2.5, 21.6, 5);
    return p;
  })(),
  garageSides: (() => {
    const p = rectPath(-30, -2.5, 7.8, 5);
    p.rect(22.2, -2.5, 7.8, 5);
    return p;
  })(),
  garageMiddle: rectPath(-22.2, -2.5, 44.4, 5),
  windowBand: rectPath(-9, -2.5, 18, 5),
  pillar: centered(5, 5),
  pillarRing: centered(7, 7),
  post: centered(3.5, 3.5),
  postRing: centered(5.5, 5.5),
  hatch: centered(11, 11),
  hatchRing: centered(13, 13),
  hatchStripe: rectPath(4.4, -11, 3.3, 22),
  holeCut: centered(12, 12),
  holeCutOutline: centered(13, 13),
  triHoleCut: centered(11, 11),
  stairsSteps: rectPath(-16.2, -30, 32.4, 60),
  stairsLines: (() => {
    // ciemne stopnie co 6.6 jednostki od dołu, każdy 1.6 grubości
    const p = new Path2D();
    for (let y = 30 - 5; y > -30; y -= 6.6) p.rect(-16.2, y - 1.6, 32.4, 1.6);
    return p;
  })(),
  bed: centered(10, 20),
  bedFrame: centered(12, 22),
  pillow: rectPath(-7, -17, 14, 7),
  blanket: rectPath(-10, -7, 20, 2),
});
let shapesCache: ReturnType<typeof buildShapes> | null = null;
const shapes = () => (shapesCache ??= buildShapes());

/** Rekwizyt w rzucie: prostokąt w rozmiarze modelu z gry (połowy szerokości i głębokości w jednostkach planu, min. 1,5). */
const propHalf = (def: BuildItem): [number, number] => {
  const [w, , d] = def.size ?? [1, 1, 1];
  return [Math.max(1.5, (w * UNITS_PER_METER) / 2), Math.max(1.5, (d * UNITS_PER_METER) / 2)];
};

/** Obrys do zaznaczenia i podświetlenia: pudełko elementu (tak jak dawny outline CSS). */
function boxPath(def: BuildItem, grow: number): Path2D {
  switch (def.shape) {
    case 'triangle':
      return triPath(grow);
    case 'wall':
      return def.part === 'rampart' ? centered(30 + grow, 1.5 + grow) : centered(30 + grow, 2.5 + grow);
    case 'pillar':
      return def.part === 'post' ? centered(3.5 + grow, 3.5 + grow) : centered(5 + grow, 5 + grow);
    case 'hatch':
      return centered(11 + grow, 11 + grow);
    case 'bed':
      return centered(10 + grow, 20 + grow);
    case 'prop': {
      const [hw, hh] = propHalf(def);
      return centered(hw + grow, hh + grow);
    }
    default:
      return centered(30 + grow, 30 + grow);
  }
}

// --- Wzory: kafelek rysowany raz, potem tylko powtarzany ---

type PatternKind = 'roof' | 'rampart';
const patternCache = new Map<string, CanvasPattern | null>();

function tile(kind: PatternKind): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  if (kind === 'roof') {
    // kreskowanie dachu: pas 1,5 jednostki co 8 (obracany o -45°)
    c.width = 8; c.height = 8;
    g.fillStyle = DARK(0.2); g.fillRect(0, 0, 1.5, 8);
  } else {
    // murek: przerwy 2 jednostki co 8
    c.width = 8; c.height = 8;
    g.fillStyle = DARK(0.4); g.fillRect(6, 0, 2, 8);
  }
  return c;
}

/** Wzór w układzie planu, obrócony razem z elementem. Klucz obejmuje obrót, więc obiekt powstaje raz na kombinację. */
function pattern(kind: PatternKind, rotation: number): CanvasPattern | null {
  const rot = kind === 'roof' ? rotation - 45 : rotation;
  const key = `${kind}:${((rot % 360) + 360) % 360}`;
  if (patternCache.has(key)) return patternCache.get(key)!;
  const p = document.createElement('canvas').getContext('2d')!.createPattern(tile(kind), 'repeat');
  p?.setTransform(new DOMMatrix().rotate(rot));
  patternCache.set(key, p);
  return p;
}

// --- Budowanie grup ---

class Batch {
  /**
   * Przebiegi w kolejności rysowania w obrębie jednej warstwy jednego piętra.
   * W jednym przebiegu kolejność grup nie może mieć znaczenia (każda grupa maluje tylko swoje elementy),
   * dlatego wszystko, co leży na wierzchu innego wypełnienia tego samego elementu, ma osobny przebieg.
   */
  private passes = [new Map<string, Op>(), new Map<string, Op>(), new Map<string, Op>(), new Map<string, Op>(), new Map<string, Op>()];
  private loose: Op[] = [];

  add(pass: number, key: string, local: Path2D, m: DOMMatrix, style: Omit<Op, 'path'>) {
    const map = this.passes[pass];
    const k = `${key}|${style.alpha}`;
    let op = map.get(k);
    if (!op) map.set(k, (op = { ...style, path: new Path2D() }));
    op.path.addPath(local, m);
  }

  /** Element z własnym gradientem: nie da się go połączyć z innymi. */
  addLoose(op: Op) {
    this.loose.push(op);
  }

  ops(): Op[] {
    const [outline, body, detail, cut, inset] = this.passes.map((p) => [...p.values()]);
    return [...outline, ...body, ...detail, ...this.loose, ...cut, ...inset];
  }
}

const OUTLINE = 0, BODY = 1, DETAIL = 2, CUT = 3, INSET = 4;

function itemMatrix(item: PlacedItem, dx = 0, dy = 0) {
  return new DOMMatrix().translate(item.x + dx, item.y + dy).rotate(item.rotation);
}

function addItem(batch: Batch, item: PlacedItem, def: BuildItem, alpha: number, canvasColor: string, m = itemMatrix(item)) {
  const SHAPES = shapes();
  const c = itemColor(def, item.customColor);
  const part = def.part;
  const roofLike = part === 'roof' || part === 'tri_roof' || part === 'hole' || part === 'tri_hole';
  const a = roofLike ? alpha * ROOF_ALPHA : alpha;
  const rot = item.rotation;
  const inset = { stroke: DARK(0.4), lineWidth: 1, alpha: a };

  switch (def.shape) {
    case 'square': {
      if (part === 'stairs') {
        batch.add(BODY, 'sq-dark', SHAPES.square, m, { fill: DARK(0.25), alpha: a });
        batch.add(DETAIL, `steps:${c}`, SHAPES.stairsSteps, m, { fill: c, alpha: a });
        batch.add(CUT, 'steps-lines', SHAPES.stairsLines, m, { fill: DARK(0.45), alpha: a });
      } else {
        batch.add(BODY, `sq:${c}`, SHAPES.square, m, { fill: c, alpha: a });
        if (roofLike) batch.add(DETAIL, `roof:${rot}`, SHAPES.square, m, { fill: pattern('roof', rot) ?? DARK(0.1), alpha: a });
        else if (part === 'ramp') {
          // ramp: ciemny dół, jasna góra (gradient w układzie planu)
          const p0 = m.transformPoint({ x: 0, y: 30 }), p1 = m.transformPoint({ x: 0, y: -30 });
          const g = document.createElement('canvas').getContext('2d')!.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
          g.addColorStop(0, DARK(0.45)); g.addColorStop(1, LIGHT(0.25));
          const path = new Path2D(); path.addPath(SHAPES.square, m);
          batch.addLoose({ path, fill: g, alpha: a });
        }
        if (part === 'hole') {
          batch.add(CUT, 'hole-outline', SHAPES.holeCutOutline, m, { fill: DARK(0.5), alpha: a });
          // otwór kryje dach w całości (dawniej przezroczystość działała na cały element naraz)
          batch.add(CUT, 'hole-cut', SHAPES.holeCut, m, { fill: canvasColor, alpha });
        }
      }
      batch.add(INSET, 'sq-inset', SHAPES.squareInset, m, inset);
      break;
    }
    case 'triangle': {
      batch.add(BODY, `tri:${c}`, SHAPES.tri, m, { fill: c, alpha: a });
      if (roofLike) batch.add(DETAIL, `troof:${rot}`, SHAPES.tri, m, { fill: pattern('roof', rot) ?? DARK(0.1), alpha: a });
      if (part === 'tri_hole') batch.add(CUT, 'tri-cut', SHAPES.triHoleCut, m, { fill: canvasColor, alpha });
      batch.add(INSET, 'tri-inset', SHAPES.triInset, m, inset);
      break;
    }
    case 'wall': {
      if (part === 'rampart') {
        batch.add(OUTLINE, 'rampart-outline', SHAPES.rampartOutline, m, { fill: DARK(0.5), alpha: a });
        batch.add(BODY, `rampart:${c}`, SHAPES.rampart, m, { fill: c, alpha: a });
        batch.add(DETAIL, `rampart:${rot}`, SHAPES.rampart, m, { fill: pattern('rampart', rot) ?? c, alpha: a });
      } else if (part === 'doorway') {
        batch.add(BODY, `door:${c}`, SHAPES.doorway, m, { fill: c, alpha: a });
      } else if (part === 'garage') {
        batch.add(OUTLINE, 'garage-mid', SHAPES.garageMiddle, m, { stroke: c, lineWidth: 1, dash: [2, 2], alpha: a });
        batch.add(BODY, `garage:${c}`, SHAPES.garageSides, m, { fill: c, alpha: a });
      } else if (part === 'ramp_wall') {
        const p0 = m.transformPoint({ x: -30, y: 0 }), p1 = m.transformPoint({ x: 30, y: 0 });
        const g = document.createElement('canvas').getContext('2d')!.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, c);
        const path = new Path2D(); path.addPath(SHAPES.wall, m);
        batch.addLoose({ path, fill: g, alpha: a });
      } else {
        batch.add(OUTLINE, 'wall-outline', SHAPES.wallOutline, m, { fill: DARK(0.5), alpha: a });
        batch.add(BODY, `wall:${c}`, SHAPES.wall, m, { fill: c, alpha: a });
        if (part === 'window') batch.add(CUT, 'window', SHAPES.windowBand, m, { fill: DARK(0.5), alpha: a });
      }
      break;
    }
    case 'pillar': {
      const post = part === 'post';
      batch.add(OUTLINE, post ? 'post-ring' : 'pillar-ring', post ? SHAPES.postRing : SHAPES.pillarRing, m, { fill: canvasColor, alpha: a });
      batch.add(BODY, `pillar:${c}`, post ? SHAPES.post : SHAPES.pillar, m, { fill: c, alpha: a });
      break;
    }
    case 'hatch': {
      batch.add(OUTLINE, 'hatch-ring', SHAPES.hatchRing, m, { fill: canvasColor, alpha: a });
      batch.add(BODY, `hatch:${c}`, SHAPES.hatch, m, { fill: c, alpha: a });
      batch.add(CUT, 'hatch-stripe', SHAPES.hatchStripe, m, { fill: DARK(0.35), alpha: a });
      break;
    }
    case 'bed': {
      // gruba ciemna ramka (też po pomalowaniu): łóżko nie zlewa się z białymi płytami pod spodem
      batch.add(OUTLINE, 'bed-frame', SHAPES.bedFrame, m, { fill: BED_FRAME, alpha: a });
      batch.add(BODY, `bed:${c}`, SHAPES.bed, m, { fill: c, alpha: a });
      batch.add(CUT, 'pillow', SHAPES.pillow, m, { fill: BED_FRAME, alpha: a });
      batch.add(CUT, 'blanket', SHAPES.blanket, m, { fill: BED_FRAME, alpha: a });
      break;
    }
    case 'prop': {
      // rekwizyt (ze starszych projektów): obrys w rozmiarze modelu
      const [hw, hh] = propHalf(def);
      const body = centered(hw, hh);
      batch.add(BODY, `prop:${c}`, body, m, { fill: c, alpha: a * 0.85 });
      batch.add(INSET, 'prop-inset', body, m, { stroke: DARK(0.55), lineWidth: 1, alpha: a });
      break;
    }
  }
}

interface Scene {
  ops: Op[];
}

/** Zasięg łóżka (koło claimu) przy każdym łóżku: tu nikt spoza grupy nic nie postawi. */
function buildClaims(items: PlacedItem[], colors: Colors): Op[] {
  const path = new Path2D();
  let any = false;
  for (const item of items) {
    const def = findDef(item.itemId);
    if (!def || !isClaim(def)) continue;
    path.moveTo(item.x + BED_CLAIM_RADIUS, item.y);
    path.arc(item.x, item.y, BED_CLAIM_RADIUS, 0, Math.PI * 2);
    any = true;
  }
  return any
    ? [
        { path, fill: `rgba(${colors.accentRgb},0.05)`, alpha: 1 },
        { path, stroke: `rgba(${colors.accentRgb},0.5)`, lineWidth: 1.5, dash: [8, 6], alpha: 1 },
      ]
    : [];
}

function buildScene(items: PlacedItem[], colors: Colors): Scene {
  // poziom, potem warstwa (warstwa + poziom * 40): wyższy poziom leży na wierzchu niższego
  const buckets = new Map<number, Batch>();
  for (const item of items) {
    const f = planFloor(item);
    const def = findDef(item.itemId);
    if (!def) continue;
    const z = f * 40 + layerOf(def);
    let batch = buckets.get(z);
    if (!batch) buckets.set(z, (batch = new Batch()));
    addItem(batch, item, def, 1, colors.canvas);
  }
  const ops = [...buckets.entries()].sort((a, b) => a[0] - b[0]).flatMap(([, batch]) => batch.ops());
  return { ops };
}

interface Colors {
  canvas: string;
  accent: string;
  accentRgb: string;
  danger: string;
}

/** Kolory z CSS (--plan-bg ustawia edytor na swoim kontenerze, dlatego czytamy je z płótna). */
function readColors(el: Element): Colors {
  const s = getComputedStyle(el);
  const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    canvas: v('--plan-bg', '#16181b'),
    accent: v('--accent', '#8dc46f'),
    accentRgb: v('--accent-rgb', '141 196 111').split(/\s+/).join(','),
    danger: v('--danger', '#e5484d'),
  };
}

function drawOps(ctx: CanvasRenderingContext2D, ops: Op[]) {
  for (const op of ops) {
    ctx.globalAlpha = op.alpha;
    if (op.fill) {
      ctx.fillStyle = op.fill;
      ctx.fill(op.path);
    }
    if (op.stroke) {
      ctx.strokeStyle = op.stroke;
      ctx.lineWidth = op.lineWidth ?? 1;
      ctx.setLineDash(op.dash ?? []);
      ctx.stroke(op.path);
    }
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
}

/**
 * Pojedynczy klocek na małym płótnie (paleta klocków): ten sam rysunek co na planie, środek w środku płótna.
 * unitsPx: ile pikseli CSS na jednostkę planu (stała dla wszystkich klocków, żeby było widać proporcje).
 */
export function drawPiece(el: HTMLCanvasElement, def: BuildItem, bg: string, unitsPx: number) {
  const dpr = window.devicePixelRatio || 1;
  const w = el.clientWidth, h = el.clientHeight;
  el.width = Math.round(w * dpr);
  el.height = Math.round(h * dpr);
  const ctx = el.getContext('2d');
  if (!ctx) return;
  const batch = new Batch();
  // trójkąt ma środek w centroidzie, na podglądzie wyrównujemy środek jego wysokości
  const dy = def.shape === 'triangle' ? TRI_R - TRI_H / 2 : 0;
  addItem(batch, { id: 'preview', itemId: def.id, x: 0, y: 0, rotation: 0 }, def, 1, bg, new DOMMatrix().translate(0, -dy));
  ctx.setTransform(dpr * unitsPx, 0, 0, dpr * unitsPx, (dpr * w) / 2, (dpr * h) / 2);
  drawOps(ctx, batch.ops());
}

export default function PlanCanvas({ items, selectedIds, hover, drag, pan, scale }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0, dpr: 1 });
  const [colors, setColors] = useState<Colors | null>(null);

  // Rozmiar płótna = rozmiar kontenera × devicePixelRatio (ostre krawędzie na ekranach HiDPI)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setColors(readColors(el));
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.round(r.width), h: Math.round(r.height), dpr: window.devicePixelRatio || 1 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Rekwizyty (drzwi, drabiny, skrzynie): definicje dochodzą z eksportu gry, po wczytaniu plan rysuje się od nowa
  const propsReady = usePropsStore((s) => s.ready);
  useEffect(() => {
    loadProps();
  }, []);

  const scene = useMemo(
    () => (colors ? buildScene(items, colors) : null),
    // propsReady: findDef zna rekwizyty dopiero po wczytaniu listy
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, colors, propsReady],
  );

  const claims = useMemo(
    () => (colors ? buildClaims(items, colors) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, colors, propsReady],
  );

  // Zaznaczenie: jeden obrys na wszystkie zaznaczone elementy
  const selection = useMemo(() => {
    if (selectedIds.size === 0) return null;
    const path = new Path2D();
    for (const item of items) {
      if (!selectedIds.has(item.id)) continue;
      const def = findDef(item.itemId);
      if (def) path.addPath(boxPath(def, 2), itemMatrix(item));
    }
    return path;
  }, [items, selectedIds]);

  // Przeciągane elementy: osobna mała scena, budowana raz na początku przeciągania i rysowana z przesunięciem
  const dragItems = drag?.items ?? null;
  const dragScene = useMemo(
    () => (colors && dragItems ? buildScene(dragItems, colors) : null),
    [dragItems, colors],
  );
  const dragOutline = useMemo(() => {
    if (!dragItems) return null;
    const path = new Path2D();
    for (const item of dragItems) {
      const def = findDef(item.itemId);
      if (def) path.addPath(boxPath(def, 2), itemMatrix(item));
    }
    return path;
  }, [dragItems]);

  // Pod kursorem: przy malowaniu klocek w kolorze pędzla, przy wyburzaniu czerwony obrys
  const hoverOps = useMemo((): Op[] | null => {
    if (!hover || !colors) return null;
    const item = items.find((i) => i.id === hover.id);
    const def = item && findDef(item.itemId);
    if (!item || !def) return null;
    const outline = new Path2D();
    outline.addPath(boxPath(def, hover.mode === 'remove' ? 1 : 1.5), itemMatrix(item));
    if (hover.mode === 'remove') return [{ path: outline, stroke: colors.danger, lineWidth: 2, alpha: 1 }];
    const batch = new Batch();
    addItem(batch, { ...item, customColor: hover.color || undefined }, def, 1, colors.canvas);
    return [...batch.ops(), { path: outline, stroke: colors.accent, lineWidth: 1.5, alpha: 1 }];
  }, [hover, items, colors]);

  // Rysowanie: raz na klatkę, niezależnie od liczby zmian stanu w tej klatce
  const frame = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || !scene || !colors || size.w === 0) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const { w, h, dpr } = size;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      const ctx = el.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      const view = new DOMMatrix([dpr * scale, 0, 0, dpr * scale, dpr * pan.x, dpr * pan.y]);
      ctx.setTransform(view);

      drawOps(ctx, claims);
      drawOps(ctx, scene.ops);

      if (selection) drawOps(ctx, [{ path: selection, stroke: colors.accent, lineWidth: 2, alpha: 1 }]);
      if (hoverOps) drawOps(ctx, hoverOps);

      if (drag && dragScene) {
        const moved = view.translate(drag.dx, drag.dy);
        ctx.setTransform(moved);
        drawOps(ctx, dragScene.ops);
        if (dragOutline) drawOps(ctx, [{ path: dragOutline, stroke: colors.accent, lineWidth: 2, alpha: 1 }]);
        ctx.setTransform(view);
      }
    });
    return () => cancelAnimationFrame(frame.current);
  }, [scene, claims, selection, hoverOps, drag, dragScene, dragOutline, pan, scale, size, colors]);

  return <canvas ref={ref} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} aria-hidden />;
}
