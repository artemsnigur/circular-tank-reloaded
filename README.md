# Circular Tank Reloaded

A complete port of the Flash game **Circular Tank** to TypeScript, Phaser 3 and
React. It runs in any modern browser, on a phone, and as a Windows app.

![A level: the tank fires a flamethrower at a group of enemies](docs/images/level.webp)

> **This is a port, not an original game.** Circular Tank was developed by
> WTFCake, sponsored by Armor Games, with testing and editing by Wesley Jue. The
> design, art, music and texts are theirs. This is an unofficial, non-commercial
> fan project, made because browsers can no longer run Flash. If you hold rights
> to the original and want something changed or removed, please open an issue.

You drive a round tank through 180 levels in 4 worlds: clear arenas, collect
flags, defend a line, hold a tower and fight up to ten bosses in a level. There
are 20 enemy types, 12 primary and 12 special weapons, a shop, medals,
achievements, a bestiary and three save slots.

| Menu | Boss level | Shop |
|---|---|---|
| ![Main menu](docs/images/menu.webp) | ![Boss level](docs/images/bosses.webp) | ![Shop](docs/images/shop.webp) |

## Play it

You need [Node.js](https://nodejs.org) 22 or newer. All art and sound are in the
repository.

```bash
npm install
npm run dev        # then open http://localhost:5173
```

| | Keyboard and mouse | Touch |
|---|---|---|
| Drive | WASD or arrows | Left stick |
| Aim and fire | Mouse, left button (or E) | Right stick |
| Special weapon | Space | Large button |
| Switch weapon | Q | Small button |
| Pause | P or Esc | Pause button |

`npm run desktop:build` makes a Windows installer and a portable `.exe`; see
[docs/PACKAGING.md](docs/PACKAGING.md).

## What was done

The original is an ActionScript 3 program for a plugin that no longer exists. It
was decompiled, read and written again in strict TypeScript.

- **Game rules** were rewritten class by class: movement, steering, 24 weapons,
  damage, waves, bosses and the save format. Comments name the line of the
  original each constant comes from.
- **Data** (levels, enemy stats, prices, layouts of the vector art) is extracted
  by scripts that parse the ActionScript and the SWF file, not typed by hand.
- **The interface** was built again in React. Phaser draws the world, React the
  menus and the HUD, and one typed event bus connects them.
- **The screen** is no longer a fixed 640x400: the view adapts to any window and
  to phones, with touch controls.
- **Sound** loops without the gap that MP3 padding causes.

The campaign was also redesigned, from 405 levels in 9 worlds to 180 in 4. That
and the other deliberate changes are in [docs/DIFFERENCES.md](docs/DIFFERENCES.md).

## Structure

```
src/game/      rules, entities, weapons, enemies, levels, saves, Phaser scenes
src/ui/        React: HUD, menus, shop
src/state/     Zustand store and the bridge between React and Phaser
src/assets/    art and sound of the original, and typed access to them
scripts/       data generators and browser checks
electron/      the desktop shell
docs/          design decisions
```

```
Phaser scene --> GameEvents --> state/bridge.ts --> Zustand --> React
React        --> GameEvents --> scene
```

## Checks

| | |
|---|---|
| `npm test` | 4055 unit tests in 222 files (Vitest) |
| `npm run typecheck`, `npm run lint` | TypeScript in strict mode, ESLint |
| `npm run smoke` | Opens the game in a real browser; fails on any error |
| `npm run layout` | Opens the menus in Chromium and WebKit in six window setups; fails if anything overlaps or is cut off |

65 of the tests need the decompiled original. That source is not
in this repository, so they are skipped unless you supply it:
[docs/ASSETS.md](docs/ASSETS.md).

The two browser checks need `npx playwright install chromium webkit` once.

## Documentation

- [DIFFERENCES.md](docs/DIFFERENCES.md): what differs from the original, and how
- [PORTING.md](docs/PORTING.md): the rules the port follows
- [ASSETS.md](docs/ASSETS.md): where the art, sound and data come from
- [SCALING.md](docs/SCALING.md), [TEXT_RENDERING.md](docs/TEXT_RENDERING.md),
  [AUDIO_PIPELINE.md](docs/AUDIO_PIPELINE.md): display, text and sound
- [ENEMIES.md](docs/ENEMIES.md), [ENEMY-STATS.md](docs/ENEMY-STATS.md): every
  enemy, generated from the code

## Known gaps

- Touch controls work but are awkward.
- Two tutorial hints, about enemy strengths and weaknesses, are missing.
- The Windows app is not code-signed, so Windows warns on first start.

## Licence

The port's own code is copyright (c) 2026 Artem Snigur. You may read it, build it
and play it. The original game and everything taken from it belong to their rights
holders. The Arimo font is under the
[SIL Open Font License](src/assets/fonts/Arimo-OFL.txt). See [LICENSE](LICENSE).
