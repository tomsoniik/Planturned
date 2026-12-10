"use client";

/* Menu pod trzema kropkami i okno ze skrótami. Oba zamykają się klikiem obok i klawiszem Esc. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DotsThree, X } from '@phosphor-icons/react';
import { useT } from '../I18nProvider';
import s from './Planner.module.css';

/** Esc i klik poza elementem zamykają go (w fazie capture, żeby Esc nie trafił do skrótów planu). */
function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      close();
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, close, ref]);
}

/** Przycisk z trzema kropkami i rozwijane menu; children dostaje funkcję zamykającą. */
export function MoreMenu({ children }: { children: (close: () => void) => ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useDismiss(open, close, ref);
  return (
    <div ref={ref} className={s.menuWrap}>
      <button
        className={s.iconBtn}
        data-on={open || undefined}
        aria-label={t.planner.more}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        <DotsThree size={20} weight="bold" />
      </button>
      {open && (
        <div className={s.menu} role="menu">
          {children(close)}
        </div>
      )}
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLElement>(null);
  useDismiss(true, onClose, ref);
  return (
    <div className={s.backdrop}>
      <section ref={ref} className={s.modal} role="dialog" aria-modal="true" aria-label={title}>
        <header className={s.modalHead}>
          <h2>{title}</h2>
          <button className={s.iconBtn} onClick={onClose} aria-label={t.planner.close} autoFocus>
            <X size={16} weight="bold" />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
