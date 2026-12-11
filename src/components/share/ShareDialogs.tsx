"use client";

/*
  Okna udostępniania na liście projektów:
  - ShareDialog: właściciel generuje, kopiuje i cofa kody, pilnuje klucza i czyta dziennik,
    albo (bez klucza w tej przeglądarce) wczytuje klucz z innego urządzenia,
  - JoinDialog: wpisanie cudzego kodu.
*/
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowsClockwise, Copy, DownloadSimple, Key, X } from '@phosphor-icons/react';
import { useI18n } from '@/components/I18nProvider';
import { useAppStore } from '@/store/useAppStore';
import {
  ShareApiError,
  addJoined,
  codeAccess,
  downloadRecovery,
  enableSharing,
  importRecovery,
  normalizeCode,
  ownerAccess,
  rotateOwnerKey,
  shareApi,
} from '@/lib/share/client';
import type { CodeRole, ShareCode } from '@/lib/share/shared';
import AuditLog from './AuditLog';
import s from './share.module.css';

type T = ReturnType<typeof useI18n>['t'];

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useI18n();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className={s.backdrop} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className={s.dialog} role="dialog" aria-modal="true" aria-label={title}>
        <header className={s.head}>
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t.planner.close}>
            <X size={16} weight="bold" />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

function errorText(e: unknown, t: T) {
  if (e instanceof ShareApiError) {
    if (e.status === 0 || e.status === 503) return t.share.unavailable;
    if (e.status === 429) return e.message;
  }
  return t.share.error;
}

function ErrorLine({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p className={s.error} role="alert">
      {text}
    </p>
  );
}

// ---------- Udostępnij ----------

export function ShareDialog({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const { t } = useI18n();
  const [view, setView] = useState<'main' | 'import'>('main');
  return (
    <Dialog title={view === 'main' ? t.share.title : t.share.importTitle} onClose={onClose}>
      {view === 'main' ? (
        <ShareMain onChanged={onChanged} onImport={() => setView('import')} />
      ) : (
        <ImportKey
          onBack={() => setView('main')}
          onDone={() => {
            onChanged();
            setView('main');
          }}
        />
      )}
    </Dialog>
  );
}

function ShareMain({ onChanged, onImport }: { onChanged: () => void; onImport: () => void }) {
  const { t, lang } = useI18n();
  const { addNotification } = useAppStore();
  const [owner, setOwner] = useState(false);
  const [codes, setCodes] = useState<ShareCode[] | null>(null);
  const [label, setLabel] = useState('');
  const [role, setRole] = useState<CodeRole>('edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fresh, setFresh] = useState<string | null>(null);
  const [logOpen, setLogOpen] = useState(false);

  useEffect(() => {
    const access = ownerAccess();
    // localStorage czytamy dopiero po montażu
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOwner(!!access);
    if (!access) {
      setCodes([]);
      return;
    }
    shareApi
      .listCodes(access)
      .then((r) => setCodes(r.codes))
      .catch((e) => {
        setCodes([]);
        setError(e instanceof ShareApiError && e.status === 401 ? t.share.wrongKey : errorText(e, t));
      });
  }, [t]);

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      addNotification(t.share.copied, 'success');
    } catch {
      // brak uprawnień do schowka: kod i tak jest widoczny
    }
  };

  const generate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const access = await enableSharing();
      setOwner(true);
      const code = await shareApi.createCode(access, label, role);
      setCodes((c) => [code, ...(c ?? [])]);
      setFresh(code.code);
      setLabel('');
      onChanged();
      void copy(code.code);
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (code: string) => {
    const access = ownerAccess();
    if (!access || !window.confirm(t.share.confirmRevoke(code))) return;
    try {
      await shareApi.revokeCode(access, code);
      setCodes((c) => c?.filter((x) => x.code !== code) ?? null);
      addNotification(t.share.revoked, 'success');
    } catch (err) {
      setError(errorText(err, t));
    }
  };

  const revokeAll = async () => {
    const access = ownerAccess();
    if (!access || !window.confirm(t.share.confirmRevokeAll)) return;
    try {
      await shareApi.revokeAll(access);
      setCodes([]);
      addNotification(t.share.revokedAll, 'success');
    } catch (err) {
      setError(errorText(err, t));
    }
  };

  const download = () => downloadRecovery({ title: t.share.keyFileTitle, warning: t.share.keyFileWarning });

  const rotate = async () => {
    if (!window.confirm(t.share.confirmRotate)) return;
    try {
      await rotateOwnerKey();
      addNotification(t.share.rotated, 'success');
      download();
    } catch (err) {
      setError(errorText(err, t));
    }
  };

  const date = (iso: string) => new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <>
      <p className={s.intro}>{t.share.intro}</p>

      <form className={s.form} onSubmit={generate}>
        <label className={s.label} htmlFor="share-label">
          {t.share.labelField}
        </label>
        <input
          id="share-label"
          className={`input ${s.field}`}
          value={label}
          maxLength={40}
          placeholder={t.share.labelPlaceholder}
          onChange={(e) => setLabel(e.target.value)}
          autoFocus
        />
        <fieldset className={s.roles}>
          <legend className={s.label}>{t.share.roleField}</legend>
          {(['edit', 'view'] as const).map((r) => (
            <label key={r} className={s.role} data-on={role === r || undefined}>
              <input type="radio" name="share-role" value={r} checked={role === r} onChange={() => setRole(r)} />
              {r === 'edit' ? t.share.roleEdit : t.share.roleView}
            </label>
          ))}
        </fieldset>
        <button className={`btn btn-primary ${s.submit}`} type="submit" disabled={busy}>
          {busy ? t.share.generating : t.share.generate}
        </button>
        <ErrorLine text={error} />
      </form>

      <div className={s.section}>
        <div className={s.sectionHead}>
          <h3 className={s.sectionTitle}>{t.share.codes}</h3>
          {codes && codes.length > 1 && (
            <button className={`btn btn-ghost ${s.small} ${s.dangerBtn}`} onClick={revokeAll}>
              {t.share.revokeAll}
            </button>
          )}
        </div>
        {codes === null ? (
          <div className={s.codes} aria-busy aria-label={t.share.loadingCodes}>
            <div className={s.skeletonRow} />
          </div>
        ) : codes.length === 0 ? (
          <p className={s.empty}>{t.share.noCodes}</p>
        ) : (
          <ul className={s.codes}>
            {codes.map((c) => (
              <li key={c.code} className={`${s.code}${fresh === c.code ? ` ${s.codeFresh}` : ''}`}>
                <span className={s.codeText}>
                  <span className={s.codeValue}>{c.code}</span>
                  <span className={s.codeMeta}>
                    {[c.label, c.role === 'view' ? t.share.roleViewShort : t.share.roleEditShort, date(c.createdAt)].filter(Boolean).join(', ')}
                  </span>
                </span>
                <button className="icon-btn" onClick={() => copy(c.code)} aria-label={t.share.copy} title={t.share.copy}>
                  <Copy size={16} weight="bold" />
                </button>
                <button className={`btn btn-ghost ${s.small} ${s.dangerBtn}`} onClick={() => revoke(c.code)}>
                  {t.share.revoke}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {owner && (
        <div className={s.section}>
          <h3 className={s.sectionTitle}>{t.share.keyTitle}</h3>
          <p className={s.sectionText}>{t.share.keyText}</p>
          <div className={s.actions}>
            <button className={`btn btn-ghost ${s.small}`} onClick={download}>
              <DownloadSimple size={15} weight="bold" />
              {t.share.keyDownload}
            </button>
            <button className={`btn btn-ghost ${s.small}`} onClick={rotate}>
              <ArrowsClockwise size={15} weight="bold" />
              {t.share.keyRotate}
            </button>
          </div>
        </div>
      )}

      {owner && (
        <div className={s.section}>
          <div className={s.sectionHead}>
            <h3 className={s.sectionTitle}>{t.share.logTitle}</h3>
            <button className={`btn btn-ghost ${s.small}`} onClick={() => setLogOpen((v) => !v)} aria-expanded={logOpen}>
              {logOpen ? t.share.logHide : t.share.logShow}
            </button>
          </div>
          {logOpen && <AuditLog />}
        </div>
      )}

      <p className={s.note}>{t.share.note}</p>
      <button className={s.link} onClick={onImport}>
        <Key size={14} weight="bold" />
        {t.share.keyImport}
      </button>
    </>
  );
}

function ImportKey({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const { t } = useI18n();
  const { addNotification } = useAppStore();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (ownerAccess() && !window.confirm(t.share.confirmReplaceKey)) return;
    setBusy(true);
    setError('');
    try {
      await importRecovery(value);
      addNotification(t.share.imported, 'success');
      onDone();
    } catch (err) {
      if (err instanceof ShareApiError && err.status === 400) setError(t.share.badKey);
      else if (err instanceof ShareApiError && err.status === 401) setError(t.share.wrongKey);
      else setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={s.form} onSubmit={submit}>
      <p className={s.intro}>{t.share.importText}</p>
      <label className={s.label} htmlFor="owner-key">
        {t.share.importField}
      </label>
      <textarea
        id="owner-key"
        className={`input ${s.keyInput}`}
        value={value}
        rows={3}
        spellCheck={false}
        autoComplete="off"
        placeholder="untm1...."
        onChange={(e) => setValue(e.target.value)}
        autoFocus
      />
      <ErrorLine text={error} />
      <div className={s.actions}>
        <button className="btn btn-ghost" type="button" onClick={onBack}>
          {t.planner.back}
        </button>
        <button className="btn btn-primary" type="submit" disabled={busy || !value.trim()}>
          {t.share.importSubmit}
        </button>
      </div>
    </form>
  );
}

// ---------- Mam kod ----------

export function JoinDialog({ onClose, onJoined }: { onClose: () => void; onJoined: () => void }) {
  const { t } = useI18n();
  const { addNotification } = useAppStore();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const join = async (e: FormEvent) => {
    e.preventDefault();
    const code = normalizeCode(value);
    if (!code) {
      setError(t.share.badCode);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await shareApi.listProjects(codeAccess(code));
      if (res.ws === ownerAccess()?.ws) {
        setError(t.share.ownCode);
        return;
      }
      addJoined({ code, ws: res.ws });
      addNotification(t.share.joined, 'success');
      onJoined();
      onClose();
    } catch (err) {
      setError(err instanceof ShareApiError && err.status === 401 ? t.share.wrongCode : errorText(err, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={t.share.joinTitle} onClose={onClose}>
      <p className={s.intro}>{t.share.joinText}</p>
      <form className={s.form} onSubmit={join}>
        <label className={s.label} htmlFor="join-code">
          {t.share.codeField}
        </label>
        <div className={s.row}>
          <input
            id="join-code"
            className={`input ${s.codeInput}`}
            value={value}
            placeholder="K7QM-2XPA-9RTD"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!!error}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
          />
          <button className="btn btn-primary" type="submit" disabled={busy || !value.trim()}>
            {t.share.joinSubmit}
          </button>
        </div>
        <ErrorLine text={error} />
      </form>
    </Dialog>
  );
}
