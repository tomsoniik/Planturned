import { getProject as getLocal, listProjects as listLocal, putProject as putLocal, type Project } from '../projects';
import type { PlacedItem } from '../builder';
import {
  formatRecovery,
  normalizeCode,
  parseRecovery,
  type AuditEntry,
  type CodeRole,
  type RemoteData,
  type RemoteProject,
  type Role,
  type ShareCode,
  type VersionMeta,
} from './shared';

/*
  Udostępnianie po stronie przeglądarki.
  Właściciel: { ws, key } w localStorage; od pierwszego kodu wszystkie jego bazy są też na serwerze.
  Klucz da się zapisać jako "klucz odzyskiwania" i wczytać na innym urządzeniu.
  Goście: lista { code, ws } wpisanych kodów. Kod nie trafia do adresu: edytor dostaje ?ws=..., a kod bierze stąd.
*/

const OWNER_KEY = 'baseplanner:owner';
const JOINED_KEY = 'baseplanner:joined';

export type OwnerAccess = { kind: 'owner'; ws: string; key: string };
export type Access = OwnerAccess | { kind: 'code'; code: string };
export interface Joined {
  code: string;
  ws: string;
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // brak miejsca / tryb prywatny
  }
}

export function ownerAccess(): OwnerAccess | null {
  const o = read<{ ws: string; key: string }>(OWNER_KEY);
  return o?.ws && o.key ? { kind: 'owner', ws: o.ws, key: o.key } : null;
}

const setOwner = (ws: string, key: string) => write(OWNER_KEY, { ws, key });

export const codeAccess = (code: string): Access => ({ kind: 'code', code });

export function joinedList(): Joined[] {
  const list = read<unknown[]>(JOINED_KEY) ?? [];
  return list.filter((j): j is Joined => !!j && typeof j === 'object' && typeof (j as Joined).code === 'string' && typeof (j as Joined).ws === 'string');
}

export function addJoined(entry: Joined) {
  write(JOINED_KEY, [entry, ...joinedList().filter((j) => j.code !== entry.code && j.ws !== entry.ws)]);
}

export function removeJoined(code: string) {
  write(JOINED_KEY, joinedList().filter((j) => j.code !== code));
}

/** Kod do kolekcji ws (edytor bazy z ?ws=...). */
export const codeForWs = (ws: string) => joinedList().find((j) => j.ws === ws)?.code ?? null;

// ---------- API ----------

export class ShareApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, access: Access | null, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (access) headers.set('Authorization', access.kind === 'owner' ? `Owner ${access.ws}.${access.key}` : `Code ${access.code}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  let res: Response;
  try {
    res = await fetch(`/api/share${path}`, { ...init, headers, cache: 'no-store' });
  } catch {
    throw new ShareApiError(0, 'offline');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ShareApiError(res.status, (body as { error?: string }).error || res.statusText);
  return body as T;
}

export type PutResult = { ok: true; rev: number } | { ok: false; current: RemoteProject };
type ProjectBody = Pick<RemoteData, 'name' | 'description' | 'items' | 'site'>;
const pid = (id: string) => `/projects/${encodeURIComponent(id)}`;
const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export const shareApi = {
  listProjects: (a: Access) => call<{ role: Role; ws: string; projects: RemoteProject[] }>('/projects', a),
  getProject: (a: Access, id: string, rev?: number) =>
    call<(RemoteProject | { id: string; rev: number }) & { role: Role }>(`${pid(id)}${rev ? `?rev=${rev}` : ''}`, a),
  putProject: (a: Access, id: string, baseRev: number, project: ProjectBody) => call<PutResult>(pid(id), a, json('PUT', { baseRev, project })),
  deleteProject: (a: Access, id: string) => call(pid(id), a, json('DELETE')),
  history: (a: Access, id: string) => call<{ versions: VersionMeta[] }>(`${pid(id)}/history`, a),
  restore: (a: Access, id: string, rev: number) => call<{ rev: number }>(`${pid(id)}/history`, a, json('POST', { rev })),
  listCodes: (a: Access) => call<{ codes: ShareCode[] }>('/codes', a),
  createCode: (a: Access, label: string, role: CodeRole) => call<ShareCode>('/codes', a, json('POST', { label, role })),
  revokeCode: (a: Access, code: string) => call(`/codes/${encodeURIComponent(code)}`, a, json('DELETE')),
  revokeAll: (a: Access) => call('/codes', a, json('DELETE')),
  log: (a: Access) => call<{ entries: AuditEntry[] }>('/log', a),
  rotateKey: (a: Access) => call<{ ws: string; key: string }>('/workspace/rotate', a, json('POST')),
};

export const isFull = (p: RemoteProject | { id: string; rev: number }): p is RemoteProject => 'items' in p;

export const toRemote = (p: { name: string; description?: string; items: PlacedItem[]; site?: Project['site'] }): ProjectBody => ({
  name: p.name,
  description: p.description ?? '',
  items: p.items,
  site: p.site,
});

/** Włącza udostępnianie: tworzy kolekcję (raz) i wysyła na serwer wszystkie bazy. */
export async function enableSharing(): Promise<OwnerAccess> {
  const existing = ownerAccess();
  if (existing) return existing;
  const { ws, key } = await call<{ ws: string; key: string }>('/workspace', null, json('POST'));
  setOwner(ws, key);
  const access: OwnerAccess = { kind: 'owner', ws, key };
  await syncOwnerProjects(access);
  return access;
}

// ---------- Klucz właściciela ----------

export function recoveryKey(): string | null {
  const a = ownerAccess();
  return a ? formatRecovery(a.ws, a.key) : null;
}

/** Plik .txt z kluczem odzyskiwania. */
export function downloadRecovery(text: { title: string; warning: string }) {
  const key = recoveryKey();
  if (!key) return;
  const body = `${text.title}\n\n${key}\n\n${text.warning}\n`;
  const url = URL.createObjectURL(new Blob([body], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'untmatica-klucz.txt';
  a.click();
  URL.revokeObjectURL(url);
}

/** Wczytuje klucz odzyskiwania (np. na nowym urządzeniu) i ściąga wszystkie bazy z serwera. */
export async function importRecovery(input: string): Promise<void> {
  // Klucz może być wklejony razem z resztą pliku
  const line = input.split(/\s+/).find((w) => w.startsWith('untm1.')) ?? input;
  const parsed = parseRecovery(line);
  if (!parsed) throw new ShareApiError(400, 'bad-key');
  const access: OwnerAccess = { kind: 'owner', ...parsed };
  await shareApi.listCodes(access); // 401, gdy klucz nie pasuje
  setOwner(parsed.ws, parsed.key);
  await syncOwnerProjects(access);
}

/** Nowy klucz: stary (i jego kopie w plikach, na innych urządzeniach) przestaje działać. */
export async function rotateOwnerKey(): Promise<void> {
  const a = ownerAccess();
  if (!a) return;
  const { ws, key } = await shareApi.rotateKey(a);
  setOwner(ws, key);
}

/**
 * Wyrównuje bazy właściciela z serwerem: nowsze wersje z serwera (edycje gości) trafiają do przeglądarki,
 * bazy, których serwer jeszcze nie ma, idą na serwer. Konflikty rozwiązuje dopiero edytor.
 */
export async function syncOwnerProjects(access: OwnerAccess | null = ownerAccess()): Promise<boolean> {
  if (!access) return false;
  const { projects: remote } = await shareApi.listProjects(access);
  const byId = new Map(remote.map((p) => [p.id, p]));
  let changed = false;

  for (const r of remote) {
    const local = getLocal(r.id);
    if (local && (local.rev ?? 0) >= r.rev) continue;
    // Lokalne zmiany niewysłane na serwer połączy edytor; tu bierzemy wersję serwera tylko,
    // gdy lokalnej kopii nie ma albo jest starsza.
    if (local && local.rev && local.updatedAt > r.updatedAt) continue;
    putLocal({
      id: r.id,
      name: r.name,
      description: r.description,
      items: r.items,
      site: r.site,
      rev: r.rev,
      createdAt: local?.createdAt ?? r.updatedAt,
      updatedAt: r.updatedAt,
    });
    changed = true;
  }

  for (const local of listLocal()) {
    if (byId.has(local.id)) continue;
    try {
      const res = await shareApi.putProject(access, local.id, 0, toRemote(local));
      if (res.ok) putLocal({ ...local, rev: res.rev });
    } catch {
      // np. limit projektów: baza zostaje tylko lokalnie
    }
  }
  return changed;
}

export { normalizeCode };
