# Differences from the original

Deliberate changes. The numbers are the ones code comments use; gaps are entries
about details that no longer matter.

## Rules and balance

| | Original | This port |
|---|---|---|
| A98 | 9 worlds, 405 levels | 4 worlds, 180 levels: 40 each of Normal, Flag, Defense and Boss, 20 Tower. The original table is kept as `AS3_LEVELS` |
| A96 | | Fewer levels, so each is denser: 1.2 times the enemies, arriving faster; Defense has its own, harsher rule |
| A95 | Several bosses split one boss's health between them | Each has full health, and at most four are on the field at once. The money is still split |
| A97 | Achievement medal thresholds for 405 levels | Rescaled, so every achievement can still be earned |
| A101 | Colliding bosses push each other away with a force | They are moved apart without gaining speed |
| A12 | | Enemies turn twice as fast |
| A11 | Each level caps the player's upgrades | No caps |
| A105 | A captured flag scatters coins | The money is added at once |
| A13 | Crosshair and tutorial on for a new player | Both off |
| A99 | | Saves carry a version, and saves from another version start afresh |

## Platform

| | |
|---|---|
| A108 | Touch controls, shown while the last input was a finger |
| A109 | Menus rearrange on a phone |
| A107 | Music repeats without the gap the MP3 padding causes |
| A5 | The tutorial's objective panel sits above the HUD, which would cover it at the original's position |
| A17, A18 | The minimap and the off-screen markers follow the live camera, not a fixed 640x400 view |
| A4 | The tutorial panel's shake is tied to 30 Hz, not to the browser's frame rate |

## Screens

| | |
|---|---|
| A22, A46-A49, A56 | A flat HUD in three corner groups; weapon panel of icons and bars |
| A29, A32, A38-A40 | The shop keeps the original's tiles and window, drawn in CSS at any size |
| A33-A35, A44, A59 | Level select, world cards and medals are redrawn in CSS |
| A36, A37, A16 | Achievements and bestiary use a board or list beside a detail window |
| A27, A28, A23, A26 | The main menu floats over a wallpaper, with one save panel |
| A43, A52, A54, A57, A58 | New options, pause, briefing and results panels |
| A62 | Money is shown in dollars |

## Details

| | |
|---|---|
| A0 | The level ends once the last effects have finished, as in the original |
| A1 | The laser's half-frame skew is not reproduced |
| A2 | The results screen opens on the score, not on the unlock |
| A3 | Sound switches are on the main menu as well as in the options |
| A6 | A new medal is shown a moment after it already counts for unlocking |
| A8 | Clicking a level selects it and *Play level* starts it, as in the original |
| A9 | A boss in a level preview is drawn as a boss, not as the ordinary enemy |
| A10 | The muzzle flash sits at the barrel's tip, not at a fixed distance |
| A15 | An achievement earned at the end of a level always pops up, even with the pop-ups switched off |
| A21 | The weapon's name is shown under its icon |
| A31 | The level guide is drawn in CSS |
| A55 | The body font is repaired, see [ASSETS.md](ASSETS.md) |
| A87, A88 | Magic bunnies face the way they fly. Only the drawing turns, not the flight |
| A92 | Rounds are drawn as hitting the wall's surface |
| B1 | A patch sweep in the original (`PartGameArea.as:7083`) appears never to fire, and is not reproduced |
| E1 | Entity sizes come from the original's shapes |
