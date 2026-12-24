# Porting rules

What this port learned about translating an old Flash game, kept because code
comments refer to it. "The AS3" is the original's decompiled ActionScript.

`T123` in a comment is a task number from the private development log. `A12` is
an entry in [DIFFERENCES.md](DIFFERENCES.md).

## The discipline

1. **The AS3 is the specification**, not the running port and not its tests.
2. Constants lifted from the AS3 keep their origin in a comment
   (`PartGameArea.as:5199`). A number without a source cannot be checked.
3. Where the port differs on purpose, the difference is written down in
   [DIFFERENCES.md](DIFFERENCES.md).

## An AS3 constant that became a variable

The original's camera is always 640x400, so it writes `400` where it means "the
bottom of the view". Here the view depends on the window. Wherever the AS3 froze
a camera size or position, the port computes it from the **live** camera.

## A green unit test says nothing about the wiring

The most common failure of this project: a rule is ported and tested, and no
running code calls it. Every rule also needs a check that the game reaches it.
Likewise, a clean build is not a page that loads (`npm run smoke`), and a
desktop-only visual pass proves nothing about mobile (`npm run layout`).

## An assertion must come from the source, not from the code

A test that copies a constant out of the module it tests cannot notice that the
constant is wrong. Expected values are taken from the AS3.

## A test can pin a bug and still look like coverage

Asserting what the code does today turns a gap into a specification. If a test
records a limitation, it says so.

## Scope a guard to the rule it enforces

A condition added around several statements usually belongs to one of them. The
others then stop working in states nobody thinks to test.

## Searching the code

- **Say "not found", and by what method.** The AS3 inlines helper bodies and
  passes names through variables, so a text search is a floor, not a count.
- **Claiming something is unused** needs more than a search for its name.
- **Calling something blocked** means naming the missing dependency.
- **A test that reads source text** must ignore comments: a comment quoting the
  code matches as well as the code does.

## Architecture rules

- React and Phaser talk only through the typed event bus in
  `src/game/events/GameEvents.ts`. React never holds a `Scene`; scenes use
  `getState()` on the store directly.
- `BootScene` must always hand over to `PreloadScene`. Phaser does not wait for
  asynchronous scene code, so a boot that fails quietly shows "Loading" forever.
- `BitmapText` is for text that changes every frame; other in-world text is
  rasterised once.
- Asset filenames are never changed: the leading number is the SWF library ID.
