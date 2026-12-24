/**
 * Damage heals a `DamageAddict` — `hitDamageAddict`, `PartGameArea.as:4269`.
 *
 * The bestiary has always said so ("Dies automatically. Damage heals it."),
 * and the port only refused the damage. Every one of the AS3's damage sites
 * calls `hitDamageAddict`, so each is driven here through the scene's real
 * method, beside an ordinary enemy that the same hit must hurt.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GameplayScene } from './GameplayScene';
import { Enemy } from '../entities/Enemy';
import { createStatusState, tickStatuses } from '../enemies/statusEffects';
import { resolveDamageMultipliers } from '../enemies/damageTypes';
import type { Difficulty } from '../config/constants';
import type { SpawnInput } from '../effects/particles';

// The blast's sprite needs a texture graph. Who it hits does not.
vi.mock('../entities/Explosion', () => ({ Explosion: class {} }));

const FRAME = 1000 / 30;

function enemyWith(enemyType: string, over: Record<string, unknown> = {}) {
  const enemy = {
    x: 100,
    y: 100,
    radius: 13,
    health: 10,
    maxHealth: 25,
    difficulty: 'Easy' as Difficulty,
    enemyType,
    enemyLevel: '1',
    targetable: true,
    strongWeakTimer: 0,
    poisonParticleTimer: 99,
    nextHealCueAt: 0,
    status: createStatusState(),
    damageMultipliers: resolveDamageMultipliers(enemyType),
    flashes: 0,
    shell: { setTint: () => (enemy.flashes += 1) },
    scene: { time: { delayedCall: () => null } },
    setHealth(next: number) {
      Enemy.prototype.setHealth.call(enemy as unknown as Enemy, next);
    },
    takeDamage(amount: number) {
      Enemy.prototype.takeDamage.call(enemy as unknown as Enemy, amount);
    },
    flashDamage() {
      Enemy.prototype.flashDamage.call(enemy as unknown as Enemy);
    },
    tickStatus: (ms: number) =>
      tickStatuses(enemy.status, { x: enemy.x, y: enemy.y, radius: enemy.radius }, ms),
    ...over,
  };
  return enemy;
}

type Target = ReturnType<typeof enemyWith>;

function rig(enemies: Target[]) {
  const scene = new GameplayScene();
  const bursts: SpawnInput[] = [];
  const removed: Target[] = [];
  const sprite = { setDisplaySize: () => sprite, setAlpha: () => sprite, destroy: () => undefined };
  const time = { now: 1000 };
  Object.assign(scene, {
    enemies: [...enemies],
    time,
    iceTrailId: 1,
    game: { registry: { get: () => undefined } },
    cameras: { main: { worldView: { contains: () => true } } },
    drawBeam: () => undefined,
    weaponStats: { damage: 5 },
    player: { x: 0, y: 100, towerRotationDegrees: 0 },
    hazards: [],
    spawnImpactBurst: () => undefined,
    burst: (input: SpawnInput) => bursts.push(input),
    removeEnemy: (enemy: Target) => removed.push(enemy),
  });
  const live = scene as unknown as {
    hazards: unknown[];
    hitEnemy: (enemy: Target, bullet: unknown) => boolean;
    fireBeam: () => void;
    spawnExplosion: (spec: unknown) => void;
    updateHazards: (ms: number) => void;
    updateStatusEffects: (ms: number) => void;
  };
  const lava = (count: number) =>
    Array.from({ length: count }, () => ({
      sprite,
      hazard: {
        type: 'Lava', x: 100, y: 100, radius: 18, lifeTime: 60, lifeTimeMax: 120, payload: 150,
      },
    }));
  return { live, bursts, removed, time, lava };
}

/** Each deals exactly 5 to an enemy with no resistances. */
const SOURCES: Record<string, (r: ReturnType<typeof rig>, e: Target) => void> = {
  bullet: (r, e) => void r.live.hitEnemy(e, { damage: 5, damageType: null }),
  laser: (r) => r.live.fireBeam(),
  explosion: (r) =>
    r.live.spawnExplosion({ x: 100, y: 100, radius: 40, damage: 5, type: 'Normal' }),
  // 150 a second is 5 a frame.
  lava: (r) => {
    r.live.hazards = r.lava(1);
    r.live.updateHazards(FRAME);
  },
  poison: (r, e) => {
    Object.assign(e.status, { onPoison: true, poisonTimer: 60, poisonDamage: 150 });
    r.live.updateStatusEffects(FRAME);
  },
};

const heals = (bursts: SpawnInput[]) => bursts.filter((b) => b.type.startsWith('Heal'));

afterEach(() => vi.restoreAllMocks());

describe.each(Object.entries(SOURCES))('5 damage from a %s', (_name, deal) => {
  // `:4276-4287`: 0.64, 0.8 and 1 of the damage.
  it.each([
    ['Easy', 13.2],
    ['Medium', 14],
    ['Hard', 15],
  ] as const)('heals a DamageAddict on %s to %f', (difficulty, expected) => {
    const addict = enemyWith('DamageAddict', { difficulty });
    const r = rig([addict]);
    deal(r, addict);
    expect(addict.health).toBeCloseTo(expected, 8);
    expect(r.removed).toEqual([]);
    expect(heals(r.bursts)).toHaveLength(1);
    // The red flash belongs to the arm it does not take.
    expect(addict.flashes).toBe(0);
  });

  it('and hurts a Basic, with no heal shown', () => {
    const basic = enemyWith('Basic');
    const r = rig([basic]);
    deal(r, basic);
    expect(basic.health).toBeCloseTo(5, 8);
    expect(heals(r.bursts)).toEqual([]);
  });
});

describe('the heal', () => {
  it('stops at full health, and shows nothing once there', () => {
    // `:4291` — nothing at all happens at full.
    const addict = enemyWith('DamageAddict', { health: 24 });
    const r = rig([addict]);
    SOURCES.bullet(r, addict);
    expect(addict.health).toBe(25);
    SOURCES.bullet(r, addict);
    expect(addict.health).toBe(25);
    expect(heals(r.bursts)).toHaveLength(1);
  });

  it('is measured from the whole hit, not from the health it had left', () => {
    // 1 health and a 20-damage shell: 1 + 12.8. Healing by what the shell
    // could have taken would give 1.64.
    const addict = enemyWith('DamageAddict', { health: 1 });
    rig([addict]).live.hitEnemy(addict, { damage: 20, damageType: null });
    expect(addict.health).toBeCloseTo(13.8, 8);
  });

  it('rises from the body, and a boss has its own', () => {
    // `:4317` / `:4321` — straight up from within 0.75 of the radius.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const small = enemyWith('DamageAddict');
    const boss = enemyWith('DamageAddict', { enemyLevel: 'B' });
    const r = rig([small, boss]);
    SOURCES.bullet(r, small);
    SOURCES.bullet(r, boss);
    expect(r.bursts.map((b) => [b.type, b.x, b.y, b.startAngle, b.randAngle])).toEqual([
      ['Heal', 100, 100, 270, 0],
      ['HealBoss', 100, 100, 270, 0],
    ]);
  });
});

describe('damage that lands every frame', () => {
  it('heals every frame but shows a cross only every tenth', () => {
    // `:6420` — poison's own rule.
    const addict = enemyWith('DamageAddict', { health: 1, maxHealth: 1000 });
    const r = rig([addict]);
    Object.assign(addict.status, { onPoison: true, poisonTimer: 60, poisonDamage: 150 });
    for (let i = 0; i < 20; i += 1) {
      r.live.updateStatusEffects(FRAME);
      r.time.now += FRAME;
    }
    expect(addict.health).toBeCloseTo(1 + 20 * 5 * 0.64, 6);
    expect(heals(r.bursts)).toHaveLength(2);
  });

  it('two overlapping lava patches heal twice and burn once', () => {
    // `:6262` sets `onLava` in the burning arm only.
    const addict = enemyWith('DamageAddict');
    const basic = enemyWith('Basic');
    const r = rig([addict, basic]);
    r.live.hazards = r.lava(2);
    r.live.updateHazards(FRAME);
    expect(addict.health).toBeCloseTo(10 + 2 * 3.2, 8);
    expect(basic.health).toBeCloseTo(5, 8);
  });
});
