"use client";

/*
  Dolny panel edytora: pasek slotów 1-9 (klik wybiera, x albo PPM czyści) i obok przycisk Wszystkie klocki (E),
  żeby katalog był tam, gdzie się go szuka. Piętra są przy planie (FloorStack), reszta w menu i inspektorze.
*/
import { SquaresFour, X } from '@phosphor-icons/react';
import { findDef, type Hotbar } from '@/lib/builder';
import { itemFullLabel, itemLabel } from '@/lib/i18n';
import { SLOT_ACTIONS, keyLabel, useKeybinds } from '@/lib/keybinds';
import ItemIcon from '../ItemIcon';
import { useT } from '../I18nProvider';
import s from './EditorShell.module.css';

export default function Dock({
  hotbar,
  selected,
  onSlot,
  onClearSlot,
  onOpenAll,
}: {
  hotbar: Hotbar;
  selected: number | null;
  onSlot: (i: number) => void;
  onClearSlot: (i: number) => void;
  onOpenAll: () => void;
}) {
  const t = useT();
  const binds = useKeybinds((st) => st.binds);
  const key = (code: string) => keyLabel(code, { space: t.keys.space, shift: t.keys.shift });
  return (
    <section className={s.dock} aria-label={t.shell.bar} data-guide="hotbar">
      <div className={s.trackBody}>
        <div className={s.slots}>
          {hotbar.map((id, i) => {
            const def = id ? findDef(id) : undefined;
            const name = def ? itemFullLabel(def, t) : null;
            return (
              // x obok przycisku slotu, nie w nim (przycisk w przycisku to niepoprawny HTML)
              <div key={i} className={s.slotCell}>
                <button
                  className={s.slot}
                  data-on={selected === i || undefined}
                  data-empty={!def || undefined}
                  aria-label={t.shell.slotAria(i + 1, name)}
                  title={name ? `${name}${def?.health ? `, ${def.health} HP` : ''}` : undefined}
                  onClick={() => onSlot(i)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    if (def) onClearSlot(i);
                  }}
                >
                  <span className={s.slotKey}>{key(binds[SLOT_ACTIONS[i]])}</span>
                  {def && <ItemIcon src={def.icon} name={name ?? ''} size={36} eager />}
                  {def && <span className={s.slotName}>{def.part ? t.parts[def.part] : itemLabel(def, t)}</span>}
                </button>
                {def && (
                  <button className={s.slotClear} onClick={() => onClearSlot(i)} title={t.shell.clearSlot} aria-label={`${t.shell.clearSlot} ${i + 1}`}>
                    <X size={10} weight="bold" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <button className={s.allBtn} onClick={onOpenAll} data-guide="allBlocks">
          <SquaresFour size={20} weight="duotone" />
          <span>{t.shell.allBlocks}</span>
          <kbd>{key(binds.inventory)}</kbd>
        </button>
      </div>
    </section>
  );
}
