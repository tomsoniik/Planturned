import 'server-only';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { PlacedItem } from '../builder';
import { ID_RE, K, ShareError, db, ipTag, projectKeys, sha256 } from './db';
import { RULES, audit, auditOnce, clientIp, hit, limit, memoryLimit, readLog } from './guard';
import {
  LIMITS,
  normalizeCode,
  randomCode,
  type Actor,
  type AuditEntry,
  type CodeRole,
  type RemoteData,
  type RemoteProject,
  type Role,
  type ShareCode,
  type VersionMeta,
} from './shared';

/*
  Udostępnianie baz bez kont.

  Właściciel ("kolekcja") ma w przeglądarce id i tajny klucz (256 bitów); na serwerze leży tylko skrót.
  Kod dostępu wskazuje kolekcję i daje edycję albo tylko podgląd wszystkich jej baz.
  Kody, historię wersji, przywracanie, usuwanie i dziennik obsługuje tylko właściciel.
  Opis kluczy w db.ts, limity i dziennik w guard.ts.
*/

export { ShareError } from './db';

export interface Ctx {
  ws: string;
  role: Role;
  actor: Actor;
  ip: string;
}

const actorTag = (a: Actor) => (a.kind === 'owner' ? 'owner' : a.code);

// ---------- Dostęp ----------

/** Nagłówek Authorization: "Owner <ws>.<klucz>" albo "Code <kod>". */
export async function resolveAccess(request: Request): Promise<Ctx> {
  const ip = clientIp(request);
  memoryLimit(ip);
  const header = request.headers.get('authorization') ?? '';
  const space = header.indexOf(' ');
  const scheme = space < 0 ? header : header.slice(0, space);
  const value = space < 0 ? '' : header.slice(space + 1).trim();
  const failKey = K.limit('authFail', ipTag(ip));

  const denied = async (ws?: string): Promise<never> => {
    await hit('authFail', ip);
    if (ws) await auditOnce(ws, `authFail:${ipTag(ip)}`, 600, ip, { a: 'authFail' });
    throw new ShareError(401, scheme === 'Code' ? 'Kod jest nieprawidłowy albo został cofnięty' : 'Brak dostępu');
  };
  const tooMany = (fails: unknown) => {
    if (Number(fails) >= RULES.authFail.max) throw new ShareError(429, 'Za dużo nieudanych prób. Spróbuj za kilka minut.');
  };

  if (scheme === 'Owner') {
    const dot = value.indexOf('.');
    const ws = value.slice(0, dot);
    const key = value.slice(dot + 1);
    if (dot < 0 || !ID_RE.test(ws) || !key) return denied();
    // Licznik porażek i skrót klucza jednym poleceniem
    const [fails, stored] = (await db().mget<(string | null)[]>(failKey, K.ws(ws))) ?? [];
    tooMany(fails);
    const given = sha256(key);
    if (!stored || stored.length !== given.length || !timingSafeEqual(Buffer.from(stored), Buffer.from(given))) {
      return denied(stored ? ws : undefined);
    }
    return { ws, role: 'owner', actor: { kind: 'owner' }, ip };
  }

  if (scheme === 'Code') {
    const code = normalizeCode(value);
    if (!code) return denied();
    const [fails, raw] = (await db().mget<(string | null)[]>(failKey, K.code(code))) ?? [];
    tooMany(fails);
    if (!raw) return denied();
    const entry = JSON.parse(raw) as { ws: string; label?: string; role?: CodeRole };
    const role: CodeRole = entry.role === 'view' ? 'view' : 'edit';
    return { ws: entry.ws, role, actor: { kind: 'code', code, label: entry.label ?? '' }, ip };
  }

  return denied();
}

export function requireOwner(ctx: Ctx) {
  if (ctx.role !== 'owner') throw new ShareError(403, 'Tylko właściciel może to zrobić');
}

async function requireEdit(ctx: Ctx) {
  if (ctx.role !== 'view') return;
  // Bez nazwy bazy: pochodziłaby z odrzuconego żądania
  await auditOnce(ctx.ws, `denied:${actorTag(ctx.actor)}`, 600, ctx.ip, { a: 'denied', by: ctx.actor });
  throw new ShareError(403, 'Ten kod pozwala tylko oglądać');
}

/** Nowa kolekcja; klucz wraca tylko tutaj i zostaje w przeglądarce właściciela. */
export async function createWorkspace(request: Request): Promise<{ ws: string; key: string }> {
  const ip = clientIp(request);
  memoryLimit(ip);
  await limit('workspace', ip);
  const ws = randomBytes(12).toString('base64url');
  const key = randomBytes(32).toString('base64url');
  await db().set(K.ws(ws), sha256(key), { nx: true });
  return { ws, key };
}

/** Nowy klucz właściciela; stary przestaje działać od razu (np. po wycieku pliku z kluczem). */
export async function rotateKey(ctx: Ctx): Promise<{ ws: string; key: string }> {
  requireOwner(ctx);
  await limit('rotate', ctx.ip);
  const key = randomBytes(32).toString('base64url');
  await db().set(K.ws(ctx.ws), sha256(key));
  await audit(ctx.ws, ctx.ip, { a: 'keyRotate', by: ctx.actor });
  return { ws: ctx.ws, key };
}

// ---------- Projekty ----------

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7 ? v : null);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Przepuszcza tylko znane pola; rzuca 400 przy złym kształcie. */
export function parseProject(body: unknown): Pick<RemoteData, 'name' | 'description' | 'items' | 'site'> {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== 'object' || !Array.isArray(b.items)) throw new ShareError(400, 'Zły format projektu');
  if (b.items.length > LIMITS.items) throw new ShareError(413, `Za dużo elementów (max ${LIMITS.items})`);

  const items: PlacedItem[] = b.items.map((raw) => {
    const i = raw as Record<string, unknown>;
    const x = num(i?.x), y = num(i?.y), rotation = num(i?.rotation);
    if (typeof i?.id !== 'string' || typeof i.itemId !== 'string' || x === null || y === null || rotation === null) {
      throw new ShareError(400, 'Zły format elementu');
    }
    const item: PlacedItem = { id: i.id.slice(0, 64), itemId: i.itemId.slice(0, 64), x, y, rotation };
    // Tylko kolory w zapisie, który rozumie canvas (hex, rgb(), nazwa)
    if (typeof i.customColor === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]{1,40}\)|[a-z]{3,20})$/i.test(i.customColor)) {
      item.customColor = i.customColor;
    }
    const floor = num(i.floor);
    if (floor) item.floor = floor;
    return item;
  });

  const s = b.site as Record<string, unknown> | undefined;
  const site =
    s && typeof s.map === 'string' && num(s.x) !== null && num(s.z) !== null && num(s.elevation) !== null
      ? { map: s.map.slice(0, 64), x: s.x as number, z: s.z as number, elevation: s.elevation as number }
      : undefined;

  return { name: str(b.name, LIMITS.name).trim() || 'Baza', description: str(b.description, LIMITS.description), items, site };
}

export async function listProjects(ctx: Ctx): Promise<RemoteProject[]> {
  const r = db();
  if (ctx.actor.kind === 'code') {
    await auditOnce(ctx.ws, `open:${ctx.actor.code}`, 3600, ctx.ip, { a: 'open', by: ctx.actor });
  }
  const ids = (await r.smembers(K.projects(ctx.ws))) as string[];
  if (ids.length === 0) return [];
  const values = (await r.mget<(string | null)[]>(...ids.flatMap((id) => [K.data(ctx.ws, id), K.rev(ctx.ws, id)]))) ?? [];
  const out: RemoteProject[] = [];
  ids.forEach((id, n) => {
    const data = values[n * 2];
    const rev = Number(values[n * 2 + 1]);
    if (data && rev) out.push({ ...(JSON.parse(data) as RemoteData), id, rev });
  });
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Cały projekt, albo tylko numer wersji, gdy klient ma już tę wersję. */
export async function getProject(ctx: Ctx, id: string, knownRev?: number): Promise<RemoteProject | { id: string; rev: number } | null> {
  if (!ID_RE.test(id)) return null;
  const r = db();
  const rev = Number(await r.get<string>(K.rev(ctx.ws, id)));
  if (!rev) return null;
  if (knownRev === rev) return { id, rev };
  const [data, rev2] = (await r.mget<(string | null)[]>(K.data(ctx.ws, id), K.rev(ctx.ws, id))) ?? [];
  if (!data) return null;
  return { ...(JSON.parse(data) as RemoteData), id, rev: Number(rev2) };
}

/*
  Zapis tylko na wersji, którą zna klient (compare-and-set w jednym skrypcie).
  Przy snapshot=1 poprzednia wersja trafia do historii (pełne dane + metadane, max ARGV[9] wpisów).
  Zwraca {nową wersję}, {-1} brak projektu i brak prawa do utworzenia, {-2} limit projektów,
  albo {aktualną wersję, dane}, gdy ktoś zapisał w międzyczasie.
  KEYS: rev, data, projekty, meta, historia, historia-meta, czas-zrzutu
  ARGV: baseRev, data, id, allowCreate, maxProjects, meta, snapshot, now, historyMax
*/
const CAS = `
local cur = tonumber(redis.call('GET', KEYS[1]) or '0')
if cur == 0 then
  if ARGV[4] ~= '1' then return {-1} end
  if redis.call('SCARD', KEYS[3]) >= tonumber(ARGV[5]) then return {-2} end
end
if cur ~= tonumber(ARGV[1]) then return {cur, redis.call('GET', KEYS[2])} end
if cur > 0 and ARGV[7] == '1' then
  local old = redis.call('GET', KEYS[2])
  local oldMeta = redis.call('GET', KEYS[4])
  if old and oldMeta then
    local max = tonumber(ARGV[9]) - 1
    redis.call('LPUSH', KEYS[5], old)
    redis.call('LTRIM', KEYS[5], 0, max)
    redis.call('LPUSH', KEYS[6], oldMeta)
    redis.call('LTRIM', KEYS[6], 0, max)
    redis.call('SET', KEYS[7], ARGV[8])
  end
end
redis.call('SET', KEYS[1], cur + 1)
redis.call('SET', KEYS[2], ARGV[2])
redis.call('SET', KEYS[4], ARGV[6])
redis.call('SADD', KEYS[3], ARGV[3])
return {cur + 1}
`;

/** Zrzut do historii najwyżej co tyle; częściej przy dużym usuwaniu i przy przywracaniu. */
const SNAPSHOT_EVERY = 5 * 60_000;

export type PutResult = { ok: true; rev: number } | { ok: false; current: RemoteProject };

export async function putProject(
  ctx: Ctx,
  id: string,
  baseRev: number,
  project: Pick<RemoteData, 'name' | 'description' | 'items' | 'site'>,
  opts: { restoredFrom?: number } = {},
): Promise<PutResult> {
  if (!ID_RE.test(id)) throw new ShareError(400, 'Złe id projektu');
  const ref = { id, name: project.name };
  await requireEdit(ctx);
  try {
    await limit('write', ctx.ip);
  } catch (e) {
    await auditOnce(ctx.ws, `limited:${ipTag(ctx.ip)}`, 600, ctx.ip, { a: 'limited', by: ctx.actor, p: ref });
    throw e;
  }

  const r = db();
  const [metaRaw, hts] = (await r.mget<(string | null)[]>(K.meta(ctx.ws, id), K.histTs(ctx.ws, id))) ?? [];
  const before = metaRaw ? (JSON.parse(metaRaw) as VersionMeta).count : 0;
  const after = project.items.length;
  const now = Date.now();
  const bigDelete = before >= 10 && after <= before / 2;
  const snapshot = opts.restoredFrom !== undefined || bigDelete || !hts || now - Number(hts) >= SNAPSHOT_EVERY;

  const updatedAt = new Date(now).toISOString();
  const data: RemoteData = { ...project, updatedAt, by: ctx.actor };
  const meta: VersionMeta = { rev: baseRev + 1, updatedAt, by: ctx.actor, count: after };

  const res = (await r.eval(
    CAS,
    [K.rev(ctx.ws, id), K.data(ctx.ws, id), K.projects(ctx.ws), K.meta(ctx.ws, id), K.hist(ctx.ws, id), K.histMeta(ctx.ws, id), K.histTs(ctx.ws, id)],
    [String(baseRev), JSON.stringify(data), id, ctx.role === 'owner' ? '1' : '0', String(LIMITS.projects), JSON.stringify(meta), snapshot ? '1' : '0', String(now), String(LIMITS.history)],
  )) as [number, string?];

  const [rev, current] = res;
  if (rev === -1) throw new ShareError(404, 'Nie ma takiego projektu');
  if (rev === -2) throw new ShareError(413, `Za dużo projektów (max ${LIMITS.projects})`);
  if (current !== undefined) return { ok: false, current: { ...(JSON.parse(current) as RemoteData), id, rev } };

  if (opts.restoredFrom !== undefined) {
    await audit(ctx.ws, ctx.ip, { a: 'restore', by: ctx.actor, p: ref, rev: opts.restoredFrom, n: [before, after] });
  } else if (bigDelete) {
    await audit(ctx.ws, ctx.ip, { a: 'bigDelete', by: ctx.actor, p: ref, n: [before, after] });
  } else {
    await auditOnce(ctx.ws, `edit:${id}:${actorTag(ctx.actor)}`, 300, ctx.ip, { a: 'edit', by: ctx.actor, p: ref, n: [before, after] });
  }
  return { ok: true, rev };
}

export async function deleteProject(ctx: Ctx, id: string) {
  requireOwner(ctx);
  if (!ID_RE.test(id)) return;
  const r = db();
  const data = await r.get<string>(K.data(ctx.ws, id));
  await r.multi().del(...projectKeys(ctx.ws, id)).srem(K.projects(ctx.ws), id).exec();
  if (data) await audit(ctx.ws, ctx.ip, { a: 'delete', by: ctx.actor, p: { id, name: (JSON.parse(data) as RemoteData).name } });
}

// ---------- Historia wersji ----------

export async function listHistory(ctx: Ctx, id: string): Promise<VersionMeta[]> {
  requireOwner(ctx);
  if (!ID_RE.test(id)) return [];
  const raw = (await db().lrange(K.histMeta(ctx.ws, id), 0, LIMITS.history - 1)) as string[];
  return raw.map((m) => JSON.parse(m) as VersionMeta);
}

/** Przywraca wersję z historii jako nową wersję (bieżąca trafia do historii, więc da się to cofnąć). */
export async function restoreVersion(ctx: Ctx, id: string, rev: number): Promise<{ rev: number }> {
  requireOwner(ctx);
  await limit('restore', ctx.ip);
  if (!ID_RE.test(id)) throw new ShareError(400, 'Złe id projektu');
  const r = db();
  const metas = (await r.lrange(K.histMeta(ctx.ws, id), 0, LIMITS.history - 1)) as string[];
  const index = metas.findIndex((m) => (JSON.parse(m) as VersionMeta).rev === rev);
  if (index < 0) throw new ShareError(404, 'Nie ma takiej wersji');
  const raw = await r.lindex(K.hist(ctx.ws, id), index);
  if (!raw) throw new ShareError(404, 'Nie ma takiej wersji');
  const old = JSON.parse(raw as string) as RemoteData;

  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = Number(await r.get<string>(K.rev(ctx.ws, id)));
    if (!cur) throw new ShareError(404, 'Nie ma takiego projektu');
    const res = await putProject(ctx, id, cur, { name: old.name, description: old.description, items: old.items, site: old.site }, { restoredFrom: rev });
    if (res.ok) return { rev: res.rev };
  }
  throw new ShareError(409, 'Ktoś właśnie edytuje tę bazę. Spróbuj ponownie.');
}

// ---------- Kody ----------

export async function listCodes(ctx: Ctx): Promise<ShareCode[]> {
  requireOwner(ctx);
  const r = db();
  const codes = (await r.smembers(K.codes(ctx.ws))) as string[];
  if (codes.length === 0) return [];
  const values = (await r.mget<(string | null)[]>(...codes.map(K.code))) ?? [];
  return codes
    .flatMap((code, i) => {
      const v = values[i];
      if (!v) return [];
      const { label, role, createdAt } = JSON.parse(v) as { label: string; role?: CodeRole; createdAt: string };
      return [{ code, label, role: role === 'view' ? ('view' as const) : ('edit' as const), createdAt }];
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createCode(ctx: Ctx, label: unknown, role: unknown): Promise<ShareCode> {
  requireOwner(ctx);
  await limit('code', ctx.ip);
  const r = db();
  if ((await r.scard(K.codes(ctx.ws))) >= LIMITS.codes) throw new ShareError(413, `Za dużo kodów (max ${LIMITS.codes})`);
  const entry = {
    label: str(label, LIMITS.label).trim(),
    role: (role === 'view' ? 'view' : 'edit') as CodeRole,
    createdAt: new Date().toISOString(),
  };
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    // NX: nowy kod nigdy nie nadpisze cudzego
    if (await r.set(K.code(code), JSON.stringify({ ws: ctx.ws, ...entry }), { nx: true })) {
      await r.sadd(K.codes(ctx.ws), code);
      await audit(ctx.ws, ctx.ip, { a: 'code.create', by: ctx.actor, d: `${entry.role}${entry.label ? `:${entry.label}` : ''}`, p: undefined });
      return { code, ...entry };
    }
  }
  throw new ShareError(500, 'Nie udało się wygenerować kodu');
}

export async function revokeCode(ctx: Ctx, input: string) {
  requireOwner(ctx);
  const code = normalizeCode(input);
  if (!code) return;
  const r = db();
  // Cofnąć można tylko kod z własnej kolekcji
  if (!(await r.sismember(K.codes(ctx.ws), code))) return;
  const raw = await r.get<string>(K.code(code));
  await r.multi().del(K.code(code)).srem(K.codes(ctx.ws), code).exec();
  const label = raw ? (JSON.parse(raw) as { label?: string }).label ?? '' : '';
  await audit(ctx.ws, ctx.ip, { a: 'code.revoke', by: ctx.actor, d: label ? `${code}:${label}` : code });
}

/** Awaryjnie: cofa wszystkie kody naraz. */
export async function revokeAllCodes(ctx: Ctx) {
  requireOwner(ctx);
  const r = db();
  const codes = (await r.smembers(K.codes(ctx.ws))) as string[];
  if (codes.length) await r.multi().del(...codes.map(K.code), K.codes(ctx.ws)).exec();
  await audit(ctx.ws, ctx.ip, { a: 'code.revokeAll', by: ctx.actor, d: String(codes.length) });
}

export async function getLog(ctx: Ctx): Promise<AuditEntry[]> {
  requireOwner(ctx);
  return readLog(ctx.ws);
}

// ---------- Odpowiedzi ----------

const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

/** Wspólna obsługa błędów dla route handlerów. */
export async function handle(run: () => Promise<unknown>): Promise<Response> {
  try {
    const body = await run();
    return Response.json(body ?? { ok: true }, { headers: HEADERS });
  } catch (e) {
    if (e instanceof ShareError) return Response.json({ error: e.message }, { status: e.status, headers: HEADERS });
    console.error('[share]', e);
    return Response.json({ error: 'Błąd serwera' }, { status: 500, headers: HEADERS });
  }
}

/** Ciało żądania jako JSON, z limitem rozmiaru. */
export async function readJson(request: Request, maxBytes = 2_000_000): Promise<unknown> {
  const declared = Number(request.headers.get('content-length'));
  if (declared > maxBytes) throw new ShareError(413, 'Za duże żądanie');
  const text = await request.text();
  if (text.length > maxBytes) throw new ShareError(413, 'Za duże żądanie');
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new ShareError(400, 'Zły JSON');
  }
}
