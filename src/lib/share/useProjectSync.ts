"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlacedItem } from '../builder';
import { getProject as getLocal, updateProject as updateLocal, type Project } from '../projects';
import { ShareApiError, codeAccess, codeForWs, isFull, ownerAccess, shareApi, toRemote, type Access } from './client';
import { mergeItems, type RemoteProject, type Role } from './shared';

/*
  Wczytanie, autozapis i współpraca na żywo dla edytora.
  - Bez udostępniania: jak dawniej, tylko localStorage.
  - Właściciel z kodami: localStorage + serwer. Goście (?ws=...): tylko serwer, kod z listy wpisanych kodów.
  Zapis idzie z numerem wersji, na której oparto zmiany. Gdy ktoś zapisał w międzyczasie, serwer oddaje
  swoją wersję, zmiany łączymy klocek po klocku (mergeItems) i wysyłamy ponownie.
  Kod "tylko podgląd": każda lokalna zmiana wraca do wersji z serwera.
  Odpytywanie: co POLL_ACTIVE, gdy coś się dzieje, co POLL_IDLE po minucie ciszy; nigdy przy ukrytej karcie.
*/

const SAVE_DELAY = 400;
const POLL_ACTIVE = 4000;
const POLL_IDLE = 15000;
const IDLE_AFTER = 60_000;

export type SyncState = 'local' | 'live' | 'offline' | 'denied';

interface Options {
  id: string;
  /** Kolekcja gościa (z ?ws=...); null = własny projekt. */
  ws: string | null;
  items: PlacedItem[];
  /** Podmienia plan zmianą z zewnątrz (z serwera albo po połączeniu). */
  applyRemote: (items: PlacedItem[]) => void;
  /** Wczytanie: początkowy plan (np. po migracji starych projektów). */
  onLoad: (project: Project) => PlacedItem[];
  /** Próba zmiany przy kodzie tylko do podglądu. */
  onBlocked: () => void;
  /** Trwa przeciąganie, ramka, pędzel: nie podmieniamy planu pod kursorem. */
  busy: boolean;
}

export function useProjectSync({ id, ws, items, applyRemote, onLoad, onBlocked, busy }: Options) {
  const [project, setProject] = useState<Project | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [pending, setPending] = useState(false);
  const [sync, setSync] = useState<SyncState>('local');
  const [role, setRole] = useState<Role>('owner');

  const r = useRef({
    access: null as Access | null,
    guest: false,
    readOnly: false,
    baseRev: 0,
    baseItems: [] as PlacedItem[],
    lastSaved: '',
    inflight: false,
    dirty: false,
    items: [] as PlacedItem[],
    project: null as Project | null,
    busy: false,
    activity: 0,
    lastPoll: 0,
  });
  const cbs = useRef({ applyRemote, onLoad, onBlocked });
  useEffect(() => {
    cbs.current = { applyRemote, onLoad, onBlocked };
    r.current.items = items;
    r.current.busy = busy;
  });

  const fail = useCallback((e: unknown) => {
    if (e instanceof ShareApiError && (e.status === 401 || e.status === 403)) {
      // Kod cofnięty albo klucz zmieniony: dalej pracujemy lokalnie (właściciel) albo wcale (gość)
      r.current.access = null;
      setSync('denied');
    } else {
      setSync('offline');
    }
  }, []);

  /** Plan z zewnątrz staje się bieżącym i zapisanym stanem (bez odsyłania go z powrotem). */
  const adopt = useCallback(
    (next: PlacedItem[], remote?: RemoteProject) => {
      const s = r.current;
      s.lastSaved = JSON.stringify(next);
      s.items = next;
      s.activity = Date.now();
      cbs.current.applyRemote(next);
      if (remote && s.project && remote.name !== s.project.name) {
        s.project = { ...s.project, name: remote.name };
        setProject(s.project);
      }
      if (!s.guest) updateLocal(id, { items: next, rev: s.baseRev, ...(remote ? { name: remote.name } : {}) });
    },
    [id],
  );

  /** Wysyła bieżący plan; przy konflikcie łączy i próbuje dalej. */
  const push = useCallback(async () => {
    const s = r.current;
    if (!s.access || !s.project || s.readOnly) return;
    if (s.inflight) {
      s.dirty = true;
      return;
    }
    s.inflight = true;
    try {
      // Zmiany zrobione w trakcie wysyłania (dirty) idą zaraz po niej
      do {
        s.dirty = false;
        for (let attempt = 0; attempt < 5 && s.access && s.project; attempt++) {
          const sent = s.items;
          const res = await shareApi.putProject(s.access, id, s.baseRev, toRemote({ ...s.project, items: sent }));
          if (res.ok) {
            s.baseRev = res.rev;
            s.baseItems = sent;
            if (!s.guest) updateLocal(id, { rev: res.rev });
            setSync('live');
            break;
          }
          const merged = mergeItems(s.baseItems, s.items, res.current.items);
          s.baseRev = res.current.rev;
          s.baseItems = res.current.items;
          adopt(merged, res.current);
        }
      } while (s.dirty);
    } catch (e) {
      fail(e);
    } finally {
      s.inflight = false;
    }
  }, [id, adopt, fail]);

  /** Sprawdza, czy ktoś zmienił bazę; force pomija przerwę w ciszy. */
  const poll = useCallback(
    async (force = false) => {
      const s = r.current;
      if (!s.access || s.inflight || s.busy || document.visibilityState !== 'visible') return;
      const now = Date.now();
      const idle = now - s.activity > IDLE_AFTER;
      if (!force && idle && now - s.lastPoll < POLL_IDLE) return;
      if (JSON.stringify(s.items) !== s.lastSaved) return; // niezapisane zmiany: zapis i tak połączy
      s.lastPoll = now;
      try {
        const p = await shareApi.getProject(s.access, id, s.baseRev || undefined);
        if (s.inflight || s.busy || JSON.stringify(s.items) !== s.lastSaved) return;
        setSync('live');
        if (!isFull(p) || p.rev === s.baseRev) return;
        s.baseRev = p.rev;
        s.baseItems = p.items;
        adopt(p.items, p);
      } catch (e) {
        if (e instanceof ShareApiError && e.status === 404 && !s.guest) {
          // Właściciel: serwer jeszcze nie ma tej bazy (np. pusta, nowa): wysyłamy ją
          s.baseRev = 0;
          s.baseItems = [];
          void push();
          return;
        }
        fail(e);
      }
    },
    [id, adopt, push, fail],
  );

  // --- Wczytanie ---
  useEffect(() => {
    const s = r.current;
    let alive = true;
    const ready = (proj: Project, rev: number, base: PlacedItem[]) => {
      const start = cbs.current.onLoad(proj);
      s.project = proj;
      s.baseRev = rev;
      s.baseItems = base;
      s.items = start;
      s.lastSaved = JSON.stringify(start);
      s.activity = Date.now();
      setProject(proj);
      cbs.current.applyRemote(start);
    };

    if (ws) {
      s.guest = true;
      const code = codeForWs(ws);
      if (!code) {
        // Kod usunięty z listy albo link z innej przeglądarki
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSync('denied');
        setNotFound(true);
        return;
      }
      s.access = codeAccess(code);
      shareApi
        .getProject(s.access, id)
        .then((p) => {
          if (!alive || !isFull(p)) return;
          s.readOnly = p.role === 'view';
          setRole(p.role);
          const proj: Project = { id, name: p.name, description: p.description, items: p.items, site: p.site, rev: p.rev, createdAt: p.updatedAt, updatedAt: p.updatedAt };
          ready(proj, p.rev, p.items);
          setSync('live');
        })
        .catch((e) => {
          if (!alive) return;
          if (e instanceof ShareApiError && e.status === 401) setSync('denied');
          setNotFound(true);
        });
      return () => {
        alive = false;
      };
    }

    const local = getLocal(id);
    if (!local) {
      // localStorage jest dostępny dopiero po montażu
      setNotFound(true);
      return;
    }
    s.guest = false;
    s.access = ownerAccess();
    // Kopia z rev ma bazę równą sobie; bez rev (jeszcze nie na serwerze) baza jest pusta
    ready(local, local.rev ?? 0, local.rev ? local.items : []);
    if (s.access) setSync('live');
    return () => {
      alive = false;
    };
  }, [id, ws]);

  // --- Autozapis (debounce) ---
  useEffect(() => {
    const s = r.current;
    if (!project) return;
    const data = JSON.stringify(items);
    if (data === s.lastSaved) return;
    if (s.readOnly) {
      // Tylko podgląd: zmiana wraca od razu (serwer i tak by jej nie przyjął)
      adopt(s.baseItems);
      cbs.current.onBlocked();
      return;
    }
    s.activity = Date.now();
    setPending(true);
    const timeout = setTimeout(() => {
      s.lastSaved = data;
      if (!s.guest) updateLocal(id, { items });
      setPending(false);
      void push();
    }, SAVE_DELAY);
    return () => clearTimeout(timeout);
  }, [items, project, id, push, adopt]);

  // --- Odpytywanie o zmiany innych ---
  useEffect(() => {
    if (!project) return;
    const first = setTimeout(() => void poll(true), 0);
    const timer = setInterval(() => void poll(), POLL_ACTIVE);
    const onVisible = () => document.visibilityState === 'visible' && void poll(true);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [project, poll]);

  const rename = useCallback(
    (name: string) => {
      const s = r.current;
      const clean = name.trim();
      if (!s.project || !clean || clean === s.project.name || s.readOnly) return;
      s.project = { ...s.project, name: clean };
      setProject(s.project);
      if (!s.guest) updateLocal(id, { name: clean });
      void push();
    },
    [id, push],
  );

  return {
    project,
    notFound,
    pending,
    sync,
    role,
    guest: !!ws,
    readOnly: role === 'view',
    rename,
    /** Po przywróceniu wersji: pobierz od razu. */
    refresh: () => void poll(true),
  };
}
