<p align="center">
  <img src="public/art/logo-mark.png" width="72" alt="">
</p>

<h1 align="center">Untmatica</h1>

<p align="center">
  Planer baz do <b>Unturned</b>. Rysujesz bazę z góry, a potem stawiasz ją w grze.
  <br>
  <a href="https://base-planner-unturned.vercel.app"><b>Otwórz w przeglądarce</b></a>
</p>

<p align="center"><a href="README.md">English</a> · <b>Polski</b> · <a href="https://base-planner-unturned.vercel.app/changelog">Changelog</a></p>

## Co potrafi

- **Plan z góry, który działa jak gra.** Tylko to, co widać z góry: podłogi, dachy z otworami i klapami oraz łóżka. Płyty same przyklejają się do krawędzi, a czerwony podgląd mówi, czemu klocek nie pasuje (dach potrzebuje podłogi pod spodem albo płyty obok).
- **Białe klocki, twoje kolory.** Każdy klocek jest biały, a kształt mówi, czym jest. Narzędzie **Maluj** (`B`) koloruje klocek; trzymaj `Ctrl` i lewy przycisk, żeby malować wszystko, nad czym przejedziesz.
- **Dużo naraz.** `Ctrl` + przeciągnięcie wypełnia obszar trzymanym klockiem. Narzędzie **Kształt** (`S`) rysuje koło, prostokąt albo sześciokąt z płyt, pełny albo jako pierścień.
- **Zaznaczanie i kopiowanie.** Klik, `Ctrl` + klik albo ramka zaznacza, dwuklik bierze całą bazę. Przeciągnięcie przesuwa, `Ctrl C` / `Ctrl V` / `Ctrl D` kopiuje.
- **Zawsze podpowiedź.** Linijka nad narzędziami mówi, co teraz zrobi klik. **Pomoc** w prawym górnym rogu prowadzi przez edytor krok po kroku.
- **Zasięg łóżka.** Okrąg wokół każdego łóżka pokazuje, gdzie nikt spoza grupy nic nie postawi.
- **Bez konta.** Projekty zostają w przeglądarce. Bazę eksportujesz do pliku `.baseplan.json` i wysyłasz ekipie.
- **Kody dostępu.** **Udostępnij** generuje kod do wszystkich Twoich baz, z edycją albo tylko do podglądu. Kto go wpisze (**Mam kod**), pracuje razem z Tobą, na żywo. Kody cofasz pojedynczo albo wszystkie naraz; serwer trzyma historię wersji do przywrócenia i dziennik bezpieczeństwa, a klucz właściciela pobierzesz, wczytasz na innym komputerze albo zmienisz.

  Wymaga Upstash Redis: najlepiej osobnej bazy w `SHARE_REDIS_REST_URL` / `SHARE_REDIS_REST_TOKEN`; bez nich używana jest baza CMS. `SHARE_SECRET` (opcjonalnie, inaczej `AUTH_SECRET`) soli skróty IP w dzienniku.
- **Polski i angielski.** Przełącznik PL / EN w menu; bez wyboru język idzie za przeglądarką.

## Sterowanie

| Klawisz | Działanie |
| --- | --- |
| `V` / `S` / `B` / `X` | zaznacz / kształt / maluj / wyburz |
| `R` | obrót |
| `LPM` | postaw, zaznacz, przeciągnij |
| `Ctrl` + przeciągnięcie | wypełnij obszar trzymanym klockiem |
| `Ctrl` + trzymany `LPM` | maluj albo wyburzaj wszystko pod kursorem |
| `Ctrl` + klik, dwuklik | dodaj do zaznaczenia, zaznacz całą bazę |
| `PPM`, kółko | przesuń plan, przybliż |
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

Bez eksportu aplikacja też działa: rekwizyty (drzwi, drabiny, schowki) pojawiają się tylko w starszych projektach, po wyeksportowaniu ich listy.

## Dane z gry

`npm run export:game` uruchamia `scripts/export_game_data.py`. Skrypt sam znajduje Unturned w bibliotekach Steam.
Ścieżkę można też podać: `python scripts/export_game_data.py "D:\Steam\steamapps\common\Unturned"`.

Wymagania: Python 3.10+ i `pip install UnityPy numpy pillow`.

Co zapisuje (pliki z gry, tylko do użytku lokalnego, są w `.gitignore`):

| Ścieżka | Źródło w grze |
| --- | --- |
| `public/game/props.json` | rekwizyty z listy w `src/lib/propCatalog.ts`: kategoria, wytrzymałość, przepis, wymiary, pivot drzwi i kolor (`Bundles/Items/Barricades/*.dat`, `Bundles/core.masterbundle`). Tylko to: `--props` |
| `public/game/resources.json`, `public/game/explosives.json` | nazwy surowców i obrażenia ładunków. Planer już ich nie używa. Tylko to: `--recipes` |
| `public/unturned/items/<id>.png` | ikony przedmiotów. Planer już ich nie używa. Samo sprawdzenie: `--icons` |

Wymiary jak w grze: podłoga 6 × 6 m, poziom 4,5 m, ściana 5,6 × 4,25 m. Na planie 1 m = 10 jednostek.

## Struktura

```
src/app/              strony: główna, lista projektów, edytor /builder/[id]
src/components/       płótno planu, strona główna
src/components/planner/  edytor: paleta klocków, menu, samouczek, style
src/lib/              logika budowania, projekty, kolory (look.ts), tłumaczenia (i18n.ts)
src/store/            stan aplikacji (Zustand)
scripts/              eksport danych z gry
docs/                 notatki (ikony)
```

## Autor

**tomson** ([@tomsoniik](https://github.com/tomsoniik), [debskitomal@gmail.com](mailto:debskitomal@gmail.com))

Unturned to znak towarowy Smartly Dressed Games. Projekt fanowski, niezwiązany z twórcami gry. Dane z gry nie są częścią repozytorium.
