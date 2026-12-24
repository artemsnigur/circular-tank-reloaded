/**
 * Builds a 100%-complete save for the 180-level campaign, for testing.
 *
 * ── Why this is generated and not hand-written ────────────────────────────
 * The save string is 64 keyed fields with four different codecs over it, and
 * the progress table alone is 540 digits. Writing one by hand is a
 * transcription exercise with no error reporting: a wrong digit does not throw,
 * it decodes into a *different* game state, and `PlayerProfile.load` swallows a
 * genuine decode failure by design ("losing one save is bad; refusing to start
 * is worse"). So a bad hand-made string produces a silently fresh profile,
 * which looks exactly like the feature not working.
 *
 * This uses the game's own encoders instead, so the string is correct by
 * construction, and then **decodes it again and checks the result** before
 * printing — see `verify` below.
 *
 * ── What "100%" means here ────────────────────────────────────────────────
 * Every level of every world at full medals on **all three difficulties**:
 * `LevelValues` is `[hard, medium, easy]` and each is 0-3, so a complete slot
 * is `[3, 3, 3]` everywhere. That also unlocks everything, because
 * `isLevelUnlocked` asks whether the previous level is cleared and
 * `isWorldUnlocked` asks the same of the previous world's last level.
 *
 * Usage:
 *   npx vite-node scripts/make-complete-save.ts
 */
import { EMPTY_SAVE_STRING } from '../src/game/save/saveString';
import { createInitialSaveSlot, readSaveSlot, writeSaveSlot } from '../src/game/save/saveSlot';
import { ACTIVE_SLOT, SAVE_STRING_KEY } from '../src/game/player/playerProfile';
import { saveSlotStoreName } from '../src/game/save/SaveStore';
import { LEVELS } from '../src/game/levels/levelData';
import { MAX_LEVEL_VALUE } from '../src/game/levels/levelProgress';
import { isLevelUnlocked, isWorldUnlocked } from '../src/game/levels/levelUnlock';
import { BESTIARY } from '../src/game/enemies/bestiaryData';
import type { LevelValues } from '../src/game/levels/levelProgress';

/**
 * Money the slot starts with.
 *
 * The whole campaign pays out about 1.56M if everything is killed and every
 * flag collected (`campaignTuning.ts`), so this is comfortably more than a
 * finished game would ever hold — enough to buy out the shop several times.
 * Kept well inside a safe integer, and the field's codec is `String(value)`,
 * so there is nothing to overflow.
 */
const MONEY = 9_999_999;

const data = createInitialSaveSlot();

// Every level, every difficulty, full medals.
data.levelSelect.progress = LEVELS.map((world) =>
  world.map(() => [MAX_LEVEL_VALUE, MAX_LEVEL_VALUE, MAX_LEVEL_VALUE] as LevelValues),
);
data.levelSelect.previousWorld = LEVELS.length;
data.levelSelect.previousLevel = LEVELS[LEVELS.length - 1].length;
data.levelSelect.previousLevelWon = true;

data.upgrades.money = MONEY;

/*
 * The bestiary, filled: a finished campaign has met all 20 types.
 *
 * **The list holds *display* names, not stat keys**, and the two differ for
 * three of the twenty. Seeding it from `ENEMY_STAT_TYPES` therefore produced
 * a slot that decoded to 17 known enemies with three unrecognised strings in
 * it -- caught by the check below, and silent otherwise.
 *
 * `BESTIARY` is the table that owns the pairing, so the names come from
 * there rather than from a second list that could drift from it.
 */
data.knownEnemies = BESTIARY.map((entry) => entry.displayName);

// The tutorial is done, so a fully-completed slot does not open with hints.
data.tutorial = { ...data.tutorial, completed: true };

const saveString = writeSaveSlot(EMPTY_SAVE_STRING, ACTIVE_SLOT, data, {
  now: new Date('2026-08-22T12:00:00Z'),
});

/**
 * Decode it back and assert the things the save is *for*.
 *
 * Encoding cannot fail loudly, so this is the only place a mistake can be
 * caught. It checks the two claims that matter — the campaign is open, and the
 * money is there — rather than that the round trip merely returned an object.
 */
function verify(): void {
  const back = readSaveSlot(saveString, ACTIVE_SLOT);
  // `ProgressView` *is* the table -- not an { earned, visible } pair. Passing
  // an object with those keys made every level read as locked, which is how
  // this check first failed: the probe was wrong, not the save.
  const view = back.levelSelect.progress;

  if (back.upgrades.money !== MONEY) {
    throw new Error(`money did not survive: ${back.upgrades.money}`);
  }

  let levels = 0;
  for (let w = 1; w <= LEVELS.length; w += 1) {
    if (!isWorldUnlocked(view, w)) throw new Error(`world ${w} is locked`);
    for (let l = 1; l <= LEVELS[w - 1].length; l += 1) {
      if (!isLevelUnlocked(view, w, l)) throw new Error(`level ${w}-${l} is locked`);
      const [hard, medium, easy] = back.levelSelect.progress[w - 1][l - 1];
      if (hard !== 3 || medium !== 3 || easy !== 3) {
        throw new Error(`level ${w}-${l} is not complete: ${[hard, medium, easy].join(',')}`);
      }
      levels += 1;
    }
  }

  // The counterpart to "every level passed": there must be the right number of
  // them. A table of one world would satisfy every check above.
  if (levels !== 180) throw new Error(`expected 180 levels, verified ${levels}`);
  if (back.knownEnemies.length !== 20) {
    throw new Error(`expected 20 known enemies, got ${back.knownEnemies.length}`);
  }
}

verify();

const storeName = saveSlotStoreName(ACTIVE_SLOT);
const value = JSON.stringify({ [SAVE_STRING_KEY]: saveString });

console.log('# localStorage key');
console.log(storeName);
console.log();
console.log('# localStorage value');
console.log(value);
console.log();
console.log('# paste-into-console one-liner');
console.log(`localStorage.setItem(${JSON.stringify(storeName)}, ${JSON.stringify(value)}); location.reload();`);
console.log();
console.log(`# verified: 180 levels complete, 4 worlds unlocked, ${MONEY} money`);
