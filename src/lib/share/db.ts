import 'server-only';
import { createHash, createHmac } from 'node:crypto';
import { Redis } from '@upstash/redis';

/*
  Baza udostępniania. Najlepiej osobna baza Upstash (SHARE_REDIS_REST_*), żeby spam albo zapełnienie
  nie dotknęło treści CMS; bez niej używamy tej samej co CMS (UPSTASH_REDIS_REST_* / KV_REST_API_*).
  Same stringi, bez automatycznej deserializacji.

  Klucze:
    share:ws:{ws}                 skrót klucza właściciela
    share:ws:{ws}:p               zbiór id projektów
    share:ws:{ws}:p:{id}          dane projektu (JSON)
    share:ws:{ws}:p:{id}:rev      numer wersji
    share:ws:{ws}:p:{id}:meta     { rev, updatedAt, by, count } bieżącej wersji
    share:ws:{ws}:p:{id}:h        historia: pełne wersje, najnowsza pierwsza
    share:ws:{ws}:p:{id}:hm       historia: same metadane (ta sama kolejność co :h)
    share:ws:{ws}:p:{id}:hts      czas ostatniego zrzutu do historii (ms)
    share:ws:{ws}:c               zbiór kodów
    share:ws:{ws}:log             dziennik bezpieczeństwa, najnowszy pierwszy
    share:ws:{ws}:once:{tag}      blokada powtórzeń wpisów dziennika (wygasa)
    share:code:{code}             { ws, label, role, createdAt }
    share:rl:{bucket}:{ip}        liczniki limitów (wygasają)
*/

let client: Redis | null | undefined;

export function redis(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.SHARE_REDIS_REST_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.SHARE_REDIS_REST_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  client = url && token ? new Redis({ url, token, automaticDeserialization: false }) : null;
  return client;
}

export class ShareError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function db(): Redis {
  const r = redis();
  if (!r) throw new ShareError(503, 'Udostępnianie nie jest skonfigurowane (brak Upstash Redis).');
  return r;
}

export const K = {
  ws: (ws: string) => `share:ws:${ws}`,
  projects: (ws: string) => `share:ws:${ws}:p`,
  data: (ws: string, id: string) => `share:ws:${ws}:p:${id}`,
  rev: (ws: string, id: string) => `share:ws:${ws}:p:${id}:rev`,
  meta: (ws: string, id: string) => `share:ws:${ws}:p:${id}:meta`,
  hist: (ws: string, id: string) => `share:ws:${ws}:p:${id}:h`,
  histMeta: (ws: string, id: string) => `share:ws:${ws}:p:${id}:hm`,
  histTs: (ws: string, id: string) => `share:ws:${ws}:p:${id}:hts`,
  codes: (ws: string) => `share:ws:${ws}:c`,
  log: (ws: string) => `share:ws:${ws}:log`,
  once: (ws: string, tag: string) => `share:ws:${ws}:once:${tag}`,
  code: (code: string) => `share:code:${code}`,
  limit: (bucket: string, ip: string) => `share:rl:${bucket}:${ip}`,
};

export const projectKeys = (ws: string, id: string) => [
  K.data(ws, id),
  K.rev(ws, id),
  K.meta(ws, id),
  K.hist(ws, id),
  K.histMeta(ws, id),
  K.histTs(ws, id),
];

export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

/** Skrót IP do dziennika i limitów: nie da się z niego odczytać adresu bez sekretu serwera. */
export function ipTag(ip: string) {
  const secret = process.env.SHARE_SECRET ?? process.env.AUTH_SECRET ?? 'untmatica-share';
  return createHmac('sha256', secret).update(ip).digest('hex').slice(0, 12);
}

export const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
