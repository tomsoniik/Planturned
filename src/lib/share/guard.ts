import 'server-only';
import { K, ShareError, db, ipTag } from './db';
import { LIMITS, type AuditEntry } from './shared';

/*
  Ochrona przed nadużyciami i dziennik bezpieczeństwa.
  - Limit w pamięci instancji: tani filtr na każde żądanie (także odczyty i odpytywanie edytora).
  - Limity w Redis: wspólne dla wszystkich instancji, na drogie lub wrażliwe akcje
    (nowa kolekcja, nowy kod, zapis, nieudane logowanie).
  - Dziennik: ostatnie LIMITS.log zdarzeń kolekcji, widoczny tylko dla właściciela.
*/

/** Adres klienta: Vercel ustawia x-real-ip i nadpisuje x-forwarded-for, klient ich nie podrobi. */
export function clientIp(request: Request): string {
  const real = request.headers.get('x-real-ip');
  const fwd = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return real || fwd || 'local';
}

// ---------- Limit w pamięci (na instancję) ----------

const memory = new Map<string, { n: number; reset: number }>();

export function memoryLimit(ip: string, max = 240, windowMs = 60_000) {
  const now = Date.now();
  if (memory.size > 5000) {
    for (const [k, v] of memory) if (v.reset < now) memory.delete(k);
  }
  const e = memory.get(ip);
  if (!e || e.reset < now) {
    memory.set(ip, { n: 1, reset: now + windowMs });
    return;
  }
  if (++e.n > max) throw new ShareError(429, 'Za dużo żądań. Odczekaj chwilę.');
}

// ---------- Limity w Redis ----------

/** Zwiększa licznik i ustawia wygaśnięcie przy pierwszym trafieniu (jedno polecenie). */
const INCR_SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1])) end
return n
`;

export const RULES = {
  workspace: { max: 3, window: 3600 },
  code: { max: 30, window: 3600 },
  write: { max: 300, window: 60 },
  restore: { max: 30, window: 3600 },
  rotate: { max: 5, window: 3600 },
  authFail: { max: 30, window: 600 },
} as const;
export type Bucket = keyof typeof RULES;

export async function hit(bucket: Bucket, ip: string): Promise<number> {
  const rule = RULES[bucket];
  return Number(await db().eval(INCR_SCRIPT, [K.limit(bucket, ipTag(ip))], [String(rule.window)]));
}

/** Rzuca 429, gdy limit przekroczony. */
export async function limit(bucket: Bucket, ip: string) {
  if ((await hit(bucket, ip)) > RULES[bucket].max) throw new ShareError(429, 'Za dużo prób. Spróbuj później.');
}

// ---------- Dziennik ----------

export async function audit(ws: string, ip: string | null, entry: Omit<AuditEntry, 't' | 'dev'>) {
  const full: AuditEntry = { t: new Date().toISOString(), ...entry, ...(ip ? { dev: ipTag(ip) } : {}) };
  try {
    await db().multi().lpush(K.log(ws), JSON.stringify(full)).ltrim(K.log(ws), 0, LIMITS.log - 1).exec();
  } catch (e) {
    // Dziennik nie może blokować pracy
    console.error('[share] audit', e);
  }
}

/** Wpis najwyżej raz na ttl sekund dla danego tagu (np. "edit:projekt:kod"). */
export async function auditOnce(ws: string, tag: string, ttl: number, ip: string | null, entry: Omit<AuditEntry, 't' | 'dev'>) {
  const fresh = await db().set(K.once(ws, tag), '1', { nx: true, ex: ttl });
  if (fresh) await audit(ws, ip, entry);
}

export async function readLog(ws: string): Promise<AuditEntry[]> {
  const raw = (await db().lrange(K.log(ws), 0, LIMITS.log - 1)) as string[];
  return raw.flatMap((r) => {
    try {
      return [JSON.parse(r) as AuditEntry];
    } catch {
      return [];
    }
  });
}
