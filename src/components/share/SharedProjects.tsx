"use client";

/* Bazy z kodów, które wpisał użytkownik. Każdy kod to osobna grupa; otwarcie edytuje bazę na żywo. */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CopySimple, Trash } from '@phosphor-icons/react';
import PlanThumbnail from '@/components/PlanThumbnail';
import { useI18n } from '@/components/I18nProvider';
import { useAppStore } from '@/store/useAppStore';
import { createProject } from '@/lib/projects';
import { ShareApiError, codeAccess, removeJoined, shareApi, type Joined } from '@/lib/share/client';
import type { RemoteProject, Role } from '@/lib/share/shared';
import p from '@/app/builder/projects.module.css';
import s from './share.module.css';

type Group = { role: Role; projects: RemoteProject[] };
type GroupState = Group | 'loading' | 'inactive' | 'error';

export default function SharedProjects({
  codes,
  onLeave,
  onCopied,
  timeAgo,
}: {
  codes: Joined[];
  onLeave: (code: string) => void;
  onCopied: () => void;
  timeAgo: (iso: string) => string;
}) {
  const { t } = useI18n();
  const { addNotification } = useAppStore();
  const [groups, setGroups] = useState<Record<string, GroupState>>({});

  const load = useCallback(() => {
    for (const { code } of codes) {
      shareApi
        .listProjects(codeAccess(code))
        .then((r) => setGroups((g) => ({ ...g, [code]: { role: r.role, projects: r.projects } })))
        .catch((e) =>
          setGroups((g) => {
            if (e instanceof ShareApiError && e.status === 401) return { ...g, [code]: 'inactive' };
            // Chwilowy błąd sieci: zostaje ostatnia znana lista
            return typeof g[code] === 'object' ? g : { ...g, [code]: 'error' };
          }),
        );
    }
  }, [codes]);

  useEffect(() => {
    load();
    // Po powrocie do karty: świeża lista (ktoś mógł dodać lub zmienić bazę)
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  if (codes.length === 0) return null;

  const leave = (code: string) => {
    if (!window.confirm(t.share.confirmLeave)) return;
    removeJoined(code);
    onLeave(code);
  };

  const copyToMine = (r: RemoteProject) => {
    const name = `${r.name} (${t.share.copySuffix})`;
    createProject({ name, description: r.description, items: r.items, site: r.site });
    addNotification(t.share.copiedToMine(r.name), 'success');
    onCopied();
  };

  return (
    <section className={s.shared} aria-labelledby="shared-title">
      <h2 id="shared-title" className={s.sharedTitle}>
        {t.share.sharedTitle}
      </h2>

      {codes.map(({ code, ws }) => {
        const state = groups[code] ?? 'loading';
        return (
          <div key={code} className={s.group}>
            <div className={s.groupHead}>
              <strong>{t.share.fromCode(code)}</strong>
              {typeof state === 'object' && state.role === 'view' && <span className={s.badge}>{t.share.viewOnlyGroup}</span>}
              <button className="icon-btn danger" onClick={() => leave(code)} aria-label={t.share.leave} title={t.share.leave}>
                <Trash size={14} weight="bold" />
              </button>
            </div>

            {state === 'loading' ? (
              <div className={p.grid} aria-busy>
                <div className={`${p.card} ${p.skeleton}`} />
              </div>
            ) : state === 'inactive' || state === 'error' ? (
              <p className={`${s.groupNote} ${s.groupNoteBad}`}>{state === 'inactive' ? t.share.inactive : t.share.unavailable}</p>
            ) : state.projects.length === 0 ? (
              <p className={s.groupNote}>{t.share.emptyShared}</p>
            ) : (
              <ul className={p.grid}>
                {state.projects.map((r) => (
                  <li key={r.id} className={p.card}>
                    <Link href={`/builder/${encodeURIComponent(r.id)}?ws=${encodeURIComponent(ws)}`} className={p.cardLink}>
                      <div className={p.thumb}>
                        {r.items.length > 0 ? (
                          <PlanThumbnail items={r.items} className={p.thumbSvg} />
                        ) : (
                          <span className={p.thumbEmpty}>{t.projects.emptyPlan}</span>
                        )}
                      </div>
                      <div className={p.meta}>
                        <h3 className={p.name}>{r.name}</h3>
                        <p className={p.details}>
                          {t.projects.elements(r.items.length)} · {timeAgo(r.updatedAt)}
                        </p>
                      </div>
                    </Link>
                    <div className={p.cardActions}>
                      <button className="icon-btn" title={t.share.copyToMine} aria-label={t.share.copyToMine} onClick={() => copyToMine(r)}>
                        <CopySimple size={16} weight="bold" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </section>
  );
}
