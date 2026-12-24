/**
 * Medium and Hard spawn faster — `ScreenGame.as:410`, `:425`.
 *
 * `DifficultyProfile.spawnRate` was transcribed at the start of the port and
 * read by nothing, so the three difficulties spawned at one pace. The rule is
 * driven through the scene's real `init`, `resolveLevelSpec` and `startWave`,
 * because the arithmetic alone would have passed all along.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GameplayScene } from './GameplayScene';
import { getLevel } from '../levels/levelData';
import { computeSpawnInterval, specForDifficulty } from '../waves/waveState';
import type { WaveState } from '../waves/waveState';
import type { Difficulty } from '../config/constants';

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});

/** The wave the real scene starts for a level at a difficulty. */
function waveFor(world: number, level: number, difficulty: Difficulty): WaveState {
  const scene = new GameplayScene();
  const registry = new Map<string, unknown>();
  Object.assign(scene, {
    game: {
      registry: {
        get: (key: string) => registry.get(key),
        set: (key: string, value: unknown) => registry.set(key, value),
      },
    },
  });
  scene.init({ world, level, difficulty });
  const live = scene as unknown as {
    resolveLevelSpec: () => void;
    startWave: () => void;
    wave: WaveState;
  };
  live.resolveLevelSpec();
  live.startWave();
  return live.wave;
}

describe('the spawn interval follows the difficulty', () => {
  it.each([
    [1, 1],
    [2, 5],
    [4, 30],
  ])('level %i-%i', (world, level) => {
    const base = getLevel(world, level)!.spawnInterval;

    // The AS3's own factors, not the profile's: 0.95 and 0.9.
    expect(waveFor(world, level, 'Easy').reloadTimeEnemyMax).toBe(base);
    expect(waveFor(world, level, 'Medium').reloadTimeEnemyMax).toBe(Math.round(base * 0.95));
    expect(waveFor(world, level, 'Hard').reloadTimeEnemyMax).toBe(Math.round(base * 0.9));
  });

  it('reaches the wait the spawner computes, not only the stored field', () => {
    // An empty arena on a Normal level waits exactly the interval.
    const wave = waveFor(1, 1, 'Hard');
    expect(wave.mode).toBe('Normal');
    expect(computeSpawnInterval({ ...wave, enemiesLeft: 50 })).toBe(wave.reloadTimeEnemyMax);
  });

  it('changes nothing else about the level', () => {
    const spec = getLevel(2, 5)!;
    expect(specForDifficulty(spec, 'Hard')).toEqual({
      ...spec,
      spawnInterval: Math.round(spec.spawnInterval * 0.9),
    });
    expect(waveFor(2, 5, 'Hard').enemiesLeft).toBe(waveFor(2, 5, 'Easy').enemiesLeft);
  });
});
