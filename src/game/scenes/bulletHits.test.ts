/**
 * One impact is one hit, for every kind of round.
 *
 * Drives the scene's real `advanceBullets` and `hitEnemy` against stand-in
 * rounds and enemies. The Magic and Cake cannons dealt their damage twice, and
 * every test of the weapons themselves passed throughout: the second hit was in
 * this loop, which nothing drove.
 *
 * The AS3 subtracts once per hit: `:5990-6126` is an else-if chain with a
 * single `theEnemy.hp -=` in each branch.
 */
import { describe, expect, it } from 'vitest';

import { GameplayScene } from './GameplayScene';
import { Enemy } from '../entities/Enemy';
import { createStatusState } from '../enemies/statusEffects';
import { resolveDamageMultipliers } from '../enemies/damageTypes';

/** The parts of a round the loop reads. A plain shell unless overridden. */
interface Round {
  damage: number;
  alive: boolean;
  [key: string]: unknown;
}

function round(over: Record<string, unknown> = {}): Round {
  const self: Round = {
    x: 100,
    y: 100,
    damage: 7,
    alive: true,
    hitState: { x: 100, y: 100, radius: 3 },
    velocity: { xVel: 0, yVel: 0 },
    as3Class: 'Bullet',
    damageType: null,
    magicTarget: null,
    cakePieces: 0,
    advance: () => true,
    hasHit: () => false,
    recordHit: () => undefined,
    registerMagicHit: () => undefined,
    faceHeading: () => undefined,
    destroy: () => {
      self.alive = false;
    },
    ...over,
  };
  return self;
}

const KINDS: Record<string, Record<string, unknown>> = {
  'plain shell': {},
  'Magic Cannon': { as3Class: 'BulletMagic', isMagic: true, onFinalTarget: true },
  'Magic Cannon, still chaining': { as3Class: 'BulletMagic', isMagic: true, onFinalTarget: false },
  'Magic Bunny': { as3Class: 'BulletMagicBunny', isMagic: true, onFinalTarget: true },
  'Cake Cannon': {
    as3Class: 'BulletCake',
    burstsIntoCake: true,
    isCakeParent: true,
    cakePieces: 7,
  },
  'cake slice': { as3Class: 'BulletCakePiece', burstsIntoCake: true, cakePieces: 7 },
  'penetrating round': { as3Class: 'BulletPenetrate', penetrates: true },
};

/** An enemy with `health`, and a record of every value written to it. */
function enemyWith(health: number, enemyType = 'Basic') {
  const enemy = {
    x: 100,
    y: 100,
    radius: 13,
    health,
    // Full, so a `DamageAddict` has nothing to heal; see damageAddict.test.ts.
    maxHealth: health,
    difficulty: 'Easy',
    enemyType,
    enemyLevel: '1',
    targetable: true,
    particle: 'Red',
    strongWeakTimer: 0,
    status: createStatusState(),
    damageMultipliers: resolveDamageMultipliers('Basic'),
    stats: { money: 0 },
    writes: [] as number[],
    setHealth(next: number) {
      enemy.writes.push(next);
      // The real rule, including who refuses damage.
      Enemy.prototype.setHealth.call(enemy as unknown as Enemy, next);
    },
    takeDamage(amount: number) {
      Enemy.prototype.takeDamage.call(enemy as unknown as Enemy, amount);
    },
    flashDamage: () => undefined,
    destroy: () => undefined,
  };
  return enemy;
}

type Target = ReturnType<typeof enemyWith>;

/** The real scene, with stand-ins for what it draws. */
function sceneWith(rounds: Round[], enemies: Target[]) {
  const scene = new GameplayScene();
  const removed: Target[] = [];
  const bursts: Round[] = [];
  Object.assign(scene, {
    bullets: rounds,
    enemies,
    cameras: {
      main: { worldView: { x: 0, y: 0, width: 640, height: 640, contains: () => true } },
    },
    drawBeam: () => undefined,
    game: { registry: { get: () => undefined } },
    // Presentation, and the wave bookkeeping behind a death. Neither decides
    // how often a round hits.
    spawnImpactBurst: () => undefined,
    removeEnemy: (enemy: Target) => {
      removed.push(enemy);
      const list = (scene as unknown as { enemies: Target[] }).enemies;
      list.splice(list.indexOf(enemy), 1);
    },
    // Building real fragments needs a texture graph; the gate is what matters.
    burstCake: (bullet: Round) => bursts.push(bullet),
  });
  return { scene, removed, bursts };
}

/** The real collision loop over one frame. */
function frame(rounds: Round[], enemies: Target[]) {
  const { scene, removed, bursts } = sceneWith(rounds, enemies);
  (scene as unknown as { advanceBullets: (ms: number) => void }).advanceBullets(1000 / 60);
  return { removed, bursts };
}

/** The real laser, fired straight through every enemy given. */
function laser(damage: number, enemies: Target[]) {
  const { scene, removed } = sceneWith([], enemies);
  Object.assign(scene, {
    weaponStats: { damage },
    player: { x: 60, y: 100, towerRotationDegrees: 0 },
  });
  (scene as unknown as { fireBeam: () => void }).fireBeam();
  return { removed };
}

describe('one impact deals the damage once', () => {
  it.each(Object.entries(KINDS))('%s', (_name, kind) => {
    const enemy = enemyWith(100);
    frame([round(kind)], [enemy]);
    // The write list, not only the total: 100 -> 93 once.
    expect(enemy.writes).toEqual([93]);
  });

  it('two rounds are still two hits', () => {
    // The counterpart: a dedup per enemy per frame would pass everything above.
    const enemy = enemyWith(100);
    frame([round(KINDS['Magic Cannon']), round(KINDS['Cake Cannon'])], [enemy]);
    expect(enemy.writes).toEqual([93, 86]);
  });
});

describe('a cake bursts on the hit that kills', () => {
  // `:6132` sits in the `else` of `:5981`, whose condition is the enemy
  // surviving.
  it('does not burst when the enemy survives, and is spent', () => {
    const cake = round(KINDS['Cake Cannon']);
    const { removed, bursts } = frame([cake], [enemyWith(100)]);
    expect(bursts).toEqual([]);
    expect(removed).toEqual([]);
    expect(cake.alive).toBe(false);
  });

  it('bursts once when it kills, and removes the enemy once', () => {
    const cake = round(KINDS['Cake Cannon']);
    const enemy = enemyWith(7);
    const { removed, bursts } = frame([cake], [enemy]);
    expect(bursts).toEqual([cake]);
    // Twice before: the second hit resolved the same death again.
    expect(removed).toEqual([enemy]);
  });

  it('needs its full damage: 8 health survives a 7-damage cake', () => {
    // At double damage this died and burst.
    const { removed, bursts } = frame([round(KINDS['Cake Cannon'])], [enemyWith(8)]);
    expect(removed).toEqual([]);
    expect(bursts).toEqual([]);
  });

  it('a second slice reaching a surviving enemy hits and is spent too', () => {
    // `:5822` spares a slice only from an enemy that has already *burst* this
    // frame. It used to be spared by any earlier cake hit, and went on to hit
    // the same enemy again on the next frame.
    const slices = [round(KINDS['cake slice']), round(KINDS['cake slice'])];
    const enemy = enemyWith(100);
    frame(slices, [enemy]);
    expect(enemy.writes).toEqual([93, 86]);
    expect(slices.map((s) => s.alive)).toEqual([false, false]);
  });

  it('a slice passes over an enemy an earlier cake already killed', () => {
    const slices = [round(KINDS['cake slice']), round(KINDS['cake slice'])];
    const { bursts } = frame(slices, [enemyWith(7)]);
    expect(bursts).toEqual([slices[0]]);
    expect(slices[1].alive).toBe(true);
  });
});

/**
 * `DamageAddict` takes no damage from anything and dies of its own decay. That
 * a hit also *heals* it is `damageAddict.test.ts`'s; here it is at full health.
 *
 * `Enemy.setHealth` always enforced that. The scene then asked the damage
 * arithmetic, not the enemy, whether it was dead, so a shot larger than its
 * remaining health removed it at full strength.
 */
describe('a shot that would be lethal does not kill a DamageAddict', () => {
  it.each(Object.entries(KINDS))('%s', (_name, kind) => {
    const addict = enemyWith(5, 'DamageAddict');
    const { removed, bursts } = frame([round(kind)], [addict]);
    expect(addict.health).toBe(5);
    expect(removed).toEqual([]);
    // `:5981` names the type among the survivors, so it never bursts a cake.
    expect(bursts).toEqual([]);
  });

  it('and neither does the laser', () => {
    const addict = enemyWith(5, 'DamageAddict');
    expect(laser(7, [addict]).removed).toEqual([]);
    expect(addict.health).toBe(5);
  });

  it('while the same shot and the same beam kill anything else', () => {
    const shot = enemyWith(5);
    expect(frame([round()], [shot]).removed).toEqual([shot]);
    const beamed = enemyWith(5);
    expect(laser(7, [beamed]).removed).toEqual([beamed]);
  });
});
