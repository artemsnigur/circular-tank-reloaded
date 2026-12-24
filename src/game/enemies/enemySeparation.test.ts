/**
 * The pair rule — `PartGameArea.as:5174-5221`.
 *
 * **Every expected number below is derived by hand from the AS3 lines, not read
 * back out of the module.** That is the difference between a test that can
 * detect a wrong constant and one that passes for exactly as long as the bug
 * exists — `tankMovement.test.ts` carried the latter for a whole subsystem.
 *
 * The geometry is deliberately dull: bodies on the x axis, so `angleTowards` is
 * exactly `PI` and every expected value is a signed number rather than a
 * trigonometric expression. Two tests break that on purpose, because an axis
 * test cannot tell `cos`/`sin` apart if they are swapped.
 */
import { describe, expect, it } from 'vitest';

import * as separationModule from './enemySeparation';

import {
  NORMAL_NUDGE,
  PUSH_DECAY,
  AS3_TOTAL_PUSH_FORCE,
  angleBetween,
  bodyMass,
  boxesOverlap,
  decayPush,
  distanceBetween,
  ranksAllowPush,
  separationBetween,
  withinBroadPhase,
} from './enemySeparation';
import type { SeparationBody } from './enemySeparation';

/** An ordinary enemy. `safetyDistance` is mid-range for `40 + random() * 60`. */
const normal = (over: Partial<SeparationBody> = {}): SeparationBody => ({
  x: 0,
  y: 0,
  radius: 13,
  enemyLevel: '1',
  safetyDistance: 70,
  ...over,
});

/** A boss. `safetyDistance` is mid-range for `160 + random() * 10`. */
const boss = (over: Partial<SeparationBody> = {}): SeparationBody => ({
  x: 0,
  y: 0,
  radius: 30,
  enemyLevel: 'B',
  safetyDistance: 165,
  ...over,
});

describe('the constants, against the AS3 lines', () => {
  /**
   * Stated from the source, not read from the module. A citation is not a
   * check — all three constants corrected in T34 carried correct-looking
   * references to the lines that contradicted them.
   */
  it('carries `:5187` and `:5365`, and records `:5201` even though it diverges', () => {
    expect(NORMAL_NUDGE).toBe(0.5);
    expect(PUSH_DECAY).toBe(0.5);

    // `:5201` is still pinned against the source -- the divergence is in
    // which value the game *uses*, not in what the original said.
    expect(AS3_TOTAL_PUSH_FORCE).toBe(18);
  });

  it('has no boss push force at all any more -- divergence A101', () => {
    /*
     * T262 reduced the force from 18 to 3; T263 removed it. A boss pair is
     * separated by moving each body out of the overlap, not by sharing a
     * force, so there is no magnitude left to pin -- the constant is gone
     * rather than set to zero.
     *
     * **Zero would have been the wrong shape**, and that is what this test
     * exists to say. A force of zero leaves the impulse machinery in place,
     * computing nothing, and reads to the next person as a value someone can
     * tune back up; the overlap would also stop resolving, which is the T261
     * bug. The behaviour lives in the boss branch of `separationBetween` now,
     * and its own block drives it.
     */
    expect(Object.keys(separationModule)).not.toContain('TOTAL_PUSH_FORCE');

    // The AS3 figure stays as documentation, so the divergence is a diff
    // between the record and the code rather than a claim about one.
    expect(AS3_TOTAL_PUSH_FORCE).toBe(18);
  });

  it('mass is area — `:5199`', () => {
    // `theEnemy.radius * theEnemy.radius * Math.PI`.
    expect(bodyMass(30)).toBeCloseTo(900 * Math.PI, 10);
    expect(bodyMass(13)).toBeCloseTo(169 * Math.PI, 10);
    // Quadratic, not linear: doubling the radius quadruples the mass. A port
    // that used `radius` directly would pass a single-value check.
    expect(bodyMass(40) / bodyMass(20)).toBeCloseTo(4, 10);
  });

  it('the helpers match `:2345` and `:2594`', () => {
    expect(distanceBetween(0, 0, 3, 4)).toBe(5);
    // `atan2(y2 - y1, x2 - x1)` — from the first point toward the second.
    expect(angleBetween(0, 0, 1, 0)).toBeCloseTo(0, 10);
    expect(angleBetween(0, 0, 0, 1)).toBeCloseTo(Math.PI / 2, 10);
    expect(angleBetween(10, 0, 0, 0)).toBeCloseTo(Math.PI, 10);
  });
});

describe('normal vs normal — a flat 0.5 of position (`:5186-5189`)', () => {
  /**
   * A at (100,100), B at (110,100), both r13. Distance 10, well inside 26.
   * `angleTowards = angleBetween(B, A) = atan2(0, -10) = PI`, so the whole
   * nudge is `-0.5` in x.
   */
  it('nudges the subject away from the other body by exactly 0.5', () => {
    const effect = separationBetween(
      normal({ x: 100, y: 100 }),
      normal({ x: 110, y: 100 }),
    );

    expect(effect.kind).toBe('nudge');
    if (effect.kind !== 'nudge') return;
    expect(effect.dx).toBeCloseTo(-0.5, 10);
    expect(effect.dy).toBeCloseTo(0, 10);
    expect(Math.hypot(effect.dx, effect.dy)).toBeCloseTo(NORMAL_NUDGE, 10);
  });

  /**
   * **The distinguishing property, and the reason this branch is not a
   * penetration push.** Two overlaps of very different depth produce the
   * *identical* nudge. A "resolve the overlap" implementation cannot pass this.
   */
  it('is constant, whatever the overlap depth', () => {
    const barely = separationBetween(normal({ x: 0 }), normal({ x: 25.9 }));
    const almostConcentric = separationBetween(normal({ x: 0 }), normal({ x: 0.1 }));

    expect(barely.kind).toBe('nudge');
    expect(almostConcentric.kind).toBe('nudge');
    if (barely.kind !== 'nudge' || almostConcentric.kind !== 'nudge') return;

    expect(Math.hypot(barely.dx, barely.dy)).toBeCloseTo(0.5, 10);
    expect(Math.hypot(almostConcentric.dx, almostConcentric.dy)).toBeCloseTo(0.5, 10);
  });

  /**
   * Off-axis, so a swapped `cos`/`sin` fails. 3-4-5 at r13: distance 25 < 26.
   * `angleTowards = atan2(-4, -3)`, so `dx = -0.3`, `dy = -0.4`.
   */
  it('points along the true bearing, not an axis', () => {
    const effect = separationBetween(normal({ x: 0, y: 0 }), normal({ x: 15, y: 20 }));

    expect(effect.kind).toBe('nudge');
    if (effect.kind !== 'nudge') return;
    expect(effect.dx).toBeCloseTo(-0.3, 10);
    expect(effect.dy).toBeCloseTo(-0.4, 10);
  });

  /**
   * **Trap 3 — the double visit is load-bearing.** The AS3 walks ordered pairs,
   * so both bodies are nudged on their own visit and the pair separates by 1.0
   * per frame. An `iii > i` "optimisation" halves that.
   */
  it('separates a pair by 1.0 per frame across both orderings', () => {
    const a = normal({ x: 0, y: 0 });
    const b = normal({ x: 10, y: 0 });

    const onA = separationBetween(a, b);
    const onB = separationBetween(b, a);
    if (onA.kind !== 'nudge' || onB.kind !== 'nudge') throw new Error('expected two nudges');

    expect(onA.dx).toBeCloseTo(-0.5, 10);
    expect(onB.dx).toBeCloseTo(0.5, 10);
    // Opposite directions, so the gap grows by the sum.
    expect(onB.dx - onA.dx).toBeCloseTo(1.0, 10);
  });
});

describe('boss vs boss -- depenetration, no impulse (`A101`)', () => {
  /*
   * The AS3 shares a mass-weighted *force* between the pair (`:5199-5207`).
   * This port does not: a boss pair is separated by moving each body out of
   * the overlap, imparting no velocity at all. Requested twice -- softened in
   * T262, removed outright in T263.
   *
   * Every test here drives the property that distinguishes the two, not the
   * arithmetic they share. A smaller force would satisfy "gentler" and still
   * be an impulse; what makes this a slide is that nothing is left behind
   * when the bodies part.
   */
  it('returns a position nudge, never a velocity', () => {
    const effect = separationBetween(boss({ x: 0, y: 0 }), boss({ x: 40, y: 0 }));

    // The kind *is* the requirement: `nudge` is applied to x/y, `velocity`
    // to xVel/yVel. Only the first can fail to outlive the contact.
    expect(effect.kind).toBe('nudge');
  });

  it('moves each body out by half the overlap', () => {
    // r30 and r30 at 40 apart: they overlap by 60 - 40 = 20, so each visit
    // moves the subject 10 and the pair clears exactly across both orderings.
    const effect = separationBetween(boss({ x: 0, y: 0 }), boss({ x: 40, y: 0 }));

    expect(effect.kind).toBe('nudge');
    if (effect.kind !== 'nudge') return;
    expect(effect.dx).toBeCloseTo(-10, 10);
    expect(effect.dy).toBeCloseTo(0, 10);
  });

  it('clears the overlap exactly when both orderings run', () => {
    // The pair separates by 20 -- the full penetration -- and no further. An
    // impulse has no such ceiling, which is what made it look like a bounce.
    const a = separationBetween(boss({ x: 0, y: 0 }), boss({ x: 40, y: 0 }));
    const b = separationBetween(boss({ x: 40, y: 0 }), boss({ x: 0, y: 0 }));

    if (a.kind !== 'nudge' || b.kind !== 'nudge') throw new Error('expected nudges');
    expect(Math.abs(a.dx) + Math.abs(b.dx)).toBeCloseTo(20, 10);
  });

  it('gives way in proportion to mass, keeping the AS3 weighting', () => {
    /*
     * `:5202` gives each body `1 - own/total` of the force, which is
     * `other/total`. Applied to position instead of velocity, that same
     * share is what a mass-weighted depenetration wants -- so the original's
     * rule survived the removal of its impulse.
     *
     * r20 against r40 overlapping by 20: masses 400pi and 1600pi, so the
     * light body takes 1600/2000 = 0.8 of the correction and the heavy one
     * 0.2. Driven: 16 and 4. Inverting the share to `own/total` swaps them
     * and still looks like physics, which is why both are asserted.
     */
    const light = separationBetween(
      boss({ x: 0, y: 0, radius: 20 }),
      boss({ x: 40, y: 0, radius: 40 }),
    );
    const heavy = separationBetween(
      boss({ x: 40, y: 0, radius: 40 }),
      boss({ x: 0, y: 0, radius: 20 }),
    );

    if (light.kind !== 'nudge' || heavy.kind !== 'nudge') throw new Error('expected nudges');
    expect(Math.abs(light.dx)).toBeCloseTo(16, 10);
    expect(Math.abs(heavy.dx)).toBeCloseTo(4, 10);

    // And the pair still clears exactly: the two shares sum to 1, so the
    // overlap is resolved and not overshot, whatever the mass ratio.
    expect(Math.abs(light.dx) + Math.abs(heavy.dx)).toBeCloseTo(20, 10);
  });

  it('scales with the overlap, so a fast pair cannot outrun it', () => {
    /*
     * The reason the ordinary enemies' flat `NORMAL_NUDGE` was not reused.
     * Bosses reach `moveSpeedMax` 3, so a pair closes at up to 6 units a
     * frame while a flat 0.5 separates them by 1.0 across both orderings --
     * they would sink into one another again, which is the T261 bug.
     */
    const shallow = separationBetween(boss({ x: 0, y: 0 }), boss({ x: 58, y: 0 }));
    const deep = separationBetween(boss({ x: 0, y: 0 }), boss({ x: 10, y: 0 }));

    if (shallow.kind !== 'nudge' || deep.kind !== 'nudge') throw new Error('expected nudges');
    expect(Math.abs(shallow.dx)).toBeCloseTo(1, 10);
    expect(Math.abs(deep.dx)).toBeCloseTo(25, 10);
    expect(Math.abs(deep.dx)).toBeGreaterThan(Math.abs(shallow.dx));
  });

  it('corrects along the contact normal only, which is what sliding is', () => {
    /*
     * Two bosses touching on a diagonal. The correction runs along the line
     * of centres and has no tangential component, so whatever sideways motion
     * each one already had survives -- they rub past each other rather than
     * stopping dead. A correction with a tangential term would steer them.
     */
    const effect = separationBetween(
      boss({ x: 0, y: 0 }),
      boss({ x: 30, y: 30 }),
    );

    if (effect.kind !== 'nudge') throw new Error('expected a nudge');
    // The bearing from other to subject is 225 degrees; both components equal
    // and negative, so the vector lies exactly on the line of centres.
    expect(effect.dx).toBeCloseTo(effect.dy, 10);
    expect(effect.dx).toBeLessThan(0);
  });

  it('imparts nothing that can outlive the contact', () => {
    /*
     * The counterpart that gives the whole block its meaning, driven on the
     * *same* pair: a `nudge` carries no velocity field at all, so there is
     * nothing for a body to keep once the hitboxes part. This is what
     * "no bouncing" means mechanically, and it is the one thing a reduced
     * force could never have delivered.
     */
    const effect = separationBetween(boss({ x: 0, y: 0 }), boss({ x: 40, y: 0 }));

    expect(effect).not.toHaveProperty('dxVel');
    expect(effect).not.toHaveProperty('dyVel');
    expect(effect).not.toHaveProperty('subject');
    expect(effect).not.toHaveProperty('other');
  });

  it('carries nothing but the nudge -- there is no collision sound', () => {
    /*
     * **This block used to assert a contact point, for the `BossCollision`
     * audibility gate. Both are gone.**
     *
     * The AS3 queues that sound on every visit (`:5197`) and gets away with
     * it because its boss push is an impulse: the pair is thrown apart in
     * about 35 ms and the contact lasts a handful of frames. T263 replaced
     * the impulse with depenetration, so bosses *slide* and contact is
     * sustained -- turning a per-visit sound into a per-frame one at up to
     * 144 a second. Removed by request; enemies bumping are silent.
     *
     * The point of asserting it here is that a boss pair is now
     * **indistinguishable** from an ordinary one at this seam. Anything that
     * wants to tell them apart has to ask the bodies, not the effect.
     */
    const bosses = separationBetween(boss({ x: 0, y: 0 }), boss({ x: 40, y: 0 }));
    const normals = separationBetween(normal({ x: 0, y: 0 }), normal({ x: 10, y: 0 }));

    expect(bosses.kind).toBe('nudge');
    expect(normals.kind).toBe('nudge');
    expect(Object.keys(bosses).sort()).toEqual(['dx', 'dy', 'kind']);
    expect(Object.keys(bosses).sort()).toEqual(Object.keys(normals).sort());
  });
});
describe('normal shoved by a boss — penetration depth into xVel (`:5210-5218`)', () => {
  /**
   * A normal r13 at (0,0), boss r30 at (35,0). Distance 35, sum of radii 43,
   * so the depth is 8 and `angleTowards = PI`.
   */
  it('adds the overlap depth to velocity, not to position', () => {
    const effect = separationBetween(normal({ x: 0, y: 0 }), boss({ x: 35, y: 0 }));

    expect(effect.kind).toBe('velocity');
    if (effect.kind !== 'velocity') return;
    expect(effect.dxVel).toBeCloseTo(-8, 10);
    expect(effect.dyVel).toBeCloseTo(0, 10);
  });

  /**
   * **The distinguishing property against the normal-vs-normal branch**, driven
   * on comparable geometry: this one scales with depth where that one is flat.
   */
  it('grows with the overlap, unlike the flat normal nudge', () => {
    const shallow = separationBetween(normal({ x: 0 }), boss({ x: 42 }));
    const deep = separationBetween(normal({ x: 0 }), boss({ x: 20 }));
    if (shallow.kind !== 'velocity' || deep.kind !== 'velocity') {
      throw new Error('expected two velocity pushes');
    }

    expect(Math.abs(shallow.dxVel)).toBeCloseTo(1, 10); // 43 - 42
    expect(Math.abs(deep.dxVel)).toBeCloseTo(23, 10); // 43 - 20
    expect(Math.abs(deep.dxVel)).toBeGreaterThan(Math.abs(shallow.dxVel));
  });

  /**
   * **The rank gate, driven as the counterpart of the test above on the
   * identical geometry.** Swap the roles and the boss is not moved at all.
   * Without this pairing, "returns none" would be satisfied by a function that
   * always returned none.
   */
  it('does not move the boss when the roles are swapped', () => {
    const enemy = normal({ x: 0, y: 0 });
    const theBoss = boss({ x: 35, y: 0 });

    expect(separationBetween(enemy, theBoss).kind).toBe('velocity');
    expect(separationBetween(theBoss, enemy).kind).toBe('none');
  });

  it('states the rank rule directly, both ways round', () => {
    // A boss is moved only by another boss; an ordinary enemy by anything.
    expect(ranksAllowPush(boss(), boss())).toBe(true);
    expect(ranksAllowPush(boss(), normal())).toBe(false);
    expect(ranksAllowPush(normal(), boss())).toBe(true);
    expect(ranksAllowPush(normal(), normal())).toBe(true);
  });
});

describe('the gates', () => {
  /** `:5182` — strictly less than the sum of the radii. */
  it('needs a real overlap, not a touch', () => {
    // r13 + r13 = 26. At exactly 26 the circles touch and nothing happens.
    expect(separationBetween(normal({ x: 0 }), normal({ x: 26 })).kind).toBe('none');
    // The counterpart, a hair closer.
    expect(separationBetween(normal({ x: 0 }), normal({ x: 25.99 })).kind).toBe('nudge');
  });

  /** `:5179` — a target mid-teleport is skipped entirely. */
  it('skips a teleporting target, and only for that reason', () => {
    const here = normal({ x: 0 });
    expect(separationBetween(here, normal({ x: 10, teleporting: true })).kind).toBe('none');
    // Identical geometry, not teleporting.
    expect(separationBetween(here, normal({ x: 10, teleporting: false })).kind).toBe('nudge');
    expect(separationBetween(here, normal({ x: 10 })).kind).toBe('nudge');
  });

  /**
   * The broad phase can only *filter*. This drives a pair that is far outside
   * any padded box and confirms nothing happens, against one inside it.
   */
  it('rejects a distant pair before the circle test', () => {
    expect(withinBroadPhase(normal({ x: 0 }), normal({ x: 5000 }))).toBe(false);
    expect(withinBroadPhase(normal({ x: 0 }), normal({ x: 10 }))).toBe(true);
    expect(separationBetween(normal({ x: 0 }), normal({ x: 5000 })).kind).toBe('none');
  });

  /**
   * **Trap 8 — the transposed `h`/`w` in `checkRectanglesOverlap` (`:2354`).**
   * The claim in the module is that it cannot matter *for these callers*
   * because an enemy's width equals its height. Asserted both ways:
   */
  it('is unaffected by the transposition while width equals height', () => {
    const square = (h: number, w: number) => boxesOverlap(0, 0, h, w, 30, 30, 20, 20);
    // Square rect: swapping the two arguments changes nothing.
    expect(square(50, 50)).toBe(square(50, 50));

    // And the test is not vacuous — with a non-square rect the swap does change
    // the answer, which is exactly why the transposition would matter if enemies
    // were ever drawn non-square. The second rect has to sit **off-diagonal**
    // for the two axes to disagree; at (30, 30) whichever side is short trips
    // its own axis and both orderings return false.
    expect(boxesOverlap(0, 0, 10, 100, 30, 5, 20, 20)).toBe(true);
    expect(boxesOverlap(0, 0, 100, 10, 30, 5, 20, 20)).toBe(false);
  });
});

/**
 * The broad phase's direction dependence, as a swept property rather than an
 * anecdote.
 *
 * The module's header states two figures — 17.2% of overlapping pairs seen by
 * one ordering only, 0% seen by neither. **A doc sentence in the present
 * indicative with no mechanism behind it is the exact shape docs/PORTING.md warns
 * about**, so the sweep that produced those numbers lives here and fails if
 * either changes.
 */
describe('the broad phase is direction-dependent, and measurably so', () => {
  /** The same grid the header quotes: radii 5..60 by 5, offsets +-120 by 3. */
  function sweep() {
    let overlapping = 0;
    let oneWay = 0;
    let neither = 0;

    for (let rA = 5; rA <= 60; rA += 5) {
      for (let rB = 5; rB <= 60; rB += 5) {
        for (let dx = -120; dx <= 120; dx += 3) {
          for (let dy = -120; dy <= 120; dy += 3) {
            if (!(Math.hypot(dx, dy) < rA + rB)) continue;
            const a = normal({ x: 0, y: 0, radius: rA });
            const b = normal({ x: dx, y: dy, radius: rB });
            const ab = withinBroadPhase(a, b);
            const ba = withinBroadPhase(b, a);
            overlapping += 1;
            if (ab !== ba) oneWay += 1;
            if (!ab && !ba) neither += 1;
          }
        }
      }
    }
    return { overlapping, oneWay, neither };
  }

  it('never loses an overlapping pair entirely', () => {
    // The property that makes the asymmetry survivable rather than a dropped
    // collision: both orderings could only reject if `d > 2 * max(radius)`,
    // which contradicts the overlap that got us here.
    expect(sweep().neither).toBe(0);
  });

  it('hides about a sixth of overlaps from one ordering', () => {
    const { overlapping, oneWay } = sweep();
    expect(overlapping).toBe(241_816);
    expect(oneWay).toBe(41_538);
    // The figure the module header quotes, to one decimal place.
    expect(((100 * oneWay) / overlapping).toFixed(1)).toBe('17.2');
  });

  it('is the larger body that gets skipped, not an arbitrary one', () => {
    // Equal radii: no rejection is possible either way, whatever the offset.
    for (const dx of [1, 10, 20, 25]) {
      const a = normal({ x: 0, radius: 20 });
      const b = normal({ x: dx, radius: 20 });
      expect(withinBroadPhase(a, b), `equal radii at ${dx}`).toBe(true);
      expect(withinBroadPhase(b, a), `equal radii at ${dx}`).toBe(true);
    }

    // Unequal: the ordering whose *subject* is bigger is the one rejected.
    const small = normal({ x: 0, radius: 20 });
    const large = normal({ x: 50, radius: 40 });
    expect(withinBroadPhase(small, large)).toBe(true);
    expect(withinBroadPhase(large, small)).toBe(false);
  });
});

describe('the pushVel decay (`:5365-5366`)', () => {
  it('sheds 0.5 a frame toward zero', () => {
    expect(decayPush({ pushVelX: 9, pushVelY: -9 })).toEqual({
      pushVelX: 8.5,
      pushVelY: -8.5,
    });
  });

  /** `reduceValue` clamps rather than overshooting — the whole point of it. */
  it('lands on zero instead of crossing it', () => {
    expect(decayPush({ pushVelX: 0.3, pushVelY: -0.3 })).toEqual({
      pushVelX: 0,
      pushVelY: 0,
    });
    expect(decayPush({ pushVelX: 0, pushVelY: 0 })).toEqual({ pushVelX: 0, pushVelY: 0 });
  });

  /**
   * A full boss push takes 18 frames to die — 9 units at 0.5 a frame. Stated
   * because it is the number that says how long a shove is felt, and a decay
   * of, say, 0.05 would look plausible frame by frame and last twenty times
   * longer.
   */
  it('would take 18 frames to spend a push of 9, if anything produced one', () => {
    /*
     * **Nothing produces a `pushVel` any more**. This still pins the
     * decay because the field, `decayPush` and `carryPush` are all still
     * wired and still run every frame -- on zeros -- and because the wall
     * arms at `:5370-5513` read `xVel + pushVelX` whether or not the second
     * term is ever written.
     *
     * Labelled as a limitation rather than a rule, per `docs/PORTING.md`: this
     * describes machinery with no current producer, not behaviour anyone can
     * observe. If the push is never restored, delete it.
     */
    let push = { pushVelX: 9, pushVelY: 0 };
    let frames = 0;
    while (push.pushVelX !== 0 && frames < 100) {
      push = decayPush(push);
      frames += 1;
    }
    expect(frames).toBe(18);
  });
});
