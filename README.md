<p align="center">
  <img src="public/art/logo-mark.png" width="72" alt="">
</p>

<h1 align="center">Untmatica</h1>

<p align="center">
  A base planner for <b>Unturned</b>. Draw your base from above, then build it in the game.
  <br>
  <a href="https://base-planner-unturned.vercel.app"><b>Open in the browser</b></a>
</p>

<p align="center"><b>English</b> · <a href="README.pl.md">Polski</a> · <a href="https://base-planner-unturned.vercel.app/changelog">Changelog</a></p>

## Features

- **A top-down plan that works like the game.** Only what you see from above: floors, roofs with holes and hatches, and beds. Slabs snap to edges, and a red preview tells you why a piece does not fit (a roof needs a floor under it or a slab next to it).
- **White pieces, your colours.** Every piece is white and its shape tells you what it is. The **Paint** tool (`B`) colours a piece; hold `Ctrl` and the left button to paint everything you sweep over.
- **Many at once.** `Ctrl` + drag fills an area with the held piece. The **Shape** tool (`S`) draws a circle, rectangle or hexagon of slabs, full or as a ring.
- **Select and copy.** Click, `Ctrl` + click or a box selects, double click takes the whole base. Drag to move, `Ctrl C` / `Ctrl V` / `Ctrl D` to copy.
- **Always a hint.** The line above the tools says what a click will do now. **Help** in the top right corner walks you through the editor step by step.
- **Bed claim radius.** A circle around every bed shows where nobody outside your group can build.
- **No account.** Projects stay in your browser. Export a base to a `.baseplan.json` file and send it to your crew.
- **Access codes.** **Share** generates a code that gives access to all your bases, for editing or viewing only. Whoever enters it (**I have a code**) works with you, live. Codes can be revoked one by one or all at once; the server keeps a version history the owner can restore, a security log, and the owner key can be downloaded, loaded on another computer or changed.

  Needs Upstash Redis: best a separate database in `SHARE_REDIS_REST_URL` / `SHARE_REDIS_REST_TOKEN`; without them the CMS database is used. `SHARE_SECRET` (optional, falls back to `AUTH_SECRET`) salts the IP hashes in the log.
- **English and Polish.** PL / EN switch in the menu; without a choice the language follows your browser.

## Controls

| Key | Action |
| --- | --- |
| `V` / `S` / `B` / `X` | select / shape / paint / demolish |
| `R` | rotate |
| `LMB` | place, select, drag |
| `Ctrl` + drag | fill an area with the held piece |
| `Ctrl` + hold `LMB` | paint or demolish everything under the cursor |
| `Ctrl` + click, double click | add to selection, select the whole base |
| `RMB`, wheel | pan, zoom |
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

The app works without the export too: props (doors, ladders, storage) only show up in older projects, after their list is exported.

## Game data

`npm run export:game` runs `scripts/export_game_data.py`. The script finds Unturned in your Steam libraries on its own.
You can also pass the path: `python scripts/export_game_data.py "D:\Steam\steamapps\common\Unturned"`.

Requirements: Python 3.10+ and `pip install UnityPy numpy pillow`.

What it writes (game files, for local use only, listed in `.gitignore`):

| Path | Source in the game |
| --- | --- |
| `public/game/props.json` | props listed in `src/lib/propCatalog.ts`: category, health, recipe, size, door pivot and color (`Bundles/Items/Barricades/*.dat`, `Bundles/core.masterbundle`). Only these: `--props` |
| `public/game/resources.json`, `public/game/explosives.json` | resource names and explosive damage. The planner no longer uses them. Only these: `--recipes` |
| `public/unturned/items/<id>.png` | item icons. The planner no longer uses them. Check only: `--icons` |

Sizes match the game: floor 6 × 6 m, level 4.5 m, wall 5.6 × 4.25 m. In the plan, 1 m = 10 units.

## Structure

```
src/app/              pages: home, project list, editor /builder/[id]
src/components/       plan canvas, home page
src/components/planner/  editor: piece palette, menu, guide, styles
src/lib/              building logic, projects, colours (look.ts), translations (i18n.ts)
src/store/            app state (Zustand)
scripts/              game data export
docs/                 notes (icons)
```

## Author

**tomson** ([@tomsoniik](https://github.com/tomsoniik), [debskitomal@gmail.com](mailto:debskitomal@gmail.com))

Unturned is a trademark of Smartly Dressed Games. Fan project, not affiliated with the game's developers. Game data is not part of this repository.
