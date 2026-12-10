# Ikony przedmiotów

Każdy przedmiot w Untmatice (klocki, rekwizyty, surowce w oknie Materiały, ładunki w kalkulatorze raidu) ma mieć ikonę z gry, zapisaną w `public/unturned/items/<id>.png`. Nie używamy ikon robionych przez nas: żadnych przefarbowanych ikon innych przedmiotów, renderów z three.js ani ikon zastępczych. Szary kwadrat z nazwą w aplikacji to tylko zabezpieczenie na wypadek zerwanego połączenia.

## Skąd gra bierze ikony

Gra nie ma gotowych plików ikon. Tworzy je sama w `ItemTool.getIcon` / `captureIcon` (U3-SDK, `Assets/Runtime/Assembly-CSharp/Unturned/Tools/ItemTool.cs`):

- kamera ortograficzna ustawiona w miejscu obiektu `Icon` z prefabu przedmiotu,
- render na przezroczystym tle, rozmiar `size_x * 50` na `size_y * 50` pikseli,
- bez mgły, z białym światłem otoczenia.

## Źródło 1: zbiór UnturnedImages

[SilKsPlugins/UnturnedImages](https://github.com/SilKsPlugins/UnturnedImages), gałąź `images`, plik `vanilla/items/<id>.png`. Te ikony zostały wyrenderowane przez grę, a przez CDN są dostępne pod adresem `https://cdn.jsdelivr.net/gh/SilKsPlugins/UnturnedImages@images/vanilla/items/<id>.png`.

Skrypt eksportu pobiera je sam: najpierw z CDN, a gdy ten zwróci błąd, prosto z GitHuba.

## Źródło 2: ikony wygenerowane we własnej grze

Najnowszych przedmiotów (z nowszych aktualizacji rzemiosła: stosy materiałów, warsztaty, nowe uprawy, ceglane podłogi, dachy i schody, trójkątne otwory) nie ma w UnturnedImages (zbiór nie był aktualizowany od lipca 2024) ani na wiki. Trzeba je wyrenderować w grze.

Gra ma do tego własne narzędzie, bez modów. Etykiety są wpisane w kod gry po angielsku, więc wyglądają tak samo w każdym języku:

1. Uruchom Unturned i w menu głównym wejdź w **Workshop**.
2. Panel ikon ma pola **Item ID**, **Vehicle ID**, **Skin ID** i przyciski **Item Icon** oraz **All Item Icons**.
3. Jedna ikona: wpisz ID w **Item ID** i kliknij **Item Icon**. Wszystkie naraz: **All Item Icons** (trwa dłużej, ale łata od razu całą listę braków poniżej).
4. Gra zapisuje pliki PNG w `<folder Unturned>/Extras/Icons/`.

Moduł z repozytorium UnturnedImages (`tools/UnturnedImages.Module`) dokłada do tego samego panelu swoje przyciski, ale nie jest potrzebny: jego eksport nazywa pliki po GUID, a nie po ID.

Zapasowo: [sarshane/UnturnedImagesGenerator](https://github.com/sarshane/UnturnedImagesGenerator) (fork UnturnedImages, gotowy `UnturnedImages.zip` w wydaniach). Rozpakuj do `Unturned/Modules/UnturnedImages/`, uruchom grę bez BattlEye, F10, ustaw **Item: icon** (dokładna ikona z gry, nie własny render 3D) i **Name: ID**, potem **Export: Items** z samym **Official**. Pliki trafiają do `Extras/UnturnedImagesGenerator/Items/Official/<id>.png`, skąd import bierze je sam. To cudzy plik DLL w grze, więc tylko gdy narzędzie z Workshop zawiedzie.

## Dołączanie ikon do projektu

```powershell
python scripts/export_game_data.py --icons
```

Krok ikon:

1. bierze pliki z `<folder Unturned>/Extras/Icons/` (albo z folderu z opcji `--icons-dir=<folder>` lub zmiennej `UNTURNED_ICONS`); przyjmuje nazwy z gry (`<nazwa>_<id>.png`) i same `<id>.png`,
2. kopiuje je do `public/unturned/items/<id>.png`,
3. dociąga brakujące z UnturnedImages,
4. sprawdza wszystkie ID: struktury, rekwizyty, surowce z przepisów, ładunki, łóżko i wyburzanie.

Jeśli któryś przedmiot nie ma ikony, wypisuje listę i kończy się błędem. Dzięki temu nowy rekwizyt nie przejdzie bez ikony. Ten sam krok sprawdzania odpala się na końcu pełnego `npm run export:game`.

## Brakujące ikony (stan na 2026-10-23)

52 ID, wszystkie spoza zbioru UnturnedImages:

| Grupa | ID |
| --- | --- |
| Hanuberry (owoc, nasiona) | 571, 574 |
| Stosy materiałów | 1900–1915 |
| Warsztat i rzemiosło | 1916–1924, 1927, 1928 |
| Surowce rzemiosła | 1926 (glina), 1932, 1934 (grzyby), 1940, 1944, 1948 (taro, ryż, trzcina) |
| Nasiona | 1933, 1935, 1941, 1945, 1949 |
| Ceglane struktury | 1979–1986 |
| Trójkątne otwory | 1987–1990 |
