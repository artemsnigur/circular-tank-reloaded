/**
 * Three secondaries hurt a boss less — `PartGameArea.as:6053`, `:6091`, `:6112`.
 *
 * Driven through the scene's real `hitEnemy`, because the port had the freeze's
 * and lava's boss rules and not these three, and nothing noticed.
 */
import { describe, expect, it } from 'vitest';

import { GameplayScene } from './GameplayScene';
import { Enemy } from '../entities/Enemy';
import { createStatusState } from '../enemies/statusEffects';
import { damageTypeOf, resolveDamageMultipliers } from '../enemies/damageTypes';

function hit(
  bulletClass: string,
  level: '1' | 'B',
  { type = 'Basic', health = 100, damage = 10 } = {},
) {
  const enemy = {
    x: 0,
    y: 0,
    radius: 13,
    health,
    maxHealth: 1000,
    difficulty: 'Hard',
    enemyType: type,
    enemyLevel: level,
    status: createStatusState(),
    damageMultipliers: resolveDamageMultipliers(type),
    setHealth: (next: number) => Enemy.prototype.setHealth.call(enemy as unknown as Enemy, next),
    takeDamage: (n: number) => Enemy.prototype.takeDamage.call(enemy as unknown as Enemy, n),
    flashDamage: () => undefined,
  };
  const scene = new GameplayScene();
  Object.assign(scene, {
    spawnImpactBurst: () => undefined,
    burst: () => undefined,
    removeEnemy: () => undefined,
  });
  const killed = (
    scene as unknown as { hitEnemy: (e: unknown, b: unknown) => boolean }
  ).hitEnemy(enemy, {
    damage,
    as3Class: bulletClass,
    damageType: damageTypeOf(bulletClass),
  });
  return { health: enemy.health, killed };
}

describe('what 10 damage leaves of 100', () => {
  it.each([
    ['BulletCrazyCheese', 98],
    ['BulletIcicle', 97],
    ['BulletPoisonSpike', 97.5],
    // The counterparts: the same channels from other weapons, and none at all.
    ['BulletGummyBear', 90],
    ['BulletCake', 90],
    ['BulletPoison', 90],
    ['BulletMagic', 90],
    ['Bullet', 90],
  ])('%s leaves a boss %f, and an ordinary enemy 90', (bulletClass, boss) => {
    expect(hit(bulletClass, 'B').health).toBeCloseTo(boss, 8);
    expect(hit(bulletClass, '1').health).toBeCloseTo(90, 8);
  });
});

describe('the last hit', () => {
  it('kills a boss whose health the full damage would cover', () => {
    // `:5981` compares against the uncut damage: 9 health dies to a 10-damage
    // cheese, though a hit it survives takes only 2.
    expect(hit('BulletCrazyCheese', 'B', { health: 9 }).killed).toBe(true);
    expect(hit('BulletCrazyCheese', 'B', { health: 11 })).toEqual({ health: 9, killed: false });
  });
});

describe('a boss DamageAddict', () => {
  it('is healed by the cut amount, even by a hit that covers its health', () => {
    // `:6067`, and `:5981` counts it as a survivor whatever the damage.
    expect(hit('BulletCrazyCheese', 'B', { type: 'DamageAddict', health: 5 }).health).toBe(7);
    expect(hit('BulletCrazyCheese', '1', { type: 'DamageAddict', health: 5 }).health).toBe(15);
  });
});
