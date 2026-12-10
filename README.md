<p align="center">
  <img src="public/art/logo-mark.png" width="72" alt="">
</p>

<h1 align="center">Untmatica</h1>

<p align="center">
  A base planner for <b>Unturned</b>. Draw your base from above, floor by floor, then build it in the game.
  <br>
  <a href="https://base-planner-unturned.vercel.app"><b>Open in the browser</b></a>
</p>

<p align="center"><b>English</b> · <a href="README.pl.md">Polski</a> · <a href="https://base-planner-unturned.vercel.app/changelog">Changelog</a></p>

## Features

- **A top-down plan that works like the game.** Floors, walls, pillars, roofs, stairs and ramps in five materials (maple, birch, pine, metal, brick). Walls and pillars snap to edges and corners, and a red preview tells you why a piece does not fit (a wall needs pillars on both ends, a roof needs an edge to hang on).
- **Pieces at hand.** A 9-slot bar at the bottom, the **All pieces** button (`E`) next to it opens every piece, including doors, gates, shutters, glass, ladders, storage, beds and sentries.
- **Many at once.** `Ctrl` + drag fills an area with floors, pillars or walls. The Shape tool draws a circle, rectangle or hexagon of slabs.
- **Select and copy.** Click, `Ctrl` + click or a box selects, double click takes the whole base. Drag to move, `Ctrl C` / `Ctrl V` / `Ctrl D` to copy.
- **Floors.** A list on the right, `+` adds the next one; the floor below shows through as a shadow.
- **Always a hint.** The bar at the bottom of the plan says what a click will do now. **Help** in the top right corner walks you through the editor step by step.
- **Raid cost and materials.** HP and the explosives needed for the selected piece, plus a list of resources to gather for the whole project.
- **Bed claim radius.** A circle shows where nobody outside your group can build.
- **No account.** Projects stay in your browser. Export a base to a `.baseplan.json` file and send it to your crew.
- **English and Polish.** PL / EN switch in the menu; without a choice the language follows your browser.

## Controls

Change keys in **Help > Keyboard shortcuts** (saved in your browser). Defaults:

| Key | Action |
| --- | --- |
| `1`-`9` | piece from the bar |
| `E` | all pieces |
| `R` | rotate |
| `X` / `B` | demolish / bed |
| `LMB` | place, select, drag |
| `Ctrl` + drag | fill an area with the held piece |
| `Ctrl` + click, double click | add to selection, select the whole base |
| `RMB`, wheel | pan, zoom |
| `PgUp` / `PgDn` | floor up / down |
| `Ctrl C` / `Ctrl V` / `Ctrl D` | copy / paste / duplicate |
| `Ctrl Z` / `Ctrl Y` | undo / redo |
| `Delete` | remove the selection |
| `Esc` | put the piece away, deselect |

## Tech

[Next.js 16](https://nextjs.org) (App Router), React 19, TypeScript, Canvas 2D, Zustand, Phosphor Icons. Hosted on [Vercel](https://vercel.com).

## Running locally

```bash
npm install
npm run export:game   # optional: game data from your local install
npm run dev           # http://localhost:3000
```

The app works without the export too: raid values fall back to the numbers in `src/lib/raid.ts` and props are hidden until their list is exported.

## Game data

`npm run export:game` runs `scripts/export_game_data.py`. The script finds Unturned in your Steam libraries on its own.
You can also pass the path: `python scripts/export_game_data.py "D:\Steam\steamapps\common\Unturned"`.

Requirements: Python 3.10+ and `pip install UnityPy numpy pillow`.

What it writes (game files, for local use only, listed in `.gitignore`):

| Path | Source in the game |
| --- | --- |
| `public/game/props.json` | props listed in `src/lib/propCatalog.ts`: category, health, recipe, size, door pivot and color (`Bundles/Items/Barricades/*.dat`, `Bundles/core.masterbundle`). Only these: `--props` |
| `public/game/resources.json`, `public/game/explosives.json` | resource names from recipes and explosive damage for the raid calculator. Only these: `--recipes` |
| `public/unturned/items/<id>.png` | icons from [SilKsPlugins/UnturnedImages](https://github.com/SilksPlugins/UnturnedImages) (vanilla folder) or exported from the game ([docs/icons.md](docs/icons.md), in Polish). Check only: `--icons` |

Sizes match the game: floor 6 × 6 m, level 4.5 m, wall 5.6 × 4.25 m. In the plan, 1 m = 10 units.

## Structure

```
src/app/              pages: home, project list, editor /builder/[id]
src/components/       plan canvas, piece window, panels
src/components/editor/  editor shell: top bar, tool rail, inspector, piece bar, guide
src/lib/              building logic, projects, raid, translations (i18n.ts)
src/store/            app state (Zustand)
scripts/              game data export
docs/                 notes (icons)
```

## Author

**tomson** ([@tomsoniik](https://github.com/tomsoniik), [debskitomal@gmail.com](mailto:debskitomal@gmail.com))

Unturned is a trademark of Smartly Dressed Games. Fan project, not affiliated with the game's developers. Game data is not part of this repository.
