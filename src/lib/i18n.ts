/*
  Tłumaczenia PL / EN. Słownik EN ma typ słownika PL, więc brakujący klucz nie przejdzie kompilacji.
  Język: cookie "lang" (ustawia przełącznik), a bez niego język przeglądarki (Accept-Language).
*/
import type { BuildItem, PartId } from './builder';

export const LANGS = ['pl', 'en'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'pl';
export const LANG_COOKIE = 'lang';

export const isLang = (v: unknown): v is Lang => LANGS.includes(v as Lang);

/** "pl-PL,pl;q=0.9,en;q=0.8" -> pierwszy obsługiwany język, inaczej angielski. */
export function langFromAcceptLanguage(header: string | null): Lang {
  if (!header) return DEFAULT_LANG;
  for (const part of header.split(',')) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (isLang(code)) return code;
  }
  return 'en';
}

/** Krok samouczka; at = data-guide elementu do podświetlenia (bez: karta na środku). */
export type GuideStep = { at?: string; title: string; body: string };

const pl = {
  lang: 'pl' as Lang,
  meta: {
    title: 'Untmatica - planer baz do Unturned',
    description: 'Zaprojektuj bazę do Unturned na planie z góry: podłogi, ściany, dachy, claim łóżka i kolory. Działa w przeglądarce, bez konta.',
  },
  common: {
    newProject: 'Nowy projekt',
    myProjects: 'Moje projekty',
    home: 'Strona główna',
    language: 'Język',
    menu: 'Menu',
    projectName: (n: number) => `Baza ${n}`,
  },
  home: {
    title: 'Zaplanuj bazę, zanim ją postawisz.',
    sub: 'Planer baz do Unturned. Rysujesz bazę z góry, a potem stawiasz ją w grze.',
    tagline: 'Planer baz do Unturned. Darmowy, bez konta.',
    legal: 'Unturned to znak towarowy Smartly Dressed Games.',
    videoCredit: 'Film w tle na YouTube',
    how: {
      title: 'Od szkicu do bazy w grze',
      sub: 'Wszystko w przeglądarce, bez odpalania gry.',
      steps: [
        {
          title: 'Narysuj w 2D',
          text: 'Podłogi, ściany, filary i dachy same łapią krawędzie. Kształty z płyt, kopiowanie i malowanie na kolory.',
          alt: 'Planer 2D: biała baza z pomalowanymi ścianami na ciemnym planie, po lewej paleta klocków',
        },
        {
          title: 'Wyślij ekipie',
          text: 'Eksportujesz bazę do pliku .baseplan.json. Ekipa upuszcza go na listę projektów i ma ten sam plan.',
          alt: 'Menu planera z opcjami Eksportuj do pliku, Skróty klawiszowe i Wyczyść plan',
        },
      ],
    },
    tour: {
      label: 'Co potrafi Untmatica',
      prev: 'Poprzednia funkcja',
      next: 'Następna funkcja',
    },
    rules: {
      title: 'Wiesz, co przejdzie w grze, zanim postawisz pierwszą ścianę',
      bed: {
        title: 'Zasięg łóżka',
        text: 'Okrąg pokazuje, gdzie nikt spoza grupy nic nie postawi.',
        alt: 'Plan bazy z łóżkiem i przerywanym okręgiem zasięgu claimu',
      },
      controls: {
        title: 'Proste sterowanie',
        text: 'Klocki po lewej, R obraca, Ctrl + przeciągnij stawia wiele naraz. Narzędzia pod V, S, B i X.',
        tools: 'Narzędzia',
        rotate: 'Obrót',
        many: 'Wiele naraz',
      },
    },
    trust: {
      title: 'Bez konta',
      facts: ['Działa w przeglądarce', 'Bez konta i za darmo', 'Projekty zostają u ciebie', 'Polski i angielski'],
      latest: 'Ostatnia aktualizacja',
      changelog: 'Zobacz changelog',
    },
    cta: {
      title: 'Następna baza zaczyna się od planu',
    },
  },
  projects: {
    note: 'Zapisane w tej przeglądarce. Eksportuj plik, jeśli chcesz mieć kopię.',
    loadFile: 'Wczytaj plik',
    loaded: (name: string) => `Wczytano "${name}"`,
    badFile: 'Ten plik nie wygląda na projekt bazy',
    confirmDelete: (name: string) => `Usunąć "${name}"? Tego nie da się cofnąć.`,
    newText: 'Zacznij od pustego planu.',
    dropTitle: 'Wczytaj plik',
    dropText: 'Upuść tu plik .baseplan.json od ekipy albo kliknij, żeby go wybrać.',
    dropHere: 'Upuść plik, żeby go wczytać',
    emptyPlan: 'Pusty plan',
    exportTitle: 'Eksportuj do pliku',
    deleteTitle: 'Usuń projekt',
    elements: (n: number) => {
      if (n === 1) return '1 element';
      const d = n % 10, dd = n % 100;
      return d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? `${n} elementy` : `${n} elementów`;
    },
  },
  changelog: {
    nav: 'Changelog',
    title: 'Changelog',
    sub: 'Co nowego w Untmatica.',
    latest: 'Najnowsza',
    all: 'Wszystkie wersje',
    newer: 'Nowsza wersja',
    older: 'Starsza wersja',
  },
  planner: {
    loading: 'Wczytywanie',
    notFoundTitle: 'Nie ma takiego projektu',
    notFoundText: 'Projekty są zapisywane w przeglądarce, w której je utworzono. Ten link nie pasuje do żadnego z nich.',
    back: 'Moje projekty',
    name: 'Nazwa projektu',
    saved: 'Zapisano',
    saving: 'Zapisywanie',
    undo: 'Cofnij (Ctrl Z)',
    redo: 'Ponów (Ctrl Y)',
    help: 'Pomoc',
    more: 'Więcej',
    export: 'Eksportuj do pliku',
    clear: 'Wyczyść plan',
    confirmClear: 'Wyczyścić cały plan? Możesz to cofnąć przez Ctrl Z.',
    shortcuts: 'Skróty klawiszowe',
    guide: 'Samouczek krok po kroku',
    language: 'Język',
    home: 'Strona główna',
    close: 'Zamknij',
    pieces: 'Klocki',
    groups: { floors: 'Podłogi', walls: 'Ściany', pillars: 'Filary', roofs: 'Dachy', other: 'Inne' },
    bed: 'Łóżko (claim)',
    tools: { select: 'Zaznacz', shape: 'Kształt', paint: 'Maluj', demolish: 'Wyburz' },
    zoomIn: 'Przybliż',
    zoomOut: 'Oddal',
    fit: 'Pokaż całą bazę',
    white: 'Biały (bez koloru)',
    colorAria: (c: string) => `Kolor ${c}`,
    drop: 'Odłóż klocek (Esc)',
    selected: (n: number) => (n === 1 ? 'Zaznaczono 1' : `Zaznaczono ${n}`),
    copy: 'Kopiuj (Ctrl C)',
    duplicate: 'Duplikuj (Ctrl D)',
    remove: 'Usuń (Delete)',
    deselect: 'Odznacz (Esc)',
    copied: (n: number) => `Skopiowano: ${n}`,
    pasteSame: 'Te elementy już tu stoją',
    pasteOverlap: 'Kopia nachodzi na istniejące elementy',
    empty: 'Pusty plan. Wybierz klocek z lewej i kliknij tutaj.',
    hint: {
      idle: 'Wybierz klocek z lewej. Klik zaznacza, prawy przycisk przesuwa plan, kółko przybliża',
      placing: (name: string) => `${name}: klik stawia, R obraca, Esc odkłada`,
      placingFill: (name: string) => `${name}: klik stawia, R obraca, Ctrl + przeciągnij wypełnia obszar`,
      fill: (n: number) => (n ? `Wypełnianie: ${n} el. Puść, żeby postawić, Esc anuluje` : 'Tu nic się nie zmieści. Zacznij przy istniejącej konstrukcji'),
      paste: (n: number) => `Wklejanie ${n} el.: R obraca, klik wstawia (Shift: kolejna kopia), Esc anuluje`,
      select: 'Przeciągnij, żeby przesunąć. Ctrl + klik dokłada, ramka łapie kilka, dwuklik całą bazę',
      paint: 'Klik maluje klocek. Trzymaj Ctrl i lewy przycisk, żeby malować wszystko pod kursorem',
      painting: (n: number) => `Malowanie: ${n} el. Puść przycisk, żeby skończyć`,
      demolish: 'Klik usuwa klocek',
      hatch: 'Klapę stawia się w dachu z otworem',
      wall: 'Ściana potrzebuje filarów na obu końcach (murek: słupków)',
      roof: 'Dach przyczepia się do krawędzi podłogi, dachu albo ściany',
    },
    shape: {
      kinds: { ellipse: 'Elipsa', rect: 'Prostokąt', hex: 'Sześciokąt' } as Record<'ellipse' | 'rect' | 'hex', string>,
      full: 'Pełny',
      ring: (n: number) => `Obramowanie: ${n} ${n === 1 ? 'pas' : 'pasy'}`,
      layers: { floor: 'Z podłóg', roof: 'Z dachów' } as Record<'floor' | 'roof', string>,
      hint: 'Przeciągnij po planie, żeby narysować kształt. Shift: równe boki. Kształt łapie się istniejących płyt',
      editing: (n: number, total: number) =>
        `${n === total ? `${n} el.` : `${n} z ${total} el. (reszta zajęta)`}. Uchwyty rozciągają, R obraca, Enter stawia, Esc anuluje`,
      nothing: 'Tu nic się nie zmieści: całe miejsce jest zajęte',
    },
    keys: [
      [['V'], 'Zaznacz'],
      [['S'], 'Kształt'],
      [['B'], 'Maluj'],
      [['X'], 'Wyburz'],
      [['R'], 'Obróć klocek, kopię albo kształt'],
      [['Esc'], 'Odłóż klocek, odznacz'],
      [['Ctrl', 'Przeciągnij'], 'Z klockiem: wypełnij obszar'],
      [['Ctrl', 'Przytrzymaj LPM'], 'Przy malowaniu: maluj wszystko pod kursorem'],
      [['Ctrl', 'Klik'], 'Dodaj do zaznaczenia'],
      [['2x Klik'], 'Zaznacz całą bazę'],
      [['PPM'], 'Przesuń plan'],
      [['Kółko'], 'Przybliż'],
      [['Ctrl', 'C'], 'Kopiuj'],
      [['Ctrl', 'V'], 'Wklej'],
      [['Ctrl', 'D'], 'Duplikuj'],
      [['Ctrl', 'A'], 'Zaznacz wszystko'],
      [['Delete'], 'Usuń zaznaczone'],
      [['Ctrl', 'Z'], 'Cofnij'],
      [['Ctrl', 'Y'], 'Ponów'],
    ] as [string[], string][],
  },
  guide: {
    next: 'Dalej',
    back: 'Wstecz',
    done: 'Gotowe',
    skip: 'Pomiń',
    step: (i: number, n: number) => `${i} z ${n}`,
    planner: [
      { title: 'Plan bazy z góry', body: 'Kilka kroków: gdzie co jest i jak postawić pierwszą bazę. Ten samouczek otworzysz znowu przyciskiem Pomoc w prawym górnym rogu.' },
      { at: 'pieces', title: 'Weź klocek', body: 'Tu są wszystkie klocki: podłogi, ściany, filary, dachy, schody, klapa i łóżko. Kliknij jeden, żeby wziąć go do ręki.' },
      { at: 'canvas', title: 'Postaw go', body: 'Z klockiem w ręku kliknij na planie. R obraca. Zielony podgląd pasuje, czerwony nie (podpowiedź na dole mówi dlaczego). Esc odkłada klocek.' },
      { at: 'canvas', title: 'Więcej naraz', body: 'Trzymaj Ctrl i przeciągnij, żeby wypełnić obszar podłogami, filarami albo ścianami. Ściany potrzebują filarów na obu końcach.' },
      { at: 'tools', title: 'Narzędzia', body: 'Zaznacz (V), Kształt (S): koło, prostokąt albo sześciokąt z płyt, który łapie się bazy. Maluj (B) i Wyburz (X).' },
      { at: 'tools', title: 'Malowanie', body: 'Klocki są białe. Wybierz Maluj i kolor: klik maluje jeden klocek, a z Ctrl i wciśniętym lewym przyciskiem malujesz wszystko, nad czym przejedziesz.' },
      { at: 'canvas', title: 'Zaznacz i kopiuj', body: 'Klik bierze klocek, Ctrl + klik dokłada, ramka łapie kilka, dwuklik całą bazę. Przeciągnij, żeby przesunąć. Ctrl C i Ctrl V kopiują, Delete usuwa.' },
      { at: 'hint', title: 'Podpowiedź', body: 'Ten napis zawsze mówi, co teraz zrobi klik. Jak nie wiesz, co dalej, patrz tutaj.' },
      { at: 'menu', title: 'Gotowe', body: 'Zapis jest automatyczny. Pod trzema kropkami: eksport do pliku dla ekipy, skróty klawiszowe i język.' },
    ] as GuideStep[],
  },
  parts: {
    floor: 'Podłoga',
    wall: 'Ściana',
    pillar: 'Filar',
    roof: 'Dach',
    doorway: 'Ściana z drzwiami',
    window: 'Ściana z oknem',
    garage: 'Ściana garażowa',
    rampart: 'Murek',
    post: 'Słupek',
    tri_floor: 'Podłoga trójkątna',
    tri_roof: 'Dach trójkątny',
    hole: 'Dach z otworem',
    tri_hole: 'Dach trójkątny z otworem',
    hatch: 'Klapa',
    stairs: 'Schody',
    ramp: 'Rampa',
    ramp_wall: 'Ściana rampy',
  } satisfies Record<PartId, string>,
};

export type Dict = typeof pl;

const en: Dict = {
  lang: 'en',
  meta: {
    title: 'Untmatica - Unturned base planner',
    description: 'Design your Unturned base on a top-down plan: floors, walls, roofs, bed claim and colors. Runs in the browser, no account needed.',
  },
  common: {
    newProject: 'New project',
    myProjects: 'My projects',
    home: 'Home',
    language: 'Language',
    menu: 'Menu',
    projectName: (n: number) => `Base ${n}`,
  },
  home: {
    title: 'Plan your base before you build it.',
    sub: 'A base planner for Unturned. Draw your base from above, then build it in the game.',
    tagline: 'A base planner for Unturned. Free, no account.',
    legal: 'Unturned is a trademark of Smartly Dressed Games.',
    videoCredit: 'Background video on YouTube',
    how: {
      title: 'From sketch to a base in the game',
      sub: 'All in the browser, no need to launch the game.',
      steps: [
        {
          title: 'Draw it in 2D',
          text: 'Floors, walls, pillars and roofs snap to edges. Shapes made of slabs, copying and painting in colors.',
          alt: '2D planner: a white base with painted walls on a dark plan, the piece palette on the left',
        },
        {
          title: 'Send it to your crew',
          text: 'Export the base to a .baseplan.json file. Your crew drops it on the project list and gets the same plan.',
          alt: 'Planner menu with Export to file, Keyboard shortcuts and Clear plan',
        },
      ],
    },
    tour: {
      label: 'What Untmatica does',
      prev: 'Previous feature',
      next: 'Next feature',
    },
    rules: {
      title: "Know what works in the game before you place the first wall",
      bed: {
        title: 'Bed claim radius',
        text: 'A circle shows where nobody outside your group can build.',
        alt: 'Base plan with a bed and the dashed claim radius circle',
      },
      controls: {
        title: 'Simple controls',
        text: 'Pieces on the left, R rotates, Ctrl + drag places many at once. Tools on V, S, B and X.',
        tools: 'Tools',
        rotate: 'Rotate',
        many: 'Many at once',
      },
    },
    trust: {
      title: 'No account',
      facts: ['Runs in the browser', 'No account, free', 'Projects stay with you', 'Polish and English'],
      latest: 'Latest update',
      changelog: 'See the changelog',
    },
    cta: {
      title: 'Your next base starts with a plan',
    },
  },
  projects: {
    note: 'Saved in this browser. Export a file if you want a copy.',
    loadFile: 'Load file',
    loaded: (name: string) => `Loaded "${name}"`,
    badFile: "This file doesn't look like a base project",
    confirmDelete: (name: string) => `Delete "${name}"? This can't be undone.`,
    newText: 'Start from an empty plan.',
    dropTitle: 'Load a file',
    dropText: 'Drop a .baseplan.json file from your crew here, or click to pick one.',
    dropHere: 'Drop the file to load it',
    emptyPlan: 'Empty plan',
    exportTitle: 'Export to file',
    deleteTitle: 'Delete project',
    elements: (n: number) => (n === 1 ? '1 piece' : `${n} pieces`),
  },
  changelog: {
    nav: 'Changelog',
    title: 'Changelog',
    sub: "What's new in Untmatica.",
    latest: 'Latest',
    all: 'All versions',
    newer: 'Newer version',
    older: 'Older version',
  },
  planner: {
    loading: 'Loading',
    notFoundTitle: 'Project not found',
    notFoundText: "Projects are saved in the browser where they were created. This link doesn't match any of them.",
    back: 'My projects',
    name: 'Project name',
    saved: 'Saved',
    saving: 'Saving',
    undo: 'Undo (Ctrl Z)',
    redo: 'Redo (Ctrl Y)',
    help: 'Help',
    more: 'More',
    export: 'Export to file',
    clear: 'Clear plan',
    confirmClear: 'Clear the whole plan? You can undo it with Ctrl Z.',
    shortcuts: 'Keyboard shortcuts',
    guide: 'Step-by-step guide',
    language: 'Language',
    home: 'Home',
    close: 'Close',
    pieces: 'Pieces',
    groups: { floors: 'Floors', walls: 'Walls', pillars: 'Pillars', roofs: 'Roofs', other: 'Other' },
    bed: 'Bed (claim)',
    tools: { select: 'Select', shape: 'Shape', paint: 'Paint', demolish: 'Demolish' },
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    fit: 'Show the whole base',
    white: 'White (no color)',
    colorAria: (c: string) => `Color ${c}`,
    drop: 'Put the piece away (Esc)',
    selected: (n: number) => `Selected ${n}`,
    copy: 'Copy (Ctrl C)',
    duplicate: 'Duplicate (Ctrl D)',
    remove: 'Delete (Delete)',
    deselect: 'Deselect (Esc)',
    copied: (n: number) => `Copied: ${n}`,
    pasteSame: 'These pieces are already here',
    pasteOverlap: 'The copy overlaps existing pieces',
    empty: 'Empty plan. Pick a piece on the left and click here.',
    hint: {
      idle: 'Pick a piece on the left. Click selects, right drag pans, wheel zooms',
      placing: (name: string) => `${name}: click places, R rotates, Esc puts it away`,
      placingFill: (name: string) => `${name}: click places, R rotates, Ctrl + drag fills an area`,
      fill: (n: number) => (n ? `Filling: ${n} pcs. Release to place, Esc cancels` : 'Nothing fits here. Start next to an existing structure'),
      paste: (n: number) => `Pasting ${n} pcs: R rotates, click places (Shift: another copy), Esc cancels`,
      select: 'Drag to move. Ctrl + click adds, a box grabs several, double click takes the whole base',
      paint: 'Click paints a piece. Hold Ctrl and the left button to paint everything under the cursor',
      painting: (n: number) => `Painting: ${n} pcs. Release the button to finish`,
      demolish: 'Click removes a piece',
      hatch: 'Hatches go into a roof with a hole',
      wall: 'A wall needs pillars at both ends (rampart: posts)',
      roof: 'A roof attaches to the edge of a floor, a roof or a wall',
    },
    shape: {
      kinds: { ellipse: 'Ellipse', rect: 'Rectangle', hex: 'Hexagon' },
      full: 'Solid',
      ring: (n: number) => `Outline: ${n} ${n === 1 ? 'row' : 'rows'}`,
      layers: { floor: 'Floors', roof: 'Roofs' },
      hint: 'Drag on the plan to draw a shape. Shift: equal sides. The shape snaps to existing slabs',
      editing: (n: number, total: number) =>
        `${n === total ? `${n} pcs` : `${n} of ${total} pcs (rest is taken)`}. Handles stretch, R rotates, Enter places, Esc cancels`,
      nothing: 'Nothing fits here: the whole area is taken',
    },
    keys: [
      [['V'], 'Select'],
      [['S'], 'Shape'],
      [['B'], 'Paint'],
      [['X'], 'Demolish'],
      [['R'], 'Rotate the piece, copy or shape'],
      [['Esc'], 'Put the piece away, deselect'],
      [['Ctrl', 'Drag'], 'Holding a piece: fill an area'],
      [['Ctrl', 'Hold LMB'], 'Painting: paint everything under the cursor'],
      [['Ctrl', 'Click'], 'Add to selection'],
      [['Double click'], 'Select the whole base'],
      [['RMB'], 'Pan the plan'],
      [['Wheel'], 'Zoom'],
      [['Ctrl', 'C'], 'Copy'],
      [['Ctrl', 'V'], 'Paste'],
      [['Ctrl', 'D'], 'Duplicate'],
      [['Ctrl', 'A'], 'Select all'],
      [['Delete'], 'Delete selected'],
      [['Ctrl', 'Z'], 'Undo'],
      [['Ctrl', 'Y'], 'Redo'],
    ],
  },
  guide: {
    next: 'Next',
    back: 'Back',
    done: 'Done',
    skip: 'Skip',
    step: (i: number, n: number) => `${i} of ${n}`,
    planner: [
      { title: 'Your base from above', body: 'A few steps: where everything is and how to build your first base. Reopen this guide with the Help button in the top right corner.' },
      { at: 'pieces', title: 'Grab a piece', body: 'All pieces are here: floors, walls, pillars, roofs, stairs, the hatch and the bed. Click one to hold it.' },
      { at: 'canvas', title: 'Place it', body: 'Holding a piece, click on the plan. R rotates. A green preview fits, a red one does not (the hint at the bottom says why). Esc puts the piece away.' },
      { at: 'canvas', title: 'Many at once', body: 'Hold Ctrl and drag to fill an area with floors, pillars or walls. Walls need pillars on both ends.' },
      { at: 'tools', title: 'Tools', body: 'Select (V), Shape (S): a circle, rectangle or hexagon of slabs that snaps to your base. Paint (B) and Demolish (X).' },
      { at: 'tools', title: 'Painting', body: 'Pieces are white. Pick Paint and a color: a click paints one piece, and with Ctrl and the left button held you paint everything you move over.' },
      { at: 'canvas', title: 'Select and copy', body: 'Click picks a piece, Ctrl + click adds, a box grabs several, double click takes the whole base. Drag to move. Ctrl C and Ctrl V copy, Delete removes.' },
      { at: 'hint', title: 'Hint', body: 'This line always tells you what a click will do now. When you are not sure what to do next, look here.' },
      { at: 'menu', title: 'Done', body: 'Saving is automatic. Under the three dots: export a file for your crew, keyboard shortcuts and language.' },
    ],
  },
  parts: {
    floor: 'Floor',
    wall: 'Wall',
    pillar: 'Pillar',
    roof: 'Roof',
    doorway: 'Doorway',
    window: 'Window wall',
    garage: 'Garage wall',
    rampart: 'Rampart',
    post: 'Post',
    tri_floor: 'Triangle floor',
    tri_roof: 'Triangle roof',
    hole: 'Roof with hole',
    tri_hole: 'Triangle roof with hole',
    hatch: 'Hatch',
    stairs: 'Stairs',
    ramp: 'Ramp',
    ramp_wall: 'Ramp wall',
  },
};

export const DICTS: Record<Lang, Dict> = { pl, en };

/** Nazwa klocka w danym języku (bez materiału: na planie wszystkie wyglądają tak samo). */
export function itemLabel(def: BuildItem, t: Dict): string {
  if (def.shape === 'remover') return t.planner.tools.demolish;
  if (def.shape === 'bed') return t.planner.bed;
  if (def.part) return t.parts[def.part];
  return (t.lang === 'pl' && def.namePl) || def.name;
}
