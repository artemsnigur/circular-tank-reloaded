/**
 * The scene's effects run at one speed on every display.
 *
 * `particles.test.ts` pins the particle itself. This drives the scene's own
 * calls, which is where the rate was lost: they counted rendered frames.
 */
import { describe, expect, it } from 'vitest';

import { GameplayScene } from './GameplayScene';
import { createStatusState } from '../enemies/statusEffects';
import type { SpawnInput } from '../effects/particles';

const RATES = [30, 60, 144, 240];

describe('one second of', () => {
  it.each(RATES)('poison puffs eight times at %i Hz', (hz) => {
    // `:6375` — every fourth frame of 30: at 0, 4, 8 … 28.
    const enemy = {
      x: 0,
      y: 0,
      radius: 15,
      enemyLevel: '1',
      poisonParticleTimer: 0,
      status: { ...createStatusState(), onPoison: true, poisonTimer: 900 },
      tickStatus: () => ({ damage: 0, explosions: [] }),
    };
    const puffs: SpawnInput[] = [];
    const scene = new GameplayScene();
    Object.assign(scene, { enemies: [enemy], burst: (b: SpawnInput) => puffs.push(b) });
    const live = scene as unknown as { updateStatusEffects: (ms: number) => void };

    // Half a frame short of the second, so the ninth is not a coin toss.
    for (let i = 0; i < hz - 1; i += 1) live.updateStatusEffects(1000 / hz);

    expect(puffs).toHaveLength(8);
  });

  it.each(RATES)('a heal cross rises as far at %i Hz', (hz) => {
    const sprite: Record<string, unknown> = {};
    let y = 0;
    for (const name of ['setDepth', 'setVisible', 'setTexture', 'setOrigin', 'setRotation', 'setScale', 'setAlpha']) {
      sprite[name] = () => sprite;
    }
    sprite.setPosition = (_x: number, to: number) => {
      y = to;
      return sprite;
    };
    const scene = new GameplayScene();
    Object.assign(scene, {
      particles: [],
      particleSprites: [],
      add: { image: () => sprite },
      textures: { exists: () => true },
    });
    const live = scene as unknown as {
      burst: (input: SpawnInput) => void;
      updateParticles: (ms: number) => void;
    };
    live.burst({ type: 'Heal', count: 1, x: 0, y: 0, distance: 0, startAngle: 270, randAngle: 0 });

    // A third of a second: the tick on arrival, then ten more. Velocity 2.75
    // losing 0.1 a tick: 11 * 2.75 - 0.1 * (1 + … + 11) = 23.65 up.
    live.updateParticles(1000 / hz);
    for (let i = 0; i < Math.round(hz / 3); i += 1) live.updateParticles(1000 / hz);
    expect(y).toBeCloseTo(-23.65, 6);
  });
});
