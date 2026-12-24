/**
 * Lava and ice act on the enemies that are standing in them.
 *
 * The sweep reports what it did by index, and lava can kill while the scene is
 * applying those reports. Each death shortened the live array, so the next
 * report landed one enemy along: a bystander burned, and the enemy that was in
 * the lava did not.
 *
 * Drives the scene's real `updateHazards` and `fireBeam` over the real sweep.
 */
import { describe, expect, it } from 'vitest';

import { GameplayScene } from './GameplayScene';
import { Enemy } from '../entities/Enemy';
import { createStatusState } from '../enemies/statusEffects';
import { resolveDamageMultipliers } from '../enemies/damageTypes';
import type { GroundHazard } from '../weapons/groundHazard';

function enemyAt(name: string, x: number, health: number) {
  const enemy = {
    name,
    x,
    y: 100,
    radius: 13,
    health,
    enemyType: 'Basic',
    enemyLevel: '1',
    targetable: true,
    status: createStatusState(),
    damageMultipliers: resolveDamageMultipliers('Basic'),
    frozenBy: 0,
    setHealth(next: number) {
      Enemy.prototype.setHealth.call(enemy as unknown as Enemy, next);
    },
    takeDamage(amount: number) {
      Enemy.prototype.takeDamage.call(enemy as unknown as Enemy, amount);
    },
    freeze() {
      enemy.frozenBy += 1;
      return true;
    },
    flashDamage: () => undefined,
  };
  return enemy;
}

type Target = ReturnType<typeof enemyAt>;

/** A patch at `x`, old enough to bite. */
const patch = (type: 'Ice' | 'Lava', x: number): GroundHazard => ({
  type,
  x,
  y: 100,
  radius: 18,
  lifeTime: 60,
  lifeTimeMax: 120,
  payload: 90,
});

function rig(enemies: Target[], patches: GroundHazard[]) {
  const scene = new GameplayScene();
  const sprite = { setDisplaySize: () => sprite, setAlpha: () => sprite, destroy: () => undefined };
  const removed: string[] = [];
  const state = {
    enemies: [...enemies],
    hazards: patches.map((hazard) => ({ hazard, sprite })),
    iceTrailId: 1,
    game: { registry: { get: () => undefined } },
    cameras: { main: { worldView: { contains: () => true } } },
    drawBeam: () => undefined,
    weaponStats: { damage: 1 },
    player: { x: 0, y: 100, towerRotationDegrees: 0 },
    removeEnemy: (enemy: Target) => {
      removed.push(enemy.name);
      const live = (scene as unknown as { enemies: Target[] }).enemies;
      live.splice(live.indexOf(enemy), 1);
    },
  };
  Object.assign(scene, state);
  return {
    removed,
    live: scene as unknown as {
      enemies: Target[];
      updateHazards: (ms: number) => void;
      fireBeam: () => void;
    },
  };
}

/** One frame at the AS3's rate: 90 per second is 3 damage. */
const FRAME = 1000 / 30;

describe('lava that kills one enemy', () => {
  it('still burns the others that are in it, and nobody else', () => {
    const dying = enemyAt('dying', 100, 1);
    const burning = enemyAt('burning', 300, 50);
    const bystander = enemyAt('bystander', 500, 50);
    const { live, removed } = rig(
      [dying, burning, bystander],
      [patch('Lava', 100), patch('Lava', 300)],
    );

    live.updateHazards(FRAME);

    expect(removed).toEqual(['dying']);
    expect(burning.health).toBeCloseTo(47, 8);
    expect(bystander.health).toBe(50);
  });

  it('does not freeze an enemy it has already killed', () => {
    const dying = enemyAt('dying', 100, 1);
    const bystander = enemyAt('bystander', 500, 50);
    const { live } = rig([dying, bystander], [patch('Lava', 100), patch('Ice', 100)]);

    live.updateHazards(FRAME);

    expect(dying.frozenBy).toBe(0);
    expect(bystander.frozenBy).toBe(0);
  });

  it('while ice freezes a living enemy it touches', () => {
    // The counterpart: a sweep that never froze anything passes the above.
    const inIce = enemyAt('in ice', 100, 50);
    const { live } = rig([inIce], [patch('Ice', 100)]);
    live.updateHazards(FRAME);
    expect(inIce.frozenBy).toBe(1);
  });
});

describe('the laser keeps ice from freezing what it is on', () => {
  it('stays with the enemy it hit when another dies before the sweep', () => {
    // `:5560` — an enemy under the beam is not frozen. The first one is off
    // the beam and dies in between, moving the second from index 1 to 0.
    const first = enemyAt('first', 100, 50);
    first.y = 400;
    const second = enemyAt('second', 300, 50);
    const { live } = rig([first, second], [patch('Ice', 300)]);

    live.fireBeam();
    live.enemies.splice(0, 1);
    live.updateHazards(FRAME);

    expect(second.frozenBy).toBe(0);
  });

  it('and an enemy off the beam does freeze', () => {
    const off = enemyAt('off the beam', 300, 50);
    off.y = 110;
    const under = enemyAt('under it', 100, 50);
    const { live } = rig([under, off], [{ ...patch('Ice', 300), y: 110 }]);
    off.damageMultipliers = { ...off.damageMultipliers, Laser: 0 };

    live.fireBeam();
    live.enemies.splice(0, 1);
    live.updateHazards(FRAME);

    // Its index is now the one the beamed enemy had. `:5572` sets the flag
    // inside the immunity gate, so this one never carried it.
    expect(off.frozenBy).toBe(1);
  });
});
