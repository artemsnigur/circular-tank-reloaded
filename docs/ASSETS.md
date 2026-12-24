# Assets

Everything in `src/assets/{images,audio,shapes,fonts}` was extracted from the
original game with [JPEXS](https://github.com/jindrapetrik/jpexs-decompiler),
with two exceptions listed below. Only the files the port uses are here: 678 of
the original's 1015 shapes, and all of its sounds and images.

**Filenames are SWF library IDs** (`351.png`, `112_MusicMenu.mp3`). `symbols.csv`
maps the IDs to the original's symbol names, and `registry.test.ts` checks it.

## Changed files

| File | What it is |
|---|---|
| `images/351_upscale.webp` | The desert ground tile, `351.png`, at four times the size |
| `fonts/Arimo-Regular.ttf` | Replaces the Arial embedded in the original, which is not free to redistribute. Same letter widths, SIL Open Font License |

## Data tables

Levels, enemy stats, prices, achievements and the layouts of the vector art are
generated from the original by `scripts/gen-*.mjs` into `*Data.ts` and `*Art.ts`
files. The generated files are committed, so nothing has to be run to play or
change the game.

To run a generator, you need your own JPEXS export of the original in
`original/` (ignored by git), with its `scripts/`, `shapes/` and `sounds/`
folders. Then:

```bash
npm run levels:data     # one table
npm run data:check      # regenerate all and fail if a committed file differs
```

The decompiled ActionScript is not part of this repository. The tests that
compare the port with it are skipped when `original/` is missing.
