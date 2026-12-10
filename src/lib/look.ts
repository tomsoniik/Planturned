/*
  Wygląd planu: klocki są białe (bez tekstur materiałów), różnią się kształtem i znakami
  (kreskowanie dachu, otwór, klapa). Kolor daje tylko malowanie.
  Tu też lista klocków w palecie edytora i paleta kolorów malowania. Paleta ma tylko to, co widać z góry:
  podłogi, dachy i łóżko. Ściany, filary, schody i rampy ze starszych projektów dalej się rysują.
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
export const PIECE_GROUPS: { id: 'floors' | 'roofs' | 'bed'; parts: (PartId | 'bed')[] }[] = [
  { id: 'floors', parts: ['floor', 'tri_floor'] },
  { id: 'roofs', parts: ['roof', 'tri_roof', 'hole', 'tri_hole', 'hatch'] },
  { id: 'bed', parts: ['bed'] },
];

/** Definicja klocka z palety. */
export const pieceDef = (part: PartId | 'bed'): BuildItem | undefined => (part === 'bed' ? BED : findDef(`maple_${part}`));
