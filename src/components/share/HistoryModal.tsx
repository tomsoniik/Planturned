"use client";

/* Historia wersji bazy na serwerze (tylko właściciel): kto, kiedy, ile klocków; przywrócenie jednej z nich. */
import { useEffect, useState } from 'react';
import { ClockCounterClockwise } from '@phosphor-icons/react';
import { Modal } from '@/components/planner/Overlays';
import { useI18n } from '@/components/I18nProvider';
import { useAppStore } from '@/store/useAppStore';
import { ownerAccess, shareApi } from '@/lib/share/client';
import type { Actor, VersionMeta } from '@/lib/share/shared';
import s from './history.module.css';

export function actorName(by: Actor | undefined, t: ReturnType<typeof useI18n>['t']) {
  if (!by || by.kind === 'owner') return t.share.you;
  return by.label ? `${by.label} (${by.code.slice(0, 4)})` : t.share.fromCode(by.code);
}

export default function HistoryModal({ id, onClose, onRestored }: { id: string; onClose: () => void; onRestored: () => void }) {
  const { t, lang } = useI18n();
  const { addNotification } = useAppStore();
  const [versions, setVersions] = useState<VersionMeta[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    const access = ownerAccess();
    if (!access) return;
    shareApi
      .history(access, id)
      .then((r) => setVersions(r.versions))
      .catch(() => {
        setVersions([]);
        setError(t.share.error);
      });
  }, [id, t]);

  const when = (iso: string) =>
    new Date(iso).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  const restore = async (v: VersionMeta) => {
    const access = ownerAccess();
    if (!access || !window.confirm(t.share.confirmRestore(when(v.updatedAt)))) return;
    setBusy(v.rev);
    try {
      await shareApi.restore(access, id, v.rev);
      addNotification(t.share.restored, 'success');
      onRestored();
      onClose();
    } catch {
      setError(t.share.error);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal title={t.share.historyTitle} onClose={onClose}>
      <p className={s.intro}>{t.share.historyIntro}</p>
      {versions === null ? (
        <div className={s.skeleton} aria-busy />
      ) : versions.length === 0 ? (
        <p className={s.empty}>{t.share.historyEmpty}</p>
      ) : (
        <ul className={s.list}>
          {versions.map((v) => (
            <li key={v.rev} className={s.row}>
              <span className={s.text}>
                <strong>{when(v.updatedAt)}</strong>
                <span>
                  {actorName(v.by, t)}, {t.projects.elements(v.count)}
                </span>
              </span>
              <button className={s.restore} onClick={() => restore(v)} disabled={busy !== null}>
                <ClockCounterClockwise size={15} weight="bold" />
                {t.share.restore}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
