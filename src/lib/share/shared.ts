import type { PlacedItem } from '../builder';
import type { Site } from '../terrain';

/*
  Wspólne dla serwera i przeglądarki: format kodu, dane projektu na serwerze i łączenie zmian.
  Kod dostępu daje edycję wszystkich baz właściciela, bez kont.
*/

/** Bez liter i cyfr, które łatwo pomylić (0/O, 1/I/L). */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_GROUPS = 3;
const CODE_GROUP_LEN = 4;

export function randomCode(): string {
  const bytes = new Uint8Array(CODE_GROUPS * CODE_GROUP_LEN);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]);
  const groups: string[] = [];
  for (let i = 0; i < CODE_GROUPS; i++) groups.push(chars.slice(i * CODE_GROUP_LEN, (i + 1) * CODE_GROUP_LEN).join(''));
  return groups.join('-');
}

/** "k7qm 2xpa-9rtd" -> "K7QM-2XPA-9RTD"; null, gdy to nie jest kod. */
export function normalizeCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (raw.length !== CODE_GROUPS * CODE_GROUP_LEN) return null;
  if ([...raw].some((c) => !CODE_ALPHABET.includes(c))) return null;
  return raw.match(new RegExp(`.{${CODE_GROUP_LEN}}`, 'g'))!.join('-');
}

/** Kto ma dostęp: właściciel, kod z edycją albo kod tylko do podglądu. */
export type Role = 'owner' | 'edit' | 'view';
export type CodeRole = Exclude<Role, 'owner'>;

/** Autor zmiany lub zdarzenia. Kod zapisujemy w całości: dziennik widzi tylko właściciel. */
export type Actor = { kind: 'owner' } | { kind: 'code'; code: string; label: string };

/** Projekt tak, jak leży na serwerze. */
export interface RemoteData {
  name: string;
  description: string;
  items: PlacedItem[];
  site?: Site;
  updatedAt: string;
  by?: Actor;
}

export interface RemoteProject extends RemoteData {
  id: string;
  rev: number;
}

export interface ShareCode {
  code: string;
  label: string;
  role: CodeRole;
  createdAt: string;
}

/** Wpis historii wersji (bez planu; plan pobiera się przy przywracaniu). */
export interface VersionMeta {
  rev: number;
  updatedAt: string;
  by?: Actor;
  count: number;
}

export type AuditAction =
  | 'code.create'
  | 'code.revoke'
  | 'code.revokeAll'
  | 'open'
  | 'edit'
  | 'bigDelete'
  | 'restore'
  | 'delete'
  | 'authFail'
  | 'denied'
  | 'keyRotate'
  | 'limited';

/** Wpis dziennika bezpieczeństwa. dev: skrót adresu IP (to samo urządzenie/sieć = ten sam skrót). */
export interface AuditEntry {
  t: string;
  a: AuditAction;
  by?: Actor;
  p?: { id: string; name: string };
  /** Etykieta kodu, rola itp. */
  d?: string;
  /** Liczba klocków przed i po zmianie. */
  n?: [number, number];
  /** Wersja (np. przywrócona). */
  rev?: number;
  dev?: string;
}

export const LIMITS = {
  items: 8000,
  name: 80,
  description: 2000,
  label: 40,
  projects: 300,
  codes: 50,
  /** Wersji w historii na projekt. */
  history: 100,
  /** Wpisów w dzienniku. */
  log: 500,
};

/** Klucz odzyskiwania właściciela: jedna linijka do zapisania. */
export const RECOVERY_PREFIX = 'untm1';
export const formatRecovery = (ws: string, key: string) => `${RECOVERY_PREFIX}.${ws}.${key}`;
export function parseRecovery(input: string): { ws: string; key: string } | null {
  const m = input.trim().match(/^untm1\.([A-Za-z0-9_-]{8,64})\.([A-Za-z0-9_-]{20,128})$/);
  return m ? { ws: m[1], key: m[2] } : null;
}

const sameItem = (a: PlacedItem, b: PlacedItem) =>
  a.itemId === b.itemId &&
  a.x === b.x &&
  a.y === b.y &&
  a.rotation === b.rotation &&
  (a.customColor || '') === (b.customColor || '') &&
  (a.floor || 0) === (b.floor || 0);

/**
 * Łączy dwie wersje planu, które rozeszły się od wspólnej bazy, klocek po klocku (po id).
 * Zmiany z `local` wygrywają przy konflikcie; usunięcie z którejkolwiek strony usuwa klocek,
 * chyba że druga strona dopiero go dodała. Kolejność: jak w `remote`, nowe lokalne na końcu.
 */
export function mergeItems(base: PlacedItem[], local: PlacedItem[], remote: PlacedItem[]): PlacedItem[] {
  const B = new Map(base.map((i) => [i.id, i]));
  const L = new Map(local.map((i) => [i.id, i]));
  const R = new Set(remote.map((i) => i.id));
  const out: PlacedItem[] = [];
  for (const r of remote) {
    const l = L.get(r.id);
    const b = B.get(r.id);
    if (l) out.push(b && sameItem(l, b) ? r : l);
    else if (!b) out.push(r); // dodany zdalnie
    // jest w bazie, nie ma lokalnie: usunięty lokalnie
  }
  for (const l of local) {
    if (!R.has(l.id) && !B.has(l.id)) out.push(l); // dodany lokalnie
  }
  return out;
}
