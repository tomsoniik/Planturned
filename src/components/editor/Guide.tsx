"use client";

/*
  Samouczek krok po kroku: podświetla element edytora (data-guide="...") i obok niego pokazuje kartę z opisem.
  Krok bez elementu (albo z elementem schowanym, np. zamknięty inspektor) ma kartę na środku.
  Strzałki i Enter przełączają kroki, Esc zamyka. Pierwsze wejście do edytora uruchamia go samo.
*/
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from '@phosphor-icons/react';
import type { GuideStep } from '@/lib/i18n';
import { useT } from '../I18nProvider';
import s from './EditorShell.module.css';

const SEEN_KEY = (mode: string) => `untmatica:guide:${mode}`;

/** Czy samouczek tego trybu był już pokazany (localStorage bywa niedostępny: wtedy nie pokazujemy sam z siebie). */
export function guideSeen(mode: string) {
  try {
    return localStorage.getItem(SEEN_KEY(mode)) === '1';
  } catch {
    return true;
  }
}

function markSeen(mode: string) {
  try {
    localStorage.setItem(SEEN_KEY(mode), '1');
  } catch {
    // tryb prywatny: samouczek pokaże się przy następnym wejściu, nic złego
  }
}

type Rect = { top: number; left: number; width: number; height: number };

const CARD_W = 320;
const GAP = 14;
const PAD = 6;

/** Miejsce karty: obok podświetlenia tam, gdzie jest miejsce (prawo, lewo, dół, góra), przycięte do ekranu. */
function cardPosition(r: Rect | null, cardH: number) {
  const vw = window.innerWidth, vh = window.innerHeight;
  const w = Math.min(CARD_W, vw - 32);
  if (!r) return { left: (vw - w) / 2, top: Math.max(16, (vh - cardH) / 2), width: w };
  const clampTop = (t: number) => Math.min(Math.max(16, t), vh - cardH - 16);
  const clampLeft = (l: number) => Math.min(Math.max(16, l), vw - w - 16);
  if (r.left + r.width + GAP + w <= vw - 16) return { left: r.left + r.width + GAP, top: clampTop(r.top), width: w };
  if (r.left - GAP - w >= 16) return { left: r.left - GAP - w, top: clampTop(r.top), width: w };
  if (r.top + r.height + GAP + cardH <= vh - 16) return { left: clampLeft(r.left), top: r.top + r.height + GAP, width: w };
  if (r.top - GAP - cardH >= 16) return { left: clampLeft(r.left), top: r.top - GAP - cardH, width: w };
  // element na cały ekran (np. plan): karta w jego środku
  return { left: clampLeft(r.left + (r.width - w) / 2), top: clampTop(r.top + (r.height - cardH) / 2), width: w };
}

export default function Guide({ mode, steps, onClose }: { mode: string; steps: GuideStep[]; onClose: () => void }) {
  const t = useT();
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardH, setCardH] = useState(180);
  const cardRef = useRef<HTMLElement>(null);
  const step = steps[Math.min(i, steps.length - 1)];
  const last = i >= steps.length - 1;

  const close = useCallback(() => {
    markSeen(mode);
    onClose();
  }, [mode, onClose]);

  // Położenie podświetlanego elementu: przy zmianie kroku i rozmiaru okna
  useLayoutEffect(() => {
    const measure = () => {
      const el = step.at ? document.querySelector<HTMLElement>(`[data-guide="${step.at}"]`) : null;
      const b = el?.getBoundingClientRect();
      setRect(b && b.width > 0 && b.height > 0 ? { top: b.top - PAD, left: b.left - PAD, width: b.width + PAD * 2, height: b.height + PAD * 2 } : null);
      if (cardRef.current) setCardH(cardRef.current.offsetHeight);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [step]);

  // Klawisze samouczka w fazie capture: skróty edytora (strzałki, Esc, Enter) w tym czasie śpią
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (k !== 'Escape' && k !== 'ArrowRight' && k !== 'ArrowLeft' && k !== 'Enter') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (k === 'Escape') close();
      else if (k === 'ArrowLeft') setI((v) => Math.max(0, v - 1));
      else if (last) close();
      else setI((v) => v + 1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [close, last]);

  const pos = typeof window === 'undefined' ? { left: 0, top: 0, width: CARD_W } : cardPosition(rect, cardH);

  return (
    <div className={s.guide} role="dialog" aria-modal="true" aria-label={step.title}>
      {/* przyciemnienie z wycięciem: cień ramki podświetlenia przykrywa resztę ekranu */}
      {rect ? (
        <div className={s.guideSpot} style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }} />
      ) : (
        <div className={s.guideDim} />
      )}
      <section ref={cardRef} className={s.guideCard} style={{ left: pos.left, top: pos.top, width: pos.width }} key={i}>
        <header className={s.guideHead}>
          <span className={s.guideCount}>{t.guide.step(i + 1, steps.length)}</span>
          <button className={s.iconBtn} onClick={close} aria-label={t.guide.skip} title={t.guide.skip}>
            <X size={15} weight="bold" />
          </button>
        </header>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
        <div className={s.guideProgress} aria-hidden>
          <span style={{ width: `${((i + 1) / steps.length) * 100}%` }} />
        </div>
        <footer className={s.guideFoot}>
          {i > 0 ? (
            <button className={s.guideBack} onClick={() => setI(i - 1)}>
              <ArrowLeft size={14} weight="bold" />
              {t.guide.back}
            </button>
          ) : (
            <button className={s.guideBack} onClick={close}>
              {t.guide.skip}
            </button>
          )}
          <button className={s.guideNext} onClick={() => (last ? close() : setI(i + 1))} autoFocus>
            {last ? t.guide.done : t.guide.next}
            {!last && <ArrowRight size={14} weight="bold" />}
          </button>
        </footer>
      </section>
    </div>
  );
}
