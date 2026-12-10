/*
  Wygląd planu: klocki są białe (bez tekstur materiałów), różnią się kształtem i znakami
  (kreskowanie dachu, przerwa w ścianie z drzwiami, stopnie schodów). Kolor daje tylko malowanie.
  Tu też lista klocków w palecie edytora i paleta kolorów malowania.
*/
import { BED, findDef, isRoofLayer, type BuildItem, type PartId } from './builder';

/** Kolor klocka bez malowania: płyty jasnoszare, dachy jaśniejsze, ściany i filary prawie białe. */
export function pieceColor(def: BuildItem): string {
  if (def.shape === 'square' || def.shape === 'triangle') return isRoofLayer(def) ? '#eceef1' : '#d9dde2';
  if (def.shape === 'prop') return '#c3c8cf';
  return '#f5f6f8';
}

/** Kolor na planie: malowanie albo biel klocka. */
export const itemColor = (def: BuildItem, customColor?: string) => customColor || pieceColor(def);

/** Kolory malowania (biel to brak koloru, osobny przycisk). */
export const PAINT_COLORS = ['#e5534b', '#f0883e', '#e3b341', '#57ab5a', '#39c5cf', '#539bf5', '#a371f7', '#e275ad', '#8b949e', '#373e47'];

/** Grupy klocków w palecie, w kolejności z góry na dół. Klocki bez materiału: zawsze wariant klonowy. */
export const PIECE_GROUPS: { id: 'floors' | 'walls' | 'pillars' | 'roofs' | 'other'; parts: (PartId | 'bed')[] }[] = [
  { id: 'floors', parts: ['floor', 'tri_floor'] },
  { id: 'walls', parts: ['wall', 'doorway', 'window', 'garage', 'rampart', 'ramp_wall'] },
  { id: 'pillars', parts: ['pillar', 'post'] },
  { id: 'roofs', parts: ['roof', 'tri_roof', 'hole', 'tri_hole'] },
  { id: 'other', parts: ['stairs', 'ramp', 'hatch', 'bed'] },
];

/** Definicja klocka z palety. */
export const pieceDef = (part: PartId | 'bed'): BuildItem | undefined => (part === 'bed' ? BED : findDef(`maple_${part}`));
