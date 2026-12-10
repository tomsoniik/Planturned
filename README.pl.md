<p align="center">
  <img src="public/art/logo-mark.png" width="72" alt="">
</p>

<h1 align="center">Untmatica</h1>

<p align="center">
  Planer baz do <b>Unturned</b>. Rysujesz bazę z góry, piętro po piętrze, a potem stawiasz ją w grze.
  <br>
  <a href="https://base-planner-unturned.vercel.app"><b>Otwórz w przeglądarce</b></a>
</p>

<p align="center"><a href="README.md">English</a> · <b>Polski</b> · <a href="https://base-planner-unturned.vercel.app/changelog">Changelog</a></p>

## Co potrafi

- **Plan z góry, który działa jak gra.** Podłogi, ściany, filary, dachy, schody i rampy z pięciu materiałów (klon, brzoza, sosna, metal, cegła). Ściany i filary same przyklejają się do krawędzi i narożników, a czerwony podgląd mówi, czemu klocek nie pasuje (ściana potrzebuje filarów na obu końcach, dach krawędzi, do której się przyczepi).
- **Klocki pod ręką.** Na dole pasek 9 slotów, obok przycisk **Wszystkie klocki** (`E`) ze wszystkim, także z drzwiami, bramami, okiennicami, szybami, drabinami, schowkami, łóżkami i wieżyczkami.
- **Dużo naraz.** `Ctrl` + przeciągnięcie wypełnia obszar podłogami, filarami albo ścianami. Narzędzie Kształt rysuje koło, prostokąt albo sześciokąt z płyt.
- **Zaznaczanie i kopiowanie.** Klik, `Ctrl` + klik albo ramka zaznacza, dwuklik bierze całą bazę. Przeciągnięcie przesuwa, `Ctrl C` / `Ctrl V` / `Ctrl D` kopiuje.
- **Piętra.** Lista po prawej, `+` dodaje kolejne; niższe piętro widać pod spodem jako cień.
- **Zawsze podpowiedź.** Pasek u dołu planu mówi, co teraz zrobi klik. **Pomoc** w prawym górnym rogu prowadzi przez edytor krok po kroku.
- **Raid i materiały.** HP i ładunki potrzebne na zaznaczony element oraz lista surowców do zebrania na cały projekt.
- **Zasięg łóżka.** Okrąg pokazuje, gdzie nikt spoza grupy nic nie postawi.
- **Bez konta.** Projekty zostają w przeglądarce. Bazę eksportujesz do pliku `.baseplan.json` i wysyłasz ekipie.
- **Polski i angielski.** Przełącznik PL / EN w menu; bez wyboru język idzie za przeglądarką.

## Sterowanie

Klawisze zmienisz w **Pomoc > Skróty klawiszowe** (zapis w przeglądarce). Domyślne:

| Klawisz | Działanie |
| --- | --- |
| `1`-`9` | klocek z paska |
| `E` | wszystkie klocki |
| `R` | obrót |
| `X` / `B` | wyburzanie / łóżko |
| `LPM` | postaw, zaznacz, przeciągnij |
| `Ctrl` + przeciągnięcie | wypełnij obszar trzymanym klockiem |
| `Ctrl` + klik, dwuklik | dodaj do zaznaczenia, zaznacz całą bazę |
| `PPM`, kółko | przesuń plan, przybliż |
| `PgUp` / `PgDn` | piętro wyżej / niżej |
| `Ctrl C` / `Ctrl V` / `Ctrl D` | kopiuj / wklej / duplikuj |
| `Ctrl Z` / `Ctrl Y` | cofnij / ponów |
| `Delete` | usuń zaznaczenie |
| `Esc` | odłóż klocek, odznacz |

## Technologie

[Next.js 16](https://nextjs.org) (App Router), React 19, TypeScript, Canvas 2D, Zustand, Phosphor Icons. Hosting: [Vercel](https://vercel.com).

## Uruchomienie lokalnie

```bash
npm install
npm run export:game   # opcjonalnie: dane z lokalnej instalacji gry
npm run dev           # http://localhost:3000
```

Bez eksportu aplikacja też działa: raid korzysta z wartości wpisanych w `src/lib/raid.ts`, a rekwizytów nie ma, dopóki ich lista nie zostanie wyeksportowana.

## Dane z gry

`npm run export:game` uruchamia `scripts/export_game_data.py`. Skrypt sam znajduje Unturned w bibliotekach Steam.
Ścieżkę można też podać: `python scripts/export_game_data.py "D:\Steam\steamapps\common\Unturned"`.

Wymagania: Python 3.10+ i `pip install UnityPy numpy pillow`.

Co zapisuje (pliki z gry, tylko do użytku lokalnego, są w `.gitignore`):

| Ścieżka | Źródło w grze |
| --- | --- |
| `public/game/props.json` | rekwizyty z listy w `src/lib/propCatalog.ts`: kategoria, wytrzymałość, przepis, wymiary, pivot drzwi i kolor (`Bundles/Items/Barricades/*.dat`, `Bundles/core.masterbundle`). Tylko to: `--props` |
| `public/game/resources.json`, `public/game/explosives.json` | nazwy surowców z przepisów i obrażenia ładunków do kalkulatora raidu. Tylko to: `--recipes` |
| `public/unturned/items/<id>.png` | ikony z [SilKsPlugins/UnturnedImages](https://github.com/SilksPlugins/UnturnedImages) (folder vanilla) albo wyeksportowane z gry ([docs/icons.md](docs/icons.md)). Samo sprawdzenie: `--icons` |

Wymiary jak w grze: podłoga 6 × 6 m, poziom 4,5 m, ściana 5,6 × 4,25 m. Na planie 1 m = 10 jednostek.

## Struktura

```
src/app/              strony: główna, lista projektów, edytor /builder/[id]
src/components/       płótno planu, okno klocków, panele
src/components/editor/  shell edytora: górny pasek, narzędzia, inspektor, pasek klocków, samouczek
src/lib/              logika budowania, projekty, raid, tłumaczenia (i18n.ts)
src/store/            stan aplikacji (Zustand)
scripts/              eksport danych z gry
docs/                 notatki (ikony)
```

## Autor

**tomson** ([@tomsoniik](https://github.com/tomsoniik), [debskitomal@gmail.com](mailto:debskitomal@gmail.com))

Unturned to znak towarowy Smartly Dressed Games. Projekt fanowski, niezwiązany z twórcami gry. Dane z gry nie są częścią repozytorium.
