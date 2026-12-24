/**
 * Nothing on the floor survives into the next level.
 *
 * Phaser reuses one `GameplayScene` instance for every level: shutdown destroys
 * the sprites and leaves the arrays, so a collection `init` forgets is carried
 * into the next level with dead sprites in it. That has happened to the
 * off-screen marker pool (see `enemyMarkers`) and to lava and ice patches,
 * which kept damaging enemies invisibly.
 *
 * So this does not list the collections. It builds the real scene, plants a
 * sentinel in **every** array, Set and Map field it finds, and runs the real
 * `init`. A collection added later is covered without anyone remembering to.
 *
 * ── What it does not prove ────────────────────────────────────────────────
 * `create` never runs: it needs a live renderer. The fields it rebuilds are
 * therefore listed below by hand, and that each really is rebuilt there is a
 * claim about the source, not something driven here.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { GameplayScene } from './GameplayScene';

/** Rebuilt in `create`, or holding no per-level state. */
const NOT_RESET_IN_INIT: Readonly<Record<string, string>> = {
  enemyMarkers: 'emptied in `create`, beside the sprites it belongs with',
  tutorialParts: 'read only by index alongside `tutorialSprites`, which is reset',
};

type Fields = Record<string, unknown>;

/** The real scene, with only the registry `init` reads the profile from. */
function buildScene(): GameplayScene {
  const scene = new GameplayScene();
  const registry = new Map<string, unknown>();
  (scene as unknown as Fields).game = {
    registry: {
      get: (key: string) => registry.get(key),
      set: (key: string, value: unknown) => registry.set(key, value),
    },
  };
  return scene;
}

/** Puts `sentinel` in every collection field, returning the names it reached. */
function plant(scene: GameplayScene, sentinel: object): string[] {
  const planted: string[] = [];
  for (const [name, value] of Object.entries(scene)) {
    if (Array.isArray(value)) value.push(sentinel);
    else if (value instanceof Set) value.add(sentinel);
    else if (value instanceof Map) value.set(sentinel, sentinel);
    else continue;
    planted.push(name);
  }
  return planted;
}

function holds(value: unknown, sentinel: object): boolean {
  if (Array.isArray(value)) return value.includes(sentinel);
  if (value instanceof Set || value instanceof Map) return value.has(sentinel);
  return false;
}

beforeEach(() => localStorage.clear());

describe('starting a level', () => {
  it('empties every collection the last one filled', () => {
    const scene = buildScene();
    scene.init({});
    const sentinel = {};
    const planted = plant(scene, sentinel);

    // The probe has to have reached something, and these in particular.
    expect(planted).toEqual(
      expect.arrayContaining(['balls', 'hazards', 'grenades', 'mines', 'enemies', 'bullets']),
    );

    scene.init({});

    const fields = scene as unknown as Fields;
    const survivors = planted.filter((name) => holds(fields[name], sentinel));
    expect(survivors.sort()).toEqual(Object.keys(NOT_RESET_IN_INIT).sort());
  });
});
