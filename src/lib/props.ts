import { create } from 'zustand';
import { propItemId, registerBuildItems, type BuildItem } from './builder';
import { propEntry } from './propCatalog';

/*
  Rekwizyty: przedmioty z Unturned stawiane jak barykady (drzwi, skrzynie, łóżka...), tylko te z katalogu (propCatalog).
  Paleta planera ich nie ma; zostają, żeby starsze projekty z rekwizytami rysowały się w dobrym rozmiarze.
  Lista z eksportu gry: public/game/props.json (npm run export:game, flaga --props).
*/

/** Kategorie z eksportu (scripts/export_game_data.py). */
type PropCategory = 'walls' | 'doors' | 'storage' | 'defense' | 'beds';

interface RawProp {
  id: number;
  name: string | null;
  build: string;
  category: PropCategory;
  /** Drzwi, bramy, okiennice: pivot nad spodem modelu (m). */
  pivot?: number;
  /** [[minX, minY, minZ], [maxX, maxY, maxZ]] w metrach; brak = brak modelu w eksporcie */
  bounds?: [[number, number, number], [number, number, number]];
}

/** Grupa, kolejność i nazwy z propCatalog; przedmiotów spoza katalogu nie ma w planerze. */
function toItems(list: RawProp[]): BuildItem[] {
  return list
    .filter((p) => p.bounds && p.name && propEntry(p.id))
    .map((p) => {
      const [min, max] = p.bounds!;
      const entry = propEntry(p.id)!;
      return {
        order: entry.order,
        item: {
          id: propItemId(p.id),
          name: entry.en ?? p.name!,
          namePl: entry.pl,
          shape: 'prop' as const,
          gameId: p.id,
          pivot: p.pivot,
          size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as [number, number, number],
          claim: p.build === 'Bed' || p.build === 'Claim',
          build: p.build,
        } satisfies BuildItem,
      };
    })
    .sort((a, b) => a.order - b.order)
    .map((e) => e.item);
}

interface PropsState {
  items: BuildItem[];
  ready: boolean;
}

export const usePropsStore = create<PropsState>(() => ({ items: [], ready: false }));

let promise: Promise<BuildItem[]> | null = null;

/** Wczytuje listę raz; bez eksportu gry zwraca pustą listę (ekwipunek pokazuje wtedy tylko budowle). */
export function loadProps(): Promise<BuildItem[]> {
  if (!promise) {
    promise = fetch('/game/props.json')
      .then((r) => (r.ok ? (r.json() as Promise<RawProp[]>) : []))
      .then((list) => {
        const items = toItems(list);
        registerBuildItems(items);
        usePropsStore.setState({ items, ready: true });
        return items;
      })
      .catch(() => {
        usePropsStore.setState({ ready: true });
        return [];
      });
  }
  return promise;
}
