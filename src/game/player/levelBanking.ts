/**
 * What a finished level writes to the save — and what a sandbox run does not.
 *
 * This is the tail of `GameplayScene`'s level-end handling, lifted out for one
 * reason: **it carries save integrity and the scene cannot be instantiated in a
 * test.** Left inline, the only available check was a regex over the scene's
 * source, and a source-shape test cannot see a guard that is present but never
 * reached, or a flag that is forwarded and then ignored. Both are exactly the
 * failure this guard exists to prevent, and both are in this project's history.
 *
 * Out here it is a plain function over a small interface, so a test can drive a
 * real `PlayerProfile` over real storage and compare the encoded save string
 * byte for byte.
 *
 * ── Why all three writes share one guard ──────────────────────────────────
 * Money, the level result and "where the player was" have to stay out of the
 * save *together*. Guarding them individually risks a half-updated profile —
 * the exact shape of the bug this replaces, where the world-0 sentinel no-oped
 * `recordLevelResult` while the money and `previousWorld` writes went through
 * anyway and were persisted.
 */
import type { Difficulty } from '../config/constants';
import type { UpgradeState } from '../upgrades/upgradeState';
import { medalsForHp } from '../waves/medals';
import { achievementValueSource } from '../achievements/achievementContext';
import type { LevelRecord } from '../achievements/achievementContext';
import type { AchievementValueSource } from '../achievements/achievementState';
import type { AchievementSaveData } from '../achievements/achievementSave';
import type { ProgressTable } from '../levels/levelProgress';

/**
 * The slice of `PlayerProfile` this needs.
 *
 * Narrow on purpose: a test can satisfy it with the real class, and the
 * function cannot quietly reach for anything else on the profile.
 */
export interface BankingTarget {
  setUpgrades(next: UpgradeState): void;
  /** `updateVariables` — re-points the level guide. */
  applyLevelGuideType(type: 'Previous' | 'Upcoming' | 'Last'): void;
  recordLevel(
    world: number,
    level: number,
    difficulty: Difficulty,
    value: number,
    won: boolean,
  ): string[];
  recordAchievements(
    totalsDelta: { enemyKills: number; moneyEarned: number },
    getValue: AchievementValueSource,
    difficulty: Difficulty,
  ): string[];
  readonly achievements: AchievementSaveData;
  readonly upgrades: UpgradeState;
  readonly progress: ProgressTable;
  save(): void;
}

export interface LevelBankingInput {
  /** A dev run. Nothing is written. See `ui:start-game`. */
  sandbox: boolean;
  /**
   * `LevelGuide.autoSelect` — whether the level guide follows progress.
   *
   * Passed in rather than read from the options store here, because this
   * module is a pure function over a `BankingTarget` and its tests drive it
   * with a stub. Reading a store would make it need a scene.
   */
  autoSelect: boolean;
  /** The upgrade state to persist money against. */
  upgrades: UpgradeState;
  /**
   * The running total, not the level's takings — `currency` already includes
   * the opening balance, so this is assigned rather than added. Adding would
   * double-count.
   */
  currency: number;
  world: number;
  level: number;
  difficulty: Difficulty;
  /**
   * Health remaining when the level ended, which decides the medal count —
   * `ScreenStatus.as:246`. A loss arrives here as 0.
   *
   * Replaced a `won: boolean`. Both would have been two sources of truth for
   * one fact: `medalsForHp(0)` is already 0, and `won` is derived from it below
   * rather than passed alongside.
   */
  hp: number;
  /** The level's mode and one-shot flags, for the nine Boolean achievements. */
  /**
   * The finished level, **without** `completed` — see the note at the call
   * below. The caller supplies what it observed; whether that counts as
   * completing the level is this module's to decide.
   */
  levelRecord: Omit<LevelRecord, 'completed'>;
  /** Enemies killed this level — `PartGameArea.tempEnemyKills`. */
  kills: number;
  /**
   * Takings *this level*, not the running balance.
   *
   * `moveTempVariablesWhenCompleted` adds `ScreenGame.money`, which the AS3
   * resets per level; `currency` above is the whole balance, so the two are
   * different numbers and passing `currency` here would inflate the Money
   * achievements by the opening balance on every level.
   */
  earned: number;
}

/** What a banked level reports back, for the results pages. */
export interface LevelBankingResult {
  written: boolean;
  /** Achievement ids newly earned — `newAchievementsArray`. */
  newAchievements: string[];
  /** Enemy display names newly discovered — `newEnemiesArray`. */
  newEnemies: string[];
  medals: number;
}

/**
 * Banks a finished level, unless the run is a sandbox.
 *
 * Returns whether anything was written, so the caller can log or assert on it
 * rather than inferring from side effects.
 */
export function bankLevelOutcome(
  profile: BankingTarget,
  input: LevelBankingInput,
): LevelBankingResult {
  const nothing: LevelBankingResult = {
    written: false,
    newAchievements: [],
    newEnemies: [],
    medals: 0,
  };
  if (input.sandbox) return nothing;

  profile.setUpgrades({ ...input.upgrades, money: input.currency });

  // A win records a value against the level, which is what unlocks the next one
  // (`ScreenLevelSelect.as:842` locks a level whose predecessor scored zero). A
  // loss still updates "where the player was" but scores nothing, so it cannot
  // unlock anything.
  //
  // The value is the medal count from remaining HP, 0-3, not a flat 1. See
  // `waves/medals.ts`.
  //
  // `recordLevel` also performs bestiary discovery on a win and returns the
  // newly-met enemy names. They are passed back to the caller, and the results
  // screen shows one reveal page for each (`waves/statusPages.ts`).
  const medals = medalsForHp(input.hp);
  // Surviving at all is the win, which is the same test the medal rule's bottom
  // threshold makes — see `medals.ts` for why this is derived rather than
  // passed in beside it.
  const won = medals > 0;

  const newEnemies = profile.recordLevel(
    input.world,
    input.level,
    input.difficulty,
    medals,
    won,
  );

  // After `recordLevel`, deliberately: the medal-total achievements read the
  // progress table, so evaluating first would measure the player one level
  // behind and award Stars3 a level late.
  const newAchievements = profile.recordAchievements(
    { enemyKills: input.kills, moneyEarned: input.earned },
    achievementValueSource({
      totals: profile.achievements.totals,
      upgrades: profile.upgrades,
      progress: profile.progress,
      /*
       * ── `completed` is derived here, not accepted from the caller ──────
       *
       * `PartGameArea.levelDone` is set inside the wave-complete branch
       * (`:2708`, `:2774`) — the AS3 marks a level done when it is *cleared*,
       * and a death goes down a different path entirely. Four of the nine
       * Boolean achievements test it.
       *
       * `GameplayScene` used to pass `completed: true` whenever the outcome
       * finished, "however it went", which made a **loss** count as a
       * completion. Three of the four were saved by accident — losing puts hp
       * at 0, and the `hp < 95` rule clears their flags — but `Idle` tests
       * `nothingPressed`, which that rule does not touch. So sitting still
       * until the tank died awarded "Idle", a level the AS3 requires you to
       * finish.
       *
       * Taking it as `Omit<..., 'completed'>` and filling it from `won` means
       * no caller can assert a completion again: the type will not let them.
       */
      level: input.levelRecord && { ...input.levelRecord, completed: won },
    }),
    input.difficulty,
  );

  // ── Re-point the level guide, if it is following ─────────────────────────
  // `ScreenStatus.as:512-515`: on a finished level, `if (LevelGuide.autoSelect)`
  // sets `type = "Upcoming"` and re-derives; otherwise it only refreshes the
  // bounds, which this port does on every read anyway. `ScreenGame.as:359-360`
  // does the same on level *start*.
  //
  // **Found by driving it, not by reading the code.** The widget landed with
  // its events wired and this call missing, so clearing 1-1 left the guide
  // pointing at 1-1 with "Previous" lit — a plausible-looking state that is
  // simply a level behind, and one no unit test of the state model could see
  // because the model was correct and nothing called it.
  if (input.autoSelect) profile.applyLevelGuideType('Upcoming');

  profile.save();
  return { written: true, newAchievements, newEnemies, medals };
}
