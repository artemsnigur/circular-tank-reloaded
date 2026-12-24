/**
 * `docs/ENEMY-STATS.md` prints the resistances the game uses.
 *
 * The generator recomputes them from the stat rows, and its `--check` only
 * compares it with its own output, so it printed the raw offsets as multipliers
 * for as long as it existed: a 1.75x weakness read as "0.75x", which is a
 * resistance. This compares the document with `resolveDamageMultipliers`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { DAMAGE_TYPES, resolveDamageMultipliers } from './damageTypes';
import { ENEMY_STATS } from './enemyStatsData';

describe('the document and the game agree on every resistance', () => {
  const doc = readFileSync('docs/ENEMY-STATS.md', 'utf8');
  const section = doc.slice(
    doc.indexOf('## Strengths and weaknesses'),
    doc.indexOf('## Resolved stats'),
  );

  it.each(Object.keys(ENEMY_STATS))('%s', (type) => {
    const row = section.split('\n').find((line) => line.startsWith(`| ${type} |`));
    expect(row).toBeDefined();
    const printed = new Map(
      [...row!.matchAll(/(\w+) ([\d.]+)x/g)].map((match) => [match[1], Number(match[2])]),
    );

    const actual = resolveDamageMultipliers(type);
    for (const damageType of DAMAGE_TYPES) {
      // Absent means 1.0, which is the document's own rule.
      expect(printed.get(damageType) ?? 1, damageType).toBeCloseTo(actual[damageType], 10);
    }
  });
});
