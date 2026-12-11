"use client";

/* Dziennik bezpieczeństwa kolekcji: kto, kiedy i co zrobił. Ważne zdarzenia wyróżnione kolorem. */
import { useEffect, useState } from 'react';
import { useI18n } from '@/components/I18nProvider';
import { ownerAccess, shareApi } from '@/lib/share/client';
import type { AuditAction, AuditEntry } from '@/lib/share/shared';
import { actorName } from './HistoryModal';
import s from './share.module.css';

const WARN: AuditAction[] = ['bigDelete', 'authFail', 'denied', 'limited', 'keyRotate', 'code.revokeAll', 'delete'];

export default function AuditLog() {
  const { t, lang } = useI18n();
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const access = ownerAccess();
    if (!access) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEntries([]);
      return;
    }
    shareApi
      .log(access)
      .then((r) => setEntries(r.entries))
      .catch(() => {
        setEntries([]);
        setError(true);
      });
  }, []);

  const when = (iso: string) => new Date(iso).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  const detail = (e: AuditEntry) => {
    const parts: string[] = [];
    if (e.p) parts.push(`"${e.p.name}"`);
    if (e.n) parts.push(t.share.counts(e.n[0], e.n[1]));
    if (e.a === 'code.create' && e.d) {
      const [role, label] = e.d.split(':');
      parts.push(`${label ? `${label}, ` : ''}${role === 'view' ? t.share.roleViewShort : t.share.roleEditShort}`);
    } else if (e.a === 'code.revoke' && e.d) {
      parts.push(e.d.replace(':', ', '));
    }
    return parts.join(', ');
  };

  if (entries === null) return <div className={s.skeletonRow} aria-busy />;
  if (error) return <p className={s.error}>{t.share.error}</p>;
  if (entries.length === 0) return <p className={s.empty}>{t.share.logEmpty}</p>;

  return (
    <ol className={s.log}>
      {entries.map((e, i) => (
        <li key={`${e.t}-${i}`} className={s.logRow} data-warn={WARN.includes(e.a) || undefined}>
          <time className={s.logTime} dateTime={e.t}>
            {when(e.t)}
          </time>
          <span className={s.logBody}>
            <strong>{t.share.actions[e.a]}</strong>
            {detail(e) && <span>{detail(e)}</span>}
            <span className={s.logWho}>
              {e.by ? actorName(e.by, t) : ''}
              {e.by && e.dev ? ', ' : ''}
              {e.dev ? t.share.device(e.dev.slice(0, 4)) : ''}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}
